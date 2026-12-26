"""
API งานที่มอบหมายฝั่งผู้เรียน (ขั้น 6.5) — อ้างอิง docs/api.md §14 และ docs/decisions/block-6.md

ที่อยู่ทั้งหมดอยู่ใต้ /api/v1/courses/{id วิชา}/ :
- assignments/        GET — ที่อยู่เดียวกับผู้สอน ผู้เรียนได้ฉบับของตัวเอง (views.AssignmentListView สลับมาที่นี่
                      แบบเดียวกับแบบทดสอบ) : งานที่เห็น + การส่งของฉัน + ส่งได้ไหม
- assignments/{id}/   GET — งาน 1 ชิ้นฉบับผู้เรียน (ข้อมูลชุดเดียวกับแถวในรายการ)
- assignments/{id}/submission/   POST ส่ง / ส่งใหม่ (multipart: files หลายไฟล์, note, confirm_late)

สิทธิ์: กำลังเรียน + วิชาเผยแพร่แล้ว ; งานที่เผยแพร่อยู่หรือเคยส่ง (assignments/access.py) ; ไม่ผ่าน → 404
"""

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.models import Course
from accounts.models import User
from assignments import student_services
from assignments.access import get_course_for_student, get_student_assignment
from assignments.student_serializers import StudentAssignmentSerializer, SubmissionUploadSerializer
from assignments.student_services import my_assignments
from content.services import remove_files_on_failure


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


class SubmissionView(APIView):
    """
    POST …/assignments/{id}/submission/   ส่ง / ส่งใหม่ → 201 (ครั้งแรก) / 200 (แทนที่ชุดเดิม) + งานฉบับผู้เรียน
         multipart: files (1–5 ไฟล์ ชื่อช่องเดียวกัน), note (ไม่บังคับ), confirm_late (true เมื่อยืนยันส่งช้าแล้ว)
    ไม่ผ่าน → 400 submission_files_required / submission_file_limit /
              submission_file_type_not_allowed / content_file_empty / _too_large / _mismatch
              (4 ตัวหลังบอก file_name ของไฟล์ที่มีปัญหา) ;
              409 course_closed / assignment_not_published / submission_already_graded /
              submission_closed / submission_late_confirm_required ; 503 file_upload_failed

    ลำดับ (กป1): ตรวจสิทธิ์ + กติกาก่อนอ่านไฟล์ (ไม่ล็อก) → ตรวจ + เก็บไฟล์ทั้งชุด (ไม่ล็อก)
    → ล็อกวิชา + งาน + การส่ง แล้วตรวจกติกาซ้ำและบันทึก ; ไม่สำเร็จที่ขั้นใด → ไฟล์ชุดใหม่ถูกลบทิ้ง ชุดเดิมยังอยู่
    เวลาส่ง = ตอนเริ่มรับคำขอ ไม่ใช่ตอนอัปโหลดเสร็จ (student_services.submission_time)
    ไม่มีการยกเลิกการส่ง (งม1) — แก้ได้ด้วยการส่งใหม่เท่านั้น
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]

    def post(self, request: Request, pk: str, assignment_id: int) -> Response:
        # ต้องเป็นบรรทัดแรก ก่อนแตะ request.data — ไฟล์เริ่มถูกรับตอนอ่าน request.data ซึ่งอาจใช้หลายนาที
        received_at = timezone.now()
        course = get_course_for_student(request.user, pk)
        assignment = get_student_assignment(course, request.user, assignment_id)
        serializer = SubmissionUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        # ตรวจก่อนเก็บไฟล์ — ส่งไม่ได้อยู่แล้วไม่ต้องเสียเวลาเก็บไฟล์ใหญ่
        student_services.ensure_can_submit(
            course,
            assignment,
            student_services.my_submission(assignment, request.user),
            received_at,
            confirm_late=data["confirm_late"],
        )
        student_services.ensure_file_count(data["files"])

        with remove_files_on_failure() as stored:
            uploads = student_services.store_submission_files(assignment, data["files"], stored)
            with transaction.atomic():
                course = get_course_for_student(request.user, pk, lock=True)
                assignment = get_student_assignment(course, request.user, assignment_id, lock=True)
                created = student_services.save_submission(
                    course,
                    assignment,
                    request.user,
                    uploads,
                    note=data["note"],
                    confirm_late=data["confirm_late"],
                    received_at=received_at,
                )
        code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return student_assignment_response(course, request.user, assignment.pk, code)
