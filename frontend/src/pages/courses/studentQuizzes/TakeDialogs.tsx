/**
 * หน้าต่างของหน้าทำแบบทดสอบ (ขั้น 5.6 ข)
 *
 *   SubmitDialog   ยืนยันส่ง (board "ยืนยันส่ง" C5QuizConfirmSubmit) — บอกข้อที่ยังตอบไม่ครบ + ปุ่มไปที่ข้อนั้น
 *                  + เวลาที่เหลือ (นาฬิกายังเดินระหว่างหน้าต่างเปิด) ; โฟกัส "กลับไปทำต่อ" ก่อน (กติกา ConfirmDialog)
 *   TimeUpDialog   หมดเวลา (board "หมดเวลา" C5QuizTimeUp) — ระบบส่งให้แล้ว ; มีปุ่มเดียวพากลับหน้าแบบทดสอบ
 *                  (board ให้ไป "ดูผล" — หน้าผลมาในขั้น 5.7 ; ตอนนี้พาไปหน้าก่อนเริ่มที่มีการทำที่ผ่านมา)
 */
import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog } from '../../../components/ui'
import { formatDateTime } from '../../../lib/datetime'
import { ClockIcon } from './studentQuizIcons'

/** ข้อที่ยังไม่เรียบร้อยก่อนส่ง */
export type SubmitProblem = {
  /** index ของข้อ (เริ่มที่ 0) */
  index: number
  kind: 'unanswered' | 'partial' | 'unsaved'
  /** ข้อจับคู่ที่ตอบไม่ครบ: จับคู่แล้วกี่คู่ / ทั้งหมดกี่คู่ */
  paired?: number
  pairs?: number
}

type SubmitDialogProps = {
  problems: SubmitProblem[]
  /** เวลาที่เหลือแบบนาฬิกา ; ไม่มีกำหนด = null */
  remaining: string | null
  pending: boolean
  error: string | null
  onJump: (index: number) => void
  onCancel: () => void
  onConfirm: () => void
}

export function SubmitDialog({
  problems,
  remaining,
  pending,
  error,
  onJump,
  onCancel,
  onConfirm,
}: SubmitDialogProps) {
  const { t } = useTranslation()
  const id = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const missing = problems.filter((problem) => problem.kind !== 'unsaved').length

  const problemText = (problem: SubmitProblem) =>
    problem.kind === 'partial'
      ? t('take.problemPartial', { count: problem.paired ?? 0, total: problem.pairs ?? 0 })
      : problem.kind === 'unsaved'
        ? t('take.problemUnsaved')
        : t('take.problemUnanswered')

  return (
    <Dialog
      role="alertdialog"
      layout="center"
      size="xs"
      labelledBy={`${id}-title`}
      describedBy={`${id}-description`}
      initialFocusRef={cancelRef}
      onClose={() => {
        if (!pending) onCancel()
      }}
    >
      <div className="px-5 pt-6 pb-5 lg:px-7 lg:pt-[26px] lg:pb-[22px]">
        <h2 id={`${id}-title`} className="m-0 font-display text-[22px] leading-[1.4] font-semibold">
          {t('take.submitTitle')}
        </h2>
        <p id={`${id}-description`} className="mt-1.5 mb-0 text-[15px] leading-[1.65] text-ink-muted">
          {missing > 0 ? t('take.submitMissing', { count: missing }) : t('take.submitComplete')}
        </p>

        {problems.length > 0 && (
          <ul className="m-0 mt-4 list-none overflow-hidden rounded-[10px] border border-line p-0">
            {problems.map((problem) => (
              <li
                key={problem.index}
                className="flex items-center gap-3 border-line-soft px-3.5 py-2.5 text-sm not-first:border-t"
              >
                <span
                  aria-hidden="true"
                  className={
                    'flex size-7 shrink-0 items-center justify-center rounded-full font-display text-sm font-semibold ' +
                    (problem.kind === 'unanswered' ? 'bg-mute-soft text-mute' : 'bg-warn-soft text-warn')
                  }
                >
                  {problem.index + 1}
                </span>
                <span className="min-w-0 grow">{problemText(problem)}</span>
                <button
                  type="button"
                  onClick={() => onJump(problem.index)}
                  className={
                    'shrink-0 cursor-pointer rounded-control border-0 bg-transparent px-1 py-1 text-sm font-semibold text-brand ' +
                    'underline underline-offset-2 hover:text-brand-hover focus-visible:outline-2 focus-visible:outline-accent'
                  }
                >
                  {t('take.goToQuestion', { number: problem.index + 1 })}
                </button>
              </li>
            ))}
          </ul>
        )}

        {remaining && (
          <p className="mt-3.5 mb-0 flex items-center gap-2 text-[13.5px] text-ink-muted">
            <ClockIcon />
            {t('take.submitClock', { time: remaining })}
          </p>
        )}

        {error && (
          <p role="alert" className="mt-4 mb-0 text-[14.5px] leading-[1.55] text-danger">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          {/* ไม่ disabled ระหว่างรอ (โฟกัสจะได้ไม่หลุดออกจากหน้าต่าง) — แค่ไม่ทำอะไร */}
          <Button
            ref={cancelRef}
            variant="secondary"
            onClick={() => {
              if (!pending) onCancel()
            }}
            aria-disabled={pending || undefined}
          >
            {t('take.keepWorking')}
          </Button>
          <Button onClick={onConfirm} disabled={pending}>
            {pending ? t('take.submitting') : t('take.submit')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

type TimeUpDialogProps = {
  /** เวลาที่ระบบส่งให้ (= เวลาที่ต้องส่ง — backend บันทึกเวลาส่ง = due_at) */
  submittedAt: string | null
  answered: number
  total: number
  onDone: () => void
}

export function TimeUpDialog({ submittedAt, answered, total, onDone }: TimeUpDialogProps) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <Dialog
      role="alertdialog"
      layout="center"
      size="xs"
      labelledBy={`${id}-title`}
      describedBy={`${id}-description`}
      onClose={onDone}
    >
      <div className="flex flex-col items-center px-6 pt-7 pb-6 text-center lg:px-9 lg:pt-8">
        <span
          aria-hidden="true"
          className="flex size-14 items-center justify-center rounded-full bg-warn-soft text-warn [&_svg]:size-6"
        >
          <ClockIcon />
        </span>
        <h2 id={`${id}-title`} className="m-0 mt-4 font-display text-[26px] leading-[1.35] font-semibold">
          {t('take.timeUpTitle')}
        </h2>
        <div id={`${id}-description`} className="mt-2 text-[15px] leading-[1.65]">
          <p className="m-0">{t('take.timeUpBody')}</p>
          <p className="m-0">
            {submittedAt
              ? t('take.timeUpWhen', { date: formatDateTime(submittedAt), answered, total })
              : t('take.timeUpCount', { answered, total })}
          </p>
        </div>
        <p className="mt-3 mb-0 text-[13.5px] leading-[1.6] text-ink-muted">{t('take.timeUpNote')}</p>
        <Button className="mt-6" onClick={onDone}>
          {t('take.backToQuiz')}
        </Button>
      </div>
    </Dialog>
  )
}
