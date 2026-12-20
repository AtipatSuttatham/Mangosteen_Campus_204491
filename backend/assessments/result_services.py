"""
งานหลักของแท็บ "ผลการทำ" ฝั่งผู้สอน (ขั้น 5.7 ข) — เรียกจาก result_views.py ภายใน transaction.atomic()
อ้างอิง: docs/api.md §11 (ผลการทำ) และ docs/decisions/block-5.md (คผ2 / คฝ1 / คพ1 / คฟ1 / คบ1)

ข้อตกลงที่ใช้ทุกฟังก์ชัน:
- **รายชื่อ = ผู้เรียนที่กำลังเรียนในวิชา** (Enrollment.status = active) — ตัวเลข "ทำแล้ว x จาก y คน"
  นับจากรายชื่อเดียวกัน ; ผู้เรียนที่ถูกถอนไม่อยู่ในรายการ (คะแนนเดิมยังอยู่ในฐานข้อมูล — ก้อน 7 สมุดคะแนนตัดสินเอง)
- **ปิดการทำที่หมดเวลาก่อนนับ** (lazy — close_overdue ตัวเดียวกับฝั่งผู้เรียน) ตัวเลข "กำลังทำอยู่"
  จึงไม่นับคนที่หมดเวลาไปแล้วแต่ยังไม่มีใครเปิดหน้า
- **คะแนนที่นับ = ครั้งที่ได้สูงสุด** (block-5.md "ทำได้หลายครั้ง") — Max(score) ของครั้งที่ตรวจแล้ว
- ทุกตัวเลขคิดในคำสั่ง SQL (subquery ต่อผู้เรียน) ไม่ดึงทุกการทำมาคิดใน Python — ใช้หน่วยความจำน้อย
  (CLAUDE.md "ข้อควรระวังระหว่างพัฒนา" ข้อ 3)
"""

from django.db.models import (
    Avg,
    Count,
    DateTimeField,
    DecimalField,
    IntegerField,
    Max,
    OuterRef,
    Q,
    QuerySet,
    Subquery,
    Value,
)
from django.db.models.functions import Coalesce

from academics.models import Course
from accounts.models import User
from assessments.attempt_services import close_overdue
from assessments.models import Quiz, QuizAttempt
from enrollment.models import Enrollment
from enrollment.views import search_students

# สถานะของผู้เรียน 1 คนในแบบทดสอบนี้ (ป้ายในตาราง — คบ1: ส่งแล้วใช้คำว่า "ส่งแล้ว" ไม่ใช่ "ตรวจครบ"
# เพราะข้ออัตนัยในก้อน 5 ส่วนที่ 2 จะยังรอผู้สอนตรวจได้)
ROW_IN_PROGRESS = "in_progress"
ROW_SUBMITTED = "submitted"
ROW_NOT_STARTED = "not_started"

# ตัวกรองบนแท็บ (คฝ1: ไม่มีตัวกรอง "รอตรวจ" จนถึงก้อน 5 ส่วนที่ 2)
FILTER_ALL = "all"
FILTER_NOT_STARTED = "not_started"


def close_quiz_overdue(quiz: Quiz) -> None:
    """ปิดทุกการทำของแบบทดสอบนี้ที่เลยเวลาแล้ว (ต้องเรียกใน transaction — close_overdue ล็อกแถว)"""
    close_overdue(QuizAttempt.objects.filter(quiz=quiz))


def roster_with_results(course: Course, quiz: Quiz) -> QuerySet[Enrollment]:
    """
    ผู้เรียนที่กำลังเรียน + ข้อมูลการทำแบบทดสอบนี้ของแต่ละคน (ใช้ subquery — 1 คำสั่ง SQL):
    - attempt_count: ทำไปแล้วกี่ครั้ง (รวมครั้งที่กำลังทำ)
    - best_score: คะแนนที่นับ (ครั้งที่ตรวจแล้วที่ได้สูงสุด) ; ยังไม่มี = None
    - open_due_at / open_attempt: ครั้งที่กำลังทำอยู่ (ไว้บอก "เหลือ x นาที") ; ไม่มี = None
    เรียงตามรหัสนักศึกษาแล้วชื่อ (เหมือนแท็บผู้เรียน — ใบรายชื่อของคณะ)
    """
    mine = QuizAttempt.objects.filter(quiz=quiz, student=OuterRef("student")).order_by()
    per_student = mine.values("student")
    in_progress = mine.filter(status=QuizAttempt.Status.IN_PROGRESS)
    return (
        Enrollment.objects.filter(course=course, status=Enrollment.Status.ACTIVE)
        .select_related("student")
        .annotate(
            attempt_count=Coalesce(
                Subquery(per_student.annotate(n=Count("id")).values("n")),
                Value(0),
                output_field=IntegerField(),
            ),
            best_score=Subquery(
                per_student.filter(graded_at__isnull=False)
                .annotate(best=Max("score"))
                .values("best"),
                output_field=DecimalField(max_digits=8, decimal_places=2),
            ),
            open_attempt=Subquery(in_progress.values("id")[:1], output_field=IntegerField()),
            open_due_at=Subquery(in_progress.values("due_at")[:1], output_field=DateTimeField()),
        )
        .order_by("student__student_or_staff_id", "student__first_name", "id")
    )


def row_status(row: Enrollment) -> str:
    """ป้ายสถานะของแถว — กำลังทำมาก่อน (แม้เคยส่งครั้งก่อนแล้ว ตาม board "กำลังทำ เหลือ 8 นาที")"""
    if row.open_attempt:
        return ROW_IN_PROGRESS
    if row.attempt_count:
        return ROW_SUBMITTED
    return ROW_NOT_STARTED


def summarize(roster: QuerySet[Enrollment]) -> dict:
    """
    ตัวเลขสรุปบนแท็บ (ไม่ขึ้นกับคำค้น / ตัวกรอง — เหมือนตัวเลขบนปุ่มกรองของแท็บผู้เรียน):
    enrolled = กำลังเรียนทั้งหมด ; done = เคยส่งอย่างน้อย 1 ครั้ง ; in_progress = กำลังทำอยู่ ;
    not_started = ยังไม่เคยเริ่ม ; average_score = ค่าเฉลี่ยของคะแนนที่นับ (เฉพาะคนที่มีคะแนนแล้ว ; ไม่มี = None)
    """
    # done = มีคะแนนที่นับแล้ว (ส่งเอง / หมดเวลาอย่างน้อย 1 ครั้ง — ทุกครั้งที่ส่งถูกตรวจทันทีในส่วนที่ 1)
    totals = roster.order_by().aggregate(
        enrolled=Count("id"),
        started=Count("id", filter=Q(attempt_count__gt=0)),
        done=Count("id", filter=Q(best_score__isnull=False)),
        in_progress=Count("id", filter=Q(open_attempt__isnull=False)),
        average_score=Avg("best_score"),
    )
    return {
        "enrolled": totals["enrolled"],
        "done": totals["done"],
        "in_progress": totals["in_progress"],
        "not_started": totals["enrolled"] - totals["started"],
        "average_score": totals["average_score"],
    }


def filter_roster(
    roster: QuerySet[Enrollment], filter_name: str, search: str
) -> QuerySet[Enrollment]:
    """ตัวกรอง (ทั้งหมด / ยังไม่ทำ) + ค้นด้วยชื่อ / อีเมล / รหัสนักศึกษา (ตัวค้นเดียวกับแท็บผู้เรียน)"""
    if filter_name == FILTER_NOT_STARTED:
        roster = roster.filter(attempt_count=0)
    return search_students(roster, search, prefix="student__")


def student_attempts(quiz: Quiz, student_id: str) -> tuple[User | None, list[QuizAttempt]]:
    """
    การทำทุกครั้งของผู้เรียน 1 คนในแบบทดสอบนี้ (ครั้งล่าสุดก่อน — แบบเดียวกับหน้าก่อนเริ่มของผู้เรียน)
    ไม่เคยทำ → None (ผู้เรียกตอบ 404 — ปุ่ม "ดู" มีเฉพาะคนที่ทำแล้ว)
    """
    attempts = list(
        QuizAttempt.objects.filter(quiz=quiz, student_id=student_id)
        .select_related("student")
        .order_by("-attempt_number")
    )
    if not attempts:
        return None, []
    return attempts[0].student, attempts
