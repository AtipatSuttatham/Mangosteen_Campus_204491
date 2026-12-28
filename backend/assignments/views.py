"""
API งานที่มอบหมายฝั่งผู้สอน (ขั้น 6.3) — อ้างอิง docs/api.md §13 และ docs/decisions/block-6.md

ที่อยู่ทั้งหมดอยู่ใต้ /api/v1/courses/{id วิชา}/ :
- assignments/                            GET รายการ + ตัวเลขสรุป / POST สร้าง (ร่าง)
- assignments/{id}/                       GET รายละเอียด / PATCH แก้ / DELETE ลบ (ร่างที่ไม่มีคนส่ง)
- assignments/{id}/publish/ · unpublish/  เผยแพร่ / ยกเลิกการเผยแพร่
- assignments/{id}/attachments/           POST แนบไฟล์โจทย์ 1 ไฟล์
- assignment-attachments/{id}/            DELETE ลบไฟล์แนบ

สิทธิ์ผ่าน assignments/access.py: ดู = ผู้สอนเจ้าของ + ผู้ดูแลระบบ ; แก้ = ผู้สอนเจ้าของเท่านั้น
GET ของผู้เรียน (2 ที่อยู่แรก) สลับไปฉบับผู้เรียนใน student_views.py (ขั้น 6.5 — แบบเดียวกับแบบทดสอบ)
ทุกการแก้อยู่ใน transaction เดียว (ล็อกแถววิชา + แถวงาน) — จด AuditLog ไม่สำเร็จ = การลบถูกยกเลิก
"""

from django.db import transaction
from rest_framework import status
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.models import Course
from accounts.models import User
from assignments import services
from assignments.access import get_assignment, get_attachment, get_course_for_assignment
from assignments.serializers import (
    AssignmentSerializer,
    AssignmentWriteSerializer,
    AttachmentSerializer,
    AttachmentUploadSerializer,
)
from assignments.student_views import student_assignment_detail, student_assignment_list
from content.services import remove_files_on_failure


def assignment_response(
    course: Course, assignment_id: int, status_code: int = status.HTTP_200_OK
) -> Response:
    """ส่งงาน 1 ชิ้นล่าสุด (อ่านใหม่จากฐานข้อมูล — ได้ไฟล์แนบและตัวเลขสรุปปัจจุบัน)"""
    assignment = services.with_summary(course).get(pk=assignment_id)
    return Response(AssignmentSerializer(assignment).data, status=status_code)


class AssignmentListView(APIView):
    """
    GET  …/assignments/   งานทั้งหมดของวิชา (ทุกสถานะ) ตามลำดับที่สร้าง
    POST …/assignments/   สร้าง {title, max_score, late_policy, description?, module?, due_at?}
                          → 201 (เป็นร่าง)
    """

    permission_classes = [IsAuthenticated]
    # รับเฉพาะ JSON (แบบฟอร์มที่ส่งช่องว่างมา DRF จะข้ามช่องนั้นแทนการแจ้ง error — บทเรียนจากขั้น 4.3)
    parser_classes = [JSONParser]

    def get(self, request: Request, pk: str) -> Response:
        if request.user.role == User.Role.STUDENT:
            return student_assignment_list(request, pk)
        course = get_course_for_assignment(request.user, pk)
        return Response(AssignmentSerializer(services.with_summary(course), many=True).data)

    def post(self, request: Request, pk: str) -> Response:
        with transaction.atomic():
            course = get_course_for_assignment(request.user, pk, write=True)
            serializer = AssignmentWriteSerializer(data=request.data, context={"course": course})
            serializer.is_valid(raise_exception=True)
            assignment = services.create_assignment(request.user, course, serializer.validated_data)
        return assignment_response(course, assignment.pk, status.HTTP_201_CREATED)


class AssignmentDetailView(APIView):
    """
    GET    …/assignments/{id}/   งาน 1 ชิ้น
    PATCH  …/assignments/{id}/   แก้ (ส่งเฉพาะช่องที่แก้)
           แก้คะแนนเต็มหลังตรวจแล้ว → 409 assignment_max_score_locked
    DELETE …/assignments/{id}/   ลบ → 204 + AuditLog delete
           เผยแพร่อยู่ → 409 assignment_is_published ; มีคนส่งแล้ว → 409 assignment_has_submissions
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def get(self, request: Request, pk: str, assignment_id: int) -> Response:
        if request.user.role == User.Role.STUDENT:
            return student_assignment_detail(request, pk, assignment_id)
        course = get_course_for_assignment(request.user, pk)
        assignment = get_assignment(course, assignment_id)
        return assignment_response(course, assignment.pk)

    def patch(self, request: Request, pk: str, assignment_id: int) -> Response:
        with transaction.atomic():
            course = get_course_for_assignment(request.user, pk, write=True)
            assignment = get_assignment(course, assignment_id, lock=True)
            serializer = AssignmentWriteSerializer(
                data=request.data, partial=True, context={"course": course}
            )
            serializer.is_valid(raise_exception=True)
            services.update_assignment(assignment, serializer.validated_data)
        return assignment_response(course, assignment.pk)

    def delete(self, request: Request, pk: str, assignment_id: int) -> Response:
        with transaction.atomic():
            course = get_course_for_assignment(request.user, pk, write=True)
            assignment = get_assignment(course, assignment_id, lock=True)
            services.delete_assignment(request.user, course, assignment)
        return Response(status=status.HTTP_204_NO_CONTENT)


class AssignmentActionView(APIView):
    """
    POST …/assignments/{id}/publish/     เผยแพร่ ; ไม่มีทั้งโจทย์และไฟล์แนบ → 409 assignment_empty
    POST …/assignments/{id}/unpublish/   ยกเลิกการเผยแพร่ (ไม่มีคนส่ง → ลบได้)
    ทำซ้ำสถานะเดิม = 200 เหมือนกัน
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]
    # "publish" / "unpublish" — กำหนดใน urls.py
    action: str = "publish"

    def post(self, request: Request, pk: str, assignment_id: int) -> Response:
        with transaction.atomic():
            course = get_course_for_assignment(request.user, pk, write=True)
            assignment = get_assignment(course, assignment_id, lock=True)
            if self.action == "publish":
                services.publish_assignment(assignment)
            else:
                services.unpublish_assignment(assignment)
        return assignment_response(course, assignment.pk)


class AttachmentCreateView(APIView):
    """
    POST …/assignments/{id}/attachments/   แนบ 1 ไฟล์ (multipart: file) → 201 ไฟล์แนบ
         หน้าเว็บแนบหลายไฟล์ = ส่งทีละไฟล์ (แบบเดียวกับเนื้อหา กญ1)
    ไม่ผ่าน → 400 assignment_file_type_not_allowed / content_file_empty / _too_large / _mismatch ;
              409 assignment_attachment_limit ; 503 file_upload_failed

    ลำดับ (กป1): ตรวจสิทธิ์ก่อนอ่านไฟล์ (ไม่ล็อก) → ตรวจ + เก็บไฟล์ (ไม่ล็อก) → ล็อกสั้น ๆ ตรวจซ้ำแล้วบันทึกแถว
    ไม่สำเร็จที่ขั้นใดก็ตาม → ไฟล์ที่เพิ่งเก็บถูกลบทิ้ง (ไม่มีไฟล์ค้าง)
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]

    def post(self, request: Request, pk: str, assignment_id: int) -> Response:
        course = get_course_for_assignment(request.user, pk, write=True, lock=False)
        assignment = get_assignment(course, assignment_id)
        services.ensure_attachment_room(assignment)
        serializer = AttachmentUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with remove_files_on_failure() as stored:
            upload = services.store_attachment(
                assignment, serializer.validated_data["file"], stored
            )
            with transaction.atomic():
                course = get_course_for_assignment(request.user, pk, write=True)
                assignment = get_assignment(course, assignment_id, lock=True)
                attachment = services.add_attachment(assignment, upload)
        return Response(AttachmentSerializer(attachment).data, status=status.HTTP_201_CREATED)


class AttachmentDetailView(APIView):
    """
    DELETE …/assignment-attachments/{id}/   ลบไฟล์แนบ → 204 (ไฟล์จริงลบหลังบันทึกเสร็จ)
           งานที่เผยแพร่อยู่จะไม่เหลือทั้งโจทย์และไฟล์ → 409 assignment_empty
    """

    permission_classes = [IsAuthenticated]

    def delete(self, request: Request, pk: str, attachment_id: int) -> Response:
        with transaction.atomic():
            course = get_course_for_assignment(request.user, pk, write=True)
            attachment = get_attachment(course, attachment_id)
            assignment = get_assignment(course, attachment.assignment_id, lock=True)
            services.delete_attachment(assignment, attachment)
        return Response(status=status.HTTP_204_NO_CONTENT)
