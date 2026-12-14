"""
test รหัสที่ Excel ย่อเป็นเลขวิทยาศาสตร์ (คอ1) และช่องแบบสูตรข้อความ ="…" ในไฟล์ CSV (คอ2) — ขั้น 5.9 ค
อ้างอิง: docs/decisions/block-2.md แถว "รหัสที่ Excel ย่อ" ; ข้อมูลทั้งหมดเป็นข้อมูลสมมติ (@example.com)

ทำไมต้องมี: Excel แสดงรหัสตัวเลขยาวแบบย่อ (690000001 → 6.9E+08) เมื่อคอลัมน์แคบ แล้วบันทึกเป็น .csv
ด้วยค่าที่ย่อ → เลขจริงหายถาวร ระบบต้องไม่สร้างบัญชีที่รหัสเป็น 6.9E+08 แต่บอกเหตุผลให้ผู้ใช้แก้ไฟล์
"""

import pytest
from rest_framework.test import APIClient

from accounts.csv_import import unwrap_excel_text
from accounts.models import User, is_excel_number
from accounts.tests.test_csv_import_api import IMPORT_URL, csv_file, post_file, validate
from accounts.tests.test_manage_users_api import (
    USERS_URL,
    client_for,
    detail_url,
    make_user,
    new_user_payload,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def admin_client() -> APIClient:
    return client_for(make_user("admin@example.com", User.Role.ADMIN))


class TestIsExcelNumber:
    @pytest.mark.parametrize(
        "value", ["6.9E+08", "6.61E+08", "1E+15", "6,9E+08", "1.23e-5", "1e+21"]
    )
    def test_detects_shortened_numbers(self, value: str) -> None:
        assert is_excel_number(value)

    @pytest.mark.parametrize(
        "value", ["690000001", "T0001", "12E3", "E+08", "6.9E+", "", None, "6.9E+08x"]
    )
    def test_real_ids_are_not_flagged(self, value: str | None) -> None:
        """รหัสจริง (รวมรหัสที่มีตัว E แต่ไม่มีเครื่องหมาย + / − แบบที่ Excel แสดง) ต้องไม่ถูกปฏิเสธ"""
        assert not is_excel_number(value)


class TestUnwrapExcelText:
    def test_unwraps_text_formula(self) -> None:
        assert unwrap_excel_text('="690000001"') == "690000001"

    def test_doubled_quote_inside_becomes_one(self) -> None:
        assert unwrap_excel_text('="a""b"') == 'a"b'

    @pytest.mark.parametrize("value", ["690000001", "=SUM(A1)", '"690000001"', '="690000001'])
    def test_other_values_unchanged(self, value: str) -> None:
        assert unwrap_excel_text(value) == value


class TestCsvImport:
    def test_shortened_id_is_reported_per_row(self, admin_client: APIClient) -> None:
        """แถวที่รหัสถูกย่อ → รายงานปัญหาในตาราง (แถว / คอลัมน์ / excel_number) และไม่นำเข้าทั้งไฟล์"""
        report = validate(admin_client, "s1@example.com,6.9E+08,สมชาย,ใจดี,student")
        assert report["valid"] is False
        assert report["errors"] == [
            {"row": 2, "column": "student_or_staff_id", "code": "excel_number", "value": "6.9E+08"}
        ]
        response = post_file(
            admin_client, IMPORT_URL, csv_file("s1@example.com,6.9E+08,สมชาย,ใจดี,student")
        )
        assert response.status_code == 400
        assert not User.objects.filter(email="s1@example.com").exists()

    def test_text_formula_cells_are_unwrapped(self, admin_client: APIClient) -> None:
        """ไฟล์ตัวอย่างเขียนรหัสเป็น ="690000001" (คอ2) → นำเข้าได้ รหัสที่เก็บไม่มีเครื่องหมายสูตร"""
        line = 's1@example.com,"=""690000001""",สมชาย,ใจดี,student'
        report = validate(admin_client, line)
        assert report["valid"] is True
        assert report["preview"][0]["student_or_staff_id"] == "690000001"
        response = post_file(admin_client, IMPORT_URL, csv_file(line))
        assert response.status_code == 201, response.json()
        assert User.objects.get(email="s1@example.com").student_or_staff_id == "690000001"


class TestUserForm:
    def test_create_rejects_shortened_id(self, admin_client: APIClient) -> None:
        payload = new_user_payload(student_or_staff_id="6.9E+08")
        response = admin_client.post(USERS_URL, payload, format="json")
        assert response.status_code == 400
        assert response.json()["fields"] == {"student_or_staff_id": ["excel_number"]}

    def test_edit_rejects_new_shortened_id(self, admin_client: APIClient) -> None:
        user = make_user("s1@example.com", student_or_staff_id="690000001")
        response = admin_client.patch(
            detail_url(user), {"student_or_staff_id": "6.9E+08"}, format="json"
        )
        assert response.status_code == 400
        assert response.json()["fields"] == {"student_or_staff_id": ["excel_number"]}

    def test_existing_shortened_id_does_not_block_other_edits(
        self, admin_client: APIClient
    ) -> None:
        """บัญชีเก่าที่รหัสแบบนี้อยู่แล้ว: หน้าต่างแก้ไขส่งรหัสเดิมกลับมา → ยังแก้ชื่อได้"""
        user = make_user("s1@example.com", student_or_staff_id="6.9E+08")
        response = admin_client.patch(
            detail_url(user), {"student_or_staff_id": "6.9E+08", "first_name": "ใหม่"}, format="json"
        )
        assert response.status_code == 200, response.json()
        user.refresh_from_db()
        assert user.first_name == "ใหม่"
