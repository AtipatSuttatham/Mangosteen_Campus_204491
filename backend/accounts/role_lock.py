"""
ล็อกบทบาทของบัญชีที่มีรายวิชาผูกอยู่ (ผู้ใช้เลือก 2026-12-27) — docs/decisions/block-2.md, docs/api.md §7.2

เปลี่ยนบทบาทไม่ได้เมื่อบัญชีนั้น
  1. เคยลงทะเบียนเรียน (รวมที่ถูกถอนแล้ว — ระเบียนไม่ถูกลบ) หรือ
  2. เป็นผู้สอนของวิชาใดอยู่ หรือ
  3. เป็นบัญชีผู้สอนที่เคยสร้างวิชา (แม้วิชานั้นย้ายไปให้ผู้สอนคนอื่นแล้ว)
ทำไม: เปลี่ยนแล้วครูเปิดวิชาของตัวเองไม่ได้ / ชื่อครูค้างในรายชื่อผู้เรียน — ต้องใช้บัญชีใหม่แทน

**ผู้ดูแลระบบที่สร้างวิชาแทนผู้สอนไม่ถูกล็อก** (ไม่ได้เป็นผู้สอนของวิชานั้น ถ้าล็อกจะถอดสิทธิ์
ผู้ดูแลระบบไม่ได้เลย) — และเมื่อถูกเปลี่ยนเป็นผู้สอนแล้ว ข้อ 3 ก็ไม่นับ เพราะวิชาเหล่านั้นสร้างไว้
ตอนเป็นผู้ดูแลระบบ ถ้านับ การเปลี่ยนบทบาทผิดคนจะเปลี่ยนกลับไม่ได้อีกเลย
"""

from django.db.models import BooleanField, Exists, ExpressionWrapper, OuterRef, Q, QuerySet
from rest_framework import status

from academics.models import Course
from accounts.models import User
from audit.models import AuditAction, AuditLog
from common.exceptions import ApiError
from enrollment.models import Enrollment


def _role_locked():
    """นิพจน์ "บทบาทถูกล็อก" ใช้ annotate ทีละหลายคนได้ (หน้ารายชื่อไม่ต้องถามทีละคน)"""
    was_admin = AuditLog.objects.filter(
        content_type__app_label="accounts",
        content_type__model="user",
        object_id=OuterRef("pk"),
        action=AuditAction.UPDATE,
        # changes = {"role": [ค่าเดิม, ค่าใหม่]} → ตัวที่ 0 คือบทบาทก่อนเปลี่ยน
        changes__role__0=User.Role.ADMIN,
    )
    created_as_teacher = (
        Q(role=User.Role.TEACHER)
        & Exists(Course.objects.filter(created_by=OuterRef("pk")))
        & ~Exists(was_admin)
    )
    return ExpressionWrapper(
        Q(Exists(Enrollment.objects.filter(student=OuterRef("pk"))))
        | Q(Exists(Course.objects.filter(teacher=OuterRef("pk"))))
        | created_as_teacher,
        output_field=BooleanField(),
    )


def with_role_lock(users: QuerySet[User]) -> QuerySet[User]:
    """เติมช่อง role_locked ให้ทุกคนในรายการด้วยคำสั่งเดียว — AdminUserSerializer อ่านช่องนี้"""
    return users.annotate(role_locked=_role_locked())


def is_role_locked(user: User) -> bool:
    """บทบาทของบัญชีนี้ถูกล็อกหรือไม่ (ใช้ค่าที่ annotate ไว้แล้ว ถ้าไม่มีจึงถามฐานข้อมูล)"""
    annotated = getattr(user, "role_locked", None)
    if annotated is not None:
        return annotated
    return with_role_lock(User.objects.filter(pk=user.pk)).values_list("role_locked", flat=True)[0]


def role_locked_error() -> ApiError:
    """บัญชีมีรายวิชาผูกอยู่ → เปลี่ยนบทบาทไม่ได้ (409 role_locked)"""
    return ApiError(
        "role_locked",
        "The role cannot change: this account has enrolled in, teaches or created a course.",
        status_code=status.HTTP_409_CONFLICT,
    )
