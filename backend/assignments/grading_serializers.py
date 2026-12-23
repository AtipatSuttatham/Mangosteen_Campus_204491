"""
ตัวแปลงข้อมูล (serializer) ของ API ตรวจงาน (ขั้น 6.6) — อ้างอิง docs/api.md §15

ขาออก: RosterRowSerializer (แถวในรายชื่อ — ไม่มีไฟล์ / หมายเหตุ ให้คำตอบเล็ก) และ
       GradingSubmissionSerializer (การส่ง 1 แถวแบบเต็ม — ผู้สอนเห็นคะแนน / ข้อเสนอแนะเสมอ)
"""

from rest_framework import serializers

from accounts.models import User
from assignments.grading_services import RosterRow
from assignments.models import Submission
from assignments.student_serializers import SubmissionFileSerializer


class GradingStudentSerializer(serializers.ModelSerializer):
    """ผู้เรียน 1 คน — รูปแบบเดียวกับผลแบบทดสอบ (id = รหัสนักศึกษา ซึ่งเป็น PK — ขั้น PK.2)"""

    id = serializers.CharField(source="pk", read_only=True)

    class Meta:
        model = User
        fields = ["id", "first_name", "last_name", "student_or_staff_id"]
        read_only_fields = fields


class SubmissionBriefSerializer(serializers.ModelSerializer):
    """การส่งแบบย่อ (แถวในรายชื่อ): เวลาส่ง / ส่งช้า / คะแนน"""

    class Meta:
        model = Submission
        fields = ["id", "status", "submitted_at", "is_late", "score", "graded_at"]
        read_only_fields = fields


class RosterRowSerializer(serializers.Serializer):
    """แถวในรายชื่อ: status = pending / graded / not_submitted ; submission = null เมื่อยังไม่ส่ง"""

    student = GradingStudentSerializer()
    status = serializers.CharField()
    submission = SubmissionBriefSerializer(allow_null=True)

    def to_representation(self, row: RosterRow) -> dict:
        return {
            "student": GradingStudentSerializer(row.student).data,
            "status": row.status,
            "submission": SubmissionBriefSerializer(row.submission).data
            if row.submission
            else None,
        }


class GradingSubmissionSerializer(serializers.ModelSerializer):
    """
    การส่ง 1 แถวแบบเต็มสำหรับผู้สอน — ไฟล์ (ลิงก์ชั่วคราว) + หมายเหตุ + คะแนน + ข้อเสนอแนะ + ผู้ตรวจ
    submitted_at ใช้เป็น "รุ่น" ของงานที่ส่ง: ตอนบันทึกคะแนนหน้าเว็บส่งค่านี้กลับมา ถ้าผู้เรียนส่งใหม่ระหว่างนั้น
    ค่าจะไม่ตรง → 409 submission_changed (กันให้คะแนนไฟล์ที่ผู้สอนยังไม่เคยเห็น)
    """

    files = SubmissionFileSerializer(many=True, read_only=True)
    graded_by_name = serializers.SerializerMethodField()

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
            "graded_by_name",
        ]
        read_only_fields = fields

    def get_graded_by_name(self, submission: Submission) -> str | None:
        grader = submission.graded_by
        return f"{grader.first_name} {grader.last_name}".strip() if grader else None
