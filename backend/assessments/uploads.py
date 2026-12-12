"""
ตั้งชื่อไฟล์สื่อของแบบทดสอบ (รูป / วิดีโอประกอบโจทย์, รูปของตัวเลือก, รูปฝั่งซ้ายของข้อจับคู่)

ใช้กติกาเดียวกับไฟล์เนื้อหาของก้อน 4 (content/uploads.py): ชื่อสุ่ม uuid4 + นามสกุลตัวพิมพ์เล็กที่ปลอดภัย
— กันชื่อชนกัน, ไม่เปิดเผยชื่อเดิมในลิงก์ ; แยกโฟลเดอร์ `quiz/<id วิชา>/` ให้รู้ว่าไฟล์เป็นของวิชาไหน
(ชนิด / ขนาดไฟล์ที่รับตรวจในชั้น API ขั้น 5.3 ด้วยตัวตรวจของก้อน 4)
"""

import uuid
from typing import TYPE_CHECKING

from content.uploads import safe_extension

if TYPE_CHECKING:
    from assessments.models import Choice, MatchingPair, QuestionMedia


def quiz_upload_path(instance: "QuestionMedia | Choice | MatchingPair", filename: str) -> str:
    """ตำแหน่งไฟล์ใหม่ เช่น `quiz/12/3f2a…9c.png` (12 = id รายวิชาของแบบทดสอบ)"""
    course_id = instance.question.quiz.course_id
    return f"quiz/{course_id}/{uuid.uuid4().hex}{safe_extension(filename)}"
