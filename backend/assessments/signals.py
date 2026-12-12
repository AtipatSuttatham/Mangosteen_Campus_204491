"""
ลบไฟล์สื่อของแบบทดสอบบนที่เก็บไฟล์ตามเมื่อแถวถูกลบ (แบบเดียวกับ content/signals.py)

- ทำงานทุกทางที่แถวถูกลบ: ลบเอง หรือลบต่อเนื่องจากคำถาม / แบบทดสอบ / รายวิชา (CASCADE)
- ลบไฟล์ **หลังฐานข้อมูลบันทึกเสร็จจริง** (on_commit) ถ้าการลบถูกยกเลิก ไฟล์ยังอยู่ → ข้อมูลกับไฟล์ไม่หลุดกัน
- การ "เปลี่ยนไฟล์" ของแถวเดิม (ไฟล์เก่าต้องถูกลบ) ทำในชั้น API ขั้น 5.3
"""

from django.db import models, transaction
from django.db.models.signals import post_delete

from assessments.models import Choice, MatchingPair, QuestionMedia

# ตาราง → ช่องไฟล์ของตารางนั้น (เพิ่มตารางที่มีไฟล์ใหม่ ให้เพิ่มที่นี่)
FILE_FIELDS: dict[type[models.Model], str] = {
    QuestionMedia: "file_url",
    Choice: "image_url",
    MatchingPair: "left_image_url",
}


def delete_file_with_row(
    sender: type[models.Model], instance: models.Model, **kwargs: object
) -> None:
    """แถวถูกลบ → ลบไฟล์ของแถวนั้นหลังบันทึกเสร็จ (ไม่มีไฟล์ = ไม่ทำอะไร)"""
    field_file = getattr(instance, FILE_FIELDS[sender])
    name = field_file.name
    if name:
        storage = field_file.storage
        transaction.on_commit(lambda: storage.delete(name))


for model in FILE_FIELDS:
    post_delete.connect(
        delete_file_with_row, sender=model, dispatch_uid=f"assessments_delete_file_{model.__name__}"
    )
