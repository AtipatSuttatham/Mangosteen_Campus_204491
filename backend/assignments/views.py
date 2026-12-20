"""
API งานที่มอบหมายฝั่งผู้สอน (ขั้น 6.3) — อ้างอิง docs/api.md §13 และ docs/decisions/block-6.md

ที่อยู่ทั้งหมดอยู่ใต้ /api/v1/courses/{id วิชา}/ :
- assignments/                            GET รายการ + ตัวเลขสรุป / POST สร้าง (ร่าง)
- assignments/{id}/                       GET รายละเอียด / PATCH แก้ / DELETE ลบ (เฉพาะที่ไม่เคยเผยแพร่)
- assignments/{id}/publish/ · unpublish/  เผยแพร่ / ยกเลิกการเผยแพร่

สิทธิ์ผ่าน assignments/access.py: ดู = ผู้สอนเจ้าของ + ผู้ดูแลระบบ ; แก้ = ผู้สอนเจ้าของเท่านั้น
ทุกการแก้อยู่ใน transaction เดียว (ล็อกแถววิชา + แถวงาน) — จด AuditLog ไม่สำเร็จ = การลบถูกยกเลิก
"""

from django.db import transaction
from rest_framework import status
from rest_framework.parsers import JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.models import Course
from assignments import services
from assignments.access import get_assignment, get_course_for_assignment
from assignments.serializers import AssignmentSerializer, AssignmentWriteSerializer


def assignment_response(
    course: Course, assignment_id: int, status_code: int = status.HTTP_200_OK
) -> Response:
    """ส่งงาน 1 ชิ้นล่าสุด (อ่านใหม่จากฐานข้อมูล — ได้ตัวเลขสรุปปัจจุบัน)"""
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
           เคยเผยแพร่แล้ว → 409 assignment_was_published
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def get(self, request: Request, pk: str, assignment_id: int) -> Response:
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
    POST …/assignments/{id}/unpublish/   ยกเลิกการเผยแพร่ (ยังนับว่าเคยเผยแพร่ → ลบไม่ได้)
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
