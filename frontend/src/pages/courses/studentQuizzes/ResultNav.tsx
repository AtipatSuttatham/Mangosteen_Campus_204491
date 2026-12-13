/**
 * รายการข้อของหน้าผลการทำ (ขั้น 5.7 ก — board "ผลการทำ แสดงรายข้อ" กล่อง "รายการข้อ")
 * หน้าตาเหมือนรายการข้อของหน้าทำ (QuestionNav) แต่สีบอก "ผล" แทน "ตอบแล้วหรือยัง":
 *
 *   ถูก 3 ข้อ ผิด 1 ข้อ ถูกบางส่วน 1 ข้อ
 *   [1] [2] [3] [4] [5]          ← เขียว = ถูก ; แดง = ผิดหรือไม่ได้ตอบ ; ส้ม = ถูกบางส่วน
 *   ■ ถูก  ■ ผิด หรือไม่ได้ตอบ  ■ ถูกบางส่วน       ข้อที่กำลังดูมีวงรอบ
 *
 * ใช้ 2 ที่: จอใหญ่ = กล่องด้านขวา (ติดจอตอนเลื่อน) ; มือถือ = แผ่นที่เลื่อนขึ้นจากล่างเมื่อกด "ข้อ N จาก M"
 * ชื่อปุ่มสำหรับโปรแกรมอ่านหน้าจอบอกผลด้วย ("ไปข้อ 2 ผิด") — สีอย่างเดียวคนตาบอดสีแยกไม่ได้
 * (ป้าย "ผู้สอนตรวจข้อเขียนแล้ว" สีเทาใน board มาพร้อมข้ออัตนัย — ก้อน 5 ส่วนที่ 2)
 */
import { useTranslation } from 'react-i18next'
import type { ResultKind } from '../../../api/studentQuizzes'
import { resultTone, type ResultCounts, type ResultTone } from './resultLabels'

const TONE_CLASS: Record<ResultTone, string> = {
  ok: 'border-ok-soft bg-ok-soft text-ok',
  bad: 'border-bad-soft bg-bad-soft text-bad',
  part: 'border-warn-soft bg-warn-soft text-warn',
}

type ResultNavProps = {
  kinds: ResultKind[]
  /** ข้อที่กำลังดูอยู่ (index เริ่มที่ 0) */
  current: number
  onJump: (index: number) => void
  /** คอลัมน์ของปุ่มเลข: จอใหญ่ 5 (กล่องกว้าง 300px) ; แผ่นมือถือ 6 */
  columns?: 5 | 6
}

export function ResultNav({ kinds, current, onJump, columns = 5 }: ResultNavProps) {
  const { t } = useTranslation()
  const kindName: Record<ResultKind, string> = {
    correct: t('result.flagCorrect'),
    wrong: t('result.flagWrong'),
    partial: t('result.flagPartial'),
    unanswered: t('result.flagUnanswered'),
  }
  const legend: [ResultTone, string][] = [
    ['ok', t('result.legendCorrect')],
    ['bad', t('result.legendWrong')],
    ['part', t('result.legendPartial')],
  ]
  return (
    <div className="flex flex-col gap-4">
      <ol className={`m-0 grid list-none gap-2 p-0 ${columns === 6 ? 'grid-cols-6' : 'grid-cols-5'}`}>
        {kinds.map((kind, index) => (
          <li key={index} className="flex justify-center">
            <button
              type="button"
              onClick={() => onJump(index)}
              aria-label={t('result.navLabel', { number: index + 1, state: kindName[kind] })}
              aria-current={index === current ? 'true' : undefined}
              className={
                'size-11 cursor-pointer rounded-control border p-0 text-[14.5px] font-semibold tabular-nums hover:border-brand ' +
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                TONE_CLASS[resultTone(kind)] +
                // ข้อที่กำลังดู: วงม่วงรอบนอก (เว้นช่องขาว 2px ให้แยกจากกรอบของปุ่ม) — เหมือนหน้าทำ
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
        {legend.map(([tone, label]) => (
          <li key={tone} className="flex items-center gap-2">
            <i className={`size-4 rounded-[4px] border ${TONE_CLASS[tone]}`} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** "ถูก 3 ข้อ ผิด 1 ข้อ ถูกบางส่วน 1 ข้อ" (short = แถบบนของมือถือ "ถูก 3 ผิด 1 บางส่วน 1") */
export function ResultCountsText({ counts, short = false }: { counts: ResultCounts; short?: boolean }) {
  const { t } = useTranslation()
  return (
    <span className="text-sm text-ink-muted">
      {short ? t('result.countsShort', counts) : t('result.countsSummary', counts)}
    </span>
  )
}
