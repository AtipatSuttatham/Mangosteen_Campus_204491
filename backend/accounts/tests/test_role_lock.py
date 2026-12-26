"""
test ล็อกบทบาทของบัญชีที่มีรายวิชาผูกอยู่ (ผู้ใช้เลือก 2026-12-27 — accounts/role_lock.py)

กติกา: เคยลงทะเบียน (รวมถูกถอน) / เป็นผู้สอนของวิชา / เป็นผู้สอนที่เคยสร้างวิชา → เปลี่ยนบทบาทไม่ได้
ผู้ดูแลระบบที่สร้างวิชาแทนผู้สอนไม่ถูกล็อก
"""

from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Event

import pytest
from django.db import connection, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Course
from academics.tests.conftest import (  # noqa: F401 — fixture ที่ pytest ค้นหาจากชื่อ
    COURSES_URL,
    admin,
    admin_client,
    client_for,
    course,
    course_url,
    enroll,
    make_course,
    other_teacher,
    student,
    teacher,
)
from accounts.models import User
from audit.models import AuditLog
from enrollment.models import Enrollment

# ruff: noqa: F811 — ชื่อพารามิเตอร์ = fixture ที่ import มา
pytestmark = pytest.mark.django_db

USERS_URL = "/api/v1/admin/users/"


def change_role(client: APIClient, user: User, role: str):
    return client.patch(f"{USERS_URL}{user.pk}/", {"role": role}, format="json")


def assert_locked(client: APIClient, user: User, role: str) -> None:
    """ปฏิเสธด้วย role_locked บทบาทเดิมยังอยู่ ไม่จดประวัติ และช่อง role_locked บอกหน้าเว็บตรงกัน"""
    before = user.role
    assert client.get(f"{USERS_URL}{user.pk}/").data["role_locked"] is True

    response = change_role(client, user, role)

    assert (response.status_code, response.data["code"]) == (409, "role_locked")
    user.refresh_from_db()
    assert user.role == before
    assert not AuditLog.objects.filter(object_id=user.pk, changes__has_key="role").exists()


@pytest.mark.parametrize("dropped", [False, True])
def test_enrolled_student_is_locked(
    admin_client: APIClient, course: Course, student: User, dropped: bool
) -> None:
    """เคยลงทะเบียน → ล็อก แม้ถูกถอนไปแล้ว (คะแนนเดิมยังผูกกับบัญชีนี้)"""
    extra = {"status": Enrollment.Status.DROPPED, "dropped_at": timezone.now()} if dropped else {}
    enroll(course, student, **extra)

    assert_locked(admin_client, student, User.Role.TEACHER)


def test_teacher_of_a_course_is_locked(
    admin_client: APIClient, course: Course, teacher: User
) -> None:
    """เป็นผู้สอนของวิชา (ผู้ดูแลระบบสร้างให้ก็นับ) → ล็อก"""
    assert_locked(admin_client, teacher, User.Role.STUDENT)


def test_teacher_who_created_a_course_stays_locked_after_handing_it_over(
    admin_client: APIClient, teacher: User, other_teacher: User
) -> None:
    """ผู้สอนที่เคยสร้างวิชา ยังล็อกแม้วิชาย้ายไปให้ผู้สอนคนอื่นแล้ว"""
    make_course(other_teacher, created_by=teacher)

    assert_locked(admin_client, teacher, User.Role.STUDENT)


def test_admin_who_created_a_course_for_a_teacher_is_not_locked(
    admin_client: APIClient, admin: User, teacher: User
) -> None:
    """ผู้ดูแลระบบสร้างวิชาแทน → ไม่ล็อก และเปลี่ยนผิดแล้วเปลี่ยนกลับได้"""
    second = User.objects.create_user(
        email="second@example.com",
        password="a-strong-pass-123",
        student_or_staff_id="A00002",
        role=User.Role.ADMIN,
    )
    make_course(teacher, created_by=second)

    assert change_role(admin_client, second, User.Role.TEACHER).status_code == 200
    response = change_role(admin_client, second, User.Role.ADMIN)

    assert response.status_code == 200
    assert response.data["role"] == "admin"


def test_locked_account_can_still_change_other_fields(
    admin_client: APIClient, course: Course, teacher: User
) -> None:
    """ล็อกเฉพาะบทบาท: แก้ชื่อได้ และส่งบทบาทเดิมมาด้วยไม่ถือว่าเปลี่ยน"""
    response = admin_client.patch(
        f"{USERS_URL}{teacher.pk}/", {"first_name": "กมลา", "role": "teacher"}, format="json"
    )

    assert response.status_code == 200
    assert response.data["first_name"] == "กมลา"


def test_unlocked_once_the_only_course_is_deleted(
    admin_client: APIClient, course: Course, teacher: User
) -> None:
    """ตั้งบทบาทผิดแล้วเผลอสร้างวิชา → ลบวิชาที่ยังไม่ใช้ แล้วเปลี่ยนบทบาทได้"""
    assert client_for(teacher).delete(course_url(course)).status_code == 204

    assert change_role(admin_client, teacher, User.Role.STUDENT).status_code == 200


def test_list_shows_lock_without_a_query_per_user(
    admin_client: APIClient,
    course: Course,
    teacher: User,
    student: User,
    django_assert_max_num_queries,
) -> None:
    """หน้ารายชื่อบอกว่าใครล็อก โดยไม่ถามฐานข้อมูลทีละคน"""
    for number in range(8):
        User.objects.create_user(
            email=f"s{number}@example.com",
            password=None,
            role="student",
            student_or_staff_id=f"6905{number}",
        )
    with django_assert_max_num_queries(5):
        rows = admin_client.get(USERS_URL).data["results"]

    locked = {row["id"]: row["role_locked"] for row in rows}
    assert locked[teacher.pk] is True
    assert locked[student.pk] is False


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("way", ["add_student", "join_code", "create_course", "change_teacher"])
def test_role_change_in_progress_wins_over_new_course_link(
    way: str, admin: User, teacher: User, other_teacher: User, student: User
) -> None:
    """
    เปลี่ยนบทบาทค้างอยู่ (ยังไม่ commit) ขณะที่อีกคำขอกำลังผูกคนนั้นกับวิชา
    → คำขอที่สองต้องรอแล้วเห็นบทบาทใหม่ ไม่ผูกวิชากับคนที่บทบาทไม่ตรง
    """
    target = student if way in ("add_student", "join_code") else other_teacher
    # สร้างวิชา: คนที่กำลังถูกเปลี่ยนบทบาทเป็นคนกดเอง ; ที่เหลือใช้วิชาของผู้สอนอีกคน
    existing = make_course(teacher, is_published=True, join_code="K7Q2XM9A", join_code_enabled=True)
    # เข้าสู่ระบบไว้ก่อนเริ่มล็อก — การออก token อ้างถึงแถวบัญชี จะติดล็อกตั้งแต่ยังไม่ถึงโค้ดที่ตรวจ
    as_teacher, as_target, as_admin = client_for(teacher), client_for(target), client_for(admin)
    requests: dict[str, Callable] = {
        "add_student": lambda: as_teacher.post(
            course_url(existing, "enrollments/"), {"identifiers": [target.pk]}, format="json"
        ),
        "join_code": lambda: as_target.post(
            "/api/v1/enroll/", {"join_code": "K7Q2XM9A"}, format="json"
        ),
        "create_course": lambda: as_target.post(
            COURSES_URL,
            {"academic_year": 2569, "semester": 2, "code": "204222", "name": "วิชาใหม่"},
            format="json",
        ),
        "change_teacher": lambda: as_admin.patch(
            course_url(existing), {"teacher": target.pk}, format="json"
        ),
    }
    started = Event()

    def send():
        started.set()
        try:
            return requests[way]()
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=1) as pool:
        with transaction.atomic():
            locked = User.objects.select_for_update().get(pk=target.pk)
            locked.role = User.Role.TEACHER if target is student else User.Role.STUDENT
            locked.save(update_fields=["role"])
            pending = pool.submit(send)
            started.wait(5)
            _wait_until_blocked()
        response = pending.result(10)

    assert not Enrollment.objects.filter(student=target).exists()
    assert not Course.objects.filter(teacher=target).exists()
    if way == "add_student":
        assert response.data["failed"] == [{"identifier": target.pk, "reason": "not_student"}]
    else:
        assert response.status_code in (400, 403)


def _wait_until_blocked() -> None:
    """รอจนคำขออีกเส้นติดล็อกจริง (ไม่ใช้การนอนเฉย ๆ ซึ่งผลขึ้นกับความเร็วเครื่อง)"""
    deadline = timezone.now() + timedelta(seconds=5)
    while timezone.now() < deadline:
        with connection.cursor() as cursor:
            # pg_locks เป็นค่าสดเสมอ (pg_stat_activity จะจำค่าแรกไว้ทั้ง transaction จึงใช้ไม่ได้)
            cursor.execute("SELECT count(*) FROM pg_locks WHERE NOT granted")
            if cursor.fetchone()[0]:
                return
    pytest.fail("คำขอที่สองไม่ได้รอล็อกแถวบัญชี — ตรวจว่ายังมี select_for_update อยู่ไหม")
