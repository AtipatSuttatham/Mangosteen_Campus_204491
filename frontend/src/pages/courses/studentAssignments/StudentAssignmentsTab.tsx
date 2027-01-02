/**
 * แท็บงานของผู้เรียน /courses/:courseId/assignments (ขั้น 6.5 ข — UC-17)
 * หน้าตาตาม board "แท็บงาน (ผู้เรียน)" จอใหญ่ + มือถือ แถวก้อน 6 ใน design canvas
 *
 *   ต้องส่ง (2)                      ← กลุ่มตามสถานะ ; กลุ่มที่ไม่มีงานไม่แสดง
 *   [แถว] [แถว]                      ← เรียงตามกำหนดส่ง (ใกล้ครบกำหนดก่อน)
 *   ส่งแล้ว รอตรวจ (1)
 *   ตรวจแล้วหรือปิดรับแล้ว (1)
 *
 * - รายการมาจากแคชชุดเดียวกับเลขบนแท็บ (studentAssignmentsKey) — เปิดแท็บนี้แล้วไม่โหลดซ้ำ
 * - เลขบท ("บทที่ 4") ใช้ลำดับบทของหน้าบทเรียน (studentModulesKey ชุดเดียวกับแท็บบทเรียน)
 * - ป้ายเวลา ("เหลืออีก 2 วัน") อัปเดตเองทุก 1 นาที (useNow)
 */
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../../api/client'
import { fetchStudentModules } from '../../../api/content'
import { errorMessage } from '../../../api/errors'
import { fetchStudentAssignments } from '../../../api/studentAssignments'
import { CalyxPattern } from '../../../components/brand/CalyxPattern'
import { Button, Card } from '../../../components/ui'
import { CountPill, StateMessage } from '../courseBits'
import { studentAssignmentsKey, studentModulesKey } from '../courseCache'
import { StudentAssignmentRow } from './StudentAssignmentRow'
import { ASSIGNMENT_GROUPS, groupAssignments, type AssignmentGroup } from './studentAssignmentLabels'
import { useNow } from './useNow'

const GROUP_TITLE = {
  todo: 'studentAssignments.groupTodo',
  submitted: 'studentAssignments.groupSubmitted',
  finished: 'studentAssignments.groupFinished',
} as const satisfies Record<AssignmentGroup, string>

export function StudentAssignmentsTab({ courseId }: { courseId: string }) {
  const { t } = useTranslation()
  const now = useNow()
  const { data, error, isPending, refetch } = useQuery({
    queryKey: studentAssignmentsKey(courseId),
    queryFn: () => fetchStudentAssignments(courseId),
  })
  const { data: modules } = useQuery({
    queryKey: studentModulesKey(courseId),
    queryFn: () => fetchStudentModules(courseId),
  })

  if (isPending) {
    return (
      <Card>
        <StateMessage>
          <p className="m-0" role="status">
            {t('assignments.loading')}
          </p>
        </StateMessage>
      </Card>
    )
  }
  if (!data) {
    return (
      <Card>
        <StateMessage>
          <div role="alert">
            <p className="m-0 font-semibold text-ink">{t('assignments.loadFailed')}</p>
            <p className="m-0">{errorMessage(error instanceof ApiError ? error.code : 'unknown')}</p>
          </div>
          <Button variant="secondary" onClick={() => void refetch()}>
            {t('assignments.retry')}
          </Button>
        </StateMessage>
      </Card>
    )
  }
  if (data.length === 0) {
    return (
      <section className="flex flex-col items-center gap-2 rounded-card border border-line bg-surface px-6 py-12 text-center">
        <CalyxPattern size={72} strokeWidth={1.2} className="text-brand opacity-45" />
        <h2 className="m-0 mt-1.5 font-display text-xl font-semibold lg:text-[21px]">
          {t('assignments.emptyTitle')}
        </h2>
        <p className="m-0 text-[15px] leading-[1.6] text-ink-muted">{t('studentAssignments.emptyBody')}</p>
      </section>
    )
  }

  const groups = groupAssignments(data)
  return (
    <div className="flex flex-col gap-6">
      {ASSIGNMENT_GROUPS.filter((group) => groups[group].length > 0).map((group) => (
        <section key={group} className="flex flex-col gap-2.5">
          <h2 className="m-0 flex items-center gap-2.5 font-display text-lg font-semibold lg:text-xl">
            {t(GROUP_TITLE[group])}
            <CountPill>{groups[group].length.toLocaleString('th-TH')}</CountPill>
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {groups[group].map((assignment) => (
              <StudentAssignmentRow
                key={assignment.id}
                courseId={courseId}
                assignment={assignment}
                modules={modules}
                now={now}
                from="assignments"
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
