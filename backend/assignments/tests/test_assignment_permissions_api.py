"""
test สิทธิ์ของ API งานฝั่งผู้สอน (ขั้น 6.3 — ครบทุกที่อยู่ที่แก้ข้อมูล)
- ผู้สอนเจ้าของ: ดู + แก้
- ผู้ดูแลระบบ: ดูได้ แก้ได้ 403 assignment_read_only (block-6.md)
- ผู้สอนวิชาอื่น / ผู้เรียนที่กำลังเรียน: 404 ทั้งดูและแก้ (ฉบับผู้เรียนเป็นขั้น 6.5) ; ยังไม่เข้าสู่ระบบ: 401
- วิชาที่ปิดแล้ว: ผู้สอนแก้ได้ 409 course_closed (ดูยังได้)
"""

import pytest
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import enroll
from accounts.models import User
from assignments.models import Assignment
from assignments.tests.conftest import assignments_url, make_assignment
from content.tests.conftest import client_for

pytestmark = pytest.mark.django_db


def write_requests(course: Course) -> list[tuple[str, str, dict]]:
    """คำขอแก้ไขทุกแบบ (วิธี, ที่อยู่, ข้อมูล) — เพิ่มที่อยู่ใหม่ที่แก้ข้อมูลได้ ต้องเพิ่มที่นี่ด้วย"""
    assignment = make_assignment(course, description="โจทย์")
    one = assignments_url(course, f"{assignment.pk}/")
    return [
        (
            "post",
            assignments_url(course),
            {"title": "ใหม่", "max_score": "5", "late_policy": "accept_late"},
        ),
        ("patch", one, {"title": "แก้"}),
        ("post", f"{one}publish/", {}),
        ("post", f"{one}unpublish/", {}),
        ("delete", one, {}),
    ]


def unchanged() -> bool:
    """ไม่มีงานถูกสร้าง / แก้ / เผยแพร่ / ลบ"""
    assignment = Assignment.objects.get()
    return assignment.title != "แก้" and not assignment.is_published


def test_admin_can_view_but_not_change(admin: User, course: Course) -> None:
    client = client_for(admin)
    requests = write_requests(course)
    assert client.get(assignments_url(course)).status_code == 200
    detail = assignments_url(course, f"{Assignment.objects.get().pk}/")
    assert client.get(detail).status_code == 200

    for method, url, data in requests:
        response = getattr(client, method)(url, data)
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
            assert getattr(client, method)(url, data).status_code == 404, (user, method, url)
    assert unchanged()


def test_anonymous_gets_401(course: Course) -> None:
    assert APIClient().get(assignments_url(course)).status_code == 401


def test_closed_course_is_view_only(teacher_client: APIClient, course: Course) -> None:
    requests = write_requests(course)
    course.is_closed = True
    course.save()
    assert teacher_client.get(assignments_url(course)).status_code == 200

    for method, url, data in requests:
        response = getattr(teacher_client, method)(url, data)
        assert response.status_code == 409, (method, url)
        assert response.data["code"] == "course_closed"
    assert unchanged()
