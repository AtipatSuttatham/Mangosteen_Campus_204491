"""
test API อ่านไฟล์โค้ด / ข้อความมาแสดงในหน้าตรวจ (ขั้น 6.6 — งร1) — GET …/submission-files/{id}/text/
กติกาจาก docs/decisions/block-6.md (งน1 ดูไฟล์ในหน้า, .ipynb ดาวน์โหลดอย่างเดียว) และ docs/api.md §15
"""

from pathlib import Path

import pytest
from django.core.files.base import ContentFile
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import enroll, make_course
from accounts.models import User
from assignments.grading_services import TEXT_PREVIEW_MAX_BYTES
from assignments.models import Assignment, Submission, SubmissionFile
from assignments.tests.conftest import make_assignment, make_submission
from content.tests.conftest import client_for

pytestmark = pytest.mark.django_db

CODE = 'def calculate_gpa(scores):\n    """คืนค่าเกรดเฉลี่ย"""\n'.encode()


@pytest.fixture(autouse=True)
def temporary_media(media_in_tmp: Path) -> Path:
    return media_in_tmp


@pytest.fixture
def submission(course: Course, student: User) -> Submission:
    enroll(course, student)
    assignment: Assignment = make_assignment(course, is_published=True, published_at=timezone.now())
    return make_submission(assignment, student)


def add_file(
    submission: Submission, content: bytes, name: str = "gpa.py", mime: str = "text/x-python"
) -> SubmissionFile:
    return SubmissionFile.objects.create(
        submission=submission,
        file_url=ContentFile(content, name=name),
        file_name=name,
        file_size=len(content),
        mime_type=mime,
    )


def text_url(course: Course, file: SubmissionFile) -> str:
    return f"/api/v1/courses/{course.pk}/submission-files/{file.pk}/text/"


class TestTextPreview:
    def test_returns_utf8_text(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        file = add_file(submission, CODE)
        response = teacher_client.get(text_url(course, file))
        assert response.status_code == 200
        assert response.data == {"id": file.pk, "file_name": "gpa.py", "text": CODE.decode()}

    def test_strips_bom(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        """Notepad บน Windows ใส่ BOM ต้นไฟล์ — ไม่ให้ขึ้นเป็นตัวแปลกที่บรรทัดแรก"""
        file = add_file(submission, b"\xef\xbb\xbfhello\n", "a.txt", "text/plain")
        assert teacher_client.get(text_url(course, file)).data["text"] == "hello\n"

    @pytest.mark.parametrize(
        ("name", "mime"),
        [("a.csv", "text/csv"), ("Main.java", "text/x-java"), ("main.c", "text/x-c")],
    )
    def test_other_text_types(
        self, teacher_client: APIClient, course: Course, submission: Submission, name, mime
    ) -> None:
        file = add_file(submission, b"x,y\n1,2\n", name, mime)
        assert teacher_client.get(text_url(course, file)).status_code == 200

    @pytest.mark.parametrize(
        ("name", "mime"),
        [("a.ipynb", "application/x-ipynb+json"), ("a.pdf", "application/pdf")],
    )
    def test_non_text_types_are_unavailable(
        self, teacher_client: APIClient, course: Course, submission: Submission, name, mime
    ) -> None:
        """.ipynb ดาวน์โหลดอย่างเดียว (block-6.md) ; PDF / รูปเปิดด้วยลิงก์ปกติ"""
        file = add_file(submission, b'{"cells": []}', name, mime)
        response = teacher_client.get(text_url(course, file))
        assert response.status_code == 409
        assert response.data["code"] == "file_preview_unavailable"

    def test_non_utf8_is_unavailable(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        """ไฟล์ที่บันทึกเป็น TIS-620 อ่านเป็น UTF-8 ไม่ได้ → ให้ดาวน์โหลดแทน (ไม่แสดงตัวอักษรเพี้ยน)"""
        file = add_file(submission, "สวัสดี".encode("tis-620"), "a.txt", "text/plain")
        assert teacher_client.get(text_url(course, file)).data["code"] == "file_preview_unavailable"

    def test_too_large(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        file = add_file(submission, b"a" * (TEXT_PREVIEW_MAX_BYTES + 1), "big.txt", "text/plain")
        response = teacher_client.get(text_url(course, file))
        assert response.status_code == 409
        assert response.data["code"] == "file_preview_too_large"

    def test_exactly_at_limit_is_shown(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        file = add_file(submission, b"a" * TEXT_PREVIEW_MAX_BYTES, "big.txt", "text/plain")
        assert teacher_client.get(text_url(course, file)).status_code == 200

    def test_admin_can_view(self, admin: User, course: Course, submission: Submission) -> None:
        file = add_file(submission, CODE)
        assert client_for(admin).get(text_url(course, file)).status_code == 200

    @pytest.mark.parametrize("who", ["other_teacher", "student"])
    def test_others_get_404(
        self, request, who: str, course: Course, submission: Submission
    ) -> None:
        """ผู้เรียน (แม้เจ้าของไฟล์) ไม่ใช้ที่อยู่นี้ ; ผู้สอนวิชาอื่น → ไม่พบ"""
        file = add_file(submission, CODE)
        user = client_for(request.getfixturevalue(who))
        assert user.get(text_url(course, file)).status_code == 404

    def test_file_of_another_course_is_404(
        self, teacher_client: APIClient, teacher: User, course: Course, submission: Submission
    ) -> None:
        file = add_file(submission, CODE)
        other = make_course(teacher, code="204112")
        assert teacher_client.get(text_url(other, file)).status_code == 404
