"""
test API ส่ง + ผล ฝั่งผู้เรียน (ขั้น 5.4 ข) — อ้างอิง docs/api.md §12 และ docs/decisions/block-5.md
(ขฝ1 ผลออกทันที / ขป1 + ขฮ1 ปิดสวิตช์ = คะแนนรวมอย่างเดียว / ขอ1 เปิดสวิตช์ = ผลรายข้อ / ขถ1 ไม่บอกเฉลย)
ใช้ตัวช่วยชุดเดียวกับ test_attempt_api.py ; ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
"""

from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import enroll, make_user
from accounts.models import User
from assessments.models import Question, QuizAttempt
from assessments.tests.conftest import quizzes_url
from assessments.tests.test_attempt_api import (
    answer_url,
    attempt_url,
    expire,
    published_quiz,
    start,
)
from content.tests.conftest import client_for

pytestmark = pytest.mark.django_db


def submit_url(course: Course, attempt_id: int) -> str:
    return attempt_url(course, attempt_id, "submit/")


def answer_all_right(client: APIClient, course: Course, quiz, attempt_id: int) -> None:
    """ตอบถูกทุกข้อ: ปรนัยเลือก "7" ; จับคู่เลือก int ทั้ง 2 คู่ (คำตอบซ้ำ)"""
    mcq = Question.objects.get(quiz=quiz, question_type=Question.Type.MCQ)
    client.put(
        answer_url(course, attempt_id, mcq),
        {"response": {"choice": mcq.choices.get(text="7").pk}},
        format="json",
    )
    matching = Question.objects.get(quiz=quiz, question_type=Question.Type.MATCHING)
    pairs = {str(pair.pk): "int" for pair in matching.pairs.filter(is_distractor=False)}
    client.put(
        answer_url(course, attempt_id, matching), {"response": {"pairs": pairs}}, format="json"
    )


# ---------- ส่ง + ตรวจ ----------


def test_submit_grades_immediately(student_client: APIClient, open_course: Course) -> None:
    """ขฝ1: ส่งแล้วได้คะแนนทันที ; status = submitted ; graded_at = เวลาส่ง (คฒ1)"""
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    answer_all_right(student_client, open_course, quiz, data["id"])
    response = student_client.post(submit_url(open_course, data["id"]))
    assert response.status_code == 200
    assert response.data["status"] == "submitted"
    assert response.data["score"] == "3.00"
    assert response.data["total_points"] == "3.00"
    attempt = QuizAttempt.objects.get()
    assert attempt.graded_at == attempt.submitted_at
    assert attempt.score == Decimal("3.00")


def test_submit_with_unanswered_questions_scores_zero_for_them(
    student_client: APIClient, open_course: Course
) -> None:
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    response = student_client.post(submit_url(open_course, data["id"]))
    assert response.data["score"] == "0.00"


def test_submit_twice_returns_same_result(student_client: APIClient, open_course: Course) -> None:
    """ส่งซ้ำ (เน็ตกระตุก / อีกแท็บ) = 200 ผลเดิม ไม่ตรวจใหม่ ไม่ error"""
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    first = student_client.post(submit_url(open_course, data["id"]))
    second = student_client.post(submit_url(open_course, data["id"]))
    assert second.status_code == 200
    assert second.data["submitted_at"] == first.data["submitted_at"]


def test_submit_after_time_is_over_becomes_auto_submitted(
    student_client: APIClient, open_course: Course
) -> None:
    """กดส่งหลังเลยเวลา → auto_submitted (เวลาส่ง = due_at) และยังได้คะแนนจากคำตอบที่บันทึกไว้"""
    quiz = published_quiz(open_course, time_limit_minutes=10)
    data = start(student_client, open_course, quiz)
    answer_all_right(student_client, open_course, quiz, data["id"])
    expire(data["id"])
    response = student_client.post(submit_url(open_course, data["id"]))
    assert response.status_code == 200
    assert response.data["status"] == "auto_submitted"
    assert response.data["score"] == "3.00"
    attempt = QuizAttempt.objects.get()
    assert attempt.submitted_at == attempt.due_at


def test_lazy_close_also_grades(student_client: APIClient, open_course: Course) -> None:
    """การทำที่หมดเวลาแล้วถูกปิดตอนเปิดรายการ (lazy) ได้คะแนนด้วย → best_score มีค่า"""
    quiz = published_quiz(open_course, time_limit_minutes=10)
    data = start(student_client, open_course, quiz)
    answer_all_right(student_client, open_course, quiz, data["id"])
    expire(data["id"])
    row = student_client.get(quizzes_url(open_course)).data[0]
    assert row["best_score"] == "3.00"
    assert QuizAttempt.objects.get().graded_at is not None


def test_saving_after_submit_is_refused(student_client: APIClient, open_course: Course) -> None:
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    student_client.post(submit_url(open_course, data["id"]))
    mcq = Question.objects.get(quiz=quiz, question_type=Question.Type.MCQ)
    response = student_client.put(
        answer_url(open_course, data["id"], mcq),
        {"response": {"choice": mcq.choices.first().pk}},
        format="json",
    )
    assert response.status_code == 409
    assert response.data["code"] == "quiz_attempt_submitted"


def test_best_score_is_highest_attempt(student_client: APIClient, open_course: Course) -> None:
    """ทำหลายครั้ง: คะแนนที่นับ = ครั้งที่ได้สูงสุด (ไม่ใช่ครั้งล่าสุด)"""
    quiz = published_quiz(open_course, max_attempts=2)
    first = start(student_client, open_course, quiz)
    answer_all_right(student_client, open_course, quiz, first["id"])
    student_client.post(submit_url(open_course, first["id"]))
    second = start(student_client, open_course, quiz)
    student_client.post(submit_url(open_course, second["id"]))
    row = student_client.get(quizzes_url(open_course)).data[0]
    assert row["best_score"] == "3.00"
    assert row["state"] == "done"


# ---------- ผล ----------


def test_results_hidden_when_switch_off(student_client: APIClient, open_course: Course) -> None:
    """ขป1: ปิดสวิตช์ → คะแนนรวมอย่างเดียว ไม่มีโจทย์ / คำตอบ / ผลรายข้อ"""
    quiz = published_quiz(open_course, show_question_results=False)
    data = start(student_client, open_course, quiz)
    answer_all_right(student_client, open_course, quiz, data["id"])
    student_client.post(submit_url(open_course, data["id"]))
    response = student_client.get(attempt_url(open_course, data["id"]))
    assert response.data["score"] == "3.00"
    assert response.data["questions"] == []
    assert response.data["answers"] == {}
    assert response.data["results"] == {}


def test_results_per_question_when_switch_on(
    student_client: APIClient, open_course: Course
) -> None:
    """ขอ1: เปิดสวิตช์ → โจทย์ลำดับเดิม + คำตอบของฉัน + ผลรายข้อ (จับคู่ถูกบางส่วน + ผลรายคู่)"""
    quiz = published_quiz(open_course, show_question_results=True)
    data = start(student_client, open_course, quiz)
    mcq = Question.objects.get(quiz=quiz, question_type=Question.Type.MCQ)
    matching = Question.objects.get(quiz=quiz, question_type=Question.Type.MATCHING)
    first, second = matching.pairs.filter(is_distractor=False).order_by("order")
    student_client.put(
        answer_url(open_course, data["id"], matching),
        {"response": {"pairs": {str(first.pk): "int", str(second.pk): "list"}}},
        format="json",
    )
    response = student_client.post(submit_url(open_course, data["id"]))
    assert [q["id"] for q in response.data["questions"]] == [q["id"] for q in data["questions"]]
    results = response.data["results"]
    assert results[str(mcq.pk)] == {
        "result": "unanswered",
        "points_awarded": "0.00",
        "pair_results": None,
    }
    assert results[str(matching.pk)]["result"] == "partial"
    assert results[str(matching.pk)]["points_awarded"] == "0.50"
    assert results[str(matching.pk)]["pair_results"] == {str(first.pk): True, str(second.pk): False}
    assert response.data["answers"][str(matching.pk)]["pairs"][str(second.pk)] == "list"


def test_results_never_leak_correct_answers(student_client: APIClient, open_course: Course) -> None:
    """ขถ1: หน้าผลไม่มีเฉลย — ไม่มี is_correct ของตัวเลือก / ฝั่งขวาที่ถูก / ตัวหลอก"""
    quiz = published_quiz(open_course, show_question_results=True)
    data = start(student_client, open_course, quiz)
    response = student_client.post(submit_url(open_course, data["id"]))
    text = str(response.data["questions"])
    for secret in ("is_correct", "right_text", "is_distractor"):
        assert secret not in text


def test_history_shows_scores(student_client: APIClient, open_course: Course) -> None:
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    answer_all_right(student_client, open_course, quiz, data["id"])
    student_client.post(submit_url(open_course, data["id"]))
    detail = student_client.get(quizzes_url(open_course, f"{quiz.pk}/"))
    assert detail.data["attempts"][0]["score"] == "3.00"
    assert detail.data["attempts"][0]["graded_at"] is not None


# ---------- สิทธิ์ ----------


def test_cannot_submit_someone_elses_attempt(
    student_client: APIClient, open_course: Course
) -> None:
    quiz = published_quiz(open_course)
    other = make_user("s670510500@example.com", User.Role.STUDENT)
    enroll(open_course, other)
    data = start(client_for(other), open_course, quiz)
    assert student_client.post(submit_url(open_course, data["id"])).status_code == 404
    assert QuizAttempt.objects.get().status == "in_progress"
    assert QuizAttempt.objects.get().submitted_at is None
