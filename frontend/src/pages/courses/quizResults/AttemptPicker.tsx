/**
 * แถบเลือกการทำแต่ละครั้งในหน้า "ดู" ของผู้สอน (ขั้น 5.7 ข — board C5QuizAttemptView / มือถือ)
 *
 *   จอใหญ่: การ์ดเรียงแนวนอน (ขึ้นบรรทัดใหม่เมื่อเต็ม)   มือถือ: ตาราง 3 ช่องต่อแถว ป้ายแบบสั้น
 *   ┌ครั้งที่ 3──────┐ ┏ครั้งที่ 2━━━━┓ ┌ครั้งที่ 1─────────────┐
 *   │–              │ ┃5 / 8       ┃ │3 / 8                 │
 *   │⏱ กำลังทำ เหลือ 8 นาที│ ┃☆ ครั้งที่นับ ┃ │⏱ ส่งอัตโนมัติเมื่อหมดเวลา │
 *   └───────────────┘ ┗━━━━━━━━━━━━┛ └──────────────────────┘
 *
 * - ครั้งที่เลือกอยู่ = กรอบม่วงหนา + aria-current ; เลือกครั้งอื่น = ลิงก์ (?attempt=id ในที่อยู่ — รีเฟรช /
 *   คัดลอกลิงก์ยังเปิดครั้งเดิม)
 * - ครั้งที่ยังทำอยู่กดไม่ได้ (คฟ1 — ดูได้หลังส่งเท่านั้น) : เป็นข้อความธรรมดา ไม่ใช่ลิงก์ที่ปิดไว้
 *   (โปรแกรมอ่านหน้าจออ่านว่า "กำลังทำอยู่ ดูได้หลังผู้เรียนส่ง")
 * - เรียงครั้งล่าสุดก่อน (ตามที่ backend ส่ง — เหมือนตารางการทำที่ผ่านมาของผู้เรียน)
 */
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { AttemptSummary } from '../../../api/studentQuizzes'
import { StatusBadge } from '../../../components/ui'
import { formatPoints } from '../quizzes/quizLabels'
import { ClockIcon, StarIcon } from '../studentQuizzes/studentQuizIcons'
import { minutesLeft } from './resultsLabels'

type Props = {
  attempts: AttemptSummary[]
  selectedId: number | null
  countedId: number | null
  totalPoints: string
  serverNow: string
  hrefFor: (attemptId: number) => string
}

const CARD =
  'flex min-w-0 flex-col gap-0.5 rounded-xl border bg-surface px-3 py-2.5 text-ink no-underline lg:min-w-[168px] lg:gap-1 lg:px-4 lg:py-3'

export function AttemptPicker({ attempts, selectedId, countedId, totalPoints, serverNow, hrefFor }: Props) {
  const { t } = useTranslation()
  const total = formatPoints(totalPoints)

  return (
    <nav aria-label={t('quizResults.attemptsNav')}>
      {/* มือถือ: การ์ดกว้างอย่างน้อย 100px — จอ 390px ได้ 3 ใบต่อแถวตาม board ; จอ 320px เหลือ 2 ใบ
          (3 ใบที่ 320px แคบจนป้าย "ครั้งที่นับ" / "หมดเวลา" ล้นออกนอกการ์ด — พบตอนทดสอบใน Chrome) */}
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-2 p-0 lg:flex lg:flex-wrap lg:gap-2.5">
        {attempts.map((attempt) => {
          const title = (
            <b className="text-sm font-semibold lg:text-[14.5px]">
              {t('quizResults.attemptN', { number: attempt.attempt_number })}
            </b>
          )
          if (attempt.status === 'in_progress') {
            const left = attempt.due_at ? minutesLeft(attempt.due_at, serverNow) : null
            return (
              <li key={attempt.id} className="contents">
                <div className={`${CARD} border-line bg-canvas text-ink-muted`}>
                  {/* aria-label บน div ธรรมดาโปรแกรมอ่านหน้าจอบางตัวไม่อ่าน — ใช้ข้อความซ่อนแทน */}
                  <span className="sr-only">
                    {t('quizResults.attemptOpenLabel', { number: attempt.attempt_number })}
                  </span>
                  <span aria-hidden="true">{title}</span>
                  <span aria-hidden="true" className="font-display text-xl font-semibold">
                    {t('quizResults.noValue')}
                  </span>
                  <span aria-hidden="true" className="flex">
                    <StatusBadge tone="mute" size="sm" icon={<ClockIcon />}>
                      <span className="lg:hidden">{t('quizResults.statusInProgress')}</span>
                      <span className="max-lg:hidden">
                        {left === null
                          ? t('quizResults.statusInProgress')
                          : t('quizResults.statusInProgressLeft', { minutes: left })}
                      </span>
                    </StatusBadge>
                  </span>
                </div>
              </li>
            )
          }
          const selected = attempt.id === selectedId
          const score = formatPoints(attempt.score ?? '0')
          return (
            <li key={attempt.id} className="contents">
              <Link
                to={hrefFor(attempt.id)}
                replace
                aria-current={selected ? 'true' : undefined}
                aria-label={t('quizResults.attemptScoreLabel', {
                  number: attempt.attempt_number,
                  score,
                  total,
                })}
                className={
                  `${CARD} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ` +
                  // ครั้งที่เลือก: กรอบหนา 2px — ลดระยะด้านในลง 1px ให้ขนาดการ์ดเท่าเดิม (ไม่กระตุกตอนสลับ)
                  (selected
                    ? 'border-2 border-brand bg-canvas-soft px-[11px] py-[9px] lg:px-[15px] lg:py-[11px]'
                    : 'border-line hover:border-brand')
                }
              >
                {title}
                <span aria-hidden="true" className="font-display text-xl font-semibold tabular-nums">
                  {score}
                  <small className="ml-1 font-sans text-[13px] font-normal text-ink-muted">
                    {t('quizResults.outOf', { total })}
                  </small>
                </span>
                {attempt.id === countedId && (
                  <StatusBadge tone="ok" size="sm" icon={<StarIcon />} className="self-start">
                    {t('quizResults.counted')}
                  </StatusBadge>
                )}
                {attempt.status === 'auto_submitted' && (
                  <StatusBadge tone="warn" size="sm" icon={<ClockIcon />} className="self-start">
                    <span className="lg:hidden">{t('quizResults.autoSubmittedShort')}</span>
                    <span className="max-lg:hidden">{t('quizResults.autoSubmitted')}</span>
                  </StatusBadge>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
