"""
ตั้งค่า app "academics" — รายวิชา (Course) ของแต่ละภาคการศึกษา (ก้อน 3)
"""

from django.apps import AppConfig


class AcademicsConfig(AppConfig):
    """ข้อมูลประจำ app academics ที่ Django ใช้ตอนโหลด app"""

    # ชนิด primary key เริ่มต้นของตารางใน app นี้ = BigAutoField (ตาม docs/database.md §1)
    default_auto_field = "django.db.models.BigAutoField"
    # ชื่อ app ที่ใช้อ้างอิงใน INSTALLED_APPS
    name = "academics"
    # ชื่อกลุ่มที่แสดงในหน้า Django admin = ชื่อ app (ตรงกับคำนำหน้าชื่อตาราง เช่น accounts_user)
    # — กติกา docs/database.md §1 ; ตรวจโดย common/tests/test_admin_names.py
    verbose_name = "academics"

    def ready(self) -> None:
        """ลงทะเบียน <course_id:…> ให้ urls.py ของทุก app ใช้ได้ (ต้องทำก่อน Django โหลด urls)"""
        from django.urls import register_converter

        from academics.converters import CourseIdConverter

        register_converter(CourseIdConverter, "course_id")
