"""
test ของหน้าแบบทดสอบใน Django admin (assessments/admin.py) — ทุกตารางดูได้อย่างเดียว
(กติกาข้ามก้อน: แก้ข้อมูลต้องผ่าน API ที่ตรวจสิทธิ์ / ล็อกการแก้ / จด AuditLog)
"""

import pytest
from django.test import Client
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

pytestmark = pytest.mark.django_db


@pytest.fixture
def admin_client() -> Client:
    """ตัวจำลองเบราว์เซอร์ที่เข้าสู่ระบบหน้า /admin/ แล้ว (นักพัฒนา)"""
    superuser = User.objects.create_superuser(
        email="root@example.com",
        student_or_staff_id=id_for("root@example.com"),
        password="x-strong-pass-1",
    )
    client = Client()
    client.force_login(superuser)
    return client


@pytest.fixture
def rows() -> dict[str, object]:
    """ข้อมูลสมมติ 1 แถวในทุกตารางของแบบทดสอบ"""
    teacher = User.objects.create_user(
        email="teacher@example.com",
        student_or_staff_id=id_for("teacher@example.com"),
        password="x-strong-pass-1",
        role=User.Role.TEACHER,
    )
    student = User.objects.create_user(
        email="student@example.com",
        student_or_staff_id=id_for("student@example.com"),
        password="x-strong-pass-1",
        role=User.Role.STUDENT,
    )
    course = Course.objects.create(
        academic_year=2569, semester=1, code="204111", name="Python พื้นฐาน", teacher=teacher
    )
    quiz = Quiz.objects.create(course=course, title="แบบทดสอบท้ายบทที่ 3")
    question = Question.objects.create(quiz=quiz, question_type="mcq", text="โค้ดนี้พิมพ์อะไร")
    attempt = QuizAttempt.objects.create(
        quiz=quiz, student=student, attempt_number=1, started_at=timezone.now()
    )
    return {
        "quiz": quiz,
        "question": question,
        "questionmedia": QuestionMedia.objects.create(
            question=question, media_type="youtube", external_url="https://youtu.be/abc"
        ),
        "choice": Choice.objects.create(question=question, text="7", is_correct=True),
        "matchingpair": MatchingPair.objects.create(
            question=question, left_text="5", right_text="int"
        ),
        "quizattempt": attempt,
        "answer": Answer.objects.create(attempt=attempt, question=question),
    }


MODELS = ["quiz", "question", "questionmedia", "choice", "matchingpair", "quizattempt", "answer"]


@pytest.mark.parametrize("model", MODELS)
def test_list_and_detail_pages_load_read_only(admin_client: Client, rows: dict, model: str) -> None:
    """หน้ารายการ ค้นหา และรายละเอียดเปิดได้ ; รายละเอียดไม่มีปุ่มบันทึก"""
    obj = rows[model]
    assert admin_client.get(f"/admin/assessments/{model}/").status_code == 200
    assert admin_client.get(f"/admin/assessments/{model}/?q=204111").status_code == 200
    response = admin_client.get(f"/admin/assessments/{model}/{obj.pk}/change/")
    assert response.status_code == 200
    assert 'name="_save"' not in response.content.decode()


@pytest.mark.parametrize("model", MODELS)
def test_cannot_add_or_delete(admin_client: Client, rows: dict, model: str) -> None:
    """เพิ่ม / ลบ ผ่านหน้า /admin/ ไม่ได้ (403)"""
    obj = rows[model]
    assert admin_client.get(f"/admin/assessments/{model}/add/").status_code == 403
    assert admin_client.get(f"/admin/assessments/{model}/{obj.pk}/delete/").status_code == 403
