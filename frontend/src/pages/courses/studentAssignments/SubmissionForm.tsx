/**
 * ฟอร์มส่งงาน / ส่งใหม่ของผู้เรียน (ขั้น 6.5 ข) — หน้าตาตาม board แถวก้อน 6:
 * C6SubmitMobile (ส่งงาน), C6SubmitRejected (ไฟล์ที่รับไม่ได้), C6SubmitSending (กำลังส่ง), C6LateConfirm (ส่งใหม่หลังกำหนด)
 *
 *   ไฟล์งานของฉัน | เปลี่ยนไฟล์ที่ส่ง  (h2)
 *   [⚠ เลยกำหนดส่งแล้ว …]                               ← เฉพาะเมื่อส่งตอนนี้จะเป็นส่งช้า (เตือนก่อนเลือกไฟล์)
 *   [📄] a.py   4 KB  ✕
 *   [📄] b.rar  ไม่รับไฟล์ .rar …  ✕                     ← ไม่ถูกส่ง
 *   ┌ ─ ลากไฟล์มาวาง หรือคลิกเพื่อเพิ่มไฟล์ ─ ┐
 *   หมายเหตุถึงผู้สอน (ไม่บังคับ)  [textarea]
 *   [ส่งงาน 2 ไฟล์] [เก็บงานเดิมไว้]  ข้อความประกอบ
 *
 *   ระหว่างส่ง: ไม่มีปุ่ม ✕ / ช่องเลือกไฟล์ ; หมายเหตุเป็นกล่องอ่านอย่างเดียว ;
 *   กล่องความคืบหน้า "กำลังส่ง 3 ไฟล์ 62%" + "หยุดส่ง" (ส่งครบทุกไบต์แล้วซ่อนปุ่ม — กศ1)
 *
 * ส่วนทำงานอยู่ใน useSubmission.ts — ไฟล์นี้แค่แสดงผลและส่งเหตุการณ์กลับ
 * โฟกัส (กติกาโฟกัส กภ1 / กฮ1): เริ่มส่ง → หัวกล่องความคืบหน้า ; หยุด → หัวฟอร์ม ;
 * เซิร์ฟเวอร์ไม่รับไฟล์ → ปุ่ม ✕ ของไฟล์นั้น (เอาออกได้ทันที) ; เน็ตหลุด → หัวฟอร์ม (กล่องความคืบหน้าหายไป) ;
 * กด ✕ เอาไฟล์ออก → ปุ่มเลือกไฟล์ (ปุ่ม ✕ หายไปพร้อมแถว ถ้าไม่ย้ายโฟกัส Chrome จะทิ้งไปต้นหน้า —
 * แบบเดียวกับไฟล์ประกอบโจทย์ของผู้สอนใน AttachmentsField.tsx ; พบตอนทดสอบขั้น 6.7)
 */
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorMessage } from '../../../api/errors'
import type { StudentAssignment } from '../../../api/studentAssignments'
import { Button } from '../../../components/ui'
import { Notice } from '../courseBits'
import { UploadIcon, WarnIcon } from '../icons'
import { SUBMISSION_ACCEPT, SUBMISSION_MAX } from '../assignments/assignmentFileRules'
import { PickedRow } from './FileRows'
import { sendable } from './pickedFiles'
import type { SubmissionState } from './useSubmission'

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const NOTE_MAX = 2000

/** ข้อความเตือนก่อนเลือกไฟล์เมื่อส่งตอนนี้จะเป็นส่งช้า */
function lateWarningKey(assignment: StudentAssignment) {
  const submission = assignment.my_submission
  if (!submission) return 'studentAssignments.lateWarnFirst'
  return submission.is_late ? 'studentAssignments.lateWarnStillLate' : 'studentAssignments.lateWarnAgain'
}

/** ข้อความข้างปุ่มส่ง — บอกว่าส่งแล้วยังแก้ได้ถึงเมื่อไร */
function afterSubmitKey(assignment: StudentAssignment, again: boolean) {
  if (again) return 'studentAssignments.replaceHint'
  return assignment.due_at !== null && assignment.late_policy === 'closed_after_due'
    ? 'studentAssignments.changeUntilDue'
    : 'studentAssignments.changeUntilGraded'
}

export function SubmissionForm({
  assignment,
  state,
}: {
  assignment: StudentAssignment
  state: SubmissionState
}) {
  const { t } = useTranslation()
  const ids = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const progressRef = useRef<HTMLParagraphElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const chooseRef = useRef<HTMLButtonElement>(null)
  const [dragging, setDragging] = useState(false)
  const { picked, phase, feedback, again } = state
  const busy = phase !== 'idle'
  const ready = sendable(picked)
  // มีไฟล์สีแดง (หน้าเว็บตรวจไม่ผ่าน / เซิร์ฟเวอร์ไม่รับ) → บอกว่าไฟล์เหล่านั้นจะไม่ถูกส่ง
  const hasProblems = ready.length < picked.length
  const late = assignment.would_be_late

  // วางไฟล์พลาดนอกกล่อง → กันเบราว์เซอร์เปิดไฟล์แทนหน้าเว็บ (ไฟล์ที่เลือกไว้จะหาย)
  useEffect(() => {
    const block = (event: globalThis.DragEvent) => event.preventDefault()
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => {
      window.removeEventListener('dragover', block)
      window.removeEventListener('drop', block)
    }
  }, [])

  // เริ่มส่ง: ปุ่มส่งหายไป → พาโฟกัสไปหัวกล่องความคืบหน้า
  useEffect(() => {
    if (phase === 'sending' || phase === 'checking') progressRef.current?.focus()
  }, [phase])

  // หยุดส่ง: ปุ่มหยุดหายไป → หัวฟอร์ม ; เซิร์ฟเวอร์ไม่รับไฟล์ → ปุ่ม ✕ ของไฟล์นั้น
  useEffect(() => {
    const connectionLost =
      feedback?.kind === 'unconfirmed' || (feedback?.kind === 'error' && feedback.code === 'network_error')
    if (feedback?.kind === 'stopped' || connectionLost) headingRef.current?.focus()
    if (feedback?.kind === 'error' && feedback.fileName !== null) {
      listRef.current?.querySelector<HTMLElement>('[data-invalid=true] button')?.focus()
    }
  }, [feedback])

  const submitLabel = late
    ? t(again ? 'studentAssignments.submitAgainLate' : 'studentAssignments.submitLate')
    : ready.length > 0
      ? t('studentAssignments.submitCount', { count: ready.length })
      : t('studentAssignments.submit')

  return (
    <section aria-labelledby={`${ids}-heading`} className="flex flex-col gap-3">
      <h2
        ref={headingRef}
        id={`${ids}-heading`}
        tabIndex={-1}
        className="m-0 font-display text-xl leading-[1.4] font-semibold focus:outline-none"
      >
        {again ? t('studentAssignments.changeHeading') : t('studentAssignments.myFilesHeading')}
      </h2>

      {late && (
        <div className="flex items-start gap-2.5 rounded-[10px] bg-warn-soft px-3.5 py-3 text-sm leading-[1.55] text-warn">
          <span className="mt-px flex shrink-0">
            <WarnIcon />
          </span>
          <span>{t(lateWarningKey(assignment))}</span>
        </div>
      )}

      {picked.length > 0 && (
        <ul
          ref={listRef}
          aria-label={t('studentAssignments.pickedLabel')}
          className="m-0 flex list-none flex-col gap-2 p-0"
        >
          {(busy ? ready : picked).map((item) => (
            <PickedRow
              key={item.key}
              item={item}
              onRemove={
                busy
                  ? undefined
                  : () => {
                      state.remove(item.key)
                      chooseRef.current?.focus()
                    }
              }
            />
          ))}
        </ul>
      )}

      {!busy && (
        <div className="flex flex-col gap-1.5">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={SUBMISSION_ACCEPT}
            aria-label={t('studentAssignments.addFiles')}
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              const files = Array.from(event.target.files ?? [])
              // ล้างค่า → เลือกไฟล์เดิมซ้ำได้หลังเอาออก
              event.target.value = ''
              state.add(files)
            }}
          />
          <button
            ref={chooseRef}
            type="button"
            aria-describedby={state.tooMany ? `${ids}-hint ${ids}-too-many` : `${ids}-hint`}
            onClick={() => inputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              state.add(Array.from(event.dataTransfer.files))
            }}
            className={
              'flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-[12px] border-[1.5px] border-dashed ' +
              `p-5 text-center ${FOCUS} ` +
              (dragging
                ? 'border-brand bg-canvas'
                : state.tooMany
                  ? 'border-danger bg-surface'
                  : 'border-field bg-surface')
            }
          >
            <span className="flex text-brand">
              <UploadIcon />
            </span>
            <span className="text-[15px] font-semibold text-brand">
              <span className="max-lg:hidden">{t('studentAssignments.drop')}</span>
              <span className="lg:hidden">{t('studentAssignments.addFiles')}</span>
            </span>
          </button>
          <p id={`${ids}-hint`} className="m-0 text-[13.5px] leading-[1.55] text-ink-muted">
            {t('studentAssignments.fileRules', { max: SUBMISSION_MAX })}
          </p>
          {state.tooMany && (
            <p id={`${ids}-too-many`} role="alert" className="m-0 text-[13.5px] leading-[1.55] text-danger">
              {t('studentAssignments.tooManyFiles', { max: SUBMISSION_MAX })}
            </p>
          )}
        </div>
      )}

      {busy ? (
        state.note.trim() && (
          <div className="rounded-[10px] bg-canvas px-4 py-3 text-[15px] leading-[1.6] wrap-anywhere whitespace-pre-line">
            <b className="block font-semibold">{t('studentAssignments.noteLabel')}</b>
            {state.note.trim()}
          </div>
        )
      ) : (
        <div className="mt-1 flex flex-col gap-1.5">
          <label htmlFor={`${ids}-note`} className="text-[15px] font-semibold">
            {t('studentAssignments.noteLabel')}{' '}
            <span className="text-[13.5px] font-normal text-ink-muted">
              {t('studentAssignments.optional')}
            </span>
          </label>
          <textarea
            id={`${ids}-note`}
            rows={2}
            maxLength={NOTE_MAX}
            value={state.note}
            onChange={(event) => state.setNote(event.target.value)}
            className={
              'w-full resize-y rounded-control border border-field bg-surface px-3.5 py-3 text-[15px] leading-[1.6] ' +
              'text-ink focus:outline-2 focus:outline-offset-1 focus:outline-brand'
            }
          />
        </div>
      )}

      {feedback?.kind === 'error' && (
        <Notice
          notice={{
            tone: 'bad',
            text: feedback.fileName
              ? t('studentAssignments.fileFailed', {
                  name: feedback.fileName,
                  reason: errorMessage(feedback.code),
                })
              : t('studentAssignments.submitFailed', { reason: errorMessage(feedback.code) }),
          }}
        />
      )}
      {feedback?.kind === 'unconfirmed' && (
        <Notice notice={{ tone: 'bad', text: t('studentAssignments.unconfirmed') }} />
      )}
      {feedback?.kind === 'stopped' && (
        <Notice
          notice={{
            tone: 'mute',
            text: again ? t('studentAssignments.stoppedAgain') : t('studentAssignments.stopped'),
          }}
        />
      )}

      {busy ? (
        <div className="mt-1 rounded-[12px] border border-line px-[18px] py-4">
          <div className="flex items-center gap-3">
            <p
              ref={progressRef}
              tabIndex={-1}
              role="status"
              className="m-0 text-[15px] font-semibold focus:outline-none"
            >
              {phase === 'checking'
                ? t('studentAssignments.checking')
                : phase === 'saving'
                  ? t('studentAssignments.saving')
                  : t('studentAssignments.sending', { count: ready.length })}
            </p>
            {/* ตอนกำลังตรวจไม่แสดง 100% — ผู้เรียนจะเข้าใจว่าส่งสำเร็จแล้ว ทั้งที่ยังไม่รู้ผล */}
            {phase !== 'checking' && <span className="ml-auto text-sm text-ink-muted">{state.percent}%</span>}
          </div>
          <div
            role="progressbar"
            aria-label={t('studentAssignments.progressLabel')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={state.percent}
            className="mt-2.5 h-2 overflow-hidden rounded-full bg-track"
          >
            <div className="h-full rounded-full bg-brand" style={{ width: `${state.percent}%` }} />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            <span className="text-sm leading-[1.6] text-ink-muted">
              {t(phase === 'checking' ? 'studentAssignments.checkingHint' : 'studentAssignments.dontClose')}
            </span>
            {phase === 'sending' && (
              <Button variant="secondary" className="ml-auto" onClick={state.stop}>
                {t('studentAssignments.stop')}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-1 flex flex-col gap-2.5 lg:flex-row lg:flex-wrap lg:items-center lg:gap-4">
          <div className="flex flex-col gap-2.5 lg:flex-row">
            <Button className="max-lg:w-full" onClick={state.submit}>
              {submitLabel}
            </Button>
            {again && (
              <Button variant="secondary" className="max-lg:w-full" onClick={state.keepOld}>
                {t('studentAssignments.keepOld')}
              </Button>
            )}
          </div>
          <span
            className={
              'text-sm leading-[1.6] max-lg:text-center max-lg:text-[13.5px] ' +
              (hasProblems ? 'text-bad' : 'text-ink-muted')
            }
          >
            {hasProblems ? t('studentAssignments.redNotSent') : t(afterSubmitKey(assignment, again))}
          </span>
        </div>
      )}
    </section>
  )
}
