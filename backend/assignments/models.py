"""
ตารางของงานที่มอบหมาย (ก้อน 6):
  Assignment → AssignmentAttachment (ไฟล์โจทย์) และ Assignment → Submission → SubmissionFile (ไฟล์ที่ส่ง)
อ้างอิง: docs/database.md §8 (รายงานตาราง 4.13–4.16), §11 v2.18–v2.19 และ docs/decisions/block-6.md

กฎที่ฐานข้อมูลบังคับเอง (ไม่ว่าข้อมูลจะเข้ามาทางไหน): คะแนนเต็ม > 0, คะแนนที่ให้ไม่ติดลบ,
ผู้เรียน 1 คนมีการส่ง 1 แถวต่องาน, "ตรวจแล้ว" ⇔ มีคะแนน + เวลาที่ตรวจ, ไฟล์ต้องมีข้อมูลครบทุกช่อง,
งานที่มีคนส่งแล้วลบไม่ได้

กฎที่ตรวจในชั้น API (ขั้น 6.3, 6.5, 6.6) เพราะต้องดูเวลา สิทธิ์ หรือหลายแถวพร้อมกัน: ส่งช้า / ปิดรับ / ส่งใหม่ (งถ2),
1–5 ไฟล์ + ชนิด + ขนาด (งต1), คะแนนไม่เกินคะแนนเต็ม, ล็อกคะแนนเต็มหลังตรวจคนแรก (งธ1),
ลบได้เฉพาะงานที่ไม่เคยเผยแพร่, สิทธิ์ต่อรายวิชา
"""

from django.conf import settings
from django.db import models
from django.db.models import Q

from academics.models import Course
from assignments.uploads import attachment_upload_path, submission_upload_path
from common.models import TimeStampedModel
from content.models import Module


def file_complete_constraint(name: str) -> models.CheckConstraint:
    """1 แถว = 1 ไฟล์เสมอ → ตำแหน่ง / ชื่อเดิม / ขนาด / ชนิดต้องมีครบ (ขนาดเป็น NOT NULL อยู่แล้ว)"""
    return models.CheckConstraint(
        condition=Q(file_url__gt="", file_name__gt="", mime_type__gt=""), name=name
    )


class Assignment(TimeStampedModel):
    """งานที่ผู้สอนมอบหมาย 1 ชิ้น"""

    class LatePolicy(models.TextChoices):
        """เลยกำหนดส่งแล้วทำอย่างไร (ค่าซ้ำใน CheckConstraint ด้านล่าง ต้องแก้คู่กัน)"""

        CLOSED_AFTER_DUE = "closed_after_due", "ปิดรับเมื่อเลยกำหนด"
        ACCEPT_LATE = "accept_late", "รับและทำเครื่องหมายว่าส่งช้า"

    # รายวิชาที่งานนี้อยู่ — ลบรายวิชา → ลบงานตาม (แต่ลบไม่ได้ถ้ามีคนส่งแล้ว: Submission.assignment = PROTECT)
    course = models.ForeignKey(
        Course, verbose_name="course", on_delete=models.CASCADE, related_name="assignments"
    )
    # บทที่เกี่ยวข้อง (หน้าจอเรียก Module ว่า "บท") ไม่บังคับ ; ลบบท → งานยังอยู่ แค่หลุดจากบท (SET_NULL)
    module = models.ForeignKey(
        Module,
        verbose_name="module",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assignments",
    )
    # ชื่องาน
    title = models.CharField("title", max_length=200)
    # โจทย์ (Markdown) — ไม่บังคับ เพราะโจทย์อาจอยู่ในไฟล์แนบทั้งหมด
    description = models.TextField("description", blank=True)
    # คะแนนเต็ม — แก้ไม่ได้เมื่อมีงานที่ตรวจแล้วอย่างน้อย 1 คน (งธ1 — ตรวจในชั้น API)
    max_score = models.DecimalField("max_score", max_digits=7, decimal_places=2)
    # กำหนดส่ง ; NULL = ไม่มีกำหนดส่ง (ไม่มีทางส่งช้า)
    due_at = models.DateTimeField("due_at", null=True, blank=True)
    # เลยกำหนดแล้วรับไหม — ไม่มีค่าเริ่มต้น ให้ผู้เรียกระบุเอง เพราะมีผลกับสิทธิ์ส่งงานของผู้เรียนโดยตรง
    late_policy = models.CharField("late_policy", max_length=20, choices=LatePolicy.choices)
    # True = ผู้เรียนเห็น ; งานใหม่เริ่มที่ยังไม่เผยแพร่ (บันทึกร่าง)
    is_published = models.BooleanField("is_published", default=False)
    # เวลาที่เผยแพร่ครั้งแรก — ตั้งครั้งเดียวและไม่ล้างตอนยกเลิกเผยแพร่ ; ใช้ตัดสินว่า "เคยเผยแพร่" ไหม
    # (ลบงานได้เฉพาะที่ไม่เคยเผยแพร่ — ตรวจในชั้น API) ; NULL = ไม่เคยเผยแพร่ ; แบบเดียวกับ Quiz.published_at
    published_at = models.DateTimeField("published_at", null=True, blank=True)
    # ผู้สร้าง ; บัญชีถูกลบจริง → NULL (ปกติไม่ลบ ใช้ระงับ)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="created_by",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    # หมายเหตุ: ช่องหมวดคะแนน (grading_category) และ is_graded ของสเปกยังไม่ใส่ — เพิ่มในก้อน 7 พร้อมตาราง
    # หมวดคะแนน (งท1 — แนวเดียวกับ Quiz)

    class Meta:
        # ชื่อในหน้า /admin/ = "ชื่อ model (ชื่อตารางจริง)" (กติกา docs/database.md §1)
        verbose_name = "Assignment (assignments_assignment)"
        verbose_name_plural = "Assignment (assignments_assignment)"
        ordering = ("id",)
        constraints = [
            # คะแนนเต็ม 0 ไม่ได้ — สมุดคะแนนก้อน 7 ต้องหารด้วยค่านี้
            models.CheckConstraint(
                condition=Q(max_score__gt=0), name="assignments_assignment_max_score_positive"
            ),
            models.CheckConstraint(
                # เขียนค่าตรง ๆ เพราะใน Meta เรียก LatePolicy ของคลาสนอกไม่ได้
                condition=Q(late_policy__in=["closed_after_due", "accept_late"]),
                name="assignments_assignment_late_policy_valid",
            ),
            # กำลังเผยแพร่ → ต้องมีเวลาเผยแพร่ครั้งแรก
            models.CheckConstraint(
                condition=Q(is_published=False) | Q(published_at__isnull=False),
                name="assignments_assignment_published_has_time",
            ),
        ]

    def __str__(self) -> str:
        # ใช้ใน /admin/ และ AuditLog.object_repr
        return self.title


class AssignmentAttachment(TimeStampedModel):
    """ไฟล์ประกอบโจทย์ 1 ไฟล์ที่ผู้สอนแนบ (งานหนึ่งแนบได้หลายไฟล์ หรือไม่แนบเลย)"""

    # งานที่ไฟล์นี้ประกอบ — ลบงาน → ลบแถวและไฟล์ตาม (signals.py)
    assignment = models.ForeignKey(
        Assignment, verbose_name="assignment", on_delete=models.CASCADE, related_name="attachments"
    )
    # ตำแหน่งไฟล์บนที่เก็บไฟล์ (ไม่เก็บลิงก์เต็ม — ระบบสร้างลิงก์ตอนเรียกใช้)
    file_url = models.FileField("file_url", upload_to=attachment_upload_path, max_length=255)
    # ชื่อไฟล์เดิม — ใช้ตั้งชื่อตอนดาวน์โหลด (ชื่อบนที่เก็บไฟล์เป็นชื่อสุ่ม)
    file_name = models.CharField("file_name", max_length=255)
    # ขนาดไฟล์ (ไบต์)
    file_size = models.PositiveBigIntegerField("file_size")
    # ชนิดไฟล์ เช่น application/pdf — มาจากตารางของระบบ ไม่เชื่อเบราว์เซอร์ (ตั้งในชั้น API)
    mime_type = models.CharField("mime_type", max_length=100)

    class Meta:
        verbose_name = "AssignmentAttachment (assignments_assignmentattachment)"
        verbose_name_plural = "AssignmentAttachment (assignments_assignmentattachment)"
        # เรียงตามลำดับที่แนบ
        ordering = ("id",)
        constraints = [file_complete_constraint("assignments_attachment_file_complete")]

    def __str__(self) -> str:
        return self.file_name


class Submission(TimeStampedModel):
    """
    การส่งงานของผู้เรียน 1 คนต่องาน 1 ชิ้น — มีแถวเดียวเสมอ ส่งใหม่ = แก้แถวเดิมและแทนที่ไฟล์ทั้งชุด (งถ2)
    ยังไม่ส่ง = ไม่มีแถว ; เวลาทุกช่องใช้ของเซิร์ฟเวอร์ (ห้ามเชื่อเวลาจากเบราว์เซอร์)
    """

    class Status(models.TextChoices):
        """สถานะการส่ง (ค่าซ้ำใน CheckConstraint ด้านล่าง ต้องแก้คู่กัน)"""

        SUBMITTED = "submitted", "ส่งแล้ว รอตรวจ"
        GRADED = "graded", "ตรวจแล้ว"

    # งานที่ส่ง — มีคนส่งแล้วลบงานไม่ได้ (PROTECT — เป็นทางเชื่อมเข้าสู่คะแนน)
    assignment = models.ForeignKey(
        Assignment, verbose_name="assignment", on_delete=models.PROTECT, related_name="submissions"
    )
    # ผู้เรียน — ลบบัญชีไม่ได้ถ้าเคยส่งงาน (PROTECT ; ปกติใช้ระงับบัญชี)
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="student",
        on_delete=models.PROTECT,
        related_name="submissions",
    )
    # ตรวจแล้ว (graded) = ผู้เรียนส่งใหม่ไม่ได้
    status = models.CharField(
        "status", max_length=20, choices=Status.choices, default=Status.SUBMITTED
    )
    # เวลาที่ส่งครั้งล่าสุด = ตอนเซิร์ฟเวอร์เริ่มรับคำขอ (student_services.submission_time)
    submitted_at = models.DateTimeField("submitted_at")
    # ส่งช้าไหม — คำนวณตอนส่งแล้วเก็บไว้ ไม่คำนวณสดจาก due_at เพราะผู้สอนแก้กำหนดส่งภายหลังได้
    is_late = models.BooleanField("is_late", default=False)
    # หมายเหตุที่ผู้เรียนฝากถึงผู้สอน — ไม่บังคับ
    note = models.TextField("note", blank=True)
    # คะแนนที่ผู้สอนให้ (ส่งช้า ผู้สอนหักเอง) ; NULL = ยังไม่ตรวจ
    score = models.DecimalField("score", max_digits=7, decimal_places=2, null=True, blank=True)
    # ข้อเสนอแนะถึงผู้เรียน — ไม่บังคับ
    feedback = models.TextField("feedback", blank=True)
    # ผู้ตรวจ / เวลาที่ตรวจ ; graded_by เป็น NULL ได้แม้ตรวจแล้ว (บัญชีผู้ตรวจถูกลบ) จึงไม่อยู่ใน constraint
    graded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="graded_by",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    graded_at = models.DateTimeField("graded_at", null=True, blank=True)

    class Meta:
        verbose_name = "Submission (assignments_submission)"
        verbose_name_plural = "Submission (assignments_submission)"
        ordering = ("assignment", "student")
        constraints = [
            # 1 แถวต่อผู้เรียนต่องาน — กันกดส่งจาก 2 แท็บพร้อมกันแล้วได้ 2 แถว
            # (unique นี้เป็น index ให้หน้ารายชื่อผู้ส่งของงานด้วย จึงไม่ต้องเพิ่ม index แยก)
            models.UniqueConstraint(
                fields=["assignment", "student"], name="assignments_submission_unique"
            ),
            models.CheckConstraint(
                condition=Q(score__isnull=True) | Q(score__gte=0),
                name="assignments_submission_score_not_negative",
            ),
            # ตรวจแล้ว ⇔ มีทั้งคะแนนและเวลาที่ตรวจ ; รอตรวจ ⇔ ไม่มีทั้งคู่ — กันผู้เรียนเห็นคะแนนของงาน
            # ที่ยังไม่ตรวจ หรือเห็นว่า "ตรวจแล้ว" แต่ไม่มีคะแนน (สถานะนอกรายการก็ไม่ผ่านข้อนี้)
            models.CheckConstraint(
                condition=(
                    Q(status="submitted", score__isnull=True, graded_at__isnull=True)
                    | Q(status="graded", score__isnull=False, graded_at__isnull=False)
                ),
                name="assignments_submission_grade_matches_status",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.student} — {self.assignment}"


class SubmissionFile(TimeStampedModel):
    """ไฟล์ 1 ไฟล์ที่ผู้เรียนส่ง (1–5 ไฟล์ต่อการส่ง — ตรวจในชั้น API)"""

    # การส่งที่ไฟล์นี้อยู่ — ลบการส่ง → ลบแถวและไฟล์ตาม (signals.py)
    submission = models.ForeignKey(
        Submission, verbose_name="submission", on_delete=models.CASCADE, related_name="files"
    )
    # 4 ช่องนี้ความหมายเดียวกับ AssignmentAttachment
    file_url = models.FileField("file_url", upload_to=submission_upload_path, max_length=255)
    file_name = models.CharField("file_name", max_length=255)
    file_size = models.PositiveBigIntegerField("file_size")
    mime_type = models.CharField("mime_type", max_length=100)

    class Meta:
        verbose_name = "SubmissionFile (assignments_submissionfile)"
        verbose_name_plural = "SubmissionFile (assignments_submissionfile)"
        # เรียงตามลำดับที่เลือกไฟล์
        ordering = ("id",)
        constraints = [file_complete_constraint("assignments_submissionfile_file_complete")]

    def __str__(self) -> str:
        return self.file_name
