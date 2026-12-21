/**
 * รายการไฟล์ประกอบโจทย์บนหน้าสร้าง / แก้งาน (ขั้น 6.4 — งพ1: แนบ / ลบมีผลเมื่อกดบันทึก)
 * ฟังก์ชันล้วน ๆ ไม่มี React — ตัวส่งจริงอยู่ใน saveAssignment.ts, หน้าตาอยู่ใน AttachmentsField.tsx
 *
 *   ไฟล์ที่บันทึกแล้ว (saved)   removed = true → "จะลบเมื่อบันทึก" (นำกลับได้จนกว่าจะบันทึก)
 *   ไฟล์ที่เพิ่งเลือก (new)     problem = ตรวจไม่ผ่านตั้งแต่ในหน้าเว็บ (ต้องเอาออกก่อนบันทึก)
 *                              waiting → uploading → (กลายเป็น saved) หรือ failed (กดบันทึกอีกครั้ง = ส่งใหม่)
 */
import type { Attachment } from '../../../api/assignments'
import { ATTACHMENT_MAX, checkAttachment } from './assignmentFileRules'

export type SavedItem = { key: string; type: 'saved'; attachment: Attachment; removed: boolean }
export type NewItem = {
  key: string
  type: 'new'
  file: File
  /** รหัส error ที่ตรวจเจอก่อนส่ง ; ผ่าน = null */
  problem: string | null
  status: 'waiting' | 'uploading' | 'failed'
  percent: number
  /** ส่งครบทุกไบต์แล้ว → หยุดเซิร์ฟเวอร์ไม่ได้แล้ว (กศ1) */
  sent: boolean
  /** รหัส error ของการส่งที่ไม่สำเร็จ */
  error: string | null
}
export type FileItem = SavedItem | NewItem

/** key ของไฟล์ใหม่ — นับเพิ่มเรื่อย ๆ เพราะไฟล์ชื่อเดียวกัน 2 ไฟล์มีได้ */
let nextKey = 0

export const savedItem = (attachment: Attachment): SavedItem => ({
  key: `saved-${attachment.id}`,
  type: 'saved',
  attachment,
  removed: false,
})

/** จำนวนไฟล์ที่งานจะมีหลังบันทึก (ไม่นับที่จะลบ และที่ใช้ไม่ได้) */
export function keptCount(items: FileItem[]): number {
  return items.filter((item) => (item.type === 'saved' ? !item.removed : item.problem === null)).length
}

/**
 * เพิ่มไฟล์ที่เลือก / ลากมา — ไฟล์ที่ใช้ไม่ได้เข้ารายการพร้อมเหตุผล (ไม่หายไปเงียบ ๆ)
 * รวมแล้วเกิน 10 ไฟล์ → ไม่รับทั้งชุด คืน null (แบบเดียวกับ กห1: ผู้สอนรู้ว่าไม่มีไฟล์ไหนถูกตัด)
 */
export function addFiles(items: FileItem[], files: File[]): FileItem[] | null {
  const added = files.map((file): NewItem => {
    nextKey += 1
    return {
      key: `new-${nextKey}`,
      type: 'new',
      file,
      problem: checkAttachment(file),
      status: 'waiting',
      percent: 0,
      sent: false,
      error: null,
    }
  })
  const next = [...items, ...added]
  return keptCount(next) > ATTACHMENT_MAX ? null : next
}

/** มีไฟล์ที่ยังไม่บันทึกไหม (เพิ่ม / จะลบ) */
export function hasFileChanges(items: FileItem[]): boolean {
  return items.some((item) => item.type === 'new' || item.removed)
}

/** มีไฟล์ที่ใช้ไม่ได้ค้างอยู่ไหม — ต้องเอาออกก่อนบันทึก ไม่งั้นผู้สอนเข้าใจว่าแนบไปแล้ว */
export function hasProblems(items: FileItem[]): boolean {
  return items.some((item) => item.type === 'new' && item.problem !== null)
}
