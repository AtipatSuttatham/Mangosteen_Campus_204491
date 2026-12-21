/**
 * ข้อความสรุปของงาน 1 ชิ้น ใช้ทั้งแถวในแท็บงานและหัวหน้าแก้ไขงาน (ขั้น 6.4) — พูดเหมือนกันเสมอ
 */
import type { TFunction } from 'i18next'
import type { Assignment } from '../../../api/assignments'
import type { Module } from '../../../api/content'
import { formatPoints } from '../quizzes/quizLabels'

/** "บทที่ 4" (ลำดับในแท็บเนื้อหา) ; ยังไม่รู้ลำดับ → ชื่อบท ; ไม่ผูกบท → "ไม่อยู่ในบทใด" */
export function moduleLabel(t: TFunction, assignment: Assignment, modules: Module[] | undefined): string {
  if (assignment.module === null) return t('assignments.noModule')
  const index = modules?.findIndex((module) => module.id === assignment.module) ?? -1
  return index >= 0
    ? t('assignments.moduleNumber', { number: index + 1 })
    : t('assignments.moduleTitle', { title: assignment.module_title ?? '' })
}

/** "10 คะแนน" */
export function scoreLabel(t: TFunction, assignment: Assignment): string {
  return t('assignments.points', { points: formatPoints(assignment.max_score) })
}

/** "รับส่งช้า" / "ไม่รับส่งช้า" ; ไม่มีกำหนดส่ง = null (ไม่มีคำว่าช้า) */
export function lateLabel(t: TFunction, assignment: Assignment): string | null {
  if (assignment.due_at === null) return null
  return assignment.late_policy === 'accept_late' ? t('assignments.acceptLate') : t('assignments.noLate')
}
