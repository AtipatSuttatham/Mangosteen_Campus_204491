"""
API ตรวจงานฝั่งผู้สอน (ขั้น 6.6 — UC-13) — อ้างอิง docs/api.md §15 และ docs/decisions/block-6.md

ที่อยู่ทั้งหมดอยู่ใต้ /api/v1/courses/{id วิชา}/ :
- assignments/{id}/submissions/                     GET รายชื่อผู้เรียนทั้งหมด + สถานะ + ตัวเลขบนปุ่มกรอง
- assignments/{id}/submissions/{id ผู้เรียน}/        GET งานที่ผู้เรียน 1 คนส่ง (null = ยังไม่ส่ง)

สิทธิ์ผ่าน assignments/access.py: ดู = ผู้สอนเจ้าของ + ผู้ดูแลระบบ (วิชาที่ปิดแล้วยังดูได้) ; คนอื่น → 404
"""

from django.utils import timezone
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from assignments import grading_services
from assignments.access import get_assignment, get_course_for_assignment, get_roster_student
from assignments.grading_serializers import (
    GradingStudentSerializer,
    GradingSubmissionSerializer,
    RosterRowSerializer,
)


def server_now() -> str:
    """
    เวลาของเซิร์ฟเวอร์ — หน้าเว็บคิด "เลยกำหนดส่งแล้ว 2 วัน" จากค่านี้ (ไม่ใช้นาฬิกาเครื่องผู้ใช้
    แบบเดียวกับผลแบบทดสอบ assessments/result_views.py)
    """
    return serializers.DateTimeField().to_representation(timezone.now())


class SubmissionListView(APIView):
    """
    GET …/assignments/{id}/submissions/
    → {summary: {all, pending, graded, late, not_submitted}, results: [แถวผู้เรียน], server_now}
    ไม่แบ่งหน้า (ดู grading_services) ; หน้าเว็บกรองเองจาก status / submission.is_late
    """

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, pk: str, assignment_id: int) -> Response:
        course = get_course_for_assignment(request.user, pk)
        assignment = get_assignment(course, assignment_id)
        rows = grading_services.roster(course, assignment)
        return Response(
            {
                "summary": grading_services.summarize(rows),
                "results": RosterRowSerializer(rows, many=True).data,
                "server_now": server_now(),
            }
        )


def grading_payload(student, submission) -> dict:
    """คำตอบของงานผู้เรียน 1 คน — ใช้ทั้ง GET และหลังบันทึกคะแนน"""
    return {
        "student": GradingStudentSerializer(student).data,
        "submission": GradingSubmissionSerializer(submission).data if submission else None,
        "server_now": server_now(),
    }


class StudentSubmissionView(APIView):
    """
    GET …/assignments/{id}/submissions/{student_id}/
    → {student, submission (null = ยังไม่ส่ง — board C6GradingNotSubmitted), server_now}
    ผู้เรียนที่ไม่ได้กำลังเรียนในวิชานี้ → 404
    """

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, pk: str, assignment_id: int, student_id: str) -> Response:
        course = get_course_for_assignment(request.user, pk)
        assignment = get_assignment(course, assignment_id)
        student = get_roster_student(course, student_id)
        submission = grading_services.submission_of(assignment, student)
        return Response(grading_payload(student, submission))
