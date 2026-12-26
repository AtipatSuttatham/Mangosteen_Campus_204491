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

from datetime import datetime, timedelta

from django.core.files.storage import Storage
from django.core.files.uploadedfile import UploadedFile
from django.db.models import Prefetch, QuerySet
from django.utils import timezone
from rest_framework import status

from academics.models import Course
from accounts.models import User
from assignments.access import visible_to_student
from assignments.file_types import SUBMISSION_MAX, SUBMISSION_RULES
from assignments.models import Assignment, Submission, SubmissionFile
from common.exceptions import ApiError
from content.file_types import inspect_upload
from content.services import StoredUpload, save_upload

# รหัสเหตุผลที่ส่งไม่ได้ → HTTP status (รหัสเดียวกันใช้เป็น submit_block ในข้อมูลที่ส่งให้หน้าเว็บ
# และเป็นรหัส error ตอนส่ง — หน้าเว็บแปลข้อความจาก th.ts ที่เดียว)
BLOCK_STATUS = {
    "course_closed": status.HTTP_409_CONFLICT,
    "assignment_not_published": status.HTTP_409_CONFLICT,
    "submission_already_graded": status.HTTP_409_CONFLICT,
    "submission_closed": status.HTTP_409_CONFLICT,
}


# อัปโหลดได้นานสุดเท่าไรโดยยังนับเวลาส่งจากตอนเริ่ม — 100 MB (5 ไฟล์ × 20 MB) ด้วยเน็ต 1 Mbps ใช้ราว 14 นาที
UPLOAD_TIME_LIMIT = timedelta(minutes=15)


def submission_time(received_at: datetime, finished_at: datetime) -> datetime:
    """
    เวลาส่งที่ใช้ตัดสินกำหนดส่งและบันทึก = ตอนเซิร์ฟเวอร์เริ่มรับคำขอ ไม่ใช่ตอนอัปโหลดเสร็จ
    — เน็ตช้าหรือไฟล์ใหญ่ต้องไม่ทำให้คนที่กดส่งทันกลายเป็นส่งช้า (หรือส่งไม่ได้เลยถ้างานปิดรับ)
    นานเกิน UPLOAD_TIME_LIMIT → ใช้เวลาที่เสร็จ : กันคนเปิดคำขอค้างไว้ก่อนกำหนดแล้วค่อยส่งเนื้องานทีหลัง
    """
    if finished_at - received_at > UPLOAD_TIME_LIMIT:
        return finished_at
    return received_at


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


# ---------- ส่ง / ส่งใหม่ ----------


def my_submission(
    assignment: Assignment, student: User, *, lock: bool = False
) -> Submission | None:
    """การส่งของผู้เรียนคนนี้ (มีได้ 1 แถว) ; lock=True ล็อกแถว (กันการตรวจของผู้สอนสวนกับการส่งใหม่)"""
    submissions = Submission.objects.filter(assignment=assignment, student=student)
    if lock:
        # of=self: ล็อกเฉพาะแถวการส่ง — Submission เรียงตามงาน / ผู้เรียน (Meta.ordering) Django จึง join
        # 2 ตารางนั้นมาด้วย ถ้าไม่ระบุ of จะล็อกแถวงานและแถวผู้ใช้ไปด้วยโดยไม่จำเป็น
        submissions = submissions.select_for_update(of=("self",))
    return submissions.first()


def ensure_file_count(uploads: list[UploadedFile]) -> None:
    """ต้องมี 1–5 ไฟล์ (งต1) — ตรวจก่อนอ่านเนื้อไฟล์"""
    if not uploads:
        raise ApiError("submission_files_required", "Attach at least one file.")
    if len(uploads) > SUBMISSION_MAX:
        raise ApiError(
            "submission_file_limit",
            f"A submission can have at most {SUBMISSION_MAX} files.",
            extra={"max_files": SUBMISSION_MAX},
        )


def store_submission_files(
    assignment: Assignment, uploads: list[UploadedFile], stored: list[tuple[Storage, str]]
) -> list[StoredUpload]:
    """
    ตรวจไฟล์ทีละไฟล์ (ตัวตรวจ 3 ชั้นของก้อน 4 กับตาราง SUBMISSION_RULES) แล้วเก็บด้วยชื่อสุ่ม
    submissions/<id วิชา>/<uuid> — **เรียกก่อนล็อก** (กป1)
    ภายใน content.services.remove_files_on_failure()
    ไฟล์ใดไม่ผ่าน → ทั้งชุดไม่ถูกบันทึก (งภ1 — สำเร็จทั้งชุดหรือไม่เปลี่ยนอะไรเลย) และ error บอกชื่อไฟล์นั้น
    (file_name) ให้หน้าเว็บชี้ได้ว่าไฟล์ไหนมีปัญหา
    """
    # แถวชั่วคราว (ไม่บันทึก) ให้ submission_upload_path รู้ id วิชา
    holder = SubmissionFile(submission=Submission(assignment=assignment))
    result = []
    for upload in uploads:
        try:
            info = inspect_upload(
                upload,
                rules=SUBMISSION_RULES,
                type_error_code="submission_file_type_not_allowed",
            )
        except ApiError as error:
            error.extra["file_name"] = upload.name or ""
            raise
        result.append(StoredUpload(info=info, name=save_upload(holder.file_url, upload, stored)))
    return result


def save_submission(
    course: Course,
    assignment: Assignment,
    student: User,
    uploads: list[StoredUpload],
    *,
    note: str,
    confirm_late: bool,
    received_at: datetime,
) -> bool:
    """
    บันทึกการส่ง — เรียกหลังล็อกแถววิชา + แถวงาน ; ตรวจกติกาซ้ำอีกรอบ เพราะระหว่างที่ไฟล์กำลังเก็บ
    ผู้สอนอาจตรวจงานนี้เสร็จ / ปิดวิชา / เลื่อนกำหนดส่ง (กป1)
    received_at = ตอนเซิร์ฟเวอร์เริ่มรับคำขอ → เวลาส่ง (submission_time)
    ส่งใหม่ = ลบไฟล์ชุดเดิมแล้วใส่ชุดใหม่ในแถวเดิม (ไฟล์จริงของชุดเดิมหายหลังบันทึกเสร็จ — signals.py)
    is_late ตั้งใหม่ทุกครั้งตามเวลาที่ส่ง — คนที่เคยส่งทันแล้วส่งใหม่หลังกำหนดจึงกลายเป็นส่งช้า (งถ2)
    คืน True ถ้าเป็นการส่งครั้งแรก
    """
    now = submission_time(received_at, timezone.now())
    submission = my_submission(assignment, student, lock=True)
    ensure_can_submit(course, assignment, submission, now, confirm_late=confirm_late)
    late = is_past_due(assignment, now)
    created = submission is None
    if created:
        submission = Submission.objects.create(
            assignment=assignment, student=student, submitted_at=now, is_late=late, note=note
        )
    else:
        submission.files.all().delete()
        submission.submitted_at, submission.is_late, submission.note = now, late, note
        submission.save(update_fields=["submitted_at", "is_late", "note", "updated_at"])
    for upload in uploads:
        SubmissionFile.objects.create(
            submission=submission,
            file_url=upload.name,
            file_name=upload.info.name,
            file_size=upload.info.size,
            mime_type=upload.info.mime,
        )
    return created
