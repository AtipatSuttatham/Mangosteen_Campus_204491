"""
test API ส่งงานของผู้เรียน (ขั้น 6.5) — POST …/assignments/{id}/submission/
กติกาจาก docs/decisions/block-6.md: ตารางกติกาการส่ง (งถ2), ไฟล์ที่รับ (งต1), ส่งทั้งชุดในคำขอเดียว (งภ1),
ไม่มีการยกเลิกการส่ง (งม1), ไม่ถือล็อกระหว่างเก็บไฟล์ (กป1) ; docs/api.md §14
"""

from datetime import timedelta
from pathlib import Path
from unittest import mock

import pytest
from django.core.files.storage import FileSystemStorage
from django.utils import timezone
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import enroll, make_user
from accounts.models import User
from assignments import student_services
from assignments.file_types import SUBMISSION_MAX
from assignments.models import Assignment, Submission, SubmissionFile
from assignments.student_views import SubmissionView
from assignments.tests.conftest import (
    assignments_url,
    make_assignment,
    make_submission,
    make_submission_file,
)
from content.tests.conftest import client_for
from content.tests.samples import upload

pytestmark = pytest.mark.django_db

PAST = timedelta(hours=-1)
FUTURE = timedelta(days=1)
CODE = b"def gpa(scores):\n    return sum(scores) / len(scores)\n"


@pytest.fixture(autouse=True)
def temporary_media(media_in_tmp: Path) -> Path:
    """ทุก test ในไฟล์นี้เก็บไฟล์จริง — เก็บในโฟลเดอร์ชั่วคราว"""
    return media_in_tmp


@pytest.fixture
def open_course(course: Course, student: User) -> Course:
    """วิชาที่เผยแพร่แล้ว + student กำลังเรียน"""
    course.is_published = True
    course.save()
    enroll(course, student)
    return course


@pytest.fixture
def me(student: User) -> APIClient:
    return client_for(student)


def published(course: Course, due: timedelta | None = FUTURE, **fields) -> Assignment:
    """งานที่เผยแพร่แล้ว ; due = เวลาจากตอนนี้ถึงกำหนดส่ง (None = ไม่มีกำหนดส่ง)"""
    due_at = timezone.now() + due if due is not None else None
    return make_assignment(
        course, is_published=True, published_at=timezone.now(), due_at=due_at, **fields
    )


def submit(
    client: APIClient,
    assignment: Assignment,
    files: list | None = None,
    **fields,
) -> Response:
    """ส่งงาน (ไม่ส่ง files = ไฟล์โค้ด 1 ไฟล์)"""
    if files is None:
        files = [upload("gpa.py", CODE)]
    url = assignments_url(assignment.course, f"{assignment.pk}/submission/")
    return client.post(url, {"files": files, **fields}, format="multipart")


def stored_files(root: Path) -> list[Path]:
    return [path for path in root.rglob("*") if path.is_file()]


# ---------- ส่งครั้งแรก / ส่งใหม่ ----------


def test_first_submission(
    me: APIClient, open_course: Course, student: User, temporary_media: Path
) -> None:
    assignment = published(open_course)
    files = [upload("gpa.py", CODE), upload("รายงาน.docx"), upload("ภาพ.JPG")]
    response = submit(me, assignment, files, note="  ส่งครับ  ")

    assert response.status_code == 201
    mine = response.data["my_submission"]
    assert (mine["status"], mine["is_late"], mine["note"]) == ("submitted", False, "ส่งครับ")
    assert [f["file_name"] for f in mine["files"]] == ["gpa.py", "รายงาน.docx", "ภาพ.JPG"]
    assert mine["files"][0]["mime_type"] == "text/x-python"
    # ชื่อไฟล์บนที่เก็บสุ่มใหม่ และอยู่ในโฟลเดอร์ submissions/<id วิชา>/
    names = [Path(f.file_url.name) for f in SubmissionFile.objects.all()]
    assert all(name.parts[:2] == ("submissions", open_course.pk) for name in names)
    assert "gpa" not in names[0].name
    assert len(stored_files(temporary_media)) == 3


def test_resubmit_replaces_the_whole_set(
    me: APIClient,
    open_course: Course,
    temporary_media: Path,
    django_capture_on_commit_callbacks,
) -> None:
    """ส่งใหม่ = แทนที่ไฟล์ทั้งชุดในแถวเดิม ; ไฟล์ชุดเดิมถูกลบจากที่เก็บหลังบันทึกเสร็จ (1 คน 1 แถว)"""
    assignment = published(open_course)
    assert submit(me, assignment, [upload("v1.py", CODE), upload("โจทย์.txt")]).status_code == 201
    with django_capture_on_commit_callbacks(execute=True):
        response = submit(me, assignment, [upload("v2.py", CODE)])

    assert response.status_code == 200
    assert [f["file_name"] for f in response.data["my_submission"]["files"]] == ["v2.py"]
    assert Submission.objects.count() == 1
    assert len(stored_files(temporary_media)) == 1


def test_resubmit_note_replaces_old_note(me: APIClient, open_course: Course) -> None:
    assignment = published(open_course)
    submit(me, assignment, note="รอบแรก")
    assert submit(me, assignment).data["my_submission"]["note"] == ""


def test_teacher_sees_the_submission_in_counts(
    me: APIClient, teacher_client: APIClient, open_course: Course
) -> None:
    assignment = published(open_course)
    submit(me, assignment)
    row = teacher_client.get(assignments_url(open_course)).data[0]
    assert (row["submitted_count"], row["pending_count"]) == (1, 1)


# ---------- กติกาการส่ง (งถ2) ----------


def test_on_time_then_late_resubmit_becomes_late(me: APIClient, open_course: Course) -> None:
    """เคยส่งทันแล้วส่งใหม่หลังกำหนด → ส่งช้า (ไฟล์เดิมถูกแทนที่แล้ว)"""
    assignment = published(open_course)
    assert submit(me, assignment).data["my_submission"]["is_late"] is False

    assignment.due_at = timezone.now() - timedelta(minutes=1)
    assignment.save()
    response = submit(me, assignment, confirm_late="true")
    assert (response.status_code, response.data["my_submission"]["is_late"]) == (200, True)


def test_late_submission_needs_confirmation(me: APIClient, open_course: Course) -> None:
    """เลยกำหนด + รับส่งช้า: ไม่ยืนยัน → 409 (ไม่มีอะไรถูกบันทึก) ; ยืนยันแล้ว → ส่งช้า"""
    assignment = published(open_course, PAST)
    response = submit(me, assignment)
    assert (response.status_code, response.data["code"]) == (
        409,
        "submission_late_confirm_required",
    )
    assert not Submission.objects.exists()

    response = submit(me, assignment, confirm_late="true")
    assert (response.status_code, response.data["my_submission"]["is_late"]) == (201, True)


def test_confirm_late_is_ignored_when_on_time(me: APIClient, open_course: Course) -> None:
    response = submit(me, published(open_course), confirm_late="true")
    assert response.data["my_submission"]["is_late"] is False


def test_no_due_date_is_never_late(me: APIClient, open_course: Course) -> None:
    response = submit(me, published(open_course, None))
    assert (response.status_code, response.data["my_submission"]["is_late"]) == (201, False)


def test_closed_after_due_keeps_existing_work(
    me: APIClient, open_course: Course, student: User
) -> None:
    """เลยกำหนด + ปิดรับ → ส่ง / ส่งใหม่ไม่ได้ แม้ยืนยันส่งช้า ; งานที่ส่งไว้ก่อนหน้ายังอยู่"""
    assignment = published(open_course, PAST, late_policy="closed_after_due")
    earlier = make_submission(assignment, student)
    make_submission_file(earlier, "ส่งทัน.py")

    response = submit(me, assignment, confirm_late="true")
    assert (response.status_code, response.data["code"]) == (409, "submission_closed")
    assert list(earlier.files.values_list("file_name", flat=True)) == ["ส่งทัน.py"]


@pytest.mark.parametrize(
    ("setup", "code"),
    [
        ("graded", "submission_already_graded"),
        ("unpublished", "assignment_not_published"),
        ("course_closed", "course_closed"),
    ],
)
def test_cannot_submit(
    me: APIClient, open_course: Course, student: User, setup: str, code: str
) -> None:
    assignment = published(open_course)
    if setup == "graded":
        make_submission(assignment, student, status="graded", score=7, graded_at=timezone.now())
    elif setup == "unpublished":
        # ยกเลิกเผยแพร่หลังผู้เรียนส่งแล้ว — ยังเห็นงาน แต่ส่งใหม่ไม่ได้
        make_submission(assignment, student)
        assignment.is_published = False
        assignment.save()
    else:
        open_course.is_closed = True
        open_course.save()

    response = submit(me, assignment)
    assert (response.status_code, response.data["code"]) == (409, code)
    assert not SubmissionFile.objects.exists()


def test_graded_while_files_were_being_stored(
    me: APIClient, open_course: Course, student: User, temporary_media: Path
) -> None:
    """
    กป1: ผู้สอนตรวจเสร็จระหว่างที่ไฟล์กำลังเก็บ → ตรวจซ้ำตอนล็อกแล้วปฏิเสธ
    คะแนนที่ให้ไปแล้วไม่ถูกเปลี่ยน และไฟล์ที่เพิ่งเก็บถูกลบทิ้ง
    """
    assignment = published(open_course)
    submission = make_submission(assignment, student)
    real_store = student_services.store_submission_files

    def store_then_grade(*args):
        result = real_store(*args)
        Submission.objects.filter(pk=submission.pk).update(
            status="graded", score=9, graded_at=timezone.now()
        )
        return result

    with mock.patch.object(student_services, "store_submission_files", store_then_grade):
        response = submit(me, assignment)

    assert response.data["code"] == "submission_already_graded"
    submission.refresh_from_db()
    assert (submission.status, submission.score) == ("graded", 9)
    assert not stored_files(temporary_media)


@pytest.fixture
def due_passes_during_upload(monkeypatch: pytest.MonkeyPatch) -> None:
    """จำลองเน็ตช้า: เซิร์ฟเวอร์เริ่มรับคำขอก่อนกำหนด แต่ถึงกำหนดส่งพอดีตอนกำลังอ่านไฟล์"""

    class SlowParser(MultiPartParser):
        def parse(self, *args, **kwargs):
            Assignment.objects.update(due_at=timezone.now())
            return super().parse(*args, **kwargs)

    monkeypatch.setattr(SubmissionView, "parser_classes", [SlowParser])


@pytest.mark.parametrize("policy", ["accept_late", "closed_after_due"])
def test_upload_started_before_due_is_on_time(
    me: APIClient, open_course: Course, due_passes_during_upload: None, policy: str
) -> None:
    """เริ่มส่งก่อนกำหนด ไฟล์มาถึงครบหลังกำหนด → ส่งตรงเวลา เวลาส่ง = ตอนเซิร์ฟเวอร์เริ่มรับคำขอ"""
    assignment = published(open_course, late_policy=policy)
    response = submit(me, assignment)
    assert (response.status_code, response.data["my_submission"]["is_late"]) == (201, False)
    assignment.refresh_from_db()
    assert Submission.objects.get().submitted_at < assignment.due_at


def test_resubmit_started_before_due_stays_on_time(
    me: APIClient, open_course: Course, student: User, due_passes_during_upload: None
) -> None:
    """ส่งใหม่ก็นับแบบเดียวกัน — ชุดใหม่แทนชุดเดิมได้ และไม่กลายเป็นส่งช้า"""
    assignment = published(open_course, late_policy="closed_after_due")
    earlier = make_submission(assignment, student)
    make_submission_file(earlier, "เดิม.py")
    response = submit(me, assignment)
    assert (response.status_code, response.data["my_submission"]["is_late"]) == (200, False)
    assert list(earlier.files.values_list("file_name", flat=True)) == ["gpa.py"]


def test_upload_longer_than_limit_uses_finish_time(
    me: APIClient,
    open_course: Course,
    due_passes_during_upload: None,
    monkeypatch: pytest.MonkeyPatch,
    temporary_media: Path,
) -> None:
    """
    อัปโหลดนานเกินเพดาน → นับเวลาที่เสร็จ ; กันคนเปิดคำขอค้างไว้ก่อนกำหนดแล้วค่อยส่งเนื้องานทีหลัง
    (ใช้เพดานติดลบ = ทุกการอัปโหลดนานเกิน จะได้ไม่ต้องรอ 15 นาทีจริง)
    """
    monkeypatch.setattr(student_services, "UPLOAD_TIME_LIMIT", timedelta(seconds=-1))
    response = submit(me, published(open_course, late_policy="closed_after_due"))
    assert (response.status_code, response.data["code"]) == (409, "submission_closed")
    assert not Submission.objects.exists() and not stored_files(temporary_media)


def test_submission_time_limit() -> None:
    """ไม่เกิน 15 นาที = เวลาที่เริ่มรับคำขอ ; เกิน = เวลาที่อัปโหลดเสร็จ"""
    received = timezone.now()
    in_time, too_long = (
        received + timedelta(minutes=15),
        received + timedelta(minutes=15, seconds=1),
    )
    assert student_services.submission_time(received, in_time) == received
    assert student_services.submission_time(received, too_long) == too_long


def test_teacher_moves_due_earlier_while_files_were_being_stored(
    me: APIClient, open_course: Course
) -> None:
    """ผู้สอนเลื่อนกำหนดส่งมาก่อนเวลาที่เริ่มส่ง ระหว่างเก็บไฟล์ → ใช้กำหนดล่าสุด ขอให้ยืนยันส่งช้าก่อน"""
    assignment = published(open_course)
    real_store = student_services.store_submission_files

    def store_then_move_due(*args):
        result = real_store(*args)
        Assignment.objects.filter(pk=assignment.pk).update(
            due_at=timezone.now() - timedelta(hours=1)
        )
        return result

    with mock.patch.object(student_services, "store_submission_files", store_then_move_due):
        response = submit(me, assignment)
    assert response.data["code"] == "submission_late_confirm_required"
    assert not Submission.objects.exists()


# ---------- ไฟล์ (งต1 / งภ1) ----------


def test_files_are_required(me: APIClient, open_course: Course) -> None:
    response = submit(me, published(open_course), files=[])
    assert (response.status_code, response.data["code"]) == (400, "submission_files_required")


def test_at_most_five_files(me: APIClient, open_course: Course, temporary_media: Path) -> None:
    files = [upload(f"ข้อ{number}.py", CODE) for number in range(SUBMISSION_MAX + 1)]
    response = submit(me, published(open_course), files)
    assert (response.status_code, response.data["code"]) == (400, "submission_file_limit")
    assert response.data["max_files"] == SUBMISSION_MAX
    assert not stored_files(temporary_media)


@pytest.mark.parametrize(
    ("name", "data", "code"),
    [
        ("if-elif-else.mp4", None, "submission_file_type_not_allowed"),
        ("สรุป.mp3", None, "submission_file_type_not_allowed"),
        ("setup.exe", b"MZ", "submission_file_type_not_allowed"),
        ("ปลอม.pdf", b"not a pdf", "content_file_mismatch"),
        ("ว่าง.py", b"", "content_file_empty"),
    ],
)
def test_one_bad_file_rejects_the_whole_set(
    me: APIClient,
    open_course: Course,
    temporary_media: Path,
    name: str,
    data: bytes | None,
    code: str,
) -> None:
    """งภ1: ไฟล์ใดไม่ผ่าน → ไม่บันทึกทั้งชุด (ไฟล์ที่เก็บไปก่อนหน้าถูกลบ) และ error บอกชื่อไฟล์นั้น"""
    response = submit(me, published(open_course), [upload("gpa.py", CODE), upload(name, data)])
    assert (response.status_code, response.data["code"]) == (400, code)
    assert response.data["file_name"] == name
    assert not Submission.objects.exists() and not stored_files(temporary_media)


def test_failed_resubmit_keeps_previous_files(
    me: APIClient, open_course: Course, student: User, temporary_media: Path
) -> None:
    """ส่งใหม่ไม่สำเร็จ → งานชุดเดิมยังอยู่ครบ (ไม่หายระหว่างทาง)"""
    assignment = published(open_course)
    earlier = make_submission(assignment, student)
    make_submission_file(earlier, "เดิม.py")

    response = submit(me, assignment, [upload("ใหม่.py", CODE), upload("ปลอม.pdf", b"nope")])
    assert response.status_code == 400
    assert list(earlier.files.values_list("file_name", flat=True)) == ["เดิม.py"]
    assert len(stored_files(temporary_media)) == 1


def test_too_large_file(me: APIClient, open_course: Course, settings) -> None:
    settings.CONTENT_MAX_BYTES = 10
    response = submit(me, published(open_course), [upload("ใหญ่.py", b"x" * 11)])
    assert (response.status_code, response.data["code"]) == (400, "content_file_too_large")
    assert response.data["file_name"] == "ใหญ่.py"


@pytest.mark.parametrize(
    ("name", "data", "mime"),
    [
        ("lab.ipynb", b'{"cells": []}', "application/x-ipynb+json"),
        ("main.c", b"int main(void) { return 0; }", "text/x-c"),
        ("Main.java", b"class Main {}", "text/x-java"),
        ("คะแนน.csv", "ชื่อ,คะแนน\n".encode(), "text/csv"),
        ("โค้ดทั้งหมด.zip", None, "application/zip"),
    ],
)
def test_code_and_archive_types(
    me: APIClient, open_course: Course, name: str, data: bytes | None, mime: str
) -> None:
    response = submit(me, published(open_course), [upload(name, data)])
    assert response.status_code == 201
    assert response.data["my_submission"]["files"][0]["mime_type"] == mime


def test_storage_failure_returns_503(me: APIClient, open_course: Course) -> None:
    with mock.patch.object(FileSystemStorage, "_save", side_effect=OSError("full")):
        response = submit(me, published(open_course))
    assert (response.status_code, response.data["code"]) == (503, "file_upload_failed")
    assert not Submission.objects.exists()


def test_note_too_long(me: APIClient, open_course: Course) -> None:
    response = submit(me, published(open_course), note="ก" * 2001)
    assert (response.status_code, response.data["fields"]) == (400, {"note": ["max_length"]})


# ---------- สิทธิ์ ----------


def test_draft_or_other_students_are_not_found(
    open_course: Course, teacher: User, admin: User
) -> None:
    """งานร่าง → 404 ; ผู้สอน / ผู้ดูแลระบบ / ผู้เรียนที่ไม่ได้เรียนวิชานี้ → 404 (ไม่ได้ลงทะเบียน)"""
    stranger = make_user("s670510777@example.com", User.Role.STUDENT)
    assignment = published(open_course)
    for user in (teacher, admin, stranger):
        assert submit(client_for(user), assignment).status_code == 404, user
    draft = make_assignment(open_course)
    enrolled = make_user("s670510778@example.com", User.Role.STUDENT)
    enroll(open_course, enrolled)
    assert submit(client_for(enrolled), draft).status_code == 404
    assert not Submission.objects.exists()


def test_anonymous_gets_401(open_course: Course) -> None:
    assert submit(APIClient(), published(open_course)).status_code == 401


def test_there_is_no_way_to_withdraw_a_submission(
    me: APIClient, open_course: Course, student: User
) -> None:
    """งม1: ไม่มีการยกเลิกการส่ง — DELETE ที่อยู่การส่งไม่รองรับ"""
    assignment = published(open_course)
    make_submission(assignment, student)
    url = assignments_url(open_course, f"{assignment.pk}/submission/")
    assert me.delete(url).status_code == 405
    assert Submission.objects.exists()
