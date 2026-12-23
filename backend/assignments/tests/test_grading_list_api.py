"""
test API หน้าตรวจงาน — รายชื่อผู้ส่ง + งานของผู้เรียน 1 คน (ขั้น 6.6)
GET …/assignments/{id}/submissions/ และ …/submissions/{id ผู้เรียน}/
กติกาจาก docs/decisions/block-6.md หัวข้อ "หน้าตรวจ (ขั้น 6.6)" และ docs/api.md §15
"""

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
    make_submission,
    make_submission_file,
)
from content.tests.conftest import client_for
from enrollment.models import Enrollment

pytestmark = pytest.mark.django_db


def learner(number: str, first_name: str = "ผู้เรียน") -> User:
    """ผู้เรียนสมมติ ; รหัส = number"""
    return make_user(
        f"s{number}@example.com",
        User.Role.STUDENT,
        student_or_staff_id=number,
        first_name=first_name,
    )


def graded(submission: Submission, score: str = "9.50") -> Submission:
    """ทำให้การส่งเป็น "ตรวจแล้ว" ตรง ๆ ในฐานข้อมูล"""
    submission.status = Submission.Status.GRADED
    submission.score = score
    submission.graded_at = timezone.now()
    submission.save()
    return submission


def list_url(course: Course, assignment: Assignment) -> str:
    return assignments_url(course, f"{assignment.pk}/submissions/")


def detail_url(course: Course, assignment: Assignment, student_id: str) -> str:
    return assignments_url(course, f"{assignment.pk}/submissions/{student_id}/")


@pytest.fixture
def assignment(course: Course) -> Assignment:
    return make_assignment(course, is_published=True, published_at=timezone.now())


@pytest.fixture
def classroom(course: Course, assignment: Assignment) -> dict[str, User]:
    """
    ห้องตัวอย่าง 5 คน: รอตรวจ (ตรงเวลา) / รอตรวจ (ส่งช้า) / ตรวจแล้ว (ส่งช้า) / ยังไม่ส่ง / ถอนแล้ว (เคยส่ง)
    สร้างไม่เรียงรหัส เพื่อตรวจว่าคำตอบเรียงตามรหัสนักศึกษา
    """
    people = {
        "not_submitted": learner("670510104"),
        "graded_late": learner("670510103"),
        "pending": learner("670510101"),
        "pending_late": learner("670510102"),
        "withdrawn": learner("670510100"),
    }
    for person in people.values():
        enroll(course, person)
    Enrollment.objects.filter(student=people["withdrawn"]).update(
        status=Enrollment.Status.DROPPED, dropped_at=timezone.now()
    )
    make_submission(assignment, people["pending"])
    make_submission(assignment, people["pending_late"], is_late=True)
    graded(make_submission(assignment, people["graded_late"], is_late=True))
    graded(make_submission(assignment, people["withdrawn"]))
    return people


class TestSubmissionList:
    def test_lists_active_students_in_id_order_with_status(
        self, teacher_client: APIClient, course: Course, assignment: Assignment, classroom
    ) -> None:
        """รายชื่อ = คนที่กำลังเรียน เรียงตามรหัส ; คนที่ถอนแล้วไม่อยู่ในรายชื่อ"""
        response = teacher_client.get(list_url(course, assignment))
        assert response.status_code == 200
        rows = response.data["results"]
        assert [row["student"]["id"] for row in rows] == [
            "670510101",
            "670510102",
            "670510103",
            "670510104",
        ]
        assert [row["status"] for row in rows] == ["pending", "pending", "graded", "not_submitted"]
        assert rows[3]["submission"] is None
        assert rows[2]["submission"]["score"] == "9.50"
        assert rows[1]["submission"]["is_late"] is True
        assert "server_now" in response.data

    def test_summary_counts_late_inside_other_groups(
        self, teacher_client: APIClient, course: Course, assignment: Assignment, classroom
    ) -> None:
        """ส่งช้านับซ้อนกับรอตรวจ / ตรวจแล้ว ; ทั้งหมด = รอตรวจ + ตรวจแล้ว + ยังไม่ส่ง"""
        summary = teacher_client.get(list_url(course, assignment)).data["summary"]
        assert summary == {"all": 4, "pending": 2, "graded": 1, "late": 2, "not_submitted": 1}

    def test_row_has_no_files_or_note(
        self, teacher_client: APIClient, course: Course, assignment: Assignment, classroom
    ) -> None:
        """แถวในรายชื่อเป็นแบบย่อ — ไฟล์ / หมายเหตุอยู่ในหน้าของผู้เรียนแต่ละคน"""
        row = teacher_client.get(list_url(course, assignment)).data["results"][0]
        assert set(row["submission"]) == {
            "id",
            "status",
            "submitted_at",
            "is_late",
            "score",
            "graded_at",
        }

    def test_query_count_does_not_grow_with_students(
        self, teacher_client: APIClient, course: Course, assignment: Assignment, classroom
    ) -> None:
        """จำนวนคำสั่งฐานข้อมูลคงที่ ไม่ว่ามีกี่คน (ใช้หน่วยความจำ / เวลาน้อย)"""
        with CaptureQueriesContext(connection) as before:
            teacher_client.get(list_url(course, assignment))
        for number in range(670510200, 670510210):
            person = learner(str(number))
            enroll(course, person)
            make_submission(assignment, person)
        with CaptureQueriesContext(connection) as after:
            teacher_client.get(list_url(course, assignment))
        assert len(after) == len(before)

    def test_admin_can_view(
        self, admin: User, course: Course, assignment: Assignment, classroom
    ) -> None:
        response = client_for(admin).get(list_url(course, assignment))
        assert response.status_code == 200

    def test_closed_course_can_still_be_viewed(
        self, teacher_client: APIClient, course: Course, assignment: Assignment, classroom
    ) -> None:
        course.is_closed = True
        course.save()
        assert teacher_client.get(list_url(course, assignment)).status_code == 200

    @pytest.mark.parametrize("who", ["other_teacher", "student"])
    def test_others_get_404(
        self, request, who: str, course: Course, assignment: Assignment, classroom
    ) -> None:
        """ผู้สอนวิชาอื่น / ผู้เรียน (แม้กำลังเรียนในวิชา) → ไม่พบ"""
        user = request.getfixturevalue(who)
        if who == "student":
            enroll(course, user)
        assert client_for(user).get(list_url(course, assignment)).status_code == 404

    def test_assignment_of_another_course_is_404(
        self, teacher_client: APIClient, teacher: User, course: Course, assignment: Assignment
    ) -> None:
        other = make_course(teacher, code="204112")
        assert teacher_client.get(list_url(other, assignment)).status_code == 404


class TestStudentSubmission:
    def test_returns_full_submission_with_files(
        self,
        teacher_client: APIClient,
        course: Course,
        assignment: Assignment,
        classroom,
        media_in_tmp: Path,
    ) -> None:
        person = classroom["pending"]
        submission = Submission.objects.get(assignment=assignment, student=person)
        submission.note = "รันแล้วได้ผลตามภาพครับ"
        submission.save()
        make_submission_file(submission, "calculate_gpa.py")
        response = teacher_client.get(detail_url(course, assignment, person.pk))
        assert response.status_code == 200
        assert response.data["student"]["student_or_staff_id"] == "670510101"
        data = response.data["submission"]
        assert data["status"] == "submitted"
        assert data["note"] == "รันแล้วได้ผลตามภาพครับ"
        assert [file["file_name"] for file in data["files"]] == ["calculate_gpa.py"]
        assert data["files"][0]["file_link"]
        assert data["score"] is None
        assert data["graded_by_name"] is None

    def test_graded_submission_shows_score_feedback_and_grader(
        self,
        teacher_client: APIClient,
        teacher: User,
        course: Course,
        assignment: Assignment,
        classroom,
    ) -> None:
        submission = Submission.objects.get(assignment=assignment, student=classroom["graded_late"])
        submission.feedback = "ดีมาก"
        submission.graded_by = teacher
        submission.save()
        data = teacher_client.get(detail_url(course, assignment, "670510103")).data["submission"]
        assert data["score"] == "9.50"
        assert data["feedback"] == "ดีมาก"
        assert data["graded_by_name"] == "กมล ศรีวงศ์"

    def test_not_submitted_returns_student_with_null_submission(
        self, teacher_client: APIClient, course: Course, assignment: Assignment, classroom
    ) -> None:
        """board C6GradingNotSubmitted — หน้าเว็บยังต้องได้ชื่อผู้เรียน"""
        response = teacher_client.get(detail_url(course, assignment, "670510104"))
        assert response.status_code == 200
        assert response.data["student"]["id"] == "670510104"
        assert response.data["submission"] is None

    def test_withdrawn_or_unknown_student_is_404(
        self, teacher_client: APIClient, course: Course, assignment: Assignment, classroom
    ) -> None:
        assert teacher_client.get(detail_url(course, assignment, "670510100")).status_code == 404
        assert teacher_client.get(detail_url(course, assignment, "999999999")).status_code == 404

    def test_admin_can_view_but_other_teacher_cannot(
        self, admin: User, other_teacher: User, course: Course, assignment: Assignment, classroom
    ) -> None:
        url = detail_url(course, assignment, "670510101")
        assert client_for(admin).get(url).status_code == 200
        assert client_for(other_teacher).get(url).status_code == 404
