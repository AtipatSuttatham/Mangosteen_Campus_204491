"""
API คำถาม + สื่อประกอบโจทย์ฝั่งผู้สอน (ขั้น 5.3 ข)
อ้างอิง docs/api.md §11.4–11.6 และ docs/decisions/block-5.md

ที่อยู่ทั้งหมดอยู่ใต้ /api/v1/courses/{id วิชา}/ :
- quizzes/{id}/questions/        POST เพิ่มคำถาม (JSON หรือ multipart ถ้ามีรูปตัวเลือก / ฝั่งซ้าย — คฐ1)
- questions/{id}/                PUT บันทึกทั้งข้อ (JSON หรือ multipart) / DELETE ลบข้อ
- questions/{id}/move/           เลื่อนข้อ {direction: up|down}
- questions/{id}/media/          POST เพิ่มสื่อ 1 ชิ้น (multipart: file รูป / วิดีโอ ;
                                 หรือ JSON: url YouTube)
- media/{id}/                    PATCH แก้คำอธิบาย / DELETE ลบ
- media/{id}/move/               เลื่อนสื่อ

multipart ของคำถาม: ช่อง data = ข้อมูลข้อเป็น JSON (ข้อความ)
+ ไฟล์ choice_image_<ลำดับแถว> / pair_image_<ลำดับแถว>
(ลำดับนับจาก 0 ตามรายการ choices / pairs ใน data)

ลำดับงานที่มีไฟล์ (กป1 — แบบเดียวกับอัปโหลดเนื้อหาก้อน 4): ตรวจสิทธิ์ + ล็อกการแก้แบบไม่ล็อกแถว → ตรวจข้อมูล →
ตรวจ + เก็บไฟล์ (ไม่ถือล็อก) → ล็อกวิชา + แบบทดสอบสั้น ๆ ตรวจซ้ำแล้วบันทึก ; ไม่สำเร็จที่ขั้นใด → ลบไฟล์ใหม่ทิ้ง
"""

import json
import re
from typing import Any

from django.db import transaction
from rest_framework import status
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from assessments import question_services
from assessments.access import get_course_for_quiz, get_media, get_question, get_quiz
from assessments.models import Question, QuestionMedia, Quiz
from assessments.question_services import IMAGE_KINDS, MEDIA_KINDS, field_errors, store_quiz_file
from assessments.serializers import (
    MediaUpdateSerializer,
    MediaWriteSerializer,
    MoveSerializer,
    QuestionMediaSerializer,
    QuestionSerializer,
    QuestionWriteSerializer,
)
from assessments.services import ensure_not_locked
from content.services import remove_files_on_failure

# ชื่อไฟล์รูปในคำขอ multipart: choice_image_2 = รูปของตัวเลือกแถวที่ 3 (นับจาก 0)
IMAGE_KEY = re.compile(r"^(choice|pair)_image_(\d+)$")


def question_response(question_id: int, status_code: int = status.HTTP_200_OK) -> Response:
    """ส่งคำถาม 1 ข้อพร้อมสื่อ / ตัวเลือก / คู่ (อ่านใหม่จากฐานข้อมูล)"""
    question = Question.objects.prefetch_related("media", "choices", "pairs").get(pk=question_id)
    return Response(QuestionSerializer(question).data, status=status_code)


def read_payload(request: Request) -> dict[str, Any]:
    """ข้อมูลข้อ: JSON ตรง ๆ หรือช่อง data (ข้อความ JSON) ของ multipart"""
    if request.content_type.startswith("multipart/"):
        try:
            payload = json.loads(request.data.get("data", ""))
        except ValueError:
            payload = None
        if not isinstance(payload, dict):
            raise field_errors({"data": "invalid"})
        return payload
    return request.data


def collect_images(request: Request, question_type: str) -> dict[int, Any]:
    """
    ไฟล์รูปของแถว {ลำดับ: ไฟล์} — ปรนัยใช้ choice_image_N, จับคู่ใช้ pair_image_N
    ชื่อไฟล์อื่น / ผิดชนิดข้อ (เช่น ส่งรูปมากับข้อถูก/ผิด) → error ที่ชื่อนั้น (ไม่ข้ามเงียบ ๆ)
    """
    prefix = {Question.Type.MCQ: "choice", Question.Type.MATCHING: "pair"}.get(question_type)
    images: dict[int, Any] = {}
    errors: dict[str, str] = {}
    for key, upload in request.FILES.items():
        match = IMAGE_KEY.match(key)
        if match is None or match.group(1) != prefix:
            errors[key] = "invalid"
        else:
            images[int(match.group(2))] = upload
    if errors:
        raise field_errors(errors)
    return images


def save_with_images(
    request: Request, pk: int, quiz: Quiz, question_id: int | None, data: dict, uploads: dict
) -> int:
    """เก็บรูปก่อน (ไม่ล็อก) → ล็อกวิชา + แบบทดสอบแล้วบันทึกทั้งข้อ (ตรวจสิทธิ์ / ล็อกการแก้ซ้ำ) ; คืน id คำถาม"""
    quiz_id = quiz.pk
    with remove_files_on_failure() as stored:
        images = {
            index: store_quiz_file(quiz, upload, IMAGE_KINDS, stored)
            for index, upload in uploads.items()
        }
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk, write=True)
            quiz = get_quiz(course, quiz_id, lock=True)
            question = get_question(course, question_id) if question_id else None
            question = question_services.save_question(quiz, question, data, images)
    return question.pk


class QuestionCreateView(APIView):
    """
    POST …/quizzes/{id}/questions/   เพิ่มคำถามต่อท้าย
         {question_type, text, points?, choices? | answer? | pairs?} → 201 คำถาม
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser]

    def post(self, request: Request, pk: int, quiz_id: int) -> Response:
        # ตรวจสิทธิ์ + ล็อกการแก้ก่อนแตะไฟล์ (ไม่มีสิทธิ์ = ไม่ต้องรับไฟล์)
        course = get_course_for_quiz(request.user, pk, write=True, lock=False)
        quiz = get_quiz(course, quiz_id)
        ensure_not_locked(quiz)
        serializer = QuestionWriteSerializer(data=read_payload(request))
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        uploads = collect_images(request, data["question_type"])
        question_id = save_with_images(request, pk, quiz, None, data, uploads)
        return question_response(question_id, status.HTTP_201_CREATED)


class QuestionDetailView(APIView):
    """
    PUT    …/questions/{id}/   บันทึกทั้งข้อ (ชนิดเดิม) — แถวที่มี id = แก้, ไม่มี = สร้าง, ไม่ได้ส่ง = ลบ → 200
    DELETE …/questions/{id}/   ลบข้อ → 204
    มีผู้เรียนทำแล้ว → 409 quiz_locked
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser]

    def put(self, request: Request, pk: int, question_id: int) -> Response:
        course = get_course_for_quiz(request.user, pk, write=True, lock=False)
        question = get_question(course, question_id)
        ensure_not_locked(question.quiz)
        serializer = QuestionWriteSerializer(
            data=read_payload(request), context={"question_type": question.question_type}
        )
        serializer.is_valid(raise_exception=True)
        uploads = collect_images(request, question.question_type)
        save_with_images(
            request, pk, question.quiz, question.pk, serializer.validated_data, uploads
        )
        return question_response(question.pk)

    def delete(self, request: Request, pk: int, question_id: int) -> Response:
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk, write=True)
            question = get_question(course, question_id)
            quiz = get_quiz(course, question.quiz_id, lock=True)
            question_services.delete_question(quiz, question)
        return Response(status=status.HTTP_204_NO_CONTENT)


class QuestionMoveView(APIView):
    """POST …/questions/{id}/move/   {direction: up|down} → 200 คำถาม (ลำดับใหม่)"""

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def post(self, request: Request, pk: int, question_id: int) -> Response:
        serializer = MoveSerializer(data=request.data)
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk, write=True)
            question = get_question(course, question_id)
            quiz = get_quiz(course, question.quiz_id, lock=True)
            serializer.is_valid(raise_exception=True)
            question_services.move_question(quiz, question, serializer.validated_data["direction"])
        return question_response(question.pk)


class MediaCreateView(APIView):
    """
    POST …/questions/{id}/media/   เพิ่มสื่อต่อท้าย (ข้อละ ≤ 3 — quiz_media_limit)
         multipart: file (รูป JPG/PNG/WebP/GIF ≤ 20 MB, วิดีโอ MP4/WebM ≤ 100 MB), alt_text?
         หรือ JSON: {url (YouTube), alt_text?} → 201 สื่อ
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser]

    def post(self, request: Request, pk: int, question_id: int) -> Response:
        course = get_course_for_quiz(request.user, pk, write=True, lock=False)
        question = get_question(course, question_id)
        ensure_not_locked(question.quiz)
        question_services.ensure_media_room(question)
        serializer = MediaWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        with remove_files_on_failure() as stored:
            upload = (
                store_quiz_file(question.quiz, data["file"], MEDIA_KINDS, stored)
                if "file" in data
                else None
            )
            with transaction.atomic():
                course = get_course_for_quiz(request.user, pk, write=True)
                question = get_question(course, question_id)
                quiz = get_quiz(course, question.quiz_id, lock=True)
                if upload is not None:
                    media = question_services.add_media_file(
                        quiz, question, upload, data["alt_text"]
                    )
                else:
                    media = question_services.add_media_youtube(
                        quiz, question, data["url"], data["alt_text"]
                    )
        return Response(QuestionMediaSerializer(media).data, status=status.HTTP_201_CREATED)


class MediaDetailView(APIView):
    """
    PATCH  …/media/{id}/   {alt_text} → 200 สื่อ
    DELETE …/media/{id}/   → 204 (ไฟล์ลบหลังบันทึกเสร็จ)
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def patch(self, request: Request, pk: int, media_id: int) -> Response:
        serializer = MediaUpdateSerializer(data=request.data)
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk, write=True)
            media = get_media(course, media_id)
            quiz = get_quiz(course, media.question.quiz_id, lock=True)
            serializer.is_valid(raise_exception=True)
            question_services.update_media(quiz, media, serializer.validated_data["alt_text"])
        return Response(QuestionMediaSerializer(media).data)

    def delete(self, request: Request, pk: int, media_id: int) -> Response:
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk, write=True)
            media = get_media(course, media_id)
            quiz = get_quiz(course, media.question.quiz_id, lock=True)
            question_services.delete_media(quiz, media)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MediaMoveView(APIView):
    """POST …/media/{id}/move/   {direction: up|down} → 200 สื่อ"""

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def post(self, request: Request, pk: int, media_id: int) -> Response:
        serializer = MoveSerializer(data=request.data)
        with transaction.atomic():
            course = get_course_for_quiz(request.user, pk, write=True)
            media = get_media(course, media_id)
            quiz = get_quiz(course, media.question.quiz_id, lock=True)
            serializer.is_valid(raise_exception=True)
            question_services.move_media(quiz, media, serializer.validated_data["direction"])
        return Response(QuestionMediaSerializer(QuestionMedia.objects.get(pk=media.pk)).data)
