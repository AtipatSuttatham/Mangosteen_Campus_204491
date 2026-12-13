/**
 * รายชื่อผู้เรียน + ผลในแท็บ "ผลการทำ" (ขั้น 5.7 ข — board C5QuizAttempts / C5QuizAttemptsMobile)
 *
 *   จอใหญ่ (≥ 1024px) = ตาราง: ผู้เรียน / ทำไปแล้ว / คะแนนที่นับ / สถานะ / [ดู]
 *   มือถือ = การ์ดทีละคน — **ทั้งการ์ดเป็นลิงก์** มีลูกศร › (ตรวจ wireframe รอบ 2: ปุ่ม "ดู" ตัวเล็กกดยาก)
 *
 * - "ดู" มีเฉพาะคนที่มีครั้งที่ส่งแล้ว (best_score ไม่ว่าง) — คนที่กำลังทำครั้งแรกยังดูไม่ได้ (คฟ1)
 * - ป้ายสถานะ: ส่งแล้ว (เขียว — คบ1) / กำลังทำ เหลือ x นาที (เทา) / ยังไม่ทำ (เทา) ; ไม่มี "รอตรวจ" (คฝ1)
 * - "เหลือ x นาที" คิดจาก server_now ของคำตอบ (นาฬิกาเครื่องผู้สอนอาจเพี้ยน)
 */
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { ResultRow } from '../../../api/quizResults'
import { StatusBadge } from '../../../components/ui'
import { CheckIcon, ChevronIcon } from '../icons'
import { formatPoints } from '../quizzes/quizLabels'
import { ClockIcon } from '../studentQuizzes/studentQuizIcons'
import { minutesLeft, studentName } from './resultsLabels'

/** หัวตารางและช่องข้อมูล (แบบเดียวกับแท็บผู้เรียน) */
const TH = 'border-b border-line px-4 py-3 text-left text-sm font-semibold whitespace-nowrap text-ink-muted'
const TD = 'border-b border-line-soft px-4 py-3 align-middle text-[15px]'

type Props = {
  rows: ResultRow[]
  serverNow: string
  viewHref: (row: ResultRow) => string
}

export function ResultsTable({ rows, serverNow, viewHref }: Props) {
  const { t } = useTranslation()

  const status = (row: ResultRow) => {
    if (row.status === 'submitted') {
      return (
        <StatusBadge tone="ok" size="sm" icon={<CheckIcon />}>
          {t('quizResults.statusSubmitted')}
        </StatusBadge>
      )
    }
    if (row.status === 'in_progress') {
      return (
        <StatusBadge tone="mute" size="sm" icon={<ClockIcon />}>
          {row.in_progress_due_at
            ? t('quizResults.statusInProgressLeft', {
                minutes: minutesLeft(row.in_progress_due_at, serverNow),
              })
            : t('quizResults.statusInProgress')}
        </StatusBadge>
      )
    }
    return (
      <StatusBadge tone="mute" size="sm">
        {t('quizResults.statusNotStarted')}
      </StatusBadge>
    )
  }
  const score = (row: ResultRow) =>
    row.best_score === null ? t('quizResults.noValue') : formatPoints(row.best_score)
  const canView = (row: ResultRow) => row.best_score !== null

  return (
    <>
      <table className="hidden w-full table-fixed border-collapse lg:table">
        <colgroup>
          <col />
          <col className="w-[120px]" />
          <col className="w-[130px]" />
          <col className="w-[230px]" />
          <col className="w-[80px]" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={`${TH} pl-6`}>
              {t('quizResults.columnStudent')}
            </th>
            <th scope="col" className={TH}>
              {t('quizResults.columnCount')}
            </th>
            <th scope="col" className={`${TH} text-right`}>
              {t('quizResults.columnScore')}
            </th>
            <th scope="col" className={TH}>
              {t('quizResults.columnStatus')}
            </th>
            <th scope="col" className={TH}>
              <span className="sr-only">{t('quizResults.columnActions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.student.id} className="last:[&>td]:border-b-0">
              <td className={`${TD} pl-6 wrap-anywhere`}>
                <div className="font-semibold">{studentName(row.student)}</div>
                <div className="text-[13px] leading-[1.6] text-ink-muted">
                  {row.student.student_or_staff_id}
                </div>
              </td>
              <td className={TD}>
                {row.attempt_count > 0
                  ? t('quizResults.times', { count: row.attempt_count })
                  : t('quizResults.noValue')}
              </td>
              <td className={`${TD} text-right font-display text-lg font-semibold tabular-nums`}>
                {score(row)}
              </td>
              <td className={TD}>{status(row)}</td>
              <td className={`${TD} pr-6 text-right`}>
                {canView(row) && (
                  <Link
                    to={viewHref(row)}
                    aria-label={t('quizResults.viewLabel', { name: studentName(row.student) })}
                    className="inline-flex h-10 items-center px-2 font-semibold"
                  >
                    {t('quizResults.view')}
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="m-0 flex list-none flex-col gap-2.5 p-0 lg:hidden">
        {rows.map((row) => {
          const body = (
            <>
              <div className="min-w-0">
                <div className="font-semibold wrap-anywhere">{studentName(row.student)}</div>
                <div className="text-[13px] leading-[1.6] text-ink-muted">
                  {row.student.student_or_staff_id}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[12.5px] whitespace-nowrap text-ink-muted">
                  {t('quizResults.columnScore')}
                </div>
                <span className="font-display text-xl font-semibold tabular-nums">{score(row)}</span>
              </div>
              {/* ลูกศรบอกว่ากดได้ — แถวที่ดูไม่ได้เว้นที่ว่างไว้ให้ตัวเลขตรงกันทุกการ์ด */}
              <span
                className={`row-span-2 flex ${canView(row) ? 'text-brand' : 'invisible'}`}
                aria-hidden="true"
              >
                <ChevronIcon />
              </span>
              <div className="col-span-2 flex flex-wrap items-center gap-2">
                {row.attempt_count > 0 && (
                  <span className="text-[13.5px] text-ink-muted">
                    {t('quizResults.timesDone', { count: row.attempt_count })}
                  </span>
                )}
                {status(row)}
              </div>
            </>
          )
          const card =
            'grid grid-cols-[minmax(0,1fr)_auto_20px] items-center gap-x-3 gap-y-1.5 rounded-card border border-line bg-surface py-3.5 pr-3 pl-4 text-ink no-underline'
          return (
            <li key={row.student.id}>
              {canView(row) ? (
                <Link
                  to={viewHref(row)}
                  aria-label={t('quizResults.viewLabel', { name: studentName(row.student) })}
                  className={`${card} hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
                >
                  {body}
                </Link>
              ) : (
                <div className={card}>{body}</div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
