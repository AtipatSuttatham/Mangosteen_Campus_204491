"""
ตรวจคะแนนแบบทดสอบอัตโนมัติ (ขั้น 5.4 ข) — เรียกจาก attempt_services.finish_attempt() ตอนส่ง / หมดเวลา
อ้างอิง: docs/database.md (ตารางการตรวจคะแนน: matching = points × คู่ถูก ÷ คู่ทั้งหมด),
docs/decisions/block-5.md

กติกา:
- ปรนัย / ถูก-ผิด: ตัวเลือกที่ตอบมี is_correct → คะแนนเต็มของข้อ ; ผิด = 0
- จับคู่: เทียบทีละคู่ปกติ — ข้อความที่เลือกตรงกับฝั่งขวาของคู่นั้น (same_text: ตัดช่องว่างหัวท้าย
  ตัวพิมพ์เล็ก / ใหญ่นับว่าต่างกัน) ; คำตอบซ้ำ (เช่น 5 และ 10 เป็น int ทั้งคู่) จึงถูกทั้ง 2 คู่ ;
  เลือกตัวหลอก = ผิดคู่นั้น (ไม่ติดลบ) ; คะแนน = points × คู่ถูก ÷ คู่ทั้งหมด
- ไม่ตอบ = 0 และ **ไม่สร้างแถว Answer เปล่า** (ไม่เก็บข้อมูลที่ไม่มีอยู่จริง — ผลแสดงเป็น "ไม่ได้ตอบ")
- ข้อ 0 คะแนน (คฏ2): บอกถูก / ผิดได้ แต่ได้ 0
- ปัดทศนิยม 2 ตำแหน่ง ปัดครึ่งขึ้น **รายข้อ** แล้วค่อยรวม — คะแนนรายข้อที่ผู้เรียนเห็นรวมกันเท่าคะแนนรวมพอดี
- Answer.is_correct = ถูกครบ (จับคู่ถูกบางคู่ = False — ผลแสดงเป็น "ถูกบางส่วน" จาก points_awarded)

ก้อน 5 ส่วนที่ 2: เติมคำ (dropdown) คิดแบบเดียวกับจับคู่ (รายช่อง) ; อัตนัยแบบสั้นปล่อย NULL ให้ผู้สอนตรวจ
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from django.utils import timezone

from assessments.models import Answer, Question, QuizAttempt
from assessments.question_services import same_text

CENT = Decimal("0.01")

# ผลรายข้อที่หน้าผลใช้เลือกป้าย (ขอ1): ถูก / ผิด / ถูกบางส่วน / ไม่ได้ตอบ
RESULT_CORRECT = "correct"
RESULT_WRONG = "wrong"
RESULT_PARTIAL = "partial"
RESULT_UNANSWERED = "unanswered"


@dataclass
class QuestionGrade:
    """ผลตรวจ 1 ข้อ — pair_results เฉพาะข้อจับคู่ {รหัสคู่ (str): ถูกไหม}"""

    is_correct: bool
    points_awarded: Decimal
    pair_results: dict[str, bool] | None = None


def round_points(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def grade_question(question: Question, response: dict) -> QuestionGrade:
    """
    ตรวจคำตอบ 1 ข้อ (ต้อง prefetch choices / pairs ของข้อมาแล้ว) — response มาจาก Answer.response
    ที่ผ่านการตรวจรูปแบบตอนบันทึกแล้ว (attempt_services.clean_response)
    """
    if question.question_type == Question.Type.MATCHING:
        return grade_matching(question, response.get("pairs") or {})
    correct_ids = {choice.pk for choice in question.choices.all() if choice.is_correct}
    is_correct = response.get("choice") in correct_ids
    return QuestionGrade(is_correct, question.points if is_correct else Decimal("0.00"))


def grade_matching(question: Question, chosen: dict[str, str]) -> QuestionGrade:
    """จับคู่: นับคู่ปกติที่ข้อความที่เลือกตรงกับฝั่งขวาของคู่นั้น → คะแนนตามสัดส่วน"""
    pairs = [pair for pair in question.pairs.all() if not pair.is_distractor]
    results = {
        str(pair.pk): same_text(chosen.get(str(pair.pk), "")) == same_text(pair.right_text)
        for pair in pairs
    }
    right = sum(results.values())
    points = round_points(question.points * right / len(pairs)) if pairs else Decimal("0.00")
    return QuestionGrade(bool(pairs) and right == len(pairs), points, results)


def result_label(grade: QuestionGrade | None) -> str:
    """ป้ายของข้อในหน้าผล — None = ไม่ได้ตอบ ; จับคู่ถูกบางคู่ = partial"""
    if grade is None:
        return RESULT_UNANSWERED
    if grade.is_correct:
        return RESULT_CORRECT
    if grade.pair_results and any(grade.pair_results.values()):
        return RESULT_PARTIAL
    return RESULT_WRONG


def grade_attempt(attempt: QuizAttempt) -> Decimal:
    """
    ตรวจทุกคำตอบของการทำนี้ → บันทึก Answer.is_correct / points_awarded แล้วคืนคะแนนรวม
    (ผู้เรียกบันทึก score / graded_at ของการทำเอง — attempt_services.finish_attempt)
    """
    answers = list(
        Answer.objects.filter(attempt=attempt)
        .select_related("question")
        .prefetch_related("question__choices", "question__pairs")
    )
    total = Decimal("0.00")
    now = timezone.now()
    for answer in answers:
        grade = grade_question(answer.question, answer.response)
        answer.is_correct = grade.is_correct
        answer.points_awarded = grade.points_awarded
        # bulk_update ไม่ตั้ง updated_at ให้เอง (auto_now ทำงานเฉพาะ save()) จึงตั้งเอง
        answer.updated_at = now
        total += grade.points_awarded
    Answer.objects.bulk_update(answers, ["is_correct", "points_awarded", "updated_at"])
    return total
