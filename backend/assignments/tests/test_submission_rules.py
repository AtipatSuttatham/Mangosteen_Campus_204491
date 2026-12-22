"""
test กติกาไฟล์ที่ผู้เรียนส่ง (ขั้น 6.5 — งต1 / งภ1)
ไฟล์คู่ฝั่งหน้าเว็บ: frontend/src/pages/courses/assignments/assignmentFileRules.ts
"""

from django.conf import settings

from assignments.file_types import ATTACHMENT_RULES, SUBMISSION_MAX, SUBMISSION_RULES

# รายการที่ผู้ใช้เลือก (งต1) — เปลี่ยนรายการต้องเปลี่ยนที่นี่ด้วย (ตั้งใจให้ test แดงเพื่อเตือนแก้หน้าเว็บคู่กัน)
EXPECTED = {
    *(".pdf", ".docx", ".pptx", ".xlsx", ".txt"),
    *(".py", ".ipynb", ".c", ".java", ".csv"),
    *(".jpg", ".jpeg", ".png", ".gif", ".webp"),
    ".zip",
}


def test_submission_types_match_decision() -> None:
    assert set(SUBMISSION_RULES) == EXPECTED


def test_no_audio_or_video() -> None:
    """ไม่รับเสียง / วิดีโอ → ทุกไฟล์ได้เพดาน 20 MB (วิดีโอเท่านั้นที่ได้ 100 MB)"""
    assert {rule.kind for rule in SUBMISSION_RULES.values()} <= {"file", "image"}


def test_submission_rules_are_a_subset_of_attachment_rules() -> None:
    """ผู้สอนแจกไฟล์ชนิดเดียวกับที่ผู้เรียนส่งได้ทุกชนิด (งฝ1) ด้วยตัวตรวจเดียวกัน"""
    assert all(ATTACHMENT_RULES[extension] == rule for extension, rule in SUBMISSION_RULES.items())


def test_request_limit_fits_a_full_submission() -> None:
    """งภ1: 5 ไฟล์ × 20 MB มาในคำขอเดียว — เพดานทั้งคำขอต้องรับได้ (+ ส่วนหัวของ multipart)"""
    assert settings.SUBMISSION_REQUEST_BYTES == SUBMISSION_MAX * settings.CONTENT_MAX_BYTES
    assert settings.MAX_REQUEST_BYTES > SUBMISSION_MAX * settings.CONTENT_MAX_BYTES
