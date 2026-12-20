"""
หน้าดูแบบทดสอบใน Django admin (/admin/assessments/…) — สำหรับนักพัฒนาตรวจข้อมูล
**ดูได้อย่างเดียว**: การสร้าง / แก้ / ลบต้องผ่าน API (ขั้น 5.3–5.4) ซึ่งตรวจสิทธิ์ ตรวจไฟล์ ล็อกการแก้ และจด AuditLog
(กติกาข้ามก้อน: "ตารางใหม่ในหน้า /admin/ ดูได้อย่างเดียว" ; ชื่อในหน้า = ชื่อ model / field ; id เป็นคอลัมน์แรก)
"""

from django.contrib import admin

from assessments.models import (
    Answer,
    Choice,
    MatchingPair,
    Question,
    QuestionMedia,
    Quiz,
    QuizAttempt,
)
from common.admin_display import file_size_with_readable
from content.admin import ReadOnlyAdmin


def all_fields(model: type) -> tuple[str, ...]:
    """ทุกช่องของตาราง (ยกเว้น id) — ใช้เป็นช่องอ่านอย่างเดียวในหน้ารายละเอียด"""
    return tuple(field.name for field in model._meta.concrete_fields if field.name != "id")


@admin.register(Quiz)
class QuizAdmin(ReadOnlyAdmin):
    """รายการแบบทดสอบ กรองตามสถานะ ค้นหาจากชื่อหรือรหัสวิชา"""

    list_display = ("id", "title", "course", "module", "is_published", "time_limit_minutes")
    list_display_links = ("id", "title")
    list_filter = ("is_published", "shuffle_questions", "show_question_results")
    search_fields = ("title", "course__course_id", "course__name")
    list_select_related = ("course", "module")
    fields = all_fields(Quiz)
    readonly_fields = fields


@admin.register(Question)
class QuestionAdmin(ReadOnlyAdmin):
    """รายการคำถาม กรองตามชนิด ค้นหาจากโจทย์หรือชื่อแบบทดสอบ"""

    list_display = ("id", "question_type", "quiz", "order", "points")
    list_display_links = ("id", "question_type")
    list_filter = ("question_type",)
    search_fields = ("text", "quiz__title")
    list_select_related = ("quiz",)
    fields = all_fields(Question)
    readonly_fields = fields


@admin.register(QuestionMedia)
class QuestionMediaAdmin(ReadOnlyAdmin):
    """รายการไฟล์ประกอบโจทย์"""

    list_display = ("id", "media_type", "question", "order", "file_name", "file_size_display")
    list_display_links = ("id", "media_type")
    list_filter = ("media_type",)
    search_fields = ("file_name", "external_url", "question__quiz__title")
    list_select_related = ("question",)
    fields = all_fields(QuestionMedia)
    readonly_fields = fields

    # หัวคอลัมน์ยังเป็น "file_size" ตามกติกาชื่อในหน้า /admin/ ; เรียงตามขนาดจริงได้
    @admin.display(description="file_size", ordering="file_size")
    def file_size_display(self, obj: QuestionMedia) -> str:
        return file_size_with_readable(obj.file_size)


@admin.register(Choice)
class ChoiceAdmin(ReadOnlyAdmin):
    """รายการตัวเลือก (ปรนัย / ถูก-ผิด / เติมคำ)"""

    list_display = ("id", "text", "question", "blank_no", "is_correct", "order")
    list_display_links = ("id", "text")
    list_filter = ("is_correct",)
    search_fields = ("text", "question__quiz__title")
    list_select_related = ("question",)
    fields = all_fields(Choice)
    readonly_fields = fields


@admin.register(MatchingPair)
class MatchingPairAdmin(ReadOnlyAdmin):
    """รายการคู่ / ตัวหลอกของข้อจับคู่"""

    list_display = ("id", "left_text", "right_text", "is_distractor", "question", "order")
    list_display_links = ("id", "left_text")
    list_filter = ("is_distractor",)
    search_fields = ("left_text", "right_text", "question__quiz__title")
    list_select_related = ("question",)
    fields = all_fields(MatchingPair)
    readonly_fields = fields


@admin.register(QuizAttempt)
class QuizAttemptAdmin(ReadOnlyAdmin):
    """รายการการทำแบบทดสอบ กรองตามสถานะ ค้นหาจากผู้เรียนหรือชื่อแบบทดสอบ"""

    list_display = ("id", "quiz", "student", "attempt_number", "status", "score", "submitted_at")
    list_display_links = ("id", "quiz")
    list_filter = ("status",)
    search_fields = ("student__email", "student__student_or_staff_id", "quiz__title")
    list_select_related = ("quiz", "student")
    fields = all_fields(QuizAttempt)
    readonly_fields = fields


@admin.register(Answer)
class AnswerAdmin(ReadOnlyAdmin):
    """รายการคำตอบ"""

    list_display = ("id", "attempt", "question", "is_correct", "points_awarded")
    list_display_links = ("id", "attempt")
    list_filter = ("is_correct",)
    search_fields = ("attempt__student__email", "attempt__quiz__title")
    list_select_related = ("attempt", "question")
    fields = all_fields(Answer)
    readonly_fields = fields
