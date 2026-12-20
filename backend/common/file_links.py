"""
สร้างลิงก์ของไฟล์ที่ผู้ใช้อัปโหลด — ใช้ร่วมกันทุก app (เนื้อหาก้อน 4, ไฟล์ของงานก้อน 6)
ย้ายมาจาก content/services.py ในขั้น 6.3 เพราะไฟล์แนบของงานต้องใช้กติกาเดียวกัน

ที่เก็บไฟล์มี 2 แบบ: S3 / B2 ตอน deploy (รับ parameters → ลิงก์ชั่วคราว) และในเครื่องตอนพัฒนา
(ไม่รับ parameters → TypeError → ใช้ลิงก์ปกติ)
"""

from urllib.parse import quote

from django.db.models.fields.files import FieldFile


def file_view_url(file: FieldFile, mime_type: str) -> str:
    """
    ลิงก์เปิดดู / เล่นไฟล์
    ไฟล์ข้อความต้องบอกเบราว์เซอร์ว่าเป็น UTF-8 ไม่งั้นภาษาไทยอ่านไม่ออก (เบราว์เซอร์เดาเป็น windows-1252 — ขจ1)
    ตอนพัฒนา common/dev_media.py ใส่ charset ให้เอง
    ไฟล์ที่บันทึกเป็น TIS-620 จะยังอ่านไม่ออก (พบน้อย — ผู้ใช้รับทราบตอนเลือก ขจ1)
    """
    if not mime_type.startswith("text/"):
        return file.url
    try:
        return file.storage.url(
            file.name, parameters={"ResponseContentType": f"{mime_type}; charset=utf-8"}
        )
    except TypeError:
        return file.url


def file_download_url(file: FieldFile, file_name: str) -> str:
    """
    ลิงก์ดาวน์โหลดที่ได้ชื่อไฟล์เดิม (Content-Disposition: attachment)
    ตอนพัฒนาได้ลิงก์ปกติ — หน้าเว็บใส่ชื่อเดิมด้วย <a download> เพราะโดเมนเดียวกัน
    """
    disposition = f"attachment; filename*=UTF-8''{quote(file_name)}"
    try:
        return file.storage.url(file.name, parameters={"ResponseContentDisposition": disposition})
    except TypeError:
        return file.url
