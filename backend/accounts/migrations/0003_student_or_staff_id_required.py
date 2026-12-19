"""
รหัสนักศึกษา/พนักงานเป็นช่องบังคับ (ขั้น PK.1 — docs/decisions/primary-key.md)

เปลี่ยนเฉพาะกติกาฝั่ง Django (ห้ามเว้นว่าง + ตรวจอักขระ) ไม่แก้ตารางจริง จึงไม่กระทบข้อมูลเดิม ;
คอลัมน์ยังเป็น NULL ได้ เพราะบัญชีเก่าในเครื่องพัฒนาบางบัญชียังไม่มีรหัส — ขั้น PK.2 จะเป็น PK
"""

from django.db import migrations, models

import accounts.models


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0002_admin_labels_match_docs"),
    ]

    operations = [
        migrations.AlterField(
            model_name="user",
            name="student_or_staff_id",
            field=models.CharField(
                max_length=20,
                null=True,
                unique=True,
                validators=[accounts.models.validate_student_or_staff_id],
                verbose_name="student_or_staff_id",
            ),
        ),
    ]
