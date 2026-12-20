"""
API แท็บ "ผลการทำ" ฝั่งผู้สอน (ขั้น 5.7 ข) — อ้างอิง docs/api.md §11 (ผลการทำ) และ docs/decisions/block-5.md

ที่อยู่ทั้งหมดอยู่ใต้ /api/v1/courses/{id วิชา}/ :
- quizzes/{id}/results/                 GET รายชื่อผู้เรียน + ผลของแต่ละคน หน้าละ 20 (คพ1) + ตัวเลขสรุป
- quizzes/{id}/results/{id ผู้เรียน}/   GET การทำทุกครั้งของผู้เรียน 1 คน (แถบเลือกครั้งในหน้า "ดู" — คผ2)
- attempts/{id}/                        GET ที่อยู่เดียวกับผู้เรียน — ผู้สอน / ผู้ดูแลระบบได้ฉบับมีเฉลย
  (student_views.AttemptDetailView สลับมาที่ teacher_attempt_detail แบบเดียวกับ GET quizzes/)

สิทธิ์ = "ดู" ของ assessments/access.py: ผู้สอนเจ้าของวิชา + ผู้ดูแลระบบ (ดูอย่างเดียวอยู่แล้ว — ไม่มีการแก้)
วิชาที่ปิดแล้วยังดูได้ ; คนอื่น → 404
ทุกคำขอปิดการทำที่หมดเวลาให้ก่อน (lazy) จึงอยู่ใน transaction
"""

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from assessments import result_services
from assessments.access import get_course_for_quiz, get_quiz
from assessments.attempt_services import close_overdue
from assessments.models import Quiz, QuizAttempt
from assessments.result_serializers import (
    ResultFilterSerializer,
    ResultRowSerializer,
    ResultStudentSerializer,
    teacher_attempt_payload,
)
from assessments.services import with_summary
from assessments.student_serializers import AttemptSummarySerializer
from common.exceptions import ApiError
from common.pagination import StandardPagination


def server_now() -> str:
    """เวลาของเซิร์ฟเวอร์ — หน้าเว็บคิด "เหลือ x นาที" จากค่านี้ (ไม่ใช้นาฬิกาเครื่องผู้ใช้)"""
    return serializers.DateTimeField().to_representation(timezone.now())


def total_points(quiz_id: int) -> str:
    """คะแนนเต็มของแบบทดสอบ (ข้อความทศนิยม 2 ตำแหน่ง เหมือน API อื่นของแบบทดสอบ)"""
    quiz = with_summary(Quiz.objects.filter(pk=quiz_id)).get()
    return f"{quiz.total_points:.2f}"


class QuizResultsView(APIView):
    """
    GET …/quizzes/{id}/results/?filter=all|not_started&search=&page=
    → รูปแบบแบ่งหน้ามาตรฐาน (results = แถวผู้เรียน) + summary {enrolled, done, in_progress,
      not_started, average_score} + total_points + server_now
    summary ไม่ขึ้นกับคำค้น / ตัวกรอง (ตัวเลขบนแท็บและปุ่มกรองต้องคงที่ระหว่างค้น)
    """

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, pk: int, quiz_id: int) -> Response:
        filters = ResultFilterSerializer(data=request.query_params)
        filters.is_valid(raise_exception=True)
        params = filters.validated_data
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk)
            quiz = get_quiz(course, quiz_id)
            result_services.close_quiz_overdue(quiz)
            roster = result_services.roster_with_results(course, quiz)
            summary = result_services.summarize(roster)
            rows = result_services.filter_roster(roster, params["filter"], params.get("search", ""))
            paginator = StandardPagination()
            page = paginator.paginate_queryset(rows, request, view=self)
            response = paginator.get_paginated_response(ResultRowSerializer(page, many=True).data)
        average = summary["average_score"]
        response.data["summary"] = {
            **summary,
            "average_score": None if average is None else f"{average:.2f}",
        }
        response.data["total_points"] = total_points(quiz.pk)
        response.data["server_now"] = server_now()
        return response


class StudentResultView(APIView):
    """
    GET …/quizzes/{id}/results/{student_id}/
    → {student, total_points, best_score, attempts: [การทำแบบย่อ ครั้งล่าสุดก่อน], server_now}
    ผู้เรียนที่ไม่เคยทำแบบทดสอบนี้ → 404 (ปุ่ม "ดู" มีเฉพาะคนที่ทำแล้ว)
    """

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, pk: int, quiz_id: int, student_id: str) -> Response:
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk)
            quiz = get_quiz(course, quiz_id)
            close_overdue(QuizAttempt.objects.filter(quiz=quiz, student_id=student_id))
            student, attempts = result_services.student_attempts(quiz, student_id)
        if student is None:
            raise NotFound()
        graded = [attempt.score for attempt in attempts if attempt.graded_at is not None]
        best = max(graded) if graded else None
        return Response(
            {
                "student": ResultStudentSerializer(student).data,
                "total_points": total_points(quiz.pk),
                "best_score": None if best is None else f"{best:.2f}",
                "attempts": AttemptSummarySerializer(attempts, many=True).data,
                "server_now": server_now(),
            }
        )


def teacher_attempt_detail(request: Request, pk: int, attempt_id: int) -> Response:
    """
    GET …/attempts/{id}/ ฉบับผู้สอน / ผู้ดูแลระบบ — การทำ 1 ครั้งพร้อมเฉลย (คผ2)
    ยังกำลังทำ (หลังปิดการทำที่หมดเวลาแล้ว) → 409 attempt_in_progress (คฟ1: ดูได้หลังส่งเท่านั้น —
    คำตอบยังไม่ครบ ยังไม่มีคะแนน แสดงแล้วชวนสับสน)
    """
    with transaction.atomic():
        course = get_course_for_quiz(request.user, pk)
        attempt = (
            QuizAttempt.objects.select_related("quiz", "student")
            .filter(pk=attempt_id, quiz__course=course)
            .first()
        )
        if attempt is None:
            raise NotFound()
        close_overdue(QuizAttempt.objects.filter(pk=attempt.pk))
        attempt.refresh_from_db()
    if attempt.status == QuizAttempt.Status.IN_PROGRESS:
        raise ApiError(
            "attempt_in_progress",
            "The student is still taking this attempt.",
            status_code=status.HTTP_409_CONFLICT,
        )
    return Response(teacher_attempt_payload(attempt))
