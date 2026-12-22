/**
 * เรียก API งานที่มอบหมาย ฝั่งผู้เรียน (UC-17 — ขั้น 6.5 ข) — อ้างอิง docs/api.md §14
 *
 * ใช้ใน: แท็บงานของผู้เรียน (StudentAssignmentsTab) และหน้าส่งงาน (StudentAssignmentPage)
 *
 * ที่อยู่ `GET assignments/` / `GET assignments/{id}/` เป็นที่อยู่เดียวกับผู้สอน — backend ส่งฉบับผู้เรียนให้ตามบทบาท
 * (แบบเดียวกับแบบทดสอบ) จึงแยกไฟล์จาก api/assignments.ts (ฉบับผู้สอน) เพราะรูปแบบข้อมูลคนละแบบ
 * สิทธิ์ตรวจที่ backend: ต้องกำลังเรียนในวิชาที่เผยแพร่แล้ว ; ไม่ผ่าน = 404 เหมือนไม่มีงาน
 *
 * **เวลาเป็นของเซิร์ฟเวอร์** — ส่งได้ไหม (`submit_block`) / จะเป็นส่งช้าไหม (`would_be_late`) เซิร์ฟเวอร์บอก
 * หน้าเว็บแค่แสดง และตรวจซ้ำทุกครั้งตอนส่ง (นาฬิกาเครื่องผู้เรียนอาจเพี้ยน)
 */
import type { Attachment, LatePolicy } from './assignments'
import { apiFetch } from './client'
import { uploadWithProgress, type UploadOptions } from './upload'

/** ไฟล์งานที่ส่ง 1 ไฟล์ — รูปแบบเดียวกับไฟล์ประกอบโจทย์ ; ลิงก์เป็นลิงก์ชั่วคราว (ไฟล์ส่วนตัว) */
export type SubmissionFile = Attachment

/**
 * เหตุผลที่ส่ง / ส่งใหม่ไม่ได้ตอนนี้ (รหัส error ชุดเดียวกับ 409 ตอนส่ง — ตรวจตามลำดับนี้ที่ backend)
 * course_closed → assignment_not_published → submission_already_graded → submission_closed
 */
export type SubmitBlock =
  'course_closed' | 'assignment_not_published' | 'submission_already_graded' | 'submission_closed'

/** การส่งของฉัน (`my_submission` ใน docs/api.md §14.2) — 1 คนมีได้ 1 ระเบียนต่องาน */
export type MySubmission = {
  id: number
  /** submitted = รอตรวจ ; graded = ตรวจแล้ว (ส่งใหม่ไม่ได้แล้ว) */
  status: 'submitted' | 'graded'
  submitted_at: string
  is_late: boolean
  /** หมายเหตุถึงผู้สอน ; ว่างได้ */
  note: string
  files: SubmissionFile[]
  /** ข้อความทศนิยม 2 ตำแหน่ง ; null จนกว่าจะตรวจ */
  score: string | null
  /** ข้อเสนอแนะจากผู้สอน ; "" จนกว่าจะตรวจ (หรือผู้สอนไม่ได้เขียน) */
  feedback: string
  graded_at: string | null
}

/** งาน 1 ชิ้นฉบับผู้เรียน (`student_assignment` ใน docs/api.md §14.2) — ไม่มีตัวเลขสรุปของผู้สอน */
export type StudentAssignment = {
  id: number
  title: string
  /** โจทย์ — Markdown ; ว่างได้ถ้าโจทย์อยู่ในไฟล์แนบ */
  description: string
  module: number | null
  module_title: string | null
  /** คะแนนเต็ม — ข้อความทศนิยม 2 ตำแหน่ง */
  max_score: string
  /** null = ไม่มีกำหนดส่ง */
  due_at: string | null
  late_policy: LatePolicy
  /** false = ผู้สอนยกเลิกเผยแพร่ภายหลัง (ผู้เรียนเห็นเพราะเคยส่งแล้ว — ดูงาน / คะแนนได้ แต่ส่งใหม่ไม่ได้) */
  is_published: boolean
  attachments: Attachment[]
  /** null = ยังไม่ส่ง */
  my_submission: MySubmission | null
  /** เลยกำหนดส่งแล้ว (ไม่มีกำหนดส่ง = false เสมอ) */
  is_past_due: boolean
  /** null = ส่งได้ตอนนี้ */
  submit_block: SubmitBlock | null
  /** ส่งตอนนี้จะเป็นส่งช้า → เตือนก่อนเลือกไฟล์ + ถามยืนยันตอนกดส่ง */
  would_be_late: boolean
}

const assignmentsPath = (courseId: string) => `/courses/${courseId}/assignments/`

/** งานที่ผู้เรียนเห็น (เผยแพร่อยู่ หรือเคยส่งแล้ว) ตามลำดับที่สร้าง */
export function fetchStudentAssignments(courseId: string): Promise<StudentAssignment[]> {
  return apiFetch<StudentAssignment[]>(assignmentsPath(courseId))
}

/** งาน 1 ชิ้น */
export function fetchStudentAssignment(courseId: string, assignmentId: number): Promise<StudentAssignment> {
  return apiFetch<StudentAssignment>(`${assignmentsPath(courseId)}${assignmentId}/`)
}

/** สิ่งที่ส่งไปพร้อมไฟล์ */
export type SubmissionInput = {
  /** 1–5 ไฟล์ — ส่งทั้งชุดในคำขอเดียว (งภ1) ; ส่งใหม่ = แทนที่ชุดเดิมทั้งชุด (งย1) */
  files: File[]
  /** หมายเหตุถึงผู้สอน (≤ 2000 ตัว) — ส่งใหม่แทนที่หมายเหตุเดิมด้วย */
  note: string
  /** ยืนยันว่ารู้แล้วว่าจะเป็นส่งช้า — ไม่ส่งตอนเลยกำหนด = 409 submission_late_confirm_required */
  confirmLate: boolean
}

/**
 * ส่งงาน / ส่งใหม่ พร้อมความคืบหน้า + หยุดได้ (ไฟล์ทุกไฟล์อยู่ในคำขอเดียว)
 * ไฟล์ใช้ชื่อช่อง `files` ซ้ำกันหลายครั้ง (แบบ multipart มาตรฐาน — backend อ่านเป็นรายการ)
 * @returns งานชิ้นนั้นฉบับล่าสุด (มี my_submission ชุดใหม่)
 * @throws ApiError รหัสใน SubmitBlock / submission_late_confirm_required / submission_files_required /
 *   submission_file_limit / submission_file_type_not_allowed / content_file_* (มี file_name) /
 *   file_upload_failed / request_too_large ; UploadAbortedError เมื่อผู้เรียนกดหยุด
 */
export function submitAssignment(
  courseId: string,
  assignmentId: number,
  { files, note, confirmLate }: SubmissionInput,
  options?: UploadOptions,
): Promise<StudentAssignment> {
  const form = new FormData()
  for (const file of files) form.append('files', file)
  form.append('note', note)
  form.append('confirm_late', confirmLate ? 'true' : 'false')
  return uploadWithProgress<StudentAssignment>(
    `${assignmentsPath(courseId)}${assignmentId}/submission/`,
    form,
    options,
  )
}
