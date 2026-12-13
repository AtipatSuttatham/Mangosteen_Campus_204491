"""
ตัวแปลงข้อมูลฉบับผู้เรียน (ขั้น 5.4) — อ้างอิง docs/api.md §12 และ docs/decisions/block-5.md (ขถ1)

**กติกาสำคัญ: ฉบับนี้ไม่มีเฉลยเด็ดขาด** — ไม่มี is_correct ของตัวเลือก, ไม่บอกว่าคู่ไหนเป็นตัวหลอก,
ไม่มีฝั่งขวาที่ถูกของแต่ละคู่ (ฝั่งขวาส่งเป็นรายการไม่ซ้ำแยกต่างหาก) — กันผู้เรียนเปิดดูข้อมูลดิบในเบราว์เซอร์
ลิงก์ไฟล์สื่อมีเฉพาะในการทำที่เริ่มแล้ว (block-5.md: ผู้เรียนได้ลิงก์ไฟล์หลังเริ่มทำเท่านั้น)

- StudentQuizSerializer: แบบทดสอบ 1 ชุดในแท็บแบบทดสอบ / หน้าก่อนเริ่ม (+ สถานะของฉัน) — ไม่มีโจทย์
- AttemptSummarySerializer: การทำ 1 ครั้งแบบย่อ (ประวัติการทำในหน้าก่อนเริ่ม)
- attempt_payload(): การทำ 1 ครั้งพร้อมโจทย์ตามลำดับที่สุ่มไว้ + คำตอบที่บันทึกแล้ว
"""

from decimal import Decimal
from typing import Any

from django.utils import timezone
from rest_framework import serializers

from assessments.attempt_services import attempts_left
from assessments.grading import RESULT_UNANSWERED, QuestionGrade, grade_question, result_label
from assessments.models import Answer, Question, Quiz, QuizAttempt
from assessments.serializers import QuestionMediaSerializer, file_link


class AttemptSummarySerializer(serializers.ModelSerializer):
    """การทำ 1 ครั้งแบบย่อ — score = null จนกว่าตรวจเสร็จ (คฒ1: ดูว่าตรวจแล้วจาก graded_at)"""

    class Meta:
        model = QuizAttempt
        fields = [
            "id",
            "attempt_number",
            "status",
            "started_at",
            "due_at",
            "submitted_at",
            "score",
            "graded_at",
        ]


class StudentQuizSerializer(serializers.ModelSerializer):
    """
    แบบทดสอบ 1 ชุดฉบับผู้เรียน — ต้องได้ queryset จาก attempt_services.visible_quizzes()
    และเรียก annotate_mine() แล้ว (สถานะ / จำนวนครั้ง / คะแนนที่นับของผู้เรียนคนนี้)
    """

    module = serializers.IntegerField(source="module_id", read_only=True)
    module_title = serializers.CharField(source="module.title", read_only=True, default=None)
    question_count = serializers.IntegerField(read_only=True)
    total_points = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    # กลุ่มในแท็บแบบทดสอบ: available / in_progress / not_yet_open / done / closed
    state = serializers.CharField(source="my_state", read_only=True)
    attempt_count = serializers.IntegerField(source="my_attempt_count", read_only=True)
    attempts_left = serializers.SerializerMethodField()
    # คะแนนที่นับ = ครั้งที่ได้สูงสุด ; ยังไม่มีครั้งที่ตรวจแล้ว = null
    best_score = serializers.DecimalField(
        source="my_best_score", max_digits=8, decimal_places=2, read_only=True
    )
    # การทำที่ค้างอยู่ (ปุ่ม "ทำต่อ") ; ไม่มี = null
    in_progress_attempt = serializers.IntegerField(source="my_in_progress", read_only=True)

    class Meta:
        model = Quiz
        fields = [
            "id",
            "title",
            "description",
            "module",
            "module_title",
            "time_limit_minutes",
            "max_attempts",
            "available_from",
            "available_until",
            "show_question_results",
            "question_count",
            "total_points",
            "state",
            "attempt_count",
            "attempts_left",
            "best_score",
            "in_progress_attempt",
        ]

    def get_attempts_left(self, quiz: Quiz) -> int | None:
        return attempts_left(quiz)


def question_payload(question: Question, layout: dict[str, Any]) -> dict[str, Any]:
    """คำถาม 1 ข้อฉบับผู้เรียน — ตัวเลือก / ฝั่งขวาเรียงตามที่สุ่มไว้ ; ไม่มีเฉลย"""
    key = str(question.pk)
    data: dict[str, Any] = {
        "id": question.pk,
        "question_type": question.question_type,
        "text": question.text,
        "points": f"{question.points:.2f}",
        "media": QuestionMediaSerializer(question.media.all(), many=True).data,
        "choices": [],
        "pairs": [],
        "options": [],
    }
    if question.question_type == Question.Type.MATCHING:
        # เฉพาะคู่ปกติ (ตัวหลอกไม่มีฝั่งซ้าย) — ฝั่งขวาที่ถูกไม่ส่ง
        data["pairs"] = [
            {
                "id": pair.pk,
                "left_text": pair.left_text,
                "left_image_link": file_link(pair.left_image_url),
                "left_image_alt": pair.left_image_alt,
            }
            for pair in question.pairs.all()
            if not pair.is_distractor
        ]
        data["options"] = layout.get("right", {}).get(key, [])
    else:
        by_id = {choice.pk: choice for choice in question.choices.all()}
        data["choices"] = [
            {
                "id": by_id[choice_id].pk,
                "text": by_id[choice_id].text,
                "image_link": file_link(by_id[choice_id].image_url),
                "image_alt": by_id[choice_id].image_alt,
            }
            for choice_id in layout.get("choices", {}).get(key, [])
            if choice_id in by_id
        ]
    return data


def attempt_payload(attempt: QuizAttempt, *, force_questions: bool = False) -> dict[str, Any]:
    """
    การทำ 1 ครั้ง: ข้อมูลเวลา (server_now ให้หน้าเว็บนับถอยหลังตามนาฬิกาเซิร์ฟเวอร์) + total_points
    - ระหว่างทำ → โจทย์ตามลำดับที่สุ่มไว้ + คำตอบที่บันทึกแล้ว (answers: {รหัสข้อ: response})
    - ส่งแล้ว + ผู้สอนปิดสวิตช์ "แสดงผลรายข้อ" → คะแนนรวมอย่างเดียว ไม่มีโจทย์ (ขป1 + ขฮ1)
    - ส่งแล้ว + เปิดสวิตช์ → โจทย์ (รูปแบบเดียวกับระหว่างทำ — หน้าเว็บใช้ส่วนแสดงผลเดิม ขอ1) + คำตอบของฉัน
      + results: {รหัสข้อ: {result, points_awarded, pair_results}} — **ไม่บอกคำตอบที่ถูก** (ขถ1)
    force_questions=True: ส่งโจทย์ + ผลรายข้อเสมอแม้ปิดสวิตช์ — ใช้เฉพาะฉบับผู้สอน
    (result_serializers.teacher_attempt_payload ขั้น 5.7 ข) ห้ามใช้ใน API ของผู้เรียน
    """
    quiz = attempt.quiz
    order = attempt.layout.get("questions", [])
    questions = {
        question.pk: question
        for question in Question.objects.filter(pk__in=order).prefetch_related(
            "media", "choices", "pairs"
        )
    }
    data: dict[str, Any] = {
        **AttemptSummarySerializer(attempt).data,
        "quiz": {
            "id": quiz.pk,
            "title": quiz.title,
            "time_limit_minutes": quiz.time_limit_minutes,
            "show_question_results": quiz.show_question_results,
        },
        "server_now": serializers.DateTimeField().to_representation(timezone.now()),
        # คะแนนเต็มของการทำครั้งนี้ — คำถามถูกล็อกหลังมีคนทำ (ขั้น 5.3) จึงเท่ากับตอนที่ทำ
        "total_points": f"{sum((q.points for q in questions.values()), Decimal('0')):.2f}",
        "questions": [],
        "answers": {},
        "results": {},
    }
    in_progress = attempt.status == QuizAttempt.Status.IN_PROGRESS
    if not in_progress and not quiz.show_question_results and not force_questions:
        return data
    data["questions"] = [
        question_payload(questions[qid], attempt.layout) for qid in order if qid in questions
    ]
    answers = {answer.question_id: answer for answer in attempt.answers.all()}
    data["answers"] = {str(qid): answer.response for qid, answer in answers.items()}
    if not in_progress:
        data["results"] = {
            str(qid): question_result(questions[qid], answers.get(qid))
            for qid in order
            if qid in questions
        }
    return data


def question_result(question: Question, answer: Answer | None) -> dict[str, Any]:
    """
    ผลของข้อ 1 ข้อ: result = correct / wrong / partial / unanswered (ป้ายในหน้าผล) + คะแนนที่ได้ ;
    ข้อจับคู่มี pair_results {รหัสคู่: ถูกไหม} ไว้ไฮไลต์รายคู่ — บอกแค่ว่าที่ฉันเลือกถูกไหม
    ไม่บอกว่าคู่ที่ผิดควรตอบอะไร ; คะแนน / ถูกครบ ใช้ค่าที่บันทึกไว้ตอนตรวจ (ไม่คิดใหม่)
    """
    if answer is None or answer.is_correct is None:
        # ไม่ได้ตอบ (ไม่มีแถว) — ส่วนที่ 2: อัตนัยที่ยังไม่ตรวจก็มี is_correct = NULL
        return {"result": RESULT_UNANSWERED, "points_awarded": "0.00", "pair_results": None}
    pair_results = None
    if question.question_type == Question.Type.MATCHING:
        pair_results = grade_question(question, answer.response).pair_results
    grade = QuestionGrade(answer.is_correct, answer.points_awarded, pair_results)
    return {
        "result": result_label(grade),
        "points_awarded": f"{answer.points_awarded:.2f}",
        "pair_results": pair_results,
    }


class AnswerWriteSerializer(serializers.Serializer):
    """บันทึกคำตอบ 1 ข้อ — response ว่าง (null / {}) = ลบคำตอบ ; รูปแบบตรวจใน attempt_services"""

    response = serializers.JSONField(allow_null=True)
