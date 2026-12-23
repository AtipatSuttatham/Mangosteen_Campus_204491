"""
test API บันทึกคะแนนงาน (ขั้น 6.6) — PUT …/assignments/{id}/submissions/{id ผู้เรียน}/grade/
กติกาจาก docs/decisions/block-6.md: คะแนน 0 ถึงคะแนนเต็ม, แก้ภายหลังได้ + AuditLog grade ทุกครั้ง,
ล็อกคะแนนเต็มหลังตรวจคนแรก (งธ1), ตรวจแล้วผู้เรียนส่งใหม่ไม่ได้ (งถ2), ผู้ดูแลระบบดูอย่างเดียว (กง1),
ผู้เรียนส่งใหม่ระหว่างตรวจ → submission_changed ; docs/api.md §15
"""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework import serializers
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import enroll
from accounts.models import User
from assignments.models import Assignment, Submission
from assignments.tests.conftest import assignments_url, make_assignment, make_submission
from audit.models import AuditAction, AuditLog
from content.tests.conftest import client_for
from enrollment.models import Enrollment

pytestmark = pytest.mark.django_db


def stamp(value) -> str:
    """เวลาในรูปแบบที่ API ส่งให้หน้าเว็บ — หน้าเว็บส่งค่านี้กลับมาตรงตัว"""
    return serializers.DateTimeField().to_representation(value)


@pytest.fixture
def assignment(course: Course) -> Assignment:
    return make_assignment(course, is_published=True, published_at=timezone.now())


@pytest.fixture
def submission(course: Course, assignment: Assignment, student: User) -> Submission:
    enroll(course, student)
    return make_submission(assignment, student, is_late=True)


def grade_url(course: Course, assignment: Assignment, student: User) -> str:
    return assignments_url(course, f"{assignment.pk}/submissions/{student.pk}/grade/")


def grade(
    client: APIClient, course: Course, submission: Submission, score="9.5", feedback="", **extra
):
    body = {"score": score, "feedback": feedback, "submitted_at": stamp(submission.submitted_at)}
    body.update(extra)
    return client.put(grade_url(course, submission.assignment, submission.student), body)


def grade_logs() -> list[AuditLog]:
    return list(AuditLog.objects.filter(action=AuditAction.GRADE).order_by("id"))


class TestFirstGrade:
    def test_saves_score_feedback_grader_and_returns_detail(
        self, teacher_client: APIClient, teacher: User, course: Course, submission: Submission
    ) -> None:
        response = grade(teacher_client, course, submission, "9.5", "ดีมาก ลองจัดการกรณีรายการว่างด้วย")
        assert response.status_code == 200
        data = response.data["submission"]
        assert data["status"] == "graded"
        assert data["score"] == "9.50"
        assert data["feedback"] == "ดีมาก ลองจัดการกรณีรายการว่างด้วย"
        assert data["graded_by_name"] == "กมล ศรีวงศ์"
        submission.refresh_from_db()
        assert submission.status == Submission.Status.GRADED
        assert submission.graded_by == teacher
        assert submission.graded_at is not None
        # ส่งช้ายังเป็นส่งช้า — ผู้สอนหักคะแนนเอง ระบบไม่แตะเครื่องหมายนี้
        assert submission.is_late is True

    def test_writes_grade_audit_log_with_status_change(
        self, teacher_client: APIClient, teacher: User, course: Course, submission: Submission
    ) -> None:
        grade(teacher_client, course, submission, "8", "ดี")
        [log] = grade_logs()
        assert log.actor == teacher
        assert log.object_id == str(submission.pk)
        assert log.object_repr == "670510118 — เขียนฟังก์ชันคำนวณเกรดเฉลี่ย (204111)"
        assert log.changes == {
            "score": [None, "8.00"],
            "feedback": ["", "ดี"],
            "status": ["submitted", "graded"],
        }

    def test_first_grade_without_feedback_logs_score_and_status_only(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        grade(teacher_client, course, submission, "0")
        assert grade_logs()[0].changes == {
            "score": [None, "0.00"],
            "status": ["submitted", "graded"],
        }

    def test_student_sees_score_right_away(
        self, teacher_client: APIClient, course: Course, submission: Submission, student: User
    ) -> None:
        """ผู้เรียนเห็นคะแนนทันทีที่บันทึก (block-6.md) — ผ่าน API ฝั่งผู้เรียนของขั้น 6.5"""
        course.is_published = True
        course.save()
        grade(teacher_client, course, submission, "7.25", "แก้ชื่อตัวแปร")
        mine = client_for(student).get(assignments_url(course, f"{submission.assignment_id}/"))
        assert mine.data["my_submission"]["score"] == "7.25"
        assert mine.data["my_submission"]["feedback"] == "แก้ชื่อตัวแปร"
        assert mine.data["submit_block"] == "submission_already_graded"

    def test_first_grade_locks_max_score(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        """ตรวจคนแรกแล้วแก้คะแนนเต็มไม่ได้ (งธ1 — กติกาจากขั้น 6.3)"""
        grade(teacher_client, course, submission)
        response = teacher_client.patch(
            assignments_url(course, f"{submission.assignment_id}/"), {"max_score": "20"}
        )
        assert response.data["code"] == "assignment_max_score_locked"

    def test_unpublished_assignment_can_still_be_graded(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        Assignment.objects.filter(pk=submission.assignment_id).update(is_published=False)
        assert grade(teacher_client, course, submission).status_code == 200


class TestRegrade:
    def test_changing_score_logs_only_changed_fields(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        grade(teacher_client, course, submission, "9.5", "ดีมาก")
        response = grade(teacher_client, course, submission, "8.5", "ดีมาก")
        assert response.data["submission"]["score"] == "8.50"
        assert grade_logs()[1].changes == {"score": ["9.50", "8.50"]}

    def test_same_values_again_succeed_without_new_log(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        """บันทึกค่าเดิมซ้ำ (เช่น กดบันทึก 2 ครั้ง) = สำเร็จแต่ไม่จด"""
        grade(teacher_client, course, submission, "9.5", "ดีมาก")
        graded_at = Submission.objects.get(pk=submission.pk).graded_at
        response = grade(teacher_client, course, submission, "9.50", "ดีมาก")
        assert response.status_code == 200
        assert len(grade_logs()) == 1
        assert Submission.objects.get(pk=submission.pk).graded_at == graded_at


class TestScoreRules:
    @pytest.mark.parametrize("score", ["0", "10", "10.00", "0.25"])
    def test_accepts_zero_to_max_score(
        self, teacher_client: APIClient, course: Course, submission: Submission, score: str
    ) -> None:
        assert grade(teacher_client, course, submission, score).status_code == 200

    @pytest.mark.parametrize(
        ("score", "code"),
        [
            ("10.01", "submission_score_over_max"),
            ("-1", "min_value"),
            ("9.555", "max_decimal_places"),
            ("", "invalid"),
        ],
    )
    def test_rejects_out_of_range(
        self,
        teacher_client: APIClient,
        course: Course,
        submission: Submission,
        score: str,
        code: str,
    ) -> None:
        response = grade(teacher_client, course, submission, score)
        assert response.status_code == 400
        assert response.data["fields"]["score"] == [code]
        assert not grade_logs()

    def test_feedback_has_length_limit(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        response = grade(teacher_client, course, submission, feedback="ก" * 5001)
        assert response.status_code == 400
        assert response.data["fields"]["feedback"] == ["max_length"]

    def test_submitted_at_is_required(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        url = grade_url(course, submission.assignment, submission.student)
        response = teacher_client.put(url, {"score": "5"})
        assert response.data["fields"]["submitted_at"] == ["required"]


class TestConflicts:
    def test_resubmitted_while_grading_is_409(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        """ผู้เรียนส่งใหม่หลังผู้สอนเปิดหน้า → ไม่บันทึก (กันให้คะแนนไฟล์ที่ผู้สอนยังไม่เห็น)"""
        seen = stamp(submission.submitted_at)
        Submission.objects.filter(pk=submission.pk).update(
            submitted_at=submission.submitted_at + timedelta(minutes=5)
        )
        response = grade(teacher_client, course, submission, submitted_at=seen)
        assert response.status_code == 409
        assert response.data["code"] == "submission_changed"
        assert Submission.objects.get(pk=submission.pk).status == Submission.Status.SUBMITTED
        assert not grade_logs()

    def test_closed_course_is_409(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        Course.objects.filter(pk=course.pk).update(is_closed=True)
        response = grade(teacher_client, course, submission)
        assert response.data["code"] == "course_closed"

    def test_admin_is_read_only(self, admin: User, course: Course, submission: Submission) -> None:
        response = grade(client_for(admin), course, submission)
        assert response.status_code == 403
        assert response.data["code"] == "assignment_read_only"

    @pytest.mark.parametrize("who", ["other_teacher", "student"])
    def test_others_get_404(
        self, request, who: str, course: Course, submission: Submission
    ) -> None:
        response = grade(client_for(request.getfixturevalue(who)), course, submission)
        assert response.status_code == 404
        assert Submission.objects.get(pk=submission.pk).status == Submission.Status.SUBMITTED

    def test_not_submitted_is_404(
        self, teacher_client: APIClient, course: Course, assignment: Assignment, student: User
    ) -> None:
        """คนที่ยังไม่ส่งให้คะแนนไม่ได้ในก้อน 6 (งท1 — ให้ 0 คนที่ไม่ส่งทำในก้อน 7)"""
        enroll(course, student)
        response = teacher_client.put(
            grade_url(course, assignment, student),
            {"score": "0", "submitted_at": stamp(timezone.now())},
        )
        assert response.status_code == 404

    def test_dropped_student_is_404(
        self, teacher_client: APIClient, course: Course, submission: Submission
    ) -> None:
        Enrollment.objects.filter(student=submission.student).update(
            status=Enrollment.Status.DROPPED, dropped_at=timezone.now()
        )
        assert grade(teacher_client, course, submission).status_code == 404
