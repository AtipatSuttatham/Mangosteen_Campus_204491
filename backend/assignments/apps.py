"""
ตั้งค่า app "assignments" — งานที่มอบหมาย ไฟล์ประกอบโจทย์ การส่งงาน และไฟล์ที่ส่ง (ก้อน 6)
"""

from django.apps import AppConfig


class AssignmentsConfig(AppConfig):
    """ข้อมูลประจำ app assignments ที่ Django ใช้ตอนโหลด app"""

    # ชนิด primary key เริ่มต้นของตารางใน app นี้ = BigAutoField (ตาม docs/database.md §1)
    default_auto_field = "django.db.models.BigAutoField"
    # ชื่อ app ที่ใช้อ้างอิงใน INSTALLED_APPS
    name = "assignments"
    # ชื่อกลุ่มในหน้า Django admin = ชื่อ app (กติกา docs/database.md §1 — common/tests/test_admin_names.py)
    verbose_name = "assignments"

    def ready(self) -> None:
        # ผูกตัวลบไฟล์อัตโนมัติเมื่อแถวถูกลบ (signals.py) — import ตรงนี้ตามแบบของ Django
        from assignments import signals  # noqa: F401
