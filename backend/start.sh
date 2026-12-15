#!/bin/sh
# =============================================================
# start.sh — คำสั่งเริ่มเว็บจริงใน container (Dockerfile CMD — ขั้น D.2 ง ; docs/decisions/deploy.md)
#
# ทำไมรวม migrate ไว้ตรงนี้: Render แผนฟรีไม่มี Shell และไม่มี "pre-deploy command" (มีเฉพาะแผนเสียเงิน)
# จึงต้องปรับตารางฐานข้อมูลทุกครั้งที่ container เริ่ม — migrate ที่ไม่มีอะไรใหม่ใช้เวลาไม่ถึงวินาที
# ถ้า migrate ล้มเหลว (set -e) เว็บจะไม่เริ่ม → Render ยังใช้รุ่นเดิมต่อ (ไม่เปิดเว็บที่ตารางไม่ตรงกับโค้ด)
# =============================================================
set -e

# 1) ปรับตารางในฐานข้อมูลให้ตรงกับโค้ดรุ่นนี้ (รวมสร้างตาราง cache — common/migrations/0001)
python manage.py migrate --noinput

# 2) งานดูแลระบบ (CLAUDE.md "ข้อควรระวัง" ข้อ 1 — ไม่มีงานตั้งเวลา จึงรันตอนเริ่มเครื่อง):
#    ลบ refresh token ที่หมดอายุแล้วออกจากตาราง blacklist ของ Simple JWT (ตารางไม่โตเรื่อย ๆ — Supabase ฟรี 500 MB)
#    ล้มเหลวก็ไม่หยุดเว็บ (ไม่ใช่งานจำเป็น)
python manage.py flushexpiredtokens || echo "flushexpiredtokens failed — continuing"

# 3) เปิดเว็บด้วย gunicorn (exec = ให้ gunicorn เป็น process หลัก รับสัญญาณหยุดจาก Render ได้ตรง ๆ)
#    - พอร์ต: Render ส่งมาในตัวแปร PORT (ค่าเริ่มต้นของ Render = 10000)
#    - 2 worker × 4 thread: เครื่องฟรีมี RAM 512 MB / CPU 0.1 — Django 1 worker ใช้ราว 100 MB จึงมีที่เหลือ ;
#      thread ช่วยให้คำขออื่นไม่ต้องรอระหว่างมีคนอัปโหลดไฟล์ใหญ่ (งานส่วนใหญ่รอฐานข้อมูล / B2 ไม่ใช่ CPU)
#    - timeout 120 วินาที: CPU 0.1 ช้า — กันไม่ให้ gunicorn ฆ่า worker ระหว่างงานหนัก (เช่น ย่อรูปประจำตัว)
#    - access log ออกหน้าจอ → ดูได้ในหน้า Logs ของ Render
exec gunicorn config.wsgi:application \
    --bind "0.0.0.0:${PORT:-10000}" \
    --workers 2 \
    --threads 4 \
    --timeout 120 \
    --access-logfile -
