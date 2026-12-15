# =============================================================
# Dockerfile — สร้าง image ของเว็บจริง (Render — ขั้น D.2 ง ; docs/decisions/deploy.md)
#
# แบ่ง 2 ขั้น (multi-stage) เพื่อให้ image สุดท้ายเล็ก ไม่มี Node / node_modules ติดไปด้วย:
#   ขั้น 1 "frontend"  build หน้าเว็บ React ด้วย Node + pnpm → ได้ frontend/dist
#   ขั้น 2 (ตัวจริง)   Python + Django + ไฟล์หน้าเว็บที่ build แล้ว → Django ส่งทั้ง API และหน้าเว็บ (service เดียว)
#
# ลองในเครื่อง (WORKFLOW_GUIDE.md ส่วน "ทดสอบ image ของเว็บจริงในเครื่อง"):
#   docker build -t mangosteen-campus .
# เวอร์ชัน Node / Python ตรงกับ CI (.github/workflows/ci.yml) — เปลี่ยนที่หนึ่งต้องเปลี่ยนอีกที่
# =============================================================

# ---------- ขั้น 1: build หน้าเว็บ ----------
# ระบุรุ่น Debian (trixie) ให้ตรงกับ python:3.13-slim ด้านล่าง — ทั้ง 2 ขั้นใช้ระบบพื้นฐานรุ่นเดียวกัน
# และไม่ปนกับ image ชื่อสั้น node:24-slim ที่อาจค้างอยู่ในเครื่อง (เครื่องพัฒนาเคยมีรุ่นที่เสีย — ขั้น D.2 ง)
FROM node:24-trixie-slim AS frontend
WORKDIR /app/frontend
# corepack ติดตั้ง pnpm ตามเวอร์ชันในช่อง packageManager ของ package.json (ไม่พิมพ์เลขเวอร์ชันซ้ำที่นี่)
# COREPACK_ENABLE_DOWNLOAD_PROMPT=0 = ดาวน์โหลด pnpm โดยไม่ถามยืนยัน (build ไม่มีคนตอบ)
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
# คัดลอกเฉพาะไฟล์รายการแพ็กเกจก่อน → ถ้าแพ็กเกจไม่เปลี่ยน Docker ใช้ชั้นที่ติดตั้งไว้แล้วซ้ำได้ (build เร็วขึ้น)
COPY frontend/package.json frontend/pnpm-lock.yaml ./
# --frozen-lockfile = ติดตั้งตาม pnpm-lock.yaml เป๊ะ ห้ามเปลี่ยนเวอร์ชัน (เหมือน CI)
RUN pnpm install --frozen-lockfile
COPY frontend/ ./
# ตรวจชนิดข้อมูล + build (pnpm build = tsc -b && vite build) → /app/frontend/dist
RUN pnpm build

# ---------- ขั้น 2: เว็บจริง ----------
FROM python:3.13-slim-trixie AS web
# ไม่เขียนไฟล์ .pyc ; แสดง log ทันทีไม่พักไว้ (เห็นใน Logs ของ Render ตรงเวลา)
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    # ให้ uv ติดตั้งแพ็กเกจลง .venv ของ backend และคัดลอกไฟล์จริง (ไม่ใช้ลิงก์ไปที่ cache)
    UV_LINK_MODE=copy \
    UV_COMPILE_BYTECODE=1 \
    PATH="/app/backend/.venv/bin:$PATH"

# uv (ตัวจัดการแพ็กเกจ Python เดียวกับที่ใช้ในเครื่อง / CI) — คัดลอกตัวโปรแกรมจาก image ทางการของ uv
# ระบุเวอร์ชันตายตัว (ไม่ใช้ latest) → build วันไหนก็ได้ผลเหมือนกัน ; อัปเดตเมื่ออัปเดต uv ในเครื่อง
COPY --from=ghcr.io/astral-sh/uv:0.12.13 /uv /usr/local/bin/uv

WORKDIR /app/backend
# ติดตั้งแพ็กเกจก่อนคัดลอกโค้ด (เหตุผลเดียวกับขั้น 1) ; --locked = ตาม uv.lock เป๊ะ ;
# --no-dev = ไม่ติดตั้ง pytest / ruff (ใช้แค่ตอนพัฒนา) ; --no-install-project = ยังไม่มีโค้ด
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project

COPY backend/ ./
# หน้าเว็บที่ build แล้ว → /app/frontend/dist = ค่าเริ่มต้นของ FRONTEND_DIST_DIR ใน settings.py
# (REPO_ROOT = /app) จึงไม่ต้องตั้งตัวแปรเพิ่ม
COPY --from=frontend /app/frontend/dist /app/frontend/dist

# รวมไฟล์ static ของหน้า /admin/ (CSS / JS ของ Django) → backend/staticfiles/ ให้ whitenoise ส่ง
# settings.py บังคับต้องมีกุญแจลับ + ที่อยู่ฐานข้อมูล จึงใส่ค่าชั่วคราวเฉพาะคำสั่งนี้ (collectstatic ไม่ต่อฐานข้อมูล
# และค่านี้ไม่ติดไปกับ image — ค่าจริงมาจาก Environment ของ Render ตอนรัน)
RUN DJANGO_SECRET_KEY=collectstatic-only DATABASE_URL=sqlite:////tmp/unused.sqlite3 \
    python manage.py collectstatic --noinput

# ไม่รันด้วยสิทธิ์ root (ถ้ามีช่องโหว่ในแอป ผู้บุกรุกไม่ได้สิทธิ์สูงสุดใน container)
RUN useradd --create-home --uid 10001 app
USER app

# Render ส่งพอร์ตมาในตัวแปร PORT (ค่าเริ่มต้น 10000) — start.sh อ่านเอง ; EXPOSE เป็นแค่คำอธิบาย
EXPOSE 10000
# migrate → ล้าง token หมดอายุ → gunicorn (รายละเอียดและเหตุผลใน backend/start.sh)
CMD ["sh", "start.sh"]
