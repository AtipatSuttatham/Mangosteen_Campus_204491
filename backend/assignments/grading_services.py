"""
งานหลักของหน้าตรวจงานฝั่งผู้สอน (ขั้น 6.6 — UC-13) — เรียกจาก grading_views.py
อ้างอิง: docs/api.md §15 และ docs/decisions/block-6.md (หัวข้อ "หน้าตรวจ (ขั้น 6.6)")

ข้อตกลงที่ใช้ทุกฟังก์ชัน:
- **รายชื่อ = ผู้เรียนที่กำลังเรียนในวิชา** (Enrollment.status = active) เรียงตามรหัสนักศึกษา (แบบแท็บผู้เรียน /
  ผลแบบทดสอบ) — ตัวเลขทุกตัวนับจากรายชื่อเดียวกัน จึงตรงกับ "ส่งแล้ว x / y คน" ในแท็บงาน ;
  คนที่ถอนแล้วไม่อยู่ในรายชื่อ แต่การส่ง / คะแนนเดิมยังเก็บไว้
- **สถานะของแถว**: pending (ส่งแล้ว รอตรวจ) / graded (ตรวจแล้ว) / not_submitted (ยังไม่ส่ง)
  "ส่งช้า" ไม่ใช่สถานะแยก แต่เป็นเครื่องหมายบนการส่ง (is_late) — ตัวกรอง "ส่งช้า" จึงนับซ้อนกับรอตรวจ / ตรวจแล้ว
  (board C6Grading: รอตรวจ 26 + ตรวจแล้ว 12 + ยังไม่ส่ง 4 = ทั้งหมด 42 ; ส่งช้า 3 อยู่ในนั้นแล้ว)
- รายชื่อส่งทั้งหมดในคำตอบเดียว ไม่แบ่งหน้า — ปุ่ม "ไปคนถัดไปที่รอตรวจ" ต้องรู้ลำดับของทุกคน และห้องหนึ่ง
  มีไม่กี่สิบถึงร้อยกว่าคน ; ใช้ 2 คำสั่ง SQL (รายชื่อ + การส่ง) ไม่ว่ามีกี่คน
"""

from dataclasses import dataclass

from django.db.models import QuerySet

from academics.models import Course
from accounts.models import User
from assignments.models import Assignment, Submission
from enrollment.models import Enrollment

# สถานะของผู้เรียน 1 แถวในหน้าตรวจ (หน้าเว็บใช้ค่าเดียวกันเป็นชื่อตัวกรอง)
ROW_PENDING = "pending"
ROW_GRADED = "graded"
ROW_NOT_SUBMITTED = "not_submitted"


@dataclass
class RosterRow:
    """ผู้เรียน 1 คน + การส่งของงานนี้ (None = ยังไม่ส่ง)"""

    student: User
    submission: Submission | None

    @property
    def status(self) -> str:
        if self.submission is None:
            return ROW_NOT_SUBMITTED
        if self.submission.status == Submission.Status.GRADED:
            return ROW_GRADED
        return ROW_PENDING


def active_students(course: Course) -> QuerySet[User]:
    """ผู้เรียนที่กำลังเรียน เรียงตามรหัสนักศึกษาแล้วชื่อ (ลำดับเดียวกับผลแบบทดสอบ — ใบรายชื่อของคณะ)"""
    enrolled = Enrollment.objects.filter(course=course, status=Enrollment.Status.ACTIVE)
    return User.objects.filter(pk__in=enrolled.values("student")).order_by(
        "student_or_staff_id", "first_name"
    )


def roster(course: Course, assignment: Assignment) -> list[RosterRow]:
    """รายชื่อทั้งหมดพร้อมการส่งของแต่ละคน (ไม่ดึงไฟล์ — รายการแสดงแค่เวลาส่ง / คะแนน)"""
    students = list(active_students(course))
    submissions = {
        submission.student_id: submission
        for submission in Submission.objects.filter(
            assignment=assignment, student__in=[student.pk for student in students]
        )
    }
    return [RosterRow(student, submissions.get(student.pk)) for student in students]


def summarize(rows: list[RosterRow]) -> dict[str, int]:
    """ตัวเลขบนปุ่มกรอง: ทั้งหมด / รอตรวจ / ตรวจแล้ว / ส่งช้า (นับซ้อน) / ยังไม่ส่ง"""
    statuses = [row.status for row in rows]
    return {
        "all": len(rows),
        "pending": statuses.count(ROW_PENDING),
        "graded": statuses.count(ROW_GRADED),
        "late": sum(1 for row in rows if row.submission is not None and row.submission.is_late),
        "not_submitted": statuses.count(ROW_NOT_SUBMITTED),
    }


def submission_of(
    assignment: Assignment, student: User, *, lock: bool = False
) -> Submission | None:
    """การส่งของผู้เรียน 1 คน (พร้อมไฟล์ + ผู้ตรวจ) ; lock=True ล็อกแถว — ลำดับ วิชา → งาน → การส่ง"""
    submissions = Submission.objects.filter(assignment=assignment, student=student)
    if lock:
        # of=self: ล็อกเฉพาะแถวการส่ง ไม่ล็อกแถวผู้ตรวจที่ join มา
        submissions = submissions.select_for_update(of=("self",))
    return submissions.select_related("graded_by").prefetch_related("files").first()
