"""
เปลี่ยนรหัสนักศึกษา/พนักงานของบัญชี (ขั้น PK.2 — docs/decisions/primary-key.md)
รหัสเป็น Primary Key ของตาราง User จึงเปลี่ยนด้วย user.save() ไม่ได้ — เหตุผลอยู่ใน common/primary_keys.py

ใครเรียก: AdminUserWriteSerializer.update() ที่เดียว ซึ่งตรวจแล้วว่าเจ้าของบัญชียังไม่เคยเข้าสู่ระบบ (คร2)
"""

from accounts.models import User, normalize_student_or_staff_id
from common.primary_keys import change_primary_key


def change_user_id(user: User, new_id: str) -> User:
    """
    เปลี่ยนรหัสของบัญชีและทุกแถวที่อ้างถึง แล้วคืนบัญชีที่โหลดใหม่ (ตัว user เดิมใช้ต่อไม่ได้)
    รหัสใหม่มีคนใช้แล้ว → IntegrityError และไม่มีอะไรเปลี่ยน
    """
    return change_primary_key(user, normalize_student_or_staff_id(new_id))
