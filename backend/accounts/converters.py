"""
ตัวแปลงค่าใน URL สำหรับรหัสผู้ใช้ — ใช้เป็น <user_id:pk> ใน urls.py (ลงทะเบียนใน accounts/apps.py)
"""

# ใช้ร่วมกับตัวกรอง ?teacher= (academics/serializers.py)
# และ CheckConstraint ของตาราง User (accounts/models.py)
# แก้รูปแบบนี้ต้องแก้ STUDENT_OR_STAFF_ID ใน accounts/models.py และ frontend/src/lib/userId.ts ด้วย
# และสั่ง makemigrations (กฎในฐานข้อมูลเปลี่ยนตาม)
USER_ID_REGEX = "[A-Z0-9]{1,20}"


class UserIdConverter:
    """
    รับเฉพาะรูปแบบที่เก็บจริงในฐานข้อมูล: A–Z และ 0–9 ไม่เกิน 20 ตัว
    ค่ารูปแบบอื่น (ตัวพิมพ์เล็ก, อักขระพิเศษ) ไม่ตรงกับ URL ใด → 404 โดยไม่ต้องถามฐานข้อมูล
    ไม่ใช้ <str:…> เพราะอักขระอย่าง %00 จะทำให้ PostgreSQL แจ้งข้อผิดพลาด (500)
    """

    regex = USER_ID_REGEX

    def to_python(self, value: str) -> str:
        return value

    def to_url(self, value: str) -> str:
        return str(value)
