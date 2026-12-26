"""
ตัวแปลง/ตรวจข้อมูล (serializer) ของ API รายวิชา (ขั้น 3.3) — อ้างอิง docs/api.md §8

- CourseSerializer: ข้อมูลเต็มที่ผู้สอนเจ้าของวิชา / ผู้ดูแลระบบเห็น
- StudentCourseSerializer: ข้อมูลหัวรายวิชาที่ผู้เรียนเห็น (ไม่มีรหัสเข้าร่วม / จำนวนผู้เรียน)
- CourseWriteSerializer: ตรวจข้อมูลตอนสร้าง / แก้ไขวิชา
- AdminCourseFilterSerializer: ตัวกรองของหน้าจัดการรายวิชา (ผู้ดูแลระบบ)
- AdminTeacherOptionSerializer: รายชื่อผู้สอนสำหรับช่องเลือก / ตัวกรองของผู้ดูแลระบบ (ขั้น 3.8)
"""

import re

from rest_framework import serializers

from academics.access import is_unused
from academics.course_ids import (
    CODE_INPUT,
    MAX_ACADEMIC_YEAR,
    MAX_CODE_LENGTH,
    MIN_ACADEMIC_YEAR,
    build_course_id,
    change_course_id,
)
from academics.models import Course
from accounts.converters import USER_ID_REGEX
from accounts.models import User


class CourseTeacherSerializer(serializers.ModelSerializer):
    """ผู้สอนของวิชา (แสดงชื่อ + ถูกระงับไหม — หน้าผู้ดูแลระบบแสดง "บัญชีผู้สอนถูกระงับ")"""

    # JSON ยังใช้ชื่อ id (docs/api.md) ; ค่า = รหัสนักศึกษา/พนักงาน ซึ่งเป็น PK (ขั้น PK.2)
    id = serializers.CharField(source="pk", read_only=True)

    class Meta:
        model = User
        fields = ["id", "first_name", "last_name", "is_active"]
        read_only_fields = fields


class StudentCourseTeacherSerializer(serializers.ModelSerializer):
    """
    ผู้สอนของวิชาที่ผู้เรียนเห็น — **ไม่มี id** เพราะ id คือรหัสพนักงานซึ่งใช้เข้าสู่ระบบได้ (ขั้น PK.2)
    (เดิมส่งได้เพราะเป็นเลขรันที่ไม่บอกอะไร)
    """

    class Meta:
        model = User
        fields = ["first_name", "last_name", "is_active"]
        read_only_fields = fields


class StudentCourseSerializer(serializers.ModelSerializer):
    """
    ข้อมูลรายวิชาที่ผู้เรียนเห็น (หน้า "รายวิชาของฉัน" + หัวหน้ารายวิชา)
    ไม่มีรหัสเข้าร่วม / จำนวนผู้เรียน / สถานะเผยแพร่ (ผู้เรียนเห็นเฉพาะวิชาที่เผยแพร่แล้วอยู่แล้ว)
    """

    # JSON ยังใช้ชื่อ id (docs/api.md) ; ค่า = course_id ซึ่งเป็น PK เช่น "204111-1-2569" (ขั้น PK.3)
    id = serializers.CharField(source="pk", read_only=True)
    teacher = StudentCourseTeacherSerializer(read_only=True)

    class Meta:
        model = Course
        fields = [
            "id",
            # 3 ช่องนี้แยกมาจาก course_id (@property ของ model) — ส่งให้เพื่อให้หน้าเว็บไม่ต้องแยกข้อความเอง
            "academic_year",
            "semester",
            "code",
            "name",
            "description",
            "teacher",
            # True = ปิดแล้ว ดูย้อนหลังได้อย่างเดียว
            "is_closed",
        ]
        read_only_fields = fields


class CourseSerializer(StudentCourseSerializer):
    """
    ข้อมูลรายวิชาเต็มที่ผู้สอนเจ้าของวิชา / ผู้ดูแลระบบเห็น
    ช่องคำนวณมาจาก academics.access.with_stats() — ถ้าไม่ได้เติมไว้จะคำนวณจากฐานข้อมูลแทน
    """

    # ผู้สอนเจ้าของวิชา / ผู้ดูแลระบบเห็นรหัสผู้สอนได้ (หน้าตั้งค่าใช้เลือกผู้สอน)
    teacher = CourseTeacherSerializer(read_only=True)
    # จำนวนผู้เรียนที่กำลังเรียน
    student_count = serializers.SerializerMethodField()
    # ลบวิชานี้ได้ไหม (ยังไม่เผยแพร่ + ไม่ปิด + ไม่เคยมีผู้เรียน) — หน้าจอใช้ตัดสิน 2 เรื่อง:
    # แสดงปุ่ม "ลบ" และเปิดให้แก้รหัสวิชา / ภาค / ปี (เงื่อนไขเดียวกัน — access.is_unused)
    can_delete = serializers.SerializerMethodField()
    # เวลา / ผู้ปิดรายวิชาครั้งล่าสุด (เฉพาะตอนปิดอยู่ ; อ่านจาก AuditLog close_course)
    closed_at = serializers.SerializerMethodField()
    closed_by = serializers.SerializerMethodField()

    class Meta(StudentCourseSerializer.Meta):
        fields = [
            *StudentCourseSerializer.Meta.fields,
            "is_published",
            "join_code_enabled",
            "join_code",
            "student_count",
            "can_delete",
            "closed_at",
            "closed_by",
            "created_at",
        ]
        read_only_fields = fields

    def get_student_count(self, course: Course) -> int:
        count = getattr(course, "active_count", None)
        if count is None:
            count = course.enrollments.filter(status="active").count()
        return count

    def get_can_delete(self, course: Course) -> bool:
        return is_unused(course)

    def get_closed_at(self, course: Course):
        closed_at = getattr(course, "closed_at", None)
        if not course.is_closed or closed_at is None:
            return None
        return serializers.DateTimeField().to_representation(closed_at)

    def get_closed_by(self, course: Course) -> str | None:
        if not course.is_closed or getattr(course, "closed_at", None) is None:
            return None
        # ชื่อผู้ปิด (บัญชีผู้ปิดถูกลบ → ไม่มีชื่อ = null)
        parts = [getattr(course, "closed_by_first", None), getattr(course, "closed_by_last", None)]
        name = " ".join(part for part in parts if part)
        return name or None


# 3 ช่องในฟอร์มที่ประกอบกันเป็น course_id (ชื่อตรงกับพารามิเตอร์ของ build_course_id)
IDENTITY_FIELDS = ("code", "semester", "academic_year")


class CourseWriteSerializer(serializers.ModelSerializer):
    """
    ตรวจข้อมูลรายวิชาตอนสร้าง (POST) / แก้ไข (PATCH ส่งเฉพาะช่องที่แก้ก็ได้)

    - academic_year: 2500–2700 → นอกช่วงได้ {"academic_year": ["min_value" | "max_value"]}
    - semester: 1 / 2 / 3 → อื่น ๆ ได้ "invalid_choice"
    - code / name: ห้ามว่าง (ตัดช่องว่างหัว-ท้าย) ; description ว่างได้
    - code: A–Z / 0–9 ไม่เกิน 20 ตัว (ตัวเล็กแปลงเป็นตัวใหญ่) → อักขระอื่นได้ "course_code_characters"
    - เปลี่ยน code / semester / academic_year ได้เฉพาะวิชาที่ยังไม่ถูกใช้ → อื่น ๆ ได้ "course_identity_locked"
      ที่ช่องที่พยายามเปลี่ยน (3 ช่องนี้ประกอบเป็น course_id ซึ่งเป็น PK และอยู่ในลิงก์ของวิชา)
    - code ซ้ำกับวิชาอื่นในปี + ภาคเดียวกัน → {"code": ["course_code_duplicate"]}
    - teacher: รหัสผู้ใช้ — ต้องเป็นบัญชีผู้สอนที่ใช้งานได้ → อื่น ๆ ได้ "teacher_not_assignable"
      (ใครส่งช่องนี้ได้ ตัดสินใน views.py: ผู้ดูแลระบบเท่านั้น)
    """

    academic_year = serializers.IntegerField(
        min_value=MIN_ACADEMIC_YEAR, max_value=MAX_ACADEMIC_YEAR
    )
    semester = serializers.ChoiceField(choices=Course.Semester.choices)
    code = serializers.CharField(max_length=MAX_CODE_LENGTH)
    teacher = serializers.PrimaryKeyRelatedField(queryset=User.objects.all(), required=False)

    class Meta:
        model = Course
        fields = ["academic_year", "semester", "code", "name", "description", "teacher"]
        extra_kwargs = {"description": {"required": False}}

    def validate_code(self, code: str) -> str:
        if not CODE_INPUT.match(code):
            raise serializers.ValidationError(
                "Use only letters A-Z and digits 0-9.", code="course_code_characters"
            )
        return code.upper()

    def validate_teacher(self, teacher: User) -> User:
        if teacher.role != User.Role.TEACHER or not teacher.is_active:
            raise serializers.ValidationError([teacher_not_assignable()])
        return teacher

    def validate(self, attrs: dict) -> dict:
        """
        ประกอบ 3 ช่อง (ค่าที่ส่งมา หรือค่าเดิมของวิชากรณี PATCH ส่งมาไม่ครบ) เป็น course_id แล้วตรวจ
        ผลลัพธ์มี course_id แทน code / semester / academic_year — create() / update() ใช้ต่อ
        """
        current = self.instance
        sent = {name: attrs.pop(name) for name in IDENTITY_FIELDS if name in attrs}
        parts = {name: sent.get(name, getattr(current, name, None)) for name in IDENTITY_FIELDS}
        course_id = build_course_id(**parts)
        if current is not None and course_id == current.pk:
            return attrs

        if current is not None and not is_unused(current):
            locked = serializers.ErrorDetail(
                "The code and term cannot change once the course is in use.",
                code="course_identity_locked",
            )
            raise serializers.ValidationError(
                {name: [locked] for name, value in sent.items() if value != getattr(current, name)}
            )
        if Course.objects.filter(pk=course_id).exists():
            raise course_code_duplicate_error()
        return {**attrs, "course_id": course_id}

    def update(self, instance: Course, validated_data: dict) -> Course:
        """course_id เป็น PK จึงแยกไปเปลี่ยนด้วย change_course_id() — คืนวิชาที่โหลดใหม่ถ้ารหัสเปลี่ยน"""
        new_id = validated_data.pop("course_id", instance.pk)
        course = super().update(instance, validated_data)
        return course if new_id == course.pk else change_course_id(course, new_id)


def lock_teacher(teacher: User) -> None:
    """
    ล็อกแถวผู้สอนแล้วตรวจซ้ำว่ายังสอนได้ — เรียกใน transaction.atomic() ก่อนบันทึกผู้สอนลงวิชา
    ทำไมต้องตรวจซ้ำ: ผู้ดูแลระบบอาจเปลี่ยนบทบาทของคนนี้หลัง validate_teacher ผ่านแล้ว วิชาจะได้
    ผู้สอนที่ไม่ใช่ผู้สอน (accounts/role_lock.py) ; no_key=True = ไม่กันคำขออื่นที่แค่อ้างถึงบัญชีนี้
    """
    still_teaching = User.objects.select_for_update(no_key=True).filter(
        pk=teacher.pk, role=User.Role.TEACHER, is_active=True
    )
    if still_teaching.first() is None:
        raise serializers.ValidationError({"teacher": [teacher_not_assignable()]})


def teacher_not_assignable() -> serializers.ErrorDetail:
    """error "เลือกบัญชีนี้เป็นผู้สอนไม่ได้" """
    return serializers.ErrorDetail(
        "Only active teacher accounts can teach a course.", code="teacher_not_assignable"
    )


def course_code_duplicate_error() -> serializers.ValidationError:
    """error รายช่อง "รหัสวิชานี้มีอยู่แล้วในภาคเรียนนี้" (ใช้ทั้งตอนตรวจ และตอนฐานข้อมูลปฏิเสธ)"""
    return serializers.ValidationError(
        {
            "code": [
                serializers.ErrorDetail(
                    "This course code already exists in this term.", code="course_code_duplicate"
                )
            ]
        }
    )


# รูปแบบตัวกรองภาคเรียน "ปี-ภาค" เช่น 2569-1
TERM_PATTERN = re.compile(r"^(\d{4})-([123])$")


class AdminCourseFilterSerializer(serializers.Serializer):
    """
    ตัวกรองของหน้าจัดการรายวิชา: GET /api/v1/admin/courses/?search=&term=&teacher=&status=&page=
    ทุกตัวไม่บังคับ ; ค่าผิดรูปแบบ → 400 validation_error
    """

    # คำค้น: รหัสวิชา หรือชื่อวิชา (ไม่สนตัวพิมพ์)
    search = serializers.CharField(required=False, allow_blank=True, max_length=100)
    # ภาคเรียน "ปี-ภาค" เช่น 2569-1
    term = serializers.RegexField(TERM_PATTERN, required=False)
    # รหัสผู้ใช้ของผู้สอน
    teacher = serializers.RegexField(rf"^{USER_ID_REGEX}\Z", required=False)
    # สถานะ: draft = ยังไม่เผยแพร่, published = เผยแพร่แล้ว, closed = ปิดแล้ว
    status = serializers.ChoiceField(choices=["draft", "published", "closed"], required=False)


class AdminTeacherOptionSerializer(serializers.ModelSerializer):
    """
    ผู้สอน 1 คนในรายการตัวเลือกของผู้ดูแลระบบ (GET /api/v1/admin/courses/teachers/ — ขั้น 3.8)
    - assignable: เลือกเป็นผู้สอนของวิชาได้ไหม (บัญชีผู้สอนที่ใช้งานได้ — กฎเดียวกับ validate_teacher)
    - course_count: จำนวนรายวิชาที่เป็นผู้สอนอยู่ (ตัวกรอง "ผู้สอน" แสดงเฉพาะคนที่มีวิชา)
    """

    # JSON ยังใช้ชื่อ id (docs/api.md) ; ค่า = รหัสนักศึกษา/พนักงาน ซึ่งเป็น PK (ขั้น PK.2)
    id = serializers.CharField(source="pk", read_only=True)
    assignable = serializers.SerializerMethodField()
    course_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "first_name",
            "last_name",
            "student_or_staff_id",
            "is_active",
            "assignable",
            "course_count",
        ]
        read_only_fields = fields

    def get_assignable(self, user: User) -> bool:
        return user.role == User.Role.TEACHER and user.is_active
