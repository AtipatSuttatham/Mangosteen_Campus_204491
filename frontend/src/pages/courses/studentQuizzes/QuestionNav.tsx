/**
 * รายการข้อของหน้าทำแบบทดสอบ (ขั้น 5.6 ข — ขฟ1) — ใช้ 2 ที่:
 *   จอใหญ่: กล่องด้านขวา (ติดจอตอนเลื่อน) ; มือถือ: แผ่นที่เลื่อนขึ้นจากล่างเมื่อกด "ข้อ N จาก M"
 *
 *   รายการข้อ
 *   ตอบครบ 4 จาก 6 ข้อ
 *   ▬▬▬▬▬▬▬▬▬▬░░░░░                         ← แถบความคืบหน้า (เฉพาะจอใหญ่ — มือถืออยู่ในแถบบน)
 *   [1] [2] [3] [4] [5]                      ← ทึบ = ตอบแล้ว ; กรอบประ = ตอบยังไม่ครบ ; ขาว = ยังไม่ตอบ
 *   [6]                                         ข้อที่กำลังดูมีวงรอบ
 *   ■ ตอบแล้ว  ⬚ ตอบยังไม่ครบ  □ ยังไม่ตอบ
 *
 * ชื่อปุ่มสำหรับโปรแกรมอ่านหน้าจอบอกสถานะด้วย ("ข้อ 3 ตอบยังไม่ครบ") — สีอย่างเดียวคนตาบอดสีแยกไม่ได้
 */
import { useTranslation } from 'react-i18next'
import type { AnswerState } from './takeLabels'

const STATE_CLASS: Record<AnswerState, string> = {
  answered: 'border border-track bg-track font-semibold text-brand',
  partial: 'border-[1.5px] border-dashed border-brand bg-surface font-semibold text-brand',
  unanswered: 'border border-line bg-surface text-ink-muted',
}

type QuestionNavProps = {
  states: AnswerState[]
  /** ข้อที่กำลังดูอยู่ (index เริ่มที่ 0) */
  current: number
  onJump: (index: number) => void
  /** คอลัมน์ของปุ่มเลข: จอใหญ่ 5 (กล่องกว้าง 300px) ; แผ่นมือถือ 6 */
  columns?: 5 | 6
}

export function QuestionNav({ states, current, onJump, columns = 5 }: QuestionNavProps) {
  const { t } = useTranslation()
  const stateName: Record<AnswerState, string> = {
    answered: t('take.stateAnswered'),
    partial: t('take.statePartial'),
    unanswered: t('take.stateUnanswered'),
  }
  return (
    <div className="flex flex-col gap-4">
      <ol className={`m-0 grid list-none gap-2 p-0 ${columns === 6 ? 'grid-cols-6' : 'grid-cols-5'}`}>
        {states.map((state, index) => (
          <li key={index} className="flex justify-center">
            <button
              type="button"
              onClick={() => onJump(index)}
              aria-label={t('take.navLabel', { number: index + 1, state: stateName[state] })}
              aria-current={index === current ? 'true' : undefined}
              className={
                'size-11 cursor-pointer rounded-control p-0 text-[14.5px] tabular-nums hover:border-brand ' +
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                STATE_CLASS[state] +
                // ข้อที่กำลังดู: วงม่วงรอบนอก (เว้นช่องขาว 2px ให้แยกจากกรอบของปุ่ม)
                (index === current
                  ? ' shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-brand)]'
                  : '')
              }
            >
              {index + 1}
            </button>
          </li>
        ))}
      </ol>
      <ul aria-hidden="true" className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px] text-ink-muted">
        {(['answered', 'partial', 'unanswered'] as const).map((state) => (
          <li key={state} className="flex items-center gap-2">
            <i className={`size-4 rounded-[4px] ${STATE_CLASS[state]}`} />
            {stateName[state]}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** "ตอบครบ 4 จาก 6 ข้อ" + แถบความคืบหน้า (นับเฉพาะข้อที่ตอบครบ) */
export function AnsweredProgress({ answered, total }: { answered: number; total: number }) {
  const { t } = useTranslation()
  const percent = total === 0 ? 0 : Math.round((answered / total) * 100)
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm text-ink-muted">{t('take.answeredOf', { count: answered, total })}</p>
      <div
        role="progressbar"
        aria-label={t('take.progressLabel')}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={answered}
        className="h-1.5 overflow-hidden rounded-full bg-track"
      >
        <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
