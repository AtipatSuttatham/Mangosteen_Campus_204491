"""
test การจำกัดขนาดคำขอก่อนรับไฟล์ (ขั้น D.2 ฉ — กผ3 ; common/request_size.py)

ใช้เพดานจำลองเล็ก ๆ (override_settings) แทน 101 MB จริง — test เร็วและไม่ต้องสร้างไฟล์ใหญ่
"""

import io
from unittest import mock

import pytest
from django.core.files.uploadhandler import StopUpload
from django.http import HttpResponse
from django.test import RequestFactory, override_settings
from rest_framework.test import APIClient

from accounts.models import User
from accounts.tests.ids import id_for
from common.request_size import (
    TOO_LARGE_FLAG,
    RequestSizeLimitMiddleware,
    SizeLimitUploadHandler,
)


@pytest.fixture
def student_client(db) -> APIClient:
    user = User.objects.create_user(
        email="size@example.com",
        student_or_staff_id=id_for("size@example.com"),
        password="a-strong-pass-123",
        first_name="ทดสอบ",
        last_name="ขนาด",
        role=User.Role.STUDENT,
    )
    client = APIClient()
    client.force_authenticate(user)
    return client


@override_settings(MAX_REQUEST_BYTES=1000)
def test_declared_size_over_the_limit_is_rejected_before_reading(student_client: APIClient) -> None:
    """แจ้งขนาด (Content-Length) เกินเพดาน → 413 request_too_large โดยไม่ต้องรับไฟล์"""
    big = io.BytesIO(b"x" * 5000)
    big.name = "big.png"
    response = student_client.post("/api/v1/auth/me/avatar/", {"avatar": big}, format="multipart")
    assert response.status_code == 413
    assert response.json()["code"] == "request_too_large"


@override_settings(MAX_REQUEST_BYTES=1000)
def test_small_requests_and_reads_are_not_affected(student_client: APIClient) -> None:
    """คำขอที่เล็กกว่าเพดาน / การอ่านข้อมูล (GET) ทำงานตามปกติ"""
    assert student_client.get("/api/v1/auth/me/").status_code == 200
    assert student_client.get("/api/health/").status_code == 200


@override_settings(MAX_REQUEST_BYTES=1000)
def test_upload_handler_stops_when_the_real_body_is_too_large() -> None:
    """
    ชั้นที่ 2: คำขอไม่แจ้งขนาด / แจ้งน้อยกว่าจริง → นับไบต์ระหว่างรับ เกินเพดานแล้วหยุดทันที
    และฝากธงไว้ให้ middleware ตอบ 413
    """
    request = RequestFactory().post("/")
    handler = SizeLimitUploadHandler(request)
    handler.handle_raw_input(None, request.META, 0, b"boundary")

    assert handler.receive_data_chunk(b"x" * 600, 0) == b"x" * 600
    with pytest.raises(StopUpload) as stopped:
        handler.receive_data_chunk(b"x" * 600, 600)
    assert stopped.value.connection_reset is True
    assert request.META[TOO_LARGE_FLAG] is True


def test_middleware_turns_a_stopped_upload_into_413() -> None:
    """API ได้ข้อมูลไม่ครบหลังหยุดรับไฟล์ (เช่น ตอบ "ไม่มีไฟล์") → middleware แทนด้วย 413 ที่ถูกต้อง"""

    def view(request):
        request.META[TOO_LARGE_FLAG] = True
        return HttpResponse(status=400)

    response = RequestSizeLimitMiddleware(view)(RequestFactory().post("/"))
    assert response.status_code == 413


def test_unreadable_content_length_is_left_to_django() -> None:
    """Content-Length ที่อ่านไม่ได้ไม่ทำให้ middleware พัง — ส่งต่อให้ Django จัดการตามปกติ"""
    view = mock.Mock(return_value=HttpResponse(status=200))
    request = RequestFactory().post("/", CONTENT_LENGTH="not-a-number")
    assert RequestSizeLimitMiddleware(view)(request).status_code == 200


def test_limit_covers_the_largest_accepted_file(settings) -> None:
    """เพดานรวมต้องไม่ต่ำกว่าไฟล์ใหญ่สุดที่ระบบรับ (วิดีโอ 100 MB) — ไม่งั้นอัปโหลดที่ถูกต้องจะโดนปฏิเสธ"""
    assert settings.MAX_REQUEST_BYTES > settings.CONTENT_VIDEO_MAX_BYTES
    assert settings.MAX_REQUEST_BYTES > settings.CONTENT_MAX_BYTES
    assert settings.MAX_REQUEST_BYTES > settings.AVATAR_MAX_BYTES
