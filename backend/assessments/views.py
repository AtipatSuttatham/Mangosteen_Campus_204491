"""
API แบบทดสอบฝั่งผู้สอน (ขั้น 5.3 ก — ตั้งค่าแบบทดสอบ) — อ้างอิง docs/api.md §11 และ docs/decisions/block-5.md

ที่อยู่ทั้งหมดอยู่ใต้ /api/v1/courses/{id วิชา}/ :
- quizzes/                          GET รายการ + สรุป / POST สร้าง
- quizzes/{id}/                     GET รายละเอียด + คำถามทุกข้อ (มีคำตอบที่ถูก) / PATCH แก้ตั้งค่า / DELETE ลบ
- quizzes/{id}/publish/ · unpublish/  เผยแพร่ / ยกเลิกการเผยแพร่
(คำถาม + สื่อ: question_views.py ; GET ของผู้เรียนสลับไป student_views.py — ขั้น 5.4)

สิทธิ์ผ่าน assessments/access.py: ดู = ผู้สอนเจ้าของ + ผู้ดูแลระบบ ; แก้ = ผู้สอนเจ้าของเท่านั้น
ทุกการแก้อยู่ใน transaction เดียว (ล็อกแถววิชา + แถวแบบทดสอบ) — จด AuditLog ไม่สำเร็จ = การลบถูกยกเลิก
"""

from django.db import transaction
from rest_framework import status
from rest_framework.parsers import JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from assessments import services
from assessments.access import get_course_for_quiz, get_quiz
from assessments.models import Quiz
from assessments.serializers import QuizDetailSerializer, QuizSummarySerializer, QuizWriteSerializer
from assessments.student_views import student_quiz_detail, student_quiz_list


def quiz_detail_response(quiz_id: int, status_code: int = status.HTTP_200_OK) -> Response:
    """ส่งแบบทดสอบ 1 ชุดพร้อมคำถามทุกข้อ (อ่านใหม่จากฐานข้อมูล — ได้สรุปล่าสุด)"""
    quiz = (
        services.with_summary(Quiz.objects.filter(pk=quiz_id))
        .prefetch_related("questions__media", "questions__choices", "questions__pairs")
        .get()
    )
    return Response(QuizDetailSerializer(quiz).data, status=status_code)


class QuizListView(APIView):
    """
    GET  …/quizzes/   แบบทดสอบทั้งหมดของวิชา (ทุกสถานะ) + สรุป ตามลำดับที่สร้าง
    POST …/quizzes/   สร้าง {title, description?, module?, time_limit_minutes?, max_attempts?,
                      available_from?, available_until?, shuffle_questions?, shuffle_choices?,
                      show_question_results?} → 201 รายละเอียด (ยังไม่เผยแพร่ ยังไม่มีคำถาม)
    """

    permission_classes = [IsAuthenticated]
    # รับเฉพาะ JSON (แบบฟอร์มที่ส่งช่องว่างมา DRF จะข้ามช่องนั้นแทนการแจ้ง error — บทเรียนจากขั้น 4.3)
    parser_classes = [JSONParser]

    def get(self, request: Request, pk: str) -> Response:
        if request.user.role == User.Role.STUDENT:
            # ผู้เรียน (ขั้น 5.4) ได้ฉบับของตัวเอง — แบบเดียวกับหน้าบทเรียนก้อน 4
            return student_quiz_list(request, pk)
        course = get_course_for_quiz(request.user, pk)
        quizzes = services.with_summary(Quiz.objects.filter(course=course))
        return Response(QuizSummarySerializer(quizzes, many=True).data)

    def post(self, request: Request, pk: str) -> Response:
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk, write=True)
            serializer = QuizWriteSerializer(data=request.data, context={"course": course})
            serializer.is_valid(raise_exception=True)
            quiz = services.create_quiz(request.user, course, serializer.validated_data)
        return quiz_detail_response(quiz.pk, status.HTTP_201_CREATED)


class QuizDetailView(APIView):
    """
    GET    …/quizzes/{id}/   รายละเอียด + คำถามทุกข้อ (สื่อ / ตัวเลือก / คู่ พร้อมคำตอบที่ถูก)
    PATCH  …/quizzes/{id}/   แก้ตั้งค่า (ส่งเฉพาะช่องที่แก้) → 200 ; มีผู้เรียนทำแล้วแก้ช่องที่ล็อก → 409 quiz_locked
    DELETE …/quizzes/{id}/   ลบ (เฉพาะที่ไม่ได้เผยแพร่อยู่และไม่มีใครเริ่มทำ) → 204 + AuditLog delete
    """

    permission_classes = [IsAuthenticated]
    # รับเฉพาะ JSON (เหตุผลเดียวกับ QuizListView)
    parser_classes = [JSONParser]

    def get(self, request: Request, pk: str, quiz_id: int) -> Response:
        if request.user.role == User.Role.STUDENT:
            return student_quiz_detail(request, pk, quiz_id)
        course = get_course_for_quiz(request.user, pk)
        quiz = get_quiz(course, quiz_id)
        return quiz_detail_response(quiz.pk)

    def patch(self, request: Request, pk: str, quiz_id: int) -> Response:
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk, write=True)
            quiz = get_quiz(course, quiz_id, lock=True)
            serializer = QuizWriteSerializer(
                data=request.data, partial=True, context={"course": course}
            )
            serializer.is_valid(raise_exception=True)
            services.update_quiz(quiz, serializer.validated_data)
        return quiz_detail_response(quiz.pk)

    def delete(self, request: Request, pk: str, quiz_id: int) -> Response:
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk, write=True)
            quiz = get_quiz(course, quiz_id, lock=True)
            services.delete_quiz(request.user, course, quiz)
        return Response(status=status.HTTP_204_NO_CONTENT)


class QuizActionView(APIView):
    """
    POST …/quizzes/{id}/publish/     เผยแพร่ (เป็นอยู่แล้ว = 200 เหมือนกัน) ; ต้องมีคำถาม + คะแนนเต็ม > 0
    POST …/quizzes/{id}/unpublish/   ยกเลิกการเผยแพร่ (ไม่มีใครเริ่มทำ → ลบได้)
    ตอบ 200 รายละเอียดล่าสุด
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]
    # "publish" / "unpublish" — กำหนดใน urls.py
    action: str = "publish"

    def post(self, request: Request, pk: str, quiz_id: int) -> Response:
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk, write=True)
            quiz = get_quiz(course, quiz_id, lock=True)
            if self.action == "publish":
                services.publish_quiz(quiz)
            else:
                services.unpublish_quiz(quiz)
        return quiz_detail_response(quiz.pk)
