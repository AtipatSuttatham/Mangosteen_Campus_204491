/**
 * ฟังก์ชันเรียก API แบบทดสอบฝั่งผู้สอน (backend: docs/api.md §11 — ก้อน 5)
 *
 * ขั้น 5.5 ก1: แท็บแบบทดสอบ (รายการ) + สร้าง / ตั้งค่า / เผยแพร่ / ยกเลิกเผยแพร่ / ลบ
 * ขั้น 5.5 ก2: คำถาม — เพิ่ม / บันทึกทั้งข้อ / ลบ / เลื่อน (§11.4) แบบข้อความล้วน
 * ขั้น 5.5 ก3 (ถัดไป): รูปของตัวเลือก (multipart — §11.5) + สื่อประกอบโจทย์ (§11.6)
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

/** ชนิดคำถาม — สร้างได้ตอนนี้: mcq / true_false / matching ; dropdown / short_answer รอก้อน 5 ส่วนที่ 2 (คซ1) */
export type QuestionType = 'mcq' | 'true_false' | 'matching' | 'dropdown' | 'short_answer'

/** ตัวเลือก 1 ตัว (ปรนัย / ถูก-ผิด) — `is_correct` มีเฉพาะฉบับผู้สอน */
export type QuizChoice = {
  id: number
  /** ช่องที่ของข้อเติมคำ ; ชนิดอื่น = null */
  blank_no: number | null
  text: string
  /** ลิงก์รูปชั่วคราว ; ไม่มีรูป = null */
  image_link: string | null
  image_alt: string
  is_correct: boolean
  order: number
}

/** คู่ 1 คู่ของข้อจับคู่ (ตัวแก้ทำในขั้น 5.5 ข — ตอนนี้ใช้แค่แสดง / ไม่ทำให้ข้อมูลหาย) */
export type QuizPair = {
  id: number
  left_text: string
  left_image_link: string | null
  left_image_alt: string
  right_text: string
  is_distractor: boolean
  order: number
}

/** สื่อประกอบโจทย์ (ตัวจัดการทำในขั้น 5.5 ก3) */
export type QuizMedia = {
  id: number
  media_type: 'image' | 'video' | 'youtube'
  order: number
  file_link: string | null
  file_name: string
  file_size: number | null
  mime_type: string
  external_url: string
  youtube_id: string | null
  alt_text: string
}

/** คำถาม 1 ข้อ (`question` ใน docs/api.md §11.2) */
export type QuizQuestion = {
  id: number
  question_type: QuestionType
  /** โจทย์ — Markdown */
  text: string
  /** ลำดับข้อ เริ่มที่ 1 */
  order: number
  /** คะแนน — ข้อความทศนิยม 2 ตำแหน่ง ; "0.00" = ข้อไม่คิดคะแนน (คฏ2) */
  points: string
  media: QuizMedia[]
  choices: QuizChoice[]
  pairs: QuizPair[]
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

/* ───────────── คำถาม (§11.4 — ขั้น 5.5 ก2) ───────────── */

/**
 * ตัวเลือกปรนัยที่ส่งตอนบันทึก — มี `id` = แก้แถวเดิม (รูปเดิมคงไว้) ; ไม่มี = เพิ่มใหม่ ;
 * แถวเดิมที่ไม่ได้ส่ง = ลบ (backend "บันทึกทั้งข้อ")
 */
export type ChoiceInput = { id?: number; text: string; is_correct: boolean; image_alt?: string }

/** ข้อมูลข้อที่ส่งตอนเพิ่ม / บันทึก (แก้ไม่ต้องส่ง question_type — ชนิดเปลี่ยนไม่ได้) */
export type QuestionInput =
  | { question_type?: 'mcq'; text: string; points: string; choices: ChoiceInput[] }
  | { question_type?: 'true_false'; text: string; points: string; answer: boolean }

/**
 * เพิ่มคำถามต่อท้ายแบบทดสอบ
 * @throws ApiError validation_error (text / points / choices / choices.N.text / answer) / quiz_locked /
 *   quiz_read_only / course_closed
 */
export function createQuestion(courseId: number, quizId: number, data: QuestionInput): Promise<QuizQuestion> {
  return apiFetch<QuizQuestion>(`${quizzesPath(courseId)}${quizId}/questions/`, {
    method: 'POST',
    body: data,
  })
}

/** บันทึกทั้งข้อ (PUT — ตัวเลือกที่ไม่ได้ส่งถูกลบ) ; error เหมือนตอนเพิ่ม */
export function updateQuestion(
  courseId: number,
  questionId: number,
  data: QuestionInput,
): Promise<QuizQuestion> {
  return apiFetch<QuizQuestion>(`/courses/${courseId}/questions/${questionId}/`, {
    method: 'PUT',
    body: data,
  })
}

/** ลบคำถาม (ข้อที่เหลือเรียงเลขใหม่) @throws ApiError quiz_locked / quiz_read_only / course_closed */
export function deleteQuestion(courseId: number, questionId: number): Promise<void> {
  return apiFetch<void>(`/courses/${courseId}/questions/${questionId}/`, { method: 'DELETE' })
}

/** เลื่อนคำถามขึ้น / ลง 1 ตำแหน่ง @throws ApiError quiz_locked / quiz_read_only / course_closed */
export function moveQuestion(
  courseId: number,
  questionId: number,
  direction: 'up' | 'down',
): Promise<QuizQuestion> {
  return apiFetch<QuizQuestion>(`/courses/${courseId}/questions/${questionId}/move/`, {
    method: 'POST',
    body: { direction },
  })
}
