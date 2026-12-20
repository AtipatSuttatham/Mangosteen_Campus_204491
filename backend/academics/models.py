"""
ตาราง Course — รายวิชา 1 วิชาใน 1 ภาคการศึกษา (วิชาเดิมเปิดคนละภาค = คนละแถว)
อ้างอิง: docs/database.md §4 (รายงานตาราง 4.4), §11 v2.5 / v2.17, docs/decisions/block-3.md
และ docs/decisions/primary-key.md (course_id เป็น PK)

กฎที่ฐานข้อมูลบังคับเอง (ไม่ว่าข้อมูลจะเข้ามาทางไหน):
- PK course_id = "รหัสวิชา-ภาค-ปี" → รหัสวิชาไม่ซ้ำภายในภาคเดียวกันเอง (ข้ามภาคใช้รหัสเดิมได้)
- รูปแบบของ course_id: รหัสวิชา A–Z / 0–9, ภาค 1–3, ปี 2500–2700 (กันพิมพ์ ค.ศ. หรือพิมพ์ขาด)
- รหัสเข้าร่วมไม่ซ้ำทั้งระบบ, รูปแบบ 8 ตัวตาม join_codes.py, เปิดใช้ได้ต่อเมื่อมีรหัส

กฎที่ตรวจในชั้น API (ขั้น 3.3): ผู้สอนต้องเป็นบัญชีผู้สอน, เปลี่ยนผู้สอนได้เฉพาะผู้ดูแลระบบ,
ลบ / เปลี่ยนรหัส-ภาค-ปีได้เฉพาะวิชาที่ยังไม่ถูกใช้ (ไม่เผยแพร่ ไม่เคยมีผู้เรียน), เปิดวิชาที่ปิดแล้วคืนได้เฉพาะผู้ดูแลระบบ
"""

from django.conf import settings
from django.db import models

from academics.course_ids import (
    COURSE_ID_REGEX,
    LATEST_TERM_FIRST,
    MAX_COURSE_ID_LENGTH,
    split_course_id,
)
from academics.join_codes import JOIN_CODE_LENGTH, JOIN_CODE_PATTERN
from common.models import TimeStampedModel


class Course(TimeStampedModel):
    """รายวิชา 1 ตัว — มีผู้สอนคนเดียว (teacher) ; ผู้เรียนผูกผ่านตาราง Enrollment"""

    class Semester(models.IntegerChoices):
        """ภาคเรียน (3 = ภาคฤดูร้อน)"""

        FIRST = 1, "ภาคเรียนที่ 1"
        SECOND = 2, "ภาคเรียนที่ 2"
        SUMMER = 3, "ภาคฤดูร้อน"

    # PK = "รหัสวิชา-ภาค-ปี" เช่น "204111-1-2569" (ประกอบด้วย build_course_id() — course_ids.py)
    # อ่านทีละส่วนใช้ course.code / course.semester / course.academic_year ด้านล่าง
    course_id = models.CharField("course_id", primary_key=True, max_length=MAX_COURSE_ID_LENGTH)
    # ผู้สอนที่รับผิดชอบ (1 วิชา 1 คน) — PROTECT: ลบบัญชีผู้สอนที่มีวิชาไม่ได้ (ระบบใช้การระงับแทน)
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="teacher",
        on_delete=models.PROTECT,
        related_name="taught_courses",
    )
    # ชื่อรายวิชา
    name = models.CharField("name", max_length=200)
    # คำอธิบายรายวิชา (Markdown) — ไม่บังคับ
    description = models.TextField("description", blank=True)
    # เปิดให้ผู้เรียนเข้าร่วมเองด้วยรหัสเข้าร่วมหรือไม่
    join_code_enabled = models.BooleanField("join_code_enabled", default=False)
    # รหัสเข้าร่วม (สุ่มแยกจากรหัสวิชา — join_codes.py) ; NULL = ยังไม่เคยเปิดใช้
    # ใช้ NULL แทนข้อความว่าง เพราะ NULL ไม่นับว่า "ซ้ำกัน" จึงมีหลายวิชาที่ยังไม่มีรหัสได้
    join_code = models.CharField(  # noqa: DJ001
        "join_code", max_length=JOIN_CODE_LENGTH, unique=True, null=True, blank=True
    )
    # True = ผู้เรียนเห็นและเข้าใช้งานได้
    is_published = models.BooleanField("is_published", default=False)
    # True = ปิดรายวิชาแล้ว ผู้เรียนดูย้อนหลังได้อย่างเดียว (เปิดคืนได้เฉพาะผู้ดูแลระบบ)
    is_closed = models.BooleanField("is_closed", default=False)
    # ผู้สร้าง (ผู้สอนเอง หรือผู้ดูแลระบบที่สร้างแทน) — ถ้าบัญชีผู้สร้างถูกลบ ช่องนี้กลายเป็นว่าง
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="created_by",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_courses",
    )

    class Meta:
        # ชื่อในหน้า /admin/ = "ชื่อ model (ชื่อตารางจริง)" ให้เทียบกับ docs/database.md และ psql ได้
        # (กติกา docs/database.md §1 — ตรวจโดย common/tests/test_admin_names.py)
        verbose_name = "Course (academics_course)"
        verbose_name_plural = "Course (academics_course)"
        # ภาคล่าสุดขึ้นก่อน แล้วเรียงตามรหัสวิชา (ตรงกับหน้า "รายวิชาของฉัน")
        ordering = LATEST_TERM_FIRST
        constraints = [
            # รูปแบบถูกเสมอ → split_course_id() แยกได้ 3 ส่วนทุกแถว ไม่ว่าข้อมูลเข้ามาทางไหน
            models.CheckConstraint(
                condition=models.Q(course_id__regex=f"^{COURSE_ID_REGEX}$"),
                name="academics_course_course_id_format",
            ),
            # เปิดใช้รหัสเข้าร่วมได้ต่อเมื่อมีรหัสแล้ว
            models.CheckConstraint(
                condition=models.Q(join_code_enabled=False) | models.Q(join_code__isnull=False),
                name="academics_course_join_code_when_enabled",
            ),
            # รหัสเข้าร่วม (ถ้ามี) ต้องเป็นตัวพิมพ์ใหญ่ 8 ตัวจากชุดตัวอักษรที่กำหนด
            models.CheckConstraint(
                condition=models.Q(join_code__isnull=True)
                | models.Q(join_code__regex=JOIN_CODE_PATTERN),
                name="academics_course_join_code_format",
            ),
        ]

    def __str__(self) -> str:
        # เช่น "204111 Python พื้นฐาน (2569/1)" — ใช้ใน /admin/ และ AuditLog.object_repr
        return f"{self.code} {self.name} ({self.academic_year}/{self.semester})"

    def save(self, *args, **kwargs) -> None:
        """
        วิชาใหม่สั่ง INSERT เสมอ (force_insert) → course_id ซ้ำได้ IntegrityError ; ถ้าไม่สั่ง Django จะเห็นว่า
        PK นี้มีแถวอยู่แล้วและ **เขียนทับวิชาเดิม** โดยไม่แจ้งอะไรเลย (แบบเดียวกับ User.save())
        """
        if self._state.adding and not kwargs.get("force_update"):
            kwargs["force_insert"] = True
        super().save(*args, **kwargs)

    # --- ส่วนของ course_id (คำนวณ ไม่ใช่ช่องในฐานข้อมูล — ใช้ใน filter() / order_by() ไม่ได้) ---

    @property
    def code(self) -> str:
        """รหัสวิชา เช่น "204111" """
        return split_course_id(self.course_id)[0]

    @property
    def semester(self) -> int:
        """ภาคเรียน 1 / 2 / 3"""
        return split_course_id(self.course_id)[1]

    @property
    def academic_year(self) -> int:
        """ปีการศึกษา (พ.ศ.) เช่น 2569"""
        return split_course_id(self.course_id)[2]
