"""
ตาราง User — บัญชีผู้ใช้ทุกคนในระบบ (ผู้ดูแลระบบ / ผู้สอน / ผู้เรียน)
อ้างอิง: docs/database.md §3 "Accounts" (รายงานตาราง 4.3) และ §11 v2.3

หลักสำคัญ:
- ไม่มีการสมัครเอง — ผู้ดูแลระบบสร้างทุกบัญชี
- เข้าสู่ระบบด้วยอีเมล หรือ รหัสนักศึกษา/รหัสพนักงาน (ตัวตรวจรหัสอยู่ในขั้น 1.2)
- ไม่ลบบัญชีจริง — ระงับด้วย is_active=False
"""

import re

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone

from accounts.converters import USER_ID_REGEX
from common.models import TimeStampedModel


def normalize_email(value: str) -> str:
    """
    จัดรูปอีเมลให้เป็นแบบเดียวกันเสมอ: ตัดช่องว่างหัว-ท้าย + แปลงเป็นตัวพิมพ์เล็กทั้งหมด
    (A@CMU.ac.th กับ a@cmu.ac.th = คนเดียวกัน — §11 v2.3)
    """
    return value.strip().lower()


def normalize_student_or_staff_id(value: str | None) -> str:
    """
    จัดรูปรหัสนักศึกษา/รหัสพนักงาน: ตัดช่องว่างหัว-ท้าย + แปลงเป็นตัวพิมพ์ใหญ่ (t00001 = T00001)
    ไม่ได้ส่งมา (None) → "" ให้ผู้เรียกตรวจแบบเดียวกับค่าว่าง
    """
    return (value or "").strip().upper()


def normalize_identifier(value: str) -> str:
    """
    จัดรูป "รหัสหรืออีเมล" ที่พิมพ์ในช่องเดียว: มี @ = อีเมล ; ไม่มี = รหัสนักศึกษา/พนักงาน

    **ทุกจุดที่รับรหัสหรืออีเมลต้องใช้ฟังก์ชันนี้** (เข้าสู่ระบบ, ตัวนับล็อกรหัสผ่าน, เพิ่มผู้เรียน)
    ถ้าจุดใดจัดรูปต่างออกไปจะเกิดช่องโหว่ — เช่น เข้าสู่ระบบถือว่า t00001 = T00001 แต่ตัวนับล็อกแยกตัวพิมพ์
    → คนเดารหัสผ่านสลับตัวพิมพ์แล้วลองต่อได้ไม่จำกัด (docs/decisions/primary-key.md)
    """
    if "@" in value:
        return normalize_email(value)
    return normalize_student_or_staff_id(value)


# รหัสที่ Excel ย่อเป็นเลขวิทยาศาสตร์ เช่น 6.9E+08 / 6.61E+08 (คอ1 — ขั้น 5.9 ค)
# Excel มองรหัสตัวเลขยาวเป็น "ตัวเลข" แล้วแสดงแบบย่อเมื่อคอลัมน์แคบ ; บันทึกเป็น .csv / คัดลอกไปวาง
# ได้ค่าที่ย่อแล้ว → เลขจริงหายถาวร (690000001 / 690000002 กลายเป็นค่าเดียวกัน) ระบบกู้คืนไม่ได้
# จึงปฏิเสธพร้อมบอกเหตุผล แทนที่จะสร้างบัญชีที่รหัสผิด ; ต้องมีเครื่องหมาย + / − หลัง E เสมอ
# (Excel แสดงแบบนั้นทุกครั้ง) → รหัสจริงอย่าง "12E3" ไม่ถูกเข้าใจผิด
# แก้รูปแบบนี้ต้องแก้ EXCEL_NUMBER ใน frontend/src/lib/rosterFile.ts ด้วย
EXCEL_NUMBER = re.compile(r"^\d+(?:[.,]\d+)?[eE][+-]\d+$")


def is_excel_number(value: str | None) -> bool:
    """รหัสนี้หน้าตาเหมือนตัวเลขที่ Excel ย่อแล้ว (เช่น 6.9E+08) หรือไม่"""
    return bool(value) and EXCEL_NUMBER.match(value) is not None


# อักขระที่ใช้ในรหัสได้ (หลังจัดรูปแล้ว): A–Z และ 0–9 เท่านั้น — รหัสเป็น PK และอยู่ใน URL (ขั้น PK.2)
# แก้ชุดอักขระนี้ต้องแก้ accounts/converters.py ด้วย (กฎในฐานข้อมูลใช้ค่าจากไฟล์นั้น — ต้องสร้าง migration)
# ใช้ [0-9] ไม่ใช่ \d เพราะ \d ของ Python รับเลขไทย (๐–๙) ด้วย
STUDENT_OR_STAFF_ID = re.compile(r"^[A-Z0-9]+\Z")


def validate_student_or_staff_id(value: str) -> None:
    """
    ตรวจรหัสนักศึกษา/พนักงาน (ตัวพิมพ์เล็กผ่านได้ — save() แปลงเป็นตัวใหญ่ให้)
    - รหัสที่ Excel ย่อ → excel_number (ตรวจก่อน เพราะบอกวิธีแก้ได้ตรงกว่า)
    - มีอักขระอื่นนอกจาก A–Z, 0–9 → id_characters
    ใช้ร่วมกันทั้งฟอร์ม /admin/, createsuperuser (ผ่าน validators ของ field) และ API
    """
    value = normalize_student_or_staff_id(value)
    if is_excel_number(value):
        raise ValidationError("The ID looks like a number shortened by Excel.", code="excel_number")
    if not STUDENT_OR_STAFF_ID.match(value):
        raise ValidationError("Use only letters A-Z and digits 0-9.", code="id_characters")


class UserManager(BaseUserManager["User"]):
    """ตัวช่วยสร้าง/ค้นหาผู้ใช้ (ใช้แทนตัวเดิมของ Django ที่อิง username)"""

    def get_by_natural_key(self, username: str | None) -> "User":
        """
        หาผู้ใช้จากอีเมล — Django เรียกตอนเข้าสู่ระบบหน้า /admin/
        จัดรูปอีเมลก่อนค้น จึงพิมพ์ตัวพิมพ์ใหญ่มาก็หาเจอ
        """
        return self.get(email=normalize_email(username or ""))

    def _create_user(self, email: str, password: str | None, **extra_fields) -> "User":
        """สร้างผู้ใช้ 1 คน: ตรวจอีเมล/บทบาท/รหัส แล้วเข้ารหัสรหัสผ่านก่อนบันทึก"""
        if not email:
            raise ValueError("email is required")
        if extra_fields.get("role") not in User.Role.values:
            raise ValueError("role must be one of: " + ", ".join(User.Role.values))
        # ทุกคนต้องมีรหัส รวมผู้ดูแลระบบ (งฒ1 — รหัสเป็น PK ซึ่งว่างไม่ได้)
        if not normalize_student_or_staff_id(extra_fields.get("student_or_staff_id")):
            raise ValueError("student_or_staff_id is required")
        user = self.model(email=email, **extra_fields)
        # set_password เก็บเฉพาะค่าที่เข้ารหัสแล้ว (hash) ; ถ้า password=None → บัญชีนั้น login ไม่ได้
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, email: str, password: str | None = None, **extra_fields) -> "User":
        """สร้างผู้ใช้ทั่วไป — ต้องระบุ role ; ไม่มีสิทธิ์เข้าหน้า /admin/"""
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        return self._create_user(email, password, **extra_fields)

    def create_superuser(self, email: str, password: str | None = None, **extra_fields) -> "User":
        """
        สร้างผู้ดูแลระบบที่เข้าหน้า /admin/ ได้ทุกอย่าง (ใช้โดยคำสั่ง createsuperuser)
        บทบาทในระบบ = admin เสมอ
        """
        extra_fields.setdefault("role", User.Role.ADMIN)
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        if extra_fields["role"] != User.Role.ADMIN:
            raise ValueError("superuser must have role=admin")
        if not extra_fields["is_staff"] or not extra_fields["is_superuser"]:
            raise ValueError("superuser must have is_staff=True and is_superuser=True")
        return self._create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin, TimeStampedModel):
    """
    บัญชีผู้ใช้ 1 คน (1 บัญชี = 1 บทบาท)

    สิทธิ์ในรายวิชาไม่ได้ดูจาก role อย่างเดียว — ดูจาก Course.teacher และ Enrollment
    ส่วน is_staff / is_superuser ใช้กับหน้า Django admin เท่านั้น แยกจาก role
    """

    class Role(models.TextChoices):
        """บทบาทระดับระบบ (รายงานตาราง 3.1)"""

        ADMIN = "admin", "ผู้ดูแลระบบ"
        TEACHER = "teacher", "ผู้สอน"
        STUDENT = "student", "ผู้เรียน"

    # รหัสนักศึกษา/รหัสพนักงาน — **Primary Key** (งฒ1 — คำแนะนำอาจารย์ที่ปรึกษา: ตารางที่มีรหัสจริงใช้รหัสนั้น)
    # ตาราง User จึงไม่มีช่อง id ; FK ของตารางอื่นเก็บรหัสนี้ ; ใช้เข้าสู่ระบบได้ ; เก็บเป็นตัวพิมพ์ใหญ่ (จัดรูปใน save())
    # เปลี่ยนรหัสต้องผ่าน accounts/user_ids.py เท่านั้น — แก้ค่าแล้ว save() จะได้บัญชีที่ 2 แทนการแก้บัญชีเดิม
    student_or_staff_id = models.CharField(
        "student_or_staff_id",
        max_length=20,
        primary_key=True,
        validators=[validate_student_or_staff_id],
    )
    # อีเมล — ใช้เข้าสู่ระบบได้ ; เก็บเป็นตัวพิมพ์เล็กเสมอ (จัดรูปใน save())
    email = models.EmailField("email", unique=True)
    # บทบาทระดับระบบ — จะใส่ไว้ใน token ตอนเข้าสู่ระบบด้วย (ขั้น 1.2)
    role = models.CharField("role", max_length=10, choices=Role.choices)
    # ชื่อ-นามสกุล (ภาษาใดก็ได้)
    first_name = models.CharField("first_name", max_length=150)
    last_name = models.CharField("last_name", max_length=150)
    # False = ผู้ดูแลระบบระงับบัญชี → เข้าสู่ระบบไม่ได้ (ไม่ลบบัญชีจริง)
    is_active = models.BooleanField("is_active", default=True)
    # สิทธิ์เข้าหน้า Django admin (สำหรับนักพัฒนา) — ไม่เกี่ยวกับ role
    is_staff = models.BooleanField("is_staff", default=False)
    # รูปประจำตัว — เก็บ "ตำแหน่งไฟล์" (เช่น avatars/xxx.webp) ไม่เก็บลิงก์เต็ม ;
    # ระบบสร้างลิงก์ตอนเรียกใช้ ; การตรวจ/ย่อรูปทำตอนอัปโหลด (ขั้น 1.7)
    avatar_url = models.FileField("avatar_url", upload_to="avatars/", max_length=255, blank=True)
    # ผู้ดูแลระบบที่สร้างบัญชีนี้ — ว่าง = บัญชีผู้ดูแลระบบเริ่มต้น ;
    # ถ้าผู้สร้างถูกลบ (ปกติไม่ลบ) ช่องนี้กลายเป็นว่าง ไม่ลบบัญชีตามไปด้วย
    created_by = models.ForeignKey(
        "self",
        verbose_name="created_by",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_users",
    )
    # วันที่สร้างบัญชี (ชื่อมาตรฐานของ Django ตามสเปก) — last_login มาจาก AbstractBaseUser
    date_joined = models.DateTimeField("date_joined", default=timezone.now)

    objects = UserManager()

    # ช่องที่ใช้เป็น "ชื่อผู้ใช้" ตอนเข้าสู่ระบบหน้า /admin/ และใน createsuperuser
    USERNAME_FIELD = "email"
    EMAIL_FIELD = "email"
    # ช่องที่ createsuperuser ถามเพิ่ม (นอกจากอีเมลและรหัสผ่าน)
    REQUIRED_FIELDS = ["student_or_staff_id", "first_name", "last_name"]

    class Meta:
        # ชื่อในหน้า /admin/ = "ชื่อ model (ชื่อตารางจริง)" ให้เทียบกับ docs/database.md และ psql ได้
        # (กติกา docs/database.md §1 — ตรวจโดย common/tests/test_admin_names.py)
        verbose_name = "User (accounts_user)"
        verbose_name_plural = "User (accounts_user)"
        ordering = ["student_or_staff_id"]
        constraints = [
            # ชั้นป้องกันที่ 2: กันอีเมลซ้ำแบบไม่สนตัวพิมพ์ใหญ่/เล็กในระดับฐานข้อมูล
            # (เผื่อมีการเขียนข้อมูลที่ไม่ผ่าน save() เช่น bulk update)
            models.UniqueConstraint(Lower("email"), name="accounts_user_email_ci_unique"),
            # บทบาทต้องเป็น 1 ใน 3 ค่าของ Role — ค่าอื่นทำให้บัญชีไม่ตรงกับสิทธิ์แบบใดเลย
            # (เพิ่มบทบาทใหม่ต้องแก้ที่นี่และสร้าง migration ด้วย)
            models.CheckConstraint(
                condition=models.Q(role__in=["admin", "teacher", "student"]),
                name="accounts_user_role_valid",
            ),
            # รหัสเป็น PK และอยู่ใน URL — รหัสผิดรูปแบบ (เช่น ab-1) จะเปิดหน้าของบัญชีนั้นไม่ได้
            # เพราะ URL รับเฉพาะรูปแบบเดียวกันนี้ (accounts/converters.py)
            models.CheckConstraint(
                condition=models.Q(student_or_staff_id__regex=f"^{USER_ID_REGEX}$"),
                name="accounts_user_student_or_staff_id_format",
            ),
        ]

    def __str__(self) -> str:
        return self.email

    def save(self, *args, **kwargs) -> None:
        """
        จัดรูปอีเมลและรหัสก่อนบันทึกทุกครั้ง (ไม่ว่าจะสร้างจากที่ไหน)

        บัญชีใหม่สั่ง INSERT เสมอ (force_insert) → รหัสซ้ำได้ IntegrityError ; ถ้าไม่สั่ง Django จะเห็นว่า
        PK นี้มีแถวอยู่แล้วและ **เขียนทับบัญชีเดิมของคนอื่น** โดยไม่แจ้งอะไรเลย
        """
        if self._state.adding and not kwargs.get("force_update"):
            kwargs["force_insert"] = True
        self.email = normalize_email(self.email or "")
        self.student_or_staff_id = normalize_student_or_staff_id(self.student_or_staff_id)
        super().save(*args, **kwargs)

    def clean(self) -> None:
        """
        จัดรูปก่อนตรวจความถูกต้องในฟอร์ม (เช่น หน้า /admin/) เพื่อให้ตรวจซ้ำได้ถูกต้อง
        และให้รหัสตัวพิมพ์เล็ก (t00001) ผ่าน CheckConstraint — ฟอร์มตรวจกฎของตารางก่อนเรียก save()
        """
        super().clean()
        self.email = normalize_email(self.email or "")
        self.student_or_staff_id = normalize_student_or_staff_id(self.student_or_staff_id)

    def get_full_name(self) -> str:
        """ชื่อเต็ม "ชื่อ นามสกุล" """
        return f"{self.first_name} {self.last_name}".strip()

    def get_short_name(self) -> str:
        """ชื่อสั้น (ชื่อจริง)"""
        return self.first_name
