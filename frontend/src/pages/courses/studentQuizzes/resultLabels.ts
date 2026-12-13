/**
 * กติกาเล็ก ๆ ของหน้าผลการทำแบบทดสอบ (ขั้น 5.7 ก — ขอ1) — แยกจากหน้าจอเพื่อ test ได้ตรง ๆ
 *
 *   resultTone()        สีของข้อ: เขียว = ถูก ; แดง = ผิด **หรือไม่ได้ตอบ** ; ส้ม = ถูกบางส่วน
 *                       (ตาม board "ผลการทำ แสดงรายข้อ" — คำอธิบายสีเขียนว่า "ผิด หรือไม่ได้ตอบ")
 *   resultCounts()      "ถูก 3 ข้อ ผิด 1 ข้อ ถูกบางส่วน 1 ข้อ" ในรายการข้อ (ไม่ได้ตอบนับรวมกับผิด)
 *   pointsOf()          "1.5 / 2" ของข้อ
 *   minutesSpent()      "ใช้เวลา 14 นาที" (ส่งอัตโนมัติ: เวลาส่ง = เวลาที่ต้องส่ง — backend ตั้งไว้แล้ว)
 *   pairOutcome()       ผลของคู่ 1 คู่ในข้อจับคู่: ถูก / ผิด / ไม่ได้เลือก
 *
 * สำคัญ: หน้าผล **ไม่รู้และไม่แสดงคำตอบที่ถูก** (ขถ1 — กันส่งต่อเฉลย) — ทุกฟังก์ชันใช้แค่ "ที่ฉันตอบถูกไหม" จาก backend
 */
import type { AttemptQuestion, QuestionResult, ResultKind } from '../../../api/studentQuizzes'
import { formatPoints } from '../quizzes/quizLabels'

export type ResultTone = 'ok' | 'bad' | 'part'

export function resultTone(kind: ResultKind): ResultTone {
  if (kind === 'correct') return 'ok'
  if (kind === 'partial') return 'part'
  return 'bad'
}

export type ResultCounts = { correct: number; wrong: number; partial: number }

export function resultCounts(results: Record<string, QuestionResult>): ResultCounts {
  const counts: ResultCounts = { correct: 0, wrong: 0, partial: 0 }
  for (const { result } of Object.values(results)) {
    if (result === 'correct') counts.correct += 1
    else if (result === 'partial') counts.partial += 1
    else counts.wrong += 1
  }
  return counts
}

/** คะแนนของข้อ "ได้ / เต็ม" เช่น "1.5 / 2" ; ยังไม่มีคะแนน (ไม่ได้ตอบ) = 0 */
export function pointsOf(question: AttemptQuestion, result: QuestionResult | undefined): string {
  return `${formatPoints(result?.points_awarded ?? '0')} / ${formatPoints(question.points)}`
}

/** นาทีที่ใช้ทำ (ปัดเศษ) ; ไม่ถึง 1 นาที = 0 (หน้าจอบอก "ไม่ถึง 1 นาที") */
export function minutesSpent(startedAt: string, submittedAt: string): number {
  return Math.max(0, Math.round((Date.parse(submittedAt) - Date.parse(startedAt)) / 60000))
}

export type PairOutcome = 'ok' | 'bad' | 'empty'

/**
 * คู่ 1 คู่: ไม่ได้เลือก = empty (ไม่บอกว่าถูก / ผิด — ไม่มีอะไรให้ไฮไลต์) ; เลือกแล้วดูจาก pair_results
 * (คู่ที่ผิด **ไม่บอกว่าควรตอบอะไร** — ขอ1)
 */
export function pairOutcome(
  pairId: number,
  chosen: string | undefined,
  result: QuestionResult | undefined,
): PairOutcome {
  if (!chosen) return 'empty'
  return result?.pair_results?.[String(pairId)] ? 'ok' : 'bad'
}

/** จำนวนคู่ที่ถูก (ข้อความใต้ข้อจับคู่ "ถูก 2 จาก 3 คู่") */
export function pairsRight(result: QuestionResult | undefined): number {
  return Object.values(result?.pair_results ?? {}).filter(Boolean).length
}
