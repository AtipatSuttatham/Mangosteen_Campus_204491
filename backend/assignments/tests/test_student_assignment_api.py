"""
test API งานฝั่งผู้เรียน — รายการ / รายละเอียด (ขั้น 6.5)
กติกาจาก docs/decisions/block-6.md (งถ2 + หัวข้อขั้น 6.5) และ docs/api.md §14
"""

from datetime import timedelta
from pathlib import Path

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import enroll, make_course, make_user
from accounts.models import User
from assignments.models import Assignment, Submission
from assignments.tests.conftest import (
    assignments_url,
    make_assignment,
    make_attachment,
    make_submission,
    make_submission_file,
)
from content.tests.conftest import client_for
from enrollment.models import Enrollment

pytestmark = pytest.mark.django_db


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


def published(course: Course, **fields) -> Assignment:
    return make_assignment(course, is_published=True, published_at=timezone.now(), **fields)


def by_id(response) -> dict[int, dict]:
    return {row["id"]: row for row in response.data}


# ---------- ใครเห็นอะไร ----------


def test_list_shows_published_and_my_unpublished_work(
    me: APIClient, open_course: Course, student: User
) -> None:
    """เห็นงานที่เผยแพร่อยู่ + งานที่เคยส่งแล้วถูกยกเลิกเผยแพร่ ; งานร่างไม่เห็น"""
    shown = published(open_course, title="เผยแพร่อยู่")
    make_assignment(open_course, title="ร่าง")
    withdrawn = make_assignment(open_course, title="ยกเลิกเผยแพร่", published_at=timezone.now())
    make_submission(withdrawn, student)
    make_assignment(open_course, title="ยกเลิกเผยแพร่ ไม่เคยส่ง", published_at=timezone.now())

    response = me.get(assignments_url(open_course))
    assert response.status_code == 200
    assert [row["id"] for row in response.data] == [shown.pk, withdrawn.pk]
    # ฉบับผู้เรียน: ไม่มีตัวเลขสรุปของผู้สอน
    assert "submitted_count" not in response.data[0]


def test_list_has_only_my_submission(me: APIClient, open_course: Course, student: User) -> None:
    """การส่งของเพื่อนไม่หลุดมา (ทั้งตัวงานและจำนวน)"""
    assignment = published(open_course)
    friend = make_user("s670510999@example.com", User.Role.STUDENT)
    enroll(open_course, friend)
    make_submission(assignment, friend)

    row = me.get(assignments_url(open_course)).data[0]
    assert row["my_submission"] is None


def test_detail_with_attachments_and_my_files(
    me: APIClient, open_course: Course, student: User, media_in_tmp: Path
) -> None:
    assignment = published(open_course, description="เขียนฟังก์ชัน gpa()")
    make_attachment(assignment)
    submission = make_submission(assignment, student, note="ส่งครับ")
    make_submission_file(submission)

    data = me.get(assignments_url(open_course, f"{assignment.pk}/")).data
    assert data["description"] == "เขียนฟังก์ชัน gpa()"
    assert [a["file_name"] for a in data["attachments"]] == ["โจทย์.pdf"]
    mine = data["my_submission"]
    assert (mine["status"], mine["note"], mine["is_late"]) == ("submitted", "ส่งครับ", False)
    assert [f["file_name"] for f in mine["files"]] == ["gpa.py"]
    assert mine["files"][0]["download_link"]


def test_score_is_hidden_until_graded(me: APIClient, open_course: Course, student: User) -> None:
    """ผู้เรียนเห็นคะแนน / ข้อเสนอแนะเมื่อผู้สอนบันทึกการตรวจแล้วเท่านั้น"""
    pending = published(open_course)
    make_submission(pending, student, feedback="ร่างข้อเสนอแนะ")
    graded = published(open_course)
    make_submission(
        graded,
        student,
        status=Submission.Status.GRADED,
        score="8.50",
        feedback="ดีมาก",
        graded_at=timezone.now(),
    )

    rows = by_id(me.get(assignments_url(open_course)))
    assert (
        rows[pending.pk]["my_submission"]["score"],
        rows[pending.pk]["my_submission"]["feedback"],
    ) == (
        None,
        "",
    )
    assert (
        rows[graded.pk]["my_submission"]["score"],
        rows[graded.pk]["my_submission"]["feedback"],
    ) == (
        "8.50",
        "ดีมาก",
    )


@pytest.mark.parametrize("case", ["draft", "other_course", "missing"])
def test_detail_not_found(me: APIClient, open_course: Course, teacher: User, case: str) -> None:
    if case == "draft":
        target = make_assignment(open_course).pk
    elif case == "other_course":
        target = published(make_course(teacher, code="204112")).pk
    else:
        target = 999999
    assert me.get(assignments_url(open_course, f"{target}/")).status_code == 404


@pytest.mark.parametrize("case", ["unpublished_course", "dropped", "not_enrolled"])
def test_course_not_reachable(student: User, teacher: User, case: str) -> None:
    """ไม่ได้เรียนอยู่ / วิชายังไม่เผยแพร่ → 404 ทั้งรายการและรายละเอียด (ไม่บอกว่าวิชามีอยู่)"""
    course = make_course(teacher, is_published=case != "unpublished_course")
    if case == "unpublished_course":
        enroll(course, student)
    elif case == "dropped":
        enroll(course, student, status=Enrollment.Status.DROPPED, dropped_at=timezone.now())
    assignment = published(course)
    client = client_for(student)
    assert client.get(assignments_url(course)).status_code == 404
    assert client.get(assignments_url(course, f"{assignment.pk}/")).status_code == 404


def test_teacher_still_gets_teacher_view(teacher_client: APIClient, open_course: Course) -> None:
    published(open_course)
    assert "submitted_count" in teacher_client.get(assignments_url(open_course)).data[0]


# ---------- ส่งได้ไหม (คำนวณที่เซิร์ฟเวอร์ — งถ2) ----------


def state(me: APIClient, assignment: Assignment) -> tuple:
    data = me.get(assignments_url(assignment.course, f"{assignment.pk}/")).data
    return data["is_past_due"], data["submit_block"], data["would_be_late"]


def test_submit_state_matrix(me: APIClient, open_course: Course, student: User) -> None:
    past = timezone.now() - timedelta(hours=1)
    future = timezone.now() + timedelta(days=1)

    assert state(me, published(open_course, due_at=future)) == (False, None, False)
    assert state(me, published(open_course, due_at=None)) == (False, None, False)
    assert state(me, published(open_course, due_at=past)) == (True, None, True)
    closed = published(open_course, due_at=past, late_policy="closed_after_due")
    assert state(me, closed) == (True, "submission_closed", False)

    graded = published(open_course, due_at=future)
    make_submission(graded, student, status="graded", score=5, graded_at=timezone.now())
    assert state(me, graded) == (False, "submission_already_graded", False)

    withdrawn = make_assignment(open_course, published_at=past)
    make_submission(withdrawn, student)
    assert state(me, withdrawn) == (False, "assignment_not_published", False)


def test_closed_course_blocks_before_anything_else(me: APIClient, open_course: Course) -> None:
    """วิชาปิดแล้วบอก "วิชาปิด" แม้งานจะเลยกำหนดด้วย"""
    assignment = published(open_course, due_at=timezone.now() - timedelta(hours=1))
    open_course.is_closed = True
    open_course.save()
    assert state(me, assignment) == (True, "course_closed", False)


def test_list_query_count_does_not_grow(
    me: APIClient, open_course: Course, student: User, media_in_tmp: Path
) -> None:
    """จำนวนคำสั่งฐานข้อมูลคงที่ ไม่ว่ามีกี่งาน (กันรายการช้าเมื่อวิชามีงานมาก)"""

    def add_one() -> None:
        assignment = published(open_course)
        make_attachment(assignment)
        make_submission_file(make_submission(assignment, student))

    def count() -> int:
        with CaptureQueriesContext(connection) as queries:
            assert me.get(assignments_url(open_course)).status_code == 200
        return len(queries)

    add_one()
    first = count()
    add_one()
    add_one()
    assert count() == first
