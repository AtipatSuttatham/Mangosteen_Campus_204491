"""
ลบบัญชีผู้ใช้แบบถาวร (ผู้ดูแลระบบ — ขั้น 5.9 ก ; ผู้ใช้เลือก คห1 2026-12-14) — อ้างอิง docs/api.md §7

กติกา: **ลบได้เฉพาะบัญชีที่ยังไม่มีข้อมูลผูก** บัญชีที่ใช้งานแล้วยังใช้ "ระงับ" เหมือนเดิม
  - "ข้อมูลผูก" = มีแถวในตารางใดก็ตามที่อ้างถึงบัญชีนี้ เช่น เป็นผู้สอนของวิชา, เคยลงทะเบียน,
    เคยทำแบบทดสอบ, เคยทำรายการที่ถูกจดในประวัติการใช้งาน, เคยสร้างบัญชี / วิชาให้คนอื่น
  - ทำไมไม่ลบข้อมูลที่ผูกตามไปด้วย: คะแนนและประวัติการใช้งานจะหายถาวร (ทางเลือก คห2 ที่ไม่เลือก)
  - ใช้ลบบัญชีที่สร้างผิด / สร้างซ้ำ — แบบเดียวกับแบบทดสอบ / งานที่ลบได้เฉพาะเมื่อไม่มีข้อมูลผู้เรียน

หาตารางที่อ้างถึงบัญชี **อัตโนมัติ** จาก User._meta.related_objects (ไม่ใช่รายชื่อที่พิมพ์เอง)
→ ตารางใหม่ในก้อนถัดไป (เช่น งานที่ส่งในก้อน 6) ถูกนับเป็นข้อมูลผูกทันทีโดยไม่ต้องแก้ไฟล์นี้
ยกเว้นเฉพาะตารางใน IGNORED_RELATIONS ที่ลบพร้อมบัญชีได้โดยไม่เสียข้อมูลการเรียน
"""

from functools import reduce
from operator import or_

from django.db import transaction
from django.db.models import BooleanField, Exists, ExpressionWrapper, OuterRef, QuerySet
from django.db.models.deletion import ProtectedError
from rest_framework import status
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken

from accounts.models import User
from audit.models import AuditAction
from audit.services import deleted_changes, field_values, log_action
from common.exceptions import ApiError

# ตารางที่อ้างถึงบัญชีแต่ **ไม่นับ** เป็นข้อมูลผูก (app_label, model_name):
#   - admin.logentry: บันทึกของหน้า Django /admin/ ซึ่งดูได้อย่างเดียว — ไม่ใช่ข้อมูลของระบบ
#   - token_blacklist.outstandingtoken: บัตรเข้าสู่ระบบที่ออกให้ (ลบทิ้งพร้อมบัญชีใน delete_user)
IGNORED_RELATIONS = frozenset({("admin", "logentry"), ("token_blacklist", "outstandingtoken")})

# ช่องที่จดลงประวัติการใช้งานตอนลบ (ให้รู้ภายหลังว่าลบบัญชีของใคร) — ไม่มีรหัสผ่านเด็ดขาด
DELETED_SNAPSHOT_FIELDS = [
    "email",
    "student_or_staff_id",
    "first_name",
    "last_name",
    "role",
    "is_active",
]


def linked_data_relations() -> list:
    """ความสัมพันธ์ย้อนกลับของ User ที่นับเป็นข้อมูลผูก (ทุกตารางที่มี FK มาที่ User ยกเว้น IGNORED_RELATIONS)"""
    return [
        relation
        for relation in User._meta.related_objects
        if not relation.many_to_many
        and (relation.related_model._meta.app_label, relation.related_model._meta.model_name)
        not in IGNORED_RELATIONS
    ]


def _linked_data_exists():
    """นิพจน์ "มีแถวในตารางใดที่อ้างถึงบัญชีนี้" (Exists หลายตัวต่อกันด้วย OR) ใช้ annotate ทีละหลายคนได้"""
    checks = [
        Exists(
            relation.related_model._default_manager.filter(**{relation.field.name: OuterRef("pk")})
        )
        for relation in linked_data_relations()
    ]
    return ExpressionWrapper(reduce(or_, checks), output_field=BooleanField())


def with_linked_data(users: QuerySet[User]) -> QuerySet[User]:
    """
    เติมช่อง has_linked_data ให้ทุกคนในรายการด้วยคำสั่งฐานข้อมูลครั้งเดียว
    (หน้ารายชื่อ 20 คนไม่ต้องถามฐานข้อมูลทีละคน) — AdminUserSerializer อ่านช่องนี้
    """
    return users.annotate(has_linked_data=_linked_data_exists())


def user_has_linked_data(user: User) -> bool:
    """บัญชีนี้มีข้อมูลผูกหรือไม่ (ใช้ annotate ที่มีอยู่แล้ว ถ้าไม่มีจึงถามฐานข้อมูล)"""
    annotated = getattr(user, "has_linked_data", None)
    if annotated is not None:
        return annotated
    return (
        with_linked_data(User.objects.filter(pk=user.pk))
        .values_list("has_linked_data", flat=True)
        .get()
    )


def user_has_data_error() -> ApiError:
    """บัญชีมีข้อมูลผูก → ลบไม่ได้ ให้ใช้ระงับแทน (409 user_has_data)"""
    return ApiError(
        "user_has_data",
        "This account has related data (courses, enrollments, quiz attempts or activity history). "
        "Suspend it instead.",
        status_code=status.HTTP_409_CONFLICT,
    )


def delete_user(*, actor: User, user: User) -> None:
    """
    ลบบัญชีถาวร — ต้องเรียกใน transaction.atomic() และล็อกแถว user ไว้แล้ว (select_for_update)
    (views ตรวจเรื่องลบบัญชีตัวเองก่อนเรียก)

    ลำดับ: ตรวจข้อมูลผูก → จดประวัติ (ก่อนลบ เพราะต้องใช้รหัสของแถว) → ลบบัตรเข้าสู่ระบบ → ลบบัญชี
    → ลบไฟล์รูปประจำตัว **หลังบันทึกสำเร็จ** (ถ้าลบไฟล์ก่อนแล้วฐานข้อมูลย้อนกลับ บัญชีจะเหลือแต่ไม่มีรูป)

    ไม่ต้องตรวจ "ผู้ดูแลระบบคนสุดท้าย": ผู้ลบเป็นผู้ดูแลระบบที่ใช้งานได้อยู่แล้ว และลบตัวเองไม่ได้
    จึงเหลือผู้ดูแลระบบอย่างน้อย 1 คนเสมอ
    """
    if user_has_linked_data(user):
        raise user_has_data_error()

    log_action(
        actor=actor,
        action=AuditAction.DELETE,
        target=user,
        changes=deleted_changes(field_values(user, DELETED_SNAPSHOT_FIELDS)),
    )
    avatar_name = user.avatar_url.name
    storage = user.avatar_url.storage
    OutstandingToken.objects.filter(user=user).delete()
    try:
        user.delete()
    except ProtectedError as error:
        # มีข้อมูลผูกเกิดขึ้นระหว่างตรวจกับลบ (คำขออื่นในจังหวะเดียวกัน) — ฐานข้อมูลกันไว้ได้ (PROTECT)
        raise user_has_data_error() from error
    if avatar_name:
        transaction.on_commit(lambda: storage.delete(avatar_name))
