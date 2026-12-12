/**
 * ฟังก์ชันเรียก API แบบทดสอบฝั่งผู้สอน (backend: docs/api.md §11 — ก้อน 5)
 *
 * ขั้น 5.5 ก1: แท็บแบบทดสอบ (รายการ) + สร้าง / ตั้งค่า / เผยแพร่ / ยกเลิกเผยแพร่ / ลบ
 * ขั้น 5.5 ก2 (ถัดไป): คำถาม + สื่อ (§11.4–11.6) — ช่องของคำถามใน QuizQuestion จะเพิ่มตอนนั้น
 *
 * สิทธิ์ตรวจที่ backend: ผู้ดูแลระบบดูได้อย่างเดียว (403 quiz_read_only) ; วิชาที่ปิดแล้ว 409 course_closed ;
 * มีผู้เรียนทำแล้ว → แก้ได้เฉพาะชื่อ / คำอธิบาย / ช่วงเวลา (409 quiz_locked)
 */
import { apiFetch } from './client'

/** แบบทดสอบ 1 ชุด + สรุปสำหรับแท็บแบบทดสอบ (`quiz_summary` ใน docs/api.md §11.2) */
export type QuizSummary = {
  id: number
  title: string
  /** Markdown ; ว่างได้ */
  description: string
  /** บทที่แสดงท้ายบทเรียน ; null = ไม่แสดงท้ายบท (สวิตช์ปิด) */
  module: number | null
  module_title: string | null
  /** นาที ; null = ไม่จับเวลา */
  time_limit_minutes: number | null
  /** null = ไม่จำกัดจำนวนครั้ง */
  max_attempts: number | null
  /** เวลาแบบ ISO (UTC) ; null = เปิดทันทีที่เผยแพร่ / ไม่มีวันปิด */
  available_from: string | null
  available_until: string | null
  shuffle_questions: boolean
  shuffle_choices: boolean
  show_question_results: boolean
  is_published: boolean
  /** เวลาที่เผยแพร่ครั้งแรก — มีค่า = เคยเผยแพร่แล้ว (ยกเลิกเผยแพร่แล้วก็ยังคงไว้) */
  published_at: string | null
  question_count: number
  /** คะแนนเต็ม — ข้อความทศนิยม 2 ตำแหน่ง เช่น "10.00" */
  total_points: string
  /** จำนวนผู้เรียนที่เริ่มทำแล้ว (นับคน) */
  student_count: number
  /** มีผู้เรียนทำแล้ว → ตั้งค่าส่วนใหญ่ + คำถามแก้ไม่ได้ */
  is_locked: boolean
  /** ไม่เคยเผยแพร่ → ลบได้ */
  can_delete: boolean
  created_at: string
  updated_at: string
}

/** คำถาม 1 ข้อ (เฉพาะช่องที่ขั้น 5.5 ก1 ใช้ — ช่องตัวเลือก / คู่ / สื่อเพิ่มในขั้น 5.5 ก2) */
export type QuizQuestion = {
  id: number
  question_type: 'mcq' | 'true_false' | 'matching' | 'dropdown' | 'short_answer'
  text: string
  order: number
  points: string
}

/** แบบทดสอบ + คำถามทุกข้อ (`quiz_detail`) */
export type QuizDetail = QuizSummary & { questions: QuizQuestion[] }

/** ช่องตั้งค่าที่ส่งตอนสร้าง / แก้ (แก้ส่งเฉพาะช่องที่เปลี่ยน) — ไม่ส่ง = ค่าเริ่มต้นของ backend */
export type QuizInput = Partial<{
  title: string
  description: string
  module: number | null
  time_limit_minutes: number | null
  max_attempts: number | null
  available_from: string | null
  available_until: string | null
  shuffle_questions: boolean
  shuffle_choices: boolean
  show_question_results: boolean
}>

/** ปุ่มเผยแพร่ / ยกเลิกเผยแพร่ — ส่วนต่อท้ายที่อยู่ */
export type QuizAction = 'publish' | 'unpublish'

const quizzesPath = (courseId: number) => `/courses/${courseId}/quizzes/`

/** แบบทดสอบทุกสถานะของวิชา ตามลำดับที่สร้าง (ผู้สอนเจ้าของ / ผู้ดูแลระบบ) */
export function fetchQuizzes(courseId: number): Promise<QuizSummary[]> {
  return apiFetch<QuizSummary[]>(quizzesPath(courseId))
}

/** แบบทดสอบ 1 ชุด + คำถาม (มีคำตอบที่ถูก) */
export function fetchQuiz(courseId: number, quizId: number): Promise<QuizDetail> {
  return apiFetch<QuizDetail>(`${quizzesPath(courseId)}${quizId}/`)
}

/**
 * สร้างแบบทดสอบ (ยังไม่เผยแพร่)
 * @throws ApiError validation_error (title / module) / quiz_read_only / course_closed
 */
export function createQuiz(courseId: number, data: QuizInput & { title: string }): Promise<QuizDetail> {
  return apiFetch<QuizDetail>(quizzesPath(courseId), { method: 'POST', body: data })
}

/**
 * แก้ตั้งค่า (ส่งเฉพาะช่องที่เปลี่ยน)
 * @throws ApiError validation_error (เช่น available_until: quiz_range_invalid) / quiz_locked / course_closed
 */
export function updateQuiz(courseId: number, quizId: number, data: QuizInput): Promise<QuizDetail> {
  return apiFetch<QuizDetail>(`${quizzesPath(courseId)}${quizId}/`, { method: 'PATCH', body: data })
}

/**
 * เผยแพร่ / ยกเลิกเผยแพร่
 * @throws ApiError quiz_has_no_questions / quiz_no_points (เผยแพร่) / quiz_read_only / course_closed
 */
export function runQuizAction(courseId: number, quizId: number, action: QuizAction): Promise<QuizDetail> {
  return apiFetch<QuizDetail>(`${quizzesPath(courseId)}${quizId}/${action}/`, { method: 'POST' })
}

/**
 * ลบแบบทดสอบที่ไม่เคยเผยแพร่ (คำถาม / สื่อ / ไฟล์หายตาม)
 * @throws ApiError quiz_was_published / quiz_read_only / course_closed
 */
export function deleteQuiz(courseId: number, quizId: number): Promise<void> {
  return apiFetch<void>(`${quizzesPath(courseId)}${quizId}/`, { method: 'DELETE' })
}
