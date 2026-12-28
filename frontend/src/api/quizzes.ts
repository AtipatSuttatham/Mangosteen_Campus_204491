/**
 * ฟังก์ชันเรียก API แบบทดสอบฝั่งผู้สอน (backend: docs/api.md §11 — ก้อน 5)
 *
 * ขั้น 5.5 ก1: แท็บแบบทดสอบ (รายการ) + สร้าง / ตั้งค่า / เผยแพร่ / ยกเลิกเผยแพร่ / ลบ
 * ขั้น 5.5 ก2: คำถาม — เพิ่ม / บันทึกทั้งข้อ / ลบ / เลื่อน (§11.4) แบบข้อความล้วน
 * ขั้น 5.5 ก3: รูปของตัวเลือก (multipart — §11.5) + สื่อประกอบโจทย์ (§11.6 — คธ1 / คท3)
 *
 * สิทธิ์ตรวจที่ backend: ผู้ดูแลระบบดูได้อย่างเดียว (403 quiz_read_only) ; วิชาที่ปิดแล้ว 409 course_closed ;
 * มีผู้เรียนทำแล้ว → แก้ได้เฉพาะชื่อ / คำอธิบาย / ช่วงเวลา (409 quiz_locked)
 */
import { apiFetch } from './client'
import { uploadWithProgress, type UploadOptions } from './upload'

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
  /** ไม่ได้เผยแพร่อยู่และไม่มีใครเริ่มทำ → ลบได้ (แม้เคยเผยแพร่) */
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

/** คู่ 1 คู่ของข้อจับคู่ — `is_distractor` = ตัวเลือกหลอก (ฝั่งขวาที่ไม่มีคู่ ฝั่งซ้ายว่าง) */
export type QuizPair = {
  id: number
  left_text: string
  left_image_link: string | null
  left_image_alt: string
  right_text: string
  is_distractor: boolean
  order: number
}

/** สื่อประกอบโจทย์ 1 ชิ้น (`media` ใน docs/api.md §11.6) — ข้อละไม่เกิน 3 ชิ้น */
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

const quizzesPath = (courseId: string) => `/courses/${courseId}/quizzes/`

/** แบบทดสอบทุกสถานะของวิชา ตามลำดับที่สร้าง (ผู้สอนเจ้าของ / ผู้ดูแลระบบ) */
export function fetchQuizzes(courseId: string): Promise<QuizSummary[]> {
  return apiFetch<QuizSummary[]>(quizzesPath(courseId))
}

/** แบบทดสอบ 1 ชุด + คำถาม (มีคำตอบที่ถูก) */
export function fetchQuiz(courseId: string, quizId: number): Promise<QuizDetail> {
  return apiFetch<QuizDetail>(`${quizzesPath(courseId)}${quizId}/`)
}

/**
 * สร้างแบบทดสอบ (ยังไม่เผยแพร่)
 * @throws ApiError validation_error (title / module) / quiz_read_only / course_closed
 */
export function createQuiz(courseId: string, data: QuizInput & { title: string }): Promise<QuizDetail> {
  return apiFetch<QuizDetail>(quizzesPath(courseId), { method: 'POST', body: data })
}

/**
 * แก้ตั้งค่า (ส่งเฉพาะช่องที่เปลี่ยน)
 * @throws ApiError validation_error (เช่น available_until: quiz_range_invalid) / quiz_locked / course_closed
 */
export function updateQuiz(courseId: string, quizId: number, data: QuizInput): Promise<QuizDetail> {
  return apiFetch<QuizDetail>(`${quizzesPath(courseId)}${quizId}/`, { method: 'PATCH', body: data })
}

/**
 * เผยแพร่ / ยกเลิกเผยแพร่
 * @throws ApiError quiz_has_no_questions / quiz_no_points (เผยแพร่) / quiz_read_only / course_closed
 */
export function runQuizAction(courseId: string, quizId: number, action: QuizAction): Promise<QuizDetail> {
  return apiFetch<QuizDetail>(`${quizzesPath(courseId)}${quizId}/${action}/`, { method: 'POST' })
}

/**
 * ลบแบบทดสอบที่ไม่ได้เผยแพร่อยู่และไม่มีใครเริ่มทำ (คำถาม / สื่อ / ไฟล์หายตาม)
 * @throws ApiError quiz_is_published / quiz_has_attempts / quiz_read_only / course_closed
 */
export function deleteQuiz(courseId: string, quizId: number): Promise<void> {
  return apiFetch<void>(`${quizzesPath(courseId)}${quizId}/`, { method: 'DELETE' })
}

/* ───────────── คำถาม (§11.4 — ขั้น 5.5 ก2) ───────────── */

/**
 * ตัวเลือกปรนัยที่ส่งตอนบันทึก — มี `id` = แก้แถวเดิม (รูปเดิมคงไว้) ; ไม่มี = เพิ่มใหม่ ;
 * แถวเดิมที่ไม่ได้ส่ง = ลบ (backend "บันทึกทั้งข้อ")
 * รูป: รูปใหม่ส่งเป็นไฟล์ choice_image_<ลำดับแถว> แยกต่างหาก (ดู QuestionImages) ;
 * `remove_image: true` = เอารูปเดิมออก (docs/api.md §11.5)
 */
export type ChoiceInput = {
  id?: number
  text: string
  is_correct: boolean
  image_alt?: string
  remove_image?: boolean
}

/**
 * คู่ / ตัวหลอกของข้อจับคู่ที่ส่งตอนบันทึก (ขั้น 5.5 ข) — กติกา id / ลบแถวเดิมเหมือน ChoiceInput ;
 * รูปฝั่งซ้ายใหม่ส่งเป็นไฟล์ pair_image_<ลำดับแถว> ; ตัวหลอก = is_distractor: true (ไม่มีฝั่งซ้าย / รูป)
 */
export type PairInput = {
  id?: number
  left_text: string
  left_image_alt?: string
  right_text: string
  is_distractor: boolean
  remove_image?: boolean
}

/** ข้อมูลข้อที่ส่งตอนเพิ่ม / บันทึก (แก้ไม่ต้องส่ง question_type — ชนิดเปลี่ยนไม่ได้) */
export type QuestionInput =
  | { question_type?: 'mcq'; text: string; points: string; choices: ChoiceInput[] }
  | { question_type?: 'true_false'; text: string; points: string; answer: boolean }
  | { question_type?: 'matching'; text: string; points: string; pairs: PairInput[] }

/**
 * รูปใหม่ของตัวเลือก / ฝั่งซ้ายของคู่ {ลำดับแถว (นับจาก 0): ไฟล์} — ส่งพร้อมการบันทึกข้อ (คธ1: ไม่ส่งทันทีที่เลือก
 * เพราะตัวเลือกที่มีแต่รูปต้องได้รูปในคำขอเดียวกับการบันทึก — ตารางบังคับ "ข้อความหรือรูป")
 */
export type QuestionImages = Map<number, File>

/**
 * ข้อมูลข้อ → body ของคำขอ: ไม่มีรูปใหม่ = JSON ตามเดิม ;
 * มีรูป = multipart (ช่อง data = JSON เป็นข้อความ + ไฟล์ — docs/api.md §11.5) ;
 * ชื่อช่องไฟล์ตามชนิดข้อ: ปรนัย choice_image_N / จับคู่ pair_image_N (N = ลำดับแถวใน choices / pairs)
 */
function questionBody(data: QuestionInput, images?: QuestionImages): QuestionInput | FormData {
  if (!images || images.size === 0) return data
  const form = new FormData()
  form.append('data', JSON.stringify(data))
  const prefix = 'pairs' in data ? 'pair_image_' : 'choice_image_'
  for (const [index, file] of images) form.append(`${prefix}${index}`, file)
  return form
}

/**
 * เพิ่มคำถามต่อท้ายแบบทดสอบ
 * @throws ApiError validation_error (text / points / choices / choices.N.text / answer / pairs / pairs.N.*) /
 *   quiz_locked / quiz_read_only / course_closed
 */
export function createQuestion(
  courseId: string,
  quizId: number,
  data: QuestionInput,
  images?: QuestionImages,
): Promise<QuizQuestion> {
  return apiFetch<QuizQuestion>(`${quizzesPath(courseId)}${quizId}/questions/`, {
    method: 'POST',
    body: questionBody(data, images),
  })
}

/**
 * บันทึกทั้งข้อ (PUT — ตัวเลือกที่ไม่ได้ส่งถูกลบ) ; error เหมือนตอนเพิ่ม
 * + รูป: quiz_image_type_not_allowed / content_file_*
 */
export function updateQuestion(
  courseId: string,
  questionId: number,
  data: QuestionInput,
  images?: QuestionImages,
): Promise<QuizQuestion> {
  return apiFetch<QuizQuestion>(`/courses/${courseId}/questions/${questionId}/`, {
    method: 'PUT',
    body: questionBody(data, images),
  })
}

/** ลบคำถาม (ข้อที่เหลือเรียงเลขใหม่) @throws ApiError quiz_locked / quiz_read_only / course_closed */
export function deleteQuestion(courseId: string, questionId: number): Promise<void> {
  return apiFetch<void>(`/courses/${courseId}/questions/${questionId}/`, { method: 'DELETE' })
}

/** เลื่อนคำถามขึ้น / ลง 1 ตำแหน่ง @throws ApiError quiz_locked / quiz_read_only / course_closed */
export function moveQuestion(
  courseId: string,
  questionId: number,
  direction: 'up' | 'down',
): Promise<QuizQuestion> {
  return apiFetch<QuizQuestion>(`/courses/${courseId}/questions/${questionId}/move/`, {
    method: 'POST',
    body: { direction },
  })
}

/* ───────────── สื่อประกอบโจทย์ (§11.6 — ขั้น 5.5 ก3) ───────────── */

/**
 * อัปโหลดรูป / วิดีโอ 1 ไฟล์ต่อท้ายสื่อของข้อ — ส่งทันทีที่เลือกไฟล์ (คธ1) ผ่าน XHR ให้มีแถบความคืบหน้า
 * @throws ApiError quiz_media_type_not_allowed / content_file_* / quiz_media_limit (409 ครบ 3 ชิ้น) /
 *   quiz_locked / quiz_read_only / course_closed / file_upload_failed (503) ; UploadAbortedError เมื่อกดหยุด
 */
export function uploadQuestionMedia(
  courseId: string,
  questionId: number,
  file: File,
  options?: UploadOptions,
): Promise<QuizMedia> {
  const form = new FormData()
  form.append('file', file)
  return uploadWithProgress<QuizMedia>(`/courses/${courseId}/questions/${questionId}/media/`, form, options)
}

/** เพิ่มลิงก์ YouTube ต่อท้ายสื่อของข้อ @throws ApiError url: youtube_url_required / quiz_media_limit / … */
export function addQuestionYoutube(courseId: string, questionId: number, url: string): Promise<QuizMedia> {
  return apiFetch<QuizMedia>(`/courses/${courseId}/questions/${questionId}/media/`, {
    method: 'POST',
    body: { url },
  })
}

/** แก้คำอธิบายสื่อ (ไฟล์ / ลิงก์เปลี่ยนไม่ได้ — เอาออกแล้วเพิ่มใหม่) */
export function updateQuestionMedia(courseId: string, mediaId: number, altText: string): Promise<QuizMedia> {
  return apiFetch<QuizMedia>(`/courses/${courseId}/media/${mediaId}/`, {
    method: 'PATCH',
    body: { alt_text: altText },
  })
}

/** เอาสื่อออก (ไฟล์ถูกลบหลังบันทึกเสร็จ) */
export function deleteQuestionMedia(courseId: string, mediaId: number): Promise<void> {
  return apiFetch<void>(`/courses/${courseId}/media/${mediaId}/`, { method: 'DELETE' })
}

/** เลื่อนสื่อขึ้น / ลง 1 ตำแหน่ง */
export function moveQuestionMedia(
  courseId: string,
  mediaId: number,
  direction: 'up' | 'down',
): Promise<QuizMedia> {
  return apiFetch<QuizMedia>(`/courses/${courseId}/media/${mediaId}/move/`, {
    method: 'POST',
    body: { direction },
  })
}
