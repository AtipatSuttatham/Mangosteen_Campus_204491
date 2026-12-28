/**
 * เรียก API งานที่มอบหมาย ฝั่งผู้สอน / ผู้ดูแลระบบ (UC-11 — ขั้น 6.4) — อ้างอิง docs/api.md §13
 *
 * ใช้ใน: แท็บงาน (AssignmentsTab), หน้าสร้างงาน (NewAssignmentPage), หน้าแก้ไขงาน (AssignmentPage)
 * ชื่อช่องข้อมูลเป็น snake_case ตรงตาม JSON (ข้อตกลงใน CLAUDE.md)
 */
import { apiFetch } from './client'
import { uploadWithProgress, type UploadOptions } from './upload'

/** เลยกำหนดแล้ว: accept_late = รับส่งช้า ; closed_after_due = ปิดรับทันที */
export type LatePolicy = 'accept_late' | 'closed_after_due'

/** ไฟล์ประกอบโจทย์ 1 ไฟล์ — ลิงก์เป็นลิงก์ชั่วคราว ~1 ชั่วโมงตอน deploy */
export type Attachment = {
  id: number
  file_name: string
  file_size: number
  mime_type: string
  file_link: string
  download_link: string
}

/** งาน 1 ชิ้น (`assignment` ใน docs/api.md §13.2 — รายการและรายละเอียดใช้รูปแบบเดียวกัน) */
export type Assignment = {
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
  is_published: boolean
  published_at: string | null
  attachments: Attachment[]
  /** 3 ตัวนี้นับเฉพาะผู้เรียนที่ยังเรียนอยู่ */
  student_count: number
  submitted_count: number
  pending_count: number
  /** นับทุกคนที่ตรวจแล้ว รวมคนที่ถอนแล้ว (ใช้คู่กับ max_score_locked) */
  graded_count: number
  max_score_locked: boolean
  can_delete: boolean
  created_at: string
  updated_at: string
}

/** ช่องที่ส่งตอนสร้าง (แก้ = ส่งเฉพาะช่องที่เปลี่ยน) */
export type AssignmentInput = {
  title: string
  description: string
  module: number | null
  max_score: string
  due_at: string | null
  late_policy: LatePolicy
}

/** ปุ่มเผยแพร่ / ยกเลิกเผยแพร่ — ส่วนต่อท้ายที่อยู่ */
export type AssignmentAction = 'publish' | 'unpublish'

const assignmentsPath = (courseId: string) => `/courses/${courseId}/assignments/`

/** งานทุกสถานะของวิชา ตามลำดับที่สร้าง */
export function fetchAssignments(courseId: string): Promise<Assignment[]> {
  return apiFetch<Assignment[]>(assignmentsPath(courseId))
}

/** งาน 1 ชิ้น */
export function fetchAssignment(courseId: string, assignmentId: number): Promise<Assignment> {
  return apiFetch<Assignment>(`${assignmentsPath(courseId)}${assignmentId}/`)
}

/**
 * สร้างงาน (เป็นร่างเสมอ)
 * @throws ApiError validation_error / assignment_read_only / course_closed
 */
export function createAssignment(courseId: string, data: AssignmentInput): Promise<Assignment> {
  return apiFetch<Assignment>(assignmentsPath(courseId), { method: 'POST', body: data })
}

/**
 * แก้งาน (ส่งเฉพาะช่องที่เปลี่ยน)
 * @throws ApiError validation_error / assignment_max_score_locked / assignment_empty / course_closed
 */
export function updateAssignment(
  courseId: string,
  assignmentId: number,
  data: Partial<AssignmentInput>,
): Promise<Assignment> {
  return apiFetch<Assignment>(`${assignmentsPath(courseId)}${assignmentId}/`, {
    method: 'PATCH',
    body: data,
  })
}

/**
 * เผยแพร่ / ยกเลิกเผยแพร่
 * @throws ApiError assignment_empty (เผยแพร่) / assignment_read_only / course_closed
 */
export function runAssignmentAction(
  courseId: string,
  assignmentId: number,
  action: AssignmentAction,
): Promise<Assignment> {
  return apiFetch<Assignment>(`${assignmentsPath(courseId)}${assignmentId}/${action}/`, { method: 'POST' })
}

/**
 * ลบงานที่ไม่ได้เผยแพร่อยู่และไม่มีคนส่ง (ไฟล์แนบหายตาม)
 * @throws ApiError assignment_is_published / assignment_has_submissions / assignment_read_only / course_closed
 */
export function deleteAssignment(courseId: string, assignmentId: number): Promise<void> {
  return apiFetch<void>(`${assignmentsPath(courseId)}${assignmentId}/`, { method: 'DELETE' })
}

/**
 * แนบไฟล์โจทย์ 1 ไฟล์ พร้อมความคืบหน้า / ยกเลิก
 * @throws ApiError assignment_file_type_not_allowed / content_file_* / assignment_attachment_limit ; UploadAbortedError
 */
export function uploadAttachment(
  courseId: string,
  assignmentId: number,
  file: File,
  options?: UploadOptions,
): Promise<Attachment> {
  const form = new FormData()
  form.append('file', file)
  return uploadWithProgress<Attachment>(
    `${assignmentsPath(courseId)}${assignmentId}/attachments/`,
    form,
    options,
  )
}

/**
 * ลบไฟล์โจทย์
 * @throws ApiError assignment_empty (ไฟล์สุดท้ายของงานที่เผยแพร่และไม่มีโจทย์)
 */
export function deleteAttachment(courseId: string, attachmentId: number): Promise<void> {
  return apiFetch<void>(`/courses/${courseId}/assignment-attachments/${attachmentId}/`, { method: 'DELETE' })
}
