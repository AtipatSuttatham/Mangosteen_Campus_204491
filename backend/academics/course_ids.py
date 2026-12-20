"""
รหัสรายวิชา course_id = "รหัสวิชา-ภาค-ปี" เช่น "204111-1-2569" (PK.3 — docs/decisions/primary-key.md)

course_id เป็น Primary Key ของตาราง Course และเป็นที่เดียวที่เก็บรหัสวิชา / ภาค / ปี
(ไม่มีช่อง code, semester, academic_year แล้ว — เก็บซ้ำแล้วค่าอาจขัดกันเอง)
**ทุกการประกอบ / แยก / ค้นข้อความนี้อยู่ในไฟล์นี้** ห้าม split("-") เองที่อื่น

- ใน Python: build_course_id() / split_course_id() (ปกติอ่านผ่าน course.code, course.semester,
  course.academic_year ซึ่งเป็น @property ของ model)
- ในฐานข้อมูล: CODE / SEMESTER / YEAR (ใช้เรียงและค้น) และ term_filter() (ใช้กรองภาค)
  เพราะ filter(code=…) / order_by("code") ใช้กับ @property ไม่ได้
"""

import re
from typing import TYPE_CHECKING

from django.db.models import Q
from django.db.models.functions import Left, Length, Right, Substr

from common.primary_keys import change_primary_key

if TYPE_CHECKING:
    # ใช้บอกชนิดอย่างเดียว — models.py ก็ import ไฟล์นี้ (import จริงจะวนกัน)
    from academics.models import Course

# ช่วงปีการศึกษา (พ.ศ.) ที่ยอมรับ — กว้างพอใช้งานจริง แต่กันค่าผิดอย่าง 2026 (ค.ศ.) หรือ 269
# แก้ช่วงนี้ต้องแก้ COURSE_ID_REGEX ด้านล่างด้วย
MIN_ACADEMIC_YEAR = 2500
MAX_ACADEMIC_YEAR = 2700

# ความยาวสูงสุดของรหัสวิชา ; course_id = รหัส 20 + "-" + ภาค 1 + "-" + ปี 4 = 27 ตัว
MAX_CODE_LENGTH = 20
MAX_COURSE_ID_LENGTH = 27

# รูปแบบเต็ม — ใช้ใน check constraint ของตาราง และตัวแปลงใน URL (converters.py)
# แก้บรรทัดนี้ต้องแก้ frontend/src/lib/courseId.ts ด้วย ; รหัสวิชาห้ามมี "-" ไม่งั้นแยกแล้วได้เกิน 3 ส่วน
COURSE_ID_REGEX = r"[A-Z0-9]{1,20}-[1-3]-(?:2[56][0-9][0-9]|2700)"

# อักขระของรหัสวิชาที่ผู้ใช้พิมพ์ (ตัวเล็กได้ ระบบแปลงเป็นตัวใหญ่) — ตรวจ "ก่อน" แปลงเป็นตัวใหญ่
# เพราะบางอักษรแปลงแล้วกลายเป็น A–Z ได้ (เช่น ß → SS) ; ใช้ [0-9] ไม่ใช่ \d เพราะ \d รับเลขไทยด้วย
CODE_INPUT = re.compile(r"^[A-Za-z0-9]+\Z")


def build_course_id(code: str, semester: int, academic_year: int) -> str:
    """ประกอบ course_id จาก 3 ส่วน เช่น ("cs101", 1, 2569) → "CS101-1-2569" """
    return f"{code.strip().upper()}-{int(semester)}-{int(academic_year)}"


def split_course_id(course_id: str) -> tuple[str, int, int]:
    """แยก course_id เป็น (รหัสวิชา, ภาค, ปี) เช่น "204111-1-2569" → ("204111", 1, 2569)"""
    code, semester, academic_year = course_id.split("-")
    return code, int(semester), int(academic_year)


# --- ส่วนของ course_id ในคำสั่ง SQL (ได้เป็นข้อความ) ---
# นับจากท้ายเพราะ "-ภาค-ปี" ยาว 7 ตัวเสมอ ส่วนรหัสวิชายาวไม่เท่ากัน
# ภาค 1 หลักและปี 4 หลักเสมอ → เรียงเป็นข้อความได้ลำดับเดียวกับเรียงเป็นตัวเลข
YEAR = Right("course_id", 4)
SEMESTER = Left(Right("course_id", 6), 1)
CODE = Substr("course_id", 1, Length("course_id") - 7)

# ภาคล่าสุดก่อน แล้วตามรหัสวิชา — ลำดับของทุกหน้าที่แสดงรายวิชา
LATEST_TERM_FIRST = (YEAR.desc(), SEMESTER.desc(), CODE.asc())


def term_filter(academic_year: int | str, semester: int | str) -> Q:
    """เงื่อนไข "วิชาในปีและภาคนี้" ใช้กับ Course.objects.filter(...)"""
    return Q(course_id__endswith=f"-{semester}-{academic_year}")


def change_course_id(course: "Course", new_id: str) -> "Course":
    """
    เปลี่ยนรหัสวิชา / ภาค / ปี = เปลี่ยน PK ของวิชาและทุกแถวที่อ้างถึง แล้วคืนวิชาที่โหลดใหม่
    (ตัว course เดิมใช้ต่อไม่ได้) ; มีวิชานี้ในภาคนั้นแล้ว → IntegrityError และไม่มีอะไรเปลี่ยน

    ใครเรียก: CourseWriteSerializer.update() ที่เดียว ซึ่งตรวจแล้วว่าวิชานี้ยังไม่ถูกใช้ (access.is_unused)
    ไฟล์ที่อัปโหลดไว้แล้วอยู่ในโฟลเดอร์ชื่อรหัสเดิม — ไม่ต้องย้าย ฐานข้อมูลเก็บตำแหน่งเต็มของแต่ละไฟล์
    """
    return change_primary_key(course, new_id)
