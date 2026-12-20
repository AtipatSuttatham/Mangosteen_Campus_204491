"""
test ของหน้างานที่มอบหมายใน Django admin (assignments/admin.py) — ทุกตารางดูได้อย่างเดียว
(กติกาข้ามก้อน: แก้ข้อมูลต้องผ่าน API ที่ตรวจสิทธิ์ / จด AuditLog)
"""

from pathlib import Path

import pytest
from django.test import Client

from academics.models import Course
from accounts.models import User
from accounts.tests.ids import id_for
from assignments.tests.conftest import (
    make_assignment,
    make_attachment,
    make_submission,
    make_submission_file,
)

pytestmark = pytest.mark.django_db

MODELS = ["assignment", "assignmentattachment", "submission", "submissionfile"]


@pytest.fixture
def admin_client() -> Client:
    """ตัวจำลองเบราว์เซอร์ที่เข้าสู่ระบบหน้า /admin/ แล้ว (นักพัฒนา)"""
    superuser = User.objects.create_superuser(
        email="root@example.com",
        student_or_staff_id=id_for("root@example.com"),
        password="x-strong-pass-1",
    )
    client = Client()
    client.force_login(superuser)
    return client


@pytest.fixture
def rows(course: Course, student: User, media_in_tmp: Path) -> dict[str, object]:
    """ข้อมูลสมมติ 1 แถวในทุกตารางของงาน"""
    assignment = make_assignment(course)
    submission = make_submission(assignment, student)
    return {
        "assignment": assignment,
        "assignmentattachment": make_attachment(assignment),
        "submission": submission,
        "submissionfile": make_submission_file(submission),
    }


@pytest.mark.parametrize("model", MODELS)
def test_list_and_detail_pages_load_read_only(admin_client: Client, rows: dict, model: str) -> None:
    """หน้ารายการ ค้นหา และรายละเอียดเปิดได้ ; รายละเอียดไม่มีปุ่มบันทึก"""
    obj = rows[model]
    assert admin_client.get(f"/admin/assignments/{model}/").status_code == 200
    assert admin_client.get(f"/admin/assignments/{model}/?q=204111").status_code == 200
    response = admin_client.get(f"/admin/assignments/{model}/{obj.pk}/change/")
    assert response.status_code == 200
    assert 'name="_save"' not in response.content.decode()


@pytest.mark.parametrize("model", MODELS)
def test_cannot_add_change_or_delete(admin_client: Client, rows: dict, model: str) -> None:
    """เพิ่ม / แก้ / ลบ ผ่านหน้า /admin/ ไม่ได้ (403)"""
    obj = rows[model]
    url = f"/admin/assignments/{model}"
    assert admin_client.get(f"{url}/add/").status_code == 403
    assert admin_client.post(f"{url}/{obj.pk}/change/", {}).status_code == 403
    assert admin_client.get(f"{url}/{obj.pk}/delete/").status_code == 403
