"""
ตั้งชื่อไฟล์ของงาน: ไฟล์ประกอบโจทย์ (ผู้สอน) และไฟล์ที่ผู้เรียนส่ง

ใช้กติกาเดียวกับไฟล์เนื้อหาของก้อน 4 (content/uploads.py): ชื่อสุ่ม uuid4 + นามสกุลตัวพิมพ์เล็กที่ปลอดภัย
— กันชื่อชนกัน (ผู้เรียนหลายคนส่ง "hw1.py" เหมือนกัน) และไม่เปิดเผยชื่อเดิมในลิงก์ ; ชื่อเดิมเก็บใน file_name
แยกโฟลเดอร์ `assignments/` กับ `submissions/` เพราะไฟล์ที่ผู้เรียนส่งเป็นไฟล์ส่วนตัว — ดูพื้นที่ / จัดการแยกกันได้
(ชนิด / ขนาด / จำนวนไฟล์ที่รับตรวจในชั้น API ขั้น 6.3 และ 6.5)
"""

import uuid
from typing import TYPE_CHECKING

from content.uploads import safe_extension

if TYPE_CHECKING:
    from assignments.models import AssignmentAttachment, SubmissionFile


def attachment_upload_path(instance: "AssignmentAttachment", filename: str) -> str:
    """ไฟล์ประกอบโจทย์ เช่น `assignments/204111-1-2569/3f2a…9c.pdf`"""
    course_id = instance.assignment.course_id
    return f"assignments/{course_id}/{uuid.uuid4().hex}{safe_extension(filename)}"


def submission_upload_path(instance: "SubmissionFile", filename: str) -> str:
    """ไฟล์ที่ผู้เรียนส่ง เช่น `submissions/204111-1-2569/3f2a…9c.py`"""
    course_id = instance.submission.assignment.course_id
    return f"submissions/{course_id}/{uuid.uuid4().hex}{safe_extension(filename)}"
