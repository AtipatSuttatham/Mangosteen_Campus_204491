/**
 * กติกา / ข้อความของหน้าตรวจงาน (ขั้น 6.6 ข) — แยกจากหน้าตาเพื่อให้ test ได้ตรง ๆ
 * อ้างอิง: docs/decisions/block-6.md หัวข้อ "หน้าตรวจ (ขั้น 6.6)" และ board C6Grading* แถวก้อน 6
 *
 * - ตัวกรอง: ทั้งหมด / รอตรวจ / ตรวจแล้ว / ส่งช้า (นับซ้อนกับ 2 กลุ่มก่อน) / ยังไม่ส่ง
 * - "คนถัดไป" = คนถัดไปที่รอตรวจตามลำดับรายชื่อ (เรียงรหัสนักศึกษา) วนกลับต้นรายชื่อ ; ไม่นับคนที่เปิดอยู่
 * - คะแนน: 0 ถึงคะแนนเต็ม ทศนิยมไม่เกิน 2 ตำแหน่ง — ตรวจก่อนส่งเพื่อบอกได้ทันที (backend ตรวจซ้ำเสมอ)
 */
import type { TFunction } from 'i18next'
import type { RosterRow, RosterStatus } from '../../../api/grading'
import type { SubmissionFile } from '../../../api/studentAssignments'
import { formatDayMonth, formatTime } from '../../../lib/datetime'
import { formatPoints } from '../quizzes/quizLabels'
import type { AssignmentFlag } from '../studentAssignments/studentAssignmentLabels'

// ---- ตัวกรอง ----

export type RosterFilter = 'all' | 'pending' | 'graded' | 'late' | 'not_submitted'

/** ลำดับปุ่มกรองตาม board */
export const ROSTER_FILTERS: readonly RosterFilter[] = ['all', 'pending', 'graded', 'late', 'not_submitted']

/** อ่านตัวกรองจากที่อยู่ (?filter=) — ค่าที่ไม่รู้จัก = ทั้งหมด */
export function parseFilter(value: string | null): RosterFilter {
  return ROSTER_FILTERS.find((filter) => filter === value) ?? 'all'
}

export function matchesFilter(row: RosterRow, filter: RosterFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'late') return row.submission?.is_late ?? false
  return row.status === filter
}

// ---- คนถัดไป ----

/**
 * รหัสของคนถัดไปที่รอตรวจ หลังคนที่เปิดอยู่ (วนกลับต้นรายชื่อ) ; ไม่เหลือใครรอตรวจ = null
 * ใช้รายชื่อเต็ม ไม่ใช่รายชื่อหลังกรอง — ปุ่ม "ไปคนถัดไปที่รอตรวจ" หมายถึงคนที่ยังรอตรวจจริง ๆ
 */
export function nextPendingId(rows: RosterRow[], currentId: string | null): string | null {
  const start = rows.findIndex((row) => row.student.id === currentId)
  for (let step = 1; step <= rows.length; step += 1) {
    const row = rows[(start + step) % rows.length]
    if (row && row.status === 'pending' && row.student.id !== currentId) return row.student.id
  }
  return null
}

// ---- ข้อความในแถว ----

/** ป้ายสถานะท้ายแถว: รอตรวจ (ส้ม) / ตรวจแล้ว (เขียว) / ยังไม่ส่ง (แดง) — ตาม board */
export function statusFlag(t: TFunction, status: RosterStatus): AssignmentFlag {
  if (status === 'graded') return { tone: 'ok', icon: 'check', text: t('grading.status.graded') }
  if (status === 'not_submitted') return { tone: 'bad', icon: null, text: t('grading.status.not_submitted') }
  return { tone: 'warn', icon: 'pending', text: t('grading.status.pending') }
}

/** วันเวลาแบบสั้นในแถว "26 พ.ย. 21:30" — ผ่าน t() ไม่ต่อข้อความเอง (กฎ i18n ข้อ 2) */
function shortStamp(t: TFunction, value: string): string {
  const { day, month } = formatDayMonth(value)
  return t('grading.shortStamp', { day, month, time: formatTime(value) })
}

/**
 * บรรทัดเล็กใต้ชื่อ (ตาม board): "ส่ง 26 พ.ย. 21:30" / "ส่งช้า 28 พ.ย. 08:12" (ส้ม) / "ได้ 9.5 / 10" / "ไม่มีไฟล์"
 * late = ให้แสดงเป็นสีส้ม
 */
export function rowDetail(t: TFunction, row: RosterRow, maxScore: string): { text: string; late: boolean } {
  const submission = row.submission
  if (submission === null) return { text: t('grading.noFiles'), late: false }
  if (submission.status === 'graded' && submission.score !== null) {
    return {
      text: t('grading.gotScore', { score: formatPoints(submission.score), max: formatPoints(maxScore) }),
      late: false,
    }
  }
  const at = shortStamp(t, submission.submitted_at)
  return submission.is_late
    ? { text: t('grading.submittedLate', { at }), late: true }
    : { text: t('grading.submittedAt', { at }), late: false }
}

export function studentName(row: Pick<RosterRow, 'student'>): string {
  return `${row.student.first_name} ${row.student.last_name}`.trim()
}

// ---- คะแนน ----

/** ข้อเสนอแนะยาวได้ไม่เกินนี้ — **แก้คู่กับ FEEDBACK_MAX_LENGTH ใน backend/assignments/grading_serializers.py** */
export const FEEDBACK_MAX = 5000

/** ตัวเลขทศนิยมไม่เกิน 2 ตำแหน่ง ไม่ติดลบ (ตรงกับ DecimalField(decimal_places=2, min_value=0) ของ backend) */
const SCORE_PATTERN = /^\d+(\.\d{1,2})?$/

/**
 * ตรวจคะแนนที่พิมพ์ → รหัส error รายช่อง (แปลด้วย fieldErrors ใน th.ts — ชุดเดียวกับที่ backend ส่ง) ; ผ่าน = null
 * required = ว่าง ; invalid = ไม่ใช่ตัวเลข / ติดลบ ; max_decimal_places = ทศนิยมเกิน 2 ตำแหน่ง ;
 * submission_score_over_max = เกินคะแนนเต็ม
 */
export function scoreProblem(text: string, maxScore: string): string | null {
  const value = text.trim()
  if (value === '') return 'required'
  if (/^\d+\.\d{3,}$/.test(value)) return 'max_decimal_places'
  if (!SCORE_PATTERN.test(value)) return 'invalid'
  if (Number(value) > Number(maxScore)) return 'submission_score_over_max'
  return null
}

/** คะแนนที่บันทึกไว้ → ค่าเริ่มต้นในช่อง ("9.50" → "9.5" ; ยังไม่ตรวจ = ว่าง) */
export function scoreInputValue(score: string | null): string {
  // ไม่ใช้ formatPoints เพราะใส่จุลภาคหลักพัน ("1,000") ซึ่งช่องคะแนนไม่รับ
  return score === null ? '' : String(Number(score))
}

/** คะแนนในช่องเท่ากับที่บันทึกไว้ไหม ("9.5" = "9.50") — ใช้ตัดสินว่ามีค่าที่ยังไม่บันทึก */
export function sameScore(text: string, saved: string | null): boolean {
  if (saved === null) return text.trim() === ''
  return text.trim() !== '' && Number(text) === Number(saved)
}

// ---- การแสดงไฟล์ในหน้า (งน1 / งร1) ----

/**
 * แสดงไฟล์อย่างไร:
 * - text  = โค้ด / ข้อความ (mime text/…) → ขอเนื้อไฟล์จาก backend แล้วแสดงพร้อมเลขบรรทัด
 * - image = รูป → แสดงในหน้า
 * - pdf   = เปิดในแท็บใหม่ (เบราว์เซอร์มีตัวอ่าน PDF อยู่แล้ว) + ดาวน์โหลด
 * - other = ดาวน์โหลดอย่างเดียว (.docx / .pptx / .xlsx / .zip / .ipynb — เบราว์เซอร์เปิดเองไม่ได้ ;
 *           .ipynb เป็น JSON ยาว อ่านเป็นข้อความไม่รู้เรื่อง — block-6.md)
 */
export type PreviewKind = 'text' | 'image' | 'pdf' | 'other'

export function previewKind(file: Pick<SubmissionFile, 'mime_type'>): PreviewKind {
  if (file.mime_type.startsWith('text/')) return 'text'
  if (file.mime_type.startsWith('image/')) return 'image'
  if (file.mime_type === 'application/pdf') return 'pdf'
  return 'other'
}
