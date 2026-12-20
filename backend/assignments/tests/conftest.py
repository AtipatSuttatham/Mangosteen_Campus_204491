"""
ของใช้ร่วมของ test งานที่มอบหมาย — ผู้ใช้ / รายวิชาสมมติชุดเดียวกับ academics/tests/conftest.py
ข้อมูลทั้งหมดเป็นข้อมูลสมมติ (@example.com)
"""

from pathlib import Path

import pytest
from django.core.files.base import ContentFile
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import (  # noqa: F401 — fixture ที่ pytest ค้นหาจากชื่อ
    admin,
    course,
    other_teacher,
    student,
    teacher,
)
from accounts.models import User
from assignments.models import Assignment, AssignmentAttachment, Submission, SubmissionFile
from content.tests.conftest import client_for

CODE = b"print('hello')\n"


@pytest.fixture
def media_in_tmp(settings, tmp_path: Path) -> Path:
    """เก็บไฟล์ที่อัปโหลดใน test ไว้ในโฟลเดอร์ชั่วคราว (ไม่ปน backend/media/)"""
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture
def teacher_client(teacher: User) -> APIClient:  # noqa: F811 — ชื่อพารามิเตอร์ = fixture
    """ผู้สอนเจ้าของวิชา — ส่ง JSON เป็นค่าเริ่มต้น"""
    return client_for(teacher)


def assignments_url(target: Course, action: str = "") -> str:
    """ที่อยู่งานของวิชา (+ ส่วนต่อท้าย เช่น "5/publish/")"""
    return f"/api/v1/courses/{target.pk}/assignments/{action}"


def make_assignment(target: Course, **fields) -> Assignment:
    """สร้างงานตรง ๆ ในฐานข้อมูล (ไม่ผ่าน API)"""
    fields.setdefault("title", "เขียนฟังก์ชันคำนวณเกรดเฉลี่ย")
    fields.setdefault("max_score", 10)
    fields.setdefault("late_policy", "accept_late")
    return Assignment.objects.create(course=target, **fields)


def make_submission(assignment: Assignment, learner: User, **fields) -> Submission:
    """การส่งงาน 1 แถว (รอตรวจ)"""
    fields.setdefault("submitted_at", timezone.now())
    return Submission.objects.create(assignment=assignment, student=learner, **fields)


def make_attachment(assignment: Assignment, name: str = "โจทย์.pdf") -> AssignmentAttachment:
    """ไฟล์ประกอบโจทย์ 1 ไฟล์ — ต้องใช้คู่กับ media_in_tmp เพราะเขียนไฟล์จริง"""
    return AssignmentAttachment.objects.create(
        assignment=assignment,
        file_url=ContentFile(CODE, name=name),
        file_name=name,
        file_size=len(CODE),
        mime_type="application/pdf",
    )


def make_submission_file(submission: Submission, name: str = "gpa.py") -> SubmissionFile:
    """ไฟล์ที่ผู้เรียนส่ง 1 ไฟล์ — ต้องใช้คู่กับ media_in_tmp เพราะเขียนไฟล์จริง"""
    return SubmissionFile.objects.create(
        submission=submission,
        file_url=ContentFile(CODE, name=name),
        file_name=name,
        file_size=len(CODE),
        mime_type="text/x-python",
    )
