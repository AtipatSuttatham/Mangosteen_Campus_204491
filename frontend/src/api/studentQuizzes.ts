/**
 * ฟังก์ชันเรียก API แบบทดสอบฝั่งผู้เรียน (backend: docs/api.md §12 — ก้อน 5, UC-16)
 *
 * ขั้น 5.6 ก: รายการแบบทดสอบของวิชา (แท็บแบบทดสอบ + ท้ายบทเรียน) / หน้าก่อนเริ่ม (+ การทำที่ผ่านมา)
 * ขั้น 5.6 ข: เริ่มทำ / ดูการทำ (โจทย์ + คำตอบที่บันทึกแล้ว) / บันทึกคำตอบทีละข้อ / ส่ง
 *
 * ที่อยู่ `GET quizzes/` เป็นที่อยู่เดียวกับผู้สอน — backend ส่งฉบับผู้เรียนให้ตามบทบาท (แบบหน้าบทเรียนก้อน 4)
 * จึงแยกไฟล์จาก api/quizzes.ts (ฉบับผู้สอน) เพราะรูปแบบข้อมูลคนละแบบ — ฉบับนี้**ไม่มีเฉลยเด็ดขาด** (ขถ1)
 * สิทธิ์ตรวจที่ backend: ต้องกำลังเรียนในวิชาที่เผยแพร่แล้ว ; ไม่ผ่าน = 404 เหมือนไม่มีแบบทดสอบ
 */
import { apiFetch, apiFetchWithStatus } from './client'
import type { QuestionType, QuizMedia } from './quizzes'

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

// ---------- การทำแบบทดสอบ (ขั้น 5.6 ข) ----------

/** ตัวเลือก 1 ตัวของข้อปรนัย / ถูก-ผิด ฉบับผู้เรียน — ไม่มี is_correct */
export type AttemptChoice = { id: number; text: string; image_link: string | null; image_alt: string }

/** ฝั่งซ้ายของข้อจับคู่ 1 คู่ (เฉพาะคู่ปกติ — ตัวหลอกไม่มีฝั่งซ้าย) — ไม่มีคำตอบที่ถูก */
export type AttemptPair = {
  id: number
  left_text: string
  left_image_link: string | null
  left_image_alt: string
}

/** คำถาม 1 ข้อในการทำ — เรียงตามลำดับที่สุ่มไว้ตอนเริ่ม (คงที่ตลอดการทำครั้งนั้น — ขธ) */
export type AttemptQuestion = {
  id: number
  question_type: QuestionType
  /** โจทย์ — Markdown (ขบ1) */
  text: string
  /** คะแนน — ทศนิยม 2 ตำแหน่ง ; "0.00" = ข้อไม่คิดคะแนน (คฏ2) */
  points: string
  media: QuizMedia[]
  /** ปรนัย / ถูก-ผิด */
  choices: AttemptChoice[]
  /** จับคู่: ฝั่งซ้าย */
  pairs: AttemptPair[]
  /** จับคู่: ข้อความฝั่งขวาที่เลือกได้ (ไม่ซ้ำ รวมตัวหลอก สุ่มลำดับเสมอ — ขผ4) */
  options: string[]
}

/**
 * คำตอบ 1 ข้อ (`response` ใน docs/api.md §12.3)
 * - ปรนัย / ถูก-ผิด `{choice: id ตัวเลือก}` ; จับคู่ `{pairs: {"<id คู่>": "<ข้อความใน options>"}}` (ตอบบางคู่ได้)
 */
export type AnswerResponse = { choice?: number; pairs?: Record<string, string> }

/** ผลของข้อ: ถูก / ผิด / ถูกบางส่วน (จับคู่ถูกบางคู่) / ไม่ได้ตอบ */
export type ResultKind = 'correct' | 'wrong' | 'partial' | 'unanswered'

/**
 * ผลรายข้อหลังส่ง (หน้าผล — ขั้น 5.7 ; docs/api.md §12.4) — **ไม่บอกคำตอบที่ถูก** (ขถ1)
 * - `pair_results` เฉพาะข้อจับคู่ที่ตอบแล้ว: `{"<id คู่ปกติ>": ที่ฉันเลือกถูกไหม}` (คู่ที่ไม่ได้เลือก = false) ; อื่น ๆ = null
 */
export type QuestionResult = {
  result: ResultKind
  points_awarded: string | null
  pair_results: Record<string, boolean> | null
}

/** การทำ 1 ครั้ง (`attempt` ใน docs/api.md §12.3) */
export type Attempt = AttemptSummary & {
  quiz: { id: number; title: string; time_limit_minutes: number | null; show_question_results: boolean }
  /** เวลาของเซิร์ฟเวอร์ตอนตอบ — หน้าเว็บนับถอยหลังจากผลต่างกับนาฬิกาเครื่อง (นาฬิกาเครื่องผู้เรียนอาจเพี้ยน) */
  server_now: string
  total_points: string
  /** ระหว่างทำ = ทุกข้อ ; ส่งแล้วและผู้สอนปิดสวิตช์ผลรายข้อ = [] */
  questions: AttemptQuestion[]
  /** คำตอบที่บันทึกแล้ว {"<id ข้อ>": response} */
  answers: Record<string, AnswerResponse>
  results: Record<string, QuestionResult>
}

const attemptsPath = (courseId: number) => `/courses/${courseId}/attempts/`

/**
 * เริ่มทำ → การทำครั้งใหม่ (created = true) หรือการทำที่ค้างอยู่ (false — กันเปิด 2 แท็บแล้วได้ 2 ครั้ง)
 * @throws ApiError 409 quiz_not_open / quiz_closed / quiz_no_attempts_left / quiz_empty
 */
export async function startAttempt(
  courseId: number,
  quizId: number,
): Promise<{ attempt: Attempt; created: boolean }> {
  const { data, status } = await apiFetchWithStatus<Attempt>(`${quizzesPath(courseId)}${quizId}/attempts/`, {
    method: 'POST',
  })
  return { attempt: data, created: status === 201 }
}

/** การทำ 1 ครั้ง (โจทย์ + คำตอบที่บันทึกแล้ว / ผลหลังส่ง) — เลยเวลาแล้ว backend ปิดให้ก่อนตอบ */
export function fetchAttempt(courseId: number, attemptId: number): Promise<Attempt> {
  return apiFetch<Attempt>(`${attemptsPath(courseId)}${attemptId}/`)
}

/**
 * บันทึกคำตอบ 1 ข้อ (เขียนทับ) ; null = ลบคำตอบ
 * @throws ApiError 409 quiz_time_over (หมดเวลา — backend ส่งให้แล้ว) / quiz_attempt_submitted (ส่งไปแล้ว)
 */
export function saveAnswer(
  courseId: number,
  attemptId: number,
  questionId: number,
  response: AnswerResponse | null,
): Promise<unknown> {
  return apiFetch(`${attemptsPath(courseId)}${attemptId}/answers/${questionId}/`, {
    method: 'PUT',
    body: { response },
  })
}

/** ส่งคำตอบ (ตรวจทันที — ขฝ1) ; เลยเวลาแล้ว = ส่งอัตโนมัติ ; ส่งซ้ำ = ผลเดิม */
export function submitAttempt(courseId: number, attemptId: number): Promise<Attempt> {
  return apiFetch<Attempt>(`${attemptsPath(courseId)}${attemptId}/submit/`, { method: 'POST' })
}
