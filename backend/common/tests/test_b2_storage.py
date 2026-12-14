"""
test ลิงก์ไฟล์เมื่อเก็บบน Backblaze B2 (ขั้น D.2 ค — settings.py หัวข้อ "เก็บไฟล์บน Backblaze B2")

ใช้ค่า B2 สมมติ — การสร้างลิงก์ชั่วคราว (presigned URL) เป็นการคำนวณลายเซ็นในเครื่อง ไม่ติดต่อ B2
จึงรันบน CI ได้ ; การอัปโหลด / เปิดไฟล์กับ B2 จริงทดสอบใน D.4 (ต้องมีบัญชีที่ผู้ใช้สมัคร)

กติกาที่ตรวจ:
- ลิงก์เป็นลิงก์ชั่วคราวที่มีลายเซ็น อายุ 1 ชั่วโมง ชี้ไปที่ B2 ภูมิภาคของ bucket (bucket เป็น Private)
- ลิงก์ดาวน์โหลดของเนื้อหาสั่งชื่อไฟล์เดิม และไฟล์ข้อความสั่ง charset=utf-8 (โค้ดก้อน 4 ที่เตรียมไว้สำหรับ B2
  — content/services.py download_url / view_url) ใช้ได้จริงกับที่เก็บไฟล์แบบ S3
"""

from urllib.parse import parse_qs, urlsplit

import pytest
from django.core.files.storage import default_storage
from django.test import override_settings

from content.models import Content
from content.services import download_url, view_url

# ที่เก็บไฟล์แบบเดียวกับ settings.py เมื่อตั้ง B2_BUCKET_NAME — ค่าสมมติ ไม่ใช่บัญชีจริง
FAKE_B2_STORAGES = {
    "default": {
        "BACKEND": "storages.backends.s3.S3Storage",
        "OPTIONS": {
            "bucket_name": "mangosteen-test",
            "access_key": "fake-key-id",
            "secret_key": "fake-application-key",
            "endpoint_url": "https://s3.us-west-004.backblazeb2.com",
            "region_name": "us-west-004",
            "querystring_auth": True,
            "querystring_expire": 3600,
            "signature_version": "s3v4",
            "default_acl": None,
            "file_overwrite": False,
        },
    },
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}


def query(url: str) -> dict[str, str]:
    """ค่าใน query string ของลิงก์ (ตัวละค่า)"""
    return {key: values[0] for key, values in parse_qs(urlsplit(url).query).items()}


@pytest.fixture
def b2_storage():
    """เปลี่ยนที่เก็บไฟล์เป็น B2 (สมมติ) ระหว่าง test — Django สร้าง default_storage ใหม่ให้เอง"""
    with override_settings(STORAGES=FAKE_B2_STORAGES):
        yield


def test_links_are_signed_and_expire_in_one_hour(b2_storage) -> None:
    """ลิงก์ไฟล์ = ลิงก์ชั่วคราวที่มีลายเซ็น อายุ 3600 วินาที ชี้ไปที่ B2 ของ bucket"""
    url = default_storage.url("content/5/abc123.pdf")
    parts = urlsplit(url)
    assert parts.scheme == "https"
    assert "backblazeb2.com" in parts.netloc
    assert "mangosteen-test" in url
    values = query(url)
    assert values["X-Amz-Expires"] == "3600"
    assert "X-Amz-Signature" in values


def test_download_link_keeps_the_original_file_name(b2_storage) -> None:
    """ปุ่มดาวน์โหลดเนื้อหาได้ชื่อไฟล์เดิม (ภาษาไทยได้) — ลิงก์สั่ง Content-Disposition"""
    content = Content(
        file_url="content/5/abc123.pdf", file_name="บทที่ 1.pdf", mime_type="application/pdf"
    )
    values = query(download_url(content))
    assert values["response-content-disposition"] == (
        "attachment; filename*=UTF-8''%E0%B8%9A%E0%B8%97%E0%B8%97%E0%B8%B5%E0%B9%88%201.pdf"
    )


def test_text_files_open_as_utf8(b2_storage) -> None:
    """ไฟล์ข้อความเปิดดูแล้วภาษาไทยไม่เพี้ยน — ลิงก์สั่ง Content-Type พร้อม charset=utf-8"""
    content = Content(file_url="content/5/notes.txt", file_name="notes.txt", mime_type="text/plain")
    values = query(view_url(content))
    assert values["response-content-type"] == "text/plain; charset=utf-8"
