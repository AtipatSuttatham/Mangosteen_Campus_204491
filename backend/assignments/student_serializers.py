"""
ตัวแปลงข้อมูล (serializer) ของ API งานฝั่งผู้เรียน (ขั้น 6.5) — อ้างอิง docs/api.md §14

ขาออก: StudentAssignmentSerializer (งาน 1 ชิ้น + การส่งของฉัน + ส่งได้ไหม — ใช้ทั้งรายการและรายละเอียด)
ขาเข้า: SubmissionUploadSerializer (ส่ง / ส่งใหม่ แบบ multipart)

ไม่ส่งตัวเลขสรุปของผู้สอน (ส่งแล้วกี่คน / รอตรวจ) และไม่ส่งการส่งของคนอื่นเลย
"""

from django.utils import timezone
from rest_framework import serializers

from assignments.models import Assignment, Submission, SubmissionFile
from assignments.serializers import AttachmentSerializer
from assignments.student_services import is_past_due, submit_block
from common.file_links import file_download_url, file_view_url

# หมายเหตุถึงผู้สอนยาวได้ไม่เกินนี้ (ช่องในตารางไม่จำกัด — กันข้อความยาวผิดปกติ)
NOTE_MAX_LENGTH = 2000


class SubmissionFileSerializer(serializers.ModelSerializer):
    """ไฟล์ที่ส่ง 1 ไฟล์ — ลิงก์ชั่วคราว (ไฟล์ส่วนตัว ; ชื่อช่องเดียวกับไฟล์โจทย์)"""

    file_link = serializers.SerializerMethodField()
    download_link = serializers.SerializerMethodField()

    class Meta:
        model = SubmissionFile
        fields = ["id", "file_name", "file_size", "mime_type", "file_link", "download_link"]

    def get_file_link(self, file: SubmissionFile) -> str:
        return file_view_url(file.file_url, file.mime_type)

    def get_download_link(self, file: SubmissionFile) -> str:
        return file_download_url(file.file_url, file.file_name)


class MySubmissionSerializer(serializers.ModelSerializer):
    """การส่งของฉัน — คะแนน / ข้อเสนอแนะส่งเฉพาะเมื่อตรวจแล้ว (กันเห็นคะแนนที่ผู้สอนยังตรวจไม่เสร็จ)"""

    files = SubmissionFileSerializer(many=True, read_only=True)
    score = serializers.SerializerMethodField()
    feedback = serializers.SerializerMethodField()

    class Meta:
        model = Submission
        fields = [
            "id",
            "status",
            "submitted_at",
            "is_late",
            "note",
            "files",
            "score",
            "feedback",
            "graded_at",
        ]

    def get_score(self, submission: Submission) -> str | None:
        if submission.status != Submission.Status.GRADED or submission.score is None:
            return None
        # รูปแบบเดียวกับ DecimalField ของ DRF (ข้อความ เช่น "8.50") — เหมือน max_score
        return serializers.DecimalField(max_digits=7, decimal_places=2).to_representation(
            submission.score
        )

    def get_feedback(self, submission: Submission) -> str:
        return submission.feedback if submission.status == Submission.Status.GRADED else ""


class StudentAssignmentSerializer(serializers.ModelSerializer):
    """
    งาน 1 ชิ้นฉบับผู้เรียน — ต้องได้ queryset จาก student_services.my_assignments() (มี my_submissions)
    context: course (วิชา — ใช้ตัดสินว่าส่งได้ไหม) และ now (เวลาเดียวกันทั้งคำตอบ — ไม่ส่งมาใช้เวลาปัจจุบัน)

    สถานะการส่งคำนวณที่เซิร์ฟเวอร์ (หน้าเว็บแค่แสดง — ห้ามเชื่อนาฬิกาเครื่องผู้เรียน):
    - is_past_due: เลยกำหนดส่งแล้ว
    - submit_block: เหตุผลที่ส่งไม่ได้ (รหัส error) ; null = ส่งได้
    - would_be_late: ส่งตอนนี้จะเป็น "ส่งช้า" → หน้าเว็บเตือนก่อนเลือกไฟล์ + ถามยืนยันตอนกดส่ง
    """

    module = serializers.IntegerField(source="module_id", read_only=True)
    module_title = serializers.CharField(source="module.title", read_only=True, default=None)
    attachments = AttachmentSerializer(many=True, read_only=True)
    my_submission = serializers.SerializerMethodField()
    is_past_due = serializers.SerializerMethodField()
    submit_block = serializers.SerializerMethodField()
    would_be_late = serializers.SerializerMethodField()

    class Meta:
        model = Assignment
        fields = [
            "id",
            "title",
            "description",
            "module",
            "module_title",
            "max_score",
            "due_at",
            "late_policy",
            "is_published",
            "attachments",
            "my_submission",
            "is_past_due",
            "submit_block",
            "would_be_late",
        ]

    def _now(self):
        return self.context.get("now") or timezone.now()

    @staticmethod
    def _mine(assignment: Assignment) -> Submission | None:
        return assignment.my_submissions[0] if assignment.my_submissions else None

    def get_my_submission(self, assignment: Assignment) -> dict | None:
        mine = self._mine(assignment)
        return MySubmissionSerializer(mine).data if mine else None

    def get_is_past_due(self, assignment: Assignment) -> bool:
        return is_past_due(assignment, self._now())

    def get_submit_block(self, assignment: Assignment) -> str | None:
        return submit_block(self.context["course"], assignment, self._mine(assignment), self._now())

    def get_would_be_late(self, assignment: Assignment) -> bool:
        return self.get_submit_block(assignment) is None and self.get_is_past_due(assignment)


class SubmissionUploadSerializer(serializers.Serializer):
    """
    ส่ง / ส่งใหม่ (multipart): files (หลายไฟล์ ชื่อช่องเดียวกัน), note, confirm_late
    จำนวน / ชนิด / ขนาดไฟล์ตรวจใน student_services เพื่อให้ได้รหัส error เฉพาะเรื่อง
    """

    files = serializers.ListField(
        child=serializers.FileField(allow_empty_file=True, use_url=False),
        required=False,
        default=list,
    )
    note = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        max_length=NOTE_MAX_LENGTH,
        trim_whitespace=True,
    )
    confirm_late = serializers.BooleanField(required=False, default=False)
