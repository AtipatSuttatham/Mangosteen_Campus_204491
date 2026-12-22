/**
 * ข้อมูลกำหนดส่ง / สถานะของหน้าส่งงาน (ขั้น 6.5 ข) — ตาม board แถวก้อน 6 (C6Submit… / C6Graded)
 *
 *   AssignmentSide (จอใหญ่ — กล่องขวากว้าง 290px):
 *     สถานะ / รอผู้สอนตรวจ / ส่งเมื่อ …
 *     ─ [27 พ.ย.] กำหนดส่ง / วันศุกร์ เวลา 23:59
 *     [⏱ เหลืออีก 1 วัน]                     ← หรือ ส่งตรงเวลา / ส่งช้า / ปิดรับเมื่อ …
 *     ─ คะแนนเต็ม / 10 คะแนน
 *     ถ้าเลยกำหนดส่ง / …                      ← เฉพาะงานที่มีกำหนดส่งและยังส่งได้
 *
 *   มือถือ (board C6SubmitMobile / C6GradedMobile): ไม่มีกล่องขวา — MobileStatus ใต้ชื่องาน,
 *   MobileDue + MobileTerms ในการ์ดโจทย์
 */
import { useTranslation } from 'react-i18next'
import type { StudentAssignment } from '../../../api/studentAssignments'
import { StatusBadge } from '../../../components/ui'
import { formatDateTime, formatTime, formatWeekday } from '../../../lib/datetime'
import { DueBlock } from '../assignments/AssignmentRow'
import { formatPoints } from '../quizzes/quizLabels'
import { AssignmentFlagBadge } from './AssignmentFlagBadge'
import { maxScoreText, punctualityFlag, sideFlag, statusText } from './studentAssignmentLabels'

type FactsProps = { assignment: StudentAssignment; now: number }

/** แสดงกติกาส่งช้าเฉพาะงานที่มีกำหนดส่งและยังส่ง / ส่งใหม่ได้ (ตรวจแล้ว / ปิดรับแล้ว ไม่ต้องบอก — ตาม board) */
function showsLateRule(assignment: StudentAssignment): boolean {
  return assignment.due_at !== null && assignment.submit_block === null
}

/** "กำหนดส่ง" + "วันศุกร์ เวลา 23:59" — ตาเห็นวันที่จากบล็อก ; โปรแกรมอ่านหน้าจอได้วันที่เต็ม */
function DueLines({ dueAt }: { dueAt: string | null }) {
  const { t } = useTranslation()
  return (
    <div className="min-w-0">
      <div className="text-[15px] font-semibold">{t('studentAssignments.dueLabel')}</div>
      {dueAt === null ? (
        <div className="text-sm leading-[1.6] text-ink-muted">{t('studentAssignments.noDue')}</div>
      ) : (
        <div className="text-sm leading-[1.6] text-ink-muted">
          <span aria-hidden="true">
            {t('studentAssignments.dueWeekday', { weekday: formatWeekday(dueAt), time: formatTime(dueAt) })}
          </span>
          <span className="sr-only">{formatDateTime(dueAt)}</span>
        </div>
      )}
    </div>
  )
}

/** กล่องขวาของจอใหญ่ */
export function AssignmentSide({ assignment, now }: FactsProps) {
  const { t } = useTranslation()
  const status = statusText(t, assignment)
  const flag = sideFlag(t, assignment, now)
  return (
    <aside
      aria-label={t('studentAssignments.sideLabel')}
      className="flex w-[290px] shrink-0 flex-col gap-4 rounded-card border border-line bg-surface px-6 py-[22px] max-lg:hidden"
    >
      <div>
        <div className="text-sm text-ink-muted">{t('studentAssignments.statusLabel')}</div>
        <div className="font-display text-xl font-semibold">{status.title}</div>
        {status.detail && <div className="text-[13.5px] leading-[1.6] text-ink-muted">{status.detail}</div>}
      </div>
      <div className="flex items-center gap-3.5 border-t border-line-soft pt-4">
        <DueBlock dueAt={assignment.due_at} />
        <DueLines dueAt={assignment.due_at} />
      </div>
      {flag && (
        <div>
          <AssignmentFlagBadge flag={flag} />
        </div>
      )}
      <div className="border-t border-line-soft pt-3.5">
        <div className="text-sm text-ink-muted">{t('studentAssignments.maxScoreLabel')}</div>
        <div className="text-base font-semibold">{maxScoreText(t, assignment)}</div>
      </div>
      {showsLateRule(assignment) && (
        <div>
          <div className="text-sm text-ink-muted">{t('studentAssignments.lateRuleLabel')}</div>
          <div className="text-[15px] leading-[1.6]">
            {assignment.late_policy === 'accept_late'
              ? t('studentAssignments.lateRuleAccept')
              : t('studentAssignments.lateRuleClosed')}
          </div>
        </div>
      )}
    </aside>
  )
}

/** มือถือ: ป้ายสถานะใต้ชื่องาน (ตรวจแล้ว + ส่งตรงเวลา ฯลฯ) — ยังไม่ส่งและยังส่งได้ไม่ต้องมีป้าย */
export function MobileStatus({ assignment }: { assignment: StudentAssignment }) {
  const { t } = useTranslation()
  const submission = assignment.my_submission
  if (!submission && assignment.submit_block === null) return null
  const status = statusText(t, assignment)
  const tone = submission?.status === 'graded' ? 'ok' : submission ? 'mute' : 'bad'
  return (
    <div className="mt-2 flex flex-wrap gap-1.5 lg:hidden">
      <StatusBadge tone={tone} size="sm">
        {status.title}
      </StatusBadge>
      {submission && <AssignmentFlagBadge flag={punctualityFlag(t, submission.is_late)} size="sm" />}
    </div>
  )
}

/** มือถือ: [27 พ.ย.] กำหนดส่ง เวลา 23:59 + ป้ายเวลา */
export function MobileDue({ assignment, now }: FactsProps) {
  const { t } = useTranslation()
  const flag = sideFlag(t, assignment, now)
  const dueAt = assignment.due_at
  return (
    <div className="mt-3 flex items-center gap-3 lg:hidden">
      <DueBlock dueAt={dueAt} />
      <div className="min-w-0">
        <div className="text-[15px] font-semibold">
          {dueAt === null ? (
            t('studentAssignments.noDue')
          ) : (
            <>
              <span aria-hidden="true">{t('studentAssignments.dueAtTime', { time: formatTime(dueAt) })}</span>
              <span className="sr-only">
                {t('studentAssignments.dueFull', { date: formatDateTime(dueAt) })}
              </span>
            </>
          )}
        </div>
        {flag && (
          <div className="mt-1">
            <AssignmentFlagBadge flag={flag} size="sm" />
          </div>
        )}
      </div>
    </div>
  )
}

/** มือถือ: "คะแนนเต็ม 10  เลยกำหนดยังส่งได้ แต่จะติดป้าย "ส่งช้า"" ท้ายการ์ดโจทย์ */
export function MobileTerms({ assignment }: { assignment: StudentAssignment }) {
  const { t } = useTranslation()
  return (
    <div className="mt-3 flex flex-wrap gap-x-3 gap-y-0.5 text-[13.5px] text-ink-muted lg:hidden">
      <span>{t('studentAssignments.maxScoreShort', { points: formatPoints(assignment.max_score) })}</span>
      {showsLateRule(assignment) && (
        <span>
          {assignment.late_policy === 'accept_late'
            ? t('studentAssignments.lateRuleAcceptShort')
            : t('studentAssignments.lateRuleClosedShort')}
        </span>
      )}
    </div>
  )
}
