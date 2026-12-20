"""
งานหลักของงานที่มอบหมายฝั่งผู้สอน (ขั้น 6.3) — เรียกจาก views.py ภายใน transaction.atomic()
อ้างอิง: docs/api.md §13 และ docs/decisions/block-6.md

ข้อตกลงที่ใช้ทุกฟังก์ชัน:
- งานใหม่เป็นร่าง (ยังไม่เผยแพร่)
- **ล็อกคะแนนเต็มเมื่อตรวจแล้วอย่างน้อย 1 คน** (งธ1) → 409 assignment_max_score_locked ; ช่องอื่นแก้ได้เสมอ
  (ส่งค่าเดิมมาด้วยได้ เพราะฟอร์มส่งทุกช่องพร้อมกัน — ล็อกเฉพาะเมื่อค่าเปลี่ยนจริง)
- **งานที่เผยแพร่อยู่ต้องมีโจทย์หรือไฟล์แนบอย่างน้อย 1 อย่าง** (งผ1) → 409 assignment_empty ; ตรวจทั้งตอน
  เผยแพร่และตอนแก้ / ลบไฟล์หลังเผยแพร่ ไม่งั้นเผยแพร่แล้วลบโจทย์ทิ้งก็ได้งานเปล่าเหมือนเดิม
- published_at = เวลาเผยแพร่ครั้งแรก ตั้งครั้งเดียว ไม่ล้างตอนยกเลิก → ลบได้เฉพาะงานที่ไม่เคยเผยแพร่
  (assignment_was_published) เพราะผู้เรียนอาจเห็น / ส่งไปแล้ว
- แก้กำหนดส่งภายหลังไม่เปลี่ยน Submission.is_late ของคนที่ส่งไปแล้ว (block-6.md — เก็บไว้ ไม่คำนวณสด)
- AuditLog จดเฉพาะการลบงาน พร้อมรหัสวิชาในชื่อ (แบบเดียวกับแบบทดสอบ) เพราะหลังลบแล้วสืบกลับไม่ได้
"""

from typing import Any

from django.db.models import Count, Q, QuerySet, Value
from django.utils import timezone
from rest_framework import status

from academics.models import Course
from accounts.models import User
from assignments.models import Assignment, Submission
from audit.models import AuditAction
from audit.services import log_action
from common.exceptions import ApiError
from enrollment.models import Enrollment


def with_summary(course: Course) -> QuerySet[Assignment]:
    """
    งานทั้งหมดของวิชา + ตัวเลขที่แท็บงานใช้ ("ส่งแล้ว 38 / 42 คน", "รอตรวจ 26") ตามลำดับที่สร้าง
    - student_count / submitted_count / pending_count นับเฉพาะผู้เรียนที่ยังเรียนอยู่
      (คนที่ถอนแล้วยังมีงานเก็บไว้ ถ้านับด้วยจะได้ "ส่งแล้ว 43 / 42 คน")
    - graded_count นับทุกคนรวมที่ถอนแล้ว เพราะใช้ตัดสินการล็อกคะแนนเต็ม (งธ1) — คะแนนของเขายังอยู่
    จำนวนคำสั่งฐานข้อมูลคงที่ ไม่ว่ามีกี่งาน
    """
    active = Enrollment.objects.filter(course=course, status=Enrollment.Status.ACTIVE)
    enrolled = Q(submissions__student__in=active.values("student"))
    return (
        Assignment.objects.filter(course=course)
        .select_related("module")
        .prefetch_related("attachments")
        .annotate(
            student_count=Value(active.count()),
            submitted_count=Count("submissions", filter=enrolled),
            pending_count=Count(
                "submissions",
                filter=enrolled & Q(submissions__status=Submission.Status.SUBMITTED),
            ),
            graded_count=Count(
                "submissions", filter=Q(submissions__status=Submission.Status.GRADED)
            ),
        )
        # ระบุลำดับเอง (คำสั่งที่มี Count ไม่ใช้ Meta.ordering)
        .order_by("id")
    )


def ensure_has_instructions(assignment: Assignment) -> None:
    """ต้องมีโจทย์หรือไฟล์แนบอย่างน้อย 1 อย่าง (งผ1) — กันผู้เรียนเจองานที่ไม่รู้ว่าต้องทำอะไร"""
    if not assignment.description.strip() and not assignment.attachments.exists():
        raise ApiError(
            "assignment_empty",
            "A published assignment needs a description or at least one attachment.",
            status_code=status.HTTP_409_CONFLICT,
        )


def create_assignment(user: User, course: Course, data: dict[str, Any]) -> Assignment:
    """สร้างงานใหม่เป็นร่าง ; data ผ่านการตรวจของ AssignmentWriteSerializer แล้ว"""
    return Assignment.objects.create(course=course, created_by=user, **data)


def update_assignment(assignment: Assignment, data: dict[str, Any]) -> None:
    """แก้งาน (เฉพาะช่องที่ส่งมาและค่าเปลี่ยนจริง) — เรียกหลังล็อกแถวงาน"""
    changed = [name for name, value in data.items() if getattr(assignment, name) != value]
    if not changed:
        return
    graded = assignment.submissions.filter(status=Submission.Status.GRADED)
    if "max_score" in changed and graded.exists():
        raise ApiError(
            "assignment_max_score_locked",
            "max_score cannot change after a submission has been graded.",
            status_code=status.HTTP_409_CONFLICT,
        )
    for name in changed:
        setattr(assignment, name, data[name])
    # ตรวจเฉพาะตอนโจทย์เปลี่ยน — แก้ช่องอื่นไม่ทำให้งานกลายเป็นงานเปล่า
    if assignment.is_published and "description" in changed:
        ensure_has_instructions(assignment)
    assignment.save(update_fields=[*changed, "updated_at"])


def publish_assignment(assignment: Assignment) -> None:
    """เผยแพร่ (เป็นอยู่แล้ว = ไม่ทำอะไร) ; ครั้งแรกตั้ง published_at"""
    if assignment.is_published:
        return
    ensure_has_instructions(assignment)
    assignment.is_published = True
    fields = ["is_published", "updated_at"]
    if assignment.published_at is None:
        assignment.published_at = timezone.now()
        fields.append("published_at")
    assignment.save(update_fields=fields)


def unpublish_assignment(assignment: Assignment) -> None:
    """ยกเลิกการเผยแพร่ (ไม่ได้เผยแพร่อยู่ = ไม่ทำอะไร) ; published_at และงานที่ส่งแล้วคงไว้"""
    if assignment.is_published:
        assignment.is_published = False
        assignment.save(update_fields=["is_published", "updated_at"])


def delete_assignment(user: User, course: Course, assignment: Assignment) -> None:
    """ลบงานที่ไม่เคยเผยแพร่ (ไฟล์แนบหายตามหลังบันทึกเสร็จ — signals.py) + จด AuditLog delete"""
    # มีคนส่งแล้วต้องเคยเผยแพร่เสมอ ; ตรวจ submissions ด้วยเพื่อตอบ 409 แทน ProtectedError (500)
    # ถ้าข้อมูลผิดปกติ
    if assignment.published_at is not None or assignment.submissions.exists():
        raise ApiError(
            "assignment_was_published",
            "An assignment that has ever been published cannot be deleted.",
            status_code=status.HTTP_409_CONFLICT,
        )
    log_action(
        actor=user,
        action=AuditAction.DELETE,
        target=assignment,
        object_repr=f"{assignment.title} ({course.code})",
        changes={
            "title": [assignment.title, None],
            "attachment_count": [assignment.attachments.count(), None],
        },
    )
    assignment.delete()
