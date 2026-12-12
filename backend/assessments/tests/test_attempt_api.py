"""
test API การทำแบบทดสอบฝั่งผู้เรียน (ขั้น 5.4 ก) — รายการ / ก่อนเริ่ม / เริ่มทำ / ดูการทำ / บันทึกคำตอบ /
หมดเวลาแบบ lazy ; อ้างอิง docs/api.md §12 และ docs/decisions/block-5.md
เวลา: เลื่อนนาฬิกาด้วยการแก้ due_at / available_* ของแถวตรง ๆ (ไม่เพิ่มไลบรารีหยุดเวลา)
ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
"""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import enroll, make_user
from accounts.models import User
from assessments.models import Answer, Choice, MatchingPair, Question, Quiz, QuizAttempt
from assessments.tests.conftest import make_attempt, make_question, make_quiz, quizzes_url
from content.tests.conftest import client_for

pytestmark = pytest.mark.django_db


# ---------- ตัวช่วย ----------


@pytest.fixture
def open_course(course: Course, student: User) -> Course:
    """วิชาที่เผยแพร่แล้ว + student กำลังเรียน"""
    course.is_published = True
    course.save()
    enroll(course, student)
    return course


def add_mcq(quiz: Quiz, points: str = "2") -> Question:
    """ข้อปรนัย 3 ตัวเลือก (ตัวที่ 2 ถูก)"""
    question = make_question(quiz, points=points, text="`print(3 + 4)` พิมพ์อะไร")
    for order, (text, correct) in enumerate([("34", False), ("7", True), ("error", False)], 1):
        Choice.objects.create(question=question, order=order, text=text, is_correct=correct)
    return question


def add_matching(quiz: Quiz) -> Question:
    """ข้อจับคู่ 2 คู่ (คำตอบซ้ำ "int") + ตัวหลอก "list" """
    question = make_question(quiz, question_type=Question.Type.MATCHING, text="จับคู่ชนิดข้อมูล")
    rows = [("5", "int", False), ("10", " int ", False), ("", "list", True)]
    for order, (left, right, distractor) in enumerate(rows, 1):
        MatchingPair.objects.create(
            question=question,
            order=order,
            left_text=left,
            right_text=right,
            is_distractor=distractor,
        )
    return question


def published_quiz(course: Course, **fields) -> Quiz:
    quiz = make_quiz(course, is_published=True, published_at=timezone.now(), **fields)
    add_mcq(quiz)
    add_matching(quiz)
    return quiz


def attempts_url(course: Course, quiz: Quiz) -> str:
    return quizzes_url(course, f"{quiz.pk}/attempts/")


def attempt_url(course: Course, attempt_id: int, action: str = "") -> str:
    return f"/api/v1/courses/{course.pk}/attempts/{attempt_id}/{action}"


def answer_url(course: Course, attempt_id: int, question: Question) -> str:
    return attempt_url(course, attempt_id, f"answers/{question.pk}/")


def start(client: APIClient, course: Course, quiz: Quiz) -> dict:
    response = client.post(attempts_url(course, quiz), format="json")
    assert response.status_code == 201, response.data
    return response.data


def expire(attempt_id: int) -> None:
    """เลื่อนนาฬิกา: ทำให้ due_at ของการทำนี้ผ่านไปแล้ว"""
    QuizAttempt.objects.filter(pk=attempt_id).update(due_at=timezone.now() - timedelta(seconds=1))


# ---------- รายการ / ก่อนเริ่ม ----------


def test_student_list_shows_only_published_quizzes_with_my_state(
    student_client: APIClient, open_course: Course
) -> None:
    """ผู้เรียนเห็นเฉพาะแบบทดสอบที่เผยแพร่ + สถานะของตัวเอง ; ไม่มีข้อมูลของผู้สอน (student_count ฯลฯ)"""
    quiz = published_quiz(open_course, max_attempts=2)
    make_quiz(open_course, title="ฉบับร่าง")
    response = student_client.get(quizzes_url(open_course))
    assert response.status_code == 200
    assert [row["id"] for row in response.data] == [quiz.pk]
    row = response.data[0]
    assert row["state"] == "available"
    assert row["attempt_count"] == 0
    assert row["attempts_left"] == 2
    assert row["question_count"] == 2
    assert row["total_points"] == "3.00"
    assert row["best_score"] is None
    assert row["in_progress_attempt"] is None
    assert "student_count" not in row and "questions" not in row


@pytest.mark.parametrize(
    ("fields", "state"),
    [
        ({"available_from": timezone.now() + timedelta(days=1)}, "not_yet_open"),
        ({"available_until": timezone.now() - timedelta(minutes=1)}, "closed"),
    ],
)
def test_state_follows_open_window(
    student_client: APIClient, open_course: Course, fields: dict, state: str
) -> None:
    published_quiz(open_course, **fields)
    assert student_client.get(quizzes_url(open_course)).data[0]["state"] == state


def test_state_done_when_attempts_used_up(
    student_client: APIClient, open_course: Course, student: User
) -> None:
    quiz = published_quiz(open_course, max_attempts=1)
    make_attempt(quiz, student, status="submitted", submitted_at=timezone.now(), score="2")
    row = student_client.get(quizzes_url(open_course)).data[0]
    assert row["state"] == "done"
    assert row["attempts_left"] == 0
    assert row["best_score"] == "2.00"


def test_closed_course_quizzes_are_closed(student_client: APIClient, open_course: Course) -> None:
    """วิชาที่ปิดแล้ว: ผู้เรียนยังดูรายการได้ แต่ทุกชุดเป็น closed (เริ่มใหม่ไม่ได้)"""
    quiz = published_quiz(open_course)
    Course.objects.filter(pk=open_course.pk).update(is_closed=True)
    assert student_client.get(quizzes_url(open_course)).data[0]["state"] == "closed"
    response = student_client.post(attempts_url(open_course, quiz), format="json")
    assert response.status_code == 409
    assert response.data["code"] == "quiz_closed"


def test_detail_has_history_but_no_questions(
    student_client: APIClient, open_course: Course, student: User
) -> None:
    """หน้าก่อนเริ่ม: ข้อมูลแบบทดสอบ + ประวัติของฉัน (ล่าสุดก่อน) ; ไม่มีโจทย์ / ลิงก์สื่อ"""
    quiz = published_quiz(open_course)
    make_attempt(quiz, student, 1, status="submitted", submitted_at=timezone.now())
    make_attempt(quiz, student, 2, status="submitted", submitted_at=timezone.now())
    response = student_client.get(quizzes_url(open_course, f"{quiz.pk}/"))
    assert response.status_code == 200
    assert [row["attempt_number"] for row in response.data["attempts"]] == [2, 1]
    assert "questions" not in response.data


def test_unpublished_quiz_is_hidden_unless_already_attempted(
    student_client: APIClient, open_course: Course, student: User
) -> None:
    """ยกเลิกเผยแพร่แล้ว: คนที่ยังไม่เคยทำ = ไม่พบ ; คนที่เคยทำยังเห็น (ดูผล / ทำต่อ)"""
    quiz = published_quiz(open_course)
    Quiz.objects.filter(pk=quiz.pk).update(is_published=False)
    assert student_client.get(quizzes_url(open_course, f"{quiz.pk}/")).status_code == 404
    assert student_client.get(quizzes_url(open_course)).data == []
    make_attempt(quiz, student)
    assert student_client.get(quizzes_url(open_course, f"{quiz.pk}/")).status_code == 200
    assert student_client.get(quizzes_url(open_course)).data[0]["state"] == "in_progress"


# ---------- เริ่มทำ ----------


def test_start_creates_attempt_with_due_time_and_layout(
    student_client: APIClient, open_course: Course
) -> None:
    """เริ่มทำ: due_at = เริ่ม + เวลาทำ ; โจทย์ครบทุกข้อ ; ข้อจับคู่ได้ฝั่งขวาไม่ซ้ำ (รวมตัวหลอก)"""
    quiz = published_quiz(open_course, time_limit_minutes=30)
    data = start(student_client, open_course, quiz)
    attempt = QuizAttempt.objects.get()
    assert data["attempt_number"] == 1
    assert data["status"] == "in_progress"
    assert attempt.due_at - attempt.started_at == timedelta(minutes=30)
    assert data["server_now"]
    assert len(data["questions"]) == 2
    matching = next(q for q in data["questions"] if q["question_type"] == "matching")
    assert sorted(matching["options"]) == ["int", "list"]
    assert [pair["left_text"] for pair in matching["pairs"]] == ["5", "10"]


def test_due_time_is_capped_by_quiz_close_time(
    student_client: APIClient, open_course: Course
) -> None:
    """เวลาปิดมาก่อนเวลาทำครบ → due_at = เวลาปิด"""
    closes = timezone.now() + timedelta(minutes=10)
    quiz = published_quiz(open_course, time_limit_minutes=60, available_until=closes)
    start(student_client, open_course, quiz)
    assert QuizAttempt.objects.get().due_at == closes


def test_no_time_limit_and_no_close_time_means_no_due(
    student_client: APIClient, open_course: Course
) -> None:
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    assert data["due_at"] is None


def test_payload_never_leaks_answers(student_client: APIClient, open_course: Course) -> None:
    """ไม่มีเฉลยในข้อมูลที่ผู้เรียนได้: ไม่มี is_correct / right_text / is_distractor"""
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    text = str(data)
    for secret in ("is_correct", "right_text", "is_distractor"):
        assert secret not in text


def test_start_again_returns_the_attempt_in_progress(
    student_client: APIClient, open_course: Course
) -> None:
    """มีการทำค้างอยู่ → ได้การทำเดิม (200) ไม่สร้างใหม่ — กันเปิด 2 แท็บ"""
    quiz = published_quiz(open_course)
    first = start(student_client, open_course, quiz)
    again = student_client.post(attempts_url(open_course, quiz), format="json")
    assert again.status_code == 200
    assert again.data["id"] == first["id"]
    assert QuizAttempt.objects.count() == 1


def test_layout_stays_the_same_across_requests(
    student_client: APIClient, open_course: Course
) -> None:
    """ลำดับที่สุ่มไว้คงที่ตลอดการทำ (ปิดหน้าแล้วกลับมาเห็นลำดับเดิม)"""
    quiz = published_quiz(open_course, shuffle_questions=True, shuffle_choices=True)
    first = start(student_client, open_course, quiz)
    again = student_client.get(attempt_url(open_course, first["id"]))
    assert again.data["questions"] == first["questions"]


def test_true_false_keeps_true_first_even_when_shuffling(
    student_client: APIClient, open_course: Course
) -> None:
    quiz = make_quiz(
        open_course, is_published=True, published_at=timezone.now(), shuffle_choices=True
    )
    question = make_question(quiz, question_type=Question.Type.TRUE_FALSE)
    Choice.objects.create(question=question, order=1, text="ถูก", is_correct=True)
    Choice.objects.create(question=question, order=2, text="ผิด")
    for _ in range(5):
        QuizAttempt.objects.all().delete()
        data = start(student_client, open_course, quiz)
        assert [c["text"] for c in data["questions"][0]["choices"]] == ["ถูก", "ผิด"]


@pytest.mark.parametrize(
    ("fields", "code"),
    [
        ({"available_from": timezone.now() + timedelta(days=1)}, "quiz_not_open"),
        ({"available_until": timezone.now() - timedelta(minutes=1)}, "quiz_closed"),
    ],
)
def test_start_outside_window_is_refused(
    student_client: APIClient, open_course: Course, fields: dict, code: str
) -> None:
    quiz = published_quiz(open_course, **fields)
    response = student_client.post(attempts_url(open_course, quiz), format="json")
    assert response.status_code == 409
    assert response.data["code"] == code
    assert not QuizAttempt.objects.exists()


def test_start_after_using_all_attempts_is_refused(
    student_client: APIClient, open_course: Course, student: User
) -> None:
    quiz = published_quiz(open_course, max_attempts=1)
    make_attempt(quiz, student, status="submitted", submitted_at=timezone.now())
    response = student_client.post(attempts_url(open_course, quiz), format="json")
    assert response.status_code == 409
    assert response.data["code"] == "quiz_no_attempts_left"


def test_second_attempt_gets_next_number(
    student_client: APIClient, open_course: Course, student: User
) -> None:
    quiz = published_quiz(open_course, max_attempts=3)
    make_attempt(quiz, student, status="submitted", submitted_at=timezone.now())
    assert start(student_client, open_course, quiz)["attempt_number"] == 2


def test_quiz_without_questions_cannot_start(
    student_client: APIClient, open_course: Course
) -> None:
    quiz = make_quiz(open_course, is_published=True, published_at=timezone.now())
    response = student_client.post(attempts_url(open_course, quiz), format="json")
    assert response.status_code == 409
    assert response.data["code"] == "quiz_empty"


def test_unpublished_quiz_cannot_start_but_attempt_in_progress_continues(
    student_client: APIClient, open_course: Course
) -> None:
    """ผู้สอนยกเลิกเผยแพร่ระหว่างที่มีคนทำ: คนที่ค้างอยู่ทำต่อได้ ; คนใหม่เริ่มไม่ได้ (ไม่พบ)"""
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    Quiz.objects.filter(pk=quiz.pk).update(is_published=False)
    question = Question.objects.get(quiz=quiz, question_type=Question.Type.MCQ)
    choice = question.choices.get(text="7")
    response = student_client.put(
        answer_url(open_course, data["id"], question),
        {"response": {"choice": choice.pk}},
        format="json",
    )
    assert response.status_code == 200
    newcomer = make_user("s670510200@example.com", User.Role.STUDENT)
    enroll(open_course, newcomer)
    assert (
        client_for(newcomer).post(attempts_url(open_course, quiz), format="json").status_code == 404
    )


# ---------- บันทึกคำตอบ ----------


def test_save_answer_overwrites_and_shows_in_attempt(
    student_client: APIClient, open_course: Course
) -> None:
    """บันทึกซ้ำ = เขียนทับ ; เปิดการทำอีกครั้งเห็นคำตอบล่าสุด"""
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    question = Question.objects.get(quiz=quiz, question_type=Question.Type.MCQ)
    first, second = question.choices.order_by("order")[:2]
    url = answer_url(open_course, data["id"], question)
    assert (
        student_client.put(url, {"response": {"choice": first.pk}}, format="json").status_code
        == 200
    )
    response = student_client.put(url, {"response": {"choice": second.pk}}, format="json")
    assert response.data == {"question": question.pk, "response": {"choice": second.pk}}
    assert Answer.objects.count() == 1
    detail = student_client.get(attempt_url(open_course, data["id"]))
    assert detail.data["answers"] == {str(question.pk): {"choice": second.pk}}


def test_empty_response_removes_answer(student_client: APIClient, open_course: Course) -> None:
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    question = Question.objects.get(quiz=quiz, question_type=Question.Type.MCQ)
    url = answer_url(open_course, data["id"], question)
    student_client.put(url, {"response": {"choice": question.choices.first().pk}}, format="json")
    response = student_client.put(url, {"response": None}, format="json")
    assert response.status_code == 200
    assert response.data["response"] is None
    assert not Answer.objects.exists()


def test_matching_answer_accepts_partial_pairs_from_options(
    student_client: APIClient, open_course: Course
) -> None:
    """ข้อจับคู่: ตอบบางคู่ได้ ; ค่าที่เลือกต้องอยู่ในรายการฝั่งขวาที่ผู้เรียนเห็น"""
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    question = Question.objects.get(quiz=quiz, question_type=Question.Type.MATCHING)
    first = question.pairs.get(left_text="5")
    url = answer_url(open_course, data["id"], question)
    ok = student_client.put(url, {"response": {"pairs": {str(first.pk): "int"}}}, format="json")
    assert ok.status_code == 200
    bad = student_client.put(url, {"response": {"pairs": {str(first.pk): "dict"}}}, format="json")
    assert bad.status_code == 400
    assert bad.data["fields"] == {"response": ["invalid"]}


@pytest.mark.parametrize(
    "response",
    [{"choice": "7"}, {"choice": True}, {"choice": 999999}, {"pairs": {}}, ["x"], "x"],
)
def test_invalid_mcq_answer_is_rejected(
    student_client: APIClient, open_course: Course, response
) -> None:
    """ปรนัย: ต้องเป็นรหัสตัวเลือกของข้อนี้ (ตัวเลข) — รูปแบบอื่นได้ 400 และไม่บันทึก"""
    quiz = published_quiz(open_course)
    data = start(student_client, open_course, quiz)
    question = Question.objects.get(quiz=quiz, question_type=Question.Type.MCQ)
    result = student_client.put(
        answer_url(open_course, data["id"], question), {"response": response}, format="json"
    )
    assert result.status_code == 400
    assert not Answer.objects.exists()


def test_choice_of_another_question_is_rejected(
    student_client: APIClient, open_course: Course
) -> None:
    quiz = published_quiz(open_course)
    other = add_mcq(quiz)
    data = start(student_client, open_course, quiz)
    question = Question.objects.filter(quiz=quiz, question_type=Question.Type.MCQ).first()
    response = student_client.put(
        answer_url(open_course, data["id"], question),
        {"response": {"choice": other.choices.first().pk}},
        format="json",
    )
    assert response.status_code == 400


def test_question_of_another_quiz_is_not_found(
    student_client: APIClient, open_course: Course
) -> None:
    quiz = published_quiz(open_course)
    other = add_mcq(
        make_quiz(open_course, title="อีกชุด", is_published=True, published_at=timezone.now())
    )
    data = start(student_client, open_course, quiz)
    response = student_client.put(
        answer_url(open_course, data["id"], other),
        {"response": {"choice": other.choices.first().pk}},
        format="json",
    )
    assert response.status_code == 404


# ---------- หมดเวลา (lazy) ----------


def test_saving_after_time_is_over_closes_attempt(
    student_client: APIClient, open_course: Course
) -> None:
    """บันทึกหลังหมดเวลา → 409 quiz_time_over และการทำถูกปิดเป็น auto_submitted (เวลาส่ง = due_at)"""
    quiz = published_quiz(open_course, time_limit_minutes=10)
    data = start(student_client, open_course, quiz)
    expire(data["id"])
    question = Question.objects.get(quiz=quiz, question_type=Question.Type.MCQ)
    response = student_client.put(
        answer_url(open_course, data["id"], question),
        {"response": {"choice": question.choices.first().pk}},
        format="json",
    )
    assert response.status_code == 409
    assert response.data["code"] == "quiz_time_over"
    attempt = QuizAttempt.objects.get()
    assert attempt.status == "auto_submitted"
    assert attempt.submitted_at == attempt.due_at
    assert not Answer.objects.exists()


def test_opening_list_closes_overdue_attempt(
    student_client: APIClient, open_course: Course
) -> None:
    """แค่เปิดรายการแบบทดสอบ การทำที่เลยเวลาก็ถูกปิดให้ (ไม่มีงานเบื้องหลัง)"""
    quiz = published_quiz(open_course, time_limit_minutes=10, max_attempts=1)
    data = start(student_client, open_course, quiz)
    expire(data["id"])
    row = student_client.get(quizzes_url(open_course)).data[0]
    assert row["state"] == "done"
    assert row["in_progress_attempt"] is None
    assert QuizAttempt.objects.get().status == "auto_submitted"


def test_opening_attempt_after_time_is_over_shows_it_closed(
    student_client: APIClient, open_course: Course
) -> None:
    """เปิดการทำที่เลยเวลา → ได้สถานะ auto_submitted ไม่มีโจทย์ให้ทำต่อ"""
    quiz = published_quiz(open_course, time_limit_minutes=10)
    data = start(student_client, open_course, quiz)
    expire(data["id"])
    response = student_client.get(attempt_url(open_course, data["id"]))
    assert response.data["status"] == "auto_submitted"
    assert response.data["questions"] == []


def test_start_after_overdue_attempt_creates_new_one(
    student_client: APIClient, open_course: Course
) -> None:
    """การทำเก่าเลยเวลา → ปิดให้ก่อน แล้วเริ่มครั้งใหม่ได้ (ถ้ายังเหลือครั้ง)"""
    quiz = published_quiz(open_course, time_limit_minutes=10, max_attempts=2)
    first = start(student_client, open_course, quiz)
    expire(first["id"])
    second = start(student_client, open_course, quiz)
    assert second["attempt_number"] == 2
    assert QuizAttempt.objects.get(pk=first["id"]).status == "auto_submitted"


# ---------- สิทธิ์ ----------


def test_other_students_attempt_is_not_found(
    student_client: APIClient, open_course: Course
) -> None:
    """การทำของคนอื่น: ดู / บันทึกคำตอบ ได้ 404"""
    quiz = published_quiz(open_course)
    other = make_user("s670510300@example.com", User.Role.STUDENT)
    enroll(open_course, other)
    data = start(client_for(other), open_course, quiz)
    question = Question.objects.get(quiz=quiz, question_type=Question.Type.MCQ)
    assert student_client.get(attempt_url(open_course, data["id"])).status_code == 404
    response = student_client.put(
        answer_url(open_course, data["id"], question),
        {"response": {"choice": question.choices.first().pk}},
        format="json",
    )
    assert response.status_code == 404


def test_not_enrolled_student_gets_not_found(open_course: Course) -> None:
    quiz = published_quiz(open_course)
    outsider = client_for(make_user("s670510400@example.com", User.Role.STUDENT))
    assert outsider.get(quizzes_url(open_course)).status_code == 404
    assert outsider.post(attempts_url(open_course, quiz), format="json").status_code == 404


def test_teacher_cannot_start_attempt(teacher_client: APIClient, open_course: Course) -> None:
    """ผู้สอน / ผู้ดูแลระบบไม่ใช่ผู้เรียนของวิชา → เริ่มทำไม่ได้ (ไม่พบ)"""
    quiz = published_quiz(open_course)
    assert teacher_client.post(attempts_url(open_course, quiz), format="json").status_code == 404
