"""
ส่งหน้าเว็บ React ที่ build แล้ว (ขั้น D.2 ข — แผน "service เดียว" ใน docs/decisions/deploy.md)

บนเว็บจริง Django ส่งหน้าเว็บเองที่โดเมนเดียวกับ API (cookie ของ refresh token จึงทำงานปกติ ไม่ต้องตั้ง CORS):
- ไฟล์ที่ build แล้ว (`/assets/…`, `/favicon.svg`) → whitenoise ส่งให้ก่อนถึง Django
  (settings.WHITENOISE_ROOT)
- ที่อยู่ของหน้าเว็บ (`/`, `/courses/204111-1-2569`, `/…/quizzes/3` …) → ไฟล์นี้ตอบ `index.html`
  แล้ว React เลือกหน้าเองจากที่อยู่ — เปิดลิงก์ลึกตรง ๆ หรือกดรีเฟรชจึงไม่ขึ้น 404

ตอนพัฒนาในเครื่องไม่ได้ใช้ (หน้าเว็บรันผ่าน Vite พอร์ต 5180) ; ถ้ายังไม่เคย build (ไม่มี index.html) ตอบ 404
"""

from pathlib import Path

from django.conf import settings
from django.http import FileResponse, Http404, HttpRequest
from django.utils.cache import patch_cache_control
from django.views.decorators.http import require_safe

# ที่อยู่ที่ไม่ใช่หน้าเว็บ — ไม่ตอบ index.html ให้ (ใช้ใน config/urls.py)
# - api / admin / static / media: ของ backend มีเส้นทางของตัวเอง
# - assets: ไฟล์ที่ build แล้ว ถ้ามาถึงที่นี่แปลว่าไม่มีไฟล์นั้น (เช่น ไฟล์ของรุ่นก่อน deploy)
# - ที่อยู่ที่มีจุด (เช่น /robots.txt, /x.js): เป็นชื่อไฟล์ ไม่ใช่หน้าเว็บ
# ทั้งหมดนี้ต้องได้ 404 จริง — ถ้าตอบ index.html (ชนิด HTML) เบราว์เซอร์จะเอาไปใช้เป็น JS / CSS แล้วหน้าพัง
#   ทั้งที่ควรรู้ว่าไฟล์หาย (ที่อยู่หน้าเว็บของระบบไม่มีจุดเลย เช่น /courses/204111-1-2569/quizzes/3/results)
FRONTEND_ROUTE = r"^(?!(?:api|admin|static|media|assets)(?:/|$))[^.]*$"


def index_file() -> Path:
    """ตำแหน่ง index.html ของหน้าเว็บที่ build แล้ว (settings.FRONTEND_DIST_DIR)"""
    return Path(settings.FRONTEND_DIST_DIR) / "index.html"


@require_safe
def frontend_index(request: HttpRequest) -> FileResponse:
    """
    ตอบ index.html สำหรับทุกที่อยู่ของหน้าเว็บ (GET / HEAD เท่านั้น — ส่งแบบอื่นได้ 405)

    Cache-Control: no-cache = เบราว์เซอร์ต้องถามใหม่ทุกครั้ง → หลัง deploy ผู้ใช้ได้ index.html ใหม่
    ที่ชี้ไปไฟล์ JS ชุดใหม่ทันที (ส่วนไฟล์ใน /assets/ ชื่อมีรหัสเนื้อหา จึงเก็บไว้นานได้ — settings.py)
    """
    path = index_file()
    if not path.is_file():
        raise Http404("Frontend has not been built.")
    response = FileResponse(path.open("rb"), content_type="text/html; charset=utf-8")
    patch_cache_control(response, no_cache=True)
    return response
