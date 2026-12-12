"""
งานหลักของคำถาม + สื่อประกอบโจทย์ฝั่งผู้สอน (ขั้น 5.3 ข) — เรียกจาก question_views.py
อ้างอิง: docs/api.md §11.4–11.6 และ docs/decisions/block-5.md (คฎ2, คฐ1, กติกาจับคู่)

ข้อตกลงที่ใช้ทุกฟังก์ชัน:
- ทุกการแก้ต้องผ่าน services.ensure_not_locked() — มีผู้เรียนทำแล้ว คำถาม / ตัวเลือก / สื่อแก้ไม่ได้
- ตอนนี้รับ 3 ชนิด: ปรนัย (mcq) / ถูก-ผิด (true_false) / จับคู่ (matching) — เติมคำ + อัตนัยแบบสั้น
  ทำใน "ก้อน 5 ส่วนที่ 2" (คซ1) ; ตารางรองรับแล้ว
- **บันทึกทั้งข้อในคำขอเดียว (คฐ1)**: ข้อมูลข้อ + ตัวเลือก / คู่ทั้งชุด + ไฟล์รูปของแต่ละแถว
  แถวที่มี id = แก้ (รูปเดิมคงไว้) ; ไม่มี id = สร้างใหม่ ; แถวเดิมที่ไม่ได้ส่งมา = ลบ (รูปถูกลบตาม)
  เหตุผล: ตัวเลือกที่มีแต่รูปต้องได้รูปพร้อมกับการบันทึก (ตารางบังคับ "ข้อความหรือรูป")
  และกติกาที่ต้องดูทั้งข้อ (ถูก 1 ตัว, ตัวหลอกห้ามซ้ำคำตอบ) ตรวจครั้งเดียว — ได้ทั้งหมดหรือไม่ได้เลย
- ไฟล์ถูกเก็บก่อนล็อก (กป1) ด้วย store_quiz_file() ; บันทึกไม่สำเร็จ →
  content.services.remove_files_on_failure ลบไฟล์ใหม่ทิ้ง ;
  รูปเก่าที่ถูกแทน / เอาออก ลบหลังบันทึกเสร็จ (on_commit) ; แถวที่ถูกลบ → signals.py ลบไฟล์ตาม
- error รายแถวใช้ชื่อช่องแบบ "choices.2.text" (รูปแบบเดียวกับ common/exceptions.py แปลงรายการหลายแถว)
"""

import logging
from dataclasses import dataclass
from decimal import Decimal
from pathlib import PurePosixPath
from typing import Any

from django.core.files.storage import Storage
from django.core.files.uploadedfile import UploadedFile
from django.db import transaction
from django.db.models.fields.files import FieldFile
from rest_framework import serializers, status

from assessments.models import Choice, MatchingPair, Question, QuestionMedia, Quiz
from assessments.services import ensure_not_locked
from common.exceptions import ApiError
from content.file_types import RULES, FileInfo, inspect_upload
from content.services import Direction, move, next_order
from content.youtube import youtube_video_id, youtube_watch_url

logger = logging.getLogger(__name__)

# ---------- เพดาน (block-5.md — แก้ที่นี่ที่เดียว ; หน้าจอขั้น 5.5 อ่านค่าเดียวกันจาก docs/api.md §11) ----------

# ปรนัย 2–6 ตัวเลือก (คฎ2 — ต่างจากรายงานที่ตายตัว 4 ตัว ; database.md §11)
MCQ_MIN_CHOICES = 2
MCQ_MAX_CHOICES = 6
# จับคู่: คู่ปกติ 1–10 คู่ ; ตัวเลือกฝั่งขวาที่ไม่ซ้ำ (รวมตัวหลอก) 2–10 ตัว (กติกาจับคู่ใน block-5.md)
MATCHING_MAX_PAIRS = 10
MATCHING_MIN_OPTIONS = 2
MATCHING_MAX_OPTIONS = 10
# สื่อใต้โจทย์ข้อละไม่เกิน 3 ชิ้น (ขร3 / ขศ2 / ขล1)
MEDIA_MAX_PER_QUESTION = 3
# ชนิดไฟล์ที่รับ (ตัวตรวจเนื้อไฟล์ + เพดานขนาดใช้ของก้อน 4 — content/file_types.py)
MEDIA_KINDS = ("image", "video")
IMAGE_KINDS = ("image",)
# ข้อความของตัวเลือกข้อถูก/ผิด — ระบบสร้างเอง "ถูก" ก่อนเสมอ (block-5.md "ลำดับ")
TRUE_TEXT = "ถูก"
FALSE_TEXT = "ผิด"


def field_errors(errors: dict[str, str]) -> serializers.ValidationError:
    """{"choices.2.text": "รหัส"} → 400 validation_error ที่มีรหัสรายช่อง"""
    return serializers.ValidationError(
        {
            name: [serializers.ErrorDetail(f"Invalid {name}.", code=code)]
            for name, code in errors.items()
        }
    )


def same_text(value: str) -> str:
    """
    รูปที่ใช้เทียบว่าข้อความตรงกันไหม: ตัดช่องว่างหัวท้ายเท่านั้น — **ตัวพิมพ์เล็ก / ใหญ่นับว่าต่างกัน**
    (block-5.md "จับคู่ — คำตอบซ้ำ" ผู้ใช้ขอ 2026-11-23: ในโค้ด Python `True` กับ `true` คนละอย่าง)
    ใช้ทั้งตอนตรวจตัวเลือกซ้ำ (ผู้สอน), รวมฝั่งขวาที่ซ้ำ (ผู้เรียนเห็นตัวเดียว) และตรวจคะแนนจับคู่ (grading.py)
    — ห้ามเพิ่ม casefold / lower (ขั้น 5.3 ข เคยใส่ผิด แก้ในขั้น 5.4 ข)
    """
    return value.strip()


# ---------- ไฟล์ ----------


@dataclass(frozen=True)
class StoredQuizFile:
    """ไฟล์ที่ตรวจผ่านและเก็บแล้ว แต่ยังไม่ได้ผูกกับแถว"""

    info: FileInfo
    name: str


def store_quiz_file(
    quiz: Quiz, upload: UploadedFile, kinds: tuple[str, ...], stored: list[tuple[Storage, str]]
) -> StoredQuizFile:
    """
    ตรวจไฟล์แล้วเก็บด้วยชื่อสุ่ม quiz/<id วิชา>/<uuid> — **เรียกก่อนล็อก** (กป1)
    - นามสกุลต้องเป็นชนิดใน kinds ไม่งั้น quiz_image_type_not_allowed (รูปอย่างเดียว) /
      quiz_media_type_not_allowed (รูปหรือวิดีโอ) — ตรวจก่อนตัวตรวจของก้อน 4 เพราะข้อความ error ของก้อน 4
      บอกรายการไฟล์เนื้อหา (PDF, Word ฯลฯ) ซึ่งแบบทดสอบไม่รับ
    - ขนาด / ไฟล์ว่าง / เนื้อไฟล์ไม่ตรงนามสกุล → รหัสเดิมของก้อน 4 (content_file_*)
    - เก็บไม่ได้ → 503 file_upload_failed
    """
    extension = PurePosixPath((upload.name or "").replace("\\", "/")).suffix.lower()
    rule = RULES.get(extension)
    if rule is None or rule.kind not in kinds:
        code = (
            "quiz_image_type_not_allowed" if kinds == IMAGE_KINDS else "quiz_media_type_not_allowed"
        )
        raise ApiError(code, f"File type '{extension or '(none)'}' is not allowed here.")
    info = inspect_upload(upload)
    # ตัวยึดชั่วคราว (ไม่บันทึก) เพื่อให้ quiz_upload_path รู้ id วิชา
    holder = QuestionMedia(question=Question(quiz=quiz))
    try:
        holder.file_url.save(upload.name or "file", upload, save=False)
    except Exception as error:
        logger.exception("Storing a quiz file failed")
        raise ApiError(
            "file_upload_failed",
            "The file could not be stored (storage may be full or unavailable).",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        ) from error
    stored.append((holder.file_url.storage, holder.file_url.name))
    return StoredQuizFile(info=info, name=holder.file_url.name)


def delete_file_after_commit(field: FieldFile) -> None:
    """ลบไฟล์เดิมหลังบันทึกเสร็จจริง (ยกเลิกกลางทาง = ไฟล์เดิมยังอยู่)"""
    if field:
        storage, name = field.storage, field.name
        transaction.on_commit(lambda: storage.delete(name))


# ---------- คำถาม ----------


def save_question(
    quiz: Quiz,
    question: Question | None,
    data: dict[str, Any],
    images: dict[int, StoredQuizFile],
) -> Question:
    """
    สร้าง (question=None — ต่อท้ายแบบทดสอบ) หรือบันทึกทั้งข้อ — เรียกหลังล็อกแบบทดสอบ
    data ผ่าน QuestionWriteSerializer แล้ว ; images = {ลำดับแถว: ไฟล์รูปที่เก็บแล้ว} ของตัวเลือก / ฝั่งซ้าย
    """
    ensure_not_locked(quiz)
    question_type = question.question_type if question else data["question_type"]
    existing = question_rows(question, question_type)
    # ตรวจทั้งข้อก่อนเขียนอะไรลงฐานข้อมูล
    if question_type == Question.Type.MCQ:
        validate_mcq(data["choices"], existing, images)
    elif question_type == Question.Type.MATCHING:
        validate_matching(data["pairs"], existing, images)

    if question is None:
        question = Question.objects.create(
            quiz=quiz,
            question_type=question_type,
            text=data["text"],
            points=data.get("points", Decimal("1")),
            order=next_order(quiz.questions.all()),
        )
    else:
        question.text = data["text"]
        fields = ["text", "updated_at"]
        if "points" in data:
            question.points = data["points"]
            fields.append("points")
        question.save(update_fields=fields)

    if question_type == Question.Type.MCQ:
        write_choices(question, data["choices"], existing, images)
    elif question_type == Question.Type.TRUE_FALSE:
        write_true_false(question, data["answer"])
    else:
        write_pairs(question, data["pairs"], existing, images)
    return question


def question_rows(question: Question | None, question_type: str) -> dict[int, Any]:
    """แถวเดิมของข้อนี้ {id: แถว} — ตัวเลือก (ปรนัย) หรือคู่ (จับคู่)"""
    if question is None:
        return {}
    if question_type == Question.Type.MATCHING:
        return {pair.pk: pair for pair in question.pairs.all()}
    return {choice.pk: choice for choice in question.choices.all()}


def check_row_ids(
    name: str, rows: list[dict], existing: dict[int, Any], errors: dict[str, str]
) -> None:
    """id ที่ส่งมาต้องเป็นแถวของข้อนี้ และไม่ซ้ำกัน (กันแก้แถวของข้ออื่น)"""
    seen: set[int] = set()
    for index, row in enumerate(rows):
        row_id = row.get("id")
        if row_id is not None and (row_id not in existing or row_id in seen):
            errors[f"{name}.{index}.id"] = "does_not_exist"
        if row_id is not None:
            seen.add(row_id)


def check_images(
    name: str, rows: list[dict], images: dict[int, StoredQuizFile], errors: dict[str, str]
) -> None:
    """ไฟล์รูปต้องตรงกับแถวที่มีอยู่จริง (choice_image_9 แต่มี 4 แถว → error)"""
    for index in images:
        if index >= len(rows):
            errors[f"{name.rstrip('s')}_image_{index}"] = "invalid"


def has_image(
    row: dict, index: int, existing: dict[int, Any], images: dict[int, StoredQuizFile], field: str
) -> bool:
    """แถวนี้จะมีรูปหลังบันทึกไหม: แนบรูปใหม่ หรือมีรูปเดิมและไม่ได้สั่งเอาออก"""
    if index in images:
        return True
    old = existing.get(row.get("id"))
    return bool(old is not None and getattr(old, field) and not row["remove_image"])


def validate_mcq(
    rows: list[dict], existing: dict[int, Choice], images: dict[int, StoredQuizFile]
) -> None:
    """
    ปรนัย: 2–6 ตัวเลือก (คฎ2), ถูก 1 ตัวพอดี, ตัวเลือกต้องมีข้อความหรือรูป,
    มีแต่รูปต้องมีคำอธิบายรูป, ข้อความห้ามซ้ำกัน (กันตัวเลือกซ้ำโดยไม่ตั้งใจ)
    """
    errors: dict[str, str] = {}
    check_row_ids("choices", rows, existing, errors)
    check_images("choices", rows, images, errors)
    if not MCQ_MIN_CHOICES <= len(rows) <= MCQ_MAX_CHOICES:
        errors["choices"] = "choice_count_invalid"
    elif sum(1 for row in rows if row["is_correct"]) != 1:
        errors["choices"] = "correct_choice_required"
    seen: set[str] = set()
    for index, row in enumerate(rows):
        image = has_image(row, index, existing, images, "image_url")
        if not row["text"] and not image:
            errors[f"choices.{index}.text"] = "choice_text_or_image_required"
        elif image and not row["text"] and not row["image_alt"]:
            errors[f"choices.{index}.image_alt"] = "image_alt_required"
        key = same_text(row["text"])
        if key and key in seen:
            errors[f"choices.{index}.text"] = "choice_duplicate"
        seen.add(key)
    if errors:
        raise field_errors(errors)


def validate_matching(
    rows: list[dict], existing: dict[int, MatchingPair], images: dict[int, StoredQuizFile]
) -> None:
    """
    จับคู่ (กติกาจับคู่ใน block-5.md): คู่ปกติ 1–10 คู่ ; ฝั่งซ้ายมีข้อความหรือรูป (มีแต่รูปต้องมีคำอธิบาย) ;
    ฝั่งขวาซ้ำกันได้ (ผู้เรียนเห็นเป็นตัวเลือกเดียว) แต่ตัวเลือกที่ไม่ซ้ำรวมตัวหลอกต้องมี 2–10 ตัว ;
    ตัวหลอกห้ามซ้ำกับคำตอบของคู่ใด (ไม่งั้นผู้เรียนเลือกตัวหลอกแล้วถูกได้) และไม่มีรูปฝั่งซ้าย
    """
    errors: dict[str, str] = {}
    check_row_ids("pairs", rows, existing, errors)
    check_images("pairs", rows, images, errors)
    answers = {same_text(row["right_text"]) for row in rows if not row["is_distractor"]}
    options = {same_text(row["right_text"]) for row in rows}
    normal_count = sum(1 for row in rows if not row["is_distractor"])
    if not 1 <= normal_count <= MATCHING_MAX_PAIRS:
        errors["pairs"] = "pair_count_invalid"
    elif not MATCHING_MIN_OPTIONS <= len(options) <= MATCHING_MAX_OPTIONS:
        errors["pairs"] = "option_count_invalid"
    for index, row in enumerate(rows):
        if row["is_distractor"]:
            if index in images:
                errors[f"pair_image_{index}"] = "distractor_has_image"
            if same_text(row["right_text"]) in answers:
                errors[f"pairs.{index}.right_text"] = "distractor_matches_answer"
            continue
        image = has_image(row, index, existing, images, "left_image_url")
        if not row["left_text"] and not image:
            errors[f"pairs.{index}.left_text"] = "pair_left_required"
        elif image and not row["left_text"] and not row["left_image_alt"]:
            errors[f"pairs.{index}.left_image_alt"] = "image_alt_required"
    if errors:
        raise field_errors(errors)


def remove_unsent(existing: dict[int, Any], rows: list[dict]) -> None:
    """ลบแถวเดิมที่ไม่ได้ส่งมา (ไฟล์รูปถูกลบตามหลังบันทึกเสร็จ — signals.py)"""
    sent = {row.get("id") for row in rows}
    for row_id, old in existing.items():
        if row_id not in sent:
            old.delete()


def apply_image(
    obj: Choice | MatchingPair, field: str, row: dict, image: StoredQuizFile | None
) -> None:
    """ใส่รูปใหม่ / เอารูปออก / คงรูปเดิม ; รูปเดิมที่ถูกแทนหรือเอาออกลบหลังบันทึกเสร็จ"""
    current: FieldFile = getattr(obj, field)
    if image is not None:
        delete_file_after_commit(current)
        setattr(obj, field, image.name)
    elif row["remove_image"]:
        delete_file_after_commit(current)
        setattr(obj, field, "")


def write_choices(
    question: Question,
    rows: list[dict],
    existing: dict[int, Choice],
    images: dict[int, StoredQuizFile],
) -> None:
    """เขียนตัวเลือกปรนัยทั้งชุดตามลำดับที่ส่งมา"""
    remove_unsent(existing, rows)
    for index, row in enumerate(rows):
        choice = existing.get(row.get("id")) or Choice(question=question)
        choice.text = row["text"]
        choice.image_alt = row["image_alt"]
        choice.is_correct = row["is_correct"]
        choice.order = index
        apply_image(choice, "image_url", row, images.get(index))
        if not choice.image_url:
            # ไม่มีรูปแล้ว → คำอธิบายรูปไม่มีความหมาย
            choice.image_alt = ""
        choice.save()


def write_true_false(question: Question, answer: bool) -> None:
    """ถูก/ผิด: ระบบสร้างตัวเลือก "ถูก" / "ผิด" เอง ("ถูก" ก่อนเสมอ) — แก้ตัวเดิมถ้ามี (id คงที่)"""
    current = list(question.choices.order_by("order", "id"))
    wanted = [(TRUE_TEXT, answer), (FALSE_TEXT, not answer)]
    for index, (text, is_correct) in enumerate(wanted):
        choice = current[index] if index < len(current) else Choice(question=question)
        choice.text, choice.is_correct, choice.order = text, is_correct, index
        choice.save()
    for extra in current[len(wanted) :]:
        extra.delete()


def write_pairs(
    question: Question,
    rows: list[dict],
    existing: dict[int, MatchingPair],
    images: dict[int, StoredQuizFile],
) -> None:
    """เขียนคู่ทั้งชุดตามลำดับที่ส่งมา — ตัวหลอกล้างฝั่งซ้าย (รวมรูปเดิม) ให้เอง"""
    remove_unsent(existing, rows)
    for index, row in enumerate(rows):
        pair = existing.get(row.get("id")) or MatchingPair(question=question)
        pair.right_text = row["right_text"]
        pair.is_distractor = row["is_distractor"]
        pair.order = index
        if row["is_distractor"]:
            delete_file_after_commit(pair.left_image_url)
            pair.left_text, pair.left_image_url, pair.left_image_alt = "", "", ""
        else:
            pair.left_text = row["left_text"]
            pair.left_image_alt = row["left_image_alt"]
            apply_image(pair, "left_image_url", row, images.get(index))
            if not pair.left_image_url:
                pair.left_image_alt = ""
        pair.save()


def delete_question(quiz: Quiz, question: Question) -> None:
    """ลบข้อ (ตัวเลือก / คู่ / สื่อ + ไฟล์หายตาม) แล้วจัดลำดับข้อที่เหลือใหม่ 0, 1, 2, …"""
    ensure_not_locked(quiz)
    question.delete()
    renumber(list(quiz.questions.order_by("order", "id")))


def move_question(quiz: Quiz, question: Question, direction: Direction) -> None:
    """เลื่อนข้อขึ้น / ลง 1 ตำแหน่ง (ตัวแรก ↑ / ตัวสุดท้าย ↓ = ไม่เปลี่ยน)"""
    ensure_not_locked(quiz)
    move(question, quiz.questions.all(), direction)


def renumber(items: list[Question] | list[QuestionMedia]) -> None:
    """เขียนลำดับใหม่ 0, 1, 2, … หลังลบ (ไม่ให้มีช่องว่างในลำดับ)"""
    changed = []
    for position, item in enumerate(items):
        if item.order != position:
            item.order = position
            changed.append(item)
    if changed:
        type(changed[0]).objects.bulk_update(changed, ["order"])


# ---------- สื่อประกอบโจทย์ ----------


def ensure_media_room(question: Question) -> None:
    """ข้อละไม่เกิน 3 ชิ้น → 409 quiz_media_limit"""
    if question.media.count() >= MEDIA_MAX_PER_QUESTION:
        raise ApiError(
            "quiz_media_limit",
            f"A question can have at most {MEDIA_MAX_PER_QUESTION} media items.",
            status_code=status.HTTP_409_CONFLICT,
        )


def add_media_file(
    quiz: Quiz, question: Question, upload: StoredQuizFile, alt_text: str
) -> QuestionMedia:
    """เพิ่มรูป / วิดีโอที่เก็บแล้วต่อท้ายสื่อของข้อ (เรียกหลังล็อก)"""
    ensure_not_locked(quiz)
    ensure_media_room(question)
    info = upload.info
    return QuestionMedia.objects.create(
        question=question,
        media_type=info.kind,
        order=next_order(question.media.all()),
        file_url=upload.name,
        file_name=info.name,
        file_size=info.size,
        mime_type=info.mime,
        alt_text=alt_text,
    )


def add_media_youtube(quiz: Quiz, question: Question, url: str, alt_text: str) -> QuestionMedia:
    """
    เพิ่มลิงก์ YouTube (เก็บเป็นลิงก์มาตรฐาน watch?v=<รหัส> แบบเนื้อหาก้อน 4) ;
    ไม่ใช่ลิงก์ YouTube → {"url": ["youtube_url_required"]} (ลิงก์เว็บอื่นฝังในโจทย์ไม่ได้)
    """
    ensure_not_locked(quiz)
    video_id = youtube_video_id(url)
    if not video_id:
        raise field_errors({"url": "youtube_url_required"})
    ensure_media_room(question)
    return QuestionMedia.objects.create(
        question=question,
        media_type=QuestionMedia.Kind.YOUTUBE,
        order=next_order(question.media.all()),
        external_url=youtube_watch_url(video_id),
        alt_text=alt_text,
    )


def update_media(quiz: Quiz, media: QuestionMedia, alt_text: str) -> None:
    """แก้คำอธิบายสื่อ (ไฟล์ / ลิงก์เปลี่ยนไม่ได้ — ลบแล้วเพิ่มใหม่ ตาม wireframe)"""
    ensure_not_locked(quiz)
    if media.alt_text != alt_text:
        media.alt_text = alt_text
        media.save(update_fields=["alt_text", "updated_at"])


def delete_media(quiz: Quiz, media: QuestionMedia) -> None:
    """ลบสื่อ (ไฟล์ลบหลังบันทึกเสร็จ — signals.py) แล้วจัดลำดับสื่อที่เหลือใหม่"""
    ensure_not_locked(quiz)
    question = media.question
    media.delete()
    renumber(list(question.media.order_by("order", "id")))


def move_media(quiz: Quiz, media: QuestionMedia, direction: Direction) -> None:
    ensure_not_locked(quiz)
    move(media, QuestionMedia.objects.filter(question_id=media.question_id), direction)
