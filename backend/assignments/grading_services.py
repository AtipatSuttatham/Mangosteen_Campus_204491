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
- **บันทึกคะแนน** (grade_submission): 0 ถึงคะแนนเต็ม ทศนิยมไม่เกิน 2 ตำแหน่ง ; แก้ภายหลังได้เสมอ (ผู้เรียนเห็นทันที)
  ทุกครั้งที่คะแนน / ข้อเสนอแนะเปลี่ยนจด AuditLog grade ; บันทึกค่าเดิมซ้ำ = สำเร็จแต่ไม่จด (กติกา AuditLog ขั้น 2.3)
  ผู้เรียนส่งใหม่ระหว่างผู้สอนกำลังดู → 409 submission_changed (เทียบ submitted_at — ดู grading_serializers)
  ตรวจได้แม้ผู้สอนยกเลิกเผยแพร่งานแล้ว (งานที่ส่งยังอยู่ ผู้เรียนยังเห็นคะแนนของตัวเอง) ; วิชาที่ปิดแล้วตรวจไม่ได้
- **อ่านไฟล์โค้ด / ข้อความมาแสดงในหน้าตรวจ** (read_text_preview — งร1): เซิร์ฟเวอร์อ่านเนื้อไฟล์แล้วส่งเป็นข้อความ
  ไม่ให้เบราว์เซอร์ดึงไฟล์ตรงจากที่เก็บไฟล์ เพราะต้องตั้ง CORS ที่ Backblaze B2 เพิ่ม (ลืมแล้วหน้าตรวจพังบนเว็บจริง
  โดยในเครื่องยังใช้ได้) ; จำกัด 200 KB — อ่านไม่เกินนั้นเข้าหน่วยความจำ (เครื่องฟรีมี RAM 512 MB)
- รายชื่อส่งทั้งหมดในคำตอบเดียว ไม่แบ่งหน้า — ปุ่ม "ไปคนถัดไปที่รอตรวจ" ต้องรู้ลำดับของทุกคน และห้องหนึ่ง
  มีไม่กี่สิบถึงร้อยกว่าคน ; ใช้ 2 คำสั่ง SQL (รายชื่อ + การส่ง) ไม่ว่ามีกี่คน
"""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from django.db.models import QuerySet
from django.utils import timezone
from rest_framework import serializers, status

from academics.models import Course
from accounts.models import User
from assignments.models import Assignment, Submission, SubmissionFile
from audit.models import AuditAction
from audit.services import log_action
from common.exceptions import ApiError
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


# ---------- บันทึกคะแนน ----------


def score_text(score: Decimal | None) -> str | None:
    """คะแนนเป็นข้อความทศนิยม 2 ตำแหน่ง (เช่น "9.50") — รูปแบบเดียวกับ API ใช้ใน AuditLog ให้อ่านตรงกัน"""
    return None if score is None else f"{score:.2f}"


def ensure_score_in_range(assignment: Assignment, score: Decimal) -> None:
    """
    คะแนนไม่เกินคะแนนเต็ม → 400 {"score": ["submission_score_over_max"]}
    ตรวจหลังล็อกแถวงาน เพราะคะแนนเต็มยังแก้ได้จนกว่าจะตรวจคนแรก (งธ1) ; ไม่ติดลบตรวจใน serializer แล้ว
    """
    if score > assignment.max_score:
        raise serializers.ValidationError(
            {
                "score": [
                    serializers.ErrorDetail(
                        "score must not exceed max_score.", code="submission_score_over_max"
                    )
                ]
            }
        )


def ensure_same_submission(submission: Submission, seen_submitted_at: datetime) -> None:
    """
    งานที่ผู้สอนเปิดดูยังเป็นชุดเดียวกับตอนนี้ไหม (submitted_at เปลี่ยนทุกครั้งที่ผู้เรียนส่งใหม่)
    ไม่ตรง → 409 submission_changed — หน้าเว็บโหลดงานชุดใหม่ให้ดูก่อน คะแนนที่พิมพ์ไว้ยังอยู่ในช่อง
    """
    if submission.submitted_at != seen_submitted_at:
        raise ApiError(
            "submission_changed",
            "The student resubmitted after this page was loaded.",
            status_code=status.HTTP_409_CONFLICT,
        )


def grade_submission(
    user: User,
    course: Course,
    assignment: Assignment,
    submission: Submission,
    *,
    score: Decimal,
    feedback: str,
    seen_submitted_at: datetime,
) -> None:
    """
    บันทึกคะแนน + ข้อเสนอแนะ — เรียกหลังล็อกวิชา → งาน → การส่ง (ลำดับเดียวกับการส่งงาน จึงไม่ล็อกสวนกัน
    และการส่งใหม่ที่ล็อกแถวเดียวกันอยู่จะไม่แทรกกลางการตรวจ)
    ครั้งแรก: สถานะเป็น "ตรวจแล้ว" → ผู้เรียนส่งใหม่ไม่ได้อีก (งถ2) และคะแนนเต็มของงานล็อก (งธ1)
    """
    ensure_same_submission(submission, seen_submitted_at)
    ensure_score_in_range(assignment, score)
    first_time = submission.status != Submission.Status.GRADED
    before = {"score": score_text(submission.score), "feedback": submission.feedback}
    after = {"score": score_text(score), "feedback": feedback}
    changes = {
        name: [before[name], value] for name, value in after.items() if before[name] != value
    }
    if not first_time and not changes:
        return
    if first_time:
        changes["status"] = [Submission.Status.SUBMITTED.value, Submission.Status.GRADED.value]
    submission.status = Submission.Status.GRADED
    submission.score = score
    submission.feedback = feedback
    submission.graded_by = user
    submission.graded_at = timezone.now()
    submission.save(
        update_fields=["status", "score", "feedback", "graded_by", "graded_at", "updated_at"]
    )
    log_action(
        actor=user,
        action=AuditAction.GRADE,
        target=submission,
        # ระบุทั้งผู้เรียน งาน และวิชา — หน้าประวัติการใช้งานอ่านเข้าใจได้โดยไม่ต้องตามรหัสแถว
        object_repr=f"{submission.student_id} — {assignment.title} ({course.code})",
        changes=changes,
    )


# ---------- ดูไฟล์ในหน้า ----------

# ไฟล์ข้อความที่ใหญ่กว่านี้ไม่แสดงในหน้า (ให้ดาวน์โหลดแทน) — โค้ดการบ้านปกติไม่กี่ KB ;
# **แก้ค่านี้ต้องแก้ข้อความ file_preview_too_large ("200 KB") ใน frontend/src/i18n/locales/th.ts ด้วย**
TEXT_PREVIEW_MAX_BYTES = 200 * 1024


def preview_unavailable() -> ApiError:
    return ApiError(
        "file_preview_unavailable",
        "This file cannot be shown as text.",
        status_code=status.HTTP_409_CONFLICT,
    )


def read_text_preview(file: SubmissionFile) -> str:
    """
    เนื้อไฟล์เป็นข้อความ UTF-8 (ตัด BOM) — เฉพาะชนิด text/ (.py / .txt / .c / .java / .csv)
    - .ipynb ไม่แสดง (เป็น JSON ยาว อ่านเป็นข้อความไม่รู้เรื่อง — ให้ดาวน์โหลดเปิดด้วยโปรแกรมเอง ; block-6.md)
    - ใหญ่เกิน → 409 file_preview_too_large
    - ไม่ใช่ข้อความ / ไม่ใช่ UTF-8 (เช่น TIS-620) → 409 file_preview_unavailable
    หน้าเว็บแสดงกล่อง "ดาวน์โหลดแทน" ทั้ง 2 กรณี
    """
    if not file.mime_type.startswith("text/"):
        raise preview_unavailable()
    if file.file_size > TEXT_PREVIEW_MAX_BYTES:
        raise ApiError(
            "file_preview_too_large",
            f"Files larger than {TEXT_PREVIEW_MAX_BYTES} bytes are not shown as text.",
            status_code=status.HTTP_409_CONFLICT,
            extra={"max_bytes": TEXT_PREVIEW_MAX_BYTES},
        )
    with file.file_url.open("rb") as stored:
        # อ่านเกินเพดาน 1 ไบต์ — เผื่อขนาดในตารางไม่ตรงกับไฟล์จริง ก็ยังไม่อ่านไฟล์ใหญ่ทั้งไฟล์
        raw = stored.read(TEXT_PREVIEW_MAX_BYTES + 1)
    if len(raw) > TEXT_PREVIEW_MAX_BYTES or b"\x00" in raw:
        raise preview_unavailable()
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise preview_unavailable() from None
