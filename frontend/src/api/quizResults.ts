/**
 * ฟังก์ชันเรียก API แท็บ "ผลการทำ" ฝั่งผู้สอน (ขั้น 5.7 ข — backend: docs/api.md §11 "ผลการทำ")
 *
 * - fetchQuizResults: รายชื่อผู้เรียนที่กำลังเรียน + ผลของแต่ละคน หน้าละ 20 (คพ1) + ตัวเลขสรุป
 * - fetchStudentResult: การทำทุกครั้งของผู้เรียน 1 คน (แถบเลือกครั้งในหน้า "ดู")
 * - fetchTeacherAttempt: การทำ 1 ครั้งพร้อมเฉลย (หน้า "ดู" — คผ2) ; ที่อยู่เดียวกับผู้เรียน
 *   (`attempts/{id}/`) backend ส่งฉบับมีเฉลยให้ตามบทบาท — แยกไฟล์จาก api/studentQuizzes.ts
 *   เพื่อให้ฝั่งผู้เรียนไม่มีชนิดข้อมูลที่มีเฉลยปนอยู่เลย
 * สิทธิ์ตรวจที่ backend: ผู้สอนเจ้าของวิชา / ผู้ดูแลระบบ ; อื่น ๆ = 404
 */
import type { Paginated } from './adminUsers'
import { apiFetch } from './client'
import type { Attempt, AttemptSummary } from './studentQuizzes'

/** ตัวกรองบนแท็บ (คฝ1: ไม่มี "รอตรวจ" จนถึงก้อน 5 ส่วนที่ 2) */
export type ResultFilter = 'all' | 'not_started'

/** สถานะของผู้เรียน 1 คนในแบบทดสอบนี้ — คบ1: ส่งแล้วแสดงว่า "ส่งแล้ว" */
export type ResultRowStatus = 'in_progress' | 'submitted' | 'not_started'

/** ข้อมูลผู้เรียนที่หน้าผลการทำแสดง (ไม่มีอีเมล) */
export type ResultStudent = {
  /** = student_or_staff_id ซึ่งเป็น Primary Key (ขั้น PK.2) — เป็นข้อความ ห้ามแปลงด้วย Number() */
  id: string
  first_name: string
  last_name: string
  student_or_staff_id: string
}

/** ผู้เรียน 1 แถวในตาราง */
export type ResultRow = {
  student: ResultStudent
  status: ResultRowStatus
  /** ทำไปแล้วกี่ครั้ง (รวมครั้งที่กำลังทำ) */
  attempt_count: number
  /** คะแนนที่นับ = ครั้งที่ได้สูงสุด ; ยังไม่มี = null */
  best_score: string | null
  /** กำหนดส่งของครั้งที่กำลังทำ ; ไม่ได้กำลังทำ / ไม่จับเวลา = null */
  in_progress_due_at: string | null
}

/** ตัวเลขสรุปบนแท็บ — ไม่ขึ้นกับคำค้น / ตัวกรอง */
export type ResultSummary = {
  /** ผู้เรียนที่กำลังเรียนทั้งหมด */
  enrolled: number
  /** ส่งแล้วอย่างน้อย 1 ครั้ง */
  done: number
  in_progress: number
  not_started: number
  /** ค่าเฉลี่ยของคะแนนที่นับ (เฉพาะคนที่มีคะแนน) ; ยังไม่มีใคร = null */
  average_score: string | null
}

export type QuizResults = Paginated<ResultRow> & {
  summary: ResultSummary
  total_points: string
  /** เวลาเซิร์ฟเวอร์ — คิด "เหลือ x นาที" จากค่านี้ ไม่ใช้นาฬิกาเครื่องผู้ใช้ */
  server_now: string
}

export type ResultFilters = { filter: ResultFilter; search: string; page: number }

export function fetchQuizResults(
  courseId: number,
  quizId: number,
  filters: ResultFilters,
): Promise<QuizResults> {
  const params = new URLSearchParams({ filter: filters.filter })
  const search = filters.search.trim()
  if (search) params.set('search', search)
  if (filters.page > 1) params.set('page', String(filters.page))
  return apiFetch<QuizResults>(`/courses/${courseId}/quizzes/${quizId}/results/?${params}`)
}

/** การทำทุกครั้งของผู้เรียน 1 คน (ครั้งล่าสุดก่อน) */
export type StudentResult = {
  student: ResultStudent
  total_points: string
  best_score: string | null
  attempts: AttemptSummary[]
  server_now: string
}

export function fetchStudentResult(
  courseId: number,
  quizId: number,
  studentId: string,
): Promise<StudentResult> {
  return apiFetch<StudentResult>(`/courses/${courseId}/quizzes/${quizId}/results/${studentId}/`)
}

/**
 * เฉลยของข้อ 1 ข้อ — ปรนัย / ถูก-ผิด `{choices: [id ตัวเลือกที่ถูก]}` ;
 * จับคู่ `{pairs: {"<id คู่ปกติ>": "<ฝั่งขวาที่ถูก>"}}`
 */
export type AnswerKey = { choices?: number[]; pairs?: Record<string, string> }

/** การทำ 1 ครั้งฉบับผู้สอน: แบบเดียวกับผลของผู้เรียน (มีโจทย์เสมอ) + ผู้เรียน + เฉลย */
export type TeacherAttempt = Attempt & {
  student: ResultStudent
  answer_key: Record<string, AnswerKey>
}

/** ยังกำลังทำอยู่ → ApiError 409 attempt_in_progress (คฟ1 — ดูได้หลังส่งเท่านั้น) */
export function fetchTeacherAttempt(courseId: number, attemptId: number): Promise<TeacherAttempt> {
  return apiFetch<TeacherAttempt>(`/courses/${courseId}/attempts/${attemptId}/`)
}
