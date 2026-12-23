/**
 * รายชื่อผู้เรียนในหน้าตรวจ (ขั้น 6.6 ข) — ตาม .pill / .prow ใน board C6Grading (จอใหญ่) / C6GradingListMobile
 *
 *   [ทั้งหมด 42] [รอตรวจ 26] [ตรวจแล้ว 12] [ส่งช้า 3] [ยังไม่ส่ง 4]     ← ปุ่มกรอง (aria-pressed)
 *   ┃ สมใจ รักเรียน                         [รอตรวจ]                ← คนที่เปิดอยู่: ขีดม่วงซ้าย + aria-current
 *     ส่ง 26 พ.ย. 21:30
 *
 * - จอใหญ่: ปุ่มกรองอยู่ในการ์ดรายชื่อ ; มือถือ: ปุ่มกรองอยู่เหนือการ์ด (ตาม board มือถือ)
 * - ตัวกรองเก็บในที่อยู่ (?filter=) — กติกา "รายการ" ของระบบ ; แต่ละแถวเป็นลิงก์ไปหน้าของคนนั้น (คงตัวกรองไว้)
 * - ตัวเลขบนปุ่มมาจาก summary ของ backend (ไม่ขึ้นกับตัวกรองที่เลือก)
 */
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { Roster } from '../../../api/grading'
import { AssignmentFlagBadge } from '../studentAssignments/AssignmentFlagBadge'
import {
  ROSTER_FILTERS,
  matchesFilter,
  rowDetail,
  statusFlag,
  studentName,
  type RosterFilter,
} from './gradingLabels'

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent'

export function RosterList({
  roster,
  maxScore,
  filter,
  onFilter,
  selectedId,
  studentPath,
}: {
  roster: Roster
  maxScore: string
  filter: RosterFilter
  onFilter: (filter: RosterFilter) => void
  /** คนที่เปิดอยู่ ; null = ยังไม่ได้เลือก */
  selectedId: string | null
  /** ที่อยู่ของหน้าคนนั้น (รวมตัวกรองแล้ว) */
  studentPath: (studentId: string) => string
}) {
  const { t } = useTranslation()
  const rows = roster.results.filter((row) => matchesFilter(row, filter))

  return (
    <section
      aria-label={t('grading.listLabel')}
      className="flex flex-col gap-3.5 lg:gap-0 lg:overflow-hidden lg:rounded-card lg:border lg:border-line lg:bg-surface"
    >
      <div role="group" aria-label={t('grading.filtersLabel')} className="flex flex-wrap gap-1.5 lg:p-3.5">
        {ROSTER_FILTERS.map((option) => {
          const on = option === filter
          return (
            <button
              key={option}
              type="button"
              aria-pressed={on}
              onClick={() => onFilter(option)}
              className={
                'inline-flex h-11 cursor-pointer items-center rounded-full border px-[13px] text-[13.5px] ' +
                'whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                (on
                  ? 'border-brand bg-brand font-semibold text-surface'
                  : 'border-line-strong bg-surface text-ink-muted hover:border-brand')
              }
            >
              {t(`grading.filter.${option}`, { count: roster.summary[option] })}
            </button>
          )
        })}
      </div>
      {rows.length === 0 ? (
        <p className="m-0 rounded-card border border-line bg-surface px-4 py-6 text-center text-[14.5px] text-ink-muted lg:rounded-none lg:border-0 lg:border-t lg:border-line-soft">
          {roster.results.length === 0 ? t('grading.noStudents') : t('grading.noStudentsInFilter')}
        </p>
      ) : (
        <ul className="m-0 list-none overflow-hidden rounded-card border border-line bg-surface p-0 lg:max-h-[calc(100dvh-260px)] lg:min-h-[320px] lg:overflow-y-auto lg:rounded-none lg:border-0">
          {rows.map((row, position) => {
            const selected = row.student.id === selectedId
            const detail = rowDetail(t, row, maxScore)
            return (
              <li key={row.student.id}>
                <Link
                  to={studentPath(row.student.id)}
                  aria-current={selected ? 'true' : undefined}
                  className={
                    'flex min-h-[60px] items-center gap-2.5 px-4 py-3 text-ink no-underline ' +
                    `${position === 0 ? 'max-lg:border-t-0' : ''} border-t border-line-soft ${FOCUS} ` +
                    (selected
                      ? 'bg-canvas shadow-[inset_3px_0_0_var(--color-brand)]'
                      : 'hover:bg-canvas-soft')
                  }
                >
                  <span className="min-w-0 grow">
                    <b className="block text-[15px] font-semibold wrap-anywhere">{studentName(row)}</b>
                    <small
                      className={`block text-[13px] ${detail.late ? 'font-semibold text-warn' : 'text-ink-muted'}`}
                    >
                      {detail.text}
                    </small>
                  </span>
                  <AssignmentFlagBadge flag={statusFlag(t, row.status)} size="sm" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
