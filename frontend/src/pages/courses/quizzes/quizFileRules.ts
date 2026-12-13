/**
 * กติกาไฟล์ของแบบทดสอบฝั่งหน้าเว็บ (ขั้น 5.5 ก3) — ตรวจก่อนส่ง เพื่อบอกผู้สอนทันทีโดยไม่ต้องรอส่งไฟล์ใหญ่
 *
 * - สื่อประกอบโจทย์: รูป (JPG / PNG / WebP / GIF ≤ 20 MB) หรือวิดีโอ (MP4 / WebM ≤ 100 MB)
 * - รูปของตัวเลือก: รูปอย่างเดียว ≤ 20 MB
 *
 * ⚠ ใช้นามสกุล + เพดานขนาดชุดเดียวกับไฟล์เนื้อหา (content/fileRules.ts ↔ backend content/file_types.py)
 *   ตาม backend assessments/question_services.py store_quiz_file() (MEDIA_KINDS / IMAGE_KINDS) —
 *   แก้ชนิดที่แบบทดสอบรับที่นั่น ต้องแก้ QUIZ_MEDIA_KINDS / QUIZ_IMAGE_KINDS ที่นี่ด้วย
 * backend ตรวจซ้ำทุกครั้ง รวมถึงเนื้อไฟล์จริง (magic bytes) ที่หน้าเว็บตรวจไม่ได้
 *
 * ผลการตรวจเป็น "รหัส" แบบเดียวกับ error ของ backend → หน้าจอแปลด้วย errorMessage() ที่เดียว
 * (รหัสขนาดใช้ข้อความของหน้าแบบทดสอบเอง เพราะข้อความ content_file_too_large พูดถึงเอกสาร / เสียงที่แบบทดสอบไม่รับ)
 */
import { acceptFor, fileKindOf, maxBytesFor, type FileKind } from '../content/fileRules'

/** ชนิดที่สื่อประกอบโจทย์รับ (MEDIA_KINDS ของ backend) */
const QUIZ_MEDIA_KINDS: FileKind[] = ['image', 'video']
/** ชนิดที่รูปของตัวเลือกรับ (IMAGE_KINDS ของ backend) */
const QUIZ_IMAGE_KINDS: FileKind[] = ['image']

export type QuizFileUse = 'media' | 'choice'

/** ค่า accept ของช่องเลือกไฟล์ — ให้หน้าต่างเลือกไฟล์ของเครื่องกรองให้ก่อน */
export function quizAccept(use: QuizFileUse): string {
  const kinds = use === 'media' ? QUIZ_MEDIA_KINDS : QUIZ_IMAGE_KINDS
  return kinds.map((kind) => acceptFor(kind)).join(',')
}

/**
 * ตรวจไฟล์ก่อนส่ง ตามลำดับเดียวกับ backend: ชนิด → ว่าง → ขนาด
 * @returns รหัสปัญหาแรกที่เจอ (รหัส error กลาง หรือ `quizzes.*`) ; ผ่าน = null
 */
export function checkQuizFile(file: { name: string; size: number }, use: QuizFileUse): string | null {
  const kind = fileKindOf(file.name)
  const allowed = use === 'media' ? QUIZ_MEDIA_KINDS : QUIZ_IMAGE_KINDS
  if (kind === null || !allowed.includes(kind)) {
    return use === 'media' ? 'quiz_media_type_not_allowed' : 'quiz_image_type_not_allowed'
  }
  if (file.size === 0) return 'content_file_empty'
  if (file.size > maxBytesFor(kind)) {
    return kind === 'video' ? 'quizzes.videoTooLarge' : 'quizzes.imageTooLarge'
  }
  return null
}
