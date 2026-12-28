/**
 * แถวงาน 1 ชิ้นในแท็บงานของผู้สอน (ตาม board "แท็บงาน (ผู้สอน)" จอใหญ่ + มือถือ — ขั้น 6.4)
 *
 *   จอใหญ่:  [27 พ.ย.] ชื่องาน [เผยแพร่แล้ว] [รอตรวจ 26]   [ตรวจงาน]  แก้ไข  ยกเลิกเผยแพร่
 *                      ชื่อบท  10 คะแนน  กำหนดส่ง 23:59  รับส่งช้า  ส่งแล้ว 38 / 42 คน
 *   มือถือ:  [27 พ.ย.] ชื่องาน / รายละเอียด
 *            [เผยแพร่แล้ว] [รอตรวจ 26] ส่งแล้ว 38 / 42 คน
 *            [ตรวจงาน]  แก้ไข  ยกเลิกเผยแพร่
 *
 * - ขึ้นต้นด้วยบล็อกวันที่กำหนดส่ง (ไม่มีกำหนดส่ง = ไอคอน) ; บล็อกซ่อนจากโปรแกรมอ่านหน้าจอ
 *   จึงบอกวันที่เต็มเป็นข้อความซ่อนไว้ในบรรทัดรายละเอียดแทน (ที่ตาเห็นมีแค่เวลา)
 * - ปุ่ม "ตรวจงาน" (ขั้น 6.6 ข) แสดงเมื่อมีงานรอตรวจ → แท็บงานที่ส่ง กรองเฉพาะรอตรวจ (เปิดคนแรกที่รอให้เลยบนจอใหญ่) ;
 *   ตรวจครบแล้วยังเข้าแท็บงานที่ส่งได้จากหน้างาน
 * - "ลบ" เฉพาะงานที่ไม่ได้เผยแพร่อยู่และไม่มีคนส่ง (can_delete) ; ผู้ดูแลระบบ / วิชาที่ปิดแล้ว (readOnly) ไม่มีปุ่ม แต่กดชื่อเปิดดูได้
 * - ระหว่างรอผล ปุ่มใช้ aria-disabled (Chrome ทิ้งโฟกัสของปุ่ม disabled ไปต้นหน้า — กภ1)
 */
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { Assignment } from '../../../api/assignments'
import type { Module } from '../../../api/content'
import { Button, StatusBadge, buttonClassName } from '../../../components/ui'
import { formatDateTime, formatDayMonth, formatTime } from '../../../lib/datetime'
import { LOCKED } from '../content/RowControls'
import { DraftIcon, PublishedIcon } from '../quizzes/quizIcons'
import { AssignmentIcon, PendingIcon } from './assignmentIcons'
import { lateLabel, moduleLabel, scoreLabel } from './assignmentLabels'

type AssignmentRowProps = {
  assignment: Assignment
  /** บทของวิชา (ใช้แปลงเป็น "บทที่ n") — ยังโหลดไม่เสร็จ = undefined */
  modules: Module[] | undefined
  readOnly: boolean
  /** ระหว่างรอผลของปุ่มอื่น → ปุ่มกดไม่ได้ (แต่ยังรับโฟกัส) */
  disabled: boolean
  onTogglePublish: () => void
  onDelete: () => void
}

/** บล็อกวันที่กำหนดส่งหน้าแถว (ใช้ซ้ำในแถวงานและกล่องกำหนดส่งของผู้เรียน — ขั้น 6.5 ข) */
export function DueBlock({ dueAt }: { dueAt: string | null }) {
  const date = dueAt === null ? null : formatDayMonth(dueAt)
  return (
    <span
      aria-hidden="true"
      className="flex min-h-[52px] w-[58px] shrink-0 flex-col items-center justify-center self-start rounded-[10px] bg-canvas py-1.5 text-brand lg:self-center"
    >
      {date ? (
        <>
          <b className="font-display text-2xl leading-[1.1] font-semibold">{date.day}</b>
          <span className="text-[12.5px] text-ink-muted">{date.month}</span>
        </>
      ) : (
        <AssignmentIcon />
      )}
    </span>
  )
}

export function AssignmentRow({
  assignment,
  modules,
  readOnly,
  disabled,
  onTogglePublish,
  onDelete,
}: AssignmentRowProps) {
  const { t } = useTranslation()
  const link = `${assignment.id}`
  const name = assignment.title
  const locked = disabled || undefined
  const guard = (action: () => void) => () => {
    if (!disabled) action()
  }

  const badges = (
    <>
      {assignment.is_published ? (
        <StatusBadge tone="ok" size="sm" icon={<PublishedIcon />}>
          {t('assignments.published')}
        </StatusBadge>
      ) : (
        <StatusBadge tone="mute" size="sm" icon={<DraftIcon />}>
          {t('assignments.draft')}
        </StatusBadge>
      )}
      {assignment.pending_count > 0 ? (
        <StatusBadge tone="warn" size="sm" icon={<PendingIcon />}>
          {t('assignments.pending', { count: assignment.pending_count })}
        </StatusBadge>
      ) : (
        assignment.submitted_count > 0 && (
          <StatusBadge tone="ok" size="sm" icon={<PublishedIcon />}>
            {t('assignments.allGraded')}
          </StatusBadge>
        )
      )}
    </>
  )
  // ร่างที่ยังไม่เคยมีคนส่ง ไม่ต้องบอกว่า "ส่งแล้ว 0 คน" (ผู้เรียนยังไม่เห็นงาน)
  const progress =
    assignment.is_published || assignment.submitted_count > 0
      ? t('assignments.submitted', {
          count: assignment.submitted_count,
          total: assignment.student_count,
        })
      : null
  const late = lateLabel(t, assignment)

  return (
    <li className="flex flex-col gap-2.5 rounded-card border border-line bg-surface p-3.5 lg:flex-row lg:items-center lg:gap-4 lg:px-[18px]">
      <div className="flex min-w-0 grow items-start gap-3 lg:items-center lg:gap-4">
        <DueBlock dueAt={assignment.due_at} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <Link
              to={link}
              className={
                'rounded-[4px] text-[15px] leading-[1.45] font-semibold wrap-anywhere text-ink no-underline ' +
                'hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 ' +
                'focus-visible:outline-accent lg:text-base'
              }
            >
              {name}
            </Link>
            {/* จอใหญ่: ป้ายข้างชื่อ ; มือถือ: แถวถัดไปคู่กับจำนวนคนส่ง (ตาม board มือถือ) */}
            <span className="flex flex-wrap gap-1.5 max-lg:hidden">{badges}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[13.5px] text-ink-muted">
            <span className="wrap-anywhere">{moduleLabel(t, assignment, modules)}</span>
            <span>{scoreLabel(t, assignment)}</span>
            {assignment.due_at === null ? (
              <span>{t('assignments.noDue')}</span>
            ) : (
              <span>
                <span aria-hidden="true">
                  {t('assignments.dueTime', { time: formatTime(assignment.due_at) })}
                </span>
                <span className="sr-only">
                  {t('assignments.dueFull', { date: formatDateTime(assignment.due_at) })}
                </span>
              </span>
            )}
            {late && <span>{late}</span>}
            {progress && <span className="max-lg:hidden">{progress}</span>}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 lg:hidden">
        {badges}
        {progress && <span className="text-[13px] text-ink-muted">{progress}</span>}
      </div>
      {!readOnly && (
        <div className="-ml-2 flex flex-wrap items-center gap-0.5 lg:ml-0 lg:shrink-0">
          {assignment.pending_count > 0 && (
            <Link
              to={`${link}/submissions?filter=pending`}
              className={`${buttonClassName('secondary')} ml-2 lg:mr-1 lg:ml-0`}
              aria-label={t('grading.gradeButtonLabel', { name })}
            >
              {t('grading.gradeButton')}
            </Link>
          )}
          <Link
            to={link}
            className={buttonClassName('text')}
            aria-label={t('assignments.editLabel', { name })}
          >
            {t('assignments.edit')}
          </Link>
          <Button
            variant="text"
            className={LOCKED}
            aria-disabled={locked}
            onClick={guard(onTogglePublish)}
            aria-label={t(
              assignment.is_published ? 'assignments.unpublishLabel' : 'assignments.publishLabel',
              {
                name,
              },
            )}
          >
            {assignment.is_published ? t('assignments.unpublish') : t('assignments.publish')}
          </Button>
          {assignment.can_delete && (
            <Button
              variant="danger-text"
              className={LOCKED}
              aria-disabled={locked}
              onClick={guard(onDelete)}
              aria-label={t('assignments.deleteLabel', { name })}
            >
              {t('assignments.delete')}
            </Button>
          )}
        </div>
      )}
    </li>
  )
}
