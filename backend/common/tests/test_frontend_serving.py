"""
test การส่งหน้าเว็บ React ที่ build แล้ว (ขั้น D.2 ข — common/frontend.py + whitenoise ใน settings.py)

ใช้โฟลเดอร์ build จำลองใน tmp_path (CI ไม่มี frontend/dist จริง ; เครื่องพัฒนาอาจมีรุ่นเก่า) — ทุก test
จึงได้ผลเหมือนกันทุกเครื่อง

กติกาที่ตรวจ:
- ที่อยู่หน้าเว็บ (/, ลิงก์ลึก) → index.html + no-cache (หลัง deploy ได้หน้าใหม่ทันที)
- ที่อยู่ที่ไม่ใช่หน้าเว็บ (ไฟล์ที่ไม่มีใน /assets/, ชื่อไฟล์ที่มีจุด, /api/ ที่ไม่มีจริง) → 404 จริง
  ไม่ใช่ index.html — ไม่งั้นเบราว์เซอร์เอา HTML ไปใช้เป็น JS แล้วหน้าพัง
- ยังไม่เคย build → 404 ; ส่ง POST มาที่หน้าเว็บ → 405
- whitenoise: ไฟล์ใน /assets/ (ชื่อมีรหัสเนื้อหา) เก็บได้นาน ; ไฟล์อื่นเก็บสั้น
"""

from pathlib import Path

import pytest
from django.http import HttpResponse
from django.test import Client, RequestFactory, override_settings
from whitenoise.middleware import WhiteNoiseMiddleware

INDEX_HTML = '<!doctype html><div id="root"></div><script src="/assets/index-AbC12345.js"></script>'


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    """โฟลเดอร์ build จำลอง: index.html + ไฟล์ JS ที่มีรหัสเนื้อหา + favicon (แบบที่ pnpm build สร้าง)"""
    (tmp_path / "index.html").write_text(INDEX_HTML, encoding="utf-8")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "index-AbC12345.js").write_text("console.log(1)", encoding="utf-8")
    (tmp_path / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    return tmp_path


@pytest.mark.parametrize(
    "url",
    ["/", "/courses/204111-1-2569", "/courses/204111-1-2569/quizzes/3/results", "/users/import"],
)
def test_frontend_routes_return_index_html(client: Client, dist: Path, url: str) -> None:
    """ที่อยู่หน้าเว็บทุกระดับ (รวมเปิดลิงก์ลึกตรง ๆ / กดรีเฟรช) ได้ index.html ให้ React เลือกหน้าเอง"""
    with override_settings(FRONTEND_DIST_DIR=dist):
        response = client.get(url)
    assert response.status_code == 200
    assert response["Content-Type"] == "text/html; charset=utf-8"
    assert b"".join(response.streaming_content).decode() == INDEX_HTML
    # เบราว์เซอร์ต้องถามใหม่ทุกครั้ง — หลัง deploy ได้ index.html ที่ชี้ไฟล์ JS ชุดใหม่
    assert "no-cache" in response["Cache-Control"]


@pytest.mark.parametrize(
    "url",
    [
        "/assets/index-OldHash1.js",  # ไฟล์ของรุ่นก่อน deploy ที่ไม่มีแล้ว
        "/assets/",
        "/robots.txt",  # ชื่อไฟล์ (มีจุด) ไม่ใช่หน้าเว็บ
        "/courses/x.js",
    ],
)
def test_missing_files_get_a_real_404(client: Client, dist: Path, url: str) -> None:
    """ไฟล์ที่ไม่มี → 404 ไม่ใช่ index.html (ไม่งั้นเบราว์เซอร์ได้ HTML แทน JS / CSS แล้วหน้าพัง)"""
    with override_settings(FRONTEND_DIST_DIR=dist):
        response = client.get(url)
    assert response.status_code == 404


def test_unknown_api_path_still_returns_json_404(client: Client, dist: Path) -> None:
    """ที่อยู่ /api/ ที่ไม่มีจริงยังได้ 404 แบบ JSON ของ API (หน้าเว็บไม่แย่งไป)"""
    with override_settings(FRONTEND_DIST_DIR=dist):
        response = client.get("/api/v1/does-not-exist/")
    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


def test_admin_is_not_taken_by_the_frontend(client: Client, dist: Path) -> None:
    """หน้า /admin/ ยังเป็นของ Django (พาไปหน้า login ของ admin) ไม่ใช่ index.html"""
    with override_settings(FRONTEND_DIST_DIR=dist):
        response = client.get("/admin/")
    assert response.status_code == 302
    assert "/admin/login/" in response["Location"]


def test_not_built_yet_returns_404(client: Client, tmp_path: Path) -> None:
    """ยังไม่เคย build หน้าเว็บ (ไม่มี index.html — เช่น เครื่องพัฒนาที่ใช้ Vite) → 404"""
    with override_settings(FRONTEND_DIST_DIR=tmp_path):
        response = client.get("/")
    assert response.status_code == 404


def test_frontend_routes_only_accept_get_and_head(client: Client, dist: Path) -> None:
    """ส่งข้อมูลมาที่ที่อยู่หน้าเว็บ (ไม่ใช่ API) → 405"""
    with override_settings(FRONTEND_DIST_DIR=dist):
        assert client.head("/courses/204111-1-2569").status_code == 200
        assert client.post("/courses/204111-1-2569").status_code == 405


def whitenoise_response(dist: Path, url: str):
    """ส่งคำขอผ่าน whitenoise ตัวใหม่ที่ชี้ไปโฟลเดอร์ build จำลอง (แบบที่ Render ใช้)"""
    with override_settings(WHITENOISE_ROOT=dist):
        middleware = WhiteNoiseMiddleware(lambda request: HttpResponse("ถึง Django"))
        return middleware(RequestFactory().get(url))


def test_hashed_assets_are_cached_for_a_long_time(dist: Path) -> None:
    """ไฟล์ใน /assets/ (ชื่อมีรหัสเนื้อหา) → whitenoise ส่งให้เอง + ให้เก็บได้นานแบบไม่เปลี่ยน"""
    response = whitenoise_response(dist, "/assets/index-AbC12345.js")
    assert response.status_code == 200
    assert "immutable" in response["Cache-Control"]


def test_other_built_files_are_cached_briefly(dist: Path) -> None:
    """ไฟล์ที่ชื่อไม่มีรหัสเนื้อหา (favicon.svg) → ส่งให้ แต่ไม่ให้เก็บแบบไม่เปลี่ยน (แก้แล้วผู้ใช้ได้ของใหม่)"""
    response = whitenoise_response(dist, "/favicon.svg")
    assert response.status_code == 200
    assert "immutable" not in response["Cache-Control"]
