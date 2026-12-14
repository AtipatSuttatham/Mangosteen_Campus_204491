"""
สร้างตาราง django_cache ของ cache แบบฐานข้อมูล (งช1 — ผู้ใช้เลือก ขั้น D.1 ; ตั้งค่าใน settings.CACHES)

ทำไมเป็น migration: ตาราง cache ไม่ใช่ model ปกติ `migrate` จึงไม่สร้างให้เอง — Django มีคำสั่ง
`createcachetable` แยกไว้ ถ้าใช้คำสั่งนั้นต้องจำรันเพิ่มทุกที่ (เครื่องพัฒนา / CI / เว็บจริง) ;
ใส่เป็น migration แล้ว `migrate` ที่ทุกคนรันอยู่แล้วสร้างให้ครบในครั้งเดียว ลืมไม่ได้

- ไปข้างหน้า: เรียก createcachetable (สร้างเฉพาะเมื่อยังไม่มี — รันซ้ำได้)
- ย้อนกลับ: ลบตาราง django_cache (ข้อมูลในตารางเป็นแค่ตัวนับชั่วคราว หายได้)
"""

from django.core.management import call_command
from django.db import migrations

CACHE_TABLE = "django_cache"


def create_cache_table(apps, schema_editor) -> None:
    """สร้างตาราง cache ตาม settings.CACHES (ใช้ฐานข้อมูลเดียวกับที่กำลัง migrate)"""
    call_command("createcachetable", database=schema_editor.connection.alias, verbosity=0)


def drop_cache_table(apps, schema_editor) -> None:
    """ลบตาราง cache ตอนย้อน migration"""
    quoted = schema_editor.quote_name(CACHE_TABLE)
    schema_editor.execute(f"DROP TABLE IF EXISTS {quoted}")


class Migration(migrations.Migration):
    initial = True
    dependencies: list = []

    operations = [migrations.RunPython(create_cache_table, drop_cache_table)]
