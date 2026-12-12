"""
ของใช้ร่วมของ test API แบบทดสอบ (ขั้น 5.3)
ใช้ผู้ใช้สมมติ / ตัวสร้างวิชาชุดเดียวกับ test API รายวิชา (academics/tests/conftest.py) และตัวสร้างเครื่อง
ที่ส่ง JSON ของ content/tests/conftest.py ; ข้อมูลทั้งหมดเป็นข้อมูลสมมติ (@example.com)
(test_models.py / test_admin.py มี fixture ชื่อซ้ำของตัวเอง — pytest ใช้ของในไฟล์นั้นก่อน)
"""

from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import (  # noqa: F401 — fixture ที่ pytest ค้นหาจากชื่อ
    admin,
    course,
    make_course,
    other_teacher,
    student,
    teacher,
)
from accounts.models import User
from assessments.models import Question, Quiz, QuizAttempt
from content.tests.conftest import client_for


@pytest.fixture
def admin_client(admin: User) -> APIClient:  # noqa: F811 — ชื่อพารามิเตอร์ = fixture
    return client_for(admin)


@pytest.fixture
def teacher_client(teacher: User) -> APIClient:  # noqa: F811 — ชื่อพารามิเตอร์ = fixture
    return client_for(teacher)


def quizzes_url(target: Course, action: str = "") -> str:
    """ที่อยู่แบบทดสอบของวิชา (+ ส่วนต่อท้าย เช่น "5/publish/")"""
    return f"/api/v1/courses/{target.pk}/quizzes/{action}"


def make_quiz(target: Course, title: str = "แบบทดสอบท้ายบทที่ 3", **fields) -> Quiz:
    """สร้างแบบทดสอบตรง ๆ ในฐานข้อมูล (ไม่ผ่าน API)"""
    return Quiz.objects.create(course=target, title=title, **fields)


def make_question(quiz: Quiz, points: str = "1", **fields) -> Question:
    """สร้างคำถามปรนัยตรง ๆ ในฐานข้อมูล (คำถามผ่าน API เพิ่มในขั้น 5.3 ข)"""
    fields.setdefault("question_type", "mcq")
    fields.setdefault("text", "โค้ดนี้พิมพ์อะไร")
    return Question.objects.create(quiz=quiz, points=Decimal(points), **fields)


def make_attempt(quiz: Quiz, learner: User, number: int = 1, **fields) -> QuizAttempt:
    """การทำ 1 ครั้ง (กำลังทำ) — ใช้จำลองว่า "มีผู้เรียนทำแล้ว" """
    return QuizAttempt.objects.create(
        quiz=quiz, student=learner, attempt_number=number, started_at=timezone.now(), **fields
    )
