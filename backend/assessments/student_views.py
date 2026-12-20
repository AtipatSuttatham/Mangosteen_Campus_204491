"""
API แบบทดสอบฝั่งผู้เรียน (ขั้น 5.4 ก) — อ้างอิง docs/api.md §12 และ docs/decisions/block-5.md

ที่อยู่ทั้งหมดอยู่ใต้ /api/v1/courses/{id วิชา}/ :
- quizzes/                       GET — ที่อยู่เดียวกับผู้สอน ผู้เรียนได้ฉบับของตัวเอง (views.QuizListView สลับมาที่นี่
                                 แบบเดียวกับหน้าบทเรียนก้อน 4) : แบบทดสอบที่เห็น + สถานะของฉัน
- quizzes/{id}/                  GET — ข้อมูลหน้าก่อนเริ่ม + ประวัติการทำของฉัน (ไม่มีโจทย์)
- quizzes/{id}/attempts/         POST เริ่มทำ (มีการทำค้างอยู่ = ได้การทำเดิม 200 ; ใหม่ 201)
- attempts/{id}/                 GET การทำ 1 ครั้ง (โจทย์ตามลำดับที่สุ่มไว้ + คำตอบที่บันทึกแล้ว + เวลา)
- attempts/{id}/answers/{qid}/   PUT บันทึกคำตอบ 1 ข้อ {response}
- attempts/{id}/submit/          POST ส่ง → ตรวจคะแนน → ผล (ขั้น 5.4 ข) ; GET attempts/{id}/ หลังส่ง = ผล

ทุกคำขอปิดการทำที่หมดเวลาให้ก่อน (lazy — attempt_services.close_overdue) จึงอยู่ใน transaction
"""

from django.db import transaction
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.parsers import JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from assessments import attempt_services
from assessments.access import get_course_for_student, get_my_attempt, get_student_quiz
from assessments.models import Question, QuizAttempt
from assessments.result_views import teacher_attempt_detail
from assessments.student_serializers import (
    AnswerWriteSerializer,
    AttemptSummarySerializer,
    StudentQuizSerializer,
    attempt_payload,
)


def student_quiz_list(request: Request, pk: str) -> Response:
    """GET …/quizzes/ ฉบับผู้เรียน — ตามลำดับที่สร้าง"""
    with transaction.atomic():
        course = get_course_for_student(request.user, pk)
        quizzes = list(attempt_services.visible_quizzes(course, request.user))
        attempt_services.close_overdue(attempt_services.my_attempts(request.user, quizzes))
        attempt_services.annotate_mine(quizzes, request.user, course)
    return Response(StudentQuizSerializer(quizzes, many=True).data)


def student_quiz_detail(request: Request, pk: str, quiz_id: int) -> Response:
    """GET …/quizzes/{id}/ ฉบับผู้เรียน — หน้าก่อนเริ่ม + ประวัติการทำของฉัน (ครั้งล่าสุดก่อน)"""
    with transaction.atomic():
        course = get_course_for_student(request.user, pk)
        get_student_quiz(course, request.user, quiz_id)
        quiz = attempt_services.visible_quizzes(course, request.user).get(pk=quiz_id)
        mine = attempt_services.my_attempts(request.user).filter(quiz=quiz)
        attempt_services.close_overdue(mine)
        attempt_services.annotate_mine([quiz], request.user, course)
        history = list(mine.order_by("-attempt_number"))
    return Response(
        {
            **StudentQuizSerializer(quiz).data,
            "attempts": AttemptSummarySerializer(history, many=True).data,
        }
    )


class AttemptStartView(APIView):
    """
    POST …/quizzes/{id}/attempts/   เริ่มทำ → 201 การทำใหม่ / 200 การทำที่ค้างอยู่
    409 quiz_not_open / quiz_closed / quiz_no_attempts_left / quiz_empty
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def post(self, request: Request, pk: str, quiz_id: int) -> Response:
        with transaction.atomic():
            course = get_course_for_student(request.user, pk)
            quiz = get_student_quiz(course, request.user, quiz_id, lock=True)
            attempt, created = attempt_services.start_attempt(course, quiz, request.user)
        code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(attempt_payload(attempt), status=code)


class AttemptDetailView(APIView):
    """
    GET …/attempts/{id}/   การทำ 1 ครั้งของฉัน (หมดเวลาแล้วปิดให้ก่อน)
    ผู้สอน / ผู้ดูแลระบบ → ฉบับมีเฉลย (result_views.teacher_attempt_detail — ขั้น 5.7 ข)
    """

    permission_classes = [IsAuthenticated]

    def get(self, request: Request, pk: str, attempt_id: int) -> Response:
        if request.user.role != User.Role.STUDENT:
            # ผู้สอน / ผู้ดูแลระบบ (ขั้น 5.7 ข — หน้า "ดู") ได้ฉบับมีเฉลย — แบบเดียวกับ GET quizzes/ ที่สลับตามบทบาท
            return teacher_attempt_detail(request, pk, attempt_id)
        with transaction.atomic():
            course = get_course_for_student(request.user, pk)
            attempt = get_my_attempt(course, request.user, attempt_id, lock=True)
            attempt_services.close_overdue(QuizAttempt.objects.filter(pk=attempt.pk))
            attempt.refresh_from_db()
        return Response(attempt_payload(attempt))


class AnswerView(APIView):
    """
    PUT …/attempts/{id}/answers/{question_id}/   {response} → 200 {question, response}
    response ว่าง = ลบคำตอบ ; หมดเวลา → 409 quiz_time_over (การทำถูกปิดให้แล้ว) ;
    ส่งเองไปแล้ว → 409 quiz_attempt_submitted
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def put(self, request: Request, pk: str, attempt_id: int, question_id: int) -> Response:
        serializer = AnswerWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # ปิดการทำที่หมดเวลาใน transaction แยกก่อน — error quiz_time_over ที่ตามมาจะได้ไม่ยกเลิกการปิด
        with transaction.atomic():
            course = get_course_for_student(request.user, pk)
            attempt = get_my_attempt(course, request.user, attempt_id, lock=True)
            attempt_services.close_overdue(QuizAttempt.objects.filter(pk=attempt.pk))
        with transaction.atomic():
            attempt = get_my_attempt(course, request.user, attempt_id, lock=True)
            question = Question.objects.filter(pk=question_id, quiz=attempt.quiz).first()
            if question is None:
                raise NotFound()
            answer = attempt_services.save_answer(
                attempt, question, serializer.validated_data["response"]
            )
        return Response({"question": question.pk, "response": answer.response if answer else None})


class SubmitView(APIView):
    """
    POST …/attempts/{id}/submit/   ส่ง → 200 ผล (แบบเดียวกับ GET attempts/{id}/ หลังส่ง)
    ส่งซ้ำ / ส่งหลังหมดเวลา = 200 ผลตามปกติ (ไม่ใช่ error — คำตอบที่บันทึกไว้ถูกส่งตามกติกาอยู่แล้ว)
    """

    permission_classes = [IsAuthenticated]

    def post(self, request: Request, pk: str, attempt_id: int) -> Response:
        with transaction.atomic():
            course = get_course_for_student(request.user, pk)
            attempt = get_my_attempt(course, request.user, attempt_id, lock=True)
            attempt_services.submit_attempt(attempt)
        return Response(attempt_payload(attempt))
