"""
test การจำกัดการลองรหัสผ่าน (ขั้น D.2 จ — accounts/login_lockout.py + LoginView ; deploy.md งจ1)

กติกา: ผิด 5 ครั้ง → ล็อก 15 นาที นับแยกต่อ "รหัสที่พิมพ์ + IP" ; สำเร็จแล้วล้างตัวนับ ;
ระหว่างล็อกตอบ 429 login_locked แม้รหัสผ่านถูก ; ปลดด้วยคำสั่ง unlock_login
เปลี่ยนรหัสผ่านในหน้าข้อมูลส่วนตัวใช้กติกาเดียวกัน แต่แยกตัวนับ (ผู้ใช้เลือก 2026-12-27 — block-1.md)
(ตัวนับอยู่ในตาราง django_cache — ข้อมูลของแต่ละ test ถูกย้อนกลับเองเหมือนตารางอื่น)
"""

from io import StringIO
from unittest import mock

import pytest
from django.core.management import call_command
from django.test import RequestFactory, override_settings
from rest_framework.test import APIClient

from accounts import login_lockout
from accounts.models import User

pytestmark = pytest.mark.django_db

LOGIN_URL = "/api/v1/auth/login/"
PASSWORD_URL = "/api/v1/auth/me/password/"
PASSWORD = "a-strong-pass-123"


@pytest.fixture
def student() -> User:
    return User.objects.create_user(
        email="student@example.com",
        password=PASSWORD,
        student_or_staff_id="690000001",
        first_name="ผู้เรียน",
        last_name="ทดลอง",
        role=User.Role.STUDENT,
    )


def login(identifier: str, password: str, ip: str = "203.0.113.10", **headers):
    """เข้าสู่ระบบจากเครื่องที่มี IP ที่กำหนด (REMOTE_ADDR)"""
    return APIClient().post(
        LOGIN_URL,
        {"identifier": identifier, "password": password},
        format="json",
        REMOTE_ADDR=ip,
        **headers,
    )


def fail(times: int, identifier: str = "student@example.com", ip: str = "203.0.113.10"):
    """พิมพ์รหัสผ่านผิดตามจำนวนครั้ง — คืนคำตอบของครั้งสุดท้าย"""
    response = None
    for _ in range(times):
        response = login(identifier, "wrong-password", ip)
    return response


def test_four_failures_still_say_invalid_credentials(student: User) -> None:
    """ผิด 1–4 ครั้ง → ยังเป็น invalid_credentials ตามเดิม และยังเข้าด้วยรหัสที่ถูกได้"""
    assert fail(4).json()["code"] == "invalid_credentials"
    assert login("student@example.com", PASSWORD).status_code == 200


def test_fifth_failure_locks_for_fifteen_minutes(student: User) -> None:
    """ผิดครั้งที่ 5 → 429 login_locked บอกนาทีที่เหลือ (15) + header Retry-After เป็นวินาที"""
    response = fail(5)
    assert response.status_code == 429
    assert response.json()["code"] == "login_locked"
    assert response.json()["retry_after_minutes"] == 15
    assert response["Retry-After"] == "900"


def test_changing_letter_case_does_not_bypass_the_lock() -> None:
    """
    t00001 = T00001 = " T00001 " ทั้งตอนเข้าสู่ระบบและตอนนับครั้งที่ผิด (ขั้น PK.1)
    ถ้าตัวนับแยกตัวพิมพ์ คนเดารหัสผ่านสลับตัวพิมพ์แล้วลองต่อได้ไม่จำกัด
    """
    User.objects.create_user(
        email="teacher@example.com",
        password=PASSWORD,
        student_or_staff_id="T00001",
        role=User.Role.TEACHER,
    )
    assert login("t00001", PASSWORD).status_code == 200

    for identifier in ("T00001", "t00001", " T00001 ", "t00001"):
        assert fail(1, identifier).json()["code"] == "invalid_credentials"
    assert fail(1, "T00001").json()["code"] == "login_locked"
    assert login("t00001", PASSWORD).status_code == 429


def test_locked_even_with_the_right_password(student: User) -> None:
    """ระหว่างล็อก พิมพ์รหัสผ่านถูกก็ยังเข้าไม่ได้ — ไม่งั้นคนเดาจะเดาต่อได้เรื่อย ๆ"""
    fail(5)
    response = login("student@example.com", PASSWORD)
    assert response.status_code == 429
    assert response.json()["code"] == "login_locked"


def test_lock_is_per_identifier_and_ip(student: User) -> None:
    """ล็อกเฉพาะคู่ "รหัสที่พิมพ์ + IP" — เจ้าของบัญชีจากเครื่องอื่นยังเข้าได้ (คนเดาล็อกบัญชีคนอื่นไม่ได้)"""
    fail(5, ip="203.0.113.10")
    assert login("student@example.com", PASSWORD, ip="198.51.100.7").status_code == 200


def test_email_case_and_id_are_counted_as_typed(student: User) -> None:
    """อีเมลต่างตัวพิมพ์นับเป็นรหัสเดียวกัน (แบบเดียวกับตอนหาบัญชี) ; รหัสนักศึกษานับแยกจากอีเมล"""
    for identifier in ["student@example.com", "STUDENT@example.com", "Student@Example.com"]:
        fail(1, identifier=identifier)
    fail(1, identifier="student@EXAMPLE.com")
    assert fail(1, identifier="student@example.com").status_code == 429
    # พิมพ์เป็นรหัสนักศึกษา = คนละรายการ ยังไม่ล็อก
    assert login("690000001", PASSWORD).status_code == 200


def test_unknown_identifiers_are_locked_too() -> None:
    """รหัสที่ไม่มีบัญชีก็ล็อกเหมือนกัน — ไม่งั้นการล็อกจะบอกคนเดาว่ารหัสไหนมีอยู่จริง"""
    response = fail(5, identifier="nobody@example.com")
    assert response.json()["code"] == "login_locked"


def test_success_resets_the_counter(student: User) -> None:
    """เข้าสำเร็จแล้วตัวนับเริ่มใหม่ — ผิด 4 + ถูก + ผิด 4 ยังไม่ล็อก"""
    fail(4)
    assert login("student@example.com", PASSWORD).status_code == 200
    assert fail(4).json()["code"] == "invalid_credentials"


def test_disabled_account_with_right_password_is_not_counted(student: User) -> None:
    """บัญชีถูกระงับแต่พิมพ์รหัสถูก → account_disabled (ไม่ใช่การเดา จึงไม่นับ)"""
    student.is_active = False
    student.save()
    for _ in range(6):
        assert login("student@example.com", PASSWORD).json()["code"] == "account_disabled"


def test_lock_expires_after_fifteen_minutes(student: User) -> None:
    """ครบ 15 นาทีแล้วเข้าได้อีก (นาฬิกาจำลองผ่าน login_lockout._now)"""
    with mock.patch("accounts.login_lockout._now", return_value=1_000_000.0):
        fail(5)
    with mock.patch("accounts.login_lockout._now", return_value=1_000_000.0 + 14 * 60):
        response = login("student@example.com", PASSWORD)
        assert response.json()["retry_after_minutes"] == 1
    with mock.patch("accounts.login_lockout._now", return_value=1_000_000.0 + 15 * 60):
        assert login("student@example.com", PASSWORD).status_code == 200


def test_unlock_command_clears_the_lock_from_every_ip(student: User) -> None:
    """คำสั่ง unlock_login ปลดล็อกรหัสนั้นจากทุกเครื่อง"""
    fail(5, ip="203.0.113.10")
    fail(5, ip="198.51.100.7")
    out = StringIO()
    call_command("unlock_login", "Student@Example.com", stdout=out)
    assert "Unlocked" in out.getvalue()
    assert login("student@example.com", PASSWORD, ip="203.0.113.10").status_code == 200
    assert login("student@example.com", PASSWORD, ip="198.51.100.7").status_code == 200


def test_unlock_command_without_failures_says_so() -> None:
    out = StringIO()
    call_command("unlock_login", "nobody@example.com", stdout=out)
    assert "Nothing to unlock" in out.getvalue()


def test_forged_forwarded_for_header_does_not_dodge_the_lock(student: User) -> None:
    """
    ค่าเริ่มต้น (NUM_PROXIES=0 — เครื่องพัฒนา / CI) ไม่เชื่อ X-Forwarded-For เลย:
    ส่ง header ปลอมเปลี่ยนทุกครั้งก็ยังถูกนับเป็นเครื่องเดียวกัน
    """
    for n in range(5):
        response = login("student@example.com", "wrong", HTTP_X_FORWARDED_FOR=f"10.0.0.{n}")
    assert response.json()["code"] == "login_locked"


@override_settings(REST_FRAMEWORK={"NUM_PROXIES": 1})
def test_behind_one_proxy_uses_the_rightmost_forwarded_ip() -> None:
    """
    หลัง proxy ของ Render (NUM_PROXIES=1): ใช้ตัวขวาสุดของ X-Forwarded-For (ที่ proxy ใส่เอง)
    ตัวซ้ายที่ผู้ใช้ปลอมมาไม่มีผล
    """
    request = RequestFactory().get(
        "/", HTTP_X_FORWARDED_FOR="1.2.3.4, 198.51.100.7", REMOTE_ADDR="10.0.0.1"
    )
    assert login_lockout.client_ip(request) == "198.51.100.7"


def test_tracked_ips_per_identifier_are_capped() -> None:
    """เก็บสถานะได้ไม่เกิน MAX_TRACKED_IPS เครื่องต่อรหัส — ตัดเครื่องเก่าสุดทิ้ง (รายการไม่โตไม่จำกัด)"""
    for n in range(login_lockout.MAX_TRACKED_IPS + 5):
        login_lockout.record_failure("x@example.com", f"10.0.{n // 256}.{n % 256}")
    states = login_lockout.cache.get(login_lockout._cache_key("x@example.com"))
    assert len(states) == login_lockout.MAX_TRACKED_IPS
    assert "10.0.0.0" not in states


# ---------- เปลี่ยนรหัสผ่านในหน้าข้อมูลส่วนตัว ----------

NEW_PASSWORD = "another-strong-456"


def signed_in(ip: str = "203.0.113.10") -> APIClient:
    client = APIClient(REMOTE_ADDR=ip)
    access = login("student@example.com", PASSWORD, ip).json()["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    return client


def change(client: APIClient, current: str, new: str = NEW_PASSWORD, times: int = 1):
    """เปลี่ยนรหัสผ่านตามจำนวนครั้ง — คืนคำตอบของครั้งสุดท้าย"""
    for _ in range(times):
        response = client.post(
            PASSWORD_URL, {"current_password": current, "new_password": new}, format="json"
        )
    return response


def test_password_change_locks_on_fifth_wrong_current(student: User) -> None:
    """
    รหัสเดิมผิดครั้งที่ 5 → 429 login_locked 15 นาที ; ระหว่างล็อกรหัสถูกก็ไม่ผ่าน และรหัสไม่เปลี่ยน
    (กันคนที่มาใช้เครื่องที่เปิดระบบค้างไว้เดารหัสเดิม)
    """
    client = signed_in()
    assert change(client, "wrong", times=4).json()["code"] == "validation_error"
    response = change(client, "wrong")
    assert response.status_code == 429
    assert response.json()["code"] == "login_locked"
    assert response.json()["retry_after_minutes"] == 15
    assert response["Retry-After"] == "900"

    assert change(client, PASSWORD).status_code == 429
    student.refresh_from_db()
    assert student.check_password(PASSWORD)
    # ยังอยู่ในระบบ ใช้หน้าอื่นได้
    assert client.get("/api/v1/auth/me/").status_code == 200


def test_password_change_lock_is_separate_from_login(student: User) -> None:
    """
    ล็อกตอนเปลี่ยนรหัสผ่านไม่ล็อกหน้าเข้าสู่ระบบ ; เข้าสู่ระบบสำเร็จ = รู้รหัสจริง → ล้างล็อกให้
    (คนลืมรหัสเดิมที่ให้ผู้ดูแลระบบรีเซ็ตแล้ว ต้องตั้งรหัสใหม่เองได้ทันที)
    """
    change(signed_in(), "wrong", times=5)
    client = signed_in()
    assert change(client, PASSWORD).status_code == 200


def test_password_change_counts_only_wrong_current(student: User) -> None:
    """ไม่กรอกรหัสเดิม / รหัสใหม่ไม่ผ่านกฎ ไม่นับ ; พิมพ์รหัสเดิมถูกแล้วตัวนับเริ่มใหม่"""
    client = signed_in()
    assert change(client, "", times=6).status_code == 400
    change(client, "wrong", times=4)
    # รหัสเดิมถูก แต่รหัสใหม่สั้นไป → ไม่ใช่การเดา ล้างตัวนับ
    assert change(client, PASSWORD, new="x1").json()["fields"] == {
        "new_password": ["password_too_short"]
    }
    assert change(client, "wrong", times=4).status_code == 400


def test_password_change_lock_expires(student: User) -> None:
    """ครบ 15 นาทีแล้วเปลี่ยนรหัสผ่านได้อีก"""
    client = signed_in()
    with mock.patch("accounts.login_lockout._now", return_value=1_000_000.0):
        assert change(client, "wrong", times=5).status_code == 429
    with mock.patch("accounts.login_lockout._now", return_value=1_000_000.0 + 15 * 60):
        assert change(client, PASSWORD).status_code == 200


def test_unlock_command_with_student_id_clears_password_change_lock(student: User) -> None:
    """unlock_login ด้วยรหัสนักศึกษา ปลดการล็อกตอนเปลี่ยนรหัสผ่านด้วย"""
    client = signed_in()
    change(client, "wrong", times=5)
    out = StringIO()
    call_command("unlock_login", "690000001", stdout=out)
    assert "Unlocked" in out.getvalue()
    assert change(client, PASSWORD).status_code == 200
