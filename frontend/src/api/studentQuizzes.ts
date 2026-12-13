/**
 * ฟังก์ชันเรียก API แบบทดสอบฝั่งผู้เรียน (backend: docs/api.md §12 — ก้อน 5, UC-16)
 *
 * ขั้น 5.6 ก: รายการแบบทดสอบของวิชา (แท็บแบบทดสอบ + ท้ายบทเรียน) / หน้าก่อนเริ่ม (+ การทำที่ผ่านมา)
 * ขั้น 5.6 ข: เริ่มทำ / ดูการทำ / บันทึกคำตอบ / ส่ง (จะเพิ่มในไฟล์นี้)
 *
 * ที่อยู่ `GET quizzes/` เป็นที่อยู่เดียวกับผู้สอน — backend ส่งฉบับผู้เรียนให้ตามบทบาท (แบบหน้าบทเรียนก้อน 4)
 * จึงแยกไฟล์จาก api/quizzes.ts (ฉบับผู้สอน) เพราะรูปแบบข้อมูลคนละแบบ — ฉบับนี้**ไม่มีเฉลยเด็ดขาด** (ขถ1)
 * สิทธิ์ตรวจที่ backend: ต้องกำลังเรียนในวิชาที่เผยแพร่แล้ว ; ไม่ผ่าน = 404 เหมือนไม่มีแบบทดสอบ
 */
import { apiFetch } from './client'

/**
 * กลุ่มของแบบทดสอบสำหรับผู้เรียนคนนี้ (backend `state_for()` ใน assessments/attempt_services.py)
 * - in_progress = มีการทำค้างอยู่ (มาก่อนเสมอ แม้เลยเวลาปิดแล้ว — ทำต่อ / ส่งได้)
 * - available = เริ่มทำได้ ; not_yet_open = ยังไม่ถึงเวลาเปิด
 * - done = ทำครบจำนวนครั้งแล้ว ; closed = เลยเวลาปิด / วิชาปิด / ผู้สอนยกเลิกเผยแพร่
 */
export type StudentQuizState = 'in_progress' | 'available' | 'not_yet_open' | 'done' | 'closed'

/** แบบทดสอบ 1 ชุดฉบับผู้เรียน (`student_quiz` ใน docs/api.md §12.3) — ไม่มีโจทย์ */
export type StudentQuiz = {
  id: number
  title: string
  /** Markdown ; ว่างได้ */
  description: string
  /** บทที่แสดงท้ายบทเรียน ; null = ไม่อยู่ท้ายบทใด */
  module: number | null
  module_title: string | null
  /** นาที ; null = ไม่จับเวลา */
  time_limit_minutes: number | null
  /** null = ไม่จำกัดจำนวนครั้ง */
  max_attempts: number | null
  /** เวลาแบบ ISO (UTC) ; null = เปิดตั้งแต่เผยแพร่ / ไม่มีวันปิด */
  available_from: string | null
  available_until: string | null
  show_question_results: boolean
  question_count: number
  /** คะแนนเต็ม — ข้อความทศนิยม 2 ตำแหน่ง เช่น "10.00" */
  total_points: string
  state: StudentQuizState
  /** ทำไปแล้วกี่ครั้ง (รวมครั้งที่ค้างอยู่) */
  attempt_count: number
  /** ยังทำได้อีกกี่ครั้ง ; null = ไม่จำกัด */
  attempts_left: number | null
  /** คะแนนที่นับ = ครั้งที่ได้สูงสุด (block-5.md "ทำได้หลายครั้ง") ; ยังไม่มีครั้งที่ตรวจแล้ว = null */
  best_score: string | null
  /** id การทำที่ค้างอยู่ (ปุ่ม "ทำต่อ") ; ไม่มี = null */
  in_progress_attempt: number | null
}

/** สถานะของการทำ 1 ครั้ง — ส่งเอง / ระบบส่งให้เมื่อหมดเวลา (ปิดแบบ lazy ตอนมีคำขอ) */
export type AttemptStatus = 'in_progress' | 'submitted' | 'auto_submitted'

/** การทำ 1 ครั้งแบบย่อ (`attempt_summary` ใน docs/api.md §12.3) */
export type AttemptSummary = {
  id: number
  attempt_number: number
  status: AttemptStatus
  started_at: string
  /** เวลาที่ต้องส่ง (ล็อกตอนเริ่ม) ; null = ไม่มีกำหนด */
  due_at: string | null
  submitted_at: string | null
  /** คะแนน — null จนกว่าตรวจเสร็จ (ดูว่าตรวจแล้วจาก graded_at — คฒ1) */
  score: string | null
  graded_at: string | null
}

/** หน้าก่อนเริ่ม: แบบทดสอบ + การทำที่ผ่านมา (ครั้งล่าสุดก่อน) */
export type StudentQuizDetail = StudentQuiz & { attempts: AttemptSummary[] }

const quizzesPath = (courseId: number) => `/courses/${courseId}/quizzes/`

/** แบบทดสอบที่ผู้เรียนเห็นทั้งหมดของวิชา (เผยแพร่อยู่ หรือเคยทำแล้ว) เรียงตามที่สร้าง */
export function fetchStudentQuizzes(courseId: number): Promise<StudentQuiz[]> {
  return apiFetch<StudentQuiz[]>(quizzesPath(courseId))
}

/** แบบทดสอบ 1 ชุด + การทำที่ผ่านมาของฉัน (หน้าก่อนเริ่ม) — ไม่มีโจทย์ */
export function fetchStudentQuiz(courseId: number, quizId: number): Promise<StudentQuizDetail> {
  return apiFetch<StudentQuizDetail>(`${quizzesPath(courseId)}${quizId}/`)
}
