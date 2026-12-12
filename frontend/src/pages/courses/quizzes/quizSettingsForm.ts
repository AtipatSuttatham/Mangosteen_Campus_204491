/**
 * ส่วนคำนวณของฟอร์มตั้งค่าแบบทดสอบ (ขั้น 5.5 ก1) — แยกจากหน้าตา (QuizSettingsTab.tsx) ให้ทดสอบได้ตรง ๆ
 *
 * - formFromQuiz: ค่าเริ่มต้นของฟอร์มจากแบบทดสอบ
 * - buildChanges: ตรวจฟอร์ม → { changes (เฉพาะช่องที่ต่างจากค่าเดิม), errors (รหัสข้อความใน th.ts ต่อช่อง) }
 *
 * แปลงค่าหน้าจอ ↔ ค่าของ API:
 *   สวิตช์ "แสดงท้ายบท" ปิด → module = null ;  สวิตช์ "จับเวลา" ปิด → time_limit_minutes = null
 *   ทำได้: ครั้งเดียว → max_attempts = 1 ; กำหนดจำนวน → 2–100 ; ไม่จำกัด → null
 * เพดานตรงกับ backend (assessments/serializers.py TIME_LIMIT_MAX_MINUTES / MAX_ATTEMPTS_MAX) — แก้ฝั่งหนึ่งต้องแก้อีกฝั่ง
 * ("กำหนดจำนวน" เริ่มที่ 2 เพราะ 1 ครั้งมีตัวเลือก "ครั้งเดียว" แยกอยู่แล้ว)
 */
import type { QuizDetail, QuizInput } from '../../../api/quizzes'
import type { DateTimeFieldResult } from '../../../components/ui'

export const TIME_LIMIT_MAX_MINUTES = 1440
export const MAX_ATTEMPTS_MAX = 100

export type AttemptsMode = 'once' | 'count' | 'unlimited'

export type QuizSettingsForm = {
  title: string
  description: string
  inModule: boolean
  /** รหัสบทที่เลือก ('' = ยังไม่เลือก) */
  module: string
  timed: boolean
  /** ข้อความในช่องเวลาทำ (นาที) */
  timeLimit: string
  attemptsMode: AttemptsMode
  /** ข้อความในช่องจำนวนครั้ง (ใช้เมื่อ attemptsMode = count) */
  attemptsCount: string
  availableFrom: DateTimeFieldResult
  availableUntil: DateTimeFieldResult
  shuffleQuestions: boolean
  shuffleChoices: boolean
  showResults: boolean
}

/** ช่องที่แสดงข้อความ error ได้ */
export type SettingsField =
  'title' | 'module' | 'timeLimit' | 'attemptsCount' | 'availableFrom' | 'availableUntil'

/** รหัสข้อความ error (กลุ่ม quizzes ใน th.ts) หรือข้อความที่แปลแล้วจาก backend */
export type SettingsErrors = Partial<Record<SettingsField, string>>

export function formFromQuiz(quiz: QuizDetail): QuizSettingsForm {
  return {
    title: quiz.title,
    description: quiz.description,
    inModule: quiz.module !== null,
    module: quiz.module === null ? '' : String(quiz.module),
    timed: quiz.time_limit_minutes !== null,
    timeLimit: quiz.time_limit_minutes === null ? '' : String(quiz.time_limit_minutes),
    attemptsMode: quiz.max_attempts === null ? 'unlimited' : quiz.max_attempts === 1 ? 'once' : 'count',
    attemptsCount: quiz.max_attempts !== null && quiz.max_attempts > 1 ? String(quiz.max_attempts) : '',
    availableFrom: { value: quiz.available_from, problem: null },
    availableUntil: { value: quiz.available_until, problem: null },
    shuffleQuestions: quiz.shuffle_questions,
    shuffleChoices: quiz.shuffle_choices,
    showResults: quiz.show_question_results,
  }
}

/** จำนวนเต็มในช่วง [min, max] จากข้อความ ; ไม่ใช่ = null */
function wholeNumber(text: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null
  const value = Number(text.trim())
  return value >= min && value <= max ? value : null
}

/** วันเวลาเดียวกันไหม (API ส่ง "…Z" / ฟอร์มสร้าง "….000Z" — เทียบเป็นเวลา ไม่เทียบข้อความ) */
function sameTime(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b
  return new Date(a).getTime() === new Date(b).getTime()
}

/**
 * ตรวจฟอร์ม + หาช่องที่เปลี่ยน
 * errors ว่าง = บันทึกได้ ; changes ว่าง = ไม่มีอะไรเปลี่ยน
 */
export function buildChanges(
  form: QuizSettingsForm,
  quiz: QuizDetail,
): { changes: QuizInput; errors: Record<SettingsField, string | undefined> } {
  const errors: Record<SettingsField, string | undefined> = {
    title: undefined,
    module: undefined,
    timeLimit: undefined,
    attemptsCount: undefined,
    availableFrom: undefined,
    availableUntil: undefined,
  }
  const title = form.title.trim()
  if (title === '') errors.title = 'required'

  const module = form.inModule ? (form.module === '' ? undefined : Number(form.module)) : null
  if (module === undefined) errors.module = 'quizzes.moduleRequired'

  const timeLimit = form.timed ? wholeNumber(form.timeLimit, 1, TIME_LIMIT_MAX_MINUTES) : null
  if (form.timed && timeLimit === null) errors.timeLimit = 'quizzes.timeLimitInvalid'

  let maxAttempts: number | null = null
  if (form.attemptsMode === 'once') maxAttempts = 1
  if (form.attemptsMode === 'count') {
    maxAttempts = wholeNumber(form.attemptsCount, 2, MAX_ATTEMPTS_MAX)
    if (maxAttempts === null) errors.attemptsCount = 'quizzes.attemptsInvalid'
  }

  for (const field of ['availableFrom', 'availableUntil'] as const) {
    const problem = form[field].problem
    if (problem) errors[field] = problem === 'incomplete' ? 'quizzes.dateIncomplete' : 'quizzes.dateInvalid'
  }

  const changes: QuizInput = {}
  if (title !== quiz.title) changes.title = title
  if (form.description !== quiz.description) changes.description = form.description
  if (module !== undefined && module !== quiz.module) changes.module = module
  if (!(form.timed && timeLimit === null) && timeLimit !== quiz.time_limit_minutes)
    changes.time_limit_minutes = timeLimit
  if (!(form.attemptsMode === 'count' && maxAttempts === null) && maxAttempts !== quiz.max_attempts)
    changes.max_attempts = maxAttempts
  if (!form.availableFrom.problem && !sameTime(form.availableFrom.value, quiz.available_from))
    changes.available_from = form.availableFrom.value
  if (!form.availableUntil.problem && !sameTime(form.availableUntil.value, quiz.available_until))
    changes.available_until = form.availableUntil.value
  if (form.shuffleQuestions !== quiz.shuffle_questions) changes.shuffle_questions = form.shuffleQuestions
  if (form.shuffleChoices !== quiz.shuffle_choices) changes.shuffle_choices = form.shuffleChoices
  if (form.showResults !== quiz.show_question_results) changes.show_question_results = form.showResults
  return { changes, errors }
}

/** ฟอร์มต่างจากค่าที่บันทึกไว้ไหม (มีช่องเปลี่ยน หรือมีช่องที่กรอกค้างไม่ครบ) — ใช้เปิดปุ่มบันทึก + ถามก่อนออกจากหน้า */
export function isDirty(form: QuizSettingsForm, quiz: QuizDetail): boolean {
  const { changes, errors } = buildChanges(form, quiz)
  return Object.keys(changes).length > 0 || Object.values(errors).some(Boolean)
}
