"""
ลงทะเบียนตาราง User ในหน้า Django admin (/admin/)
ใช้สำหรับนักพัฒนาตรวจ/แก้ข้อมูลตอนพัฒนา — ผู้ดูแลระบบตัวจริงใช้หน้าจัดการบัญชีของระบบ (ก้อน 2)
"""

from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin
from django.contrib.auth.forms import BaseUserCreationForm, UserChangeForm

from accounts.models import User


class UserAddForm(BaseUserCreationForm):
    """
    ฟอร์มเพิ่มผู้ใช้ในหน้า /admin/ — ฟอร์มมาตรฐานของ Django ผูกกับตารางผู้ใช้เดิม (username)
    จึงต้องชี้ให้ใช้ตาราง User ของเรา ; บังคับตั้งรหัสผ่าน (ไม่มีตัวเลือก "ไม่ตั้งรหัสผ่าน")
    """

    class Meta:
        model = User
        fields = ("email",)


class UserEditForm(UserChangeForm):
    """ฟอร์มแก้ไขผู้ใช้ในหน้า /admin/ — ชี้ให้ใช้ตาราง User ของเรา"""

    class Meta:
        model = User
        fields = "__all__"


@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    """
    หน้าจัดการผู้ใช้ใน /admin/ — ดัดแปลงจากหน้ามาตรฐานของ Django
    ให้ใช้อีเมล/รหัส/บทบาทแทน username
    """

    # ฟอร์มที่ใช้ตอนเพิ่ม / แก้ไขผู้ใช้
    add_form = UserAddForm
    form = UserEditForm

    # คอลัมน์ในตารางรายชื่อ — PK ขึ้นก่อน (ทุกตารางในหน้า /admin/ — ใช้ดูว่าช่อง *_id ของตารางอื่นชี้มาที่แถวไหน)
    list_display = (
        "student_or_staff_id",
        "email",
        "first_name",
        "last_name",
        "role",
        "is_active",
        # 4 ช่องท้ายเรียงตามรายงานตาราง 4.3 (ผู้ใช้ขอให้เห็นในหน้ารายชื่อ 2026-11-29) ;
        # created_by แสดงเป็นอีเมลของผู้สร้าง (User.__str__) — ว่าง = บัญชีที่ไม่ได้สร้างผ่านระบบ
        "avatar_url",
        "created_by",
        "last_login",
        "date_joined",
    )
    # โหลดผู้สร้างมาพร้อมรายชื่อในคำสั่ง SQL เดียว — ไม่อย่างนั้นทุกแถวจะถามฐานข้อมูลเพิ่ม 1 ครั้ง
    list_select_related = ("created_by",)
    # คอลัมน์ที่กดเปิดหน้ารายละเอียดได้ — กดได้ทั้งรหัสและอีเมล (อีเมลคือคอลัมน์ที่กดได้เดิม)
    list_display_links = ("student_or_staff_id", "email")
    # ตัวกรองด้านขวา
    list_filter = ("role", "is_active", "is_staff")
    # ช่องค้นหา: อีเมล / รหัส / ชื่อ / นามสกุล
    search_fields = ("email", "student_or_staff_id", "first_name", "last_name")
    ordering = ("student_or_staff_id",)
    # ช่องที่ดูได้อย่างเดียว (ระบบตั้งให้เอง)
    readonly_fields = ("last_login", "date_joined", "created_at", "updated_at")

    def get_readonly_fields(self, request, obj=None):
        """
        แก้บัญชีที่มีอยู่: ช่องรหัสดูได้อย่างเดียว — รหัสเป็น PK แก้ในฟอร์มนี้แล้วบันทึกจะได้บัญชีที่ 2
        (เปลี่ยนรหัสใช้หน้าจัดการผู้ใช้ของเว็บหลัก ซึ่งแก้ตารางอื่นที่อ้างถึงให้ด้วย)
        บทบาทก็เช่นกัน: เว็บหลักตรวจก่อนว่ามีรายวิชาผูกอยู่ไหม (accounts/role_lock.py) แต่ฟอร์มนี้ไม่ตรวจ
        """
        fields = super().get_readonly_fields(request, obj)
        return fields if obj is None else (*fields, "student_or_staff_id", "role")

    # เลือก "สร้างโดย" ด้วยการพิมพ์รหัสผู้ใช้ แทนรายการยาว ๆ
    raw_id_fields = ("created_by",)

    # หน้าแก้ไขผู้ใช้ — แบ่งเป็นกลุ่ม
    fieldsets = (
        (None, {"fields": ("email", "password")}),
        (
            "ข้อมูลส่วนตัว",
            {"fields": ("student_or_staff_id", "first_name", "last_name", "avatar_url")},
        ),
        ("บทบาทและสถานะ", {"fields": ("role", "is_active", "created_by")}),
        (
            "สิทธิ์หน้า Django admin",
            {"fields": ("is_staff", "is_superuser", "groups", "user_permissions")},
        ),
        ("เวลา", {"fields": ("last_login", "date_joined", "created_at", "updated_at")}),
    )
    # หน้าเพิ่มผู้ใช้ใหม่ — password1/password2 = ช่องรหัสผ่าน + ยืนยันรหัสผ่าน
    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": (
                    "email",
                    "student_or_staff_id",
                    "first_name",
                    "last_name",
                    "role",
                    "password1",
                    "password2",
                ),
            },
        ),
    )
