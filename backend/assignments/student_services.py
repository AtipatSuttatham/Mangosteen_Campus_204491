"""
งานหลักของงานที่มอบหมายฝั่งผู้เรียน (ขั้น 6.5) — กติกาการส่งงาน
อ้างอิง: docs/decisions/block-6.md ("กติกาการส่ง (งถ2)" และหัวข้อขั้น 6.5) และ docs/api.md §14

กติกาการส่ง (งถ2) — ตัดสินด้วยเวลาของเซิร์ฟเวอร์เท่านั้น:
| สถานการณ์                                   | ส่ง / ส่งใหม่ได้ไหม               | is_late |
| ยังไม่ถึงกำหนด (หรือไม่มีกำหนดส่ง) + ยังไม่ตรวจ  | ได้                               | False   |
| เลยกำหนด + รับส่งช้า (accept_late) + ยังไม่ตรวจ | ได้ — ต้องยืนยันว่ารู้ว่าจะเป็นส่งช้า   | True    |
| เลยกำหนด + ปิดรับ (closed_after_due)          | ไม่ได้ (submission_closed)         | ไม่เปลี่ยน |
| ตรวจแล้ว                                     | ไม่ได้ (submission_already_graded) | ไม่เปลี่ยน |
| วิชาปิดแล้ว / ผู้สอนยกเลิกเผยแพร่งาน              | ไม่ได้                             | ไม่เปลี่ยน |

ส่งใหม่ = แทนที่ไฟล์ทั้งชุดในแถวเดิม (1 คน 1 แถว) ; ไม่มีการยกเลิกการส่ง (งม1 — แก้ได้ด้วยการส่งใหม่เท่านั้น)
"""

from datetime import datetime

from django.db.models import Prefetch, QuerySet
from rest_framework import status

from academics.models import Course
from accounts.models import User
from assignments.access import visible_to_student
from assignments.models import Assignment, Submission
from common.exceptions import ApiError

# รหัสเหตุผลที่ส่งไม่ได้ → HTTP status (รหัสเดียวกันใช้เป็น submit_block ในข้อมูลที่ส่งให้หน้าเว็บ
# และเป็นรหัส error ตอนส่ง — หน้าเว็บแปลข้อความจาก th.ts ที่เดียว)
BLOCK_STATUS = {
    "course_closed": status.HTTP_409_CONFLICT,
    "assignment_not_published": status.HTTP_409_CONFLICT,
    "submission_already_graded": status.HTTP_409_CONFLICT,
    "submission_closed": status.HTTP_409_CONFLICT,
}


def is_past_due(assignment: Assignment, now: datetime) -> bool:
    """เลยกำหนดส่งแล้วหรือยัง ; ไม่มีกำหนดส่ง = ไม่มีวันเลย"""
    return assignment.due_at is not None and now > assignment.due_at


def submit_block(
    course: Course, assignment: Assignment, submission: Submission | None, now: datetime
) -> str | None:
    """
    เหตุผลที่ส่ง / ส่งใหม่ไม่ได้ตอนนี้ (รหัส error) ; None = ส่งได้
    เรียงจากเหตุผลที่ "ใหญ่" กว่าก่อน — วิชาปิดแล้วบอกว่าวิชาปิด ไม่ใช่ "เลยกำหนด"
    """
    if course.is_closed:
        return "course_closed"
    if not assignment.is_published:
        return "assignment_not_published"
    if submission is not None and submission.status == Submission.Status.GRADED:
        return "submission_already_graded"
    closes_at_due = assignment.late_policy == Assignment.LatePolicy.CLOSED_AFTER_DUE
    if is_past_due(assignment, now) and closes_at_due:
        return "submission_closed"
    return None


def ensure_can_submit(
    course: Course,
    assignment: Assignment,
    submission: Submission | None,
    now: datetime,
    *,
    confirm_late: bool,
) -> None:
    """
    ส่งไม่ได้ → ApiError ตามรหัสของ submit_block()
    จะเป็นส่งช้าแต่ยังไม่ยืนยัน → 409 submission_late_confirm_required — หน้าเว็บถามยืนยันก่อนส่งอยู่แล้ว
    แต่ถ้าเปิดหน้าไว้ตั้งแต่ก่อนกำหนดแล้วกดส่งหลังกำหนด (เช่น เปิด 23:58 กดส่ง 00:01) หน้าเว็บยังไม่รู้
    เซิร์ฟเวอร์จึงเป็นคนตัดสิน แล้วหน้าเว็บถามยืนยันแล้วส่งใหม่พร้อม confirm_late
    """
    block = submit_block(course, assignment, submission, now)
    if block is not None:
        raise ApiError(block, f"Cannot submit: {block}.", status_code=BLOCK_STATUS[block])
    if is_past_due(assignment, now) and not confirm_late:
        raise ApiError(
            "submission_late_confirm_required",
            "The due date has passed; resend with confirm_late=true to submit late.",
            status_code=status.HTTP_409_CONFLICT,
        )


def my_assignments(course: Course, student: User) -> QuerySet[Assignment]:
    """
    งานที่ผู้เรียนเห็น + การส่งของตัวเอง (my_submissions — รายการ 0 หรือ 1 แถว) + ไฟล์ — ตามลำดับที่สร้าง
    จำนวนคำสั่งฐานข้อมูลคงที่ ไม่ว่ามีกี่งาน ; ไม่ดึงการส่งของคนอื่นเลย
    """
    mine = Submission.objects.filter(student=student).prefetch_related("files")
    return (
        visible_to_student(course, student)
        .select_related("module")
        .prefetch_related(
            "attachments", Prefetch("submissions", queryset=mine, to_attr="my_submissions")
        )
        .order_by("id")
    )
