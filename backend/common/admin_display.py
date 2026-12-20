"""
ตัวช่วยจัดรูปค่าที่แสดงในหน้า Django admin (/admin/) — ใช้ร่วมกันทุก app

หน้า /admin/ แสดงค่าดิบให้ตรงกับฐานข้อมูล (docs/database.md §11 v2.8) แต่บางค่าอ่านยากถ้าเห็นแค่ตัวเลข
จึงต่อท้ายด้วยรูปแบบที่อ่านง่ายในวงเล็บ — ค่าดิบยังอยู่ข้างหน้าเสมอ เพื่อเทียบกับ psql / DBeaver ได้
"""

from django.template.defaultfilters import filesizeformat


def file_size_with_readable(size_in_bytes: int | None) -> str:
    """
    ขนาดไฟล์ (ไบต์) → "ค่าดิบ (ขนาดอ่านง่าย)" เช่น 1812577 → "1812577 (1.7 MB)" ; ไม่มีไฟล์ (None) → "-"

    ใช้ filesizeformat ของ Django — คิด 1 KB = 1024 ไบต์ เหมือน formatFileSize() ของหน้าเว็บ
    (frontend/src/pages/courses/content/contentLabels.ts) ตัวเลขในหน้า /admin/ จึงตรงกับที่ผู้ใช้เห็น
    """
    if size_in_bytes is None:
        return "-"
    return f"{size_in_bytes} ({filesizeformat(size_in_bytes)})"


def all_fields(model: type) -> tuple[str, ...]:
    """ทุกช่องของตาราง (ยกเว้น id) — ใช้เป็นช่องอ่านอย่างเดียวในหน้ารายละเอียด"""
    return tuple(field.name for field in model._meta.concrete_fields if field.name != "id")
