"""
test สิทธิ์ของ API งานฝั่งผู้สอน (ขั้น 6.3 — ครบทุกที่อยู่ที่แก้ข้อมูล)
- ผู้สอนเจ้าของ: ดู + แก้
- ผู้ดูแลระบบ: ดูได้ แก้ได้ 403 assignment_read_only (block-6.md)
- ผู้สอนวิชาอื่น / ผู้เรียนที่กำลังเรียน: 404 ทั้งดูและแก้ ; ยังไม่เข้าสู่ระบบ: 401
  (วิชาใน test นี้ยังไม่เผยแพร่ ผู้เรียนจึงได้ 404 ทั้งหมด —
  GET ฉบับผู้เรียนทดสอบใน test_student_assignment_api.py)
- วิชาที่ปิดแล้ว: ผู้สอนแก้ได้ 409 course_closed (ดูยังได้)
"""

from pathlib import Path

import pytest
from rest_framework.response import Response
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import enroll
from accounts.models import User
from assignments.models import Assignment, AssignmentAttachment
from assignments.tests.conftest import assignments_url, make_assignment, make_attachment
from content.tests.conftest import client_for
from content.tests.samples import upload

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def temporary_media(media_in_tmp: Path) -> None:
    """ทุก test ในไฟล์นี้มีไฟล์แนบจริง 1 ไฟล์ — เก็บในโฟลเดอร์ชั่วคราว"""


def write_requests(course: Course) -> list[tuple[str, str, dict]]:
    """คำขอแก้ไขทุกแบบ (วิธี, ที่อยู่, ข้อมูล) — เพิ่มที่อยู่ใหม่ที่แก้ข้อมูลได้ ต้องเพิ่มที่นี่ด้วย"""
    assignment = make_assignment(course, description="โจทย์")
    attachment = make_attachment(assignment)
    one = assignments_url(course, f"{assignment.pk}/")
    attachment_url = f"/api/v1/courses/{course.pk}/assignment-attachments/{attachment.pk}/"
    return [
        (
            "post",
            assignments_url(course),
            {"title": "ใหม่", "max_score": "5", "late_policy": "accept_late"},
        ),
        ("patch", one, {"title": "แก้"}),
        ("post", f"{one}publish/", {}),
        ("post", f"{one}unpublish/", {}),
        ("post", f"{one}attachments/", {"file": upload("โจทย์.txt")}),
        ("delete", attachment_url, {}),
        ("delete", one, {}),
    ]


def unchanged() -> bool:
    """ไม่มีงานถูกสร้าง / แก้ / เผยแพร่ / ลบ และไฟล์แนบยังมี 1 ไฟล์เท่าเดิม"""
    assignment = Assignment.objects.get()
    return (
        assignment.title != "แก้"
        and not assignment.is_published
        and AssignmentAttachment.objects.count() == 1
    )


def send(client: APIClient, method: str, url: str, data: dict) -> Response:
    """ส่งคำขอ — ที่อยู่แนบไฟล์ส่งแบบ multipart ที่เหลือส่ง JSON"""
    if "file" in data:
        return client.post(url, data, format="multipart")
    return getattr(client, method)(url, data)


def test_admin_can_view_but_not_change(admin: User, course: Course) -> None:
    client = client_for(admin)
    requests = write_requests(course)
    assert client.get(assignments_url(course)).status_code == 200
    detail = assignments_url(course, f"{Assignment.objects.get().pk}/")
    assert client.get(detail).status_code == 200

    for method, url, data in requests:
        response = send(client, method, url, data)
        assert response.status_code == 403, (method, url)
        assert response.data["code"] == "assignment_read_only"
    assert unchanged()


def test_other_teacher_and_student_get_not_found(
    course: Course, other_teacher: User, student: User
) -> None:
    """ทั้งดูและแก้ได้ 404 (ไม่บอกว่ามีอยู่)"""
    enroll(course, student)
    requests = write_requests(course)
    detail = assignments_url(course, f"{Assignment.objects.get().pk}/")
    for user in (other_teacher, student):
        client = client_for(user)
        assert client.get(assignments_url(course)).status_code == 404
        assert client.get(detail).status_code == 404
        for method, url, data in requests:
            assert send(client, method, url, data).status_code == 404, (user, method, url)
    assert unchanged()


def test_anonymous_gets_401(course: Course) -> None:
    assert APIClient().get(assignments_url(course)).status_code == 401


def test_closed_course_is_view_only(teacher_client: APIClient, course: Course) -> None:
    requests = write_requests(course)
    course.is_closed = True
    course.save()
    assert teacher_client.get(assignments_url(course)).status_code == 200

    for method, url, data in requests:
        response = send(teacher_client, method, url, data)
        assert response.status_code == 409, (method, url)
        assert response.data["code"] == "course_closed"
    assert unchanged()
