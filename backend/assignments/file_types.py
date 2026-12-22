"""
ชนิดไฟล์ของงานที่มอบหมาย — ใช้ตัวตรวจ 3 ชั้นของก้อน 4 (content/file_types.py) กับตารางนามสกุลของก้อน 6
อ้างอิง: docs/decisions/block-6.md (งต1, งป1, งฝ1) และ docs/api.md §13.3

ไฟล์ประกอบโจทย์ (ผู้สอน) = ไฟล์เนื้อหาทุกชนิดของก้อน 4 + โค้ด / ข้อมูล 4 ชนิดที่ผู้เรียนส่งได้ (งฝ1)
— ไม่งั้นผู้เรียนส่ง .csv ได้ แต่ผู้สอนแจก .csv เป็นโจทย์ไม่ได้
ไฟล์ที่ผู้เรียนส่ง (ขั้น 6.5) = รายการแคบกว่า — ไม่รับเสียง / วิดีโอ (งต1)
**แก้ที่นี่ต้องแก้ frontend/src/pages/courses/assignments/assignmentFileRules.ts + ข้อความใน th.ts ด้วย**
"""

from content.file_types import RULES, FileRule, is_text


def is_notebook(head: bytes) -> bool:
    """.ipynb เป็น JSON ที่เป็น object → ตัวแรก (ข้ามช่องว่าง / BOM) ต้องเป็น { และเป็นไฟล์ข้อความ"""
    return is_text(head) and head.removeprefix(b"\xef\xbb\xbf").lstrip().startswith(b"{")


# โค้ด / ข้อมูลที่เพิ่มจากไฟล์เนื้อหา (งต1) — เป็นข้อความธรรมดา ไม่มีลายเซ็นต้นไฟล์ให้ตรวจ จึงตรวจแค่ว่าไม่มีไบต์ศูนย์
# (กันไฟล์โปรแกรม / รูปที่เปลี่ยนชื่อ) ; mime แบบ text/ ทำให้ลิงก์เปิดดูบอก UTF-8 (common/file_links.py)
CODE_RULES: dict[str, FileRule] = {
    ".ipynb": FileRule("file", "application/x-ipynb+json", head_check=is_notebook),
    ".c": FileRule("file", "text/x-c", head_check=is_text),
    ".java": FileRule("file", "text/x-java", head_check=is_text),
    ".csv": FileRule("file", "text/csv", head_check=is_text),
}

# ไฟล์ประกอบโจทย์ที่ผู้สอนแนบได้ (ขนาดตามก้อน 4: 20 MB / วิดีโอ 100 MB)
ATTACHMENT_RULES: dict[str, FileRule] = {**RULES, **CODE_RULES}
# แนบได้ไม่เกิน 10 ไฟล์ต่องาน (งป1 — กันพื้นที่เก็บไฟล์แผนฟรีเต็ม)
ATTACHMENT_MAX = 10


# ไฟล์ที่ผู้เรียนส่งได้ (งต1) — เอกสาร / โค้ด / รูป / zip ; ไม่รับเสียง / วิดีโอ เพราะผู้เรียนหลายคนส่งพร้อมกัน
# พื้นที่แผนฟรีเต็มเร็ว ; ทุกชนิดเป็น kind "file" / "image" จึงได้เพดาน 20 MB (settings.CONTENT_MAX_BYTES)
_SUBMISSION_FROM_CONTENT = (
    *(".pdf", ".docx", ".pptx", ".xlsx", ".txt", ".py", ".zip"),
    *(".jpg", ".jpeg", ".png", ".gif", ".webp"),
)
SUBMISSION_RULES: dict[str, FileRule] = {
    **{extension: RULES[extension] for extension in _SUBMISSION_FROM_CONTENT},
    **CODE_RULES,
}
# ส่งได้ไม่เกิน 5 ไฟล์ต่อครั้ง (งต1) — ทั้ง 5 ไฟล์มาในคำขอเดียว (งภ1)
# **แก้ค่านี้ต้องดู settings.MAX_REQUEST_BYTES ด้วย** (ต้องรับ 5 × 20 MB ในคำขอเดียวได้)
SUBMISSION_MAX = 5
