"""
ตัวตรวจระบบ (Django system check) ของโปรเจกต์ — ทำงานกับคำสั่ง `manage.py check --deploy`

ทำไมต้องมี: ข้อผิดพลาดบางอย่างในการตั้งค่าเว็บจริงไม่ทำให้เว็บพังทันที แต่ทำให้ข้อมูลหายทีหลัง
→ ให้ตัวตรวจของ Django เตือนตั้งแต่ตอน deploy (test_deploy_settings.py ตรวจว่า check --deploy ไม่มีคำเตือน)

ลงทะเบียนใน common/apps.py (CommonConfig.ready)
"""

from django.conf import settings
from django.core.checks import Tags, Warning, register

LOCAL_DISK_STORAGE = "django.core.files.storage.FileSystemStorage"


@register(Tags.compatibility, deploy=True)
def files_not_on_local_disk(app_configs, **kwargs) -> list[Warning]:
    """
    เว็บจริง (DEBUG ปิด) ต้องเก็บไฟล์บน Backblaze B2 — ไม่ใช่ดิสก์ของเครื่อง (ขั้น D.2 ค)

    ดิสก์ของ Render แผนฟรีถูกล้างทุกครั้งที่ deploy / restart / หลับ (docs/decisions/deploy.md "ขั้น D.1")
    ถ้าลืมตั้ง B2_BUCKET_NAME เว็บยังเปิดได้และอัปโหลดได้ แต่ไฟล์ทุกไฟล์จะหายในการ deploy ครั้งถัดไป
    (CLAUDE.md "ข้อควรระวังระหว่างพัฒนา" ข้อ 2)
    """
    if settings.DEBUG:
        return []
    if settings.STORAGES["default"]["BACKEND"] != LOCAL_DISK_STORAGE:
        return []
    return [
        Warning(
            "Uploaded files are stored on the local disk while DEBUG is off.",
            hint="Set B2_BUCKET_NAME and the other B2_* settings (see .env.example). "
            "Render's free disk is wiped on every deploy, so local files would be lost.",
            id="mangosteen.W001",
        )
    ]
