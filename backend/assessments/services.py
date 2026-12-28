"""
งานหลักของแบบทดสอบฝั่งผู้สอน (ขั้น 5.3) — เรียกจาก views.py ภายใน transaction.atomic()
อ้างอิง: docs/api.md §11 และ docs/decisions/block-5.md ("เผยแพร่ / ลบ / แก้", คฏ2)

ข้อตกลงที่ใช้ทุกฟังก์ชัน:
- แบบทดสอบใหม่ยังไม่เผยแพร่
- **ล็อกการแก้หลังมีผู้เรียนทำแล้ว** (มี QuizAttempt อย่างน้อย 1 แถว ไม่ว่าสถานะใด): แก้ได้เฉพาะ
  ชื่อ คำอธิบาย และช่วงเปิด-ปิด — ช่องอื่น (เวลาทำ / จำนวนครั้ง / สุ่ม / แสดงผล / บท) และคำถามทั้งหมด
  แก้ไม่ได้ → 409 quiz_locked ; เหตุผล: กันคะแนนที่ตรวจไปแล้วไม่ตรงกับแบบทดสอบที่เปลี่ยน
  (ส่งค่าเดิมของช่องที่ล็อกมาด้วยได้ — ฟอร์มตั้งค่าส่งทุกช่องพร้อมกัน — ล็อกเฉพาะเมื่อค่าเปลี่ยนจริง)
- เผยแพร่ได้เมื่อมีคำถาม ≥ 1 ข้อ (quiz_has_no_questions) และคะแนนเต็มรวม ≥ 1 (quiz_no_points — คฏ2:
  คะแนนต่อข้อเป็น 0 หรือ 0.5 ได้ แต่ทั้งชุดต้องมีอย่างน้อย 1 คะแนน กันสมุดคะแนนก้อน 7 หารด้วยศูนย์)
  **ระหว่างเผยแพร่อยู่ก็ต้องคงกติกานี้** — แก้ / ลบข้อจนต่ำกว่า 1 → 409 quiz_total_points_min
  (ensure_published_points เรียกจาก question_services) ไม่งั้นเผยแพร่ก่อนแล้วค่อยแก้เป็น 0 ได้
- published_at = เวลาเผยแพร่ครั้งแรก ตั้งครั้งเดียว ไม่ล้างตอนยกเลิก (ไม่ใช้ตัดสินการลบ)
- **ลบได้เมื่อไม่ได้เผยแพร่อยู่และไม่มีใครเริ่มทำ** แม้เคยเผยแพร่ (กติกาเดียวกับงาน — block-5.md
  2026-12-29) → 409 quiz_is_published / quiz_has_attempts
- AuditLog จดเฉพาะการลบ (block-5.md "AuditLog") พร้อมรหัสวิชาในชื่อ เช่น "แบบทดสอบท้ายบทที่ 3 (204111)"
  เพราะหลังลบแล้วสืบกลับไม่ได้ว่าเป็นของวิชาไหน (แบบเดียวกับ content/services.py)
"""

from decimal import Decimal
from typing import Any

from django.db.models import Count, DecimalField, OuterRef, QuerySet, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import serializers, status

from academics.models import Course
from accounts.models import User
from assessments.models import Question, Quiz
from audit.models import AuditAction
from audit.services import log_action
from common.exceptions import ApiError

# คะแนนเต็มขั้นต่ำของแบบทดสอบที่เผยแพร่ (ผู้ใช้เลือก 2026-12-27 — block-5.md)
# แก้ตรงนี้ต้องแก้ MIN_TOTAL_POINTS ใน frontend/src/pages/courses/quizzes/quizLabels.ts
# และข้อความใน th.ts ด้วย
MIN_TOTAL_POINTS = Decimal("1")

# ช่องที่แก้ได้แม้มีผู้เรียนทำแล้ว (block-5.md "เผยแพร่ / ลบ / แก้")
EDITABLE_WHEN_LOCKED = ("title", "description", "available_from", "available_until")


def with_summary(quizzes: QuerySet[Quiz]) -> QuerySet[Quiz]:
    """
    เติมข้อมูลสรุปที่แท็บแบบทดสอบใช้ในคำสั่ง SQL เดียว (ไม่ถามฐานข้อมูลทีละชุด):
    - question_count / total_points: จำนวนข้อ + คะแนนเต็ม — ใช้ subquery แยก เพราะถ้า JOIN ตารางคำถาม
      พร้อมตารางการทำ ผลรวมคะแนนจะถูกคูณด้วยจำนวนครั้งที่ทำ
    - student_count: จำนวนผู้เรียนที่เริ่มทำแล้ว (> 0 = ล็อกการแก้)
    """
    questions = Question.objects.filter(quiz=OuterRef("pk")).order_by().values("quiz")
    decimal = DecimalField(max_digits=10, decimal_places=2)
    return (
        quizzes.select_related("module")
        .annotate(
            question_count=Coalesce(
                Subquery(questions.annotate(n=Count("id")).values("n")), Value(0)
            ),
            total_points=Coalesce(
                Subquery(questions.annotate(total=Sum("points")).values("total")),
                Value(0),
                output_field=decimal,
            ),
            student_count=Count("attempts__student", distinct=True),
        )
        # ระบุลำดับเอง (คำสั่งที่มี Count ไม่ใช้ Meta.ordering) — ตามลำดับที่สร้าง
        .order_by("id")
    )


def is_locked(quiz: Quiz) -> bool:
    """มีผู้เรียนเริ่มทำแล้วหรือยัง (นับทุกสถานะ รวมที่กำลังทำ)"""
    return quiz.attempts.exists()


def ensure_not_locked(quiz: Quiz) -> None:
    """ใช้ก่อนแก้สิ่งที่ล็อกเมื่อมีคนทำแล้ว (ตั้งค่าบางช่อง + คำถามทั้งหมดในขั้น 5.3 ข)"""
    if is_locked(quiz):
        raise ApiError(
            "quiz_locked",
            "Students have already taken this quiz; only title, description and dates can change.",
            status_code=status.HTTP_409_CONFLICT,
        )


def range_invalid_error() -> serializers.ValidationError:
    """เวลาเปิดไม่ก่อนเวลาปิด → 400 {"available_until": ["quiz_range_invalid"]} (ใช้ทั้งสร้าง / แก้)"""
    return serializers.ValidationError(
        {
            "available_until": [
                serializers.ErrorDetail(
                    "available_from must be before available_until.", code="quiz_range_invalid"
                )
            ]
        }
    )


def create_quiz(user: User, course: Course, data: dict[str, Any]) -> Quiz:
    """สร้างแบบทดสอบใหม่ (ยังไม่เผยแพร่) ; data ผ่านการตรวจของ QuizWriteSerializer แล้ว"""
    start, end = data.get("available_from"), data.get("available_until")
    if start is not None and end is not None and start >= end:
        raise range_invalid_error()
    return Quiz.objects.create(course=course, created_by=user, **data)


def update_quiz(quiz: Quiz, data: dict[str, Any]) -> None:
    """
    แก้ตั้งค่า (เฉพาะช่องที่ส่งมา) ; ช่องที่ค่าเปลี่ยนจริงแต่ล็อกอยู่ → 409 quiz_locked
    ช่วงเปิด-ปิดตรวจกับค่าเดิมด้วย (ส่งมาแค่ฝั่งเดียวก็ต้องไม่ทำให้เปิดหลังปิด)
    """
    changed = [name for name, value in data.items() if getattr(quiz, name) != value]
    if any(name not in EDITABLE_WHEN_LOCKED for name in changed):
        ensure_not_locked(quiz)
    start = data.get("available_from", quiz.available_from)
    end = data.get("available_until", quiz.available_until)
    if start is not None and end is not None and start >= end:
        raise range_invalid_error()
    for name in changed:
        setattr(quiz, name, data[name])
    if changed:
        quiz.save(update_fields=[*changed, "updated_at"])


def total_points(quiz: Quiz) -> Decimal:
    """คะแนนเต็มตอนนี้ = ผลรวมคะแนนทุกข้อ (ไม่มีคำถาม = 0)"""
    return quiz.questions.aggregate(points=Sum("points"))["points"] or Decimal("0")


def ensure_published_points(quiz: Quiz) -> None:
    """
    แบบทดสอบที่เผยแพร่อยู่ต้องมีคะแนนเต็ม ≥ MIN_TOTAL_POINTS → ไม่งั้น 409 quiz_total_points_min
    เรียก **หลัง** แก้ / ลบคำถามภายใน transaction เดียวกัน (error = ย้อนการแก้ทั้งหมด) ;
    ฉบับที่ยังไม่เผยแพร่ไม่ตรวจ — ผู้สอนกำลังร่างอยู่ ตรวจตอนกดเผยแพร่
    """
    if quiz.is_published and total_points(quiz) < MIN_TOTAL_POINTS:
        raise ApiError(
            "quiz_total_points_min",
            "A published quiz must be worth at least 1 point in total.",
            status_code=status.HTTP_409_CONFLICT,
        )


def publish_quiz(quiz: Quiz) -> None:
    """เผยแพร่ (เป็นอยู่แล้ว = ไม่ทำอะไร) ; ครั้งแรกตั้ง published_at"""
    if quiz.is_published:
        return
    if not quiz.questions.exists():
        raise ApiError(
            "quiz_has_no_questions",
            "Add at least one question before publishing.",
            status_code=status.HTTP_409_CONFLICT,
        )
    if total_points(quiz) < MIN_TOTAL_POINTS:
        raise ApiError(
            "quiz_no_points",
            "The quiz must be worth at least 1 point in total before publishing.",
            status_code=status.HTTP_409_CONFLICT,
        )
    quiz.is_published = True
    fields = ["is_published", "updated_at"]
    if quiz.published_at is None:
        quiz.published_at = timezone.now()
        fields.append("published_at")
    quiz.save(update_fields=fields)


def unpublish_quiz(quiz: Quiz) -> None:
    """ยกเลิกการเผยแพร่ (ไม่ได้เผยแพร่อยู่ = ไม่ทำอะไร) ; published_at คงไว้ (เวลาเผยแพร่ครั้งแรก)"""
    if quiz.is_published:
        quiz.is_published = False
        quiz.save(update_fields=["is_published", "updated_at"])


def delete_quiz(user: User, course: Course, quiz: Quiz) -> None:
    """
    ลบแบบทดสอบที่ไม่ได้เผยแพร่อยู่และไม่มีใครเริ่มทำ (คำถาม / ตัวเลือก / สื่อ + ไฟล์หายตาม —
    ไฟล์ลบหลังบันทึกเสร็จ ผ่าน signals.py) + จด AuditLog delete พร้อมจำนวนคำถามที่หายตาม
    เรียกหลังล็อกแถวแบบทดสอบ — การเริ่มทำล็อกแถวเดียวกัน จึงไม่มีคนเริ่มทำระหว่างตรวจกับลบ
    """
    # ต้องยกเลิกเผยแพร่ก่อน: ผู้เรียนอาจกำลังจะเริ่มทำ และกันการกดลบพลาด
    if quiz.is_published:
        raise ApiError(
            "quiz_is_published",
            "Unpublish the quiz before deleting it.",
            status_code=status.HTTP_409_CONFLICT,
        )
    # นับทุกสถานะ (รวมที่กำลังทำ) และทุกคนรวมที่ถอนแล้ว — คำตอบและคะแนนเป็นหลักฐาน
    # (ฐานข้อมูลกันซ้ำด้วย PROTECT)
    if is_locked(quiz):
        raise ApiError(
            "quiz_has_attempts",
            "A quiz that students have started cannot be deleted.",
            status_code=status.HTTP_409_CONFLICT,
        )
    question_count = quiz.questions.count()
    log_action(
        actor=user,
        action=AuditAction.DELETE,
        target=quiz,
        object_repr=f"{quiz.title} ({course.code})",
        changes={"title": [quiz.title, None], "question_count": [question_count, None]},
    )
    quiz.delete()
