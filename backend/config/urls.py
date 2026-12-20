"""
รวมเส้นทาง URL ทั้งหมดของ backend (อ้างอิงรูปแบบ: docs/api.md)

- /admin/        หน้า Django admin (สำหรับผู้พัฒนา/ผู้ดูแลระบบระดับเทคนิค)
- /api/health/   ตรวจสุขภาพระบบ (ระบบทำงาน + เชื่อมฐานข้อมูลได้) — ของระบบ จึงอยู่นอก v1
- /api/v1/...    API ของฟีเจอร์ทั้งหมด (เพิ่มเส้นทางของแต่ละ app ใน api_v1_patterns)
- /api/อื่น ๆ     ที่อยู่ API ที่ไม่มีอยู่จริง → ตอบ 404 ในรูปแบบ error กลาง (JSON)
- /media/...     ไฟล์ที่ผู้ใช้อัปโหลด (รูปประจำตัว / เนื้อหา) — เฉพาะโหมดพัฒนา (DEBUG=True) ผ่าน common.dev_media
- ที่อยู่อื่น      หน้าเว็บ React ที่ build แล้ว → index.html (common.frontend — เว็บจริง ขั้น D.2 ข) ;
                 ไฟล์ /assets/… และ /favicon.svg whitenoise ส่งให้ก่อนถึงตรงนี้
                 (settings.py หัวข้อ "หน้าเว็บ React ที่ build แล้ว")
"""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path, re_path

from common.dev_media import serve_media
from common.frontend import FRONTEND_ROUTE, frontend_index
from common.views import api_not_found, health_check
from enrollment import urls as enrollment_urls

# เส้นทางของ API เวอร์ชัน 1 — แต่ละ app เพิ่มเส้นทางของตัวเองที่นี่ตอนทำฟีเจอร์
api_v1_patterns: list = [
    # เข้าสู่ระบบ / แลก token / ออกจากระบบ / ข้อมูลของฉัน (ก้อน 1)
    path("auth/", include("accounts.urls")),
    # ผู้ดูแลระบบ: จัดการบัญชีผู้ใช้ (ก้อน 2)
    path("admin/", include("accounts.manage_urls")),
    # ผู้ดูแลระบบ: รายวิชาทั้งระบบ (ก้อน 3)
    path("admin/", include("academics.admin_urls")),
    # รายวิชา: รายวิชาของฉัน / สร้าง / จัดการวิชา 1 วิชา (ก้อน 3)
    path("courses/", include("academics.urls")),
    # การลงทะเบียน: รายชื่อผู้เรียนในวิชา / เพิ่ม / ถอน (ก้อน 3)
    path("courses/", include(enrollment_urls.course_patterns)),
    # เนื้อหารายวิชา: หน่วยการเรียน + เนื้อหา (ก้อน 4)
    path("courses/", include("content.urls")),
    # แบบทดสอบ: ตั้งค่า + คำถาม ฝั่งผู้สอน (ก้อน 5)
    path("courses/", include("assessments.urls")),
    # งานที่มอบหมาย: สร้าง / แก้ / เผยแพร่ ฝั่งผู้สอน (ก้อน 6)
    path("courses/", include("assignments.urls")),
    # ผู้เรียนเข้าร่วมรายวิชาด้วยรหัส /api/v1/enroll/ (ก้อน 3)
    path("", include(enrollment_urls.join_patterns)),
]

urlpatterns = [
    # หน้า Django admin
    path("admin/", admin.site.urls),
    # endpoint ตรวจสุขภาพระบบ — อยู่นอก /api/v1/ เพราะเป็นของระบบ ไม่ใช่ API ของฟีเจอร์
    path("api/health/", health_check, name="health-check"),
    # API ของฟีเจอร์ทั้งหมด
    path("api/v1/", include(api_v1_patterns)),
    # ต้องอยู่หลังเส้นทาง API ทั้งหมด: ที่อยู่ใต้ /api/ ที่ไม่ตรงกับเส้นทางใดเลย → 404 แบบ JSON
    re_path(r"^api/(?P<unknown_path>.*)$", api_not_found, name="api-not-found"),
    # ท้ายสุด: ที่อยู่ของหน้าเว็บ → index.html ของ React ที่ build แล้ว (เว็บจริง — ขั้น D.2 ข)
    # ไม่รวม api / admin / static / media / assets และที่อยู่ที่มีจุด (ชื่อไฟล์) — common/frontend.py
    re_path(FRONTEND_ROUTE, frontend_index, name="frontend"),
]

# โหมดพัฒนา: ให้ Django ส่งไฟล์ที่อัปโหลดไว้ใน backend/media/ (หน้าเว็บเปิดรูปประจำตัว / ไฟล์เนื้อหาได้)
# ใช้ serve_media แทนตัวมาตรฐาน — ไม่ส่ง Content-Disposition ที่ทับชื่อไฟล์เดิมตอนดาวน์โหลด (ขั้น 4.7 ก)
# ตอน deploy ไฟล์อยู่บน cloud (Backblaze B2) และลิงก์ชี้ไปที่ cloud — บรรทัดนี้ไม่ทำงานเมื่อ DEBUG=False
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, view=serve_media, document_root=settings.MEDIA_ROOT)
