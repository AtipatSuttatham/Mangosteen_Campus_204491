"""
ลบไฟล์ของงานบนที่เก็บไฟล์ตามเมื่อแถวถูกลบ (แบบเดียวกับ content/signals.py และ assessments/signals.py)

- ทำงานทุกทางที่แถวถูกลบ: ลบไฟล์แนบเอง, ลบงาน / รายวิชาแล้วลบต่อเนื่อง (CASCADE),
  ผู้เรียนส่งใหม่แล้วไฟล์ชุดเดิมถูกแทนที่ (ขั้น 6.5 ลบแถวเดิม → ไฟล์ถูกลบที่นี่)
- ลบไฟล์ **หลังฐานข้อมูลบันทึกเสร็จจริง** (on_commit) ถ้าการลบถูกยกเลิก ไฟล์ยังอยู่ — งานของผู้เรียนไม่หาย
"""

from django.db import models, transaction
from django.db.models.signals import post_delete

from assignments.models import AssignmentAttachment, SubmissionFile


def delete_file_with_row(
    sender: type[models.Model],
    instance: AssignmentAttachment | SubmissionFile,
    **kwargs: object,
) -> None:
    """แถวถูกลบ → ลบไฟล์ของแถวนั้นหลังบันทึกเสร็จ"""
    name = instance.file_url.name
    if name:
        storage = instance.file_url.storage
        transaction.on_commit(lambda: storage.delete(name))


for model in (AssignmentAttachment, SubmissionFile):
    post_delete.connect(
        delete_file_with_row, sender=model, dispatch_uid=f"assignments_delete_file_{model.__name__}"
    )
