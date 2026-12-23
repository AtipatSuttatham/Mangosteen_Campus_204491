"""
ตัวตรวจสิทธิ์ของ API งานฝั่งผู้สอน (ขั้น 6.3) — แยก "ดู" กับ "แก้" แบบเดียวกับ assessments/access.py
อ้างอิง: docs/api.md §13 และ docs/decisions/block-6.md

- ดู: ผู้สอนเจ้าของวิชา + ผู้ดูแลระบบ
- แก้ (สร้าง / แก้ / ลบ / เผยแพร่ / ไฟล์แนบ): ผู้สอนเจ้าของวิชาเท่านั้น ; ผู้ดูแลระบบ → 403 assignment_read_only
- คนอื่น (ผู้สอนวิชาอื่น / ผู้เรียน) → 404 ไม่บอกว่ามีวิชานี้
- ผู้เรียน (ขั้น 6.5): กำลังเรียน + วิชาเผยแพร่แล้ว ; เห็นงานที่เผยแพร่อยู่ หรืองานที่ตัวเองเคยส่ง
- ตรวจงาน (ขั้น 6.6 — ท้ายไฟล์): ใช้สิทธิ์ "ดู" / "แก้" ชุดเดียวกับผู้สอน + ผู้เรียนต้องกำลังเรียนในวิชา
- วิชาที่ปิดแล้วแก้ไม่ได้ → 409 course_closed
- หางาน / ไฟล์แนบเฉพาะใน "วิชาที่ระบุ" → รหัสของวิชาอื่น = 404 (กันแก้ข้ามวิชา)
"""

from django.db.models import Exists, OuterRef, Q, QuerySet
from rest_framework import status
from rest_framework.exceptions import NotFound

from academics.access import can_manage, ensure_not_closed, is_admin
from academics.models import Course
from accounts.models import User
from assignments.models import Assignment, AssignmentAttachment, Submission, SubmissionFile
from common.exceptions import ApiError
from enrollment.models import Enrollment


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


# ---------- ผู้เรียน (ขั้น 6.5) ----------


def get_course_for_student(user: User, course_id: str, *, lock: bool = False) -> Course:
    """
    วิชาที่ผู้เรียนเข้าถึงงานได้: กำลังเรียน + วิชาเผยแพร่แล้ว — เงื่อนไขเดียวกับ academics.access.get_enrolled_course
    (หน้าบทเรียน / แบบทดสอบ) ; วิชาที่ปิดแล้วยังดูย้อนหลังได้ แต่ส่งไม่ได้ (ตรวจใน student_services)
    ไม่ผ่าน → 404 ; lock=True ล็อกแถววิชา (ตอนบันทึกการส่ง — ลำดับล็อก วิชา → งาน → การส่ง เหมือนฝั่งผู้สอน
    จึงไม่ล็อกสวนกัน และการปิดวิชาไม่สวนกับการส่ง)
    """
    courses = Course.objects.filter(
        pk=course_id,
        is_published=True,
        enrollments__student=user,
        enrollments__status=Enrollment.Status.ACTIVE,
    )
    if lock:
        # of=self: ล็อกเฉพาะแถววิชา ไม่ล็อกแถวการลงทะเบียนที่ join มาด้วย
        courses = courses.select_for_update(of=("self",))
    course = courses.first()
    if course is None:
        raise NotFound()
    return course


def visible_to_student(course: Course, student: User) -> QuerySet[Assignment]:
    """
    งานที่ผู้เรียนเห็น: เผยแพร่อยู่ หรือเคยส่งไว้แล้ว (ผู้สอนยกเลิกเผยแพร่ภายหลัง — ยังดูงาน / คะแนนของตัวเองได้
    แบบเดียวกับแบบทดสอบ) ; งานร่างที่ไม่เคยส่ง = ไม่เห็น
    """
    mine = Submission.objects.filter(assignment=OuterRef("pk"), student=student)
    return Assignment.objects.filter(course=course).filter(Q(is_published=True) | Exists(mine))


def get_student_assignment(
    course: Course, student: User, assignment_id: int, *, lock: bool = False
) -> Assignment:
    """งานที่ผู้เรียนคนนี้เห็น ; ไม่พบ / มองไม่เห็น → 404 ; lock=True ล็อกแถวงาน (แถวเดียวกับที่ผู้สอนล็อกตอนแก้)"""
    assignments = visible_to_student(course, student)
    if lock:
        assignments = assignments.select_for_update(of=("self",))
    assignment = assignments.filter(pk=assignment_id).first()
    if assignment is None:
        raise NotFound()
    return assignment


# ---------- ตรวจงาน (ขั้น 6.6) ----------


def get_roster_student(course: Course, student_id: str) -> User:
    """
    ผู้เรียนที่กำลังเรียนในวิชานี้ (หน้าตรวจเปิดได้เฉพาะคนในรายชื่อ) ; ไม่พบ / ถอนแล้ว → 404
    คนที่ถอนแล้วไม่อยู่ในรายชื่อตรวจ แต่การส่งและคะแนนเดิมยังเก็บไว้ (block-6.md — ก้อน 7 ตัดสินเรื่องคะแนน)
    รหัสเทียบตรงตัว (เป็น PK ที่ได้จากรายชื่อ — ห้ามแปลงเป็นตัวเลข PK.2)
    """
    enrollment = (
        Enrollment.objects.select_related("student")
        .filter(course=course, student_id=student_id, status=Enrollment.Status.ACTIVE)
        .first()
    )
    if enrollment is None:
        raise NotFound()
    return enrollment.student


def get_submission_file(course: Course, file_id: int) -> SubmissionFile:
    """ไฟล์ที่ผู้เรียนส่งในวิชานี้ ; ไม่พบ (หรือเป็นของวิชาอื่น) → 404"""
    file = SubmissionFile.objects.filter(pk=file_id, submission__assignment__course=course).first()
    if file is None:
        raise NotFound()
    return file
