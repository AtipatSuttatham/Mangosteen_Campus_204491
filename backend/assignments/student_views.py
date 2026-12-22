"""
API งานที่มอบหมายฝั่งผู้เรียน (ขั้น 6.5) — อ้างอิง docs/api.md §14 และ docs/decisions/block-6.md

ที่อยู่ทั้งหมดอยู่ใต้ /api/v1/courses/{id วิชา}/ :
- assignments/        GET — ที่อยู่เดียวกับผู้สอน ผู้เรียนได้ฉบับของตัวเอง (views.AssignmentListView สลับมาที่นี่
                      แบบเดียวกับแบบทดสอบ) : งานที่เห็น + การส่งของฉัน + ส่งได้ไหม
- assignments/{id}/   GET — งาน 1 ชิ้นฉบับผู้เรียน (ข้อมูลชุดเดียวกับแถวในรายการ)

สิทธิ์: กำลังเรียน + วิชาเผยแพร่แล้ว ; งานที่เผยแพร่อยู่หรือเคยส่ง (assignments/access.py) ; ไม่ผ่าน → 404
"""

from django.utils import timezone
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response

from academics.models import Course
from accounts.models import User
from assignments.access import get_course_for_student, get_student_assignment
from assignments.student_serializers import StudentAssignmentSerializer
from assignments.student_services import my_assignments


def student_assignment_response(
    course: Course, student: User, assignment_id: int, status_code: int = status.HTTP_200_OK
) -> Response:
    """งาน 1 ชิ้นฉบับผู้เรียน (อ่านใหม่จากฐานข้อมูล — ได้การส่งล่าสุด)"""
    assignment = my_assignments(course, student).get(pk=assignment_id)
    context = {"course": course, "now": timezone.now()}
    return Response(
        StudentAssignmentSerializer(assignment, context=context).data, status=status_code
    )


def student_assignment_list(request: Request, pk: str) -> Response:
    """GET …/assignments/ ฉบับผู้เรียน — ตามลำดับที่สร้าง (หน้าเว็บเรียงตามกำหนดส่งเอง)"""
    course = get_course_for_student(request.user, pk)
    assignments = my_assignments(course, request.user)
    context = {"course": course, "now": timezone.now()}
    return Response(StudentAssignmentSerializer(assignments, many=True, context=context).data)


def student_assignment_detail(request: Request, pk: str, assignment_id: int) -> Response:
    """GET …/assignments/{id}/ ฉบับผู้เรียน"""
    course = get_course_for_student(request.user, pk)
    assignment = get_student_assignment(course, request.user, assignment_id)
    return student_assignment_response(course, request.user, assignment.pk)
