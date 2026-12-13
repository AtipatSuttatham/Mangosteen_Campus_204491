/**
 * กติกาเล็ก ๆ ของหน้าทำแบบทดสอบ (ขั้น 5.6 ข) — แยกจากหน้าจอเพื่อ test ได้ตรง ๆ
 *
 *   answerState()      สถานะของข้อในรายการข้อ: ตอบแล้ว / ตอบยังไม่ครบ / ยังไม่ตอบ (ขฟ1)
 *   clockLevel()       สีของนาฬิกา: ปกติ / ส้ม (≤ 5 นาที) / แดง (< 1 นาที — board "เตือนเวลา") / หมดเวลา
 *   remainingText()    "12:05" / "1:05:30"
 *   matchingResponse() คำตอบข้อจับคู่หลังเลือก 1 คู่ (เลือก "เลือกคำตอบ" = ลบคู่นั้น ; ไม่เหลือสักคู่ = ลบคำตอบ)
 */
import type { AnswerResponse, AttemptQuestion } from '../../../api/studentQuizzes'

export type AnswerState = 'answered' | 'partial' | 'unanswered'

/** จำนวนคู่ที่เลือกแล้วของข้อจับคู่ */
export function pairedCount(question: AttemptQuestion, response: AnswerResponse | null | undefined): number {
  const pairs = response?.pairs ?? {}
  return question.pairs.filter((pair) => (pairs[String(pair.id)] ?? '') !== '').length
}

/**
 * สถานะของข้อ:
 * - ปรนัย / ถูก-ผิด: เลือกตัวเลือกแล้ว = ตอบแล้ว
 * - จับคู่: ครบทุกคู่ = ตอบแล้ว ; บางคู่ = ตอบยังไม่ครบ (กรอบประในรายการข้อ — ส่งได้ คู่ที่ว่างได้ 0)
 * - ชนิดที่หน้านี้ยังตอบไม่ได้ (เติมคำ / อัตนัย — ก้อน 5 ส่วนที่ 2) = ยังไม่ตอบ
 */
export function answerState(
  question: AttemptQuestion,
  response: AnswerResponse | null | undefined,
): AnswerState {
  switch (question.question_type) {
    case 'mcq':
    case 'true_false':
      return response?.choice != null ? 'answered' : 'unanswered'
    case 'matching': {
      const count = pairedCount(question, response)
      if (count === 0) return 'unanswered'
      return count >= question.pairs.length ? 'answered' : 'partial'
    }
    default:
      return 'unanswered'
  }
}

/** คำตอบข้อจับคู่หลังเลือก option ให้คู่ pairId ('' = ไม่เลือก) ; ไม่เหลือคู่ที่เลือก = null (ลบคำตอบ) */
export function matchingResponse(
  current: AnswerResponse | null | undefined,
  pairId: number,
  option: string,
): AnswerResponse | null {
  const pairs = { ...(current?.pairs ?? {}) }
  if (option === '') delete pairs[String(pairId)]
  else pairs[String(pairId)] = option
  return Object.keys(pairs).length > 0 ? { pairs } : null
}

/** เหลือเวลาไม่เกินนี้ → นาฬิกาสีส้ม (ให้รู้ตัวก่อนช่วงสุดท้าย) */
export const WARN_MS = 5 * 60 * 1000
/** เหลือเวลาน้อยกว่านี้ → นาฬิกาสีแดง + แถบเตือนใต้หัว (board "เตือนเวลา") */
export const URGENT_MS = 60 * 1000

export type ClockLevel = 'normal' | 'warn' | 'urgent' | 'over'

export function clockLevel(remainingMs: number): ClockLevel {
  if (remainingMs <= 0) return 'over'
  if (remainingMs < URGENT_MS) return 'urgent'
  if (remainingMs <= WARN_MS) return 'warn'
  return 'normal'
}

/**
 * เวลาที่เหลือแบบนาฬิกา: นาที:วินาที ("12:05") ; ตั้งแต่ 1 ชั่วโมง = ชั่วโมง:นาที:วินาที ("1:05:30")
 * ปัดเศษวินาทีขึ้น — เหลือ 0.4 วินาทียังขึ้น 00:01 (00:00 = หมดเวลาจริงแล้วเท่านั้น)
 */
export function remainingText(remainingMs: number): string {
  const total = Math.max(0, Math.ceil(remainingMs / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const two = (value: number) => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${two(minutes)}:${two(seconds)}`
}

/** นานกว่านี้แสดงเป็น "ส่งได้ถึง <วันเวลา>" แทนนาฬิกา (เช่น ไม่จับเวลาแต่มีวันปิดอีกหลายวัน) */
export const LONG_DEADLINE_MS = 24 * 60 * 60 * 1000
