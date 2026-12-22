/**
 * รายการไฟล์ที่ผู้เรียนเลือกในฟอร์มส่งงาน (ขั้น 6.5 ข) — ฟังก์ชันล้วน ๆ ไม่มี React
 * หน้าตาอยู่ใน SubmissionForm.tsx, ตัวส่งอยู่ใน useSubmission.ts
 *
 * ตาม board "ไฟล์ที่รับไม่ได้": ไฟล์ที่ตรวจไม่ผ่านยังอยู่ในรายการพร้อมเหตุผลสีแดง (ไม่หายไปเงียบ ๆ)
 * แต่**ไม่ถูกส่ง** — ปุ่มบอก "ส่งงาน 2 ไฟล์" ตามจำนวนที่ส่งได้จริง
 * ส่งใหม่เริ่มจากรายการว่างเสมอ — ไฟล์ชุดใหม่แทนที่ชุดเดิมทั้งชุด (งย1)
 */
import {
  checkSubmissionFile,
  SUBMISSION_MAX,
  type SubmissionProblem,
} from '../assignments/assignmentFileRules'

export type PickedFile = {
  /** key ของแถว — นับเพิ่มเรื่อย ๆ เพราะเลือกไฟล์ชื่อเดียวกัน 2 ไฟล์ได้ */
  key: string
  file: File
  /** ตรวจไม่ผ่านตั้งแต่ในหน้าเว็บ (ไม่ถูกส่ง) ; ผ่าน = null */
  problem: SubmissionProblem | null
  /** เซิร์ฟเวอร์ไม่รับไฟล์นี้ตอนส่งครั้งล่าสุด (รหัส error เช่น content_file_mismatch) ; ไม่มี = null */
  serverError: string | null
}

let nextKey = 0

/**
 * ไฟล์ที่จะถูกส่ง = ไม่มีข้อความสีแดง — ทั้งที่หน้าเว็บตรวจไม่ผ่าน และที่เซิร์ฟเวอร์ไม่รับในการส่งครั้งก่อน
 * (กติกาบน board "ไฟล์ที่มีข้อความสีแดงจะไม่ถูกส่ง" ; ถ้าส่งไฟล์ที่เซิร์ฟเวอร์ไม่รับซ้ำ จะล้มเหลวซ้ำทุกครั้ง)
 */
export function sendable(items: PickedFile[]): PickedFile[] {
  return items.filter((item) => item.problem === null && item.serverError === null)
}

/**
 * เพิ่มไฟล์ที่เลือก / ลากมา
 * รวมแล้วไฟล์ที่ส่งได้เกิน 5 ไฟล์ → ไม่รับทั้งชุดที่เพิ่งเลือก คืน null (ผู้เรียนรู้ว่าไม่มีไฟล์ไหนถูกตัดทิ้งเงียบ ๆ
 * — แบบเดียวกับไฟล์ประกอบโจทย์ของผู้สอน) ; ไฟล์ที่ส่งไม่ได้ไม่นับ เพราะไม่ถูกส่งอยู่แล้ว
 */
export function addPicked(items: PickedFile[], files: File[]): PickedFile[] | null {
  const added = files.map((file): PickedFile => {
    nextKey += 1
    return { key: `picked-${nextKey}`, file, problem: checkSubmissionFile(file), serverError: null }
  })
  const next = [...items, ...added]
  return sendable(next).length > SUBMISSION_MAX ? null : next
}

/** เอาไฟล์ออกจากรายการ */
export function removePicked(items: PickedFile[], key: string): PickedFile[] {
  return items.filter((item) => item.key !== key)
}

/**
 * จดว่าเซิร์ฟเวอร์ไม่รับไฟล์ไหน (error มี file_name) — แถวนั้นขึ้นเหตุผลสีแดงและจะไม่ถูกส่งครั้งถัดไป (sendable)
 * ชื่อซ้ำหลายไฟล์ → จดทุกไฟล์ชื่อนั้น (เซิร์ฟเวอร์บอกแค่ชื่อ) ; เหตุผลของไฟล์อื่นจากครั้งก่อนคงไว้
 * (เซิร์ฟเวอร์หยุดที่ไฟล์แรกที่ไม่ผ่าน — ส่งครั้งถัดไปอาจเจอไฟล์ที่ไม่ผ่านอีกไฟล์)
 */
export function markServerError(items: PickedFile[], fileName: string | null, code: string): PickedFile[] {
  return items.map((item) =>
    fileName !== null && item.file.name === fileName ? { ...item, serverError: code } : item,
  )
}
