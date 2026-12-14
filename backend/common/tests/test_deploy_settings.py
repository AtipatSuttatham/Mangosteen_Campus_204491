"""
test ค่าตั้งค่าสำหรับเว็บจริง (ขั้น D.2 ก — docs/decisions/deploy.md "ขั้น D.1")

ค่าใน settings.py คำนวณครั้งเดียวตอน Django เริ่มทำงาน จึงทดสอบด้วยการเปิด Django อีก process
พร้อมค่าตั้งค่าแบบเว็บจริง (แบบเดียวกับที่ Render เปิด) แล้วดูผล — ไม่แก้ค่าของ process ที่รัน test อยู่

กติกาที่ตรวจ:
- ตัวตรวจความปลอดภัยของ Django สำหรับเว็บจริง (`check --deploy`) ต้องไม่มีคำเตือนเลย
- DEBUG=False แล้วไม่ตั้ง DJANGO_HTTPS → บังคับ HTTPS อัตโนมัติ (ลืมตั้งก็ยังปลอดภัย)
- DJANGO_HTTPS=False (แบบ CI) → ไม่บังคับ HTTPS
- ชื่อเว็บที่ Render ส่งมาใน RENDER_EXTERNAL_HOSTNAME ถูกเพิ่มใน ALLOWED_HOSTS เอง
- ตัวนับจำกัดความถี่เก็บใน cache แบบฐานข้อมูล (งช1) — ตาราง django_cache มีจริงหลัง migrate
- ไฟล์ (ขั้น D.2 ค): ตั้ง B2_BUCKET_NAME = เก็บบน B2 ; ตั้งไม่ครบ = Django ไม่ยอมเริ่ม ;
  เว็บจริงที่ลืมตั้ง B2 → check --deploy เตือน (mangosteen.W001 — ไฟล์จะหายเมื่อ deploy ใหม่)
"""

import json
import os
import secrets
import subprocess
import sys
from pathlib import Path

import pytest
from django.conf import settings
from django.core.cache import cache

# โฟลเดอร์ backend/ (ที่มี manage.py)
BACKEND_DIR = Path(__file__).resolve().parents[2]

# ค่า B2 สมมติ (ไม่ใช่บัญชีจริง — Django ไม่ติดต่อ B2 ตอนเริ่มหรือตอน check จึงไม่มีการส่งไปที่ไหน)
FAKE_B2 = {
    "B2_BUCKET_NAME": "mangosteen-test",
    "B2_KEY_ID": "fake-key-id",
    "B2_APPLICATION_KEY": "fake-application-key",
    "B2_ENDPOINT_URL": "https://s3.us-west-004.backblazeb2.com",
    "B2_REGION": "us-west-004",
}

# คำสั่งที่ให้ Django อีก process พิมพ์ค่าตั้งค่าที่สนใจออกมาเป็น JSON
PRINT_SETTINGS = (
    "import json; from django.conf import settings as s; print(json.dumps({"
    "'hosts': s.ALLOWED_HOSTS, 'redirect': getattr(s, 'SECURE_SSL_REDIRECT', False), "
    "'hsts': getattr(s, 'SECURE_HSTS_SECONDS', 0), "
    "'proxy': getattr(s, 'SECURE_PROXY_SSL_HEADER', None), "
    "'session_secure': s.SESSION_COOKIE_SECURE, "
    "'storage': s.STORAGES['default']['BACKEND']}))"
)


def live_env(**overrides: str) -> dict[str, str]:
    """
    ค่าตั้งค่าแบบเว็บจริง: DEBUG ปิด, กุญแจลับสุ่มยาว, ไม่กำหนด DJANGO_HTTPS (ใช้ค่าเริ่มต้น), ตั้ง B2 ครบ
    (ค่าสมมติ) ; ที่อยู่ฐานข้อมูลใช้ของเครื่องที่รัน test (อ่านจาก environment / .env เหมือนเดิม)
    ใส่ค่าเป็น "" = เอาค่านั้นออก (เช่น ทดสอบลืมตั้ง B2)
    """
    env = dict(os.environ)
    # ค่าใน environment ชนะไฟล์ .env (django-environ ไม่เขียนทับ) → ตั้งตรงนี้ให้แน่นอน
    env.update(
        DJANGO_DEBUG="False",
        DJANGO_SECRET_KEY=secrets.token_urlsafe(50),
        DJANGO_ALLOWED_HOSTS="example.com",
        PYTHONIOENCODING="utf-8",
        **FAKE_B2,
    )
    # CI ตั้ง DJANGO_HTTPS=False ไว้ — ลบออกเพื่อทดสอบค่าเริ่มต้นของเว็บจริง
    env.pop("DJANGO_HTTPS", None)
    env.pop("RENDER_EXTERNAL_HOSTNAME", None)
    env.update(overrides)
    return {key: value for key, value in env.items() if value != ""}


def run_manage(*args: str, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    """รัน manage.py ใน process ใหม่ แล้วคืนผล (ไม่โยน error — ให้ test ตรวจเอง)"""
    return subprocess.run(
        [sys.executable, "manage.py", *args],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=120,
    )


def live_settings(**overrides: str) -> dict:
    """ค่าตั้งค่าที่ Django อีก process ได้ เมื่อเปิดด้วยค่าแบบเว็บจริง (+ ค่าที่ระบุ)"""
    result = run_manage("shell", "-c", PRINT_SETTINGS, env=live_env(**overrides))
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout.strip().splitlines()[-1])


def test_deploy_check_has_no_warnings() -> None:
    """ตัวตรวจความปลอดภัยของ Django สำหรับเว็บจริง (check --deploy) ผ่านโดยไม่มีคำเตือน"""
    result = run_manage("check", "--deploy", "--fail-level", "WARNING", env=live_env())
    assert result.returncode == 0, result.stdout + result.stderr


def test_live_site_forces_https_by_default() -> None:
    """DEBUG ปิดแล้วไม่ตั้ง DJANGO_HTTPS → บังคับ HTTPS + เชื่อ header ของ Render + HSTS + cookie Secure"""
    values = live_settings()
    assert values["redirect"] is True
    assert values["proxy"] == ["HTTP_X_FORWARDED_PROTO", "https"]
    assert values["hsts"] == 3600
    assert values["session_secure"] is True


def test_https_can_be_turned_off_for_ci() -> None:
    """DJANGO_HTTPS=False (แบบ CI ที่ test เรียก API ผ่าน http) → ไม่พาไป https"""
    values = live_settings(DJANGO_HTTPS="False")
    assert values["redirect"] is False
    assert values["hsts"] == 0


def test_render_hostname_is_allowed_automatically() -> None:
    """ชื่อเว็บที่ Render ใส่ใน RENDER_EXTERNAL_HOSTNAME ถูกเพิ่มต่อจาก DJANGO_ALLOWED_HOSTS"""
    values = live_settings(RENDER_EXTERNAL_HOSTNAME="mangosteen-campus.onrender.com")
    assert values["hosts"] == ["example.com", "mangosteen-campus.onrender.com"]


@pytest.mark.django_db
def test_rate_limit_counters_live_in_the_database_cache() -> None:
    """ตัวนับจำกัดความถี่เก็บใน cache แบบฐานข้อมูล (งช1) — ตารางถูกสร้างโดย migration ใช้งานได้จริง"""
    assert settings.CACHES["default"]["BACKEND"] == "django.core.cache.backends.db.DatabaseCache"
    cache.set("d2a-test", 3, timeout=60)
    assert cache.get("d2a-test") == 3


def test_files_go_to_b2_when_configured() -> None:
    """ตั้ง B2_BUCKET_NAME (พร้อมค่าอื่นครบ) → เก็บไฟล์ผ่าน django-storages แบบ S3"""
    assert live_settings()["storage"] == "storages.backends.s3.S3Storage"


def test_live_site_without_b2_warns_on_deploy_check() -> None:
    """เว็บจริงที่ลืมตั้ง B2 → check --deploy เตือน mangosteen.W001 (ดิสก์ของ Render ถูกล้างทุก deploy)"""
    result = run_manage(
        "check", "--deploy", "--fail-level", "WARNING", env=live_env(B2_BUCKET_NAME="")
    )
    assert result.returncode != 0
    assert "mangosteen.W001" in result.stdout + result.stderr


def test_incomplete_b2_settings_stop_django_from_starting() -> None:
    """ตั้งชื่อ bucket แต่ไม่ใส่กุญแจ → Django ไม่ยอมเริ่ม (ดีกว่าเริ่มได้แล้วอัปโหลดไม่ได้ทีหลัง)"""
    result = run_manage("check", env=live_env(B2_APPLICATION_KEY=""))
    assert result.returncode != 0
    assert "B2_APPLICATION_KEY" in result.stderr
