"""
ไฟล์ตั้งค่าหลักของ Django สำหรับ backend ของ Mangosteen Campus

หลักการ:
- ค่าลับ/ค่าที่ต่างกันระหว่างเครื่อง (รหัสผ่านฐานข้อมูล, secret key, โหมด debug)
  อ่านจาก environment variable หรือไฟล์ .env ที่ root ของ repo เท่านั้น — ห้ามเขียนค่าจริงลงไฟล์นี้
- ใช้ไฟล์ตั้งค่าไฟล์เดียวกันทุกที่ (เครื่องพัฒนา / CI) ความต่างอยู่ที่ค่าใน environment
"""

from datetime import timedelta
from pathlib import Path

import environ

# --- ตำแหน่งโฟลเดอร์ ---
# BASE_DIR = โฟลเดอร์ backend/ (ที่มี manage.py)
BASE_DIR = Path(__file__).resolve().parent.parent
# REPO_ROOT = root ของ repo (ที่มีไฟล์ .env ใช้ร่วมกับ docker-compose.yml)
REPO_ROOT = BASE_DIR.parent

# --- อ่านค่าตั้งค่าจาก environment ---
# กำหนดชนิดข้อมูลและค่าเริ่มต้นของตัวแปรที่ไม่บังคับ
env = environ.Env(
    DJANGO_DEBUG=(bool, False),
    DJANGO_ALLOWED_HOSTS=(list, []),
    CORS_ALLOWED_ORIGINS=(list, []),
    # อายุของ HSTS (วินาที) — ดูหัวข้อ "เว็บจริง" ด้านล่าง
    DJANGO_HSTS_SECONDS=(int, 3600),
    # จำนวน proxy หน้าเว็บ — ใช้หา IP ของผู้ใช้ (หัวข้อ REST_FRAMEWORK ด้านล่าง)
    DJANGO_NUM_PROXIES=(int, 0),
)
# ถ้ามีไฟล์ .env ที่ root ของ repo ให้โหลดค่าจากไฟล์นั้น
# (บน CI ไม่มีไฟล์นี้ — ค่ามาจาก environment variable ที่ตั้งในไฟล์ workflow แทน)
env_file = REPO_ROOT / ".env"
if env_file.exists():
    environ.Env.read_env(env_file)

# --- ความปลอดภัย ---
# กุญแจลับที่ Django ใช้เข้ารหัสลายเซ็นต่าง ๆ — บังคับต้องตั้งค่า (ไม่มีค่าเริ่มต้น)
SECRET_KEY = env("DJANGO_SECRET_KEY")
# โหมด debug แสดงรายละเอียด error — เปิดเฉพาะตอนพัฒนา
DEBUG = env("DJANGO_DEBUG")
# host ที่อนุญาตให้เรียก backend ได้
ALLOWED_HOSTS = env("DJANGO_ALLOWED_HOSTS")
# บน Render: Render ใส่ชื่อเว็บของ service ให้ในตัวแปร RENDER_EXTERNAL_HOSTNAME เอง
# (เช่น mangosteen-campus.onrender.com) → เพิ่มให้อัตโนมัติ ไม่ต้องพิมพ์ชื่อเว็บซ้ำในค่าตั้งค่า
# และถ้า Render ให้ชื่อที่มีตัวอักษรเติมท้าย (ชื่อถูกใช้แล้ว) ก็ยังใช้ได้ (docs/decisions/deploy.md "ขั้น D.1")
RENDER_EXTERNAL_HOSTNAME = env("RENDER_EXTERNAL_HOSTNAME", default="")
if RENDER_EXTERNAL_HOSTNAME:
    ALLOWED_HOSTS.append(RENDER_EXTERNAL_HOSTNAME)

# --- app ที่ติดตั้งในระบบ ---
INSTALLED_APPS = [
    # app มาตรฐานของ Django
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # ไลบรารีภายนอก: Django REST Framework สำหรับสร้าง REST API
    "rest_framework",
    # ไลบรารีภายนอก: Simple JWT — บัญชีดำของ refresh token (ใช้ตอนออกจากระบบ/แลก token ใหม่)
    "rest_framework_simplejwt.token_blacklist",
    # ไลบรารีภายนอก: อนุญาตให้ frontend ที่อยู่คนละโดเมนเรียก API ได้ (CORS)
    "corsheaders",
    # app ของโปรเจกต์: ของใช้ร่วมกันทุก app (abstract model, endpoint ระบบ)
    "common",
    # app ของโปรเจกต์: บัญชีผู้ใช้และการเข้าสู่ระบบ (ก้อน 1)
    "accounts",
    # app ของโปรเจกต์: บันทึกประวัติการใช้งาน AuditLog (ก้อน 2)
    "audit",
    # app ของโปรเจกต์: รายวิชา Course (ก้อน 3)
    "academics",
    # app ของโปรเจกต์: การลงทะเบียนของผู้เรียนในรายวิชา Enrollment (ก้อน 3)
    "enrollment",
    # app ของโปรเจกต์: หน่วยการเรียน Module + เนื้อหา Content (ก้อน 4)
    "content",
    # app ของโปรเจกต์: แบบทดสอบ Quiz / คำถาม / การทำ / คำตอบ (ก้อน 5)
    "assessments",
    # app ของโปรเจกต์: งานที่มอบหมาย Assignment / การส่งงาน / ไฟล์ (ก้อน 6)
    "assignments",
]

# ใช้ตารางผู้ใช้ของเราเอง (accounts.User) แทนตารางผู้ใช้สำเร็จรูปของ Django
# — login ด้วยอีเมล/รหัส ไม่มี username, มี role (docs/database.md §3)
# ต้องตั้งก่อนสร้างตารางครั้งแรกเสมอ (เปลี่ยนทีหลังต้องรื้อฐานข้อมูล)
AUTH_USER_MODEL = "accounts.User"

# --- middleware: ตัวกลางที่ทุก request/response ต้องผ่าน (ค่ามาตรฐานของ Django) ---
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    # whitenoise: ส่งไฟล์ static + ไฟล์หน้าเว็บที่ build แล้วโดยไม่ผ่าน view (เร็ว มี gzip / brotli)
    # ต้องอยู่ต่อจาก SecurityMiddleware ทันที (ตามคู่มือของ whitenoise) — ขั้น D.2 ข
    "whitenoise.middleware.WhiteNoiseMiddleware",
    # ปฏิเสธคำขอที่ใหญ่เกินไฟล์ใดที่ระบบรับ ก่อนอ่านเนื้อคำขอ (กผ3 — common/request_size.py ขั้น D.2 ฉ)
    # อยู่ต้น ๆ เพื่อไม่ให้ middleware ตัวอื่นแตะเนื้อคำขอก่อน
    "common.request_size.RequestSizeLimitMiddleware",
    # ตรวจ/ใส่ header ของ CORS — ต้องอยู่ก่อน CommonMiddleware (ตามคู่มือของ django-cors-headers)
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

# ไฟล์ที่รวบรวมเส้นทาง URL ทั้งหมดของระบบ
ROOT_URLCONF = "config.urls"

# --- template: ใช้เฉพาะหน้า Django admin (หน้าจอหลักของระบบอยู่ฝั่ง React) ---
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# จุดเริ่มต้นของแอปเมื่อรันบนเซิร์ฟเวอร์ (WSGI / ASGI)
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

# --- ฐานข้อมูล ---
# อ่านที่อยู่ฐานข้อมูล PostgreSQL จาก DATABASE_URL (ดูรูปแบบใน .env.example)
DATABASES = {
    "default": env.db("DATABASE_URL"),
}

# ชนิด primary key เริ่มต้นของทุกตาราง = BigAutoField (ตาม docs/database.md §1)
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- การตรวจความแข็งแรงของรหัสผ่าน (ค่ามาตรฐานของ Django) ---
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# --- ตัวเข้ารหัสรหัสผ่าน ---
# ตัวแรก = ตัวหลักที่ใช้กับรหัสทุกตัว (ค่ามาตรฐานของ Django) ; ตัวอื่นใช้อ่านรหัสที่เก็บแบบนั้นไว้
# แล้ว Django เปลี่ยนเป็นตัวหลักให้อัตโนมัติตอนผู้ใช้เข้าสู่ระบบ
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2SHA1PasswordHasher",
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.BCryptSHA256PasswordHasher",
    "django.contrib.auth.hashers.ScryptPasswordHasher",
    # รหัสชั่วคราวจากการนำเข้า CSV (เข้ารหัสแบบเบา — เหตุผลใน accounts/hashers.py ; ขั้น 2.4)
    "accounts.hashers.TemporaryPasswordHasher",
]

# --- ภาษาและเวลา ---
# ภาษาเริ่มต้นของข้อความระบบฝั่ง Django (หน้าจอหลักแปลภาษาที่ฝั่ง frontend)
LANGUAGE_CODE = "th"
# เขตเวลาที่ใช้แสดงผล/คำนวณเรื่อง "วัน" (เช่น ส่งงานช้า) = เวลาไทย
TIME_ZONE = "Asia/Bangkok"
USE_I18N = True
# เก็บเวลาในฐานข้อมูลเป็น UTC เสมอ (ตาม docs/database.md §1)
USE_TZ = True

# --- ไฟล์ static (CSS/JS ของหน้า Django admin) ---
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# --- ไฟล์ที่ผู้ใช้อัปโหลด (รูปประจำตัว ฯลฯ) — CLAUDE.md "ฟิลด์ไฟล์", docs/database.md §1 ---
# โค้ดทุกจุดเก็บ/อ่านไฟล์ผ่านระบบ storage ของ Django (FileField / default_storage) เท่านั้น
# ช่วงพัฒนา: เก็บในโฟลเดอร์ backend/media/ ของเครื่อง (อยู่ใน .gitignore)
# ตอน deploy: ติดตั้ง django-storages แล้วเปลี่ยน "default" เป็น Backblaze B2 (แบบ S3) — แก้แค่ตรงนี้
#   ไม่ต้องแก้โค้ดหรือข้อมูล (ผู้ใช้เลือกแบบ ก ขั้น 1.7: ติดตั้ง django-storages ตอนต่อ cloud)
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    # ไฟล์ static (CSS / JS ของหน้า /admin/) — collectstatic ทำไฟล์บีบอัดไว้ให้ whitenoise ส่ง (ขั้น D.2 ข)
    # ไม่ใช้แบบ Manifest (ชื่อไฟล์มีรหัสเนื้อหา) เพราะแบบนั้นต้อง collectstatic ก่อนทุกครั้งที่เปิดหน้า
    # /admin/ ด้วย DEBUG=False — test บน CI จะพัง ; ใช้แค่หน้า /admin/ ของผู้ดูแลระบบ เก็บ cache สั้นได้
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

# --- เว็บจริง: เก็บไฟล์บน Backblaze B2 (ขั้น D.2 ค — docs/decisions/deploy.md แถว "ไฟล์") ---
# ตั้ง B2_BUCKET_NAME เมื่อไร = ใช้ B2 (ผ่าน django-storages แบบ S3) ; ไม่ตั้ง = เก็บในเครื่องตามด้านบน
# (เครื่องพัฒนา / CI) — โค้ดทุกจุดเก็บ / อ่าน / ลบไฟล์ผ่านระบบ storage ของ Django อยู่แล้ว จึงแก้แค่ตรงนี้
# ค่าทั้งหมดผู้ใช้ใส่เองในหน้า Environment ของ Render (ไม่ขึ้น GitHub) — ดูชื่อใน .env.example
B2_BUCKET_NAME = env("B2_BUCKET_NAME", default="")
if B2_BUCKET_NAME:
    STORAGES["default"] = {
        "BACKEND": "storages.backends.s3.S3Storage",
        "OPTIONS": {
            "bucket_name": B2_BUCKET_NAME,
            # กุญแจของ B2 (Application Key ที่จำกัดให้ใช้ได้แค่ bucket นี้) — บังคับเมื่อตั้งชื่อ bucket
            # (ตั้งไม่ครบ → Django ไม่ยอมเริ่ม ดีกว่าเริ่มได้แล้วอัปโหลดไม่ได้)
            "access_key": env("B2_KEY_ID"),
            "secret_key": env("B2_APPLICATION_KEY"),
            # ที่อยู่ S3 ของ B2 ตามภูมิภาคของ bucket เช่น https://s3.us-west-004.backblazeb2.com
            "endpoint_url": env("B2_ENDPOINT_URL"),
            # ภูมิภาค = ส่วนกลางของที่อยู่ข้างบน เช่น us-west-004 (ใช้ลงลายเซ็นลิงก์ชั่วคราว)
            "region_name": env("B2_REGION"),
            # bucket เป็น Private → ทุกลิงก์เป็นลิงก์ชั่วคราวที่มีลายเซ็น (presigned URL)
            "querystring_auth": True,
            # ลิงก์มีอายุ 1 ชั่วโมง — หน้าเว็บขอลิงก์ใหม่เองเมื่อเปิดหน้าไว้นาน (useFreshLinks — ขั้น 4.7)
            "querystring_expire": 3600,
            "signature_version": "s3v4",
            # B2 ไม่รองรับ ACL แบบ S3 — สิทธิ์อ่านกำหนดที่ตัว bucket (Private) แทน
            "default_acl": None,
            # ชื่อไฟล์เป็น uuid อยู่แล้ว ไม่ชนกัน — ห้ามเขียนทับเพื่อความปลอดภัย
            "file_overwrite": False,
        },
    }

# --- หน้าเว็บ React ที่ build แล้ว (เว็บจริง — ขั้น D.2 ข ; แผน "service เดียว" docs/decisions/deploy.md) ---
# โฟลเดอร์ผลของ `pnpm build` — ค่าเริ่มต้น frontend/dist ; Dockerfile ตั้งเป็นที่ที่คัดลอกไปไว้
FRONTEND_DIST_DIR = Path(env("FRONTEND_DIST_DIR", default=str(REPO_ROOT / "frontend" / "dist")))
# whitenoise ส่งไฟล์ในโฟลเดอร์นี้ที่ root ของเว็บ (/assets/…, /favicon.svg) ; ส่วน index.html ของที่อยู่หน้าเว็บ
# ส่งโดย common/frontend.py — ตั้งเฉพาะเมื่อมีโฟลเดอร์ (เครื่องพัฒนา / CI อาจยังไม่เคย build)
if FRONTEND_DIST_DIR.is_dir():
    WHITENOISE_ROOT = FRONTEND_DIST_DIR


def whitenoise_immutable_file(path: str, url: str) -> bool:
    """
    ไฟล์ที่เบราว์เซอร์เก็บไว้ได้นาน (1 ปี) ไม่ต้องถามใหม่ — เฉพาะไฟล์ใน /assets/ ที่ Vite ใส่รหัสเนื้อหาในชื่อ
    (เช่น index-BAkL7l55.js — เนื้อหาเปลี่ยน = ชื่อเปลี่ยน จึงไม่มีทางได้ไฟล์เก่าผิดรุ่น)
    ไฟล์อื่น (favicon.svg, static ของ /admin/) ใช้ค่าเริ่มต้นของ whitenoise (เก็บสั้น)
    """
    return url.startswith("/assets/")


WHITENOISE_IMMUTABLE_FILE_TEST = whitenoise_immutable_file

# --- รูปประจำตัว (การตัดสินใจก้อน 1 / docs/database.md §11 v2.3) ---
# ขนาดไฟล์สูงสุดที่รับ: 2 MB
AVATAR_MAX_BYTES = 2 * 1024 * 1024
# ย่อให้ด้านยาวไม่เกิน 512px (ไม่ขยายรูปเล็ก)
AVATAR_MAX_SIZE = 512
# จำนวนพิกเซลสูงสุดของรูปต้นฉบับ (25 ล้าน ≈ 5000×5000) — กันไฟล์เล็กที่ขยายแล้วกินหน่วยความจำมาก
# (เครื่องฟรีตอน deploy มี RAM 512 MB — ข้อควรระวังข้อ 3 ใน CLAUDE.md)
AVATAR_MAX_PIXELS = 25_000_000

# --- ไฟล์เนื้อหารายวิชา (การตัดสินใจก้อน 4 กข1 / docs/database.md §11 v2.7) ---
# เอกสาร / รูป / เสียง: ไม่เกิน 20 MB
CONTENT_MAX_BYTES = 20 * 1024 * 1024
# วิดีโอที่อัปโหลด: ไม่เกิน 100 MB (ยาวกว่านี้แนะนำลิงก์ YouTube)
CONTENT_VIDEO_MAX_BYTES = 100 * 1024 * 1024

# --- เพดานขนาดคำขอทั้งก้อน (กผ3 — common/request_size.py ขั้น D.2 ฉ) ---
# = ไฟล์ใหญ่ที่สุดที่ระบบรับ (วิดีโอ 100 MB) + 1 MB เผื่อส่วนหัวของ multipart และช่องอื่นในฟอร์ม
# เพิ่มชนิดไฟล์ที่ใหญ่กว่านี้ → ใส่เพดานนั้นใน max() ด้วย
# งานที่ผู้เรียนส่ง: ไม่เกิน 5 ไฟล์ × 20 MB ในคำขอเดียว (งต1 + งภ1) — 5 = SUBMISSION_MAX ใน
# assignments/file_types.py (import จาก app ในไฟล์ตั้งค่าไม่ได้ ; test_submission_rules.py ตรวจว่าตรงกัน)
SUBMISSION_REQUEST_BYTES = 5 * CONTENT_MAX_BYTES
MAX_REQUEST_BYTES = (
    max(AVATAR_MAX_BYTES, CONTENT_MAX_BYTES, CONTENT_VIDEO_MAX_BYTES, SUBMISSION_REQUEST_BYTES)
    + 1024 * 1024
)
# ตัวรับไฟล์: ตัวนับขนาด (หยุดรับเมื่อเกิน MAX_REQUEST_BYTES) ก่อน แล้วจึงตัวเก็บมาตรฐานของ Django
# (ไฟล์เล็กเก็บในหน่วยความจำ ไฟล์ใหญ่เก็บลงไฟล์ชั่วคราว — ค่าเริ่มต้นของ Django ตามลำดับเดิม)
FILE_UPLOAD_HANDLERS = [
    "common.request_size.SizeLimitUploadHandler",
    "django.core.files.uploadhandler.MemoryFileUploadHandler",
    "django.core.files.uploadhandler.TemporaryFileUploadHandler",
]

# --- นำเข้าบัญชีจากไฟล์ CSV (การตัดสินใจก้อน 2 / docs/api.md §7.4) ---
# ขนาดไฟล์สูงสุด: 1 MB
CSV_IMPORT_MAX_BYTES = 1024 * 1024
# จำนวนแถวข้อมูลสูงสุด (ไม่นับแถวหัวตารางและแถวว่าง)
CSV_IMPORT_MAX_ROWS = 500

# --- Django REST Framework ---
REST_FRAMEWORK = {
    # ส่งข้อมูลกลับเป็น JSON เท่านั้น (frontend เป็น React ไม่ใช้หน้า HTML ของ DRF)
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    # แปลง error ทุกชนิดให้เป็นรูปแบบกลาง {code, detail, fields?} (ดู common/exceptions.py, docs/api.md)
    "EXCEPTION_HANDLER": "common.exceptions.api_exception_handler",
    # ยืนยันตัวตนด้วย access token (JWT) ใน header "Authorization: Bearer <token>" เท่านั้น
    # ตัวตรวจของเราเพิ่มการตรวจ "บัตรออกก่อนเปลี่ยนรหัสผ่านหรือไม่" (accounts/authentication.py — ขั้น 1.7)
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "accounts.authentication.PasswordAwareJWTAuthentication",
    ],
    # ค่าเริ่มต้น = ต้องเข้าสู่ระบบก่อนเสมอ ; ที่อยู่ที่เปิดให้ทุกคน (เช่น login, health) ระบุ AllowAny เอง
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    # รายการที่แบ่งหน้าใช้รูปแบบเดียวกันทั้งระบบ: {count, next, previous, results} หน้าละ 20 (ขั้น 2.3)
    "DEFAULT_PAGINATION_CLASS": "common.pagination.StandardPagination",
    # จำกัดความถี่ของที่อยู่ที่ระบุ throttle_scope (นับต่อบัญชี) — เกินแล้วได้ 429 throttled
    # join_code: เข้าร่วมรายวิชาด้วยรหัส 10 ครั้ง/นาที กันโปรแกรมเดารหัส (ขั้น 3.4) ;
    # ตัวนับเก็บใน cache แบบฐานข้อมูล (หัวข้อ "cache" ด้านล่าง — งช1 ขั้น D.1)
    "DEFAULT_THROTTLE_RATES": {"join_code": "10/min"},
    # IP ของผู้ใช้ (ตัวจำกัดการลองรหัสผ่าน accounts/login_lockout.py + ตัวจำกัดของ DRF — ขั้น D.2 จ):
    # 0 = IP ของเครื่องที่ต่อเข้ามาตรง ๆ (เครื่องพัฒนา / CI ไม่มี proxy)
    # 1 = ตัวขวาสุดของ X-Forwarded-For = IP ที่ proxy ของ Render เห็น (render.yaml ตั้งไว้) — ไม่ใช้ตัวซ้ายสุด
    #     เพราะผู้ใช้ส่ง X-Forwarded-For ปลอมมาเองได้ ;
    #     เอกสาร Render ไม่ได้บอกรูปแบบ header ไว้ → ตรวจบนเว็บจริงใน D.4
    "NUM_PROXIES": env("DJANGO_NUM_PROXIES"),
}

# --- Simple JWT: token สำหรับเข้าสู่ระบบ (CLAUDE.md หัวข้อ "Token", docs/api.md §6) ---
SIMPLE_JWT = {
    # access token อายุ 15 นาที (หน้าเว็บถือไว้ในหน่วยความจำ)
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    # refresh token อายุ 7 วัน (อยู่ใน httpOnly cookie)
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    # แลก token ทุกครั้ง → ได้ refresh token ใบใหม่ และใบเก่าขึ้นบัญชีดำทันที (ใช้ซ้ำไม่ได้)
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    # ลงลายเซ็น token ด้วยกุญแจลับของ Django
    "SIGNING_KEY": SECRET_KEY,
    "ALGORITHM": "HS256",
    "AUTH_HEADER_TYPES": ("Bearer",),
    # ตาราง User ใช้รหัสนักศึกษา/พนักงานเป็น PK ไม่มีช่อง id (ขั้น PK.2) ; ชื่อช่องในบัตรยังเป็น user_id
    "USER_ID_FIELD": "student_or_staff_id",
}

# --- cookie ที่เก็บ refresh token ---
# ชื่อ cookie
REFRESH_COOKIE_NAME = "refresh_token"
# ส่ง cookie ไปเฉพาะที่อยู่ของการยืนยันตัวตน (/api/v1/auth/...) ไม่แนบไปกับทุกคำขอ
REFRESH_COOKIE_PATH = "/api/v1/auth/"
# Strict = เว็บอื่นส่ง cookie นี้มาไม่ได้เลย (กันการปลอมคำขอข้ามเว็บ — ทำได้เพราะโดเมนเดียวกัน)
REFRESH_COOKIE_SAMESITE = "Strict"
# ส่งผ่าน HTTPS เท่านั้นเมื่อไม่ใช่โหมดพัฒนา (เครื่องพัฒนาใช้ http://localhost)
REFRESH_COOKIE_SECURE = not DEBUG

# --- CORS: frontend ที่อยู่คนละโดเมนกับ backend ---
# ตอนพัฒนาในเครื่องไม่ได้ใช้ (frontend เรียก /api ผ่าน proxy ของ Vite จึงเหมือนอยู่ที่เดียวกัน)
# ตั้งไว้เผื่อตอน deploy ต้องแยกโดเมน — รายชื่อโดเมนที่อนุญาตอ่านจาก .env (ค่าเริ่มต้น = ไม่อนุญาตใคร)
# ตัวอย่างใน .env:  CORS_ALLOWED_ORIGINS=https://campus.example.com
CORS_ALLOWED_ORIGINS = env("CORS_ALLOWED_ORIGINS")
# อนุญาตให้ส่ง cookie ข้ามโดเมน (จำเป็นสำหรับ refresh token ใน httpOnly cookie — ก้อน 1)
CORS_ALLOW_CREDENTIALS = True
# ใช้กฎ CORS เฉพาะที่อยู่ใต้ /api/ เท่านั้น
CORS_URLS_REGEX = r"^/api/.*$"

# --- cache: ที่เก็บตัวนับจำกัดความถี่ (งช1 — ผู้ใช้เลือก ขั้น D.1, docs/decisions/deploy.md) ---
# ใช้ cache แบบฐานข้อมูลของ Django (ตาราง django_cache — สร้างโดย migration common/0001) แทน
# ค่าเริ่มต้นที่เก็บในหน่วยความจำ เพราะบน Render:
# - Render restart เว็บฟรีได้ทุกเมื่อ → ตัวนับในหน่วยความจำหาย คนเดารหัสรอ restart แล้วเดาต่อได้
# - gunicorn รันหลาย process → ตัวนับในหน่วยความจำแยกกันคนละชุด
# ไม่ใช้ Redis เพราะต้องสมัครบริการเพิ่ม และผู้ใช้มีแค่ 3 คน (เรียกฐานข้อมูลเพิ่มเล็กน้อยไม่มีผล)
# MAX_ENTRIES ตั้งสูงกว่าค่าเริ่มต้น (300) — กันคนส่งคำขอจำนวนมากจนตัวนับของคนอื่นถูกลบทิ้ง
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.db.DatabaseCache",
        "LOCATION": "django_cache",
        "OPTIONS": {"MAX_ENTRIES": 10_000},
    }
}

# --- เว็บจริง: HTTPS และความปลอดภัย (ขั้น D.2 ก — docs/decisions/deploy.md "ขั้น D.1") ---
# DJANGO_HTTPS = เว็บนี้ให้บริการผ่าน HTTPS ไหม — ค่าเริ่มต้น "เปิด" เมื่อไม่ใช่โหมดพัฒนา
# (ลืมตั้งบนเว็บจริงก็ยังปลอดภัย) ; ต้องแยกจาก DEBUG เพราะ CI รัน test ด้วย DEBUG=False ผ่าน http —
# ถ้าผูกกับ DEBUG ทุก test ที่เรียก API จะถูกพาไป https แล้วพัง → CI ตั้ง DJANGO_HTTPS=False เอง
HTTPS = env.bool("DJANGO_HTTPS", default=not DEBUG)
if HTTPS:
    # Render รับ HTTPS ที่ตัวกลางแล้วส่งต่อมาเป็น http + header X-Forwarded-Proto
    # → บอก Django ให้เชื่อ header นี้ ไม่งั้นทุกคำขอดูเป็น http และพาไป https วนไม่จบ
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    # เปิดแบบ http → พาไป https
    SECURE_SSL_REDIRECT = True
    # ยกเว้น /api/health/ — ให้ตัวตรวจสุขภาพที่เรียกแบบ http ภายใน Render ได้คำตอบ 200 ตรง ๆ
    SECURE_REDIRECT_EXEMPT = [r"^api/health/$"]
    # cookie ของหน้า /admin/ (session / csrf) ส่งผ่าน HTTPS เท่านั้น
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    # HSTS = บอกเบราว์เซอร์ให้เปิดเว็บนี้ด้วย HTTPS เสมอ — เริ่มที่ 1 ชั่วโมง (แก้ได้ถ้าตั้งพลาด ;
    # Claude เลือก ขั้น D.2) เพิ่มทีหลังด้วยค่า DJANGO_HSTS_SECONDS
    SECURE_HSTS_SECONDS = env("DJANGO_HSTS_SECONDS")
    # ครอบคลุมชื่อย่อยของเว็บเรา (ไม่กระทบเว็บอื่นใน onrender.com)
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True

# ไม่ขอเข้ารายชื่อ HSTS preload ของเบราว์เซอร์ (security.W021): เป็นรายชื่อถาวรระดับโดเมน
# ซึ่งเราไม่ได้เป็นเจ้าของ onrender.com — ปิดคำเตือนนี้ใน check --deploy
SILENCED_SYSTEM_CHECKS = ["security.W021"]

# --- การบันทึก log ---
# ทุกอย่างพิมพ์ออกหน้าจอ console — บน Render ดูได้ในแท็บ Logs (ไม่มีดิสก์ถาวรให้เขียนไฟล์ log)
# - common: error ที่ไม่คาดคิดใน API พร้อมรายละเอียดเต็ม (ผู้ใช้ไม่เห็น — API ตอบแค่ {"code": "server_error"})
# - django.request: error 500 ที่เกิดนอก API (เช่น หน้า /admin/)
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {
        "console": {"class": "logging.StreamHandler"},
    },
    "loggers": {
        "common": {"handlers": ["console"], "level": "ERROR"},
        "django.request": {"handlers": ["console"], "level": "ERROR", "propagate": False},
    },
}
