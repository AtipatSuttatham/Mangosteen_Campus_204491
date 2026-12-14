"""
test รูปของตัวเลือก / ฝั่งซ้าย (บันทึกทั้งข้อแบบ multipart — คฐ1) และสื่อประกอบโจทย์ (ขั้น 5.3 ข)
กติกา: docs/decisions/block-5.md (คฐ1, ขร3 / ขศ2 / ขล1) และ docs/api.md §11.5–11.6
- รูปเก็บก่อนล็อก ; บันทึกไม่สำเร็จ → ไฟล์ใหม่ถูกลบ (ไม่มีไฟล์ค้าง)
- รูปเดิมที่ถูกแทน / เอาออก / แถวที่ถูกลบ → ไฟล์ถูกลบหลังบันทึกเสร็จ
"""

import json
from pathlib import Path

import pytest
from rest_framework.test import APIClient

from academics.models import Course
from accounts.models import User
from assessments.models import Choice, MatchingPair, QuestionMedia
from assessments.tests.conftest import (
    make_attempt,
    make_question,
    make_quiz,
    matching_payload,
    mcq_payload,
    media_url,
    questions_url,
    quizzes_url,
)
from content.tests.samples import upload

pytestmark = pytest.mark.django_db

PNG = "แผนภาพ-for-loop.png"
MP4 = "if-elif-else.mp4"


@pytest.fixture
def media_in_tmp(settings, tmp_path: Path) -> Path:
    """เก็บไฟล์ที่อัปโหลดใน test ไว้ในโฟลเดอร์ชั่วคราว (ไม่ปน backend/media/)"""
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


def stored_files(root: Path) -> list[Path]:
    return [path for path in root.rglob("*") if path.is_file()]


def multipart(payload: dict, **files) -> dict:
    """ข้อมูลข้อเป็น JSON ในช่อง data + ไฟล์รูป"""
    return {"data": json.dumps(payload), **files}


def image_choices() -> list[dict]:
    """ปรนัยตัวเลือกเป็นรูป 2 ตัว (มีแต่รูป + คำอธิบาย) + ข้อความ 1 ตัว"""
    return [
        {"image_alt": "กล่องเรียงต่อกัน", "is_correct": True},
        {"image_alt": "กล่องซ้อนกัน"},
        {"text": "ไม่มีข้อใดถูก"},
    ]


def create_mcq_with_images(client: APIClient, course: Course, quiz) -> dict:
    response = client.post(
        quizzes_url(course, f"{quiz.pk}/questions/"),
        multipart(
            mcq_payload(choices=image_choices()),
            choice_image_0=upload(PNG),
            choice_image_1=upload(PNG),
        ),
        format="multipart",
    )
    assert response.status_code == 201, response.data
    return response.data


# ---------- รูปตัวเลือก (คฐ1) ----------


def test_create_mcq_with_image_only_choices(
    teacher_client: APIClient, course: Course, media_in_tmp: Path
) -> None:
    """ตัวเลือกที่มีแต่รูปบันทึกได้ในคำขอเดียว (เหตุผลของ คฐ1) ; ไฟล์อยู่ quiz/<id วิชา>/ ชื่อสุ่ม"""
    data = create_mcq_with_images(teacher_client, course, make_quiz(course))

    links = [c["image_link"] for c in data["choices"]]
    assert links[0] and links[1] and links[2] is None
    assert len(stored_files(media_in_tmp)) == 2
    name = Choice.objects.get(pk=data["choices"][0]["id"]).image_url.name
    assert name.startswith(f"quiz/{course.pk}/") and name.endswith(".png")


def test_image_only_choice_without_alt_is_allowed(
    teacher_client: APIClient, course: Course, media_in_tmp: Path
) -> None:
    """ตัวเลือกที่มีแต่รูป ไม่ต้องกรอกคำอธิบายรูป (คฮ2 — ผู้ใช้เลือก 2026-12-14 ขั้น 5.9 ค)"""
    choices = [{"is_correct": True}, {"text": "ข"}]
    response = teacher_client.post(
        quizzes_url(course, f"{make_quiz(course).pk}/questions/"),
        multipart(mcq_payload(choices=choices), choice_image_0=upload(PNG)),
        format="multipart",
    )

    assert response.status_code == 201, response.data
    first = response.data["choices"][0]
    assert first["image_link"] and first["image_alt"] == "" and first["text"] == ""
    assert len(stored_files(media_in_tmp)) == 1


def test_failed_save_removes_new_files(
    teacher_client: APIClient, course: Course, media_in_tmp: Path
) -> None:
    """กติกาทั้งข้อไม่ผ่าน (ไม่มีตัวถูก) หลังเก็บรูปแล้ว → รูปที่เพิ่งเก็บถูกลบ"""
    choices = [{"image_alt": "ก"}, {"text": "ข"}]
    response = teacher_client.post(
        quizzes_url(course, f"{make_quiz(course).pk}/questions/"),
        multipart(mcq_payload(choices=choices), choice_image_0=upload(PNG)),
        format="multipart",
    )

    assert response.data["fields"] == {"choices": ["correct_choice_required"]}
    assert stored_files(media_in_tmp) == []


def test_put_keeps_replaces_and_removes_images(
    teacher_client: APIClient,
    course: Course,
    media_in_tmp: Path,
    django_capture_on_commit_callbacks,
) -> None:
    """คงรูป (ส่ง id ไม่แนบไฟล์) / แทนรูป (แนบไฟล์) / เอารูปออก (remove_image) — รูปเดิมลบหลังบันทึกเสร็จ"""
    data = create_mcq_with_images(teacher_client, course, make_quiz(course))
    first, second, third = data["choices"]
    old_second = Choice.objects.get(pk=second["id"]).image_url.name
    rows = [
        {"id": first["id"], "image_alt": "กล่องเรียงต่อกัน", "is_correct": True},
        {"id": second["id"], "image_alt": "รูปใหม่"},
        {"id": third["id"], "text": "ไม่มีข้อใดถูก"},
    ]

    with django_capture_on_commit_callbacks(execute=True):
        response = teacher_client.put(
            questions_url(course, f"{data['id']}/"),
            multipart({"text": "x", "choices": rows}, choice_image_1=upload(PNG)),
            format="multipart",
        )

    assert response.status_code == 200
    assert response.data["choices"][0]["image_link"] == first["image_link"]
    new_second = Choice.objects.get(pk=second["id"]).image_url.name
    assert new_second != old_second
    assert not (media_in_tmp / old_second).exists()
    assert len(stored_files(media_in_tmp)) == 2

    rows[0] = {"id": first["id"], "text": "เรียงต่อกัน", "is_correct": True, "remove_image": True}
    with django_capture_on_commit_callbacks(execute=True):
        response = teacher_client.put(
            questions_url(course, f"{data['id']}/"), {"text": "x", "choices": rows}
        )
    assert response.data["choices"][0]["image_link"] is None
    assert response.data["choices"][0]["image_alt"] == ""
    assert len(stored_files(media_in_tmp)) == 1


def test_removing_image_without_text_is_rejected(
    teacher_client: APIClient, course: Course, media_in_tmp: Path
) -> None:
    data = create_mcq_with_images(teacher_client, course, make_quiz(course))
    rows = [
        {"id": data["choices"][0]["id"], "is_correct": True, "remove_image": True},
        {"id": data["choices"][1]["id"], "image_alt": "กล่องซ้อนกัน"},
    ]

    response = teacher_client.put(
        questions_url(course, f"{data['id']}/"), {"text": "x", "choices": rows}
    )

    assert response.data["fields"] == {"choices.0.text": ["choice_text_or_image_required"]}


def test_deleting_row_deletes_its_image(
    teacher_client: APIClient,
    course: Course,
    media_in_tmp: Path,
    django_capture_on_commit_callbacks,
) -> None:
    data = create_mcq_with_images(teacher_client, course, make_quiz(course))
    rows = [{"id": data["choices"][0]["id"], "image_alt": "ก", "is_correct": True}, {"text": "ข"}]

    with django_capture_on_commit_callbacks(execute=True):
        teacher_client.put(questions_url(course, f"{data['id']}/"), {"text": "x", "choices": rows})

    assert len(stored_files(media_in_tmp)) == 1


@pytest.mark.parametrize(
    ("files", "field", "code"),
    [
        ({"choice_image_5": upload(PNG)}, "choice_image_5", "invalid"),
        ({"pair_image_0": upload(PNG)}, "pair_image_0", "invalid"),
        ({"photo": upload(PNG)}, "photo", "invalid"),
    ],
)
def test_image_keys_must_match_rows(
    teacher_client: APIClient,
    course: Course,
    media_in_tmp: Path,
    files: dict,
    field: str,
    code: str,
) -> None:
    """ชื่อไฟล์ต้องเป็น choice_image_<แถวที่มี> ของข้อปรนัย — ผิดแล้วแจ้ง ไม่ข้ามเงียบ ๆ และไม่มีไฟล์ค้าง"""
    response = teacher_client.post(
        quizzes_url(course, f"{make_quiz(course).pk}/questions/"),
        multipart(mcq_payload(), **files),
        format="multipart",
    )

    assert response.status_code == 400
    assert response.data["fields"][field] == [code]
    assert stored_files(media_in_tmp) == []


def test_choice_image_must_be_an_image(
    teacher_client: APIClient, course: Course, media_in_tmp: Path
) -> None:
    """รูปตัวเลือกรับแค่รูป (วิดีโอ / PDF ไม่ได้) ; เนื้อไฟล์ปลอมนามสกุล → รหัสของก้อน 4"""
    url = quizzes_url(course, f"{make_quiz(course).pk}/questions/")
    video = teacher_client.post(
        url, multipart(mcq_payload(), choice_image_0=upload(MP4)), format="multipart"
    )
    assert video.data["code"] == "quiz_image_type_not_allowed"
    fake = teacher_client.post(
        url,
        multipart(mcq_payload(), choice_image_0=upload("x.png", b"not a png")),
        format="multipart",
    )
    assert fake.data["code"] == "content_file_mismatch"
    assert stored_files(media_in_tmp) == []


def test_invalid_data_field(teacher_client: APIClient, course: Course, media_in_tmp: Path) -> None:
    response = teacher_client.post(
        quizzes_url(course, f"{make_quiz(course).pk}/questions/"),
        {"data": "{ไม่ใช่ json", "choice_image_0": upload(PNG)},
        format="multipart",
    )
    assert response.data["fields"] == {"data": ["invalid"]}


# ---------- รูปฝั่งซ้ายของข้อจับคู่ ----------


def test_matching_left_image_and_distractor_rules(
    teacher_client: APIClient, course: Course, media_in_tmp: Path
) -> None:
    """ฝั่งซ้ายเป็นรูปได้ (คำอธิบายรูปไม่บังคับ — คฮ2) ; ตัวหลอกแนบรูปไม่ได้"""
    url = quizzes_url(course, f"{make_quiz(course).pk}/questions/")
    pairs = matching_payload()["pairs"]
    pairs[0] = {"right_text": "int"}

    ok = teacher_client.post(
        url, multipart(matching_payload(pairs=pairs), pair_image_0=upload(PNG)), format="multipart"
    )
    assert ok.status_code == 201
    assert ok.data["pairs"][0]["left_image_link"]

    bad = teacher_client.post(
        url, multipart(matching_payload(), pair_image_3=upload(PNG)), format="multipart"
    )
    assert bad.data["fields"] == {"pair_image_3": ["distractor_has_image"]}
    assert MatchingPair.objects.filter(left_image_url__gt="").count() == 1


# ---------- สื่อประกอบโจทย์ ----------


def test_add_media_file_and_youtube_in_order(
    teacher_client: APIClient, course: Course, media_in_tmp: Path
) -> None:
    question = make_question(make_quiz(course))
    url = questions_url(course, f"{question.pk}/media/")

    image = teacher_client.post(url, {"file": upload(PNG), "alt_text": "ผังงาน"}, format="multipart")
    video = teacher_client.post(url, {"file": upload(MP4)}, format="multipart")
    youtube = teacher_client.post(url, {"url": "https://youtu.be/dQw4w9WgXcQ"})

    assert [r.status_code for r in (image, video, youtube)] == [201, 201, 201]
    assert (image.data["media_type"], image.data["alt_text"], image.data["order"]) == (
        "image",
        "ผังงาน",
        0,
    )
    assert (video.data["media_type"], video.data["mime_type"]) == ("video", "video/mp4")
    assert youtube.data["external_url"] == "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    assert (youtube.data["youtube_id"], youtube.data["order"]) == ("dQw4w9WgXcQ", 2)


def test_media_limit_is_three(
    teacher_client: APIClient, course: Course, media_in_tmp: Path
) -> None:
    question = make_question(make_quiz(course))
    for _ in range(3):
        QuestionMedia.objects.create(
            question=question, media_type="youtube", external_url="https://youtu.be/a"
        )

    response = teacher_client.post(
        questions_url(course, f"{question.pk}/media/"), {"file": upload(PNG)}, format="multipart"
    )

    assert response.status_code == 409
    assert response.data["code"] == "quiz_media_limit"
    assert stored_files(media_in_tmp) == []


@pytest.mark.parametrize(
    ("data", "fmt", "expected"),
    [
        (
            {"url": "https://docs.python.org/"},
            "json",
            ("fields", {"url": ["youtube_url_required"]}),
        ),
        ({"file": upload("สไลด์.pdf")}, "multipart", ("code", "quiz_media_type_not_allowed")),
        ({"file": upload("สรุป.mp3")}, "multipart", ("code", "quiz_media_type_not_allowed")),
        ({}, "json", ("fields", {"file": ["required"]})),
    ],
)
def test_media_rejects(
    teacher_client: APIClient,
    course: Course,
    media_in_tmp: Path,
    data: dict,
    fmt: str,
    expected: tuple,
) -> None:
    """ลิงก์ต้องเป็น YouTube ; ไฟล์รับแค่รูป / วิดีโอ ; ต้องส่งไฟล์หรือลิงก์"""
    question = make_question(make_quiz(course))
    response = teacher_client.post(questions_url(course, f"{question.pk}/media/"), data, format=fmt)

    assert response.status_code == 400
    key, value = expected
    assert response.data[key] == value
    assert not QuestionMedia.objects.exists()
    assert stored_files(media_in_tmp) == []


def test_update_move_and_delete_media(
    teacher_client: APIClient,
    course: Course,
    media_in_tmp: Path,
    django_capture_on_commit_callbacks,
) -> None:
    question = make_question(make_quiz(course))
    url = questions_url(course, f"{question.pk}/media/")
    first = teacher_client.post(url, {"file": upload(PNG)}, format="multipart").data
    second = teacher_client.post(url, {"url": "https://youtu.be/dQw4w9WgXcQ"}).data

    patched = teacher_client.patch(media_url(course, f"{first['id']}/"), {"alt_text": "ผังงาน for"})
    assert patched.data["alt_text"] == "ผังงาน for"
    moved = teacher_client.post(media_url(course, f"{second['id']}/move/"), {"direction": "up"})
    assert moved.data["order"] == 0

    with django_capture_on_commit_callbacks(execute=True):
        assert teacher_client.delete(media_url(course, f"{first['id']}/")).status_code == 204
    assert stored_files(media_in_tmp) == []
    assert list(QuestionMedia.objects.values_list("order", flat=True)) == [0]


def test_locked_quiz_rejects_media_changes(
    teacher_client: APIClient, course: Course, student: User, media_in_tmp: Path
) -> None:
    quiz = make_quiz(course)
    question = make_question(quiz)
    media = QuestionMedia.objects.create(
        question=question, media_type="youtube", external_url="https://youtu.be/a"
    )
    make_attempt(quiz, student)
    requests = [
        (
            "post",
            questions_url(course, f"{question.pk}/media/"),
            {"file": upload(PNG)},
            "multipart",
        ),
        ("patch", media_url(course, f"{media.pk}/"), {"alt_text": "x"}, "json"),
        ("post", media_url(course, f"{media.pk}/move/"), {"direction": "up"}, "json"),
        ("delete", media_url(course, f"{media.pk}/"), {}, "json"),
    ]

    for method, url, data, fmt in requests:
        response = getattr(teacher_client, method)(url, data, format=fmt)
        assert response.status_code == 409, (method, url)
        assert response.data["code"] == "quiz_locked"
    assert QuestionMedia.objects.count() == 1
    assert stored_files(media_in_tmp) == []
