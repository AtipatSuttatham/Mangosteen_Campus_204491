"""
เปลี่ยน Primary Key ที่เป็นรหัสจริง (User, Course) — ใช้ร่วมกัน (ขั้น PK.2–PK.3)
อ้างอิง: docs/decisions/primary-key.md แถว "เปลี่ยน PK"

ทำไมต้องมีไฟล์นี้: ตารางอื่นอ้างถึงแถวด้วย PK แก้ PK ด้วย instance.save() ไม่ได้ — Django จะมองว่าเป็น
แถวใหม่แล้วเพิ่มแถวที่ 2 แทนการแก้แถวเดิม จึงต้องแก้แถวนั้นและทุกแถวที่อ้างถึงพร้อมกันใน transaction เดียว

ไม่เรียกตรง ๆ จาก API — ใช้ผ่าน accounts/user_ids.py และ academics/course_ids.py
"""

from django.db import models, transaction
from django.utils import timezone


def foreign_keys_to(model: type[models.Model]) -> list:
    """
    ทุกช่องในทุกตารางที่อ้างถึง model นี้ (FK) — หาอัตโนมัติ ตารางใหม่ในก้อนถัดไปจึงไม่ต้องมาแก้ที่นี่

    ต้องใช้ include_hidden=True: _meta.related_objects ไม่คืนช่องที่ตั้ง related_name="+"
    (เช่น QuizAttempt.graded_by, Enrollment.enrolled_by) ถ้าตกหล่น ฐานข้อมูลจะปฏิเสธการเปลี่ยนรหัส ;
    ตารางเชื่อม many-to-many (เช่น groups ของ User) ก็มาในรายการนี้ด้วย
    """
    return [
        relation.field
        for relation in model._meta.get_fields(include_hidden=True)
        if relation.auto_created and (relation.one_to_many or relation.one_to_one)
    ]


def change_primary_key[T: models.Model](instance: T, new_pk: str) -> T:
    """
    เปลี่ยน PK ของแถว แล้วคืนแถวที่โหลดใหม่ (ตัวเดิมใช้ต่อไม่ได้ เพราะยังถือรหัสเก่า)
    รหัสใหม่มีแถวอื่นใช้แล้ว → IntegrityError และไม่มีอะไรเปลี่ยน
    ใช้ได้กับตารางที่มี updated_at (TimeStampedModel) เท่านั้น

    แก้แถวแม่ก่อนแถวลูกได้ เพราะ FK ที่ Django สร้างบน PostgreSQL ตรวจตอนจบ transaction (DEFERRED)

    AuditLog.object_id (รหัสของ "สิ่งที่ถูกกระทำ") ไม่ถูกแก้ตาม: เป็นข้อความที่จดไว้ ณ เวลานั้น ไม่ใช่ FK
    และประวัติห้ามแก้ย้อนหลัง — บันทึก "แก้ไข" ที่จดค่าเดิมกับค่าใหม่ เชื่อมประวัติสองช่วงเข้าด้วยกัน
    """
    model = type(instance)
    old_pk = instance.pk
    with transaction.atomic():
        model._base_manager.filter(pk=old_pk).update(
            **{model._meta.pk.name: new_pk}, updated_at=timezone.now()
        )
        for field in foreign_keys_to(model):
            field.model._base_manager.filter(**{field.name: old_pk}).update(**{field.name: new_pk})
    return model._base_manager.get(pk=new_pk)
