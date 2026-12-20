"""
ตัวแปลง / ตรวจข้อมูล (serializer) ของ API งานฝั่งผู้สอน (ขั้น 6.3) — อ้างอิง docs/api.md §13

ขาออก: AssignmentSerializer (งาน 1 ชิ้น + ตัวเลขสรุป — ใช้ทั้งรายการและรายละเอียด)
ขาเข้า: AssignmentWriteSerializer (สร้าง / แก้ ; แก้ส่งเฉพาะช่องที่แก้ได้)
"""

from decimal import Decimal

from rest_framework import serializers

from academics.models import Course
from assignments.models import Assignment
from content.models import Module


class AssignmentSerializer(serializers.ModelSerializer):
    """งาน 1 ชิ้น — ต้องได้ queryset จาก services.with_summary() (ตัวเลข *_count คำนวณใน SQL)"""

    # บทที่เกี่ยวข้อง ; null = ไม่อยู่ในบทใด
    module = serializers.IntegerField(source="module_id", read_only=True)
    module_title = serializers.CharField(source="module.title", read_only=True, default=None)
    student_count = serializers.IntegerField(read_only=True)
    submitted_count = serializers.IntegerField(read_only=True)
    pending_count = serializers.IntegerField(read_only=True)
    graded_count = serializers.IntegerField(read_only=True)
    # ตรวจแล้วอย่างน้อย 1 คน → แก้คะแนนเต็มไม่ได้ (งธ1)
    max_score_locked = serializers.SerializerMethodField()
    # ไม่เคยเผยแพร่ → ลบได้
    can_delete = serializers.SerializerMethodField()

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
            "published_at",
            "student_count",
            "submitted_count",
            "pending_count",
            "graded_count",
            "max_score_locked",
            "can_delete",
            "created_at",
            "updated_at",
        ]

    def get_max_score_locked(self, assignment: Assignment) -> bool:
        return assignment.graded_count > 0

    def get_can_delete(self, assignment: Assignment) -> bool:
        return assignment.published_at is None


class AssignmentWriteSerializer(serializers.ModelSerializer):
    """
    สร้าง / แก้งาน — ต้องส่ง context={"course": วิชา}
    - title, max_score, late_policy บังคับตอนสร้าง (late_policy ไม่มีค่าเริ่มต้น — ผู้สอนต้องเลือกเอง)
    - module: บทของวิชานี้เท่านั้น ; ของวิชาอื่น → {"module": ["does_not_exist"]} ; null = ไม่อยู่ในบทใด
    - due_at: null = ไม่มีกำหนดส่ง ; เป็นเวลาที่ผ่านไปแล้วได้ (บันทึกงานย้อนหลัง — หน้าจอเป็นคนเตือน)
    """

    module = serializers.PrimaryKeyRelatedField(
        queryset=Module.objects.none(), allow_null=True, required=False
    )
    # ตรงกับช่องในตาราง (max_digits=7, decimal_places=2) ; ต้องมากกว่า 0 เพราะสมุดคะแนนก้อน 7 หารด้วยค่านี้
    max_score = serializers.DecimalField(max_digits=7, decimal_places=2, min_value=Decimal("0.01"))

    class Meta:
        model = Assignment
        fields = ["title", "description", "module", "max_score", "due_at", "late_policy"]

    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        course: Course = self.context["course"]
        self.fields["module"].queryset = Module.objects.filter(course=course)
