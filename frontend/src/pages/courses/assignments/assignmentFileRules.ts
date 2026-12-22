/**
 * กติกาไฟล์ของงาน ฝั่งหน้าเว็บ — ตรวจก่อนส่ง เพื่อบอกผู้ใช้ทันทีโดยไม่ต้องรอส่งไฟล์ทั้งไฟล์
 *
 * 1. ไฟล์ประกอบโจทย์ของผู้สอน (ขั้น 6.4 — งป1 / งฝ1): ไฟล์เนื้อหาทุกชนิด (content/fileRules.ts)
 *    + โค้ด / ข้อมูล 4 ชนิดที่ผู้เรียนส่งได้
 * 2. ไฟล์งานที่ผู้เรียนส่ง (ขั้น 6.5 ข — งต1): รายการแคบกว่า — ไม่รับเสียง / วิดีโอ ; ไฟล์ละ ≤ 20 MB ; ≤ 5 ไฟล์ต่อครั้ง
 *
 * ⚠ สำเนาของ backend/assignments/file_types.py (CODE_RULES / ATTACHMENT_MAX / SUBMISSION_RULES / SUBMISSION_MAX)
 *   — **แก้ที่นั่นต้องแก้ที่นี่ด้วย** รวมถึงข้อความ `assignments.fileRules`, `studentAssignments.fileRules`
 *   และ `errors.assignment_*` / `errors.submission_*` ใน th.ts
 * backend ตรวจซ้ำทุกครั้ง รวมถึงเนื้อไฟล์จริงที่หน้าเว็บตรวจไม่ได้
 */
import {
  acceptFor,
  CONTENT_MAX_BYTES,
  fileExtension,
  fileKindOf,
  maxBytesFor,
  type FileKind,
} from '../content/fileRules'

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

// ---- ไฟล์งานที่ผู้เรียนส่ง (ขั้น 6.5 ข) ----

/**
 * นามสกุลที่ผู้เรียนส่งได้ = SUBMISSION_RULES ของ backend (เอกสาร / โค้ด / รูป / zip)
 * ไม่รับเสียง / วิดีโอ เพราะผู้เรียนหลายคนส่งพร้อมกัน พื้นที่เก็บไฟล์แผนฟรีจะเต็มเร็ว (งต1)
 */
const SUBMISSION_EXTENSIONS = [
  ...['.pdf', '.docx', '.pptx', '.xlsx', '.txt', '.py', '.zip'],
  ...['.jpg', '.jpeg', '.png', '.gif', '.webp'],
  ...CODE_EXTENSIONS,
]

/** ส่งได้ไม่เกินเท่านี้ต่อครั้ง (งต1) — ทุกไฟล์ไปในคำขอเดียว (งภ1) */
export const SUBMISSION_MAX = 5

/** ไฟล์ละไม่เกิน 20 MB (ทุกชนิดที่รับเป็นเอกสาร / รูป — เพดานเดียวกับไฟล์เนื้อหา) */
export const SUBMISSION_MAX_BYTES = CONTENT_MAX_BYTES

/** ค่า accept ของช่องเลือกไฟล์งาน */
export const SUBMISSION_ACCEPT = SUBMISSION_EXTENSIONS.join(',')

/** ชนิดของไฟล์งาน (เลือกไอคอน) — รูป = image ; นอกนั้น = file */
export function submissionKind(name: string): FileKind {
  return fileKindOf(name) === 'image' ? 'image' : 'file'
}

/** ปัญหาของไฟล์งานที่ตรวจเจอก่อนส่ง (หน้าจอแปลเป็นข้อความเอง — studentAssignmentLabels.ts) */
export type SubmissionProblem =
  { code: 'type_not_allowed'; extension: string } | { code: 'empty' } | { code: 'too_large' }

/**
 * ตรวจไฟล์งาน 1 ไฟล์ก่อนส่ง ตามลำดับเดียวกับ backend: นามสกุล → ว่าง → ขนาด
 * @returns ปัญหาแรกที่เจอ ; ผ่าน = null
 */
export function checkSubmissionFile(file: { name: string; size: number }): SubmissionProblem | null {
  const extension = fileExtension(file.name)
  if (!SUBMISSION_EXTENSIONS.includes(extension)) return { code: 'type_not_allowed', extension }
  if (file.size === 0) return { code: 'empty' }
  return file.size > SUBMISSION_MAX_BYTES ? { code: 'too_large' } : null
}
