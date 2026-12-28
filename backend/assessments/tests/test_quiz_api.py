"""
test API ตั้งค่าแบบทดสอบของผู้สอน (ขั้น 5.3 ก) — รายการ / สร้าง / ดู / แก้ / เผยแพร่ / ลบ
กติกาจาก docs/decisions/block-5.md ("เผยแพร่ / ลบ / แก้", คฏ2) และ docs/api.md §11
"""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Course
from accounts.models import User
from assessments.models import Choice, MatchingPair, Quiz, QuizAttempt
from assessments.tests.conftest import (
    make_attempt,
    make_course,
    make_question,
    make_quiz,
    quizzes_url,
)
from audit.models import AuditAction, AuditLog
from content.models import Module
from enrollment.models import Enrollment

pytestmark = pytest.mark.django_db


# ---------- รายการ + รายละเอียด ----------


def test_list_has_summary_in_creation_order(
    teacher_client: APIClient, course: Course, student: User, other_teacher: User
) -> None:
    """
    รายการตามลำดับที่สร้าง + สรุป: จำนวนข้อ, คะแนนเต็ม, ผู้เรียนที่ทำแล้ว (นับคน), ล็อก, ลบได้ไหม
    คะแนนเต็มไม่ถูกคูณด้วยจำนวนครั้งที่ทำ (ใช้ subquery — services.with_summary)
    """
    first = make_quiz(course, "ชุดแรก")
    make_question(first, "2")
    make_question(first, "1.5")
    make_attempt(first, student, 1, status="submitted", submitted_at=timezone.now())
    make_attempt(first, student, 2)
    second = make_quiz(course, "ชุดสอง", published_at=timezone.now())
    make_quiz(make_course(other_teacher, code="204222"), "วิชาอื่น")

    response = teacher_client.get(quizzes_url(course))

    assert response.status_code == 200
    assert [q["id"] for q in response.data] == [first.pk, second.pk]
    row = response.data[0]
    assert (row["question_count"], row["total_points"], row["student_count"]) == (2, "3.50", 1)
    assert (row["is_locked"], row["can_delete"]) == (True, False)
    empty = response.data[1]
    assert (empty["question_count"], empty["total_points"], empty["student_count"]) == (
        0,
        "0.00",
        0,
    )
    assert (empty["is_locked"], empty["can_delete"]) == (False, True)


def test_detail_includes_questions_with_answers(teacher_client: APIClient, course: Course) -> None:
    """รายละเอียดมีคำถามเรียงตามลำดับ + ตัวเลือก (มี is_correct) + คู่ + ตัวหลอก — ฉบับผู้สอนเท่านั้น"""
    quiz = make_quiz(course)
    matching = make_question(quiz, question_type="matching", order=1)
    MatchingPair.objects.create(question=matching, left_text="5", right_text="int", order=0)
    MatchingPair.objects.create(question=matching, right_text="list", is_distractor=True, order=1)
    mcq = make_question(quiz, order=0)
    Choice.objects.create(question=mcq, text="7", is_correct=True, order=0)
    Choice.objects.create(question=mcq, text="8", order=1)

    response = teacher_client.get(quizzes_url(course, f"{quiz.pk}/"))

    assert response.status_code == 200
    questions = response.data["questions"]
    assert [q["id"] for q in questions] == [mcq.pk, matching.pk]
    assert [(c["text"], c["is_correct"]) for c in questions[0]["choices"]] == [
        ("7", True),
        ("8", False),
    ]
    assert [p["is_distractor"] for p in questions[1]["pairs"]] == [False, True]
    assert questions[0]["media"] == []


def test_quiz_of_another_course_is_not_found(
    teacher_client: APIClient, course: Course, teacher: User
) -> None:
    """รหัสแบบทดสอบของอีกวิชา (แม้ผู้สอนคนเดียวกัน) ผ่านที่อยู่ของวิชานี้ → 404"""
    other = make_quiz(make_course(teacher, code="204222"))
    assert teacher_client.get(quizzes_url(course, f"{other.pk}/")).status_code == 404
    response = teacher_client.patch(quizzes_url(course, f"{other.pk}/"), {"title": "แก้"})
    assert response.status_code == 404


# ---------- สร้าง ----------


def test_create_unpublished_with_defaults(
    teacher_client: APIClient, course: Course, teacher: User
) -> None:
    """สร้างแล้วยังไม่เผยแพร่ ; ค่าเริ่มต้น: ไม่จับเวลา ไม่จำกัดครั้ง สวิตช์สุ่ม / แสดงผลปิด ; จดผู้สร้าง"""
    response = teacher_client.post(quizzes_url(course), {"title": "  แบบทดสอบท้ายบทที่ 3  "})

    assert response.status_code == 201
    data = response.data
    assert data["title"] == "แบบทดสอบท้ายบทที่ 3"
    assert (data["is_published"], data["published_at"], data["module"]) == (False, None, None)
    assert (data["time_limit_minutes"], data["max_attempts"]) == (None, None)
    assert not (data["shuffle_questions"] or data["shuffle_choices"])
    assert data["show_question_results"] is False
    assert data["questions"] == []
    assert Quiz.objects.get().created_by == teacher


def test_create_with_all_settings(teacher_client: APIClient, course: Course) -> None:
    module = Module.objects.create(course=course, title="ฟังก์ชัน")
    start = timezone.now()
    payload = {
        "title": "สอบย่อย",
        "description": "ทำภายใน **20 นาที**",
        "module": module.pk,
        "time_limit_minutes": 20,
        "max_attempts": 2,
        "available_from": start.isoformat(),
        "available_until": (start + timedelta(days=7)).isoformat(),
        "shuffle_questions": True,
        "shuffle_choices": True,
        "show_question_results": True,
    }

    response = teacher_client.post(quizzes_url(course), payload)

    assert response.status_code == 201
    assert (response.data["module"], response.data["module_title"]) == (module.pk, "ฟังก์ชัน")
    quiz = Quiz.objects.get()
    assert (quiz.time_limit_minutes, quiz.max_attempts, quiz.shuffle_choices) == (20, 2, True)


@pytest.mark.parametrize(
    ("payload", "field", "code"),
    [
        ({}, "title", "required"),
        ({"title": "  "}, "title", "blank"),
        ({"title": "ก" * 201}, "title", "max_length"),
        ({"title": "x", "time_limit_minutes": 0}, "time_limit_minutes", "min_value"),
        ({"title": "x", "time_limit_minutes": 1441}, "time_limit_minutes", "max_value"),
        ({"title": "x", "max_attempts": 0}, "max_attempts", "min_value"),
        ({"title": "x", "max_attempts": 101}, "max_attempts", "max_value"),
        ({"title": "x", "module": 999999}, "module", "does_not_exist"),
    ],
)
def test_create_validates_fields(
    teacher_client: APIClient, course: Course, payload: dict, field: str, code: str
) -> None:
    response = teacher_client.post(quizzes_url(course), payload)

    assert response.status_code == 400
    assert response.data["fields"][field] == [code]
    assert not Quiz.objects.exists()


def test_create_rejects_module_of_another_course(
    teacher_client: APIClient, course: Course, teacher: User
) -> None:
    """เลือกบทของวิชาอื่นไม่ได้ (ได้ does_not_exist เหมือนรหัสที่ไม่มีอยู่)"""
    other_module = Module.objects.create(course=make_course(teacher, code="204222"), title="บท")

    response = teacher_client.post(quizzes_url(course), {"title": "x", "module": other_module.pk})

    assert response.status_code == 400
    assert response.data["fields"]["module"] == ["does_not_exist"]


@pytest.mark.parametrize("gap", [timedelta(0), timedelta(hours=-1)])
def test_create_rejects_start_not_before_end(
    teacher_client: APIClient, course: Course, gap: timedelta
) -> None:
    start = timezone.now()
    payload = {
        "title": "x",
        "available_from": start.isoformat(),
        "available_until": (start + gap).isoformat(),
    }

    response = teacher_client.post(quizzes_url(course), payload)

    assert response.status_code == 400
    assert response.data["fields"]["available_until"] == ["quiz_range_invalid"]


# ---------- แก้ตั้งค่า + ล็อกหลังมีผู้เรียนทำ ----------


def test_update_changes_only_sent_fields(teacher_client: APIClient, course: Course) -> None:
    quiz = make_quiz(course, description="เดิม", time_limit_minutes=30)

    response = teacher_client.patch(
        quizzes_url(course, f"{quiz.pk}/"), {"title": "ใหม่", "time_limit_minutes": None}
    )

    assert response.status_code == 200
    quiz.refresh_from_db()
    assert (quiz.title, quiz.description, quiz.time_limit_minutes) == ("ใหม่", "เดิม", None)


def test_update_checks_range_against_saved_value(teacher_client: APIClient, course: Course) -> None:
    """ส่งมาแค่เวลาปิด แต่ก่อนเวลาเปิดที่บันทึกไว้ → 400 quiz_range_invalid"""
    start = timezone.now()
    quiz = make_quiz(course, available_from=start)

    response = teacher_client.patch(
        quizzes_url(course, f"{quiz.pk}/"),
        {"available_until": (start - timedelta(hours=1)).isoformat()},
    )

    assert response.status_code == 400
    assert response.data["fields"]["available_until"] == ["quiz_range_invalid"]


def test_locked_quiz_allows_title_description_and_dates(
    teacher_client: APIClient, course: Course, student: User
) -> None:
    """มีผู้เรียนทำแล้ว: แก้ชื่อ / คำอธิบาย / ช่วงเวลาได้ ; ส่งค่าเดิมของช่องที่ล็อกมาด้วยได้ (ฟอร์มส่งทุกช่อง)"""
    quiz = make_quiz(course, time_limit_minutes=20)
    make_attempt(quiz, student)
    end = timezone.now() + timedelta(days=3)

    response = teacher_client.patch(
        quizzes_url(course, f"{quiz.pk}/"),
        {
            "title": "ชื่อใหม่",
            "description": "ใหม่",
            "available_until": end.isoformat(),
            "time_limit_minutes": 20,
            "shuffle_questions": False,
        },
    )

    assert response.status_code == 200
    assert response.data["is_locked"] is True
    quiz.refresh_from_db()
    assert (quiz.title, quiz.available_until) == ("ชื่อใหม่", end)


@pytest.mark.parametrize(
    "change",
    [
        {"time_limit_minutes": 30},
        {"max_attempts": 3},
        {"shuffle_questions": True},
        {"shuffle_choices": True},
        {"show_question_results": True},
        {"module": None},
    ],
)
def test_locked_quiz_rejects_other_settings(
    teacher_client: APIClient, course: Course, student: User, change: dict
) -> None:
    """มีผู้เรียนทำแล้ว เปลี่ยนตั้งค่าอื่น → 409 quiz_locked และไม่มีช่องใดถูกบันทึก (แม้ชื่อที่ส่งมาด้วย)"""
    module = Module.objects.create(course=course, title="บท")
    quiz = make_quiz(course, module=module, time_limit_minutes=20, max_attempts=1)
    make_attempt(quiz, student)

    response = teacher_client.patch(quizzes_url(course, f"{quiz.pk}/"), {"title": "ใหม่", **change})

    assert response.status_code == 409
    assert response.data["code"] == "quiz_locked"
    quiz.refresh_from_db()
    assert quiz.title == "แบบทดสอบท้ายบทที่ 3"


# ---------- เผยแพร่ ----------


def test_publish_sets_first_published_time_once(teacher_client: APIClient, course: Course) -> None:
    """เผยแพร่ครั้งแรกตั้ง published_at ; ยกเลิกแล้วเผยแพร่ใหม่ เวลาเดิมคงไว้ ; กดซ้ำ = 200"""
    quiz = make_quiz(course)
    make_question(quiz)

    first = teacher_client.post(quizzes_url(course, f"{quiz.pk}/publish/"))
    assert first.status_code == 200
    assert first.data["is_published"] is True
    published_at = first.data["published_at"]
    assert published_at is not None
    assert teacher_client.post(quizzes_url(course, f"{quiz.pk}/publish/")).status_code == 200

    off = teacher_client.post(quizzes_url(course, f"{quiz.pk}/unpublish/"))
    assert (off.data["is_published"], off.data["published_at"]) == (False, published_at)
    assert off.data["can_delete"] is True
    again = teacher_client.post(quizzes_url(course, f"{quiz.pk}/publish/"))
    assert again.data["published_at"] == published_at


def test_publish_needs_a_question(teacher_client: APIClient, course: Course) -> None:
    quiz = make_quiz(course)

    response = teacher_client.post(quizzes_url(course, f"{quiz.pk}/publish/"))

    assert response.status_code == 409
    assert response.data["code"] == "quiz_has_no_questions"
    quiz.refresh_from_db()
    assert (quiz.is_published, quiz.published_at) == (False, None)


def test_publish_needs_at_least_one_point_in_total(
    teacher_client: APIClient, course: Course
) -> None:
    """
    คฏ2: ข้อ 0 คะแนน (ข้อฝึกหัด) / 0.5 มีได้ แต่ทั้งชุดต้องมีคะแนนเต็ม ≥ 1
    (ผู้ใช้เลือก 2026-12-27 — กันสมุดคะแนนหารด้วยศูนย์)
    """
    quiz = make_quiz(course)
    make_question(quiz, "0")
    make_question(quiz, "0.5")

    response = teacher_client.post(quizzes_url(course, f"{quiz.pk}/publish/"))
    assert response.status_code == 409
    assert response.data["code"] == "quiz_no_points"

    make_question(quiz, "0.5")
    response = teacher_client.post(quizzes_url(course, f"{quiz.pk}/publish/"))
    assert response.status_code == 200
    assert response.data["total_points"] == "1.00"


# ---------- ลบ ----------


def test_delete_never_published_logs_with_course_code(
    teacher_client: APIClient, course: Course, teacher: User
) -> None:
    """ลบแบบทดสอบที่ไม่เคยเผยแพร่ → คำถามหายตาม + AuditLog delete จดชื่อพร้อมรหัสวิชาและจำนวนข้อ"""
    quiz = make_quiz(course)
    make_question(quiz)
    make_question(quiz)

    response = teacher_client.delete(quizzes_url(course, f"{quiz.pk}/"))

    assert response.status_code == 204
    assert not Quiz.objects.exists()
    log = AuditLog.objects.get()
    assert (log.action, log.actor) == (AuditAction.DELETE, teacher)
    assert log.object_repr == "แบบทดสอบท้ายบทที่ 3 (204111)"
    assert log.changes == {"title": ["แบบทดสอบท้ายบทที่ 3", None], "question_count": [2, None]}


def test_unpublish_before_delete(teacher_client: APIClient, course: Course) -> None:
    """เผยแพร่อยู่ลบไม่ได้ ; ยกเลิกเผยแพร่แล้วไม่มีใครเริ่มทำ → ลบได้ + จดประวัติ"""
    quiz = make_quiz(course, is_published=True, published_at=timezone.now())
    make_question(quiz)
    url = quizzes_url(course, f"{quiz.pk}/")
    assert teacher_client.get(url).data["can_delete"] is False
    response = teacher_client.delete(url)
    assert (response.status_code, response.data["code"]) == (409, "quiz_is_published")
    assert Quiz.objects.exists() and not AuditLog.objects.exists()

    assert teacher_client.post(f"{url}unpublish/").data["can_delete"] is True
    assert teacher_client.delete(url).status_code == 204
    assert not Quiz.objects.exists()
    assert AuditLog.objects.get().action == AuditAction.DELETE


@pytest.mark.parametrize("enrollment_status", ["active", "dropped"])
@pytest.mark.parametrize("attempt_status", ["in_progress", "submitted"])
def test_started_quiz_cannot_be_deleted(
    teacher_client: APIClient,
    course: Course,
    student: User,
    attempt_status: str,
    enrollment_status: str,
) -> None:
    """มีคนเริ่มทำแล้วลบไม่ได้ แม้ยังไม่ส่ง ยกเลิกเผยแพร่แล้ว หรือคนทำถอนไปแล้ว (คำตอบเป็นหลักฐาน)"""
    Enrollment.objects.update_or_create(
        course=course,
        student=student,
        defaults={
            "status": enrollment_status,
            "dropped_at": timezone.now() if enrollment_status == "dropped" else None,
        },
    )
    quiz = make_quiz(course, published_at=timezone.now())
    make_question(quiz)
    attempt = make_attempt(
        quiz,
        student,
        status=attempt_status,
        submitted_at=timezone.now() if attempt_status == "submitted" else None,
    )
    url = quizzes_url(course, f"{quiz.pk}/")
    assert teacher_client.get(url).data["can_delete"] is False

    response = teacher_client.delete(url)

    assert (response.status_code, response.data["code"]) == (409, "quiz_has_attempts")
    assert QuizAttempt.objects.filter(pk=attempt.pk).exists()
    assert not AuditLog.objects.exists()


def test_points_decimal_in_summary(teacher_client: APIClient, course: Course) -> None:
    """คะแนนเต็มส่งเป็นข้อความทศนิยม 2 ตำแหน่ง (แบบเดียวกับ DecimalField ของ DRF)"""
    quiz = make_quiz(course)
    make_question(quiz, "0.25")
    response = teacher_client.get(quizzes_url(course, f"{quiz.pk}/"))
    assert Decimal(response.data["total_points"]) == Decimal("0.25")
    assert response.data["questions"][0]["points"] == "0.25"
