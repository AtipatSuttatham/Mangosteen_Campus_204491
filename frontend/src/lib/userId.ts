/**
 * รหัสผู้ใช้ (รหัสนักศึกษา/พนักงาน) ที่อ่านจากที่อยู่ของหน้า — เช่น /results/:studentId, ?teacher=
 *
 * รหัสเป็นข้อความ **ห้ามแปลงด้วย Number()**: "012345" จะกลายเป็น 12345 ซึ่งอาจเป็นของคนอื่น
 * (ขั้น PK.2 — docs/decisions/primary-key.md)
 */

/** รูปแบบที่ระบบเก็บจริง — แก้ต้องแก้ backend/accounts/converters.py ด้วย */
const USER_ID_PATTERN = /^[A-Z0-9]{1,20}$/

/** รหัสที่ถูกรูปแบบ ; ผิดรูปแบบ / ไม่มี → undefined (ไม่ส่งค่าแปลก ๆ ไปต่อใน URL ของ API) */
export function parseUserId(value: string | null | undefined): string | undefined {
  return value && USER_ID_PATTERN.test(value) ? value : undefined
}
