/**
 * ข้อความ + การแบ่งกลุ่มของงานฝั่งผู้เรียน (ขั้น 6.5 ข) — ใช้ทั้งแถวในแท็บงานและหน้าส่งงาน
 * รวมไว้ที่เดียวให้ทุกที่พูดเหมือนกัน (ข้อความอยู่ใน th.ts กลุ่ม studentAssignments)
 *
 * ⚠ เวลาที่เหลือ ("เหลืออีก 2 วัน") คิดจากนาฬิกาเครื่องผู้เรียน **ใช้แสดงอย่างเดียว** —
 *   ส่งได้ไหม / จะเป็นส่งช้าไหม ใช้ค่าจากเซิร์ฟเวอร์ (submit_block / would_be_late) เสมอ (นาฬิกาเครื่องอาจเพี้ยน)
 */
import type { TFunction } from 'i18next'
import type { StudentAssignment } from '../../../api/studentAssignments'
import { formatDateTime } from '../../../lib/datetime'
import type { SubmissionProblem } from '../assignments/assignmentFileRules'
import { formatPoints } from '../quizzes/quizLabels'

// ---- กลุ่มในแท็บงาน ----

/** กลุ่มในแท็บงาน (ตาม board "แท็บงาน (ผู้เรียน)"): ต้องส่ง / ส่งแล้ว รอตรวจ / ตรวจแล้วหรือปิดรับแล้ว */
export type AssignmentGroup = 'todo' | 'submitted' | 'finished'

export const ASSIGNMENT_GROUPS: readonly AssignmentGroup[] = ['todo', 'submitted', 'finished']

/**
 * งานชิ้นนี้อยู่กลุ่มไหน
 * - ตรวจแล้ว → ตรวจแล้วหรือปิดรับแล้ว ; ส่งแล้วยังไม่ตรวจ → ส่งแล้ว รอตรวจ (แม้ปิดรับแล้วก็ยังรอคะแนนอยู่)
 * - ยังไม่ส่ง: ส่งได้ → ต้องส่ง ; ส่งไม่ได้แล้ว (ปิดรับ / วิชาปิด) → ตรวจแล้วหรือปิดรับแล้ว
 */
export function groupOf(assignment: StudentAssignment): AssignmentGroup {
  const submission = assignment.my_submission
  if (submission) return submission.status === 'graded' ? 'finished' : 'submitted'
  return assignment.submit_block === null ? 'todo' : 'finished'
}

/** เทียบกำหนดส่ง: ใกล้กว่ามาก่อน ; ไม่มีกำหนดส่งไว้ท้าย */
function byDue(a: StudentAssignment, b: StudentAssignment): number {
  if (a.due_at === b.due_at) return 0
  if (a.due_at === null) return 1
  if (b.due_at === null) return -1
  return Date.parse(a.due_at) - Date.parse(b.due_at)
}

/** เรียงตามกำหนดส่ง (ไม่แก้ชุดเดิม ซึ่งเป็นข้อมูลในแคช) — ใช้กับงานท้ายบทเรียน (lesson/LessonModules) */
export function sortByDue(assignments: StudentAssignment[]): StudentAssignment[] {
  return [...assignments].sort(byDue)
}

/**
 * แบ่งงานเป็น 3 กลุ่ม — "ต้องส่ง" เรียงตามกำหนดส่ง (งานที่ใกล้ครบกำหนดต้องเห็นก่อน ; ไม่มีกำหนดส่งไว้ท้าย)
 * กลุ่มอื่นตามที่ backend ส่ง (= ตามที่สร้าง)
 */
export function groupAssignments(
  assignments: StudentAssignment[],
): Record<AssignmentGroup, StudentAssignment[]> {
  const groups: Record<AssignmentGroup, StudentAssignment[]> = { todo: [], submitted: [], finished: [] }
  for (const assignment of assignments) groups[groupOf(assignment)].push(assignment)
  groups.todo.sort(byDue)
  return groups
}

// ---- บท ----

/**
 * บทของงาน: ชื่อบทที่ผู้สอนตั้ง ไม่มี "บทที่ N" นำหน้า (เหตุผลที่ quizzes/quizLabels.ts)
 * modules = บทที่ผู้เรียนเห็น (เฉพาะที่เผยแพร่)
 * - ไม่ผูกบท หรือผูกกับบทที่ผู้เรียนมองไม่เห็น → "ไม่อยู่ในบทใด" (เปิดบทนั้นไม่ได้ บอกชื่อไปก็หาไม่เจอ — แบบแบบทดสอบ)
 * - รายการบทยังโหลดไม่เสร็จ → '' (ไม่แสดงอะไรก่อน กันข้อความกระพริบเปลี่ยน)
 */
export function studentModuleText(
  t: TFunction,
  assignment: Pick<StudentAssignment, 'module'>,
  modules: { id: number; title: string }[] | undefined,
): string {
  if (assignment.module === null) return t('studentAssignments.noModule')
  if (modules === undefined) return ''
  return modules.find((module) => module.id === assignment.module)?.title ?? t('studentAssignments.noModule')
}

/** "10 คะแนน" */
export function maxScoreText(t: TFunction, assignment: Pick<StudentAssignment, 'max_score'>): string {
  return t('studentAssignments.points', { points: formatPoints(assignment.max_score) })
}

/** คะแนนแบบ "4.5 / 5" */
export function scoreOutOf(score: string, max: string): string {
  return `${formatPoints(score)} / ${formatPoints(max)}`
}

// ---- เวลาที่เหลือ / เลยมาแล้ว ----

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/**
 * "เหลืออีก 2 วัน" / "เหลืออีก 5 ชั่วโมง" / "เหลืออีก 40 นาที" หรือ "เลยกำหนดแล้ว 9 ชั่วโมง"
 * ปัดลงเป็นหน่วยใหญ่สุดที่ได้ ≥ 1 (2 วัน 5 ชั่วโมง → "2 วัน") ; น้อยกว่า 1 นาทีนับเป็น 1 นาที
 */
export function dueDistanceText(t: TFunction, dueAt: string, now: number): string {
  const diff = Date.parse(dueAt) - now
  const over = diff <= 0
  const distance = Math.abs(diff)
  if (distance >= DAY) {
    const count = Math.floor(distance / DAY)
    return over ? t('studentAssignments.daysOver', { count }) : t('studentAssignments.daysLeft', { count })
  }
  if (distance >= HOUR) {
    const count = Math.floor(distance / HOUR)
    return over ? t('studentAssignments.hoursOver', { count }) : t('studentAssignments.hoursLeft', { count })
  }
  const count = Math.max(1, Math.floor(distance / MINUTE))
  return over
    ? t('studentAssignments.minutesOver', { count })
    : t('studentAssignments.minutesLeft', { count })
}

// ---- ป้ายสถานะ ----

/** ป้าย 1 อัน — tone ตามสีป้ายของระบบ ; icon บอกชนิดไอคอน (ความหมายอยู่ในข้อความเสมอ) */
export type AssignmentFlag = {
  tone: 'ok' | 'warn' | 'bad' | 'mute'
  icon: 'check' | 'clock' | 'pending' | 'blocked' | null
  text: string
}

/** ป้าย "ส่งตรงเวลา" (เขียว) / "ส่งช้า" (ส้ม) ของงานที่ส่งแล้ว */
export function punctualityFlag(t: TFunction, isLate: boolean): AssignmentFlag {
  return isLate
    ? { tone: 'warn', icon: 'clock', text: t('studentAssignments.late') }
    : { tone: 'ok', icon: 'check', text: t('studentAssignments.onTime') }
}

/** ป้ายเวลาของงานที่ยังส่งได้: เหลืออีก / เลยกำหนดแล้ว (ส้ม) ; ไม่มีกำหนดส่ง (เทา) */
export function dueFlag(t: TFunction, assignment: StudentAssignment, now: number): AssignmentFlag {
  if (assignment.due_at === null) return { tone: 'mute', icon: null, text: t('studentAssignments.noDue') }
  return { tone: 'warn', icon: 'clock', text: dueDistanceText(t, assignment.due_at, now) }
}

/** ป้าย + ข้อความเล็กท้ายแถวในแท็บงาน (ตาม board) */
export type RowStatus = { flag: AssignmentFlag; detail: string | null }

/**
 * ท้ายแถวในแท็บงาน:
 * - ต้องส่ง → เวลาที่เหลือ / เลยกำหนดแล้ว (ส้ม) หรือ "ไม่มีกำหนดส่ง" (เทา)
 * - รอตรวจ → "รอตรวจ" + "ส่งเมื่อ …" (ส่งช้าบอกด้วย)
 * - ตรวจแล้ว → "ได้ 4.5 / 5" (เขียว) + "มีข้อเสนอแนะจากผู้สอน" ถ้ามี
 * - ปิดรับแล้วโดยไม่ได้ส่ง → "ไม่ได้ส่ง" (แดง)
 */
export function rowStatus(t: TFunction, assignment: StudentAssignment, now: number): RowStatus {
  const submission = assignment.my_submission
  if (submission?.status === 'graded') {
    return {
      flag: {
        tone: 'ok',
        icon: 'check',
        text: t('studentAssignments.gotScore', {
          score: scoreOutOf(submission.score ?? '0', assignment.max_score),
        }),
      },
      detail: submission.feedback.trim() ? t('studentAssignments.hasFeedback') : null,
    }
  }
  if (submission) {
    return {
      flag: { tone: 'mute', icon: 'pending', text: t('studentAssignments.waiting') },
      detail: t(
        submission.is_late ? 'studentAssignments.submittedLateAt' : 'studentAssignments.submittedAt',
        {
          date: formatDateTime(submission.submitted_at),
        },
      ),
    }
  }
  if (assignment.submit_block !== null) {
    return {
      flag: { tone: 'bad', icon: 'blocked', text: t('studentAssignments.notSubmitted') },
      detail: null,
    }
  }
  return { flag: dueFlag(t, assignment, now), detail: null }
}

/** สถานะใหญ่ในกล่องข้างของหน้าส่งงาน: หัว + บรรทัดรอง (ตาม board) */
export function statusText(
  t: TFunction,
  assignment: StudentAssignment,
): { title: string; detail: string | null } {
  const submission = assignment.my_submission
  if (submission?.status === 'graded') {
    return {
      title: t('studentAssignments.statusGraded'),
      detail: submission.graded_at
        ? t('studentAssignments.gradedAt', { date: formatDateTime(submission.graded_at) })
        : null,
    }
  }
  if (submission) {
    return {
      title: t('studentAssignments.statusWaiting'),
      detail: t('studentAssignments.submittedAt', { date: formatDateTime(submission.submitted_at) }),
    }
  }
  if (assignment.submit_block !== null) return { title: t('studentAssignments.statusMissed'), detail: null }
  return { title: t('studentAssignments.statusNotYet'), detail: null }
}

/**
 * ป้ายใต้กำหนดส่งในกล่องข้าง:
 * - ส่งแล้ว (ตรวจแล้ว หรือส่งใหม่ไม่ได้แล้ว) → ส่งตรงเวลา / ส่งช้า
 * - ปิดรับโดยไม่ได้ส่ง → "ปิดรับเมื่อ …" (แดง)
 * - ยังส่ง / ส่งใหม่ได้ → เวลาที่เหลือ / เลยกำหนดแล้ว
 * - ไม่มีกำหนดส่ง + ยังส่งได้ → ไม่มีป้าย (บรรทัดกำหนดส่งบอก "ไม่มีกำหนดส่ง" อยู่แล้ว)
 */
export function sideFlag(t: TFunction, assignment: StudentAssignment, now: number): AssignmentFlag | null {
  const submission = assignment.my_submission
  if (submission && assignment.submit_block !== null) return punctualityFlag(t, submission.is_late)
  if (!submission && assignment.submit_block === 'submission_closed' && assignment.due_at) {
    return {
      tone: 'bad',
      icon: 'blocked',
      text: t('studentAssignments.closedAt', { date: formatDateTime(assignment.due_at) }),
    }
  }
  if (assignment.submit_block !== null || assignment.due_at === null) return null
  return dueFlag(t, assignment, now)
}

// ---- ไฟล์ที่เลือก ----

/** เหตุผลที่ไฟล์ส่งไม่ได้ (ตรวจในหน้าเว็บ) เป็นข้อความบอกวิธีแก้ — ตาม board "ไฟล์ที่รับไม่ได้" */
export function problemText(t: TFunction, problem: SubmissionProblem): string {
  if (problem.code === 'type_not_allowed') {
    return problem.extension
      ? t('studentAssignments.fileTypeRejected', { extension: problem.extension })
      : t('studentAssignments.fileNoExtension')
  }
  return problem.code === 'empty' ? t('studentAssignments.fileEmpty') : t('studentAssignments.fileTooLarge')
}
