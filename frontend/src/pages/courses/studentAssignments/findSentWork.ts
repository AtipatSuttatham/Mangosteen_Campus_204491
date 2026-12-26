/**
 * เช็กว่างานที่เพิ่งส่ง "เข้าระบบแล้วหรือยัง" เมื่อเน็ตหลุดก่อนได้คำตอบ (ผู้ใช้เลือก 2026-12-26 — block-6.md)
 *
 * ทำไมต้องเช็ก: เซิร์ฟเวอร์อาจบันทึกงานเสร็จแล้ว แต่คำตอบมาไม่ถึงเบราว์เซอร์ ถ้าบอกว่า "ส่งไม่สำเร็จ"
 * ผู้เรียนจะส่งซ้ำ — ถ้าตอนนั้นเลยกำหนด งานที่ส่งทันแล้วจะกลายเป็นส่งช้า
 * ใช้ใน useSubmission.ts
 */
import {
  fetchStudentAssignment,
  type MySubmission,
  type StudentAssignment,
} from '../../../api/studentAssignments'

/** การส่ง 1 รอบที่ยังไม่รู้ผล */
export type SentWork = {
  /** submitted_at ของงานชุดเดิมก่อนส่งรอบนี้ ; null = ยังไม่เคยส่ง */
  before: string | null
  files: File[]
  /** ส่งใหม่ (true) / ส่งครั้งแรก (false) — ใช้เลือกข้อความเมื่อรู้ว่าสำเร็จ */
  again: boolean
}

export type FindResult =
  /** งานเข้าระบบแล้ว */
  | { kind: 'saved'; assignment: StudentAssignment }
  /** ถามเซิร์ฟเวอร์ได้ แต่ยังไม่มีงานรอบนี้ */
  | { kind: 'missing'; assignment: StudentAssignment }
  /** ยังติดต่อเซิร์ฟเวอร์ไม่ได้ */
  | { kind: 'unreachable' }

/** ไฟล์ส่งครบแล้ว เซิร์ฟเวอร์อาจกำลังเก็บไฟล์อยู่ → เช็กทันที แล้วซ้ำหลังรอ 2 และ 5 วินาที */
export const DELAYS_AFTER_SENT: readonly number[] = [0, 2_000, 5_000]
/** เช็กครั้งเดียว */
export const CHECK_ONCE: readonly number[] = [0]
/** รอคำตอบการเช็กแต่ละครั้งไม่เกินเท่านี้ (เน็ตที่ค้างเฉย ๆ อาจไม่แจ้ง error เลย) */
const CHECK_TIMEOUT_MS = 8_000

const sizes = (values: number[]) => values.sort((a, b) => a - b).join()

/**
 * งานในระบบคืองานรอบที่ส่งนี้ไหม: เวลาส่งเปลี่ยนจากก่อนส่ง และขนาดไฟล์ตรงกันทุกไฟล์
 * เทียบขนาด ไม่เทียบชื่อ เพราะเซิร์ฟเวอร์ปรับชื่อไฟล์ได้ (clean_file_name ใน backend/content/file_types.py) ;
 * ต้องเทียบไฟล์ด้วย เพราะผู้เรียนอาจส่งงานอีกชุดจากเครื่องอื่นระหว่างนั้น
 */
export function isSentWork(submission: MySubmission | null, sent: SentWork): boolean {
  return (
    submission !== null &&
    submission.submitted_at !== sent.before &&
    sizes(submission.files.map((file) => file.file_size)) === sizes(sent.files.map((file) => file.size))
  )
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** เรียก API ตรง ไม่ผ่าน useQuery เพราะ TanStack Query พักคำขอไว้ตอนออฟไลน์ (หน้าจอจะค้างที่ "กำลังตรวจ") */
async function ask(courseId: string, assignmentId: number): Promise<StudentAssignment | null> {
  try {
    return await Promise.race([
      fetchStudentAssignment(courseId, assignmentId),
      wait(CHECK_TIMEOUT_MS).then(() => null),
    ])
  } catch {
    return null
  }
}

/** ถามเซิร์ฟเวอร์ตามจังหวะใน delays จนพบงาน ; ไม่พบ → ใช้ผลของครั้งสุดท้าย */
export async function findSentWork(
  courseId: string,
  assignmentId: number,
  sent: SentWork,
  delays: readonly number[],
): Promise<FindResult> {
  let result: FindResult = { kind: 'unreachable' }
  for (const delay of delays) {
    if (delay > 0) await wait(delay)
    const assignment = await ask(courseId, assignmentId)
    if (assignment === null) {
      result = { kind: 'unreachable' }
    } else if (isSentWork(assignment.my_submission, sent)) {
      return { kind: 'saved', assignment }
    } else {
      result = { kind: 'missing', assignment }
    }
  }
  return result
}
