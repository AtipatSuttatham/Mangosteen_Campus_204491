"""
test ตัวช่วยจัดรูปค่าในหน้า Django admin — common/admin_display.py

ผู้ใช้เลือก (2026-11-29): หน้า /admin/ แสดงขนาดไฟล์เป็นไบต์ (ค่าที่เก็บจริง) แล้วต่อท้ายด้วยขนาดอ่านง่ายในวงเล็บ
"""

import pytest

from common.admin_display import file_size_with_readable


@pytest.mark.parametrize(
    ("size_in_bytes", "readable"),
    [
        (540, "540\xa0ไบต์"),  # ไม่ถึง 1 KB — Django แปลหน่วยเป็นภาษาไทยตาม LANGUAGE_CODE
        (48444, "47.3\xa0KB"),
        (1812577, "1.7\xa0MB"),
        (100 * 1024 * 1024, "100.0\xa0MB"),  # เพดานวิดีโอ — คิด 1 MB = 1024 × 1024 ไบต์ เหมือนหน้าเว็บ
    ],
)
def test_file_size_shows_raw_bytes_then_readable(size_in_bytes: int, readable: str) -> None:
    """ค่าดิบ (ไบต์) อยู่หน้าเสมอ เพื่อเทียบกับฐานข้อมูลได้ ; ขนาดอ่านง่ายอยู่ในวงเล็บ"""
    assert file_size_with_readable(size_in_bytes) == f"{size_in_bytes} ({readable})"


def test_no_file_shows_dash() -> None:
    """เนื้อหาที่ไม่มีไฟล์ (file_size = NULL) แสดง "-" เหมือนช่องว่างอื่นในหน้า /admin/"""
    assert file_size_with_readable(None) == "-"
