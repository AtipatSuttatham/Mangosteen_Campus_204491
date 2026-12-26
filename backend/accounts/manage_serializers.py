"""
ตัวแปลง/ตรวจข้อมูล (serializer) ของ API จัดการบัญชีผู้ใช้สำหรับผู้ดูแลระบบ (UC-04 — ขั้น 2.3)
ที่อยู่ทั้งหมดอยู่ใต้ /api/v1/admin/users/ (accounts/manage_urls.py) — อ้างอิง docs/api.md §7
"""

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from accounts.models import (
    User,
    normalize_email,
    normalize_student_or_staff_id,
    validate_student_or_staff_id,
)
from accounts.role_lock import is_role_locked
from accounts.user_deletion import user_has_linked_data
from accounts.user_ids import change_user_id


def identity_locked(user: User) -> bool:
    """
    อีเมล / รหัสนักศึกษา-พนักงาน ถูกล็อกแล้วหรือยัง (ผู้ใช้เลือก คร2 ขั้น 5.9 ก)
    ล็อกเมื่อเจ้าของบัญชีเข้าสู่ระบบแล้วอย่างน้อย 1 ครั้ง (last_login ตั้งตอนเข้าสู่ระบบ — accounts/views.py)
    ทำไมไม่ล็อกตั้งแต่สร้าง: ระบบไม่ลบบัญชีที่ใช้งานแล้ว ถ้าพิมพ์อีเมลผิดตอนสร้างจะแก้ไม่ได้เลย
    ทำไมล็อกหลังเข้าสู่ระบบ: บัญชีถูกใช้จริงแล้ว ตัวตนที่ใช้เข้าสู่ระบบ / ที่ผู้สอนใช้ค้นหาต้องไม่เปลี่ยน
    """
    return user.last_login is not None


class AdminUserSerializer(serializers.ModelSerializer):
    """
    ข้อมูลบัญชี 1 คนที่ผู้ดูแลระบบเห็น (รายการ / รายละเอียด / ผลหลังเพิ่ม-แก้-ระงับ)
    ไม่มีข้อมูลภายใน เช่น รหัสผ่าน, is_staff, is_superuser
    """

    # JSON ยังใช้ชื่อ id (docs/api.md) ; ค่า = รหัสนักศึกษา/พนักงาน ซึ่งเป็น PK (ขั้น PK.2)
    id = serializers.CharField(source="pk", read_only=True)
    # ลิงก์รูปประจำตัว (ระบบสร้างจากตำแหน่งไฟล์) ; ไม่มีรูป = null — แบบเดียวกับ MeSerializer
    avatar_url = serializers.SerializerMethodField()
    # อีเมล / รหัส แก้ไม่ได้แล้ว (เจ้าของบัญชีเคยเข้าสู่ระบบ — คร2) — หน้าแก้ไขแสดงช่องแบบล็อก
    identity_locked = serializers.SerializerMethodField()
    # มีข้อมูลผูก (วิชา / การลงทะเบียน / การทำแบบทดสอบ / ประวัติ ฯลฯ) → ลบถาวรไม่ได้ ใช้ระงับแทน (คห1)
    has_linked_data = serializers.SerializerMethodField()
    # เปลี่ยนบทบาทไม่ได้ เพราะมีรายวิชาผูกอยู่ (accounts/role_lock.py) — หน้าแก้ไขแสดงช่องแบบล็อก
    role_locked = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "student_or_staff_id",
            "role",
            "first_name",
            "last_name",
            # False = ถูกระงับ
            "is_active",
            "avatar_url",
            # วันที่สร้างบัญชี / เข้าสู่ระบบล่าสุด (ยังไม่เคย = null) — เวลา UTC
            "date_joined",
            "last_login",
            "identity_locked",
            "has_linked_data",
            "role_locked",
        ]
        read_only_fields = fields

    def get_avatar_url(self, user: User) -> str | None:
        return user.avatar_url.url if user.avatar_url else None

    def get_identity_locked(self, user: User) -> bool:
        return identity_locked(user)

    def get_has_linked_data(self, user: User) -> bool:
        # หน้ารายชื่อเติมค่านี้มาแล้วด้วย with_linked_data (คำสั่งเดียวทั้งหน้า) ; ที่อื่นถามทีละคน
        return user_has_linked_data(user)

    def get_role_locked(self, user: User) -> bool:
        # หน้ารายชื่อเติมมาแล้วด้วย with_role_lock เช่นกัน
        return is_role_locked(user)


class AdminUserFilterSerializer(serializers.Serializer):
    """
    ตัวกรองของหน้ารายชื่อ: GET /api/v1/admin/users/?search=&role=&is_active=&page=
    ทุกตัวไม่บังคับ ; ค่าที่ไม่รู้จัก (เช่น role=boss) → 400 validation_error {"role": ["invalid_choice"]}
    """

    # คำค้น: ชื่อ / นามสกุล / ชื่อเต็ม / อีเมล / รหัส (ไม่สนตัวพิมพ์ ; ว่าง = ไม่กรอง)
    search = serializers.CharField(required=False, allow_blank=True, max_length=100)
    # บทบาท: admin / teacher / student
    role = serializers.ChoiceField(choices=User.Role.choices, required=False)
    # สถานะ: "true" = ใช้งานได้, "false" = ถูกระงับ
    # (ใช้ ChoiceField ไม่ใช้ BooleanField เพราะ BooleanField ตีความ "ไม่ส่งมา" ใน query string เป็น false)
    is_active = serializers.ChoiceField(choices=["true", "false"], required=False)


def _password_errors(error: DjangoValidationError) -> serializers.ValidationError:
    """แปลง error ของกฎรหัสผ่าน Django เป็น error ของ DRF โดยคงรหัสของแต่ละกฎไว้ (เหมือนขั้น 1.7)"""
    return serializers.ValidationError(
        [
            serializers.ErrorDetail(" ".join(item.messages), code=item.code)
            for item in error.error_list
        ]
    )


class AdminUserWriteSerializer(serializers.ModelSerializer):
    """
    ตรวจข้อมูลบัญชีที่ผู้ดูแลระบบกรอก — ใช้ตอนแก้ไข (PATCH ส่งเฉพาะช่องที่แก้ก็ได้)
    และเป็นฐานของตัวเพิ่มบัญชี

    - first_name / last_name: ห้ามว่าง (ตัดช่องว่างหัว-ท้าย)
    - email: ตรวจรูปแบบ, เก็บตัวพิมพ์เล็ก, ห้ามซ้ำกับบัญชีอื่น (ไม่สนตัวพิมพ์) → {"email": ["unique"]}
    - student_or_staff_id: ห้ามว่าง (งฒ1 — ทุกคนต้องมีรหัส), เก็บตัวพิมพ์ใหญ่, ห้ามซ้ำ → ["unique"] ;
      มีอักขระอื่นนอกจาก A–Z, 0–9 → ["id_characters"] ; รหัสที่ Excel ย่อ (เช่น 6.9E+08) → ["excel_number"]
    - role: admin / teacher / student
    ช่องอื่น (is_active, is_staff ฯลฯ) ไม่อยู่ในรายการ → ส่งมาก็ไม่มีผล
    (ระงับ/เปิดใช้งานมีที่อยู่ของตัวเอง ; is_staff ใช้กับ Django admin เท่านั้น ไม่ตั้งผ่าน API)
    """

    class Meta:
        model = User
        fields = ["email", "student_or_staff_id", "first_name", "last_name", "role"]
        extra_kwargs = {
            # ปิดตัวตรวจซ้ำอัตโนมัติ (เทียบก่อนจัดรูป) — ตรวจเองใน validate_* หลังจัดรูปแทน
            "email": {"validators": []},
            "student_or_staff_id": {"validators": []},
        }

    def _others(self):
        """บัญชีอื่นทั้งหมด (ตอนแก้ไขไม่นับบัญชีที่กำลังแก้)"""
        users = User.objects.all()
        return users.exclude(pk=self.instance.pk) if self.instance else users

    def _ensure_identity_unlocked(self, field: str, new_value: str | None) -> None:
        """
        แก้อีเมล / รหัสของบัญชีที่เจ้าของเคยเข้าสู่ระบบแล้ว → {"<ช่อง>": ["locked"]} (คร2)
        ส่งค่าเดิมมาได้ (ไม่ถือว่าแก้) ; ตอนเพิ่มบัญชีใหม่ไม่มี instance จึงไม่ตรวจ
        เกิดได้จริงเมื่อเจ้าของบัญชีเข้าสู่ระบบระหว่างที่ผู้ดูแลระบบเปิดหน้าต่างแก้ไขค้างไว้
        """
        user = self.instance
        if user is not None and identity_locked(user) and getattr(user, field) != new_value:
            raise serializers.ValidationError(
                "This field cannot change after the user has signed in.", code="locked"
            )

    def _ensure_id_format(self, value: str) -> None:
        """ตรวจรูปแบบด้วย validate_student_or_staff_id → ["excel_number"] / ["id_characters"]"""
        try:
            validate_student_or_staff_id(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.message, code=error.code) from error

    def validate_email(self, value: str) -> str:
        email = normalize_email(value)
        self._ensure_identity_unlocked("email", email)
        if self._others().filter(email=email).exists():
            raise serializers.ValidationError("This email is already in use.", code="unique")
        return email

    def validate_student_or_staff_id(self, value: str) -> str:
        value = normalize_student_or_staff_id(value)
        self._ensure_id_format(value)
        self._ensure_identity_unlocked("student_or_staff_id", value)
        if self._others().filter(student_or_staff_id=value).exists():
            raise serializers.ValidationError("This ID is already in use.", code="unique")
        return value

    def update(self, instance: User, validated_data: dict) -> User:
        """รหัสเป็น PK จึงแยกไปเปลี่ยนด้วย change_user_id() — คืนบัญชีที่โหลดใหม่ถ้ารหัสเปลี่ยน"""
        new_id = validated_data.pop("student_or_staff_id", instance.pk)
        user = super().update(instance, validated_data)
        return user if new_id == user.pk else change_user_id(user, new_id)


class AdminUserCreateSerializer(AdminUserWriteSerializer):
    """
    เพิ่มบัญชี: POST /api/v1/admin/users/  — ทุกช่องบังคับ

    - password: รหัสผ่านชั่วคราวที่ผู้ดูแลระบบพิมพ์/สุ่ม (ไม่ตัดช่องว่าง) ต้องผ่านกฎ 4 ข้อของ Django
      โดยข้อ "ไม่คล้ายชื่อ/อีเมล" เทียบกับข้อมูลของบัญชีใหม่ → รหัสของกฎใต้ช่อง password
    """

    password = serializers.CharField(max_length=128, trim_whitespace=False, write_only=True)

    class Meta(AdminUserWriteSerializer.Meta):
        fields = [*AdminUserWriteSerializer.Meta.fields, "password"]

    def validate(self, attrs: dict) -> dict:
        # ตรวจรหัสผ่านหลังตรวจช่องอื่น เพื่อเทียบกับชื่อ/อีเมลของบัญชีใหม่ (ยังไม่บันทึก)
        candidate = User(**{name: value for name, value in attrs.items() if name != "password"})
        try:
            validate_password(attrs["password"], candidate)
        except DjangoValidationError as error:
            raise serializers.ValidationError(
                {"password": _password_errors(error).detail}
            ) from error
        return attrs


class AdminPasswordResetSerializer(serializers.Serializer):
    """
    รีเซ็ตรหัสผ่าน: POST /api/v1/admin/users/{id}/password/  {new_password}
    ต้องผ่านกฎ 4 ข้อ (ข้อ "ไม่คล้ายชื่อ/อีเมล" เทียบกับเจ้าของบัญชี) ; ต้องส่ง context={"user": เจ้าของบัญชี}
    """

    new_password = serializers.CharField(max_length=128, trim_whitespace=False)

    def validate_new_password(self, value: str) -> str:
        try:
            validate_password(value, self.context["user"])
        except DjangoValidationError as error:
            raise _password_errors(error) from error
        return value


class CsvUploadSerializer(serializers.Serializer):
    """
    ไฟล์ที่อัปโหลดเพื่อนำเข้าบัญชี (multipart ช่อง "file") — ขั้น 2.4
    ไม่ส่งไฟล์ → {"file": ["required"]} ; ไฟล์ว่างผ่านตรงนี้ แล้วไปตอบ csv_empty ในตัวอ่านไฟล์
    (ขนาด / การเข้ารหัส / หัวตาราง ตรวจใน accounts/csv_import.py)
    """

    file = serializers.FileField(allow_empty_file=True)


# ค่าในคอลัมน์ role ที่รับ (ไม่สนตัวพิมพ์ — ผู้ใช้เลือกข้อ 2.ก ขั้น 2.4: รับทั้งอังกฤษและไทย)
CSV_ROLE_ALIASES = {
    "teacher": User.Role.TEACHER,
    "ผู้สอน": User.Role.TEACHER,
    "student": User.Role.STUDENT,
    "ผู้เรียน": User.Role.STUDENT,
}
# ค่าที่หมายถึงผู้ดูแลระบบ → ผิดเสมอ (สร้างผู้ดูแลระบบจาก CSV ไม่ได้ — csv_admin_not_allowed)
CSV_ADMIN_ALIASES = {"admin", "ผู้ดูแลระบบ"}


def csv_role(value: str) -> str | None:
    """แปลงค่าในคอลัมน์ role เป็นบทบาทในระบบ (teacher / student) ; ไม่รู้จัก → None"""
    return CSV_ROLE_ALIASES.get(value.strip().lower())


class CsvRowSerializer(AdminUserWriteSerializer):
    """
    ตรวจข้อมูล 1 แถวของไฟล์ CSV — กติกาเดียวกับเพิ่มบัญชีทีละคน (ชื่อห้ามว่าง, รูปแบบอีเมล, ความยาว ฯลฯ)
    ต่างกันที่:
    - role: รับ teacher / student / ผู้สอน / ผู้เรียน ; admin → csv_admin_not_allowed ;
      ค่าอื่น → invalid_choice
    - ตรวจซ้ำกับบัญชีในระบบจากชุดข้อมูลที่โหลดไว้ครั้งเดียวทั้งไฟล์ (ไม่ถามฐานข้อมูลทีละแถว — 500 แถวก็เร็ว)
      ซ้ำในระบบ → unique ; ซ้ำกับแถวก่อนหน้าในไฟล์เดียวกัน → duplicate_in_file (จดแถวที่ซ้ำไว้ใน duplicate_of)

    context ที่ต้องส่ง (ใช้ร่วมกันทุกแถวของไฟล์):
        existing_emails / existing_ids : อีเมล / รหัสที่มีอยู่แล้วในระบบ
        seen_emails / seen_ids         : {ค่า: เลขแถวแรกที่ใช้ค่านี้} — ตัวตรวจเติมให้เอง
        row                            : เลขแถวของแถวนี้
    """

    # รับข้อความใด ๆ แล้วแปลงเองใน validate_role (ไม่ใช้ ChoiceField เพราะต้องรับค่าภาษาไทย)
    role = serializers.CharField()

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # {ชื่อคอลัมน์: เลขแถวก่อนหน้าที่ใช้ค่าเดียวกัน} — ใช้ประกอบรายงาน duplicate_in_file
        self.duplicate_of: dict[str, int] = {}

    def _check_duplicate(self, column: str, value: str, existing: set, seen: dict) -> None:
        """ซ้ำกับบัญชีในระบบ → unique ; ซ้ำกับแถวก่อนหน้าในไฟล์ → duplicate_in_file ; ไม่ซ้ำ → จดว่าแถวนี้ใช้แล้ว"""
        if value in existing:
            raise serializers.ValidationError("Already in use.", code="unique")
        if value in seen:
            self.duplicate_of[column] = seen[value]
            raise serializers.ValidationError("Duplicated in this file.", code="duplicate_in_file")
        seen[value] = self.context["row"]

    def validate_email(self, value: str) -> str:
        email = normalize_email(value)
        self._check_duplicate(
            "email", email, self.context["existing_emails"], self.context["seen_emails"]
        )
        return email

    def validate_student_or_staff_id(self, value: str) -> str:
        value = normalize_student_or_staff_id(value)
        self._ensure_id_format(value)
        self._check_duplicate(
            "student_or_staff_id", value, self.context["existing_ids"], self.context["seen_ids"]
        )
        return value

    def validate_role(self, value: str) -> str:
        if value.strip().lower() in CSV_ADMIN_ALIASES:
            raise serializers.ValidationError(
                "Admins cannot be imported from CSV.", code="csv_admin_not_allowed"
            )
        role = csv_role(value)
        if role is None:
            raise serializers.ValidationError("Unknown role.", code="invalid_choice")
        return role
