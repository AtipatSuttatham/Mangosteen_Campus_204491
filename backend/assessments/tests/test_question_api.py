"""
test API คำถามของผู้สอน (ขั้น 5.3 ข) — ปรนัย / ถูก-ผิด / จับคู่ แบบ JSON (ไม่มีรูป)
กติกาจาก docs/decisions/block-5.md (คฎ2: ปรนัย 2–6 ตัวเลือก, กติกาจับคู่, คฏ2) และ docs/api.md §11.4
"""

from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Course
from accounts.models import User
from assessments.models import Choice, MatchingPair, Question
from assessments.tests.conftest import (
    make_attempt,
    make_course,
    make_question,
    make_quiz,
    matching_payload,
    mcq_payload,
    questions_url,
    quizzes_url,
)

pytestmark = pytest.mark.django_db


def create_url(course: Course, quiz) -> str:
    return quizzes_url(course, f"{quiz.pk}/questions/")


# ---------- เพิ่ม ----------


def test_create_mcq_appends_with_choices_in_order(
    teacher_client: APIClient, course: Course
) -> None:
    quiz = make_quiz(course)
    make_question(quiz, order=0)

    response = teacher_client.post(create_url(course, quiz), mcq_payload())

    assert response.status_code == 201
    assert (response.data["question_type"], response.data["order"]) == ("mcq", 1)
    assert response.data["points"] == "2.00"
    assert [(c["text"], c["is_correct"], c["order"]) for c in response.data["choices"]] == [
        ("34", False, 0),
        ("7", True, 1),
        ("3 + 4", False, 2),
        ("error", False, 3),
    ]


def test_create_defaults_points_to_one_and_allows_zero(
    teacher_client: APIClient, course: Course
) -> None:
    """ไม่ส่งคะแนน = 1 ; ส่ง 0 ได้ (ข้อไม่คิดคะแนน — คฏ2) ; ติดลบไม่ได้"""
    quiz = make_quiz(course)
    payload = mcq_payload()
    del payload["points"]
    assert teacher_client.post(create_url(course, quiz), payload).data["points"] == "1.00"
    assert teacher_client.post(create_url(course, quiz), mcq_payload(points="0")).status_code == 201
    response = teacher_client.post(create_url(course, quiz), mcq_payload(points="-1"))
    assert response.data["fields"]["points"] == ["min_value"]


@pytest.mark.parametrize("count", [2, 6])
def test_mcq_accepts_two_to_six_choices(
    teacher_client: APIClient, course: Course, count: int
) -> None:
    """คฎ2: 2–6 ตัวเลือก"""
    choices = [{"text": f"ตัวที่ {i}", "is_correct": i == 0} for i in range(count)]
    response = teacher_client.post(
        create_url(course, make_quiz(course)), mcq_payload(choices=choices)
    )
    assert response.status_code == 201
    assert len(response.data["choices"]) == count


@pytest.mark.parametrize(
    ("choices", "errors"),
    [
        ([{"text": "ก", "is_correct": True}], {"choices": ["choice_count_invalid"]}),
        (
            [{"text": str(i), "is_correct": i == 0} for i in range(7)],
            {"choices": ["choice_count_invalid"]},
        ),
        ([{"text": "ก"}, {"text": "ข"}], {"choices": ["correct_choice_required"]}),
        (
            [{"text": "ก", "is_correct": True}, {"text": "ข", "is_correct": True}],
            {"choices": ["correct_choice_required"]},
        ),
        (
            [{"text": "ก", "is_correct": True}, {"text": ""}],
            {"choices.1.text": ["choice_text_or_image_required"]},
        ),
        (
            [{"text": "print", "is_correct": True}, {"text": " print "}],
            {"choices.1.text": ["choice_duplicate"]},
        ),
    ],
)
def test_mcq_rules(teacher_client: APIClient, course: Course, choices: list, errors: dict) -> None:
    response = teacher_client.post(
        create_url(course, make_quiz(course)), mcq_payload(choices=choices)
    )

    assert response.status_code == 400
    assert response.data["fields"] == errors
    assert not Question.objects.exists()


def test_create_true_false_builds_two_choices(teacher_client: APIClient, course: Course) -> None:
    """ถูก/ผิด: ส่งแค่ answer — ระบบสร้าง "ถูก" / "ผิด" ("ถูก" ก่อนเสมอ)"""
    payload = {"question_type": "true_false", "text": "list แก้ไขได้", "answer": False}

    response = teacher_client.post(create_url(course, make_quiz(course)), payload)

    assert response.status_code == 201
    assert [(c["text"], c["is_correct"]) for c in response.data["choices"]] == [
        ("ถูก", False),
        ("ผิด", True),
    ]


def test_create_matching_with_distractor(teacher_client: APIClient, course: Course) -> None:
    response = teacher_client.post(create_url(course, make_quiz(course)), matching_payload())

    assert response.status_code == 201
    pairs = response.data["pairs"]
    assert [p["right_text"] for p in pairs] == ["int", "str", "float", "list"]
    assert [p["is_distractor"] for p in pairs] == [False, False, False, True]
    assert pairs[3]["left_text"] == ""


def test_matching_allows_repeated_answers(teacher_client: APIClient, course: Course) -> None:
    """ฝั่งขวาซ้ำได้ (ผู้เรียนเห็นเป็นตัวเลือกเดียว) — นับตัวเลือกไม่ซ้ำ = 2"""
    pairs = [
        {"left_text": "5", "right_text": "int"},
        {"left_text": "-3", "right_text": "INT "},
        {"left_text": "'a'", "right_text": "str"},
    ]
    response = teacher_client.post(
        create_url(course, make_quiz(course)), matching_payload(pairs=pairs)
    )
    assert response.status_code == 201


@pytest.mark.parametrize(
    ("pairs", "errors"),
    [
        ([{"right_text": "list", "is_distractor": True}], {"pairs": ["pair_count_invalid"]}),
        (
            [{"left_text": str(i), "right_text": str(i)} for i in range(11)],
            {"pairs": ["pair_count_invalid"]},
        ),
        (
            [{"left_text": "5", "right_text": "int"}, {"left_text": "6", "right_text": "int"}],
            {"pairs": ["option_count_invalid"]},
        ),
        (
            [
                *[{"left_text": str(i), "right_text": str(i)} for i in range(10)],
                {"right_text": "เกิน", "is_distractor": True},
            ],
            {"pairs": ["option_count_invalid"]},
        ),
        (
            [
                {"left_text": "5", "right_text": "int"},
                {"left_text": "'5'", "right_text": "str"},
                {"right_text": " int ", "is_distractor": True},
            ],
            {"pairs.2.right_text": ["distractor_matches_answer"]},
        ),
        (
            [{"left_text": "", "right_text": "int"}, {"left_text": "'5'", "right_text": "str"}],
            {"pairs.0.left_text": ["pair_left_required"]},
        ),
    ],
)
def test_matching_rules(
    teacher_client: APIClient, course: Course, pairs: list, errors: dict
) -> None:
    response = teacher_client.post(
        create_url(course, make_quiz(course)), matching_payload(pairs=pairs)
    )

    assert response.status_code == 400
    assert response.data["fields"] == errors


def test_text_comparison_is_case_sensitive(teacher_client: APIClient, course: Course) -> None:
    """
    ตัวพิมพ์เล็ก / ใหญ่นับว่าต่างกัน (block-5.md "จับคู่ — คำตอบซ้ำ" — ในโค้ด Python `True` ≠ `true`):
    ตัวเลือกปรนัย `True` / `true` ไม่ซ้ำ ; ตัวหลอก `Int` ไม่ซ้ำกับคำตอบ `int`
    (ขั้น 5.3 ข เคยเทียบแบบไม่สนตัวพิมพ์ — แก้ในขั้น 5.4 ข)
    """
    quiz = make_quiz(course)
    choices = [{"text": "True", "is_correct": True}, {"text": "true"}]
    assert (
        teacher_client.post(create_url(course, quiz), mcq_payload(choices=choices)).status_code
        == 201
    )
    pairs = [
        {"left_text": "5", "right_text": "int"},
        {"left_text": "'5'", "right_text": "str"},
        {"right_text": "Int", "is_distractor": True},
    ]
    assert (
        teacher_client.post(create_url(course, quiz), matching_payload(pairs=pairs)).status_code
        == 201
    )


@pytest.mark.parametrize(
    ("payload", "field", "code"),
    [
        ({"text": "x", "choices": []}, "question_type", "required"),
        ({"question_type": "short_answer", "text": "x"}, "question_type", "invalid_choice"),
        ({"question_type": "dropdown", "text": "x"}, "question_type", "invalid_choice"),
        ({"question_type": "mcq", "text": ""}, "text", "blank"),
        ({"question_type": "mcq", "text": "ก" * 5001}, "text", "max_length"),
        ({"question_type": "mcq", "text": "x"}, "choices", "required"),
        ({"question_type": "true_false", "text": "x"}, "answer", "required"),
        ({"question_type": "matching", "text": "x"}, "pairs", "required"),
    ],
)
def test_create_validates_fields(
    teacher_client: APIClient, course: Course, payload: dict, field: str, code: str
) -> None:
    """ชนิดที่ยังไม่เปิด (เติมคำ / อัตนัย — คซ1) สร้างไม่ได้ ; แต่ละชนิดต้องส่งข้อมูลของชนิดนั้น"""
    response = teacher_client.post(create_url(course, make_quiz(course)), payload)

    assert response.status_code == 400
    assert response.data["fields"][field] == [code]


# ---------- บันทึกทั้งข้อ ----------


def test_put_updates_keeps_creates_and_deletes_rows(
    teacher_client: APIClient, course: Course
) -> None:
    """แถวที่มี id = แก้ (id เดิม) ; ไม่มี id = สร้าง ; ไม่ได้ส่ง = ลบ ; ลำดับตามที่ส่ง ; ชนิดเปลี่ยนไม่ได้"""
    quiz = make_quiz(course)
    created = teacher_client.post(create_url(course, quiz), mcq_payload()).data
    keep, _, drop, last = created["choices"]

    response = teacher_client.put(
        questions_url(course, f"{created['id']}/"),
        {
            "question_type": "matching",
            "text": "โจทย์ใหม่",
            "choices": [
                {"id": last["id"], "text": "error!", "is_correct": True},
                {"id": keep["id"], "text": "34"},
                {"text": "ใหม่"},
            ],
        },
    )

    assert response.status_code == 200
    assert response.data["question_type"] == "mcq"
    assert response.data["text"] == "โจทย์ใหม่"
    assert response.data["points"] == "2.00"
    rows = [(c["id"], c["text"], c["is_correct"]) for c in response.data["choices"]]
    assert rows[:2] == [(last["id"], "error!", True), (keep["id"], "34", False)]
    assert rows[2][1] == "ใหม่"
    assert not Choice.objects.filter(pk=drop["id"]).exists()


def test_put_rejects_row_id_of_another_question(teacher_client: APIClient, course: Course) -> None:
    quiz = make_quiz(course)
    first = teacher_client.post(create_url(course, quiz), mcq_payload()).data
    second = teacher_client.post(create_url(course, quiz), mcq_payload()).data
    foreign = second["choices"][0]["id"]

    response = teacher_client.put(
        questions_url(course, f"{first['id']}/"),
        mcq_payload(choices=[{"id": foreign, "text": "x", "is_correct": True}, {"text": "y"}]),
    )

    assert response.status_code == 400
    assert response.data["fields"] == {"choices.0.id": ["does_not_exist"]}
    assert Choice.objects.get(pk=foreign).question_id == second["id"]


def test_put_true_false_keeps_choice_ids(teacher_client: APIClient, course: Course) -> None:
    quiz = make_quiz(course)
    created = teacher_client.post(
        create_url(course, quiz), {"question_type": "true_false", "text": "x", "answer": True}
    ).data

    response = teacher_client.put(
        questions_url(course, f"{created['id']}/"), {"text": "x", "answer": False}
    )

    assert [c["id"] for c in response.data["choices"]] == [c["id"] for c in created["choices"]]
    assert [c["is_correct"] for c in response.data["choices"]] == [False, True]


def test_put_matching_turning_pair_into_distractor_clears_left(
    teacher_client: APIClient, course: Course
) -> None:
    quiz = make_quiz(course)
    created = teacher_client.post(create_url(course, quiz), matching_payload()).data
    pairs = created["pairs"]
    rows = [
        {"id": pairs[0]["id"], "left_text": "5", "right_text": "int"},
        {"id": pairs[1]["id"], "left_text": "'5'", "right_text": "str"},
        {"id": pairs[2]["id"], "left_text": "5.0", "right_text": "bool", "is_distractor": True},
    ]

    response = teacher_client.put(
        questions_url(course, f"{created['id']}/"), {"text": "x", "pairs": rows}
    )

    assert response.status_code == 200
    assert MatchingPair.objects.get(pk=pairs[2]["id"]).left_text == ""
    assert MatchingPair.objects.filter(question_id=created["id"]).count() == 3


# ---------- ลบ / เลื่อน ----------


def test_delete_renumbers_remaining(teacher_client: APIClient, course: Course) -> None:
    quiz = make_quiz(course)
    first, middle, last = (make_question(quiz, order=i) for i in range(3))

    assert teacher_client.delete(questions_url(course, f"{middle.pk}/")).status_code == 204

    assert list(quiz.questions.values_list("id", "order")) == [(first.pk, 0), (last.pk, 1)]


def test_move_swaps_neighbours(teacher_client: APIClient, course: Course) -> None:
    quiz = make_quiz(course)
    first, second = make_question(quiz, order=0), make_question(quiz, order=1)

    response = teacher_client.post(questions_url(course, f"{second.pk}/move/"), {"direction": "up"})

    assert response.status_code == 200
    assert response.data["order"] == 0
    first.refresh_from_db()
    assert first.order == 1
    top = teacher_client.post(questions_url(course, f"{second.pk}/move/"), {"direction": "up"})
    assert top.data["order"] == 0


# ---------- คะแนนเต็มขั้นต่ำของชุดที่เผยแพร่อยู่ ----------


def test_published_quiz_cannot_drop_below_one_point(
    teacher_client: APIClient, course: Course
) -> None:
    """
    เผยแพร่อยู่ + ยังไม่มีคนทำ: แก้ / ลบข้อจนคะแนนเต็ม < 1 → 409 และไม่มีอะไรเปลี่ยน
    (ผู้ใช้เลือก 2026-12-27 — เดิมเผยแพร่ก่อนแล้วแก้เป็น 0 ได้ ผู้เรียนได้ "0 จาก 0")
    """
    quiz = make_quiz(course, is_published=True, published_at=timezone.now())
    question = make_question(quiz, points="1")
    url = questions_url(course, f"{question.pk}/")

    for response in (
        teacher_client.put(url, mcq_payload(text="โจทย์ใหม่", points="0.99")),
        teacher_client.delete(url),
    ):
        assert response.status_code == 409
        assert response.data["code"] == "quiz_total_points_min"
    question.refresh_from_db()
    assert question.points == Decimal("1")
    assert question.text != "โจทย์ใหม่"


def test_published_quiz_allows_edits_that_keep_one_point(
    teacher_client: APIClient, course: Course
) -> None:
    """ยังเหลือคะแนนเต็ม ≥ 1 → แก้บางข้อเป็น 0 / เพิ่มข้อ 0 คะแนน / ลบข้อได้ตามปกติ"""
    quiz = make_quiz(course, is_published=True, published_at=timezone.now())
    make_question(quiz, points="1", order=0)
    other = make_question(quiz, points="2", order=1)
    url = questions_url(course, f"{other.pk}/")

    assert teacher_client.put(url, mcq_payload(points="0")).status_code == 200
    assert teacher_client.post(create_url(course, quiz), mcq_payload(points="0")).status_code == 201
    assert teacher_client.delete(url).status_code == 204


def test_draft_quiz_may_be_worth_zero(teacher_client: APIClient, course: Course) -> None:
    """ฉบับร่างไม่ตรวจคะแนนขั้นต่ำ — ผู้สอนยังแก้ไม่เสร็จ (ตรวจตอนกดเผยแพร่)"""
    quiz = make_quiz(course)
    question = make_question(quiz, points="1")
    url = questions_url(course, f"{question.pk}/")
    assert teacher_client.put(url, mcq_payload(points="0")).status_code == 200
    assert teacher_client.delete(url).status_code == 204


# ---------- ล็อก / ข้ามวิชา ----------


def test_locked_quiz_rejects_every_question_change(
    teacher_client: APIClient, course: Course, student: User
) -> None:
    """มีผู้เรียนทำแล้ว: เพิ่ม / บันทึก / ลบ / เลื่อนคำถาม → 409 quiz_locked และไม่มีอะไรเปลี่ยน"""
    quiz = make_quiz(course)
    question = make_question(quiz, points="3")
    make_attempt(quiz, student)
    requests = [
        ("post", create_url(course, quiz), mcq_payload()),
        ("put", questions_url(course, f"{question.pk}/"), mcq_payload()),
        ("post", questions_url(course, f"{question.pk}/move/"), {"direction": "down"}),
        ("delete", questions_url(course, f"{question.pk}/"), {}),
    ]

    for method, url, data in requests:
        response = getattr(teacher_client, method)(url, data)
        assert response.status_code == 409, (method, url)
        assert response.data["code"] == "quiz_locked"
    question.refresh_from_db()
    assert question.points == Decimal("3")
    assert quiz.questions.count() == 1


def test_question_of_another_course_is_not_found(
    teacher_client: APIClient, course: Course, teacher: User
) -> None:
    other = make_question(make_quiz(make_course(teacher, code="204222")))
    assert (
        teacher_client.put(questions_url(course, f"{other.pk}/"), mcq_payload()).status_code == 404
    )
    assert teacher_client.delete(questions_url(course, f"{other.pk}/")).status_code == 404
