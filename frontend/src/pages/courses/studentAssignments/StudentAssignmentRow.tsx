/**
 * แถวงาน 1 ชิ้นของผู้เรียน (ขั้น 6.5 ข) — ใช้ในแท็บงาน และท้ายบทเรียนของบท (ขั้น 6.19) ; ตาม board "แท็บงาน (ผู้เรียน)" จอใหญ่ + มือถือ
 *
 *   จอใหญ่:  [27 พ.ย.] ชื่องาน                                  [⏱ เหลืออีก 2 วัน]  ›
 *                      ชื่อบท  10 คะแนน  กำหนดส่ง 23:59              (ส่งเมื่อ … / มีข้อเสนอแนะ)
 *   มือถือ:  [27 พ.ย.] ชื่องาน / รายละเอียด / ป้าย — ไม่มีลูกศร (ทั้งการ์ดกดได้อยู่แล้ว)
 *
 * - ทั้งการ์ดเป็นลิงก์ไปหน้าส่งงาน (การ์ดเล็ก กดตรงไหนก็ได้ — แบบแถวแบบทดสอบของผู้เรียน)
 * - บล็อกวันที่ซ่อนจากโปรแกรมอ่านหน้าจอ จึงบอกวันที่เต็มเป็นข้อความซ่อนในบรรทัดรายละเอียดแทน (แบบแถวของผู้สอน)
 * - showModule = false เมื่ออยู่ท้ายบทเรียน (อยู่ในบทนั้นอยู่แล้ว ไม่ต้องบอกซ้ำ)
 * - from: หน้าที่กดมา — ส่งไปกับลิงก์ให้ปุ่มกลับของหน้าส่งงานพากลับที่เดิม (แบบ StudentQuizRow)
 */
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { StudentAssignment } from '../../../api/studentAssignments'
import { formatDateTime, formatTime } from '../../../lib/datetime'
import { DueBlock } from '../assignments/AssignmentRow'
import { ChevronIcon } from '../icons'
import { AssignmentFlagBadge } from './AssignmentFlagBadge'
import { maxScoreText, rowStatus, studentModuleText } from './studentAssignmentLabels'

/** หน้าที่ผู้เรียนกดเข้าหน้าส่งงานมา (เก็บใน state ของลิงก์ — ดู StudentAssignmentPage ปุ่มกลับ) */
export type AssignmentFrom = 'lessons' | 'assignments'

type StudentAssignmentRowProps = {
  courseId: string
  assignment: StudentAssignment
  /** บทที่ผู้เรียนเห็น — ยังโหลดไม่เสร็จ / ไม่แสดงบท = ไม่ต้องส่ง */
  modules?: { id: number; title: string }[]
  showModule?: boolean
  now: number
  from: AssignmentFrom
}

export function StudentAssignmentRow({
  courseId,
  assignment,
  modules,
  showModule = true,
  now,
  from,
}: StudentAssignmentRowProps) {
  const { t } = useTranslation()
  const status = rowStatus(t, assignment, now)
  const moduleText = showModule ? studentModuleText(t, assignment, modules) : ''

  return (
    <li>
      <Link
        to={`/courses/${courseId}/assignments/${assignment.id}`}
        state={{ from }}
        className={
          'flex items-start gap-3 rounded-card border border-line bg-surface p-3.5 text-ink no-underline ' +
          'hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
          'lg:items-center lg:gap-4 lg:px-[18px] lg:py-3.5'
        }
      >
        <DueBlock dueAt={assignment.due_at} />
        <div className="flex min-w-0 grow flex-col gap-2 lg:flex-row lg:items-center lg:gap-4">
          <div className="min-w-0 grow">
            <span className="block text-[15px] leading-[1.45] font-semibold break-words lg:text-base">
              {assignment.title}
            </span>
            <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[13.5px] text-ink-muted">
              {moduleText && <span className="wrap-anywhere">{moduleText}</span>}
              <span>{maxScoreText(t, assignment)}</span>
              {assignment.due_at !== null && (
                <span>
                  <span aria-hidden="true">
                    {t('studentAssignments.dueTime', { time: formatTime(assignment.due_at) })}
                  </span>
                  <span className="sr-only">
                    {t('studentAssignments.dueFull', { date: formatDateTime(assignment.due_at) })}
                  </span>
                </span>
              )}
            </span>
          </div>
          <span className="flex flex-col items-start gap-1 lg:shrink-0 lg:items-end">
            <AssignmentFlagBadge flag={status.flag} size="sm" />
            {status.detail && <span className="text-[13px] text-ink-muted">{status.detail}</span>}
          </span>
        </div>
        <span className="flex shrink-0 self-center text-brand max-lg:hidden">
          <ChevronIcon />
        </span>
      </Link>
    </li>
  )
}
