"""
ตัวตรวจสิทธิ์ของ API แบบทดสอบฝั่งผู้สอน (ขั้น 5.3) — แยก "ดู" กับ "แก้" แบบเดียวกับ content/access.py
อ้างอิง: docs/api.md §11 และ docs/decisions/block-5.md ("ผู้ดูแลระบบ" ในค่ามาตรฐานที่ Claude เลือก)

- ดู (รายการ + รายละเอียดพร้อมคำตอบที่ถูก): ผู้สอนเจ้าของวิชา + ผู้ดูแลระบบ
- แก้ (สร้าง / แก้ / ลบ / เผยแพร่): ผู้สอนเจ้าของวิชาเท่านั้น
  ผู้ดูแลระบบ → 403 quiz_read_only (ตามกติกาเนื้อหาของก้อน 4 — ผู้ดูแลระบบไม่จัดการเนื้อหาการสอน)
- คนอื่น (ผู้สอนวิชาอื่น / ผู้เรียน) → 404 ไม่บอกว่ามีวิชานี้ (ฉบับผู้เรียนเป็นขั้น 5.4)
- วิชาที่ปิดแล้วแก้ไม่ได้ → 409 course_closed
- หาแบบทดสอบเฉพาะใน "วิชาที่ระบุ" → รหัสของวิชาอื่น = 404 (กันแก้ข้ามวิชา)
"""

from rest_framework import status
from rest_framework.exceptions import NotFound

from academics.access import can_manage, ensure_not_closed, is_admin
from academics.models import Course
from accounts.models import User
from assessments.models import Question, QuestionMedia, Quiz
from common.exceptions import ApiError


def get_course_for_quiz(
    user: User, course_id: int, *, write: bool = False, lock: bool | None = None
) -> Course:
    """
    หาวิชาที่ผู้ใช้ดู (write=False) หรือแก้ (write=True) แบบทดสอบได้
    lock (ค่าเริ่มต้น = write): ล็อกแถววิชาไว้จนจบ transaction (ต้องเรียกใน transaction.atomic()) —
    การแก้แบบทดสอบในวิชาเดียวกันจึงทำทีละคำขอ (เช่น กดเผยแพร่ซ้อนจาก 2 แท็บ)
    write=True, lock=False: ตรวจสิทธิ์ล่วงหน้าโดยไม่ล็อก — ใช้ก่อนรับ / เก็บไฟล์ (กป1: ไม่ถือล็อกระหว่างเก็บไฟล์)
    """
    if lock is None:
        lock = write
    courses = Course.objects.all()
    if lock:
        courses = courses.select_for_update()
    course = courses.filter(pk=course_id).first()
    if course is None or not can_manage(user, course):
        raise NotFound()
    if write:
        if is_admin(user):
            raise ApiError(
                "quiz_read_only",
                "Administrators can view quizzes but cannot change them.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        ensure_not_closed(course)
    return course


def get_quiz(course: Course, quiz_id: int, *, lock: bool = False) -> Quiz:
    """
    แบบทดสอบในวิชานี้ ; ไม่พบ (หรือเป็นของวิชาอื่น) → 404
    lock=True: ล็อกแถวแบบทดสอบด้วย — ขั้น 5.4 ตอนผู้เรียนกดเริ่มทำจะล็อกแถวเดียวกันนี้
    การตรวจ "มีคนทำแล้วหรือยัง" (ล็อกการแก้) กับการเริ่มทำจึงไม่สวนกัน
    """
    quizzes = Quiz.objects.select_related("module")
    if lock:
        quizzes = quizzes.select_for_update(of=("self",))
    quiz = quizzes.filter(pk=quiz_id, course=course).first()
    if quiz is None:
        raise NotFound()
    return quiz


def get_question(course: Course, question_id: int) -> Question:
    """คำถามในวิชานี้ ; ไม่พบ (หรือเป็นของวิชาอื่น) → 404 — ล็อกแบบทดสอบของคำถามใช้ get_quiz(lock=True) ต่อ"""
    question = Question.objects.filter(pk=question_id, quiz__course=course).first()
    if question is None:
        raise NotFound()
    return question


def get_media(course: Course, media_id: int) -> QuestionMedia:
    """สื่อประกอบโจทย์ในวิชานี้ ; ไม่พบ (หรือเป็นของวิชาอื่น) → 404"""
    media = (
        QuestionMedia.objects.select_related("question")
        .filter(pk=media_id, question__quiz__course=course)
        .first()
    )
    if media is None:
        raise NotFound()
    return media
