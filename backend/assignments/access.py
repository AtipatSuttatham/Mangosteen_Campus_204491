"""
ตัวตรวจสิทธิ์ของ API งานฝั่งผู้สอน (ขั้น 6.3) — แยก "ดู" กับ "แก้" แบบเดียวกับ assessments/access.py
อ้างอิง: docs/api.md §13 และ docs/decisions/block-6.md

- ดู: ผู้สอนเจ้าของวิชา + ผู้ดูแลระบบ
- แก้ (สร้าง / แก้ / ลบ / เผยแพร่ / ไฟล์แนบ): ผู้สอนเจ้าของวิชาเท่านั้น ; ผู้ดูแลระบบ → 403 assignment_read_only
- คนอื่น (ผู้สอนวิชาอื่น / ผู้เรียน) → 404 ไม่บอกว่ามีวิชานี้ (ฉบับผู้เรียนเป็นขั้น 6.5)
- วิชาที่ปิดแล้วแก้ไม่ได้ → 409 course_closed
- หางาน / ไฟล์แนบเฉพาะใน "วิชาที่ระบุ" → รหัสของวิชาอื่น = 404 (กันแก้ข้ามวิชา)
"""

from rest_framework import status
from rest_framework.exceptions import NotFound

from academics.access import can_manage, ensure_not_closed, is_admin
from academics.models import Course
from accounts.models import User
from assignments.models import Assignment, AssignmentAttachment
from common.exceptions import ApiError


def get_course_for_assignment(
    user: User, course_id: str, *, write: bool = False, lock: bool | None = None
) -> Course:
    """
    หาวิชาที่ผู้ใช้ดู (write=False) หรือแก้ (write=True) งานได้
    lock (ค่าเริ่มต้น = write): ล็อกแถววิชาไว้จนจบ transaction (ต้องเรียกใน transaction.atomic())
    write=True, lock=False: ตรวจสิทธิ์ล่วงหน้าโดยไม่ล็อก — ใช้ก่อนรับ / เก็บไฟล์ (กป1: ไม่ถือล็อกระหว่าง
    เก็บไฟล์ เพราะการส่งไฟล์ใหญ่ขึ้นที่เก็บอาจใช้หลายวินาที)
    """
    if lock is None:
        lock = write
    courses = Course.objects.all()
    if lock:
        courses = courses.select_for_update()
    course = courses.filter(pk=course_id).first()
    if course is None or not can_manage(user, course):
        raise NotFound()
    if write:
        if is_admin(user):
            raise ApiError(
                "assignment_read_only",
                "Administrators can view assignments but cannot change them.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        ensure_not_closed(course)
    return course


def get_assignment(course: Course, assignment_id: int, *, lock: bool = False) -> Assignment:
    """
    งานในวิชานี้ ; ไม่พบ (หรือเป็นของวิชาอื่น) → 404
    lock=True: ล็อกแถวงานด้วย — การส่ง (6.5) และการตรวจ (6.6) ต้องล็อกแถวเดียวกันนี้
    เพื่อไม่ให้ "ตรวจคนแรก" สวนกับ "แก้คะแนนเต็ม" (งธ1) หรือ "ส่งงาน" สวนกับ "แก้กำหนดส่ง"
    """
    assignments = Assignment.objects.all()
    if lock:
        assignments = assignments.select_for_update()
    assignment = assignments.filter(pk=assignment_id, course=course).first()
    if assignment is None:
        raise NotFound()
    return assignment


def get_attachment(course: Course, attachment_id: int) -> AssignmentAttachment:
    """ไฟล์ประกอบโจทย์ในวิชานี้ ; ไม่พบ (หรือเป็นของวิชาอื่น) → 404"""
    attachments = AssignmentAttachment.objects.filter(assignment__course=course)
    attachment = attachments.filter(pk=attachment_id).first()
    if attachment is None:
        raise NotFound()
    return attachment
