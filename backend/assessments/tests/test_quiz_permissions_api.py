"""
test สิทธิ์ของ API แบบทดสอบฝั่งผู้สอน (ขั้น 5.3 ก)
- ผู้สอนเจ้าของ: ดู + แก้
- ผู้ดูแลระบบ: ดูได้ แก้ได้ 403 quiz_read_only (ตามกติกาเนื้อหาก้อน 4 — block-5.md)
- ผู้สอนวิชาอื่น / ผู้เรียนที่กำลังเรียน: 404 ทั้งดูและแก้ (ฉบับผู้เรียนเป็นขั้น 5.4) ; ยังไม่เข้าสู่ระบบ: 401
- วิชาที่ปิดแล้ว: ผู้สอนแก้ได้ 409 course_closed (ดูยังได้)
"""

import pytest
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import enroll
from accounts.models import User
from assessments.models import Quiz
from assessments.tests.conftest import make_question, make_quiz, quizzes_url
from content.tests.conftest import client_for

pytestmark = pytest.mark.django_db


def write_requests(course: Course) -> list[tuple[str, str, dict]]:
    """คำขอแก้ไขทุกแบบ (วิธี, ที่อยู่, ข้อมูล) — ใช้ตรวจสิทธิ์ครบทุกที่อยู่"""
    quiz = make_quiz(course)
    make_question(quiz)
    return [
        ("post", quizzes_url(course), {"title": "ใหม่"}),
        ("patch", quizzes_url(course, f"{quiz.pk}/"), {"title": "แก้"}),
        ("post", quizzes_url(course, f"{quiz.pk}/publish/"), {}),
        ("post", quizzes_url(course, f"{quiz.pk}/unpublish/"), {}),
        ("delete", quizzes_url(course, f"{quiz.pk}/"), {}),
    ]


def unchanged() -> bool:
    """ไม่มีแบบทดสอบถูกสร้าง / แก้ / เผยแพร่ / ลบ"""
    return (
        Quiz.objects.count() == 1
        and not Quiz.objects.filter(title__in=["ใหม่", "แก้"]).exists()
        and not Quiz.objects.filter(is_published=True).exists()
    )


def test_admin_can_view_but_not_change(admin_client: APIClient, course: Course) -> None:
    requests = write_requests(course)
    quiz = Quiz.objects.get()
    assert admin_client.get(quizzes_url(course)).status_code == 200
    assert admin_client.get(quizzes_url(course, f"{quiz.pk}/")).status_code == 200

    for method, url, data in requests:
        response = getattr(admin_client, method)(url, data)
        assert response.status_code == 403, (method, url)
        assert response.data["code"] == "quiz_read_only"
    assert unchanged()


def test_other_teacher_and_student_get_not_found(
    course: Course, other_teacher: User, student: User
) -> None:
    """ผู้สอนวิชาอื่น / ผู้เรียนที่กำลังเรียนวิชานี้: ทั้งดูและแก้ได้ 404 (ไม่บอกว่ามีอยู่)"""
    enroll(course, student)
    requests = write_requests(course)
    quiz = Quiz.objects.get()
    for user in (other_teacher, student):
        client = client_for(user)
        assert client.get(quizzes_url(course)).status_code == 404
        assert client.get(quizzes_url(course, f"{quiz.pk}/")).status_code == 404
        for method, url, data in requests:
            assert getattr(client, method)(url, data).status_code == 404, (user, method, url)
    assert unchanged()


def test_anonymous_gets_401(course: Course) -> None:
    assert APIClient().get(quizzes_url(course)).status_code == 401


def test_closed_course_is_view_only(teacher_client: APIClient, course: Course) -> None:
    requests = write_requests(course)
    course.is_closed = True
    course.save()
    assert teacher_client.get(quizzes_url(course)).status_code == 200

    for method, url, data in requests:
        response = getattr(teacher_client, method)(url, data)
        assert response.status_code == 409, (method, url)
        assert response.data["code"] == "course_closed"
    assert unchanged()
