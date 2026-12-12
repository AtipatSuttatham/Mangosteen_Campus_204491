"""
ตั้งค่า app "assessments" — แบบทดสอบ (Quiz) คำถาม ตัวเลือก การทำ และคำตอบ (ก้อน 5)
"""

from django.apps import AppConfig


class AssessmentsConfig(AppConfig):
    """ข้อมูลประจำ app assessments ที่ Django ใช้ตอนโหลด app"""

    # ชนิด primary key เริ่มต้นของตารางใน app นี้ = BigAutoField (ตาม docs/database.md §1)
    default_auto_field = "django.db.models.BigAutoField"
    # ชื่อ app ที่ใช้อ้างอิงใน INSTALLED_APPS
    name = "assessments"
    # ชื่อกลุ่มในหน้า Django admin = ชื่อ app (กติกา docs/database.md §1 — common/tests/test_admin_names.py)
    verbose_name = "assessments"

    def ready(self) -> None:
        # ผูกตัวลบไฟล์สื่ออัตโนมัติเมื่อแถวถูกลบ (signals.py) — import ตรงนี้ตามแบบของ Django
        from assessments import signals  # noqa: F401
