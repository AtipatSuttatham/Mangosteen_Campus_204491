"""
test รหัสรายวิชา course_id = "รหัสวิชา-ภาค-ปี" ซึ่งเป็น Primary Key (PK.3 — docs/decisions/primary-key.md)

รันบน PostgreSQL จริง (ทั้งในเครื่องและ CI) เพราะพฤติกรรมของ FK ตอนเปลี่ยน PK ต่างกันในแต่ละฐานข้อมูล
"""

import pytest
from django.db import IntegrityError, connection, transaction
from rest_framework.test import APIClient

from academics.course_ids import build_course_id, change_course_id, split_course_id
from academics.models import Course
from academics.tests.conftest import (
    ADMIN_COURSES_URL,
    COURSES_URL,
    course_url,
    enroll,
    make_course,
)
from accounts.models import User
from assessments.models import Quiz
from audit.models import AuditAction, AuditLog
from content.models import Module
from enrollment.models import Enrollment

pytestmark = pytest.mark.django_db

NEW_COURSE = {"academic_year": 2569, "semester": 1, "code": "204212", "name": "โครงสร้างข้อมูล"}


def check_constraints_now() -> None:
    """สั่งให้ PostgreSQL ตรวจ FK ทันที (ปกติตรวจตอน commit ซึ่ง test ไม่มี commit จริง)"""
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")


# --- ประกอบ / แยกข้อความ ---


def test_build_and_split_are_opposites() -> None:
    assert build_course_id(" cs101 ", 3, 2570) == "CS101-3-2570"
    assert split_course_id("CS101-3-2570") == ("CS101", 3, 2570)


def test_leading_zero_is_kept(teacher: User) -> None:
    """รหัสเป็นข้อความ ไม่ใช่ตัวเลข — เลข 0 ข้างหน้าไม่หาย"""
    course = make_course(teacher, code="012345")
    assert course.pk == "012345-1-2569"
    assert (course.code, course.semester, course.academic_year) == ("012345", 1, 2569)


# --- ฐานข้อมูลบังคับรูปแบบเอง ---


@pytest.mark.parametrize(
    "course_id",
    [
        "204111",  # ไม่มีภาค / ปี
        "CS-101-1-2569",  # รหัสวิชามีขีด → แยกแล้วได้ 4 ส่วน
        "cs101-1-2569",  # ตัวพิมพ์เล็ก
        "วท101-1-2569",
        "204111-1-2569\n",
        "-1-2569",  # ไม่มีรหัสวิชา
        "A" * 21 + "-1-2569",
    ],
)
def test_database_rejects_malformed_id(teacher: User, course_id: str) -> None:
    with pytest.raises(Exception) as caught, transaction.atomic():
        Course.objects.create(course_id=course_id, name="x", teacher=teacher)
    # IntegrityError = ผิด check constraint ; DataError = ยาวเกินช่อง
    assert type(caught.value).__name__ in {"IntegrityError", "DataError"}


def test_saving_new_course_with_taken_id_never_overwrites(teacher: User) -> None:
    """Course(...).save() ด้วยรหัสที่มีแล้ว → IntegrityError ; ถ้าเขียนทับ วิชาเดิมจะหายไปเงียบ ๆ"""
    course = make_course(teacher)

    with pytest.raises(IntegrityError), transaction.atomic():
        Course(course_id=course.pk, name="วิชาอื่น", teacher=teacher).save()

    course.refresh_from_db()
    assert course.name == "Python พื้นฐาน"


# --- เรียง / ค้น / กรอง ในฐานข้อมูล ---


def test_order_uses_the_code_part_not_the_whole_id(teacher: User) -> None:
    """เรียงปี → ภาค → รหัสวิชา ; รหัสสั้นที่เป็นต้นของรหัสยาวมาก่อน (ไม่ถูก "-1-2569" ที่ต่อท้ายรบกวน)"""
    for code, semester, year in [("2041", 1, 2569), ("20411", 1, 2569), ("999", 2, 2568)]:
        make_course(teacher, code=code, semester=semester, academic_year=year)
    make_course(teacher, code="999", semester=2)

    assert [course.pk for course in Course.objects.all()] == [
        "999-2-2569",
        "2041-1-2569",
        "20411-1-2569",
        "999-2-2568",
    ]


def test_search_looks_at_the_code_only(admin_client: APIClient, course: Course) -> None:
    """ค้น "2569" ต้องไม่ได้ทุกวิชาของปี 2569"""
    by_code = admin_client.get(f"{ADMIN_COURSES_URL}?search=0411")
    by_year = admin_client.get(f"{ADMIN_COURSES_URL}?search=2569")

    assert [row["id"] for row in by_code.data["results"]] == ["204111-1-2569"]
    assert by_year.data["count"] == 0


def test_term_filter_does_not_match_code_digits(admin_client: APIClient, teacher: User) -> None:
    """กรองภาค 1/2569 ต้องไม่ได้วิชาที่รหัสลงท้ายคล้ายกัน หรือคนละภาค"""
    make_course(teacher, code="1", semester=2)
    wanted = make_course(teacher, code="2")
    make_course(teacher, code="12569", academic_year=2570)

    response = admin_client.get(f"{ADMIN_COURSES_URL}?term=2569-1")
    assert [row["id"] for row in response.data["results"]] == [wanted.pk]


# --- API ---


def test_create_returns_text_id_and_parts(teacher_client: APIClient) -> None:
    """ส่ง 3 ช่องเหมือนเดิม → ได้ id เป็นข้อความ และยังได้ 3 ช่องกลับมา ; รหัสตัวเล็กเก็บเป็นตัวใหญ่"""
    response = teacher_client.post(COURSES_URL, {**NEW_COURSE, "code": "cs101"}, format="json")

    assert response.status_code == 201
    assert response.data["id"] == "CS101-1-2569"
    assert response.data["code"] == "CS101"
    assert (response.data["semester"], response.data["academic_year"]) == (1, 2569)
    log = AuditLog.objects.get()
    assert log.object_id == "CS101-1-2569"
    assert log.changes["code"] == [None, "CS101"]
    assert log.changes["academic_year"] == [None, 2569]


@pytest.mark.parametrize("code", ["CS-101", "CS 101", "วท101", "๒๐๔๑๑๑", "204/111", "ß"])
def test_code_accepts_only_letters_and_digits(teacher_client: APIClient, code: str) -> None:
    response = teacher_client.post(COURSES_URL, {**NEW_COURSE, "code": code}, format="json")

    assert response.status_code == 400
    assert response.data["fields"] == {"code": ["course_code_characters"]}


@pytest.mark.parametrize(
    "path",
    ["5", "204111", "cs101-1-2569", "204111-4-2569", "204111-1-2026", "%00-1-2569"],
)
def test_malformed_id_in_url_is_404(teacher_client: APIClient, path: str) -> None:
    """รหัสผิดรูปแบบใน URL (รวมเลข id แบบเดิม) → 404 ไม่ใช่ 500"""
    assert teacher_client.get(f"{COURSES_URL}{path}/").status_code == 404


# --- เปลี่ยนรหัส / ภาค / ปี = เปลี่ยน PK ---


def test_change_identity_moves_every_reference(
    teacher_client: APIClient, course: Course, teacher: User
) -> None:
    """แก้รหัสและภาคของวิชาที่ยังไม่ถูกใช้ → บทและแบบทดสอบตามไป, ลิงก์ใหม่ใช้ได้ ลิงก์เดิม 404"""
    module = Module.objects.create(course=course, title="บทที่ 1")
    quiz = Quiz.objects.create(course=course, title="ท้ายบท", created_by=teacher)

    response = teacher_client.patch(
        course_url(course), {"code": "204112", "semester": 2, "name": "ชื่อใหม่"}, format="json"
    )
    check_constraints_now()

    assert response.status_code == 200
    assert response.data["id"] == "204112-2-2569"
    assert response.data["name"] == "ชื่อใหม่"
    assert Course.objects.count() == 1
    for row in (module, quiz):
        row.refresh_from_db()
        assert row.course_id == "204112-2-2569"
    assert teacher_client.get(course_url(course)).status_code == 404
    assert teacher_client.get(f"{COURSES_URL}204112-2-2569/").status_code == 200
    log = AuditLog.objects.get(action=AuditAction.UPDATE)
    assert log.object_id == "204112-2-2569"
    assert log.changes == {
        "code": ["204111", "204112"],
        "semester": [1, 2],
        "name": ["Python พื้นฐาน", "ชื่อใหม่"],
    }


@pytest.mark.parametrize("case", ["published", "enrolled", "dropped"])
def test_identity_is_locked_once_used(
    teacher_client: APIClient, teacher: User, student: User, case: str
) -> None:
    """
    เผยแพร่แล้ว / มีผู้เรียน / เคยมีผู้เรียน → เปลี่ยนรหัส-ภาค-ปีไม่ได้ (ลิงก์ที่แจกไปแล้วจะเสีย)
    แต่ช่องอื่นยังแก้ได้ แม้ฟอร์มส่งค่าเดิมของ 3 ช่องนั้นมาด้วย
    """
    course = make_course(teacher, is_published=case == "published")
    if case == "enrolled":
        enroll(course, student)
    elif case == "dropped":
        enroll(course, student, status=Enrollment.Status.DROPPED, dropped_at="2026-06-10T00:00Z")

    locked = teacher_client.patch(
        course_url(course), {"code": "204112", "semester": 1, "academic_year": 2570}, format="json"
    )
    allowed = teacher_client.patch(
        course_url(course), {"code": "204111", "name": "ชื่อใหม่"}, format="json"
    )

    assert locked.status_code == 400
    # ขึ้นเฉพาะช่องที่พยายามเปลี่ยน (ภาคส่งค่าเดิมมา จึงไม่ผิด)
    assert locked.data["fields"] == {
        "code": ["course_identity_locked"],
        "academic_year": ["course_identity_locked"],
    }
    assert allowed.status_code == 200
    assert allowed.data["id"] == "204111-1-2569"


def test_change_to_taken_id_changes_nothing(teacher: User) -> None:
    """2 คำขอชนกันพอดี (ผ่านการตรวจแล้ว) → ฐานข้อมูลปฏิเสธ และวิชาเดิมกับบทของวิชาคงเดิม"""
    course = make_course(teacher)
    make_course(teacher, code="204112")
    module = Module.objects.create(course=course, title="บทที่ 1")

    with pytest.raises(IntegrityError), transaction.atomic():
        change_course_id(course, "204112-1-2569")

    module.refresh_from_db()
    assert module.course_id == "204111-1-2569"
