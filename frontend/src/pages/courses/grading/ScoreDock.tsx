/**
 * แถบคะแนนของหน้าตรวจ (ขั้น 6.6 ข) — ตาม .dockr ใน board C6Grading (จอใหญ่) / C6GradingMobile (มือถือ)
 *
 *   จอใหญ่ (ตรึงล่างจอภายในการ์ดของคนที่เปิดอยู่ — position: sticky):
 *     คะแนน [ 9 ] จาก 10 │ ข้อเสนอแนะถึงผู้เรียน (ไม่บังคับ) [............]
 *     [บันทึกและไปคนถัดไป] [บันทึก]  ผู้เรียนเห็นคะแนนทันทีที่บันทึก
 *   มือถือ:
 *     การ์ด: ข้อเสนอแนะ [....] / [บันทึกโดยยังไม่ไปคนถัดไป] / ผู้เรียนเห็นคะแนนทันทีที่บันทึก
 *     แถบล่างจอ (position: fixed): คะแนน [ 9 ] / 10 [บันทึกและไปคนถัดไป]
 *
 * ปุ่มหลัก "บันทึกและไปคนถัดไป" มีอันเดียวเสมอ — ย้ายที่ตามขนาดจอด้วย useIsDesktop (ไม่ซ่อนอันซ้ำด้วย CSS)
 * Enter ในช่องคะแนน = "บันทึก" เฉย ๆ (ไม่เปลี่ยนคนโดยไม่ตั้งใจ)
 * ระหว่างบันทึก ปุ่มใช้ aria-disabled (Chrome ทิ้งโฟกัสของปุ่ม disabled ไปต้นหน้า — กภ1)
 * ส่วนทำงานอยู่ใน useGradeForm.ts
 */
import { useId, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { errorMessage, fieldErrorMessage } from '../../../api/errors'
import type { GradingSubmission } from '../../../api/grading'
import { Button, StatusBadge } from '../../../components/ui'
import { formatDateTime } from '../../../lib/datetime'
import { Notice, type NoticeValue } from '../courseBits'
import { CheckIcon } from '../icons'
import { formatPoints } from '../quizzes/quizLabels'
import { FEEDBACK_MAX } from './gradingLabels'
import type { GradeForm } from './useGradeForm'

const LOCKED = 'aria-disabled:cursor-wait aria-disabled:opacity-70'
const SHADOW = 'shadow-[0_-8px_20px_color-mix(in_srgb,var(--color-ink)_8%,transparent)]'

export function ScoreDock({
  form,
  maxScore,
  submission,
  desktop,
  notice,
  onSave,
  onSaveAndNext,
}: {
  form: GradeForm
  maxScore: string
  submission: GradingSubmission
  desktop: boolean
  /** ผลการบันทึกล่าสุดที่ต้องบอก (เช่น ตรวจครบทุกคนแล้ว) */
  notice: NoticeValue | null
  onSave: () => void
  onSaveAndNext: () => void
}) {
  const { t } = useTranslation()
  const ids = useId()
  const scoreId = `${ids}-score`
  const scoreErrorId = `${ids}-score-error`
  const feedbackId = `${ids}-feedback`
  const max = formatPoints(maxScore)
  const scoreMessage = form.scoreError ? fieldErrorMessage(form.scoreError) : undefined
  const feedbackMessage = form.feedbackError ? fieldErrorMessage(form.feedbackError) : undefined

  function submit(event: FormEvent) {
    event.preventDefault()
    onSave()
  }

  const scoreInput = (
    <input
      id={scoreId}
      inputMode="decimal"
      autoComplete="off"
      value={form.score}
      onChange={(event) => form.changeScore(event.target.value)}
      aria-invalid={scoreMessage ? true : undefined}
      aria-describedby={scoreMessage ? scoreErrorId : undefined}
      className={
        'h-[46px] rounded-control border bg-surface text-[17px] text-ink focus:outline-2 focus:outline-offset-1 ' +
        'focus:outline-brand ' +
        (scoreMessage ? 'border-danger ' : 'border-field ') +
        (desktop ? 'w-[86px] px-3.5' : 'w-[60px] px-2.5 text-center')
      }
    />
  )

  const primary = (
    <Button
      aria-disabled={form.saving || undefined}
      // มือถือ: ปุ่มกว้างเท่าที่เหลือในแถบล่าง — จอ 320px ข้อความยาวกว่าปุ่ม จึงให้ขึ้นบรรทัดใหม่ได้แทนการถูกตัด
      // (! = ชนะ whitespace-nowrap ของปุ่มมาตรฐาน)
      className={`${LOCKED} ${desktop ? '' : 'min-w-0 grow px-2.5 text-center leading-[1.3] whitespace-normal!'}`}
      onClick={onSaveAndNext}
    >
      {form.saving ? t('grading.saving') : t('grading.saveAndNext')}
    </Button>
  )

  const secondary = (
    <Button
      type="submit"
      variant="secondary"
      aria-disabled={form.saving || undefined}
      className={`${LOCKED} ${desktop ? 'h-[46px]' : 'w-full'}`}
    >
      {desktop ? t('grading.save') : t('grading.saveStay')}
    </Button>
  )

  const feedbackField = (
    <div className="flex min-w-0 grow flex-col gap-1.5">
      <label htmlFor={feedbackId} className="text-[15px] font-semibold">
        {t('grading.feedbackLabel')}{' '}
        <span className="text-[13.5px] font-normal text-ink-muted">{t('grading.optional')}</span>
      </label>
      <textarea
        id={feedbackId}
        rows={desktop ? 2 : 3}
        maxLength={FEEDBACK_MAX}
        value={form.feedback}
        onChange={(event) => form.changeFeedback(event.target.value)}
        aria-invalid={feedbackMessage ? true : undefined}
        className={
          'w-full resize-y rounded-control border border-field bg-surface px-3.5 py-2 text-[15px] leading-[1.6] ' +
          'text-ink focus:outline-2 focus:outline-offset-1 focus:outline-brand'
        }
      />
      {feedbackMessage && <p className="m-0 text-[13.5px] font-semibold text-danger">{feedbackMessage}</p>}
    </div>
  )

  const scoreError = scoreMessage && (
    <p id={scoreErrorId} className="m-0 text-[13.5px] font-semibold text-danger">
      {scoreMessage}
    </p>
  )

  const status = (
    <StatusLine form={form} submission={submission} notice={notice}>
      {t('grading.studentSeesRightAway')}
    </StatusLine>
  )

  if (desktop) {
    return (
      <form
        onSubmit={submit}
        noValidate
        className={`sticky bottom-0 z-10 -mx-6 mt-auto -mb-5 flex flex-col gap-3 rounded-b-card border-t border-line bg-surface px-6 pt-3.5 pb-4 ${SHADOW}`}
      >
        <div className="flex items-start gap-5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={scoreId} className="text-[15px] font-semibold">
              {t('grading.scoreLabel')}
            </label>
            <div className="flex items-center gap-2">
              {scoreInput}
              <span className="text-sm whitespace-nowrap text-ink-muted">
                {t('grading.scoreOf', { max })}
              </span>
            </div>
            {scoreError}
          </div>
          {feedbackField}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {primary}
          {secondary}
          {status}
        </div>
      </form>
    )
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
    >
      {feedbackField}
      {secondary}
      {status}
      {/* แถบล่างจอ: ช่องคะแนน + ปุ่มหลัก (board C6GradingMobile) — อยู่ในฟอร์มเดียวกัน กด Enter ได้เหมือนกัน */}
      <div
        className={`fixed inset-x-0 bottom-0 z-20 flex flex-col gap-1 border-t border-line bg-surface px-4 pt-3 pb-3.5 ${SHADOW}`}
      >
        <div className="flex items-center gap-2">
          <label htmlFor={scoreId} className="text-[15px] font-semibold">
            {t('grading.scoreLabel')}
          </label>
          {scoreInput}
          <span className="text-sm whitespace-nowrap text-ink-muted">{t('grading.scoreSlash', { max })}</span>
          {primary}
        </div>
        {scoreError}
      </div>
    </form>
  )
}

/** บรรทัดสถานะใต้ปุ่ม: ผลการบันทึก / ป้าย "บันทึกแล้ว" / ตรวจเมื่อไรโดยใคร / ข้อความคงที่ */
function StatusLine({
  form,
  submission,
  notice,
  children,
}: {
  form: GradeForm
  submission: GradingSubmission
  notice: NoticeValue | null
  children: ReactNode
}) {
  const { t } = useTranslation()
  const graded =
    submission.status === 'graded' && submission.graded_at
      ? submission.graded_by_name
        ? t('grading.gradedBy', {
            date: formatDateTime(submission.graded_at),
            name: submission.graded_by_name,
          })
        : t('grading.gradedAt', { date: formatDateTime(submission.graded_at) })
      : null
  return (
    <div className="flex min-w-0 flex-col gap-1.5 max-lg:items-center max-lg:text-center lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-3">
      {form.justSaved && (
        // role=status: โปรแกรมอ่านหน้าจออ่านทันทีที่ป้ายขึ้น
        <span role="status">
          <StatusBadge tone="ok" size="sm" icon={<CheckIcon />}>
            {t('grading.saved')}
          </StatusBadge>
        </span>
      )}
      <span className="text-[13.5px] text-ink-muted">{children}</span>
      {graded && <span className="text-[13.5px] text-ink-muted">{graded}</span>}
      {form.errorCode && (
        <div className="w-full">
          <Notice
            notice={{
              tone: 'bad',
              text:
                form.errorCode === 'submission_changed'
                  ? errorMessage(form.errorCode)
                  : t('grading.saveFailed', { reason: errorMessage(form.errorCode) }),
            }}
          />
        </div>
      )}
      {notice && (
        <div className="w-full">
          <Notice notice={notice} />
        </div>
      )}
    </div>
  )
}
