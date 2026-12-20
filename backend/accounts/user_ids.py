"""
เปลี่ยนรหัสนักศึกษา/พนักงานของบัญชี (ขั้น PK.2 — docs/decisions/primary-key.md)

ทำไมต้องมีไฟล์นี้: รหัสเป็น Primary Key ของตาราง User ตารางอื่นจึงอ้างถึงบัญชีด้วยรหัสนี้
แก้รหัสด้วย user.save() ไม่ได้ — Django จะมองว่าเป็นบัญชีใหม่แล้วเพิ่มแถวที่ 2 แทนการแก้แถวเดิม
จึงต้องแก้แถวของบัญชีและทุกแถวที่อ้างถึงพร้อมกันใน transaction เดียว

ใครเรียก: AdminUserWriteSerializer.update() ที่เดียว ซึ่งตรวจแล้วว่าเจ้าของบัญชียังไม่เคยเข้าสู่ระบบ (คร2)
"""

from django.db import transaction
from django.utils import timezone

from accounts.models import User, normalize_student_or_staff_id


def user_foreign_keys() -> list:
    """
    ทุกช่องในทุกตารางที่อ้างถึง User (FK) — หาอัตโนมัติ ตารางใหม่ในก้อนถัดไปจึงไม่ต้องมาแก้ที่นี่

    ต้องใช้ include_hidden=True: _meta.related_objects ไม่คืนช่องที่ตั้ง related_name="+"
    (เช่น QuizAttempt.graded_by, Enrollment.enrolled_by) ถ้าตกหล่น ฐานข้อมูลจะปฏิเสธการเปลี่ยนรหัส ;
    ตารางเชื่อมของ groups / user_permissions ก็มาในรายการนี้ด้วย
    """
    return [
        relation.field
        for relation in User._meta.get_fields(include_hidden=True)
        if relation.auto_created and (relation.one_to_many or relation.one_to_one)
    ]


def change_user_id(user: User, new_id: str) -> User:
    """
    เปลี่ยนรหัสของบัญชี แล้วคืนบัญชีที่โหลดใหม่ (ตัว user เดิมใช้ต่อไม่ได้ เพราะยังถือรหัสเก่า)
    รหัสใหม่มีคนใช้แล้ว → IntegrityError และไม่มีอะไรเปลี่ยน

    แก้แถวแม่ก่อนแถวลูกได้ เพราะ FK ที่ Django สร้างบน PostgreSQL ตรวจตอนจบ transaction (DEFERRED)

    AuditLog.object_id (รหัสของ "สิ่งที่ถูกกระทำ") ไม่ถูกแก้ตาม: เป็นข้อความที่จดไว้ ณ เวลานั้น ไม่ใช่ FK
    และประวัติห้ามแก้ย้อนหลัง — บันทึก "แก้ไข" ที่จดรหัสเดิมกับรหัสใหม่ เชื่อมประวัติสองช่วงเข้าด้วยกัน
    """
    new_id = normalize_student_or_staff_id(new_id)
    old_id = user.pk
    with transaction.atomic():
        User.objects.filter(pk=old_id).update(student_or_staff_id=new_id, updated_at=timezone.now())
        for field in user_foreign_keys():
            field.model._base_manager.filter(**{field.name: old_id}).update(**{field.name: new_id})
    return User.objects.get(pk=new_id)
