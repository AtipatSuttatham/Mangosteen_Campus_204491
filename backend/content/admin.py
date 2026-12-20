"""
หน้าดูหน่วยการเรียนและเนื้อหาใน Django admin (/admin/content/…) — สำหรับนักพัฒนาตรวจข้อมูล
**ดูได้อย่างเดียว**: การสร้าง/แก้/ลบต้องผ่าน API (ขั้น 4.3) ซึ่งตรวจสิทธิ์ ตรวจไฟล์ และจด AuditLog
(แบบเดียวกับหน้า /admin/ ของรายวิชาและการลงทะเบียน)
"""

from django.contrib import admin
from django.http import HttpRequest

from academics.admin_filters import RelatedCourseSemesterFilter, RelatedCourseYearFilter
from common.admin_display import file_size_with_readable
from content.models import Content, Module


class ReadOnlyAdmin(admin.ModelAdmin):
    """ปิดการเพิ่ม/แก้/ลบ — ทุกช่องในหน้ารายละเอียดเป็นแบบอ่านอย่างเดียว"""

    def has_add_permission(self, request: HttpRequest) -> bool:
        return False

    def has_change_permission(self, request: HttpRequest, obj: object | None = None) -> bool:
        return False

    def has_delete_permission(self, request: HttpRequest, obj: object | None = None) -> bool:
        return False


@admin.register(Module)
class ModuleAdmin(ReadOnlyAdmin):
    """รายการหน่วยการเรียน กรองตามสถานะ ค้นหาจากชื่อหน่วยหรือรหัสวิชา"""

    # id ขึ้นก่อน (ทุกตารางในหน้า /admin/) ; กดเปิดรายละเอียดได้ทั้ง id และชื่อหน่วย (คอลัมน์ที่กดได้เดิม)
    list_display = ("id", "title", "course", "order", "is_published")
    list_display_links = ("id", "title")
    list_filter = ("is_published", RelatedCourseYearFilter, RelatedCourseSemesterFilter)
    search_fields = ("title", "course__course_id", "course__name")
    list_select_related = ("course",)
    fields = ("course", "title", "description", "order", "is_published", "created_at", "updated_at")
    readonly_fields = fields


@admin.register(Content)
class ContentAdmin(ReadOnlyAdmin):
    """รายการเนื้อหา กรองตามชนิด / สถานะ ค้นหาจากหัวข้อ ชื่อไฟล์ หรือรหัสวิชา"""

    # id ขึ้นก่อน (ทุกตารางในหน้า /admin/) ; กดเปิดรายละเอียดได้ทั้ง id และหัวข้อ (คอลัมน์ที่กดได้เดิม)
    list_display = (
        "id",
        "title",
        "content_type",
        "module",
        "order",
        "is_published",
        "file_name",
        "file_size_display",
    )
    list_display_links = ("id", "title")
    list_filter = ("content_type", "is_published", "allow_download", "show_title")
    search_fields = ("title", "file_name", "module__title", "module__course__course_id")
    list_select_related = ("module",)
    fields = (
        "module",
        "title",
        "content_type",
        "body",
        "order",
        "is_published",
        "file_url",
        "file_name",
        "file_size_display",
        "mime_type",
        "external_url",
        "allow_download",
        "show_title",
        "created_at",
        "updated_at",
    )
    readonly_fields = fields

    # หัวคอลัมน์ยังเป็น "file_size" ตามกติกาชื่อในหน้า /admin/ = ชื่อ field ; เรียงตามขนาดจริงได้ (ordering)
    @admin.display(description="file_size", ordering="file_size")
    def file_size_display(self, obj: Content) -> str:
        """ขนาดไฟล์เป็นไบต์ (ค่าที่เก็บจริง) + ขนาดอ่านง่ายในวงเล็บ เช่น "1812577 (1.7 MB)" """
        return file_size_with_readable(obj.file_size)
