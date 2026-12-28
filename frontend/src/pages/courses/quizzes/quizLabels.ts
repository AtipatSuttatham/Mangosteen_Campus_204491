/**
 * ข้อความสรุปของแบบทดสอบ 1 ชุด ที่ใช้ทั้งแถวในแท็บแบบทดสอบและหัวหน้าแบบทดสอบ (ขั้น 5.5 ก1)
 * เช่น "โครงสร้างควบคุม" (ชื่อบท) · "6 ข้อ 10 คะแนน" · "จับเวลา 20 นาที" · "ทำได้ 3 ครั้ง"
 * รวมไว้ที่เดียวเพื่อให้ 2 ที่พูดเหมือนกันเสมอ (ข้อความอยู่ใน th.ts กลุ่ม quizzes)
 * + ชื่อชนิดคำถาม / คะแนนรายข้อ ของแท็บคำถาม (ขั้น 5.5 ก2)
 * ฝั่งผู้เรียนใช้ sizeLabel / timeLabel / attemptsLabel ร่วมด้วย (ขั้น 5.6 ก — studentQuizzes/studentQuizLabels.ts)
 * จึงรับเฉพาะช่องที่ใช้ (Pick) ไม่ผูกกับชนิดข้อมูลฉบับผู้สอน
 */
import type { TFunction } from 'i18next'
import type { Module } from '../../../api/content'
import type { QuestionType, QuizSummary } from '../../../api/quizzes'

/**
 * คะแนนเต็มขั้นต่ำของแบบทดสอบที่เผยแพร่ (ผู้ใช้เลือก 2026-12-27 — block-5.md)
 * ต้องตรงกับ MIN_TOTAL_POINTS ใน backend/assessments/services.py (backend ตรวจซ้ำเสมอ) + ข้อความใน th.ts
 */
export const MIN_TOTAL_POINTS = 1

/**
 * คะแนนแบบอ่านง่าย: "10.00" → "10" ; "2.50" → "2.5" (backend ส่งทศนิยม 2 ตำแหน่งเสมอ)
 * ใช้ตัวเลขอารบิกแบบที่ทั้งระบบใช้ (toLocaleString th-TH ให้เลขอารบิก)
 */
export function formatPoints(points: string): string {
  return Number(points).toLocaleString('th-TH', { maximumFractionDigits: 2 })
}

/**
 * บทที่แบบทดสอบแสดงท้าย: ชื่อบทที่ผู้สอนตั้ง ; ไม่ผูกบท → "ไม่อยู่ในบทใด"
 * - ไม่ใส่ "บทที่ N" นำหน้า: N เป็นลำดับที่ระบบนับ ซ้อน / ขัดกับเลขในชื่อที่ผู้สอนตั้งได้
 *   เช่น "บทที่ 4 บทที่ 3" (ผู้ใช้เลือก 2026-12-29 — block-4.md "คำเรียกบท") ; แท็บเนื้อหายังมีเลข
 * - ใช้ชื่อจากรายการบทก่อน (ใหม่กว่า ถ้าเพิ่งเปลี่ยนชื่อบท) ; รายการยังไม่โหลด → ชื่อที่มากับแบบทดสอบ
 */
export function moduleLabel(t: TFunction, quiz: QuizSummary, modules: Module[] | undefined): string {
  if (quiz.module === null) return t('quizzes.noModule')
  return modules?.find((module) => module.id === quiz.module)?.title ?? quiz.module_title ?? ''
}

/** "6 ข้อ 10 คะแนน" (ยังไม่มีข้อ = "0 ข้อ" ตาม board "ยังไม่มีคำถาม") */
export function sizeLabel(t: TFunction, quiz: Pick<QuizSummary, 'question_count' | 'total_points'>): string {
  return quiz.question_count === 0
    ? t('quizzes.questionsOnly', { count: 0 })
    : t('quizzes.questionsPoints', { count: quiz.question_count, points: formatPoints(quiz.total_points) })
}

/** "จับเวลา 20 นาที" / "ไม่จับเวลา" */
export function timeLabel(t: TFunction, quiz: Pick<QuizSummary, 'time_limit_minutes'>): string {
  return quiz.time_limit_minutes === null
    ? t('quizzes.noTimeLimit')
    : t('quizzes.timeLimit', { minutes: quiz.time_limit_minutes })
}

/** "ทำได้ 3 ครั้ง" / "ทำได้ครั้งเดียว" / "ทำได้ไม่จำกัดครั้ง" */
export function attemptsLabel(t: TFunction, quiz: Pick<QuizSummary, 'max_attempts'>): string {
  if (quiz.max_attempts === null) return t('quizzes.attemptsUnlimited')
  if (quiz.max_attempts === 1) return t('quizzes.attemptsOnce')
  return t('quizzes.attempts', { count: quiz.max_attempts })
}

/** ชื่อชนิดคำถาม: "ปรนัย" / "ถูก/ผิด" / "จับคู่" / "เติมคำ" / "อัตนัยแบบสั้น" */
export function questionTypeName(t: TFunction, type: QuestionType): string {
  const keys = {
    mcq: 'quizzes.typeMcq',
    true_false: 'quizzes.typeTrueFalse',
    matching: 'quizzes.typeMatching',
    dropdown: 'quizzes.typeDropdown',
    short_answer: 'quizzes.typeShortAnswer',
  } as const
  return t(keys[type])
}

/** คะแนนของข้อ: "1 คะแนน" ; 0 = "ไม่คิดคะแนน" (ข้อฝึกหัด — คฏ2) */
export function questionPointsLabel(t: TFunction, points: string): string {
  return Number(points) === 0
    ? t('quizzes.noPoints')
    : t('quizzes.questionPoints', { points: formatPoints(points) })
}
