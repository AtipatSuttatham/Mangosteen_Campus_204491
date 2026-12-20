"""
ตัวแปลงค่าใน URL สำหรับรหัสรายวิชา — ใช้เป็น <course_id:pk> ใน urls.py (ลงทะเบียนใน academics/apps.py)
"""

from academics.course_ids import COURSE_ID_REGEX


class CourseIdConverter:
    """
    รับเฉพาะรูปแบบที่เก็บจริงในฐานข้อมูล เช่น 204111-1-2569
    ค่ารูปแบบอื่น (เลข id แบบเดิม, ตัวพิมพ์เล็ก, อักขระพิเศษ) ไม่ตรงกับ URL ใด → 404 โดยไม่ต้องถามฐานข้อมูล
    ไม่ใช้ <str:…> เพราะอักขระอย่าง %00 จะทำให้ PostgreSQL แจ้งข้อผิดพลาด (500)
    """

    regex = COURSE_ID_REGEX

    def to_python(self, value: str) -> str:
        return value

    def to_url(self, value: str) -> str:
        return str(value)
