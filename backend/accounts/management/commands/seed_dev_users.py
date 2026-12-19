"""
คำสั่ง  uv run python manage.py seed_dev_users  — สร้างบัญชีทดลองสำหรับเครื่องพัฒนา

- สร้าง 3 บัญชี (ผู้ดูแลระบบ / ผู้สอน / ผู้เรียน) ด้วย**ข้อมูลสมมติ**เท่านั้น
  อีเมลใช้โดเมน example.com (สงวนไว้สำหรับตัวอย่าง — ไม่ชนกับอีเมลของคนจริง)
- สุ่มรหัสผ่านแล้วแสดงบนหน้าจอครั้งเดียว — ไม่บันทึกลงไฟล์ใด ๆ
- รันซ้ำได้: บัญชีที่มีอยู่แล้วจะข้าม ; ใส่ --reset-passwords เพื่อสุ่มรหัสใหม่ให้บัญชีเดิม
- ผู้ดูแลระบบทดลองเป็น superuser (is_staff + is_superuser) → เปิดดูทุกตารางในหน้า /admin/ ได้ ;
  บัญชีเดิมที่ยังไม่เป็น superuser จะได้สิทธิ์ครบเมื่อรันคำสั่งซ้ำ
- ทำงานเฉพาะโหมดพัฒนา (DEBUG=True) — กันเผลอสร้างบัญชีทดลองบนเว็บจริง
"""

import secrets

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError, CommandParser

from accounts.models import User

# ข้อมูลบัญชีทดลอง (สมมติทั้งหมด) — เรียงให้ผู้ดูแลระบบมาก่อน เพราะเป็น "ผู้สร้าง" ของบัญชีอื่น
SEED_USERS = [
    {
        "email": "admin@example.com",
        "student_or_staff_id": "A00001",
        "first_name": "ผู้ดูแล",
        "last_name": "ทดลองระบบ",
        "role": User.Role.ADMIN,
    },
    {
        "email": "teacher@example.com",
        "student_or_staff_id": "T00001",
        "first_name": "ผู้สอน",
        "last_name": "ทดลองระบบ",
        "role": User.Role.TEACHER,
    },
    {
        "email": "student@example.com",
        "student_or_staff_id": "690000001",
        "first_name": "ผู้เรียน",
        "last_name": "ทดลองระบบ",
        "role": User.Role.STUDENT,
    },
]


def generate_password() -> str:
    """สุ่มรหัสผ่านยาว 16 ตัวอักษร (ตัวอักษร + ตัวเลข + - _) — ผ่านกฎรหัสผ่านของ Django"""
    return secrets.token_urlsafe(12)


class Command(BaseCommand):
    help = "สร้างบัญชีทดลอง (ผู้ดูแลระบบ / ผู้สอน / ผู้เรียน) สำหรับเครื่องพัฒนาเท่านั้น"

    def add_arguments(self, parser: CommandParser) -> None:
        """ตัวเลือกของคำสั่ง"""
        parser.add_argument(
            "--reset-passwords",
            action="store_true",
            help="สุ่มรหัสผ่านใหม่ให้บัญชีทดลองที่มีอยู่แล้ว (ใช้เมื่อลืมรหัส)",
        )

    def handle(self, *args, **options) -> None:
        """สร้างบัญชีทดลองทีละบัญชี แล้วแสดงสรุปพร้อมรหัสผ่าน"""
        # ป้องกัน: ห้ามรันบนเซิร์ฟเวอร์จริง
        if not settings.DEBUG:
            raise CommandError("seed_dev_users runs only when DJANGO_DEBUG=True (development).")

        reset_passwords: bool = options["reset_passwords"]
        admin_user: User | None = None
        # แถวสรุปที่จะแสดงท้ายคำสั่ง: (อีเมล, รหัส, บทบาท, รหัสผ่าน หรือข้อความแทน)
        rows: list[tuple[str, str, str, str]] = []

        for data in SEED_USERS:
            user = User.objects.filter(email=data["email"]).first()
            if user is None:
                # ยังไม่มี → สร้างใหม่ (ผู้สอน/ผู้เรียน บันทึกว่าผู้ดูแลระบบทดลองเป็นผู้สร้าง)
                password = generate_password()
                is_admin = data["role"] == User.Role.ADMIN
                user = User.objects.create_user(
                    password=password,
                    created_by=admin_user,
                    # ผู้ดูแลระบบทดลองเข้าหน้า /admin/ ได้และดูได้ทุกตาราง (สะดวกตอนพัฒนา)
                    # ต้องเป็น superuser ด้วย — is_staff อย่างเดียวเข้าหน้าได้แต่ไม่มีสิทธิ์ดูตารางใดเลย
                    # (หน้าขึ้น "You don't have permission…" — พบ 2026-11-25 ; decisions/block-1.md)
                    is_staff=is_admin,
                    is_superuser=is_admin,
                    **data,
                )
                shown_password = password
            elif reset_passwords:
                # มีอยู่แล้ว + สั่งรีเซ็ต → สุ่มรหัสใหม่
                password = generate_password()
                user.set_password(password)
                user.save(update_fields=["password", "updated_at"])
                shown_password = password
            else:
                # มีอยู่แล้ว → ข้าม (ไม่แตะรหัสผ่านเดิม)
                shown_password = "(มีอยู่แล้ว — ใช้ --reset-passwords เพื่อสุ่มรหัสใหม่)"

            if user.role == User.Role.ADMIN:
                admin_user = user
                # บัญชีผู้ดูแลระบบทดลองที่สร้างก่อนแก้ข้อนี้มีแค่ is_staff → รันคำสั่งซ้ำแล้วได้สิทธิ์ครบ
                # (ไม่ต้องล้างฐานข้อมูล ; ไม่แตะรหัสผ่าน) — ทำเฉพาะบัญชีทดลอง @example.com ในรายการนี้
                if not (user.is_staff and user.is_superuser):
                    user.is_staff = True
                    user.is_superuser = True
                    user.save(update_fields=["is_staff", "is_superuser", "updated_at"])
            # บัญชีทดลองที่สร้างก่อนขั้น PK.1 ไม่มีรหัส (ผู้ดูแลระบบ) → เติมให้เมื่อรันคำสั่งซ้ำ
            # ข้ามถ้ามีบัญชีอื่นใช้รหัสนั้นอยู่แล้ว (กันคำสั่งล้มกลางทางจากรหัสซ้ำ)
            new_id = data["student_or_staff_id"]
            taken = User.objects.filter(student_or_staff_id=new_id).exists()
            if not user.student_or_staff_id and not taken:
                user.student_or_staff_id = new_id
                user.save(update_fields=["student_or_staff_id", "updated_at"])
            rows.append((user.email, user.student_or_staff_id or "-", user.role, shown_password))

        # บน Windows ถ้าส่งผลลัพธ์ต่อ (pipe) Python ใช้ชุดอักษร cp1252 ที่พิมพ์ภาษาไทยไม่ได้
        # → สลับเป็น UTF-8 ก่อนพิมพ์ (ถ้าปลายทางรองรับการสลับ เช่น sys.stdout)
        reconfigure = getattr(self.stdout._out, "reconfigure", None)
        if reconfigure is not None:
            reconfigure(encoding="utf-8")

        # แสดงสรุปบนหน้าจอ (ครั้งเดียว — ไม่บันทึกลงไฟล์)
        self.stdout.write(self.style.SUCCESS("บัญชีทดลอง (ข้อมูลสมมติ — ใช้ในเครื่องพัฒนาเท่านั้น):"))
        for email, student_or_staff_id, role, password in rows:
            self.stdout.write(
                f"  {role:<8} {email:<22} รหัส: {student_or_staff_id:<10} รหัสผ่าน: {password}"
            )
