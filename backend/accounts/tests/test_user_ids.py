"""
test รหัสนักศึกษา/พนักงานในฐานะ Primary Key (ขั้น PK.2 — docs/decisions/primary-key.md)

รันบน PostgreSQL จริง (ทั้งในเครื่องและ CI) เพราะพฤติกรรมของ FK ตอนเปลี่ยน PK ต่างกันในแต่ละฐานข้อมูล
"""

import pytest
from django.apps import apps
from django.db import IntegrityError, connection, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from academics.tests.conftest import make_course
from accounts.models import User
from accounts.tests.ids import id_for
from accounts.tokens import issue_refresh_token
from accounts.user_ids import change_user_id
from assessments.models import Quiz, QuizAttempt
from audit.models import AuditAction, AuditLog
from common.primary_keys import foreign_keys_to
from enrollment.models import Enrollment

pytestmark = pytest.mark.django_db

PASSWORD = "Strong-pass-4821"


def make_user(email: str, role: str = User.Role.TEACHER, **extra) -> User:
    extra.setdefault("student_or_staff_id", id_for(email))
    return User.objects.create_user(
        email=email, password=PASSWORD, role=role, first_name="ทดสอบ", last_name="ระบบ", **extra
    )


def check_constraints_now() -> None:
    """สั่งให้ PostgreSQL ตรวจ FK ทันที (ปกติตรวจตอน commit ซึ่ง test ไม่มี commit จริง)"""
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")


# --- รหัสคือ PK ---


def test_user_has_no_numeric_id() -> None:
    user = make_user("t@example.com", student_or_staff_id="012345")
    assert User._meta.pk.name == "student_or_staff_id"
    # เลข 0 ข้างหน้าไม่หาย (รหัสเป็นข้อความ ไม่ใช่ตัวเลข)
    assert user.pk == "012345"


def test_saving_new_user_with_taken_id_never_overwrites() -> None:
    """User(...).save() ด้วยรหัสที่มีคนใช้แล้ว → IntegrityError ; ถ้าเขียนทับ บัญชีเดิมจะหายไปเงียบ ๆ"""
    make_user("owner@example.com", student_or_staff_id="T00001")

    with pytest.raises(IntegrityError), transaction.atomic():
        User(email="other@example.com", student_or_staff_id="t00001", role="student").save()

    assert User.objects.get(pk="T00001").email == "owner@example.com"


# --- เปลี่ยนรหัส ---


def test_user_foreign_keys_cover_every_table() -> None:
    """หา FK ครบทุกช่องในทุกตาราง รวมช่องที่ซ่อนด้วย related_name="+" — ตกหล่นแล้วเปลี่ยนรหัสไม่ได้"""
    expected = {
        (field.model._meta.db_table, field.column)
        for model in apps.get_models(include_auto_created=True)
        for field in model._meta.local_fields
        if field.remote_field and field.remote_field.model is User
    }
    found = {(field.model._meta.db_table, field.column) for field in foreign_keys_to(User)}
    assert found == expected
    assert ("assessments_quizattempt", "graded_by_id") in found


def test_change_id_moves_every_reference() -> None:
    """เปลี่ยนรหัส → ทุกแถวที่อ้างถึงตามไปด้วย, ฐานข้อมูลยอมรับ และข้อมูลอื่นของบัญชีคงเดิม"""
    user = make_user("wrong@example.com", student_or_staff_id="T0001")
    student = make_user("s@example.com", User.Role.STUDENT, created_by=user)
    course = make_course(user)
    enrollment = Enrollment.objects.create(course=course, student=student, enrolled_by=user)
    quiz = Quiz.objects.create(course=course, title="บทที่ 1", created_by=user)
    attempt = QuizAttempt.objects.create(
        quiz=quiz, student=student, attempt_number=1, started_at=timezone.now(), graded_by=user
    )
    log = AuditLog.objects.create(actor=user, action=AuditAction.CREATE, object_repr="x")

    changed = change_user_id(user, "t0002")
    check_constraints_now()

    assert changed.pk == "T0002"
    assert changed.email == "wrong@example.com"
    assert changed.check_password(PASSWORD)
    assert not User.objects.filter(pk="T0001").exists()
    for row, name in [
        (student, "created_by_id"),
        (course, "teacher_id"),
        (enrollment, "enrolled_by_id"),
        (quiz, "created_by_id"),
        (attempt, "graded_by_id"),
        (log, "actor_id"),
    ]:
        row.refresh_from_db()
        assert getattr(row, name) == "T0002", name


def test_change_id_to_taken_id_changes_nothing() -> None:
    user = make_user("a@example.com", student_or_staff_id="T0001")
    make_user("b@example.com", student_or_staff_id="T0002")
    course = make_course(user)

    with pytest.raises(IntegrityError), transaction.atomic():
        change_user_id(user, "T0002")

    course.refresh_from_db()
    assert course.teacher_id == "T0001"
    assert User.objects.get(pk="T0002").email == "b@example.com"


def test_api_changes_id_with_other_fields_and_audits() -> None:
    """แก้รหัสพร้อมชื่อผ่าน API → ยังเป็นบัญชีเดียว, URL ใหม่ใช้ได้ URL เดิม 404, ประวัติจดรหัสเดิมและใหม่"""
    client = APIClient()
    client.force_authenticate(make_user("admin@example.com", User.Role.ADMIN))
    user = make_user("t@example.com", student_or_staff_id="T0001")
    course = make_course(user)

    response = client.patch(
        "/api/v1/admin/users/T0001/",
        {"student_or_staff_id": "t0002", "first_name": "ใหม่"},
        format="json",
    )
    check_constraints_now()

    assert response.status_code == 200
    assert response.data["id"] == response.data["student_or_staff_id"] == "T0002"
    assert response.data["first_name"] == "ใหม่"
    assert User.objects.count() == 2
    course.refresh_from_db()
    assert course.teacher_id == "T0002"
    assert client.get("/api/v1/admin/users/T0001/").status_code == 404
    assert client.get("/api/v1/admin/users/T0002/").status_code == 200
    log = AuditLog.objects.get(action=AuditAction.UPDATE)
    assert log.object_id == "T0002"
    assert log.changes["student_or_staff_id"] == ["T0001", "T0002"]


@pytest.mark.parametrize("path", ["t0001", "T-0001", "%00", "A" * 21])
def test_malformed_id_in_url_is_404(path: str) -> None:
    """รหัสผิดรูปแบบใน URL → 404 ไม่ใช่ 500 (เช่น %00 ที่ PostgreSQL ไม่รับ)"""
    client = APIClient()
    client.force_authenticate(make_user("admin@example.com", User.Role.ADMIN))
    make_user("t@example.com", student_or_staff_id="T0001")
    assert client.get(f"/api/v1/admin/users/{path}/").status_code == 404


# --- บัตรเข้าสู่ระบบ ---


def test_token_of_deleted_account_does_not_open_new_account_with_same_id() -> None:
    """
    ลบบัญชีแล้วสร้างใหม่ด้วยรหัสเดิม (แม้รหัสผ่านเดียวกัน) → บัตรของบัญชีเก่าใช้ไม่ได้ทั้ง 2 แบบ
    เดิม id รันเลขไม่ซ้ำ จึงไม่มีทางเกิด ; ตอนนี้กันด้วยลายนิ้วมือรหัสผ่านในบัตร (accounts/tokens.py)
    """
    old = make_user("old@example.com", student_or_staff_id="T0001")
    refresh = issue_refresh_token(old)
    old.outstandingtoken_set.all().delete()
    old.delete()
    make_user("new@example.com", student_or_staff_id="T0001", last_login=timezone.now())

    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh.access_token}")
    assert client.get("/api/v1/auth/me/").status_code == 401

    client = APIClient()
    client.cookies["refresh_token"] = str(refresh)
    assert client.post("/api/v1/auth/refresh/").status_code == 401
