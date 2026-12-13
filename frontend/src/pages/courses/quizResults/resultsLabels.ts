/**
 * กติกาของแท็บ "ผลการทำ" และหน้า "ดู" ฝั่งผู้สอน (ขั้น 5.7 ข) — ฟังก์ชันล้วน ไม่แตะหน้าจอ (มี test)
 * ใช้คู่กับ api/quizResults.ts ; การทำ 1 ครั้งใช้รูปแบบเดียวกับผลของผู้เรียน (api/studentQuizzes.ts)
 */
import type { AnswerKey } from '../../../api/quizResults'
import type {
  AnswerResponse,
  AttemptSummary,
  AttemptChoice,
  AttemptPair,
  AttemptQuestion,
  QuestionResult,
} from '../../../api/studentQuizzes'
import { countedAttemptId } from '../studentQuizzes/studentQuizLabels'

/**
 * เหลือเวลากี่นาที (ปัดขึ้น — เหลือ 30 วินาทีบอก "เหลือ 1 นาที" ไม่ใช่ 0) จากเวลาเซิร์ฟเวอร์ ไม่ใช่นาฬิกาเครื่อง
 * เลยเวลาแล้ว (backend ยังไม่ทันปิดในคำขอนี้) = 0
 */
export function minutesLeft(dueAt: string, serverNow: string): number {
  const ms = new Date(dueAt).getTime() - new Date(serverNow).getTime()
  return Math.max(0, Math.ceil(ms / 60_000))
}

/**
 * หน้า "ดู" เปิดครั้งไหน: ที่ขอในที่อยู่ (?attempt=) ถ้าเป็นครั้งที่ส่งแล้วของคนนี้ → ครั้งที่นับ (คะแนนสูงสุด)
 * → ครั้งที่ส่งล่าสุด → ไม่มี (มีแต่ครั้งที่กำลังทำ — ดูไม่ได้ คฟ1)
 * รายการเรียงครั้งล่าสุดก่อน (ตามที่ backend ส่ง) ; ครั้งที่กำลังทำไม่ถูกเลือกเด็ดขาด
 */
export function pickAttempt(attempts: AttemptSummary[], requested: number | null): number | null {
  const submitted = attempts.filter((attempt) => attempt.status !== 'in_progress')
  if (requested !== null && submitted.some((attempt) => attempt.id === requested)) return requested
  return countedAttemptId(attempts) ?? submitted[0]?.id ?? null
}

/** ชื่อเต็มของผู้เรียน */
export function studentName(student: { first_name: string; last_name: string }): string {
  return `${student.first_name} ${student.last_name}`.trim()
}

/** คำตอบของข้อปรนัย / ถูก-ผิด: ตัวที่เลือก (null = ไม่ได้ตอบ) + ถูกไหม + เฉลย */
export type ChoiceAnswer = {
  kind: 'choice'
  mine: AttemptChoice | null
  ok: boolean
  correct: AttemptChoice[]
}

/** 1 คู่ของข้อจับคู่: ฝั่งซ้าย + ที่ผู้เรียนเลือก (null = ไม่ได้เลือก) + ถูกไหม + ฝั่งขวาที่ถูก */
export type PairAnswer = { pair: AttemptPair; chosen: string | null; ok: boolean; right: string }

export type MatchingAnswer = { kind: 'matching'; pairs: PairAnswer[] }

/** ชนิดข้อที่ยังไม่มีในระบบ (เติมคำ / อัตนัย — ก้อน 5 ส่วนที่ 2) */
export type OtherAnswer = { kind: 'other' }

export type AnswerView = ChoiceAnswer | MatchingAnswer | OtherAnswer

/**
 * รวมโจทย์ + คำตอบของผู้เรียน + ผล + เฉลย เป็นสิ่งที่หน้า "ดู" แสดงต่อข้อ
 * ถูก / ผิดของคู่ใช้ pair_results จาก backend (ค่าที่ตรวจไว้ตอนส่ง — ไม่เทียบข้อความเองฝั่งหน้าเว็บ
 * เพราะ backend ตัดช่องว่างหัวท้ายก่อนเทียบ ; คิดซ้ำที่นี่อาจได้ผลไม่ตรงกับคะแนนจริง)
 */
export function describeAnswer(
  question: AttemptQuestion,
  response: AnswerResponse | undefined,
  result: QuestionResult | undefined,
  key: AnswerKey | undefined,
): AnswerView {
  if (question.question_type === 'mcq' || question.question_type === 'true_false') {
    const correctIds = new Set(key?.choices ?? [])
    const mine = question.choices.find((choice) => choice.id === response?.choice) ?? null
    return {
      kind: 'choice',
      mine,
      ok: mine !== null && correctIds.has(mine.id),
      correct: question.choices.filter((choice) => correctIds.has(choice.id)),
    }
  }
  if (question.question_type === 'matching') {
    return {
      kind: 'matching',
      pairs: question.pairs.map((pair) => {
        const id = String(pair.id)
        return {
          pair,
          chosen: response?.pairs?.[id] ?? null,
          ok: result?.pair_results?.[id] ?? false,
          right: key?.pairs?.[id] ?? '',
        }
      }),
    }
  }
  return { kind: 'other' }
}

/** ข้อความแทนตัวเลือก: ข้อความ → คำอธิบายรูป → "ตัวเลือกที่ N" (ตัวเลือกเป็นรูปที่ไม่มีคำอธิบาย) */
export function choiceText(
  question: AttemptQuestion,
  choice: AttemptChoice,
  fallback: (n: number) => string,
): string {
  if (choice.text.trim()) return choice.text
  if (choice.image_alt.trim()) return choice.image_alt
  return fallback(question.choices.findIndex((item) => item.id === choice.id) + 1)
}

/** ข้อความแทนฝั่งซ้ายของคู่: ข้อความ → คำอธิบายรูป → "คู่ที่ N" */
export function pairText(
  question: AttemptQuestion,
  pair: AttemptPair,
  fallback: (n: number) => string,
): string {
  if (pair.left_text.trim()) return pair.left_text
  if (pair.left_image_alt.trim()) return pair.left_image_alt
  return fallback(question.pairs.findIndex((item) => item.id === pair.id) + 1)
}
