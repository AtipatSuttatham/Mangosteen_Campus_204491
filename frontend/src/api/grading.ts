/**
 * เรียก API ตรวจงานฝั่งผู้สอน / ผู้ดูแลระบบ (UC-13 — ขั้น 6.6 ข) — อ้างอิง docs/api.md §15
 *
 * ใช้ใน: หน้าตรวจงาน (pages/courses/grading/)
 * สิทธิ์ตรวจที่ backend: ดู = ผู้สอนเจ้าของ + ผู้ดูแลระบบ ; ให้คะแนน = ผู้สอนเจ้าของเท่านั้น (ผู้ดูแลระบบ → 403)
 * รายชื่อ = ผู้เรียนที่กำลังเรียน เรียงตามรหัสนักศึกษา — ส่งทั้งหมดครั้งเดียว ไม่แบ่งหน้า
 */
import type { SubmissionFile } from './studentAssignments'
import { apiFetch } from './client'

/** สถานะของผู้เรียน 1 คนในงานนี้ — "ส่งช้า" ไม่ใช่สถานะ แต่เป็นเครื่องหมาย is_late บนการส่ง */
export type RosterStatus = 'pending' | 'graded' | 'not_submitted'

/** ผู้เรียน 1 คน — id = รหัสนักศึกษา (เป็นข้อความ ห้ามแปลงเป็นตัวเลข — PK.2) */
export type GradingStudent = {
  id: string
  first_name: string
  last_name: string
  student_or_staff_id: string
}

/** การส่งแบบย่อ (แถวในรายชื่อ) */
export type SubmissionBrief = {
  id: number
  status: 'submitted' | 'graded'
  submitted_at: string
  is_late: boolean
  /** ข้อความทศนิยม 2 ตำแหน่ง ; null = ยังไม่ตรวจ */
  score: string | null
  graded_at: string | null
}

export type RosterRow = {
  student: GradingStudent
  status: RosterStatus
  /** null = ยังไม่ส่ง */
  submission: SubmissionBrief | null
}

/** ตัวเลขบนปุ่มกรอง — late นับซ้อนกับ pending / graded */
export type RosterSummary = {
  all: number
  pending: number
  graded: number
  late: number
  not_submitted: number
}

export type Roster = {
  summary: RosterSummary
  results: RosterRow[]
  /** เวลาเซิร์ฟเวอร์ (ไม่ใช้นาฬิกาเครื่องผู้ใช้) */
  server_now: string
}

/** การส่ง 1 แถวแบบเต็ม — ผู้สอนเห็นคะแนน / ข้อเสนอแนะเสมอ */
export type GradingSubmission = SubmissionBrief & {
  note: string
  files: SubmissionFile[]
  feedback: string
  graded_by_name: string | null
}

export type GradingDetail = {
  student: GradingStudent
  /** null = ยังไม่ส่ง (board C6GradingNotSubmitted) */
  submission: GradingSubmission | null
  server_now: string
}

export type GradeInput = {
  /** ข้อความตัวเลข 0 ถึงคะแนนเต็ม ทศนิยมไม่เกิน 2 ตำแหน่ง */
  score: string
  feedback: string
  /** submitted_at ที่หน้าเว็บเห็นตอนเปิดงาน — ผู้เรียนส่งใหม่ระหว่างนั้น → 409 submission_changed */
  submitted_at: string
}

const submissionsPath = (courseId: string, assignmentId: number) =>
  `/courses/${courseId}/assignments/${assignmentId}/submissions/`

/** รายชื่อผู้เรียนทั้งหมด + สถานะ + ตัวเลขบนปุ่มกรอง */
export function fetchRoster(courseId: string, assignmentId: number): Promise<Roster> {
  return apiFetch<Roster>(submissionsPath(courseId, assignmentId))
}

/** งานที่ผู้เรียน 1 คนส่ง */
export function fetchGradingDetail(
  courseId: string,
  assignmentId: number,
  studentId: string,
): Promise<GradingDetail> {
  return apiFetch<GradingDetail>(
    `${submissionsPath(courseId, assignmentId)}${encodeURIComponent(studentId)}/`,
  )
}

/** บันทึกคะแนน + ข้อเสนอแนะ (แก้ภายหลังได้ ; backend จด AuditLog grade) → ข้อมูลล่าสุดของคนนั้น */
export function saveGrade(
  courseId: string,
  assignmentId: number,
  studentId: string,
  data: GradeInput,
): Promise<GradingDetail> {
  return apiFetch<GradingDetail>(
    `${submissionsPath(courseId, assignmentId)}${encodeURIComponent(studentId)}/grade/`,
    { method: 'PUT', body: data },
  )
}

/** เนื้อไฟล์โค้ด / ข้อความ (≤ 200 KB, UTF-8) ไว้แสดงในหน้า — อื่น ๆ ได้ 409 file_preview_* (งร1) */
export function fetchFileText(
  courseId: string,
  fileId: number,
): Promise<{ id: number; file_name: string; text: string }> {
  return apiFetch(`/courses/${courseId}/submission-files/${fileId}/text/`)
}
