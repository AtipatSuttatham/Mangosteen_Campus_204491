"""
API ตรวจงานฝั่งผู้สอน (ขั้น 6.6 — UC-13) — อ้างอิง docs/api.md §15 และ docs/decisions/block-6.md

ที่อยู่ทั้งหมดอยู่ใต้ /api/v1/courses/{id วิชา}/ :
- assignments/{id}/submissions/                     GET รายชื่อผู้เรียนทั้งหมด + สถานะ + ตัวเลขบนปุ่มกรอง
- assignments/{id}/submissions/{id ผู้เรียน}/        GET งานที่ผู้เรียน 1 คนส่ง (null = ยังไม่ส่ง)
- assignments/{id}/submissions/{id ผู้เรียน}/grade/  PUT บันทึกคะแนน + ข้อเสนอแนะ (+ AuditLog grade)
- submission-files/{id ไฟล์}/text/                  GET เนื้อไฟล์โค้ด / ข้อความ ไว้แสดงในหน้าตรวจ (งร1)

สิทธิ์ผ่าน assignments/access.py: ดู = ผู้สอนเจ้าของ + ผู้ดูแลระบบ (วิชาที่ปิดแล้วยังดูได้) ; คนอื่น → 404
ให้คะแนน = ผู้สอนเจ้าของเท่านั้น (ผู้ดูแลระบบ → 403 assignment_read_only ; วิชาปิด → 409 course_closed)
"""

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import NotFound
from rest_framework.parsers import JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from assignments import grading_services
from assignments.access import (
    get_assignment,
    get_course_for_assignment,
    get_roster_student,
    get_submission_file,
)
from assignments.grading_serializers import (
    GradeSerializer,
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


class GradeView(APIView):
    """
    PUT …/assignments/{id}/submissions/{student_id}/grade/ {score, feedback?, submitted_at}
    → 200 ข้อมูลชุดเดียวกับ GET ของผู้เรียนคนนั้น (คะแนนล่าสุด)
    ไม่ผ่าน → 400 {"score": ["submission_score_over_max" / "min_value" / "max_decimal_places"]} ;
              403 assignment_read_only ; 404 ยังไม่ส่ง / ไม่อยู่ในรายชื่อ ;
              409 course_closed / submission_changed
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def put(self, request: Request, pk: str, assignment_id: int, student_id: str) -> Response:
        serializer = GradeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        with transaction.atomic():
            course = get_course_for_assignment(request.user, pk, write=True)
            assignment = get_assignment(course, assignment_id, lock=True)
            student = get_roster_student(course, student_id)
            submission = grading_services.submission_of(assignment, student, lock=True)
            if submission is None:
                # หน้าเว็บไม่แสดงช่องคะแนนให้คนที่ยังไม่ส่ง (งท1: ให้ 0 คนที่ไม่ส่งทำในก้อน 7)
                raise NotFound()
            grading_services.grade_submission(
                request.user,
                course,
                assignment,
                submission,
                score=data["score"],
                feedback=data["feedback"],
                seen_submitted_at=data["submitted_at"],
            )
        return Response(
            grading_payload(student, grading_services.submission_of(assignment, student))
        )


class SubmissionFileTextView(APIView):
    """
    GET …/submission-files/{id}/text/ → {id, file_name, text}
    ไม่ใช่ไฟล์ข้อความ / อ่านไม่ได้ → 409 file_preview_unavailable
    ใหญ่เกิน 200 KB → 409 file_preview_too_large
    สิทธิ์ "ดู" (ผู้สอนเจ้าของ + ผู้ดูแลระบบ) ; ผู้เรียนไม่ใช้ที่อยู่นี้ (เปิด / ดาวน์โหลดไฟล์ของตัวเองด้วยลิงก์ปกติ)
    """

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, pk: str, file_id: int) -> Response:
        course = get_course_for_assignment(request.user, pk)
        file = get_submission_file(course, file_id)
        text = grading_services.read_text_preview(file)
        return Response({"id": file.pk, "file_name": file.file_name, "text": text})
