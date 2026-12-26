"""
test ว่าการล็อกแถวไม่กว้างเกินจำเป็น — กันคำขอรอกันเป็นวง (deadlock) แล้วบางคำขอได้ error 500

ที่มา: ตรวจฐานข้อมูลก่อน deploy (2026-12-26) พบว่าผู้สอนเปิดหน้าผลคะแนนพร้อมกับผู้เรียนเปิดแท็บแบบทดสอบ
หลังหมดเวลา แล้วบางคำขอพัง ; ต้นเหตุ: Meta.ordering ที่เรียงด้วย FK ทำให้ Django join ตารางแม่มาด้วย และ
select_for_update() เฉย ๆ ล็อกทุกตารางที่ join → ต้องระบุ of=("self",)
กติกาอยู่ใน docs/architecture.md §4

ใช้ transaction=True เพราะต้องมีหลายการเชื่อมต่อฐานข้อมูลที่เห็นข้อมูลของกันและกันจริง
"""

from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

import pytest
from django.db import connection, transaction
from django.utils import timezone

from academics.models import Course
from academics.tests.conftest import (  # noqa: F401 — fixture ที่ pytest ค้นหาจากชื่อ
    course,
    enroll,
    make_user,
    student,
    teacher,
)
from accounts.models import User
from assessments.attempt_services import close_overdue
from assessments.models import Quiz, QuizAttempt
from assessments.tests.conftest import make_attempt, make_quiz, quizzes_url
from assignments.models import Assignment
from assignments.student_services import my_submission
from assignments.tests.conftest import make_assignment, make_submission
from content.tests.conftest import client_for

pytestmark = pytest.mark.django_db(transaction=True)


def run_in_other_connection(work: Callable[[], object]) -> object:
    """
    ทำงานใน thread อื่น (= การเชื่อมต่อฐานข้อมูลอีกเส้น) ใน transaction ของตัวเอง
    รอล็อกได้ไม่เกิน 2 วินาที — ถ้าต้องรอแถวที่คนอื่นถืออยู่ PostgreSQL ตอบ error แล้ว test แดง (ไม่ค้าง)
    """

    def job() -> object:
        try:
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET LOCAL lock_timeout = '2s'")
                return work()
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(job).result()


def overdue_attempt(quiz: Quiz, learner: User) -> QuizAttempt:
    """การทำที่ยังค้างอยู่แต่หมดเวลาไปแล้ว 1 ชั่วโมง"""
    return make_attempt(quiz, learner, due_at=timezone.now() - timedelta(hours=1))


def test_closing_overdue_attempts_locks_only_attempts(
    course: Course,  # noqa: F811 — ชื่อพารามิเตอร์ = fixture
    student: User,  # noqa: F811
) -> None:
    """คนอื่นถือล็อกแถวแบบทดสอบและแถวผู้เรียนอยู่ → ปิดการทำที่หมดเวลาได้โดยไม่ต้องรอ"""
    quiz = make_quiz(course)
    attempt = overdue_attempt(quiz, student)

    with transaction.atomic():
        Quiz.objects.select_for_update().get(pk=quiz.pk)
        User.objects.select_for_update().get(pk=student.pk)
        run_in_other_connection(lambda: close_overdue(QuizAttempt.objects.filter(quiz=quiz)))

    attempt.refresh_from_db()
    assert attempt.status == QuizAttempt.Status.AUTO_SUBMITTED


def test_locking_my_submission_locks_only_the_submission(
    course: Course,  # noqa: F811
    student: User,  # noqa: F811
) -> None:
    """คนอื่นถือล็อกแถวงานและแถวผู้เรียนอยู่ → ล็อกการส่งของตัวเองได้โดยไม่ต้องรอ"""
    assignment = make_assignment(course)
    submission = make_submission(assignment, student)

    with transaction.atomic():
        Assignment.objects.select_for_update().get(pk=assignment.pk)
        User.objects.select_for_update().get(pk=student.pk)
        found = run_in_other_connection(lambda: my_submission(assignment, student, lock=True))

    assert found == submission


def test_teacher_and_students_open_pages_together_after_time_is_up(
    course: Course,  # noqa: F811
    teacher: User,  # noqa: F811
) -> None:
    """
    เหตุการณ์จริงที่เคยพัง: หมดเวลาแล้วผู้สอนเปิดหน้าผลคะแนนพร้อมกับผู้เรียน 7 คนเปิดแท็บแบบทดสอบ
    → ทุกคนต้องได้ 200 และไม่มีการทำค้าง (8 คำขอ = จำนวนที่เว็บจริงรับพร้อมกันได้ — start.sh 2 × 4)
    ทำ 3 รอบ เพราะจังหวะชนกันไม่เกิดทุกครั้ง
    """
    course.is_published = True
    course.save()
    learners = [
        make_user(f"s{i}@example.com", User.Role.STUDENT, student_or_staff_id=f"67051030{i}")
        for i in range(7)
    ]
    for learner in learners:
        enroll(course, learner)

    for _ in range(3):
        quiz = make_quiz(course, is_published=True, published_at=timezone.now())
        for learner in learners:
            overdue_attempt(quiz, learner)
        requests = [(teacher, quizzes_url(course, f"{quiz.pk}/results/"))]
        requests += [(learner, quizzes_url(course)) for learner in learners]
        # ให้ทุก thread รอกันแล้วยิงพร้อมกันจริง ๆ
        start_together = Barrier(len(requests))

        def open_page(request: tuple[User, str], barrier: Barrier = start_together) -> int:
            user, url = request
            client = client_for(user)
            client.raise_request_exception = False  # ให้ได้ 500 กลับมานับ แทนที่จะหยุดที่คำขอแรก
            barrier.wait()
            try:
                return client.get(url).status_code
            finally:
                connection.close()

        with ThreadPoolExecutor(max_workers=len(requests)) as pool:
            statuses = list(pool.map(open_page, requests))

        assert statuses == [200] * len(requests)
        assert not quiz.attempts.filter(status=QuizAttempt.Status.IN_PROGRESS).exists()
