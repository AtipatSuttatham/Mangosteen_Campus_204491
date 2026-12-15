"""
จำกัดขนาดคำขอก่อนรับไฟล์ (ขั้น D.2 ฉ — ผู้ใช้เลือกแบบ กผ3 หลังตรวจขั้น 4.3 ; docs/decisions/deploy.md)

ปัญหาเดิม: Django รับไฟล์ทั้งก้อนลงดิสก์ชั่วคราวก่อน แล้วตัวตรวจในแต่ละ API จึงบอกว่าใหญ่เกิน
→ ใครส่งไฟล์ใหญ่มาก ๆ ก็กินดิสก์ / เวลาของเครื่องได้ (Render ฟรีมีดิสก์และ CPU จำกัด)

ทำ 2 ชั้น (ใช้เพดานเดียวกัน settings.MAX_REQUEST_BYTES = ไฟล์ใหญ่สุดที่ระบบรับ + ส่วนหัวของ multipart):
1. RequestSizeLimitMiddleware ดูขนาดที่คำขอแจ้งมา (Content-Length) **ก่อนอ่านเนื้อคำขอ** — เกิน → 413 ทันที
   (เบราว์เซอร์แจ้ง Content-Length เสมอเมื่อส่งไฟล์ จึงจบที่ชั้นนี้เกือบทุกกรณี)
2. SizeLimitUploadHandler นับไบต์ระหว่างรับไฟล์จริง — กันคำขอที่ไม่แจ้งขนาด / แจ้งน้อยกว่าจริง ;
   เกินเพดาน → หยุดรับทันที (StopUpload) แล้ว middleware เปลี่ยนคำตอบเป็น 413 แบบเดียวกัน

เพดานรายชนิด (รูปประจำตัว 2 MB, เนื้อหา 20 MB, วิดีโอ 100 MB, CSV 1 MB) ยังตรวจใน API ของแต่ละเรื่องเหมือนเดิม
ตัวนี้เป็นแค่ "รั้วนอก" กันคำขอที่ใหญ่เกินไฟล์ใดที่ระบบรับได้
"""

from django.conf import settings
from django.core.files.uploadhandler import FileUploadHandler, StopUpload
from django.http import HttpRequest, HttpResponse, JsonResponse

# ชื่อที่ upload handler ใช้ฝากบอก middleware ว่าหยุดรับไฟล์เพราะเกินเพดาน (เก็บใน request.META)
TOO_LARGE_FLAG = "mangosteen.request_too_large"


def too_large_response() -> JsonResponse:
    """413 request_too_large ในรูปแบบ error กลาง (docs/api.md) — หน้าเว็บแปลเป็นข้อความไทยจาก th.ts"""
    return JsonResponse(
        {
            "code": "request_too_large",
            "detail": "The request body is larger than the server accepts.",
        },
        status=413,
    )


class RequestSizeLimitMiddleware:
    """ชั้นที่ 1: ปฏิเสธคำขอที่แจ้งขนาดเกินเพดาน ก่อน Django อ่านเนื้อคำขอ + แปลงผลของชั้นที่ 2 เป็น 413"""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        try:
            declared = int(request.META.get("CONTENT_LENGTH") or 0)
        except ValueError:
            declared = 0  # ค่าที่อ่านไม่ได้ให้ Django จัดการตามปกติ
        if declared > settings.MAX_REQUEST_BYTES:
            return too_large_response()

        response = self.get_response(request)
        # ชั้นที่ 2 หยุดรับไฟล์กลางทาง → API ได้ข้อมูลไม่ครบ (เช่น ตอบ "ไม่มีไฟล์") — แทนด้วยคำตอบที่ถูกต้อง
        if request.META.get(TOO_LARGE_FLAG):
            return too_large_response()
        return response


class SizeLimitUploadHandler(FileUploadHandler):
    """
    ชั้นที่ 2: นับไบต์ของไฟล์ที่รับเข้ามาจริง (ตั้งเป็นตัวแรกใน settings.FILE_UPLOAD_HANDLERS)
    ไม่เก็บข้อมูลเอง — ส่งแต่ละก้อนต่อให้ตัวเก็บไฟล์มาตรฐานของ Django ตัวถัดไป
    """

    def handle_raw_input(self, input_data, META, content_length, boundary, encoding=None):
        self.received = 0

    def receive_data_chunk(self, raw_data: bytes, start: int) -> bytes:
        self.received += len(raw_data)
        if self.received > settings.MAX_REQUEST_BYTES:
            self.request.META[TOO_LARGE_FLAG] = True
            # connection_reset=True = เลิกอ่านส่วนที่เหลือของคำขอทันที (ไม่ต้องรอรับจนจบ)
            raise StopUpload(connection_reset=True)
        return raw_data

    def file_complete(self, file_size: int):
        return None  # ไม่ได้สร้างไฟล์เอง — ตัวเก็บไฟล์ตัวถัดไปเป็นคนคืนไฟล์
