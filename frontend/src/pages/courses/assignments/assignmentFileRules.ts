/**
 * กติกาไฟล์ประกอบโจทย์ของงาน ฝั่งหน้าเว็บ (ขั้น 6.4 — งป1 / งฝ1) — ตรวจก่อนส่ง เพื่อบอกผู้สอนทันที
 *
 * รับไฟล์เนื้อหาทุกชนิด (content/fileRules.ts) + โค้ด / ข้อมูล 4 ชนิดที่ผู้เรียนส่งได้
 *
 * ⚠ สำเนาของ backend/assignments/file_types.py (CODE_RULES / ATTACHMENT_MAX) — **แก้ที่นั่นต้องแก้ที่นี่ด้วย**
 *   รวมถึงข้อความ `assignments.fileRules` และ `errors.assignment_*` ใน th.ts
 * backend ตรวจซ้ำทุกครั้ง รวมถึงเนื้อไฟล์จริงที่หน้าเว็บตรวจไม่ได้
 */
import { acceptFor, fileExtension, fileKindOf, maxBytesFor, type FileKind } from '../content/fileRules'

/** นามสกุลที่เพิ่มจากไฟล์เนื้อหา (CODE_RULES ของ backend) */
const CODE_EXTENSIONS = ['.ipynb', '.c', '.java', '.csv']

/** ไฟล์ต่องานไม่เกินเท่านี้ (งป1 — กันพื้นที่เก็บไฟล์แผนฟรีเต็ม) */
export const ATTACHMENT_MAX = 10

/** ค่า accept ของช่องเลือกไฟล์ */
export const ATTACHMENT_ACCEPT = [acceptFor(), ...CODE_EXTENSIONS].join(',')

/** ชนิดของไฟล์โจทย์ (ใช้เลือกไอคอน + เพดานขนาด) ; ไม่รับ = null */
export function attachmentKind(name: string): FileKind | null {
  return fileKindOf(name) ?? (CODE_EXTENSIONS.includes(fileExtension(name)) ? 'file' : null)
}

/**
 * ตรวจไฟล์ก่อนส่ง ตามลำดับเดียวกับ backend: ชนิด → ว่าง → ขนาด
 * @returns รหัส error ชุดเดียวกับ backend (แปลด้วย errorMessage) ; ผ่าน = null
 */
export function checkAttachment(file: { name: string; size: number }): string | null {
  const kind = attachmentKind(file.name)
  if (kind === null) return 'assignment_file_type_not_allowed'
  if (file.size === 0) return 'content_file_empty'
  return file.size > maxBytesFor(kind) ? 'content_file_too_large' : null
}
