"""
test ตัวตรวจคะแนนอัตโนมัติ (ขั้น 5.4 ข — assessments/grading.py) โดยไม่ผ่าน API
กติกา: docs/database.md (matching = points × คู่ถูก ÷ คู่ทั้งหมด) + docs/decisions/block-5.md
ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
"""

from decimal import Decimal

import pytest

from academics.models import Course
from accounts.models import User
from assessments.grading import (
    RESULT_CORRECT,
    RESULT_PARTIAL,
    RESULT_UNANSWERED,
    RESULT_WRONG,
    grade_attempt,
    grade_question,
    result_label,
)
from assessments.models import Answer, Choice, MatchingPair, Question
from assessments.tests.conftest import make_attempt, make_question, make_quiz

pytestmark = pytest.mark.django_db


@pytest.fixture
def quiz(course: Course):
    return make_quiz(course)


def mcq(quiz, points: str = "2") -> Question:
    """ปรนัย 3 ตัวเลือก (ตัวที่ 2 ถูก)"""
    question = make_question(quiz, points=points)
    for order, (text, correct) in enumerate([("34", False), ("7", True), ("error", False)], 1):
        Choice.objects.create(question=question, order=order, text=text, is_correct=correct)
    return question


def matching(quiz, points: str = "3") -> Question:
    """จับคู่ 3 คู่ (คำตอบ "int" ซ้ำ 2 คู่) + ตัวหลอก "list" """
    question = make_question(quiz, points=points, question_type=Question.Type.MATCHING)
    rows = [("5", "int", False), ("10", "int", False), ("'5'", "str", False), ("", "list", True)]
    for order, (left, right, distractor) in enumerate(rows, 1):
        MatchingPair.objects.create(
            question=question,
            order=order,
            left_text=left,
            right_text=right,
            is_distractor=distractor,
        )
    return question


def pair_ids(question: Question) -> list[str]:
    return [
        str(pk)
        for pk in question.pairs.filter(is_distractor=False)
        .order_by("order")
        .values_list("pk", flat=True)
    ]


# ---------- ปรนัย / ถูก-ผิด ----------


def test_mcq_correct_gets_full_points(quiz) -> None:
    question = mcq(quiz)
    grade = grade_question(question, {"choice": question.choices.get(text="7").pk})
    assert grade.is_correct is True
    assert grade.points_awarded == Decimal("2.00")
    assert result_label(grade) == RESULT_CORRECT


def test_mcq_wrong_gets_zero(quiz) -> None:
    question = mcq(quiz)
    grade = grade_question(question, {"choice": question.choices.get(text="34").pk})
    assert grade.is_correct is False
    assert grade.points_awarded == 0
    assert result_label(grade) == RESULT_WRONG


def test_zero_point_question_still_says_correct(quiz) -> None:
    """คฏ2: ข้อ 0 คะแนนบอกถูก / ผิดได้ แต่ไม่ได้คะแนน"""
    question = mcq(quiz, points="0")
    grade = grade_question(question, {"choice": question.choices.get(text="7").pk})
    assert grade.is_correct is True
    assert grade.points_awarded == 0


# ---------- จับคู่ ----------


def test_matching_all_pairs_right(quiz) -> None:
    """คำตอบซ้ำ: เลือก int ทั้ง 2 คู่ = ถูกทั้งคู่"""
    question = matching(quiz)
    first, second, third = pair_ids(question)
    grade = grade_question(question, {"pairs": {first: "int", second: "int", third: "str"}})
    assert grade.is_correct is True
    assert grade.points_awarded == Decimal("3.00")
    assert grade.pair_results == {first: True, second: True, third: True}


def test_matching_partial_credit(quiz) -> None:
    """3 คะแนน 3 คู่ ถูก 2 → 2.00 ป้ายถูกบางส่วน ; เลือกตัวหลอก = ผิดคู่นั้น (ไม่ติดลบ)"""
    question = matching(quiz)
    first, second, third = pair_ids(question)
    grade = grade_question(question, {"pairs": {first: "int", second: "int", third: "list"}})
    assert grade.is_correct is False
    assert grade.points_awarded == Decimal("2.00")
    assert grade.pair_results[third] is False
    assert result_label(grade) == RESULT_PARTIAL


def test_matching_unanswered_pairs_count_as_wrong(quiz) -> None:
    question = matching(quiz)
    first, _, _ = pair_ids(question)
    grade = grade_question(question, {"pairs": {first: "int"}})
    assert grade.points_awarded == Decimal("1.00")


def test_matching_rounds_half_up_per_question(quiz) -> None:
    """2 คะแนน 3 คู่ ถูก 1 → 0.666… → 0.67 ; ถูก 2 → 1.333… → 1.33"""
    question = matching(quiz, points="2")
    first, second, _ = pair_ids(question)
    assert grade_question(question, {"pairs": {first: "int"}}).points_awarded == Decimal("0.67")
    both = grade_question(question, {"pairs": {first: "int", second: "int"}})
    assert both.points_awarded == Decimal("1.33")


def test_matching_is_case_sensitive(quiz) -> None:
    """ตัวพิมพ์เล็ก / ใหญ่นับว่าต่างกัน (block-5.md "จับคู่ — คำตอบซ้ำ") ; ช่องว่างหัวท้ายไม่นับ"""
    question = matching(quiz)
    first, second, _ = pair_ids(question)
    grade = grade_question(question, {"pairs": {first: "Int", second: " int "}})
    assert grade.pair_results[first] is False
    assert grade.pair_results[second] is True


def test_matching_all_wrong_is_wrong_not_partial(quiz) -> None:
    question = matching(quiz)
    first, second, third = pair_ids(question)
    grade = grade_question(question, {"pairs": {first: "str", second: "list", third: "int"}})
    assert grade.points_awarded == 0
    assert result_label(grade) == RESULT_WRONG


def test_unanswered_label() -> None:
    assert result_label(None) == RESULT_UNANSWERED


# ---------- ทั้งการทำ ----------


def test_grade_attempt_saves_each_answer_and_returns_total(quiz, student: User) -> None:
    """บันทึก is_correct / points_awarded ทุกคำตอบ ; ข้อที่ไม่ตอบไม่สร้างแถว ; คืนคะแนนรวม"""
    first = mcq(quiz)
    second = matching(quiz)
    mcq(quiz)  # ข้อที่ 3 ไม่ตอบ
    attempt = make_attempt(quiz, student)
    a, b, _ = pair_ids(second)
    Answer.objects.create(
        attempt=attempt, question=first, response={"choice": first.choices.get(text="7").pk}
    )
    Answer.objects.create(
        attempt=attempt, question=second, response={"pairs": {a: "int", b: "str"}}
    )
    assert grade_attempt(attempt) == Decimal("3.00")  # 2 + 1
    assert Answer.objects.count() == 2
    saved = Answer.objects.get(question=second)
    assert saved.is_correct is False
    assert saved.points_awarded == Decimal("1.00")
