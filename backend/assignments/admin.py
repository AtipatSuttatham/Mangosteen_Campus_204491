"""
หน้าดูงานและการส่งงานใน Django admin (/admin/assignments/…) — สำหรับนักพัฒนาตรวจข้อมูล
**ดูได้อย่างเดียว**: การสร้าง / แก้ / ส่ง / ตรวจต้องผ่าน API (ขั้น 6.3–6.6) ซึ่งตรวจสิทธิ์ ตรวจไฟล์ และจด AuditLog
(กติกาข้ามก้อน: "ตารางใหม่ในหน้า /admin/ ดูได้อย่างเดียว" ; ชื่อในหน้า = ชื่อ model / field ; id เป็นคอลัมน์แรก)
"""

from django.contrib import admin

from assignments.models import Assignment, AssignmentAttachment, Submission, SubmissionFile
from common.admin_display import all_fields, file_size_with_readable
from content.admin import ReadOnlyAdmin


@admin.register(Assignment)
class AssignmentAdmin(ReadOnlyAdmin):
    """รายการงาน กรองตามสถานะ / การรับงานส่งช้า ค้นหาจากชื่อหรือรหัสวิชา"""

    list_display = (
        "id",
        "title",
        "course",
        "module",
        "max_score",
        "due_at",
        "late_policy",
        "is_published",
    )
    list_display_links = ("id", "title")
    list_filter = ("is_published", "late_policy")
    search_fields = ("title", "course__course_id", "course__name")
    list_select_related = ("course", "module")
    fields = all_fields(Assignment)
    readonly_fields = fields


@admin.register(AssignmentAttachment)
class AssignmentAttachmentAdmin(ReadOnlyAdmin):
    """รายการไฟล์ประกอบโจทย์ ค้นหาจากชื่อไฟล์ ชื่องาน หรือรหัสวิชา"""

    list_display = ("id", "file_name", "assignment", "file_size_display", "mime_type")
    list_display_links = ("id", "file_name")
    search_fields = ("file_name", "assignment__title", "assignment__course__course_id")
    list_select_related = ("assignment",)
    fields = all_fields(AssignmentAttachment)
    readonly_fields = fields

    # หัวคอลัมน์ยังเป็น "file_size" ตามกติกาชื่อในหน้า /admin/ ; เรียงตามขนาดจริงได้
    @admin.display(description="file_size", ordering="file_size")
    def file_size_display(self, obj: AssignmentAttachment) -> str:
        return file_size_with_readable(obj.file_size)


@admin.register(Submission)
class SubmissionAdmin(ReadOnlyAdmin):
    """รายการการส่งงาน กรองตามสถานะ / ส่งช้า ค้นหาจากผู้เรียน ชื่องาน หรือรหัสวิชา"""

    list_display = ("id", "assignment", "student", "status", "is_late", "score", "submitted_at")
    list_display_links = ("id", "assignment")
    list_filter = ("status", "is_late")
    search_fields = (
        "student__email",
        "student__student_or_staff_id",
        "assignment__title",
        "assignment__course__course_id",
    )
    list_select_related = ("assignment", "student")
    fields = all_fields(Submission)
    readonly_fields = fields


@admin.register(SubmissionFile)
class SubmissionFileAdmin(ReadOnlyAdmin):
    """รายการไฟล์ที่ผู้เรียนส่ง ค้นหาจากชื่อไฟล์ ผู้เรียน หรือชื่องาน"""

    list_display = ("id", "file_name", "submission", "file_size_display", "mime_type")
    list_display_links = ("id", "file_name")
    search_fields = (
        "file_name",
        "submission__student__email",
        "submission__student__student_or_staff_id",
        "submission__assignment__title",
    )
    # ชื่อของการส่ง = "ผู้เรียน — งาน" จึงดึงทั้งสองตารางมาพร้อมกัน ไม่ต้องถามฐานข้อมูลทีละแถว
    list_select_related = ("submission__assignment", "submission__student")
    fields = all_fields(SubmissionFile)
    readonly_fields = fields

    @admin.display(description="file_size", ordering="file_size")
    def file_size_display(self, obj: SubmissionFile) -> str:
        return file_size_with_readable(obj.file_size)
