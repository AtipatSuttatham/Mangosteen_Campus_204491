/**
 * ข้อความ + การแบ่งกลุ่มของแบบทดสอบฝั่งผู้เรียน (ขั้น 5.6 ก) — ใช้ทั้งแถวในแท็บแบบทดสอบ, ท้ายบทเรียน และหน้าก่อนเริ่ม
 * รวมไว้ที่เดียวให้ทุกที่พูดเหมือนกัน (ข้อความอยู่ใน th.ts กลุ่ม studentQuizzes / quizzes)
 *
 * ข้อความที่ผู้สอนกับผู้เรียนพูดเหมือนกัน ("จับเวลา 20 นาที", "6 ข้อ 10 คะแนน", "ทำได้ 3 ครั้ง")
 * ใช้ฟังก์ชันเดิมจาก quizzes/quizLabels.ts — ไม่เขียนซ้ำ
 */
import type { TFunction } from 'i18next'
import type { AttemptSummary, StudentQuiz, StudentQuizState } from '../../../api/studentQuizzes'
import { formatDateTime } from '../../../lib/datetime'
import { attemptsLabel, formatPoints } from '../quizzes/quizLabels'

/** กลุ่มในแท็บแบบทดสอบ (ขภ2): ทำได้ตอนนี้ / ยังไม่เปิดให้ทำ / ทำครบแล้วหรือปิดแล้ว */
export type QuizGroup = 'now' | 'soon' | 'finished'

export const QUIZ_GROUPS: readonly QuizGroup[] = ['now', 'soon', 'finished']

const GROUP_OF: Record<StudentQuizState, QuizGroup> = {
  in_progress: 'now',
  available: 'now',
  not_yet_open: 'soon',
  done: 'finished',
  closed: 'finished',
}

/**
 * แบ่งแบบทดสอบเป็น 3 กลุ่ม (ลำดับในกลุ่มตามที่ backend ส่ง = ตามที่สร้าง)
 * ยกเว้น "กำลังทำ" ขึ้นก่อนในกลุ่มทำได้ตอนนี้ — มีนาฬิกาเดินอยู่ ผู้เรียนต้องเห็นก่อน (docs/api.md §12.3 "มาก่อนเสมอ")
 */
export function groupQuizzes(quizzes: StudentQuiz[]): Record<QuizGroup, StudentQuiz[]> {
  const groups: Record<QuizGroup, StudentQuiz[]> = { now: [], soon: [], finished: [] }
  for (const quiz of quizzes) groups[GROUP_OF[quiz.state]].push(quiz)
  groups.now.sort((a, b) => Number(b.state === 'in_progress') - Number(a.state === 'in_progress'))
  return groups
}

/**
 * บทที่แบบทดสอบอยู่ท้าย: "บทที่ 3" — เลขบท = ลำดับในหน้าบทเรียนของผู้เรียน (เฉพาะบทที่เผยแพร่)
 * - ไม่ผูกบท หรือผูกกับบทที่ผู้เรียนมองไม่เห็น (ผู้สอนยังไม่เผยแพร่บทนั้น) → "ไม่อยู่ในบทใด"
 *   (ต่างจากฝั่งผู้สอนที่แสดง "ท้ายบท <ชื่อ>" — ผู้เรียนเปิดบทนั้นไม่ได้ บอกชื่อไปก็หาไม่เจอ)
 * - รายการบทยังโหลดไม่เสร็จ (modules = undefined) → ยังไม่แสดงอะไร ('') กันข้อความกระพริบเปลี่ยน
 */
export function studentModuleLabel(
  t: TFunction,
  quiz: Pick<StudentQuiz, 'module'>,
  modules: { id: number }[] | undefined,
): string {
  if (quiz.module === null) return t('quizzes.noModule')
  if (modules === undefined) return ''
  const index = modules.findIndex((module) => module.id === quiz.module)
  return index >= 0 ? t('quizzes.moduleNumber', { number: index + 1 }) : t('quizzes.noModule')
}

/**
 * ข้อมูลช่องท้ายของแถว (ตาม board): ยังไม่เปิด → "เปิดให้ทำ <วัน>" ; ทำได้และมีวันปิด → "เปิดถึง <วัน>" ;
 * นอกนั้น → จำนวนครั้งที่ทำได้ ("ทำได้ไม่จำกัดครั้ง")
 */
export function windowLabel(t: TFunction, quiz: StudentQuiz): string {
  if (quiz.state === 'not_yet_open' && quiz.available_from) {
    return t('quizzes.opensAt', { date: formatDateTime(quiz.available_from) })
  }
  if ((quiz.state === 'available' || quiz.state === 'in_progress') && quiz.available_until) {
    return t('studentQuizzes.openUntil', { date: formatDateTime(quiz.available_until) })
  }
  return attemptsLabel(t, quiz)
}

/** คะแนนแบบ "7.5 / 10" */
export function scoreText(score: string, total: string): string {
  return `${formatPoints(score)} / ${formatPoints(total)}`
}

/** ป้ายสถานะท้ายแถว — tone ตามสีป้ายของระบบ ; icon บอกชนิดไอคอน (ความหมายอยู่ในข้อความเสมอ) */
export type QuizFlag = { tone: 'ok' | 'warn' | 'mute'; icon: 'check' | 'clock' | 'lock' | null; text: string }

/**
 * ป้ายท้ายแถว (ตาม board):
 * - กำลังทำ → ส้ม "กำลังทำ" (มีนาฬิกาเดินอยู่) ; ยังไม่เปิด → เทา + แม่กุญแจ
 * - มีคะแนนที่นับแล้ว → เขียว "คะแนนที่นับ 7.5 / 10" (ครั้งที่ได้สูงสุด)
 * - ยังไม่เคยทำ → เทา "ยังไม่ได้ทำ" / ปิดไปแล้วโดยไม่ได้ทำ → เทา "ไม่ได้ทำ"
 * - ส่งแล้วแต่ยังไม่มีคะแนน → เทา "รอตรวจ" (มีข้ออัตนัยที่ผู้สอนต้องตรวจเอง) — ถ้าไม่มีป้าย ผู้เรียนจะ
 *   ไม่รู้ว่าคะแนนหายไปไหน (พบตอนทดสอบใน Chrome ขั้น 5.6 ก) ; กำลังทำถูกจับไว้ข้อแรกแล้ว จึงไม่ปนกัน
 */
export function quizFlag(t: TFunction, quiz: StudentQuiz): QuizFlag {
  if (quiz.state === 'in_progress')
    return { tone: 'warn', icon: 'clock', text: t('studentQuizzes.inProgress') }
  if (quiz.state === 'not_yet_open')
    return { tone: 'mute', icon: 'lock', text: t('studentQuizzes.notYetOpen') }
  if (quiz.best_score !== null) {
    return {
      tone: 'ok',
      icon: 'check',
      text: t('studentQuizzes.bestScore', { score: scoreText(quiz.best_score, quiz.total_points) }),
    }
  }
  if (quiz.attempt_count === 0) {
    const finished = quiz.state === 'closed' || quiz.state === 'done'
    return {
      tone: 'mute',
      icon: null,
      text: t(finished ? 'studentQuizzes.missed' : 'studentQuizzes.notTaken'),
    }
  }
  return { tone: 'mute', icon: null, text: t('studentQuizzes.pendingGrade') }
}

/** "ทำแล้ว 2 จาก 3 ครั้ง" / "ทำแล้ว 2 ครั้ง" (ไม่จำกัด) ; ยังไม่เคยทำ = null */
export function usedLabel(t: TFunction, quiz: StudentQuiz): string | null {
  if (quiz.attempt_count === 0) return null
  return quiz.max_attempts === null
    ? t('studentQuizzes.usedUnlimited', { count: quiz.attempt_count })
    : t('studentQuizzes.used', { count: quiz.attempt_count, max: quiz.max_attempts })
}

/**
 * การทำครั้งที่นับ (ป้าย ★ ในหน้าก่อนเริ่ม) = ครั้งที่ได้คะแนนสูงสุด ; คะแนนเท่ากัน → ครั้งที่ทำก่อน
 * (ครั้งแรกที่ทำได้คะแนนนั้น — ตรงกับที่ best_score ของ backend เป็นค่าเดียว ไม่ได้บอกว่าครั้งไหน)
 * ยังไม่มีครั้งที่ตรวจแล้ว = null
 */
export function countedAttemptId(attempts: AttemptSummary[]): number | null {
  let best: AttemptSummary | null = null
  for (const attempt of attempts) {
    if (attempt.score === null || attempt.graded_at === null) continue
    const better =
      best === null ||
      Number(attempt.score) > Number(best.score) ||
      (Number(attempt.score) === Number(best.score) && attempt.attempt_number < best.attempt_number)
    if (better) best = attempt
  }
  return best?.id ?? null
}

/**
 * ข้อความในหน้าต่างยืนยันก่อนเริ่ม (คส1): เวลาทำ + จำนวนครั้งที่เหลือหลังเริ่มครั้งนี้
 * attempts_left มาจาก backend (นับก่อนเริ่ม) → หลังเริ่มเหลือ attempts_left − 1
 */
export function startConfirmLines(t: TFunction, quiz: StudentQuiz): string[] {
  const time =
    quiz.time_limit_minutes !== null
      ? t('studentQuizzes.confirmStartTimed', { minutes: quiz.time_limit_minutes })
      : t('studentQuizzes.confirmStartUntimed')
  if (quiz.attempts_left === null) return [time, t('studentQuizzes.confirmStartUnlimited')]
  const leftAfter = Math.max(quiz.attempts_left - 1, 0)
  return [
    time,
    leftAfter === 0
      ? t('studentQuizzes.confirmStartLast')
      : t('studentQuizzes.confirmStartLeft', { count: leftAfter }),
  ]
}
