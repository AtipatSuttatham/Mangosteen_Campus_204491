"""
คำสั่ง  uv run python manage.py unlock_login <อีเมลหรือรหัสนักศึกษา>  — ปลดล็อกการเข้าสู่ระบบ (ขั้น D.2 จ)

ใช้เมื่อผู้ใช้พิมพ์รหัสผ่านผิดครบ 5 ครั้งแล้วรอ 15 นาทีไม่ได้ (accounts/login_lockout.py — งจ1)
ใช้รหัสนักศึกษา / พนักงาน → ปลดการล็อกตอนเปลี่ยนรหัสผ่านในหน้าข้อมูลส่วนตัวด้วย
ปลดล็อกรหัสที่พิมพ์นั้นจากทุกเครื่อง ; ถ้าผู้ใช้ลืมรหัสผ่านจริง ผู้ดูแลระบบรีเซ็ตรหัสผ่านในหน้าเว็บต่อ

บนเว็บจริง (Render ฟรีไม่มี Shell): รันจากเครื่องพัฒนาโดยตั้ง DATABASE_URL เป็นฐานข้อมูลของเว็บจริง
— ตัวนับอยู่ในตาราง django_cache ของฐานข้อมูล จึงปลดได้จากเครื่องไหนก็ได้ (WORKFLOW_GUIDE.md)
"""

from django.core.management.base import BaseCommand, CommandParser

from accounts import login_lockout


class Command(BaseCommand):
    help = "Unlock logins for an email or student/staff ID locked after too many wrong passwords."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "identifier", help="Email or student/staff ID exactly as the user typed it"
        )

    def handle(self, *args, identifier: str, **options) -> None:
        if login_lockout.unlock(identifier):
            self.stdout.write(self.style.SUCCESS(f"Unlocked: {identifier}"))
        else:
            self.stdout.write(f"Nothing to unlock: {identifier} has no recorded failures.")
