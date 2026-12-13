/**
 * ตัวแก้คำถาม 1 ข้อ — ด้านขวาของแท็บคำถาม (ขั้น 5.5 ก2)
 * หน้าตาตาม board "แก้คำถาม — ปรนัย 2–6 ตัวเลือก" / "ถูก/ผิด" / "คำถามถูกล็อก" แถวก้อน 5
 *
 *   ข้อ 1 [ปรนัย]                                        ลบข้อนี้
 *   โจทย์                       เขียนแบบ Markdown ได้ …
 *   [ textarea ]
 *   ตัวเลือก 4 ข้อ
 *   [ข้อความ          ] (●) คำตอบที่ถูก        ✕
 *   [ข้อความ          ] ( ) ตั้งเป็นคำตอบที่ถูก   ✕
 *   [+ เพิ่มตัวเลือก] เพิ่มได้อีก 2 ข้อ (2–6 ข้อ)
 *   คะแนน [1]  ทศนิยมได้ 2 ตำแหน่ง ; ใส่ 0 = ข้อฝึกหัด ไม่คิดคะแนน
 *   ────────────────────────────── ✓ บันทึกแล้ว [บันทึกข้อนี้]
 *
 * - บันทึกทีละข้อ ("บันทึกข้อนี้") ส่งทั้งข้อ (docs/api.md §11.4) ; ตรวจในหน้าก่อน (questionForm.ts) backend ตรวจซ้ำ
 * - question = null → ข้อใหม่ที่ยังไม่บันทึก ("ทิ้งข้อนี้" แทน "ลบข้อนี้")
 * - locked (มีผู้เรียนทำแล้ว / ผู้ดูแลระบบ / วิชาที่ปิด): ทุกช่องกดไม่ได้ ไม่มีปุ่ม
 * - ยังไม่มีปุ่มรูปของตัวเลือก / ไฟล์ประกอบโจทย์ — ทำในขั้น 5.5 ก3 (คถ1) ; รูป / ไฟล์ที่มีอยู่แล้วคงไว้ตามเดิม
 *   (ส่ง id ของตัวเลือกเดิมกลับไป → backend ไม่แตะรูป ; สื่อของโจทย์ไม่อยู่ในข้อมูลที่ส่ง)
 * - ปุ่มที่กดไม่ได้ชั่วคราว (ลบตัวเลือกเมื่อเหลือ 2 / เพิ่มเมื่อครบ 6) ใช้ aria-disabled ไม่ใช่ disabled —
 *   ปุ่มที่ disabled ขณะโฟกัสอยู่ Chrome ทิ้งโฟกัสไปต้นหน้า (กติกาโฟกัส กภ1)
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../../api/client'
import { errorMessage, fieldErrorMessage } from '../../../api/errors'
import { createQuestion, updateQuestion, type QuizQuestion } from '../../../api/quizzes'
import { Button, StatusBadge } from '../../../components/ui'
import { LOCKED } from '../content/RowControls'
import { CheckIcon, InfoIcon, PlusIcon } from '../icons'
import {
  MCQ_MAX_CHOICES,
  MCQ_MIN_CHOICES,
  CHOICE_TEXT_MAX,
  QUESTION_TEXT_MAX,
  buildQuestionInput,
  emptyChoice,
  errorsFromServer,
  formFromQuestion,
  hasErrors,
  newQuestionForm,
  sameForm,
  validateQuestion,
  type EditableType,
  type QuestionErrors,
  type QuestionForm,
} from './questionForm'
import { questionTypeName } from './quizLabels'

/** ช่องข้อความหลายบรรทัด — หน้าตาเดียวกับคำอธิบายในแท็บตั้งค่า */
const TEXTAREA =
  'w-full resize-y rounded-control border bg-surface px-3.5 py-3 text-[15px] leading-[1.6] text-ink ' +
  'focus:outline-2 focus:outline-offset-1 focus:outline-brand ' +
  'disabled:border-line disabled:bg-canvas disabled:text-ink-muted'

/** ช่องกรอกบรรทัดเดียว (ตัวเลือก / คะแนน) — หน้าตาเดียวกับ TextField */
const INPUT =
  'h-[46px] w-full min-w-0 rounded-control border bg-surface px-3.5 text-[15px] text-ink ' +
  'focus:outline-2 focus:outline-offset-1 focus:outline-brand ' +
  'disabled:border-line disabled:bg-canvas disabled:text-ink-muted'

/** ปุ่มลบตัวเลือก: ไอคอนไม่มีกรอบ สีรอง (ตาม .xbtn ใน board — การลบเป็นเรื่องรอง ไม่แข่งกับช่องกรอก) */
const REMOVE_BUTTON =
  'inline-flex h-[46px] w-9 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 ' +
  'bg-transparent p-0 text-ink-muted not-aria-disabled:hover:bg-track not-aria-disabled:hover:text-brand ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
  LOCKED

/** ข้อความ error ใต้ช่อง (หน้าตาเดียวกับ TextField) */
function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="m-0 flex items-start gap-2 text-[14.5px] leading-[1.55] text-danger">
      <span className="mt-0.5 shrink-0">
        <InfoIcon />
      </span>
      {children}
    </p>
  )
}

function RemoveIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

export type QuestionEditorProps = {
  courseId: number
  quizId: number
  /** ข้อที่บันทึกแล้ว ; null = ข้อใหม่ชนิด newKind */
  question: QuizQuestion | null
  newKind?: EditableType
  /** เลขข้อที่แสดง ("ข้อ 3") */
  number: number
  /** กดอะไรไม่ได้ (มีผู้เรียนทำแล้ว / ผู้ดูแลระบบ / วิชาที่ปิด) */
  locked: boolean
  /** เพิ่งบันทึกข้อใหม่ (ตัวแก้ถูกสร้างใหม่ด้วยรหัสข้อจริง) → แสดง "บันทึกแล้ว" ต่อ */
  initiallySaved?: boolean
  onSaved: (question: QuizQuestion, created: boolean) => void
  /** กด "ลบข้อนี้" (หน้าต่างยืนยันอยู่ที่แท็บ) / "ทิ้งข้อนี้" ของข้อใหม่ */
  onDelete: () => void
  /** แจ้งแท็บว่ามีการแก้ที่ยังไม่บันทึกไหม (ถามก่อนเปลี่ยนข้อ / ออกจากหน้า) */
  onDirtyChange: (dirty: boolean) => void
}

export function QuestionEditor({
  courseId,
  quizId,
  question,
  newKind = 'mcq',
  number,
  locked,
  initiallySaved = false,
  onSaved,
  onDelete,
  onDirtyChange,
}: QuestionEditorProps) {
  const { t } = useTranslation()
  const ids = {
    text: useId(),
    textHint: useId(),
    textError: useId(),
    choices: useId(),
    choicesError: useId(),
    answer: useId(),
    answerError: useId(),
    points: useId(),
    pointsHint: useId(),
    pointsError: useId(),
    radio: useId(),
  }
  // ค่าตั้งต้น = ค่าที่บันทึกล่าสุด (เทียบหาการแก้) ; ข้อใหม่ = ฟอร์มว่าง
  const [baseline, setBaseline] = useState<QuestionForm>(() =>
    question ? formFromQuestion(question) : newQuestionForm(newKind),
  )
  const [form, setForm] = useState<QuestionForm>(baseline)
  const [errors, setErrors] = useState<QuestionErrors>({})
  const [formError, setFormError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(initiallySaved)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const choiceRefs = useRef(new Map<string, HTMLInputElement>())
  const addButtonRef = useRef<HTMLButtonElement>(null)
  /** key ของช่องตัวเลือกที่ต้องโฟกัสหลังเพิ่ม / ลบตัวเลือก (ทำหลังวาดใหม่) */
  const focusNext = useRef<string | 'add' | null>(null)

  // ข้อใหม่เทียบกับฟอร์มว่าง: เพิ่งกดเพิ่มแล้วยังไม่พิมพ์ = ไม่ถือว่าแก้ (เปลี่ยนข้อได้ไม่ต้องถาม — ข้อใหม่หายไปเฉย ๆ)
  const dirty = !sameForm(form, baseline)
  useEffect(() => {
    onDirtyChange(dirty && !locked)
  }, [dirty, locked, onDirtyChange])

  // ข้อใหม่: โฟกัสช่องโจทย์ทันที — ปุ่มเพิ่มที่เพิ่งกดอาจหายไป (หน้าว่าง → ตัวแก้) ทำให้โฟกัสตกไปที่ body
  // และสิ่งถัดไปที่ผู้สอนทำคือพิมพ์โจทย์อยู่แล้ว (พบตอนทดสอบใน Chrome ขั้น 5.5 ก2)
  useEffect(() => {
    if (question === null && !locked) textRef.current?.focus()
    // ทำครั้งเดียวตอนเปิดฟอร์ม (ตัวแก้ถูกสร้างใหม่ทุกครั้งที่เปลี่ยนข้อ — key ที่แท็บ)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const target = focusNext.current
    if (target === null) return
    focusNext.current = null
    if (target === 'add') addButtonRef.current?.focus()
    else choiceRefs.current.get(target)?.focus()
  })

  const disabled = locked || saving

  /** ข้อความของรหัส error: ขึ้นต้น quizzes. = ข้อความของหน้านี้ ; อื่น ๆ = รหัสกลางของ backend */
  const message = (code: string | undefined): string | undefined => {
    if (!code) return undefined
    return code.startsWith('quizzes.') ? t(code as 'quizzes.pointsInvalid') : fieldErrorMessage(code)
  }

  /** แก้ค่าในฟอร์ม: ซ่อนป้าย "บันทึกแล้ว" + ล้าง error ของช่องที่แก้ */
  function update(next: QuestionForm, clear: (current: QuestionErrors) => QuestionErrors) {
    setForm(next)
    setSaved(false)
    setFormError(undefined)
    setErrors(clear)
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (disabled) return
    const found = validateQuestion(form)
    if (hasErrors(found)) {
      setErrors(found)
      setFormError(t('quizzes.fixErrors'))
      return
    }
    setSaving(true)
    setFormError(undefined)
    try {
      const creating = question === null
      const input = buildQuestionInput(form, creating)
      const result = creating
        ? await createQuestion(courseId, quizId, input)
        : await updateQuestion(courseId, question.id, input)
      const fresh = formFromQuestion(result)
      setBaseline(fresh)
      setForm(fresh)
      setErrors({})
      setSaved(true)
      onSaved(result, creating)
    } catch (caught) {
      if (caught instanceof ApiError && Object.keys(caught.fields).length > 0) {
        setErrors(errorsFromServer(caught.fields, form))
        setFormError(t('quizzes.fixErrors'))
      } else {
        setFormError(errorMessage(caught instanceof ApiError ? caught.code : 'unknown'))
      }
    } finally {
      setSaving(false)
    }
  }

  const kind = form.kind
  const typeName = questionTypeName(t, kind)
  const textError = message(errors.text)
  const pointsError = message(errors.points)

  return (
    <form
      noValidate
      onSubmit={(event) => void save(event)}
      className="flex flex-col gap-5 rounded-card border border-line bg-surface px-4 py-[18px] lg:px-6 lg:py-6"
      aria-labelledby={`${ids.text}-heading`}
    >
      <div className="flex items-center gap-2.5">
        <h2 id={`${ids.text}-heading`} className="m-0 font-display text-[22px] leading-tight font-semibold">
          {question ? t('quizzes.questionNumber', { number }) : t('quizzes.newQuestion')}
        </h2>
        <StatusBadge tone="mute" size="sm">
          {typeName}
        </StatusBadge>
        {!locked && (
          <Button
            variant="danger-text"
            className={`ml-auto ${LOCKED}`}
            aria-disabled={saving || undefined}
            onClick={() => {
              if (!saving) onDelete()
            }}
          >
            {question ? t('quizzes.deleteQuestion') : t('quizzes.discardQuestion')}
          </Button>
        )}
      </div>

      {/* โจทย์ (Markdown) */}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <label htmlFor={ids.text} className="text-[15px] font-semibold">
            {t('quizzes.textLabel')}
          </label>
          <span id={ids.textHint} className="text-[13.5px] text-ink-muted">
            {t('quizzes.textHint')}
          </span>
        </div>
        <textarea
          ref={textRef}
          id={ids.text}
          rows={kind === 'mcq' ? 7 : 3}
          maxLength={QUESTION_TEXT_MAX}
          disabled={disabled}
          aria-invalid={textError ? true : undefined}
          aria-describedby={[ids.textHint, textError ? ids.textError : ''].filter(Boolean).join(' ')}
          className={`${TEXTAREA} ${textError ? 'border-danger' : 'border-line-strong'}`}
          value={form.text}
          onChange={(event) =>
            update({ ...form, text: event.target.value }, (current) => ({ ...current, text: undefined }))
          }
        />
        {textError && <FieldError id={ids.textError}>{textError}</FieldError>}
        {question && question.media.length > 0 && (
          <p className="m-0 text-[13.5px] text-ink-muted">
            {t('quizzes.mediaKept', { count: question.media.length })}
          </p>
        )}
      </div>

      {kind === 'mcq' ? (
        <McqChoices
          form={form}
          errors={errors}
          disabled={disabled}
          locked={locked}
          ids={ids}
          message={message}
          choiceRefs={choiceRefs}
          addButtonRef={addButtonRef}
          onChange={(next, clear) => update(next, clear)}
          requestFocus={(target) => {
            focusNext.current = target
          }}
        />
      ) : (
        <TrueFalseAnswer
          form={form}
          error={message(errors.answer)}
          disabled={disabled}
          ids={ids}
          onChange={(answer) => update({ ...form, answer }, (current) => ({ ...current, answer: undefined }))}
        />
      )}

      {/* คะแนน (0 ได้ = ข้อฝึกหัด — คฏ2) */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.points} className="text-[15px] font-semibold">
          {t('quizzes.pointsLabel')}
        </label>
        <input
          id={ids.points}
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          aria-invalid={pointsError ? true : undefined}
          aria-describedby={pointsError ? ids.pointsError : ids.pointsHint}
          className={`${INPUT} max-w-[110px] ${pointsError ? 'border-danger' : 'border-line-strong'}`}
          value={form.points}
          onChange={(event) =>
            update({ ...form, points: event.target.value }, (current) => ({ ...current, points: undefined }))
          }
        />
        {pointsError ? (
          <FieldError id={ids.pointsError}>{pointsError}</FieldError>
        ) : (
          <p id={ids.pointsHint} className="m-0 text-[13.5px] leading-[1.55] text-ink-muted">
            {t('quizzes.pointsHint')}
          </p>
        )}
      </div>

      {!locked && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line-soft pt-[18px]">
          {formError ? (
            <p role="alert" className="m-0 text-sm font-semibold text-danger">
              {formError}
            </p>
          ) : (
            saved && (
              <span role="status" className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
                <CheckIcon />
                {t('quizzes.saved')}
              </span>
            )
          )}
          <Button type="submit" className="ml-auto max-lg:w-full" disabled={saving}>
            {saving ? t('quizzes.savingQuestion') : t('quizzes.saveQuestion')}
          </Button>
        </div>
      )}
    </form>
  )
}

type EditorIds = Record<
  | 'choices'
  | 'choicesError'
  | 'answer'
  | 'answerError'
  | 'radio'
  | 'text'
  | 'textHint'
  | 'textError'
  | 'points'
  | 'pointsHint'
  | 'pointsError',
  string
>

/** ตัวเลือกของข้อปรนัย: 2–6 ช่อง + คำตอบที่ถูก 1 ตัว (คฎ2) */
function McqChoices({
  form,
  errors,
  disabled,
  locked,
  ids,
  message,
  choiceRefs,
  addButtonRef,
  onChange,
  requestFocus,
}: {
  form: QuestionForm & { kind: 'mcq' }
  errors: QuestionErrors
  disabled: boolean
  locked: boolean
  ids: EditorIds
  message: (code: string | undefined) => string | undefined
  choiceRefs: React.RefObject<Map<string, HTMLInputElement>>
  addButtonRef: React.RefObject<HTMLButtonElement | null>
  onChange: (next: QuestionForm, clear: (current: QuestionErrors) => QuestionErrors) => void
  requestFocus: (target: string | 'add') => void
}) {
  const { t } = useTranslation()
  const count = form.choices.length
  const canRemove = count > MCQ_MIN_CHOICES
  const canAdd = count < MCQ_MAX_CHOICES
  const groupError = message(errors.choices)

  /** ล้าง error ของตัวเลือกช่องหนึ่ง (+ error ของกลุ่ม) */
  const clearChoice = (key: string) => (current: QuestionErrors) => {
    const choiceText = { ...current.choiceText }
    delete choiceText[key]
    return { ...current, choiceText, choices: undefined }
  }

  function remove(index: number) {
    if (disabled || !canRemove) return
    const removed = form.choices[index]
    if (!removed) return
    const choices = form.choices.filter((_, i) => i !== index)
    // ลบตัวที่เป็นคำตอบที่ถูก → ยังไม่มีคำตอบที่ถูก (ผู้สอนเลือกใหม่ ; บันทึกตอนนี้จะขึ้นข้อความเตือน)
    const correctKey = form.correctKey === removed.key ? null : form.correctKey
    // ช่องที่โฟกัสอยู่หายไป → โฟกัสช่องที่มาแทนที่ (หรือช่องสุดท้าย)
    const focusTarget = choices[Math.min(index, choices.length - 1)]
    if (focusTarget) requestFocus(focusTarget.key)
    onChange({ ...form, choices, correctKey }, clearChoice(removed.key))
  }

  function add() {
    if (disabled || !canAdd) return
    const choice = emptyChoice()
    requestFocus(choice.key)
    onChange({ ...form, choices: [...form.choices, choice] }, (current) => ({
      ...current,
      choices: undefined,
    }))
  }

  return (
    <fieldset
      className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
      aria-describedby={groupError ? ids.choicesError : undefined}
    >
      <legend className="mb-2 p-0 text-[15px] font-semibold">{t('quizzes.choicesLegend', { count })}</legend>
      {form.choices.map((choice, index) => {
        const number = index + 1
        const isCorrect = choice.key === form.correctKey
        const error = message(errors.choiceText?.[choice.key])
        const errorId = `${ids.choices}-${choice.key}-error`
        return (
          <div key={choice.key} className="flex flex-col gap-1">
            <div className="flex items-center gap-2 lg:gap-3">
              <input
                ref={(element) => {
                  if (element) choiceRefs.current.set(choice.key, element)
                  else choiceRefs.current.delete(choice.key)
                }}
                aria-label={t('quizzes.choiceLabel', { number })}
                maxLength={CHOICE_TEXT_MAX}
                autoComplete="off"
                disabled={disabled}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                className={`${INPUT} grow ${error ? 'border-danger' : 'border-line-strong'}`}
                value={choice.text}
                onChange={(event) => {
                  const choices = form.choices.map((item) =>
                    item.key === choice.key ? { ...item, text: event.target.value } : item,
                  )
                  onChange({ ...form, choices }, clearChoice(choice.key))
                }}
              />
              {/* คำตอบที่ถูก: วิทยุกลุ่มเดียวกัน ; จอใหญ่บอกเต็ม / มือถือ "ถูก" (ตาม board) */}
              <label
                className={
                  'inline-flex h-[46px] shrink-0 items-center gap-2 rounded-control border px-3 text-sm ' +
                  'whitespace-nowrap lg:min-w-[180px] ' +
                  'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ' +
                  (disabled ? 'cursor-not-allowed ' : 'cursor-pointer ') +
                  (isCorrect
                    ? 'border-ok bg-ok-soft font-semibold text-ok'
                    : 'border-line-strong bg-surface font-medium text-ink-muted')
                }
              >
                <input
                  type="radio"
                  name={ids.radio}
                  checked={isCorrect}
                  disabled={disabled}
                  aria-label={t('quizzes.correctLabel', { number })}
                  onChange={() =>
                    onChange({ ...form, correctKey: choice.key }, (current) => ({
                      ...current,
                      choices: undefined,
                    }))
                  }
                  className="m-0 size-[17px] accent-ok focus-visible:outline-none"
                />
                <span aria-hidden="true" className="max-lg:hidden">
                  {isCorrect ? t('quizzes.correctChoice') : t('quizzes.setCorrect')}
                </span>
                <span aria-hidden="true" className="lg:hidden">
                  {t('quizzes.correctShort')}
                </span>
              </label>
              {!locked && (
                <button
                  type="button"
                  className={REMOVE_BUTTON}
                  aria-label={t('quizzes.removeChoice', { number })}
                  aria-disabled={disabled || !canRemove || undefined}
                  onClick={() => remove(index)}
                >
                  <RemoveIcon />
                </button>
              )}
            </div>
            {error && <FieldError id={errorId}>{error}</FieldError>}
            {choice.imageLink && (
              <p className="m-0 text-[13.5px] text-ink-muted">{t('quizzes.choiceHasImage')}</p>
            )}
          </div>
        )
      })}
      {!locked && (
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <Button
            ref={addButtonRef}
            variant="secondary"
            className={`h-10 text-[13.5px] ${LOCKED}`}
            aria-disabled={disabled || !canAdd || undefined}
            onClick={add}
          >
            <PlusIcon />
            {t('quizzes.addChoice')}
          </Button>
          <span className="text-[13.5px] text-ink-muted">
            {canAdd ? t('quizzes.choicesLeft', { count: MCQ_MAX_CHOICES - count }) : t('quizzes.choicesFull')}
          </span>
        </div>
      )}
      {groupError && <FieldError id={ids.choicesError}>{groupError}</FieldError>}
      <p className="m-0 text-[13.5px] leading-[1.55] text-ink-muted">{t('quizzes.choicesHint')}</p>
    </fieldset>
  )
}

/** คำตอบของข้อถูก/ผิด: 2 ตัวเลือกวางคู่กัน (ตาม board — เลือกแล้วกรอบม่วงพื้นจาง) */
function TrueFalseAnswer({
  form,
  error,
  disabled,
  ids,
  onChange,
}: {
  form: QuestionForm & { kind: 'true_false' }
  error: string | undefined
  disabled: boolean
  ids: EditorIds
  onChange: (answer: boolean) => void
}) {
  const { t } = useTranslation()
  const options = [
    { value: true, label: t('quizzes.answerTrue') },
    { value: false, label: t('quizzes.answerFalse') },
  ]
  return (
    <fieldset
      className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
      aria-describedby={error ? ids.answerError : undefined}
    >
      <legend className="mb-2 p-0 text-[15px] font-semibold">{t('quizzes.answerLegend')}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((option) => {
          const checked = form.answer === option.value
          return (
            <label
              key={String(option.value)}
              className={
                'flex h-11 items-center gap-2 rounded-control border px-3.5 text-[15px] ' +
                'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ' +
                (disabled ? 'cursor-not-allowed ' : 'cursor-pointer ') +
                (checked ? 'border-brand bg-canvas font-semibold' : 'border-line-strong bg-surface')
              }
            >
              <input
                type="radio"
                name={ids.answer}
                checked={checked}
                disabled={disabled}
                onChange={() => onChange(option.value)}
                className="m-0 size-[17px] accent-brand focus-visible:outline-none"
              />
              {option.label}
            </label>
          )
        })}
      </div>
      {error && <FieldError id={ids.answerError}>{error}</FieldError>}
    </fieldset>
  )
}
