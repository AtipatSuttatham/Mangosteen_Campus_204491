"""
test ของตารางแบบทดสอบ (assessments/models.py) — ค่าเริ่มต้น, กฎที่ฐานข้อมูลบังคับ, การลบต่อเนื่อง / PROTECT,
ชื่อไฟล์ที่เก็บ (uploads.py) และการลบไฟล์ตามแถว (signals.py)
อ้างอิง: docs/database.md §7 + §11 v2.12, docs/decisions/block-5.md
"""

from datetime import timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.utils import timezone

from academics.models import Course
from accounts.models import User
from accounts.tests.ids import id_for
from assessments.models import (
    Answer,
    Choice,
    MatchingPair,
    Question,
    QuestionMedia,
    Quiz,
    QuizAttempt,
)
from assessments.uploads import quiz_upload_path
from content.models import Module

pytestmark = pytest.mark.django_db

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 8


@pytest.fixture
def media_in_tmp(settings, tmp_path: Path) -> Path:
    """เก็บไฟล์ที่อัปโหลดใน test ไว้ในโฟลเดอร์ชั่วคราว (ไม่ปน backend/media/)"""
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture
def course() -> Course:
    """รายวิชาสมมติ 204111"""
    teacher = User.objects.create_user(
        email="teacher@example.com",
        student_or_staff_id=id_for("teacher@example.com"),
        password="x-strong-pass-1",
        role=User.Role.TEACHER,
    )
    return Course.objects.create(
        academic_year=2569, semester=1, code="204111", name="Python พื้นฐาน", teacher=teacher
    )


@pytest.fixture
def student() -> User:
    return User.objects.create_user(
        email="student@example.com",
        student_or_staff_id=id_for("student@example.com"),
        password="x-strong-pass-1",
        role=User.Role.STUDENT,
    )


@pytest.fixture
def quiz(course: Course) -> Quiz:
    return Quiz.objects.create(course=course, title="แบบทดสอบท้ายบทที่ 3")


@pytest.fixture
def question(quiz: Quiz) -> Question:
    return Question.objects.create(quiz=quiz, question_type="mcq", text="โค้ดนี้พิมพ์อะไร", order=1)


def violates(**create) -> bool:
    """สร้างแถวตาม create แล้วบอกว่าฐานข้อมูลปฏิเสธไหม (ห่อ savepoint ให้ test ทำต่อได้)"""
    model = create.pop("model")
    try:
        with transaction.atomic():
            model.objects.create(**create)
    except IntegrityError:
        return True
    return False


# ---------- Quiz ----------


def test_quiz_defaults(quiz: Quiz) -> None:
    """แบบทดสอบใหม่: ยังไม่เผยแพร่ ไม่จับเวลา ไม่จำกัดครั้ง ไม่สุ่ม แสดงแค่คะแนนรวม ไม่อยู่ในบทใด"""
    assert quiz.is_published is False
    assert quiz.published_at is None
    assert quiz.time_limit_minutes is None
    assert quiz.max_attempts is None
    assert quiz.shuffle_questions is False
    assert quiz.shuffle_choices is False
    assert quiz.show_question_results is False
    assert quiz.module is None


@pytest.mark.parametrize(
    "fields",
    [
        {"time_limit_minutes": 0},  # ไม่จับเวลาต้องใช้ NULL ไม่ใช่ 0
        {"max_attempts": 0},
        {"is_published": True},  # เผยแพร่แล้วต้องมีเวลาเผยแพร่ครั้งแรก
    ],
)
def test_quiz_rejects_invalid_settings(course: Course, fields: dict) -> None:
    assert violates(model=Quiz, course=course, title="x", **fields)


def test_quiz_available_from_must_be_before_until(course: Course) -> None:
    now = timezone.now()
    assert violates(model=Quiz, course=course, title="x", available_from=now, available_until=now)
    assert not violates(
        model=Quiz,
        course=course,
        title="ok",
        available_from=now,
        available_until=now + timedelta(days=1),
    )


def test_deleting_module_keeps_quiz(course: Course) -> None:
    """ลบบท → แบบทดสอบยังอยู่ แค่ไม่แสดงท้ายบทแล้ว (SET_NULL)"""
    module = Module.objects.create(course=course, title="บทที่ 3")
    quiz = Quiz.objects.create(course=course, module=module, title="ท้ายบท")
    module.delete()
    quiz.refresh_from_db()
    assert quiz.module is None


# ---------- Question / Choice / MatchingPair ----------


def test_question_type_and_points_rules(quiz: Quiz) -> None:
    """ชนิดต้องอยู่ในรายการ ; คะแนนติดลบไม่ได้ แต่ 0 ได้ (ข้อไม่คิดคะแนน — คฏ2) ; ค่าเริ่มต้น 1"""
    assert violates(model=Question, quiz=quiz, question_type="essay", text="x")
    assert violates(model=Question, quiz=quiz, question_type="mcq", text="x", points=-1)
    zero = Question.objects.create(quiz=quiz, question_type="mcq", text="x", points=0)
    assert zero.points == 0
    question = Question.objects.create(quiz=quiz, question_type="mcq", text="x")
    assert question.points == Decimal("1.00")


def test_choice_needs_text_or_image(question: Question, media_in_tmp: Path) -> None:
    assert violates(model=Choice, question=question, text="")
    assert not violates(model=Choice, question=question, text="7")


def test_image_only_choice_without_alt_is_allowed(question: Question, media_in_tmp: Path) -> None:
    """ตัวเลือกที่มีแต่รูปไม่ต้องมีคำอธิบายรูป (คฮ2 ขั้น 5.9 ค — เดิมฐานข้อมูลบังคับ ตั้งแต่ ขร3)"""
    choice = Choice(question=question, text="")
    choice.image_url.save("flow.png", ContentFile(PNG), save=False)
    choice.save()
    assert choice.image_alt == ""


def test_choice_blank_no_starts_at_one(question: Question) -> None:
    assert violates(model=Choice, question=question, text="range", blank_no=0)
    assert not violates(model=Choice, question=question, text="range", blank_no=1)


def test_matching_pair_and_distractor_rules(quiz: Quiz) -> None:
    """คู่ปกติต้องมีฝั่งซ้าย ; ตัวหลอกต้องไม่มีฝั่งซ้าย ; ฝั่งขวาบังคับเสมอ (ขว1)"""
    question = Question.objects.create(quiz=quiz, question_type="matching", text="จับคู่")
    assert not violates(model=MatchingPair, question=question, left_text="5", right_text="int")
    assert not violates(
        model=MatchingPair, question=question, right_text="bool", is_distractor=True
    )
    assert violates(model=MatchingPair, question=question, left_text="", right_text="int")
    assert violates(
        model=MatchingPair, question=question, left_text="5", right_text="x", is_distractor=True
    )
    assert violates(model=MatchingPair, question=question, left_text="5", right_text="")


def test_duplicate_right_text_is_allowed(quiz: Quiz) -> None:
    """ฝั่งขวาซ้ำกันได้ (5 และ 10 เป็น int ทั้งคู่) — ผู้เรียนเห็นเป็นตัวเลือกเดียว (จัดการในชั้น API)"""
    question = Question.objects.create(quiz=quiz, question_type="matching", text="จับคู่")
    MatchingPair.objects.create(question=question, left_text="5", right_text="int")
    MatchingPair.objects.create(question=question, left_text="10", right_text="int")
    assert question.pairs.count() == 2


# ---------- QuestionMedia ----------


def test_media_fields_must_match_type(question: Question, media_in_tmp: Path) -> None:
    """YouTube = ลิงก์ไม่มีไฟล์ ; รูป / วิดีโอ = ไฟล์ (+ ชื่อ ขนาด ชนิดไฟล์) ไม่มีลิงก์"""
    assert not violates(
        model=QuestionMedia,
        question=question,
        media_type="youtube",
        external_url="https://www.youtube.com/watch?v=abc",
    )
    assert violates(model=QuestionMedia, question=question, media_type="image")
    assert violates(model=QuestionMedia, question=question, media_type="youtube")

    media = QuestionMedia(
        question=question, media_type="image", file_name="loop.png", mime_type="image/png"
    )
    media.file_url.save("loop.png", ContentFile(PNG), save=False)
    with pytest.raises(IntegrityError), transaction.atomic():
        media.save()  # ไม่มีขนาดไฟล์
    media.file_size = len(PNG)
    media.save()


def test_upload_path_is_random_name_under_course(question: Question) -> None:
    """ไฟล์สื่อชื่อสุ่ม แยกโฟลเดอร์ตามรายวิชา นามสกุลตัวพิมพ์เล็ก"""
    path = quiz_upload_path(QuestionMedia(question=question), "Flow Chart.PNG")
    assert path.startswith(f"quiz/{question.quiz.course_id}/")
    assert path.endswith(".png")
    assert "Flow" not in path


def test_deleting_question_deletes_media_files(
    question: Question, media_in_tmp: Path, django_capture_on_commit_callbacks
) -> None:
    """ลบคำถาม → ไฟล์ประกอบโจทย์ รูปตัวเลือก และรูปฝั่งซ้ายถูกลบจากที่เก็บไฟล์ด้วย (หลังบันทึกเสร็จ)"""
    media = QuestionMedia(
        question=question,
        media_type="image",
        file_name="a.png",
        file_size=len(PNG),
        mime_type="image/png",
    )
    media.file_url.save("a.png", ContentFile(PNG), save=False)
    media.save()
    choice = Choice(question=question, text="ก")
    choice.image_url.save("b.png", ContentFile(PNG), save=False)
    choice.save()
    pair = MatchingPair(question=question, left_image_alt="รูป", right_text="int")
    pair.left_image_url.save("c.png", ContentFile(PNG), save=False)
    pair.save()
    paths = [media_in_tmp / f.name for f in (media.file_url, choice.image_url, pair.left_image_url)]
    assert all(p.exists() for p in paths)

    with django_capture_on_commit_callbacks(execute=True):
        question.delete()

    assert not any(p.exists() for p in paths)


# ---------- QuizAttempt / Answer ----------


def make_attempt(quiz: Quiz, student: User, number: int = 1, **fields) -> QuizAttempt:
    return QuizAttempt.objects.create(
        quiz=quiz, student=student, attempt_number=number, started_at=timezone.now(), **fields
    )


def test_only_one_attempt_in_progress(quiz: Quiz, student: User) -> None:
    """กำลังทำได้ครั้งละ 1 ครั้งต่อผู้เรียนต่อแบบทดสอบ — กันเปิด 2 แท็บกดเริ่มพร้อมกัน"""
    make_attempt(quiz, student, 1)
    with pytest.raises(IntegrityError), transaction.atomic():
        make_attempt(quiz, student, 2)


def test_attempt_number_unique(quiz: Quiz, student: User) -> None:
    make_attempt(quiz, student, 1, status="submitted", submitted_at=timezone.now())
    with pytest.raises(IntegrityError), transaction.atomic():
        make_attempt(quiz, student, 1, status="submitted", submitted_at=timezone.now())


def test_submitted_at_matches_status(quiz: Quiz, student: User) -> None:
    """กำลังทำ = ยังไม่มีเวลาส่ง ; ส่งแล้ว = ต้องมีเวลาส่ง"""
    with pytest.raises(IntegrityError), transaction.atomic():
        make_attempt(quiz, student, 1, status="submitted")
    with pytest.raises(IntegrityError), transaction.atomic():
        make_attempt(quiz, student, 1, submitted_at=timezone.now())


def test_attempt_status_has_no_graded(quiz: Quiz, student: User) -> None:
    """คฒ1: status บอกแค่ว่าจบแบบไหน — ไม่มี "graded" (ตรวจเสร็จดูจาก graded_at)"""
    with pytest.raises(IntegrityError), transaction.atomic():
        make_attempt(quiz, student, 1, status="graded", submitted_at=timezone.now())


def test_quiz_with_attempts_cannot_be_deleted(quiz: Quiz, student: User) -> None:
    """มีผู้เรียนทำแล้วลบแบบทดสอบไม่ได้ (PROTECT — FK เข้าสู่คะแนน)"""
    make_attempt(quiz, student)
    with pytest.raises(ProtectedError):
        quiz.delete()


def test_answer_unique_per_question_and_not_negative(
    quiz: Quiz, question: Question, student: User
) -> None:
    attempt = make_attempt(quiz, student)
    Answer.objects.create(attempt=attempt, question=question, response={"choice": 1})
    with pytest.raises(IntegrityError), transaction.atomic():
        Answer.objects.create(attempt=attempt, question=question)
    other = Question.objects.create(quiz=quiz, question_type="mcq", text="ข้อ 2")
    with pytest.raises(IntegrityError), transaction.atomic():
        Answer.objects.create(attempt=attempt, question=other, points_awarded=Decimal("-1"))


def test_question_with_answers_cannot_be_deleted(
    quiz: Quiz, question: Question, student: User
) -> None:
    """คำถามที่มีคำตอบแล้วลบไม่ได้ (PROTECT)"""
    Answer.objects.create(attempt=make_attempt(quiz, student), question=question)
    with pytest.raises(ProtectedError):
        question.delete()
