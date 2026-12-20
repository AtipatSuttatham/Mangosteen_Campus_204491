"""
test API ไฟล์ประกอบโจทย์ (ขั้น 6.3) — แนบ / ลบ
กติกาจาก docs/decisions/block-6.md (งป1, งผ1, งฝ1, กป1) และ docs/api.md §13.3
"""

from pathlib import Path
from unittest import mock

import pytest
from django.core.files.storage import FileSystemStorage
from rest_framework.response import Response
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import make_course
from accounts.models import User
from assignments import services
from assignments.file_types import ATTACHMENT_MAX
from assignments.models import Assignment, AssignmentAttachment
from assignments.tests.conftest import assignments_url, make_assignment, make_attachment
from content.models import Module
from content.tests.samples import upload

pytestmark = pytest.mark.django_db

NOTEBOOK = b'{"cells": [], "nbformat": 4}'


def stored_files(root: Path) -> list[Path]:
    return [path for path in root.rglob("*") if path.is_file()]


def attach(client: APIClient, assignment: Assignment, name: str, data: bytes | None) -> Response:
    url = assignments_url(assignment.course, f"{assignment.pk}/attachments/")
    return client.post(url, {"file": upload(name, data)}, format="multipart")


def attachment_url(course: Course, attachment: AssignmentAttachment) -> str:
    return f"/api/v1/courses/{course.pk}/assignment-attachments/{attachment.pk}/"


# ---------- แนบ ----------


@pytest.mark.parametrize(
    ("name", "data", "mime"),
    [
        ("โจทย์.txt", None, "text/plain"),
        ("if-elif-else.mp4", None, "video/mp4"),
        ("คะแนน.csv", "ชื่อ,คะแนน\nสมใจ,9\n".encode(), "text/csv"),
        ("Main.JAVA", b"class Main {}", "text/x-java"),
        ("main.c", b"int main(void) { return 0; }", "text/x-c"),
        ("lab.ipynb", NOTEBOOK, "application/x-ipynb+json"),
        ("lab-bom.ipynb", b"\xef\xbb\xbf\n" + NOTEBOOK, "application/x-ipynb+json"),
    ],
)
def test_attach_allowed_types(
    teacher_client: APIClient,
    course: Course,
    media_in_tmp: Path,
    name: str,
    data: bytes | None,
    mime: str,
) -> None:
    """ไฟล์เนื้อหาทุกชนิด + โค้ด / ข้อมูล 4 ชนิด (งฝ1) ; ชนิดมาจากตารางของระบบ ไม่ใช่ที่เบราว์เซอร์ส่ง"""
    assignment = make_assignment(course)
    response = attach(teacher_client, assignment, name, data)

    assert response.status_code == 201, response.data
    assert (response.data["file_name"], response.data["mime_type"]) == (name, mime)
    assert response.data["file_link"] and response.data["download_link"]
    saved = AssignmentAttachment.objects.get()
    assert saved.file_url.name.startswith(f"assignments/{course.pk}/")
    assert saved.file_size == len(stored_files(media_in_tmp)[0].read_bytes())
    # งานที่ดึงมาเห็นไฟล์แนบด้วย
    detail = teacher_client.get(assignments_url(course, f"{assignment.pk}/"))
    assert [a["id"] for a in detail.data["attachments"]] == [saved.pk]


@pytest.mark.parametrize(
    ("name", "data", "code"),
    [
        ("หน้าเว็บ.html", b"<script>", "assignment_file_type_not_allowed"),
        ("ไม่มีนามสกุล", b"x", "assignment_file_type_not_allowed"),
        ("โปรแกรม.c", b"MZ\x00\x00", "content_file_mismatch"),
        ("ข้อความ.ipynb", b"print(1)", "content_file_mismatch"),
        ("ว่าง.csv", b"", "content_file_empty"),
    ],
)
def test_reject_bad_files(
    teacher_client: APIClient,
    course: Course,
    media_in_tmp: Path,
    name: str,
    data: bytes,
    code: str,
) -> None:
    response = attach(teacher_client, make_assignment(course), name, data)
    assert (response.status_code, response.data["code"]) == (400, code)
    assert not AssignmentAttachment.objects.exists() and not stored_files(media_in_tmp)


def test_reject_too_large_file(
    teacher_client: APIClient, course: Course, media_in_tmp: Path, settings
) -> None:
    settings.CONTENT_MAX_BYTES = 10
    response = attach(teacher_client, make_assignment(course), "โค้ด.java", b"x" * 11)
    assert (response.status_code, response.data["code"]) == (400, "content_file_too_large")


def test_code_types_are_still_rejected_as_course_content(
    teacher_client: APIClient, course: Course
) -> None:
    """ชนิดที่เพิ่มให้งานไม่หลุดไปถึงเนื้อหาของก้อน 4 (กข1)"""
    module = Module.objects.create(course=course, title="บทที่ 1")
    response = teacher_client.post(
        f"/api/v1/courses/{course.pk}/modules/{module.pk}/contents/file/",
        {"file": upload("a.csv", b"a,b")},
        format="multipart",
    )
    assert response.data["code"] == "content_file_type_not_allowed"


def test_attachment_limit(teacher_client: APIClient, course: Course, media_in_tmp: Path) -> None:
    """งป1: ไม่เกิน 10 ไฟล์ต่องาน — ไฟล์ที่ 11 ถูกปฏิเสธก่อนเก็บ"""
    assignment = make_assignment(course)
    for number in range(ATTACHMENT_MAX - 1):
        make_attachment(assignment, f"โจทย์{number}.pdf")
    assert attach(teacher_client, assignment, "โจทย์.txt", None).status_code == 201

    response = attach(teacher_client, assignment, "โจทย์.txt", None)
    assert (response.status_code, response.data["code"]) == (409, "assignment_attachment_limit")
    assert len(stored_files(media_in_tmp)) == ATTACHMENT_MAX


def test_file_is_removed_when_limit_is_reached_during_upload(
    teacher_client: APIClient, course: Course, media_in_tmp: Path
) -> None:
    """อีกแท็บแนบจนครบระหว่างที่ไฟล์นี้กำลังเก็บ → ตรวจซ้ำตอนล็อกแล้วปฏิเสธ และลบไฟล์ที่เพิ่งเก็บ"""
    assignment = make_assignment(course)
    real_store = services.store_attachment

    def store_then_fill(*args):
        result = real_store(*args)
        for number in range(ATTACHMENT_MAX):
            make_attachment(assignment, f"อีกแท็บ{number}.pdf")
        return result

    with mock.patch.object(services, "store_attachment", store_then_fill):
        response = attach(teacher_client, assignment, "โจทย์.txt", None)

    assert response.data["code"] == "assignment_attachment_limit"
    assert len(stored_files(media_in_tmp)) == ATTACHMENT_MAX


def test_storage_failure_returns_503(
    teacher_client: APIClient, course: Course, media_in_tmp: Path
) -> None:
    """ที่เก็บไฟล์เต็ม / ใช้ไม่ได้ → 503 และไม่มีแถว"""
    with mock.patch.object(FileSystemStorage, "_save", side_effect=OSError("full")):
        response = attach(teacher_client, make_assignment(course), "โจทย์.txt", None)
    assert (response.status_code, response.data["code"]) == (503, "file_upload_failed")
    assert not AssignmentAttachment.objects.exists()


def test_missing_file_field(teacher_client: APIClient, course: Course) -> None:
    url = assignments_url(course, f"{make_assignment(course).pk}/attachments/")
    response = teacher_client.post(url, {}, format="multipart")
    assert (response.status_code, response.data["fields"]) == (400, {"file": ["required"]})


# ---------- ลบ ----------


def test_delete_attachment_removes_file(
    teacher_client: APIClient,
    course: Course,
    media_in_tmp: Path,
    django_capture_on_commit_callbacks,
) -> None:
    attachment = make_attachment(make_assignment(course))
    with django_capture_on_commit_callbacks(execute=True):
        response = teacher_client.delete(attachment_url(course, attachment))
    assert response.status_code == 204
    assert not AssignmentAttachment.objects.exists() and not stored_files(media_in_tmp)


def test_last_attachment_of_public_assignment_without_description(
    teacher_client: APIClient, course: Course, media_in_tmp: Path
) -> None:
    """งผ1: งานที่มีแต่ไฟล์แนบเผยแพร่ได้ ; เผยแพร่อยู่จะลบไฟล์สุดท้ายไม่ได้ (เหลืองานเปล่า)"""
    assignment = make_assignment(course)
    first, second = make_attachment(assignment), make_attachment(assignment)
    publish = assignments_url(course, f"{assignment.pk}/publish/")
    assert teacher_client.post(publish).status_code == 200

    assert teacher_client.delete(attachment_url(course, first)).status_code == 204
    response = teacher_client.delete(attachment_url(course, second))
    assert (response.status_code, response.data["code"]) == (409, "assignment_empty")
    assert AssignmentAttachment.objects.get() == second


def test_attachment_of_another_course_is_not_found(
    teacher_client: APIClient, course: Course, teacher: User, media_in_tmp: Path
) -> None:
    other = make_attachment(make_assignment(make_course(teacher, code="204222")))
    assert teacher_client.delete(attachment_url(course, other)).status_code == 404
