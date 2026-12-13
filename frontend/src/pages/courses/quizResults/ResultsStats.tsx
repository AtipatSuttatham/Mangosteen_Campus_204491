/**
 * ตัวเลขสรุปบนแท็บ "ผลการทำ" (ขั้น 5.7 ข — board C5QuizAttempts / C5QuizAttemptsMobile)
 *
 *   ทำแล้ว 38 จาก 42 คน │ กำลังทำอยู่ 2 คน │ คะแนนที่นับ เฉลี่ย 7.2 จาก 10
 *
 * - 3 ช่องในแถวเดียวทั้งจอใหญ่และมือถือ (มือถือใช้ป้ายสั้น "/ 42 คน" — ตรวจ wireframe รอบ 2: 2×2 มีช่องโหว่)
 * - ไม่มีช่อง "ข้อเขียนรอตรวจ" จนถึงก้อน 5 ส่วนที่ 2 (คฝ1)
 * - ตัวเลขไม่ขึ้นกับคำค้น / ตัวกรอง (backend คิดจากรายชื่อทั้งหมด)
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { ResultSummary } from '../../../api/quizResults'
import { formatPoints } from '../quizzes/quizLabels'

const formatCount = (value: number) => value.toLocaleString('th-TH')

export function ResultsStats({ summary, totalPoints }: { summary: ResultSummary; totalPoints: string }) {
  const { t } = useTranslation()
  const total = formatPoints(totalPoints)
  return (
    <dl
      aria-label={t('quizResults.statsLabel')}
      className="m-0 grid grid-cols-3 overflow-hidden rounded-card border border-line bg-surface"
    >
      <Stat
        label={t('quizResults.statDone')}
        value={formatCount(summary.done)}
        unit={t('quizResults.statDoneOf', { total: formatCount(summary.enrolled) })}
        unitShort={t('quizResults.statDoneOfShort', { total: formatCount(summary.enrolled) })}
      />
      <Stat
        label={
          <>
            <span className="lg:hidden">{t('quizResults.statInProgressShort')}</span>
            <span className="max-lg:hidden">{t('quizResults.statInProgress')}</span>
          </>
        }
        value={formatCount(summary.in_progress)}
        unit={t('quizResults.statPeople')}
      />
      <Stat
        label={
          <>
            <span className="lg:hidden">{t('quizResults.statAverageShort')}</span>
            <span className="max-lg:hidden">{t('quizResults.statAverage')}</span>
          </>
        }
        value={
          summary.average_score === null ? t('quizResults.noValue') : formatPoints(summary.average_score)
        }
        unit={t('quizResults.statAverageOf', { total })}
        unitShort={t('quizResults.statAverageOfShort', { total })}
      />
    </dl>
  )
}

function Stat({
  label,
  value,
  unit,
  unitShort = unit,
}: {
  label: ReactNode
  value: string
  unit: string
  unitShort?: string
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 px-3 py-3 not-first:border-l not-first:border-line-soft lg:px-[22px] lg:py-4">
      <dt className="text-[13px] text-ink-muted lg:text-[13.5px]">{label}</dt>
      <dd className="m-0 font-display text-[22px] font-semibold tabular-nums lg:text-2xl">
        {value}
        <small className="ml-1 font-sans text-[12.5px] font-medium text-ink-muted lg:text-[13.5px]">
          <span className="lg:hidden">{unitShort}</span>
          <span className="max-lg:hidden">{unit}</span>
        </small>
      </dd>
    </div>
  )
}
