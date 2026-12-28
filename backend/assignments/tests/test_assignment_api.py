"""
test API งานของผู้สอน (ขั้น 6.3) — รายการ / สร้าง / แก้ / เผยแพร่ / ลบ
กติกาจาก docs/decisions/block-6.md (งธ1, งผ1) และ docs/api.md §13
"""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import enroll, make_course, make_user
from accounts.models import User
from assignments.models import Assignment, Submission
from assignments.tests.conftest import assignments_url, make_assignment, make_submission
from audit.models import AuditAction, AuditLog
from content.models import Module
from enrollment.models import Enrollment

pytestmark = pytest.mark.django_db

PAYLOAD = {"title": "ฝึกเขียนลูป while", "max_score": "5", "late_policy": "accept_late"}


def grade(submission: Submission) -> None:
    """ตรวจให้คะแนนตรง ๆ ในฐานข้อมูล (API ตรวจงานเป็นขั้น 6.6)"""
    submission.status = "graded"
    submission.score = 8
    submission.graded_at = timezone.now()
    submission.save()


# ---------- รายการ ----------


def test_list_counts_only_active_students(
    teacher_client: APIClient, course: Course, student: User, other_teacher: User
) -> None:
    """ตามลำดับที่สร้าง ; คนที่ถอนแล้วไม่นับใน "ส่งแล้ว x / y คน" แต่ยังทำให้คะแนนเต็มล็อก (งธ1)"""
    first = make_assignment(course, title="งานแรก")
    second = make_assignment(course, title="งานสอง")
    make_assignment(make_course(other_teacher, code="204222"), title="วิชาอื่น")
    dropped = make_user("dropped@example.com", "student")
    enroll(course, student)
    enroll(course, dropped, status="dropped", dropped_at=timezone.now())
    make_submission(first, student)
    grade(make_submission(first, dropped))

    response = teacher_client.get(assignments_url(course))

    assert response.status_code == 200
    assert [row["id"] for row in response.data] == [first.pk, second.pk]
    keys = ("student_count", "submitted_count", "pending_count", "graded_count")
    assert [response.data[0][key] for key in keys] == [1, 1, 1, 1]
    assert response.data[0]["max_score_locked"] is True
    assert [response.data[1][key] for key in keys] == [1, 0, 0, 0]
    assert response.data[1]["max_score_locked"] is False


def test_list_query_count_does_not_grow(
    teacher_client: APIClient, course: Course, django_assert_num_queries
) -> None:
    """จำนวนคำสั่งฐานข้อมูลคงที่ ไม่ว่ามีกี่งาน"""
    make_assignment(course)
    with CaptureQueriesContext(connection) as one:
        teacher_client.get(assignments_url(course))
    for _ in range(4):
        make_assignment(course)
    with django_assert_num_queries(len(one)):
        teacher_client.get(assignments_url(course))


# ---------- สร้าง ----------


def test_create_draft_with_defaults(
    teacher_client: APIClient, course: Course, teacher: User
) -> None:
    """งานใหม่เป็นร่าง ; ไม่ส่งช่องที่ไม่บังคับ = ไม่มีโจทย์ ไม่มีกำหนดส่ง ไม่อยู่ในบทใด"""
    response = teacher_client.post(assignments_url(course), PAYLOAD)

    assert response.status_code == 201
    data = response.data
    assert (data["is_published"], data["published_at"], data["can_delete"]) == (False, None, True)
    assert (data["description"], data["due_at"], data["module"]) == ("", None, None)
    assert data["max_score"] == "5.00"
    assert Assignment.objects.get().created_by == teacher


def test_create_with_all_fields(teacher_client: APIClient, course: Course) -> None:
    """กำหนดส่งที่ผ่านไปแล้วบันทึกได้ (บันทึกงานย้อนหลัง — หน้าจอเป็นคนเตือน)"""
    module = Module.objects.create(course=course, title="บทที่ 4 ฟังก์ชัน")
    past = timezone.now() - timedelta(days=1)
    response = teacher_client.post(
        assignments_url(course),
        {**PAYLOAD, "description": "ทำข้อ **1–3**", "module": module.pk, "due_at": past},
    )
    assert response.status_code == 201
    assert (response.data["module"], response.data["module_title"]) == (module.pk, module.title)
    # JSON เก็บเวลาละเอียดแค่มิลลิวินาที จึงเทียบแบบต่างกันได้ไม่ถึง 1 วินาที
    assert abs(Assignment.objects.get().due_at - past) < timedelta(seconds=1)


@pytest.mark.parametrize(
    ("change", "field", "code"),
    [
        ({"title": "   "}, "title", "blank"),
        ({"title": "ก" * 201}, "title", "max_length"),
        ({"max_score": "0"}, "max_score", "min_value"),
        ({"max_score": "-1"}, "max_score", "min_value"),
        ({"max_score": "NaN"}, "max_score", "invalid"),
        ({"late_policy": "deduct"}, "late_policy", "invalid_choice"),
        ({"due_at": "พรุ่งนี้"}, "due_at", "invalid"),
        ({"module": 999999}, "module", "does_not_exist"),
    ],
)
def test_create_rejects_bad_fields(
    teacher_client: APIClient, course: Course, change: dict, field: str, code: str
) -> None:
    response = teacher_client.post(assignments_url(course), {**PAYLOAD, **change})
    assert response.status_code == 400
    assert response.data["fields"] == {field: [code]}
    assert not Assignment.objects.exists()


def test_create_requires_teacher_choices(teacher_client: APIClient, course: Course) -> None:
    """late_policy ต้องส่งเสมอ — มีผลโดยตรงว่าผู้เรียนส่งได้หรือไม่ได้ จึงไม่เดาให้"""
    response = teacher_client.post(assignments_url(course), {})
    assert set(response.data["fields"]) == {"title", "max_score", "late_policy"}


def test_module_of_another_course_is_rejected(
    teacher_client: APIClient, course: Course, teacher: User
) -> None:
    module = Module.objects.create(course=make_course(teacher, code="204222"), title="บทอื่น")
    response = teacher_client.post(assignments_url(course), {**PAYLOAD, "module": module.pk})
    assert response.data["fields"] == {"module": ["does_not_exist"]}


# ---------- แก้ ----------


def test_max_score_locks_after_first_grade(
    teacher_client: APIClient, course: Course, student: User
) -> None:
    """งธ1: รอตรวจยังแก้ได้ ; ตรวจแล้ว 1 คน → แก้ไม่ได้ แต่ช่องอื่นแก้ได้แม้ส่งคะแนนเต็มเดิมมาด้วย"""
    assignment = make_assignment(course, title="ชื่อเดิม")
    submission = make_submission(assignment, student)
    url = assignments_url(course, f"{assignment.pk}/")
    assert teacher_client.patch(url, {"max_score": "20"}).status_code == 200

    grade(submission)
    response = teacher_client.patch(url, {"max_score": "10", "title": "ชื่อใหม่"})
    assert (response.status_code, response.data["code"]) == (409, "assignment_max_score_locked")
    assignment.refresh_from_db()
    assert (assignment.max_score, assignment.title) == (Decimal("20"), "ชื่อเดิม")

    response = teacher_client.patch(url, {"max_score": "20.00", "title": "ชื่อใหม่"})
    assert (response.status_code, response.data["title"]) == (200, "ชื่อใหม่")


def test_changing_due_date_keeps_late_marks(
    teacher_client: APIClient, course: Course, student: User
) -> None:
    """เลื่อน / ล้างกำหนดส่งได้แม้มีคนส่งแล้ว และป้ายส่งช้าที่เก็บไว้ไม่เปลี่ยน"""
    assignment = make_assignment(course, due_at=timezone.now())
    submission = make_submission(assignment, student, is_late=True)
    response = teacher_client.patch(assignments_url(course, f"{assignment.pk}/"), {"due_at": None})
    assert (response.status_code, response.data["due_at"]) == (200, None)
    submission.refresh_from_db()
    assert submission.is_late is True


def test_assignment_of_another_course_is_not_found(
    teacher_client: APIClient, course: Course, teacher: User
) -> None:
    """รหัสงานของอีกวิชา (แม้ผู้สอนคนเดียวกัน) ผ่านที่อยู่ของวิชานี้ → 404"""
    other = make_assignment(make_course(teacher, code="204222"))
    url = assignments_url(course, f"{other.pk}/")
    assert teacher_client.get(url).status_code == 404
    assert teacher_client.patch(url, {"title": "แก้"}).status_code == 404
    assert teacher_client.delete(url).status_code == 404


# ---------- เผยแพร่ ----------


def test_publish_keeps_first_publish_time(teacher_client: APIClient, course: Course) -> None:
    """เผยแพร่ → ยกเลิก → เผยแพร่ใหม่: published_at เป็นเวลาครั้งแรกเสมอ ; กดซ้ำได้ 200"""
    assignment = make_assignment(course, description="โจทย์")
    publish = assignments_url(course, f"{assignment.pk}/publish/")
    unpublish = assignments_url(course, f"{assignment.pk}/unpublish/")

    first = teacher_client.post(publish)
    assert (first.status_code, first.data["is_published"]) == (200, True)
    assert first.data["can_delete"] is False
    assert teacher_client.post(publish).status_code == 200

    hidden = teacher_client.post(unpublish)
    assert (hidden.data["is_published"], hidden.data["can_delete"]) == (False, True)
    assert teacher_client.post(publish).data["published_at"] == first.data["published_at"]


def test_empty_assignment_cannot_be_public(teacher_client: APIClient, course: Course) -> None:
    """งผ1: ไม่มีทั้งโจทย์และไฟล์แนบ เผยแพร่ไม่ได้ ; เผยแพร่แล้วลบโจทย์จนว่างก็ไม่ได้ (ร่างทำได้)"""
    assignment = make_assignment(course)
    url = assignments_url(course, f"{assignment.pk}/")
    response = teacher_client.post(f"{url}publish/")
    assert (response.status_code, response.data["code"]) == (409, "assignment_empty")

    teacher_client.patch(url, {"description": "โจทย์"})
    assert teacher_client.post(f"{url}publish/").status_code == 200
    response = teacher_client.patch(url, {"description": ""})
    assert (response.status_code, response.data["code"]) == (409, "assignment_empty")

    teacher_client.post(f"{url}unpublish/")
    assert teacher_client.patch(url, {"description": ""}).status_code == 200


# ---------- ลบ ----------


def test_delete_draft_writes_audit_log(
    teacher_client: APIClient, course: Course, teacher: User
) -> None:
    """ลบร่างได้ + จดประวัติพร้อมรหัสวิชา ; แก้งานไม่จด (จดเฉพาะการลบ)"""
    assignment = make_assignment(course, title="งานทดลอง")
    teacher_client.patch(assignments_url(course, f"{assignment.pk}/"), {"max_score": "7"})
    assert not AuditLog.objects.exists()

    response = teacher_client.delete(assignments_url(course, f"{assignment.pk}/"))

    assert response.status_code == 204
    assert not Assignment.objects.exists()
    log = AuditLog.objects.get()
    assert (log.actor, log.action) == (teacher, AuditAction.DELETE)
    assert log.object_repr == f"งานทดลอง ({course.code})"
    assert log.changes == {"title": ["งานทดลอง", None], "attachment_count": [0, None]}


def test_unpublish_before_delete(teacher_client: APIClient, course: Course) -> None:
    """เผยแพร่อยู่ลบไม่ได้ ; ยกเลิกเผยแพร่แล้วไม่มีคนส่ง → ลบได้ + จดประวัติ"""
    assignment = make_assignment(
        course, description="โจทย์", is_published=True, published_at=timezone.now()
    )
    url = assignments_url(course, f"{assignment.pk}/")
    response = teacher_client.delete(url)
    assert (response.status_code, response.data["code"]) == (409, "assignment_is_published")
    assert Assignment.objects.exists() and not AuditLog.objects.exists()

    teacher_client.post(f"{url}unpublish/")
    assert teacher_client.delete(url).status_code == 204
    assert not Assignment.objects.exists()
    assert AuditLog.objects.get().action == AuditAction.DELETE


@pytest.mark.parametrize("enrollment_status", ["active", "dropped"])
def test_submitted_assignment_cannot_be_deleted(
    teacher_client: APIClient, course: Course, student: User, enrollment_status: str
) -> None:
    """มีคนส่งแล้วลบไม่ได้ แม้ยกเลิกเผยแพร่ หรือคนส่งถอนไปแล้ว (งานและคะแนนของเขายังเป็นหลักฐาน)"""
    Enrollment.objects.create(
        course=course,
        student=student,
        status=enrollment_status,
        dropped_at=timezone.now() if enrollment_status == "dropped" else None,
    )
    assignment = make_assignment(course, published_at=timezone.now())
    submission = make_submission(assignment, student)
    url = assignments_url(course, f"{assignment.pk}/")
    assert teacher_client.get(url).data["can_delete"] is False

    response = teacher_client.delete(url)

    assert (response.status_code, response.data["code"]) == (409, "assignment_has_submissions")
    assert Submission.objects.filter(pk=submission.pk).exists()
    assert not AuditLog.objects.exists()
