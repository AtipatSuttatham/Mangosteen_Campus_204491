/**
 * รหัสรายวิชา "รหัสวิชา-ภาค-ปี" เช่น "204111-1-2569" ที่อ่านจากที่อยู่ของหน้า (/courses/:courseId)
 *
 * เป็นข้อความและเป็น Primary Key ของรายวิชา **ห้ามแปลงด้วย Number()** (ได้ NaN) และห้ามแยกด้วย split('-') เอง —
 * รหัสวิชา / ภาค / ปีมีให้แล้วใน course.code, course.semester, course.academic_year
 * (ขั้น PK.3 — docs/decisions/primary-key.md)
 */

/** รูปแบบที่ระบบเก็บจริง — แก้ต้องแก้ COURSE_ID_REGEX ใน backend/academics/course_ids.py ด้วย */
const COURSE_ID_PATTERN = /^[A-Z0-9]{1,20}-[1-3]-(?:2[56][0-9][0-9]|2700)$/

/** รหัสที่ถูกรูปแบบ ; ผิดรูปแบบ / ไม่มี → undefined (หน้าแสดง "ไม่พบรายวิชา" โดยไม่ต้องถาม API) */
export function parseCourseId(value: string | null | undefined): string | undefined {
  return value && COURSE_ID_PATTERN.test(value) ? value : undefined
}
