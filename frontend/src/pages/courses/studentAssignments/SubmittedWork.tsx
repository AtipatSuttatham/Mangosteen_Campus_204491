/**
 * ส่วน "งานที่ส่งแล้ว" + กล่องคะแนน + กล่องปิดรับ ของหน้าส่งงาน (ขั้น 6.5 ข) — ตาม board แถวก้อน 6:
 * C6Submitted (ส่งแล้ว รอตรวจ), C6Graded (ตรวจแล้ว), C6SubmitClosed (ปิดรับแล้วและยังไม่ได้ส่ง)
 *
 *   SubmittedWork:  งานที่ส่งแล้ว [ส่งตรงเวลา]
 *                   [📄] calculate_gpa.py  4 KB  ดาวน์โหลด
 *                   ┌ หมายเหตุถึงผู้สอน … ┐
 *                   [เปลี่ยนไฟล์ที่ส่ง]  เปลี่ยนได้จนกว่าผู้สอนจะตรวจ …     ← ยังส่งใหม่ได้
 *                   เหตุผลที่ส่งใหม่ไม่ได้ (ปิดรับ / ยกเลิกเผยแพร่ / วิชาปิด)   ← ส่งใหม่ไม่ได้ (ยกเว้นตรวจแล้ว — กล่องข้างบอกแล้ว)
 *   GradeSummary:   คะแนนที่ได้ 9 / 10 │ ข้อเสนอแนะจากผู้สอน …
 *   ClosedNotice:   ⓘ ปิดรับงานแล้ว / เหตุผล
 *
 * โฟกัส: ส่งสำเร็จ → ฟอร์มหายไป → หัว "งานที่ส่งแล้ว" (กติกาโฟกัส — สิ่งที่โฟกัสอยู่หายไป → โฟกัสหัวข้อ)
 */
import { useEffect, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { errorMessage } from '../../../api/errors'
import type { MySubmission, StudentAssignment, SubmitBlock } from '../../../api/studentAssignments'
import { Button } from '../../../components/ui'
import { Notice } from '../courseBits'
import { InfoIcon } from '../icons'
import { formatPoints } from '../quizzes/quizLabels'
import { AssignmentFlagBadge } from './AssignmentFlagBadge'
import { DownloadRow } from './FileRows'
import { punctualityFlag } from './studentAssignmentLabels'
import type { SubmitFeedback } from './useSubmission'

/** เหตุผลที่ส่งใหม่ไม่ได้ (มีงานที่ส่งแล้ว) — ตรวจแล้วไม่ต้องบอกซ้ำ (กล่องสถานะบอก "เปลี่ยนไฟล์ไม่ได้แล้ว") */
const LOCKED_REASON = {
  submission_closed: 'studentAssignments.lockedClosed',
  assignment_not_published: 'studentAssignments.lockedUnpublished',
  course_closed: 'studentAssignments.lockedCourseClosed',
} as const satisfies Partial<Record<SubmitBlock, string>>

/** หมายเหตุถึงผู้สอน (กล่องพื้นจาง) — ไม่มีหมายเหตุ = ไม่แสดง */
export function NoteBox({ note }: { note: string }) {
  const { t } = useTranslation()
  if (!note.trim()) return null
  return (
    <div className="rounded-[10px] bg-canvas px-4 py-3 text-[15px] leading-[1.6] wrap-anywhere whitespace-pre-line">
      <b className="block font-semibold">{t('studentAssignments.noteLabel')}</b>
      {note}
    </div>
  )
}

export function SubmittedWork({
  assignment,
  submission,
  feedback,
  onChange,
}: {
  assignment: StudentAssignment
  submission: MySubmission
  feedback: SubmitFeedback | null
  /** กด "เปลี่ยนไฟล์ที่ส่ง" — ไม่ส่ง = ส่งใหม่ไม่ได้ */
  onChange?: () => void
}) {
  const { t } = useTranslation()
  const ids = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const graded = submission.status === 'graded'
  const block = assignment.submit_block
  const lockedReason = block && block !== 'submission_already_graded' ? LOCKED_REASON[block] : undefined

  // ส่งสำเร็จ / ส่งไม่ได้เพราะสถานะเปลี่ยน → ฟอร์มหายไป พาโฟกัสมาหัวส่วนนี้
  useEffect(() => {
    if (feedback?.kind === 'done' || feedback?.kind === 'error') headingRef.current?.focus()
  }, [feedback])

  return (
    <section aria-labelledby={`${ids}-heading`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2
          ref={headingRef}
          id={`${ids}-heading`}
          tabIndex={-1}
          className="m-0 font-display text-xl leading-[1.4] font-semibold focus:outline-none"
        >
          {graded ? t('studentAssignments.gradedFilesHeading') : t('studentAssignments.submittedHeading')}
        </h2>
        {!graded && <AssignmentFlagBadge flag={punctualityFlag(t, submission.is_late)} size="sm" />}
      </div>
      {feedback?.kind === 'done' && (
        <Notice
          notice={{
            tone: 'ok',
            text: feedback.again ? t('studentAssignments.doneAgain') : t('studentAssignments.done'),
          }}
        />
      )}
      {feedback?.kind === 'error' && <Notice notice={{ tone: 'bad', text: errorMessage(feedback.code) }} />}
      <ul
        aria-label={t('studentAssignments.submittedFilesLabel')}
        className="m-0 flex list-none flex-col gap-2 p-0"
      >
        {submission.files.map((file) => (
          <DownloadRow key={file.id} file={file} />
        ))}
      </ul>
      <NoteBox note={submission.note} />
      {onChange ? (
        <div className="mt-1 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-4">
          <Button variant="secondary" className="max-lg:w-full" onClick={onChange}>
            {t('studentAssignments.change')}
          </Button>
          <span className="text-sm leading-[1.6] text-ink-muted max-lg:text-center max-lg:text-[13.5px]">
            {assignment.due_at !== null && assignment.late_policy === 'closed_after_due'
              ? t('studentAssignments.changeHintUntilDue')
              : t('studentAssignments.changeHint')}
          </span>
        </div>
      ) : (
        lockedReason && <p className="m-0 text-sm leading-[1.6] text-ink-muted">{t(lockedReason)}</p>
      )}
    </section>
  )
}

/** กล่องคะแนน + ข้อเสนอแนะ (ตรวจแล้ว) — มือถือเรียงลงมา */
export function GradeSummary({
  assignment,
  submission,
}: {
  assignment: StudentAssignment
  submission: MySubmission
}) {
  const { t } = useTranslation()
  const feedback = submission.feedback.trim()
  return (
    <section
      aria-label={t('studentAssignments.gradeLabel')}
      className="flex flex-col gap-3 rounded-[12px] bg-canvas px-[18px] py-4 lg:flex-row lg:items-center lg:gap-6 lg:px-[22px] lg:py-[18px]"
    >
      <div className="shrink-0 lg:text-center">
        <div className="text-[13.5px] text-ink-muted">{t('studentAssignments.scoreLabel')}</div>
        <div className="mt-1.5 font-display text-[40px] leading-none font-semibold whitespace-nowrap tabular-nums lg:text-[46px]">
          {formatPoints(submission.score ?? '0')}
          <small className="ml-1.5 text-[0.42em] font-medium text-ink-muted">
            / {formatPoints(assignment.max_score)}
          </small>
        </div>
      </div>
      {feedback && (
        <div className="border-field max-lg:border-t max-lg:pt-3 lg:border-l lg:pl-6">
          <h2 className="m-0 text-[15px] font-semibold">{t('studentAssignments.feedbackHeading')}</h2>
          <p className="m-0 mt-1 text-[15.5px] leading-[1.7] wrap-anywhere whitespace-pre-line">{feedback}</p>
        </div>
      )}
    </section>
  )
}

/** ยังไม่ได้ส่งและส่งไม่ได้แล้ว: ปิดรับ / วิชาปิด */
export function ClosedNotice({ block }: { block: SubmitBlock }) {
  const { t } = useTranslation()
  const courseClosed = block === 'course_closed'
  return (
    <div className="flex items-start gap-2.5 rounded-[10px] bg-track px-[18px] py-4 text-[15px] leading-[1.6] text-ink">
      <span className="mt-0.5 flex shrink-0 text-ink-muted">
        <InfoIcon />
      </span>
      <span>
        <b className="block text-base font-semibold">
          {courseClosed ? t('studentAssignments.closedCourseTitle') : t('studentAssignments.closedTitle')}
        </b>
        {courseClosed ? t('studentAssignments.closedCourseBody') : t('studentAssignments.closedBody')}
      </span>
    </div>
  )
}
