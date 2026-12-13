"""
test API แท็บ "ผลการทำ" ฝั่งผู้สอน (ขั้น 5.7 ข) — อ้างอิง docs/api.md §11 (ผลการทำ) และ
docs/decisions/block-5.md (คผ2 หน้า "ดู" มีเฉลย / คฝ1 ไม่มีส่วนรอตรวจ / คพ1 แบ่งหน้า 20 /
คฟ1 ดูได้หลังส่งเท่านั้น / คบ1 ป้าย "ส่งแล้ว")
ผู้เรียนทำแบบทดสอบผ่าน API จริง (ตัวช่วยของ test_attempt_api / test_attempt_submit_api) ; ข้อมูลสมมติทั้งหมด
"""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import enroll, make_user
from accounts.models import User
from assessments.models import Question, QuizAttempt
from assessments.tests.conftest import quizzes_url
from assessments.tests.test_attempt_api import attempt_url, expire, published_quiz, start
from assessments.tests.test_attempt_submit_api import answer_all_right, submit_url
from content.tests.conftest import client_for
from enrollment.models import Enrollment

pytestmark = pytest.mark.django_db


def results_url(course: Course, quiz, action: str = "") -> str:
    return quizzes_url(course, f"{quiz.pk}/results/{action}")


def finish(client: APIClient, course: Course, quiz, *, right: bool) -> dict:
    """ผู้เรียนเริ่ม → (ตอบถูกทุกข้อ) → ส่ง ; คืนผลการส่ง"""
    data = start(client, course, quiz)
    if right:
        answer_all_right(client, course, quiz, data["id"])
    return client.post(submit_url(course, data["id"])).data


def learner(course: Course, email: str, sid: str, **names) -> tuple[User, APIClient]:
    user = make_user(email, User.Role.STUDENT, student_or_staff_id=sid, **names)
    enroll(course, user)
    return user, client_for(user)


# ---------- รายการ + ตัวเลขสรุป ----------


def test_results_list_rows_and_summary(
    teacher_client: APIClient, student_client: APIClient, student: User, open_course: Course
) -> None:
    """แถวละ 1 คนที่กำลังเรียน ; คะแนนที่นับ = ครั้งสูงสุด ; สรุป ทำแล้ว / กำลังทำ / ยังไม่ทำ / เฉลี่ย"""
    quiz = published_quiz(open_course, max_attempts=3, time_limit_minutes=20)
    finish(student_client, open_course, quiz, right=False)  # 0
    finish(student_client, open_course, quiz, right=True)  # 3 ← นับ
    _, busy = learner(open_course, "busy@example.com", "670510200")
    finish(busy, open_course, quiz, right=True)
    start(busy, open_course, quiz)  # ครั้งที่ 2 กำลังทำ
    learner(open_course, "idle@example.com", "670510300")

    response = teacher_client.get(results_url(open_course, quiz))
    assert response.status_code == 200
    assert response.data["count"] == 3
    assert response.data["total_points"] == "3.00"
    assert response.data["summary"] == {
        "enrolled": 3,
        "done": 2,
        "in_progress": 1,
        "not_started": 1,
        "average_score": "3.00",
    }
    rows = {row["student"]["student_or_staff_id"]: row for row in response.data["results"]}
    mine = rows[student.student_or_staff_id]
    assert (mine["status"], mine["attempt_count"], mine["best_score"]) == ("submitted", 2, "3.00")
    assert rows["670510200"]["status"] == "in_progress"
    assert rows["670510200"]["in_progress_due_at"] is not None
    assert rows["670510300"] == {
        **rows["670510300"],
        "status": "not_started",
        "attempt_count": 0,
        "best_score": None,
        "in_progress_due_at": None,
    }
    # ไม่ส่งอีเมลในรายการนี้ (หน้าไม่ใช้)
    assert "email" not in mine["student"]


def test_dropped_students_are_not_listed(teacher_client: APIClient, open_course: Course) -> None:
    quiz = published_quiz(open_course)
    gone, _ = learner(open_course, "gone@example.com", "670510400")
    Enrollment.objects.filter(student=gone).update(
        status=Enrollment.Status.DROPPED, dropped_at=timezone.now()
    )
    response = teacher_client.get(results_url(open_course, quiz))
    ids = [row["student"]["id"] for row in response.data["results"]]
    assert gone.pk not in ids
    assert response.data["summary"]["enrolled"] == 1


def test_overdue_attempt_is_closed_before_counting(
    teacher_client: APIClient, student_client: APIClient, open_course: Course
) -> None:
    """lazy: การทำที่หมดเวลาแล้วนับเป็น "ทำแล้ว" ไม่ใช่ "กำลังทำ" แม้ผู้เรียนยังไม่เปิดหน้าอีก"""
    quiz = published_quiz(open_course, time_limit_minutes=10)
    data = start(student_client, open_course, quiz)
    expire(data["id"])
    response = teacher_client.get(results_url(open_course, quiz))
    assert response.data["summary"]["in_progress"] == 0
    assert response.data["summary"]["done"] == 1
    assert QuizAttempt.objects.get().status == QuizAttempt.Status.AUTO_SUBMITTED


def test_filter_not_started_and_search(
    teacher_client: APIClient, student_client: APIClient, open_course: Course
) -> None:
    """ตัวกรอง "ยังไม่ทำ" + ค้นด้วยชื่อ / รหัส ; summary ไม่เปลี่ยนตามตัวกรอง"""
    quiz = published_quiz(open_course)
    finish(student_client, open_course, quiz, right=True)
    learner(open_course, "a@example.com", "670510501", first_name="ชลธิชา", last_name="บุญมา")
    learner(open_course, "b@example.com", "670510502", first_name="ณัฐพล", last_name="วงศ์ใหญ่")

    waiting = teacher_client.get(results_url(open_course, quiz), {"filter": "not_started"})
    assert waiting.data["count"] == 2
    assert waiting.data["summary"]["enrolled"] == 3
    found = teacher_client.get(results_url(open_course, quiz), {"search": "ณัฐ"})
    assert [row["student"]["student_or_staff_id"] for row in found.data["results"]] == ["670510502"]
    by_id = teacher_client.get(results_url(open_course, quiz), {"search": "0501"})
    assert by_id.data["count"] == 1


def test_invalid_filter_is_rejected(teacher_client: APIClient, open_course: Course) -> None:
    quiz = published_quiz(open_course)
    response = teacher_client.get(results_url(open_course, quiz), {"filter": "pending"})
    assert response.status_code == 400


def test_results_are_paginated_by_20(teacher_client: APIClient, open_course: Course) -> None:
    """คพ1: หน้าละ 20 คน ด้วย ?page=N"""
    quiz = published_quiz(open_course)
    for n in range(21):
        learner(open_course, f"s{n}@example.com", f"6705106{n:02d}")
    first = teacher_client.get(results_url(open_course, quiz))
    assert first.data["count"] == 22
    assert len(first.data["results"]) == 20
    second = teacher_client.get(results_url(open_course, quiz), {"page": 2})
    assert len(second.data["results"]) == 2


# ---------- สิทธิ์ ----------


def test_admin_can_view_and_closed_course_still_viewable(
    admin_client: APIClient, open_course: Course
) -> None:
    quiz = published_quiz(open_course)
    open_course.is_closed = True
    open_course.save()
    assert admin_client.get(results_url(open_course, quiz)).status_code == 200


def test_other_teacher_and_student_get_not_found(
    other_teacher: User, student_client: APIClient, open_course: Course
) -> None:
    quiz = published_quiz(open_course)
    assert client_for(other_teacher).get(results_url(open_course, quiz)).status_code == 404
    assert student_client.get(results_url(open_course, quiz)).status_code == 404


# ---------- ผู้เรียน 1 คน (แถบเลือกครั้ง) ----------


def test_student_result_lists_attempts_latest_first(
    teacher_client: APIClient, student_client: APIClient, student: User, open_course: Course
) -> None:
    quiz = published_quiz(open_course, max_attempts=3)
    finish(student_client, open_course, quiz, right=True)
    finish(student_client, open_course, quiz, right=False)
    response = teacher_client.get(results_url(open_course, quiz, f"{student.pk}/"))
    assert response.status_code == 200
    assert response.data["student"]["id"] == student.pk
    assert response.data["best_score"] == "3.00"
    assert [a["attempt_number"] for a in response.data["attempts"]] == [2, 1]


def test_student_without_attempts_is_not_found(
    teacher_client: APIClient, student: User, open_course: Course
) -> None:
    quiz = published_quiz(open_course)
    response = teacher_client.get(results_url(open_course, quiz, f"{student.pk}/"))
    assert response.status_code == 404


# ---------- การทำ 1 ครั้งฉบับผู้สอน (หน้า "ดู") ----------


def test_teacher_attempt_has_questions_and_answer_key_even_when_results_hidden(
    teacher_client: APIClient, student_client: APIClient, open_course: Course
) -> None:
    """คผ2: ผู้สอนเห็นโจทย์ + คำตอบ + ผลรายข้อ + เฉลยเสมอ แม้ปิดสวิตช์แสดงผลรายข้อของผู้เรียน"""
    quiz = published_quiz(open_course, show_question_results=False)
    result = finish(student_client, open_course, quiz, right=False)
    assert result["questions"] == []  # ผู้เรียนเห็นคะแนนรวมอย่างเดียว

    response = teacher_client.get(attempt_url(open_course, result["id"]))
    assert response.status_code == 200
    assert len(response.data["questions"]) == 2
    assert response.data["student"]["student_or_staff_id"] is not None
    mcq = Question.objects.get(quiz=quiz, question_type=Question.Type.MCQ)
    matching = Question.objects.get(quiz=quiz, question_type=Question.Type.MATCHING)
    key = response.data["answer_key"]
    assert key[str(mcq.pk)] == {"choices": [mcq.choices.get(text="7").pk]}
    pairs = {str(p.pk): p.right_text.strip() for p in matching.pairs.filter(is_distractor=False)}
    assert key[str(matching.pk)] == {"pairs": pairs}
    assert response.data["results"][str(mcq.pk)]["result"] == "unanswered"


def test_teacher_cannot_view_attempt_in_progress(
    teacher_client: APIClient, student_client: APIClient, open_course: Course
) -> None:
    """คฟ1: ยังทำอยู่ → 409 attempt_in_progress"""
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    response = teacher_client.get(attempt_url(open_course, data["id"]))
    assert response.status_code == 409
    assert response.data["code"] == "attempt_in_progress"


def test_teacher_attempt_closes_overdue_first(
    teacher_client: APIClient, student_client: APIClient, open_course: Course
) -> None:
    quiz = published_quiz(open_course, time_limit_minutes=10)
    data = start(student_client, open_course, quiz)
    expire(data["id"])
    response = teacher_client.get(attempt_url(open_course, data["id"]))
    assert response.status_code == 200
    assert response.data["status"] == "auto_submitted"


def test_teacher_attempt_of_other_course_is_not_found(
    teacher: User, student_client: APIClient, open_course: Course
) -> None:
    quiz = published_quiz(open_course)
    result = finish(student_client, open_course, quiz, right=True)
    other = Course.objects.create(
        code="204112",
        name="วิชาอื่น",
        teacher=teacher,
        academic_year=open_course.academic_year,
        semester=open_course.semester,
    )
    response = client_for(teacher).get(attempt_url(other, result["id"]))
    assert response.status_code == 404


def test_student_attempt_view_still_has_no_answer_key(
    student_client: APIClient, open_course: Course
) -> None:
    """ขถ1: ที่อยู่เดียวกันฝั่งผู้เรียนยังไม่มีเฉลย"""
    quiz = published_quiz(open_course)
    result = finish(student_client, open_course, quiz, right=True)
    response = student_client.get(attempt_url(open_course, result["id"]))
    assert "answer_key" not in response.data


def test_due_soon_attempt_still_counts_as_in_progress(
    teacher_client: APIClient, student_client: APIClient, open_course: Course
) -> None:
    quiz = published_quiz(open_course, time_limit_minutes=10)
    start(student_client, open_course, quiz)
    QuizAttempt.objects.update(due_at=timezone.now() + timedelta(minutes=1))
    response = teacher_client.get(results_url(open_course, quiz))
    assert response.data["summary"]["in_progress"] == 1
