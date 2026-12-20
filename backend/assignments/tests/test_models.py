"""
test ของตารางงานที่มอบหมาย (assignments/models.py) — ค่าเริ่มต้น, กฎที่ฐานข้อมูลบังคับ, การลบต่อเนื่อง / PROTECT,
ชื่อไฟล์ที่เก็บ (uploads.py) และการลบไฟล์ตามแถว (signals.py)
อ้างอิง: docs/database.md §8 + §11 v2.19, docs/decisions/block-6.md
"""

from collections.abc import Callable
from decimal import Decimal
from pathlib import Path

import pytest
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.utils import timezone

from academics.models import Course
from accounts.models import User
from accounts.user_deletion import user_has_linked_data
from assignments.models import Assignment, AssignmentAttachment, Submission, SubmissionFile
from assignments.tests.conftest import (
    make_assignment,
    make_attachment,
    make_submission,
    make_submission_file,
)
from assignments.uploads import attachment_upload_path, submission_upload_path
from content.models import Module

pytestmark = pytest.mark.django_db


def assert_rejected(constraint: str, create: Callable[[], object]) -> None:
    """ฐานข้อมูลต้องปฏิเสธ **ด้วยกฎชื่อนี้** (ตรวจชื่อด้วย กันกรณีแดงเพราะกฎข้ออื่นโดยบังเอิญ)"""
    with pytest.raises(IntegrityError, match=constraint), transaction.atomic():
        create()


# ---------- Assignment ----------


def test_assignment_defaults(course: Course) -> None:
    """งานใหม่: เป็นร่าง ไม่เคยเผยแพร่ ไม่มีกำหนดส่ง ไม่อยู่ในบทใด"""
    assignment = make_assignment(course)
    assert assignment.is_published is False
    assert assignment.published_at is None
    assert assignment.due_at is None
    assert assignment.module is None
    assert assignment.description == ""


@pytest.mark.parametrize("max_score", [0, -1])
def test_max_score_must_be_positive(course: Course, max_score: int) -> None:
    assert_rejected("max_score_positive", lambda: make_assignment(course, max_score=max_score))


@pytest.mark.parametrize("late_policy", ["", "deduct"])
def test_late_policy_must_be_chosen(course: Course, late_policy: str) -> None:
    """ต้องระบุว่าเลยกำหนดแล้วรับไหม — ไม่มีค่าเริ่มต้น และไม่มีแบบหักคะแนนอัตโนมัติ"""
    assert_rejected("late_policy_valid", lambda: make_assignment(course, late_policy=late_policy))


def test_published_needs_first_publish_time(course: Course) -> None:
    """เผยแพร่อยู่ต้องมีเวลาเผยแพร่ครั้งแรก ; ยกเลิกเผยแพร่แล้วเวลายังอยู่ได้ (ยังนับว่าเคยเผยแพร่)"""
    assert_rejected("published_has_time", lambda: make_assignment(course, is_published=True))
    make_assignment(course, is_published=True, published_at=timezone.now())
    make_assignment(course, is_published=False, published_at=timezone.now())


def test_deleting_module_keeps_assignment(course: Course) -> None:
    """ลบบท → งานยังอยู่ แค่ไม่ผูกกับบทแล้ว (SET_NULL)"""
    module = Module.objects.create(course=course, title="บทที่ 4")
    assignment = make_assignment(course, module=module)
    module.delete()
    assignment.refresh_from_db()
    assert assignment.module is None


# ---------- Submission ----------


def test_submission_defaults(course: Course, student: User) -> None:
    """ส่งแล้ว = รอตรวจ ยังไม่มีคะแนน ไม่ใช่ส่งช้า"""
    submission = make_submission(make_assignment(course), student)
    assert submission.status == Submission.Status.SUBMITTED
    assert submission.is_late is False
    assert submission.score is None
    assert submission.graded_at is None


def test_one_submission_per_student_per_assignment(course: Course, student: User) -> None:
    """ผู้เรียน 1 คนมีการส่งแถวเดียวต่องาน (ส่งใหม่ = แก้แถวเดิม) ; งานอื่นส่งได้ตามปกติ"""
    assignment = make_assignment(course)
    make_submission(assignment, student)
    assert_rejected("submission_unique", lambda: make_submission(assignment, student))
    make_submission(make_assignment(course, title="งานที่ 2"), student)


def test_score_cannot_be_negative_but_zero_is_allowed(course: Course, student: User) -> None:
    assignment = make_assignment(course)
    graded = {"status": "graded", "graded_at": timezone.now()}
    assert_rejected(
        "score_not_negative",
        lambda: make_submission(assignment, student, score=Decimal("-0.5"), **graded),
    )
    make_submission(assignment, student, score=0, **graded)


@pytest.mark.parametrize(
    ("status", "has_score", "has_graded_at"),
    [
        ("graded", False, False),
        ("graded", True, False),
        ("graded", False, True),
        ("submitted", True, False),  # ยังไม่ตรวจ ต้องไม่มีคะแนนค้าง
        ("submitted", False, True),
        ("late", False, False),  # ส่งช้าดูจาก is_late ไม่ใช่สถานะ
    ],
)
def test_grade_must_match_status(
    course: Course, student: User, status: str, has_score: bool, has_graded_at: bool
) -> None:
    """ตรวจแล้ว ⇔ มีทั้งคะแนนและเวลาที่ตรวจ ; รอตรวจ ⇔ ไม่มีทั้งคู่"""
    assert_rejected(
        "grade_matches_status",
        lambda: make_submission(
            make_assignment(course),
            student,
            status=status,
            score=9 if has_score else None,
            graded_at=timezone.now() if has_graded_at else None,
        ),
    )


def test_deleting_grader_keeps_grade(course: Course, student: User) -> None:
    """บัญชีผู้ตรวจถูกลบ → คะแนนยังอยู่และยังนับว่าตรวจแล้ว"""
    grader = User.objects.create_user(
        email="grader@example.com",
        student_or_staff_id="GRADER1",
        password="x-strong-pass-1",
        role=User.Role.TEACHER,
    )
    submission = make_submission(
        make_assignment(course),
        student,
        status="graded",
        score=9,
        graded_at=timezone.now(),
        graded_by=grader,
    )
    grader.delete()
    submission.refresh_from_db()
    assert submission.graded_by is None
    assert submission.status == "graded"
    assert submission.score == 9


def test_submitted_work_protects_assignment_course_and_student(
    course: Course, student: User
) -> None:
    """มีคนส่งแล้ว ลบงาน / รายวิชา / บัญชีผู้เรียนไม่ได้ — กันหลักฐานและคะแนนหาย"""
    assignment = make_assignment(course)
    make_submission(assignment, student)
    for target in (assignment, course, student):
        with pytest.raises(ProtectedError), transaction.atomic():
            target.delete()


def test_submission_counts_as_linked_user_data(course: Course, student: User) -> None:
    """หน้าจัดการผู้ใช้ (คห1) นับการส่งงานเป็นข้อมูลผูกโดยอัตโนมัติ → ไม่ให้ลบบัญชีถาวร"""
    assert user_has_linked_data(student) is False
    make_submission(make_assignment(course), student)
    assert user_has_linked_data(student) is True


# ---------- ไฟล์ ----------


def test_files_need_complete_metadata(course: Course, student: User) -> None:
    """1 แถว = 1 ไฟล์ ต้องมีตำแหน่ง / ชื่อเดิม / ขนาด / ชนิดครบ ทั้งไฟล์โจทย์และไฟล์ที่ส่ง"""
    assignment = make_assignment(course)
    submission = make_submission(assignment, student)
    complete = {"file_url": "x/a.py", "file_name": "a.py", "file_size": 5, "mime_type": "text/x"}
    for model, parent in (
        (AssignmentAttachment, {"assignment": assignment}),
        (SubmissionFile, {"submission": submission}),
    ):
        for field in ("file_url", "file_name", "mime_type"):
            values = {**parent, **complete, field: ""}
            assert_rejected("file_complete", lambda m=model, v=values: m.objects.create(**v))
        values = {**parent, **complete, "file_size": None}
        assert_rejected("file_size", lambda m=model, v=values: m.objects.create(**v))
        model.objects.create(**parent, **complete)


def test_upload_paths_are_random_names_under_course(course: Course, student: User) -> None:
    """ชื่อไฟล์สุ่ม แยกโฟลเดอร์โจทย์ / งานที่ส่ง และแยกตามรายวิชา นามสกุลตัวพิมพ์เล็ก"""
    assignment = make_assignment(course)
    submission = make_submission(assignment, student)
    attachment = attachment_upload_path(AssignmentAttachment(assignment=assignment), "Homework.PDF")
    sent = submission_upload_path(SubmissionFile(submission=submission), "my notebook.ipynb")
    assert attachment.startswith(f"assignments/{course.pk}/")
    assert attachment.endswith(".pdf")
    assert "Homework" not in attachment
    assert sent.startswith(f"submissions/{course.pk}/")
    assert sent.endswith(".ipynb")
    assert "notebook" not in sent
    assert sent != submission_upload_path(
        SubmissionFile(submission=submission), "my notebook.ipynb"
    )


def test_deleting_assignment_deletes_attachment_files(
    course: Course, media_in_tmp: Path, django_capture_on_commit_callbacks
) -> None:
    """ลบงาน → ไฟล์ประกอบโจทย์ถูกลบจากที่เก็บไฟล์ด้วย (หลังบันทึกเสร็จเท่านั้น)"""
    assignment = make_assignment(course)
    path = media_in_tmp / make_attachment(assignment).file_url.name
    assert path.exists()

    with django_capture_on_commit_callbacks(execute=True):
        assignment.delete()
        assert path.exists()  # ยังไม่บันทึกเสร็จ → ไฟล์ต้องยังอยู่

    assert not path.exists()
    assert not Assignment.objects.exists()


def test_replacing_submission_files_deletes_old_files(
    course: Course, student: User, media_in_tmp: Path, django_capture_on_commit_callbacks
) -> None:
    """ส่งใหม่ = ลบแถวไฟล์ชุดเดิม → ไฟล์เดิมหายจากที่เก็บไฟล์ ไฟล์ใหม่ยังอยู่"""
    submission = make_submission(make_assignment(course), student)
    old = [make_submission_file(submission, name) for name in ("a.py", "b.py")]
    new = make_submission_file(submission, "c.py")

    with django_capture_on_commit_callbacks(execute=True):
        submission.files.filter(pk__in=[f.pk for f in old]).delete()

    assert not any((media_in_tmp / f.file_url.name).exists() for f in old)
    assert (media_in_tmp / new.file_url.name).exists()
