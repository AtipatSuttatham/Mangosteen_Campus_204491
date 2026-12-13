/**
 * "การทำที่ผ่านมา" ในหน้าก่อนเริ่ม (ขั้น 5.6 ก — board "ก่อนเริ่มทำแบบทดสอบ — การทำที่ผ่านมา + ครั้งที่นับ")
 *
 *   จอใหญ่ (ตาราง):  ครั้งที่ │ ส่งเมื่อ │ สถานะ │ คะแนน │
 *                     2      21 พ.ย. … [ส่งแล้ว]                      [☆ ครั้งที่นับ] 7.5 / 10   ดูผล
 *                     1      20 พ.ย. … [⏱ ส่งอัตโนมัติเมื่อหมดเวลา]             6.5 / 10   ดูผล
 *   มือถือ (การ์ด — ตาราง ↔ การ์ดสลับที่ 1024px ตามกติกาข้ามก้อน):
 *                     ครั้งที่ 2  [ส่งแล้ว]                    7.5 / 10
 *                     ส่งเมื่อ 21 พ.ย. …   [☆ ครั้งที่นับ]
 *                     ดูผล
 *
 * - เรียงครั้งล่าสุดก่อน (backend ส่งมาแบบนี้)
 * - ครั้งที่นับ = ครั้งที่ได้คะแนนสูงสุด (ระบบนับครั้งนี้ — block-5.md "ทำได้หลายครั้ง") ; เท่ากันนับครั้งที่ทำก่อน
 * - ครั้งที่ยังทำอยู่: ป้าย "กำลังทำ" ไม่มีเวลาส่ง / คะแนน (—)
 * - "ดูผล" (ขั้น 5.7 ก) → หน้าผลการทำ ที่อยู่เดียวกับหน้าทำ (ส่งแล้ว = แสดงผล) ; ครั้งที่ยังทำอยู่ไม่มีลิงก์
 *   (ทำต่อใช้ปุ่ม "ทำต่อ" ด้านบน) ; ชื่อลิงก์สำหรับโปรแกรมอ่านหน้าจอบอกครั้งที่ ("ดูผลการทำครั้งที่ 2")
 */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { AttemptSummary } from '../../../api/studentQuizzes'
import { StatusBadge } from '../../../components/ui'
import { formatDateTime } from '../../../lib/datetime'
import { ClockIcon, StarIcon } from './studentQuizIcons'
import { countedAttemptId, scoreText } from './studentQuizLabels'

type AttemptHistoryProps = {
  attempts: AttemptSummary[]
  /** คะแนนเต็มของแบบทดสอบ (ตัวหลังของ "7.5 / 10") */
  totalPoints: string
  /** ที่อยู่หน้าผลของการทำ 1 ครั้ง */
  resultPath: (attemptId: number) => string
}

export function AttemptHistory({ attempts, totalPoints, resultPath }: AttemptHistoryProps) {
  const { t } = useTranslation()
  const countedId = countedAttemptId(attempts)
  const headingId = useId()

  const statusBadge = (attempt: AttemptSummary) =>
    attempt.status === 'in_progress' ? (
      <StatusBadge tone="mute" size="sm" icon={<ClockIcon />}>
        {t('studentQuizzes.statusInProgress')}
      </StatusBadge>
    ) : attempt.status === 'auto_submitted' ? (
      <StatusBadge tone="warn" size="sm" icon={<ClockIcon />}>
        {t('studentQuizzes.statusAuto')}
      </StatusBadge>
    ) : (
      <StatusBadge tone="ok" size="sm">
        {t('studentQuizzes.statusSubmitted')}
      </StatusBadge>
    )
  const countedBadge = (
    <StatusBadge tone="ok" size="sm" icon={<StarIcon />}>
      {t('studentQuizzes.counted')}
    </StatusBadge>
  )
  const submitted = (attempt: AttemptSummary) =>
    attempt.submitted_at ? formatDateTime(attempt.submitted_at) : t('studentQuizzes.noValue')
  // ส่งแล้วแต่ยังไม่มีคะแนน = รอผู้สอนตรวจข้ออัตนัย → บอก "รอตรวจ" (ตัวเล็กสีรอง) แทนขีด
  // เพื่อไม่ให้ดูเหมือนคะแนนหาย ; กำลังทำอยู่ยังไม่มีอะไรให้ตรวจ → ขีด
  const score = (attempt: AttemptSummary) =>
    attempt.score !== null && attempt.graded_at !== null ? (
      scoreText(attempt.score, totalPoints)
    ) : attempt.status === 'in_progress' ? (
      t('studentQuizzes.noValue')
    ) : (
      <span className="font-sans text-sm font-normal text-ink-muted">{t('studentQuizzes.pendingGrade')}</span>
    )

  const resultLink = (attempt: AttemptSummary) =>
    attempt.status === 'in_progress' ? null : (
      <Link
        to={resultPath(attempt.id)}
        aria-label={t('studentQuizzes.viewResultLabel', { number: attempt.attempt_number })}
        className="inline-flex h-9 items-center rounded-control px-2 text-[14.5px] font-semibold text-brand hover:bg-track focus-visible:outline-2 focus-visible:outline-accent"
      >
        {t('studentQuizzes.viewResult')}
      </Link>
    )

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-card border border-line bg-surface"
    >
      <h2
        id={headingId}
        className="m-0 px-[18px] pt-[18px] pb-2 font-display text-lg font-semibold lg:px-6 lg:pt-5 lg:pb-1.5 lg:text-xl"
      >
        {t('studentQuizzes.historyHeading')}
      </h2>

      {/* จอใหญ่: ตาราง */}
      <table className="w-full border-collapse max-lg:hidden">
        <thead>
          <tr className="border-b border-line text-left text-sm text-ink-muted">
            <th scope="col" className="py-3 pr-4 pl-6 font-semibold">
              {t('studentQuizzes.colNumber')}
            </th>
            <th scope="col" className="px-4 py-3 font-semibold">
              {t('studentQuizzes.colSubmitted')}
            </th>
            <th scope="col" className="px-4 py-3 font-semibold">
              {t('studentQuizzes.colStatus')}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">
              {t('studentQuizzes.colScore')}
            </th>
            <th scope="col" className="py-3 pr-6 pl-2">
              <span className="sr-only">{t('studentQuizzes.viewResult')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {attempts.map((attempt) => (
            <tr key={attempt.id} className="border-b border-line-soft text-[15px] last:border-b-0">
              <td className="py-3 pr-4 pl-6 tabular-nums">{attempt.attempt_number}</td>
              <td className="px-4 py-3">{submitted(attempt)}</td>
              <td className="px-4 py-3">{statusBadge(attempt)}</td>
              <td className="px-4 py-3 text-right">
                <span className="inline-flex items-center gap-2.5">
                  {attempt.id === countedId && countedBadge}
                  <span className="font-display text-[19px] font-semibold tabular-nums">
                    {score(attempt)}
                  </span>
                </span>
              </td>
              <td className="py-1.5 pr-4 pl-2 text-right">{resultLink(attempt)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* มือถือ: การ์ดละครั้ง */}
      <ul className="m-0 list-none p-0 lg:hidden">
        {attempts.map((attempt) => (
          <li
            key={attempt.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 border-t border-line-soft px-[18px] py-3"
          >
            <span className="flex flex-wrap items-center gap-2">
              <b className="font-semibold">
                {t('studentQuizzes.attemptNumber', { number: attempt.attempt_number })}
              </b>
              {statusBadge(attempt)}
            </span>
            <span className="font-display text-lg font-semibold tabular-nums">{score(attempt)}</span>
            <span className="text-[13.5px] text-ink-muted">
              {t('studentQuizzes.submittedAt', { date: submitted(attempt) })}
            </span>
            <span>{attempt.id === countedId && countedBadge}</span>
            {attempt.status !== 'in_progress' && (
              <span className="-ml-2 col-span-2">{resultLink(attempt)}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
