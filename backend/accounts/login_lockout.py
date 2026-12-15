"""
จำกัดการลองรหัสผ่าน (ขั้น D.2 จ — docs/decisions/deploy.md งจ1 / งช1 / งซ1)

กติกา (งจ1): ใส่รหัสผ่านผิด **5 ครั้ง** → ล็อก **15 นาที** นับแยกต่อ "รหัสที่พิมพ์ (อีเมล / รหัสนักศึกษา) + IP"
- เข้าสู่ระบบสำเร็จ → ล้างตัวนับของคู่นั้น
- นับรวม IP เพราะ: คนอื่นล็อกบัญชีของเราจากเครื่องอื่นไม่ได้ (ล็อกเฉพาะเครื่องที่เดา)
- นับทั้งรหัสที่มีบัญชีและไม่มีบัญชี — ไม่งั้นคนเดาจะรู้ว่ารหัสไหนมีอยู่จริง (ล็อก = มีบัญชี)
- ตัวนับหมดอายุเอง 15 นาทีหลังพิมพ์ผิดครั้งล่าสุด (ผิดห่าง ๆ ไม่สะสมจนล็อก)

ทำไมเขียนเอง (งซ1): ตัวจำกัดของ DRF (แบบรหัสเข้าร่วม) นับทุกคำขอ ไม่แยก "ผิด" กับ "ถูก" และไม่มีการล้างเมื่อสำเร็จ

ที่เก็บ (งช1): cache แบบฐานข้อมูลของ Django (ตาราง django_cache — settings.CACHES)
ใช้ได้ทุก process ของ gunicorn
- 1 รายการต่อ "รหัสที่พิมพ์" เก็บสถานะของแต่ละ IP ไว้ข้างใน → ปลดล็อกรหัสหนึ่งได้ด้วยการลบรายการเดียว
  (คำสั่ง `manage.py unlock_login` — WORKFLOW_GUIDE.md) ;
  ชื่อรายการเป็นค่าแฮช ไม่เก็บอีเมลตรง ๆ ในตาราง cache
- การอ่าน-เขียนไม่ใช่แบบ atomic: คำขอพร้อมกันหลายคำขออาจนับหายไปบ้าง — ยอมรับได้ (ช้าลงแค่ไม่กี่ครั้ง ไม่ใช่ช่องโหว่ใหญ่)

IP ของผู้ใช้: ใช้วิธีของ DRF (settings REST_FRAMEWORK["NUM_PROXIES"]) — ดูคำอธิบายใน settings.py
"""

import hashlib
import math
import time

from django.core.cache import cache
from rest_framework.request import Request
from rest_framework.throttling import BaseThrottle

from accounts.models import normalize_email

# ผิดกี่ครั้งจึงล็อก และล็อกนานเท่าไร (งจ1) — แก้ตรงนี้ต้องแก้ข้อความใน docs/decisions/deploy.md ด้วย
MAX_FAILURES = 5
LOCK_SECONDS = 15 * 60
# เก็บสถานะได้กี่ IP ต่อรหัสที่พิมพ์ — กันรายการโตไม่จำกัดเมื่อมีคนเดาจากหลายเครื่อง (ตัด IP ที่เก่าที่สุดทิ้ง)
MAX_TRACKED_IPS = 50


def _now() -> float:
    """
    เวลาปัจจุบัน (วินาที) — แยกเป็นฟังก์ชันให้ test จำลองนาฬิกาได้โดยไม่กระทบ cache ของ Django
    (cache ใช้ time.time() คำนวณวันหมดอายุเองด้วย ถ้าจำลอง time.time ทั้งโมดูลรายการจะหายก่อนเวลา)
    """
    return time.time()


def normalize_identifier(identifier: str) -> str:
    """ทำให้รหัสที่พิมพ์เป็นแบบเดียวกับตอนหาบัญชี: อีเมลไม่สนตัวพิมพ์ ; รหัสนักศึกษาตัดช่องว่างหัวท้าย"""
    identifier = identifier.strip()
    return normalize_email(identifier) if "@" in identifier else identifier


def _cache_key(identifier: str) -> str:
    """ชื่อรายการใน cache ของรหัสที่พิมพ์ — แฮช (ไม่เก็บอีเมลตรง ๆ และความยาวคงที่)"""
    digest = hashlib.sha256(normalize_identifier(identifier).encode()).hexdigest()
    return f"login-lockout:{digest}"


def client_ip(request: Request) -> str:
    """IP ของผู้ใช้ — วิธีเดียวกับตัวจำกัดความถี่ของ DRF (อ่าน X-Forwarded-For ตาม NUM_PROXIES)"""
    return BaseThrottle().get_ident(request)


def seconds_locked(identifier: str, ip: str) -> int:
    """เหลือเวลาล็อกอีกกี่วินาที (0 = ไม่ได้ล็อก)"""
    state = cache.get(_cache_key(identifier), {}).get(ip)
    if not state or not state.get("locked_until"):
        return 0
    return max(0, math.ceil(state["locked_until"] - _now()))


def record_failure(identifier: str, ip: str) -> int:
    """
    จดว่าพิมพ์รหัสผ่านผิด 1 ครั้ง — คืนเวลาล็อก (วินาที) ถ้าครั้งนี้ครบ MAX_FAILURES ; ไม่ครบคืน 0
    """
    key = _cache_key(identifier)
    states: dict = cache.get(key, {})
    state = states.pop(ip, {"failures": 0})
    state["failures"] += 1
    locked = 0
    if state["failures"] >= MAX_FAILURES:
        state = {"failures": 0, "locked_until": _now() + LOCK_SECONDS}
        locked = LOCK_SECONDS
    # ใส่กลับท้ายสุด (dict เรียงตามลำดับใส่) → ตัวแรกคือ IP ที่ไม่ได้ใช้นานที่สุด
    states[ip] = state
    while len(states) > MAX_TRACKED_IPS:
        states.pop(next(iter(states)))
    # หมดอายุ 15 นาทีหลังเขียนครั้งล่าสุด = ตัวนับรีเซ็ตเอง / ล็อกหมดพร้อมกัน
    cache.set(key, states, timeout=LOCK_SECONDS)
    return locked


def clear(identifier: str, ip: str) -> None:
    """เข้าสู่ระบบสำเร็จ → ล้างตัวนับของรหัสนี้จาก IP นี้ (IP อื่นที่ยังล็อกอยู่ไม่เปลี่ยน)"""
    key = _cache_key(identifier)
    states: dict = cache.get(key, {})
    if states.pop(ip, None) is None:
        return
    if states:
        cache.set(key, states, timeout=LOCK_SECONDS)
    else:
        cache.delete(key)


def unlock(identifier: str) -> bool:
    """ปลดล็อกรหัสนี้จากทุก IP (คำสั่ง unlock_login) — คืน True ถ้ามีสถานะอยู่ก่อน"""
    key = _cache_key(identifier)
    existed = cache.get(key) is not None
    cache.delete(key)
    return existed


def minutes_left(seconds: int) -> int:
    """แปลงวินาทีที่เหลือเป็นนาที (ปัดขึ้น — เหลือ 10 วินาทีก็บอก 1 นาที)"""
    return max(1, math.ceil(seconds / 60))
