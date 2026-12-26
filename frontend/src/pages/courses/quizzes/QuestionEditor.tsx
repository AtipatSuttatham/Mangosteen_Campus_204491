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
 *   ────────────────────────────── ✓ บันทึกแล้ว [ยกเลิก] [บันทึกข้อนี้]
 *
 * - บันทึกทีละข้อ ("บันทึกข้อนี้") ส่งทั้งข้อ (docs/api.md §11.4) ; ตรวจในหน้าก่อน (questionForm.ts) backend ตรวจซ้ำ
 * - question = null → ข้อใหม่ที่ยังไม่บันทึก (ไม่มี "ลบข้อนี้" ด้านบน — ใช้ "ยกเลิก" ด้านล่างแทน)
 * - ขั้น 5.9 ข (ผู้ใช้เลือก คว1): ปุ่ม "ยกเลิก" ข้าง "บันทึกข้อนี้" — ถามยืนยันทุกครั้ง
 *   - ข้อใหม่: ยกเลิก = ทิ้งข้อนี้ (onDelete → แท็บกลับไปข้อสุดท้าย) ; กดได้เสมอ
 *   - ข้อที่บันทึกแล้ว: ยกเลิก = กลับไปแบบที่บันทึกล่าสุด (baseline) ; กดได้เฉพาะเมื่อมีการแก้ค้าง
 *   - ไฟล์ประกอบโจทย์ที่แนบไปแล้วไม่ถูกย้อน — บันทึกทันทีตอนแนบ (คธ1) หน้าต่างยืนยันบอกไว้
 *   - หน้าต่างยืนยันอยู่ในตัวแก้ (ไม่ใช่แท็บ) เพราะค่าที่บันทึกล่าสุด (baseline) อยู่ที่นี่
 * - locked (มีผู้เรียนทำแล้ว / ผู้ดูแลระบบ / วิชาที่ปิด): ทุกช่องกดไม่ได้ ไม่มีปุ่ม
 * - ขั้น 5.5 ก3 (board "ปรนัยที่ตัวเลือกเป็นรูป" + "สถานะของไฟล์ประกอบโจทย์และรูปตัวเลือก"):
 *   - ไฟล์ประกอบโจทย์ = QuestionMediaSection — ส่งทันทีที่เลือก แยกจาก "บันทึกข้อนี้" (คธ1) ;
 *     ข้อใหม่แนบได้เลย ระบบบันทึกข้อให้ก่อน (คท3 — ตัวแก้นี้ให้ checkBeforeAttach / saveBeforeAttach)
 *   - รูปของตัวเลือก = ส่งพร้อม "บันทึกข้อนี้" (คธ1 — ตัวเลือกที่มีแต่รูปต้องได้รูปในคำขอเดียวกับการบันทึก)
 *     ระหว่างรอมีป้าย "รอบันทึกพร้อมข้อนี้" ; มีแต่รูปต้องกรอกคำอธิบายรูป
 * - ขั้น 5.5 ข: ข้อจับคู่ = MatchingPairs.tsx (คู่ + ตัวหลอก + ตัวเลือกที่ผู้เรียนเห็น) ; รูปฝั่งซ้ายของคู่ใช้หน้าต่าง
 *   เลือกไฟล์ / การตรวจไฟล์ชุดเดียวกับรูปของตัวเลือก (attachImage) ; ชิ้นส่วนที่ใช้ร่วมอยู่ใน editorParts.tsx
 * - ปุ่มที่กดไม่ได้ชั่วคราว (ลบตัวเลือกเมื่อเหลือ 2 / เพิ่มเมื่อครบ 6) ใช้ aria-disabled ไม่ใช่ disabled —
 *   ปุ่มที่ disabled ขณะโฟกัสอยู่ Chrome ทิ้งโฟกัสไปต้นหน้า (กติกาโฟกัส กภ1)
 */
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../../api/client'
import { errorMessage, fieldErrorMessage } from '../../../api/errors'
import { createQuestion, updateQuestion, type QuizMedia, type QuizQuestion } from '../../../api/quizzes'
import { Button, ConfirmDialog, StatusBadge } from '../../../components/ui'
import { ContentKindIcon } from '../content/contentIcons'
import { LOCKED } from '../content/RowControls'
import { CheckIcon, InfoIcon, PlusIcon } from '../icons'
import { FieldError, IMAGE_BUTTON, INPUT, ImageThumb } from './editorParts'
import { MatchingPairs } from './MatchingPairs'
import { QuestionMediaSection } from './QuestionMediaSection'
import {
  MCQ_MAX_CHOICES,
  MCQ_MIN_CHOICES,
  CHOICE_TEXT_MAX,
  QUESTION_TEXT_MAX,
  buildQuestionInput,
  choiceHasImage,
  emptyChoice,
  errorsFromServer,
  formFromQuestion,
  hasErrors,
  newQuestionForm,
  pointsPerPair,
  questionImages,
  sameForm,
  validateQuestion,
  type ChoiceDraft,
  type EditableType,
  type QuestionErrors,
  type QuestionForm,
} from './questionForm'
import { checkQuizFile, quizAccept } from './quizFileRules'
import { questionTypeName } from './quizLabels'

/** ช่องข้อความหลายบรรทัด — หน้าตาเดียวกับคำอธิบายในแท็บตั้งค่า */
const TEXTAREA =
  'w-full resize-y rounded-control border bg-surface px-3.5 py-3 text-[15px] leading-[1.6] text-ink ' +
  'focus:outline-2 focus:outline-offset-1 focus:outline-brand ' +
  'disabled:border-line disabled:bg-canvas disabled:text-ink-muted'

/** ปุ่มลบตัวเลือก: ไอคอนไม่มีกรอบ สีรอง (ตาม .xbtn ใน board — การลบเป็นเรื่องรอง ไม่แข่งกับช่องกรอก) */
const REMOVE_BUTTON =
  'inline-flex h-[46px] w-9 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 ' +
  'bg-transparent p-0 text-ink-muted not-aria-disabled:hover:bg-track not-aria-disabled:hover:text-brand ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
  LOCKED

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
  courseId: string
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
  /** กด "ลบข้อนี้" (หน้าต่างยืนยันอยู่ที่แท็บ) / ยืนยัน "ยกเลิก" ของข้อใหม่ (ทิ้งข้อ — คว1) */
  onDelete: () => void
  /** แจ้งแท็บว่ามีการแก้ที่ยังไม่บันทึกไหม (ถามก่อนเปลี่ยนข้อ / ออกจากหน้า) */
  onDirtyChange: (dirty: boolean) => void
  /** สื่อของข้อเปลี่ยน (เพิ่ม / แก้คำอธิบาย / ลบ / เลื่อน) → แท็บแก้แคช */
  onMediaChange: (questionId: number, update: (media: QuizMedia[]) => QuizMedia[]) => void
  /** กำลังส่งไฟล์ประกอบโจทย์อยู่ไหม (แท็บถามก่อนเปลี่ยนข้อ / ออกจากหน้า) */
  onUploadingChange: (uploading: boolean) => void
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
  onMediaChange,
  onUploadingChange,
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
  /** ระบบเพิ่งบันทึกข้อใหม่ให้ตอนแนบไฟล์ (คท3) → กล่องเขียว "บันทึกข้อนี้ให้แล้ว เป็นข้อ N" */
  const [autoSaved, setAutoSaved] = useState(false)
  /** แนบไฟล์สำเร็จตอนข้อเดิมยังแก้ค้าง → กล่องส้มบอกว่าการแก้อื่นยังไม่บันทึก (ชื่อไฟล์) */
  const [attachedWhileDirty, setAttachedWhileDirty] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  /** เปิดหน้าต่างยืนยัน "ยกเลิก" อยู่ (คว1) */
  const [confirmCancel, setConfirmCancel] = useState(false)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const choiceRefs = useRef(new Map<string, HTMLInputElement>())
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  /** ตัวเลือก / คู่ที่กำลังเลือกรูปให้ (หน้าต่างเลือกไฟล์มีบานเดียวใช้ร่วมกัน) */
  const pickingKey = useRef<string | null>(null)
  /**
   * สิ่งที่ต้องโฟกัสหลังวาดใหม่: key ของช่องตัวเลือก (หลังเพิ่ม / ลบตัวเลือก), 'add' (ปุ่มเพิ่มตัวเลือก),
   * หรือค่า data-focus ของช่อง / ปุ่มที่เกิดใหม่ เช่น 'alt:<key>' (ช่องคำอธิบายรูปหลังใส่รูป),
   * 'image:<key>' (ปุ่มใส่รูปหลังเอารูปออก), 'left:<key>' / 'dist:<key>' / 'add-distractor' (ข้อจับคู่)
   */
  const focusNext = useRef<string | 'add' | null>(null)

  // ข้อใหม่เทียบกับฟอร์มว่าง: เพิ่งกดเพิ่มแล้วยังไม่พิมพ์ = ไม่ถือว่าแก้ (เปลี่ยนข้อได้ไม่ต้องถาม — ข้อใหม่หายไปเฉย ๆ)
  const dirty = !sameForm(form, baseline)
  useEffect(() => {
    onDirtyChange(dirty && !locked)
  }, [dirty, locked, onDirtyChange])
  useEffect(() => {
    onUploadingChange(uploading)
  }, [uploading, onUploadingChange])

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
    const choice = choiceRefs.current.get(target)
    if (target === 'add') addButtonRef.current?.focus()
    else if (choice) choice.focus()
    // ช่อง / ปุ่มที่เกิดใหม่ — หาด้วย data-focus (ไม่ต้องเก็บ ref ทุกช่อง)
    else document.querySelector<HTMLElement>(`[data-focus="${target}"]`)?.focus()
  })

  const disabled = locked || saving

  /**
   * ข้อความของรหัส error: ขึ้นต้น quizzes. = ข้อความของหน้านี้ ; รหัสไฟล์ (รูปของตัวเลือกที่ตรวจในหน้า —
   * quizFileRules.ts) อยู่ในกลุ่ม error กลาง ; อื่น ๆ = รหัสรายช่องของ backend
   */
  const message = (code: string | undefined): string | undefined => {
    if (!code) return undefined
    if (code.startsWith('quizzes.')) return t(code as 'quizzes.pointsInvalid')
    if (code === 'quiz_image_type_not_allowed' || code.startsWith('content_file_')) return errorMessage(code)
    return fieldErrorMessage(code)
  }

  /** แก้ค่าในฟอร์ม: ซ่อนป้าย "บันทึกแล้ว" / กล่องแจ้งผลการแนบ + ล้าง error ของช่องที่แก้ */
  function update(next: QuestionForm, clear: (current: QuestionErrors) => QuestionErrors) {
    setForm(next)
    setSaved(false)
    setAutoSaved(false)
    setAttachedWhileDirty(null)
    setFormError(undefined)
    setErrors(clear)
  }

  /**
   * ตรวจในหน้า ; ไม่ผ่าน = แสดงช่องแดง — ใช้ทั้งตอนกด "บันทึกข้อนี้" และตอนกดแนบไฟล์ของข้อใหม่ (คท3)
   * @param withSummary แสดงข้อความสรุปท้ายฟอร์มด้วย (ตอนแนบไฟล์ ส่วนไฟล์บอกเหตุผลเองใต้ปุ่ม)
   */
  function checkForm(withSummary: boolean): boolean {
    const found = validateQuestion(form)
    if (!hasErrors(found)) return true
    setErrors(found)
    if (withSummary) setFormError(t('quizzes.fixErrors'))
    return false
  }

  /**
   * บันทึกทั้งข้อ (+ รูปใหม่ของตัวเลือก — คธ1) ; คืนข้อที่บันทึกแล้ว หรือ null ถ้าไม่สำเร็จ (บอกเหตุผลในฟอร์มแล้ว)
   * เรียกหลัง checkForm ผ่าน
   */
  async function persist(): Promise<QuizQuestion | null> {
    setSaving(true)
    setFormError(undefined)
    try {
      const creating = question === null
      const input = buildQuestionInput(form, creating)
      const images = questionImages(form)
      const result = creating
        ? await createQuestion(courseId, quizId, input, images)
        : await updateQuestion(courseId, question.id, input, images)
      const fresh = formFromQuestion(result)
      setBaseline(fresh)
      setForm(fresh)
      setErrors({})
      setAttachedWhileDirty(null)
      onSaved(result, creating)
      return result
    } catch (caught) {
      if (caught instanceof ApiError && Object.keys(caught.fields).length > 0) {
        setErrors(errorsFromServer(caught.fields, form))
        setFormError(t('quizzes.fixErrors'))
      } else {
        setFormError(errorMessage(caught instanceof ApiError ? caught.code : 'unknown'))
      }
      return null
    } finally {
      setSaving(false)
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (disabled || !checkForm(true)) return
    if (await persist()) {
      setAutoSaved(false)
      setSaved(true)
    }
  }

  /**
   * เลือกรูปให้ตัวเลือกปรนัย / ฝั่งซ้ายของคู่: ตรวจชนิด / ขนาดในหน้า (ไม่ผ่าน = ข้อความแดงใต้แถวนั้น ไม่ใส่รูป ;
   * รูปฝั่งซ้ายใช้กติกาเดียวกับรูปของตัวเลือก — 'choice' ใน quizFileRules) ;
   * ผ่าน = เก็บไว้ในฟอร์มรอส่งพร้อม "บันทึกข้อนี้" (คธ1) — แทนรูปเดิมถ้ามี
   */
  function attachImage(key: string, file: File) {
    const problem = checkQuizFile(file, 'choice')
    if (form.kind === 'mcq') {
      if (problem) {
        setErrors((current) => ({ ...current, choiceText: { ...current.choiceText, [key]: problem } }))
        return
      }
      const choices = form.choices.map((choice) =>
        choice.key === key ? { ...choice, newImage: file, removeImage: false } : choice,
      )
      update({ ...form, choices }, (current) => {
        const choiceText = { ...current.choiceText }
        delete choiceText[key]
        return { ...current, choiceText, choices: undefined }
      })
    } else if (form.kind === 'matching') {
      if (problem) {
        setErrors((current) => ({ ...current, pairLeft: { ...current.pairLeft, [key]: problem } }))
        return
      }
      const pairs = form.pairs.map((pair) =>
        pair.key === key ? { ...pair, newImage: file, removeImage: false } : pair,
      )
      update({ ...form, pairs }, (current) => {
        const pairLeft = { ...current.pairLeft }
        delete pairLeft[key]
        return { ...current, pairLeft, pairs: undefined }
      })
    } else return
    // ช่องคำอธิบายรูปปรากฏขึ้นมาใหม่ — โฟกัสไว้ที่ช่องนี้ (ช่องใหม่ที่อยู่ใกล้รูปที่สุด ; กรอกหรือกด Tab ข้ามได้ — ไม่บังคับตั้งแต่ คฮ2)
    focusNext.current = `alt:${key}`
  }

  // ปุ่ม "ยกเลิก" (คว1): ข้อใหม่กดได้เสมอ ; ข้อที่บันทึกแล้วกดได้เมื่อมีการแก้ค้าง ; ระหว่างบันทึก / ส่งไฟล์กดไม่ได้
  const canCancel = !saving && !uploading && (question === null || dirty)

  /** ยืนยัน "ยกเลิก": ข้อใหม่ → ทิ้งทั้งข้อ ; ข้อเดิม → กลับไปค่าที่บันทึกล่าสุด + ล้างข้อความ error / กล่องแจ้งผล */
  function confirmCancelEdit() {
    setConfirmCancel(false)
    if (question === null) {
      onDelete()
      return
    }
    setForm(baseline)
    setErrors({})
    setFormError(undefined)
    setSaved(false)
    setAttachedWhileDirty(null)
  }

  /** ข้อใหม่: ระบบบันทึกข้อให้ก่อนส่งไฟล์ (คท3) — ส่วนไฟล์ตรวจด้วย checkForm(false) มาแล้วตอนกดแนบ */
  async function saveBeforeAttach(): Promise<QuizQuestion | null> {
    if (disabled) return null
    const result = await persist()
    if (result) setAutoSaved(true)
    return result
  }

  const kind = form.kind
  const typeName = questionTypeName(t, kind)
  const textError = message(errors.text)
  const pointsError = message(errors.points)
  // จับคู่: บอกคะแนนต่อคู่ (แบ่งเท่ากันทุกคู่ — block-5.md "คะแนนต่อข้อ") ; คะแนน 0 / ยังกรอกไม่ถูก = ข้อความปกติ
  const perPair = form.kind === 'matching' ? pointsPerPair(form.points, form.pairs.length) : null
  const pointsHint = perPair
    ? t(perPair.exact ? 'quizzes.matchingPointsHint' : 'quizzes.matchingPointsHintApprox', {
        count: form.kind === 'matching' ? form.pairs.length : 0,
        each: perPair.each,
      })
    : t('quizzes.pointsHint')

  return (
    <form
      noValidate
      onSubmit={(event) => void save(event)}
      className="flex flex-col gap-5 rounded-card border border-line bg-surface px-4 py-[18px] lg:px-6 lg:py-6"
      aria-labelledby={`${ids.text}-heading`}
    >
      {/* เลขข้อใช้ number (เลขเดียวกับหัวข้อ "ข้อ N") ไม่ใช้ question.order — order จาก backend เริ่มที่ 0
          และอาจข้ามเลขหลังลบข้อ (เคยขึ้น "เป็นข้อ 0" — ขั้น 5.11) */}
      {autoSaved && question && (
        <p
          role="status"
          className="m-0 flex items-center gap-2 rounded-[10px] bg-ok-soft px-3.5 py-2.5 text-sm font-semibold text-ok"
        >
          <CheckIcon />
          {t('quizzes.autoSaved', { number })}
        </p>
      )}
      <div className="flex items-center gap-2.5">
        <h2 id={`${ids.text}-heading`} className="m-0 font-display text-[22px] leading-tight font-semibold">
          {question ? t('quizzes.questionNumber', { number }) : t('quizzes.newQuestion')}
        </h2>
        <StatusBadge tone="mute" size="sm">
          {typeName}
        </StatusBadge>
        {!locked && question !== null && (
          <Button
            variant="danger-text"
            className={`ml-auto ${LOCKED}`}
            // ระหว่างส่งไฟล์ลบข้อไม่ได้ (ไฟล์ที่กำลังส่งจะไม่มีข้อให้ผูก)
            aria-disabled={saving || uploading || undefined}
            onClick={() => {
              if (!saving && !uploading) onDelete()
            }}
          >
            {t('quizzes.deleteQuestion')}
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
          rows={kind === 'true_false' ? 3 : kind === 'mcq' ? 7 : 2}
          maxLength={QUESTION_TEXT_MAX}
          disabled={disabled}
          aria-invalid={textError ? true : undefined}
          aria-describedby={[ids.textHint, textError ? ids.textError : ''].filter(Boolean).join(' ')}
          className={`${TEXTAREA} ${textError ? 'border-danger' : 'border-field'}`}
          value={form.text}
          onChange={(event) =>
            update({ ...form, text: event.target.value }, (current) => ({ ...current, text: undefined }))
          }
        />
        {textError && <FieldError id={ids.textError}>{textError}</FieldError>}
      </div>

      {/* ไฟล์ประกอบโจทย์: ส่งทันทีที่เลือก (คธ1) ; ข้อใหม่ระบบบันทึกข้อให้ก่อน (คท3) */}
      <QuestionMediaSection
        courseId={courseId}
        question={question}
        locked={locked}
        busy={saving}
        checkBeforeAttach={() => !disabled && checkForm(false)}
        formReady={!hasErrors(validateQuestion(form))}
        saveBeforeAttach={saveBeforeAttach}
        onMediaChange={onMediaChange}
        onAttached={(name) => {
          // ข้อเดิมแก้ค้าง: ไฟล์บันทึกแล้วแต่การแก้อื่นยังไม่ — บอกให้ชัด ไม่ให้เข้าใจว่าบันทึกทั้งหมดแล้ว
          if (question !== null && dirty) setAttachedWhileDirty(name)
        }}
        onUploadingChange={setUploading}
      />
      {attachedWhileDirty && (
        <p
          role="status"
          className="m-0 flex items-start gap-2 rounded-[10px] bg-warn-soft px-3.5 py-2.5 text-sm leading-[1.55] font-semibold text-warn"
        >
          <span className="mt-0.5 shrink-0">
            <InfoIcon />
          </span>
          {t('quizzes.mediaAttachedUnsaved', { name: attachedWhileDirty })}
        </p>
      )}

      {kind === 'matching' ? (
        <MatchingPairs
          form={form as QuestionForm & { kind: 'matching' }}
          errors={errors}
          disabled={disabled}
          locked={locked}
          message={message}
          onChange={(next, clear) => update(next, clear)}
          onPickImage={(key) => {
            if (disabled) return
            pickingKey.current = key
            imageInputRef.current?.click()
          }}
          requestFocus={(target) => {
            focusNext.current = target
          }}
        />
      ) : kind === 'mcq' ? (
        <>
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
            onPickImage={(key) => {
              if (disabled) return
              pickingKey.current = key
              imageInputRef.current?.click()
            }}
            requestFocus={(target) => {
              focusNext.current = target
            }}
          />
        </>
      ) : (
        <TrueFalseAnswer
          form={form}
          error={message(errors.answer)}
          disabled={disabled}
          ids={ids}
          onChange={(answer) => update({ ...form, answer }, (current) => ({ ...current, answer: undefined }))}
        />
      )}

      {/* ช่องเลือกรูปของตัวเลือก / ฝั่งซ้ายของคู่ (ซ่อน) — ปุ่มรูปภาพ / "เปลี่ยนรูป" ของแต่ละแถวสั่งเปิด */}
      <input
        ref={imageInputRef}
        type="file"
        accept={quizAccept('choice')}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file && pickingKey.current) attachImage(pickingKey.current, file)
        }}
      />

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
          className={`${INPUT} max-w-[110px] ${pointsError ? 'border-danger' : 'border-field'}`}
          value={form.points}
          onChange={(event) =>
            update({ ...form, points: event.target.value }, (current) => ({ ...current, points: undefined }))
          }
        />
        {pointsError ? (
          <FieldError id={ids.pointsError}>{pointsError}</FieldError>
        ) : (
          <p id={ids.pointsHint} className="m-0 text-[13.5px] leading-[1.55] text-ink-muted">
            {pointsHint}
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
          {/* มือถือ: 2 ปุ่มแบ่งความกว้างกัน ; จอใหญ่ชิดขวา */}
          <div className="ml-auto flex gap-2.5 max-lg:w-full max-lg:*:grow">
            <Button
              variant="secondary"
              className={LOCKED}
              // aria-disabled ไม่ใช่ disabled — กดแล้วปุ่มกดไม่ได้ต่อ Chrome จะทิ้งโฟกัสไปต้นหน้า (กภ1)
              aria-disabled={!canCancel || undefined}
              onClick={() => {
                if (canCancel) setConfirmCancel(true)
              }}
            >
              {t('quizzes.cancelEdit')}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t('quizzes.savingQuestion') : t('quizzes.saveQuestion')}
            </Button>
          </div>
        </div>
      )}
      {confirmCancel && (
        <ConfirmDialog
          title={t(question === null ? 'quizzes.cancelNewTitle' : 'quizzes.cancelEditTitle')}
          description={
            question === null
              ? [t('quizzes.cancelNewBody')]
              : [t('quizzes.cancelEditBody'), t('quizzes.cancelEditMediaKept')]
          }
          confirmLabel={t(question === null ? 'quizzes.cancelNewConfirm' : 'quizzes.cancelEditConfirm')}
          cancelLabel={t('quizzes.switchStay')}
          onConfirm={confirmCancelEdit}
          onCancel={() => setConfirmCancel(false)}
        />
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
  onPickImage,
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
  /** เปิดหน้าต่างเลือกรูปให้ตัวเลือกนี้ (ตัวแก้ตรวจไฟล์แล้วใส่ในฟอร์ม) */
  onPickImage: (key: string) => void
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
    const choiceAlt = { ...current.choiceAlt }
    delete choiceAlt[key]
    return { ...current, choiceText, choiceAlt, choices: undefined }
  }

  /** แก้ตัวเลือกช่องหนึ่ง */
  function patchChoice(key: string, patch: Partial<ChoiceDraft>) {
    const choices = form.choices.map((item) => (item.key === key ? { ...item, ...patch } : item))
    onChange({ ...form, choices }, clearChoice(key))
  }

  /** เอารูปออก: รูปที่เพิ่งเลือก = ทิ้ง ; รูปที่บันทึกไว้ = สั่งลบตอนบันทึก (remove_image) */
  function removeImage(choice: ChoiceDraft) {
    if (disabled) return
    // ปุ่มที่กดหายไปพร้อมการ์ดรูป → โฟกัสปุ่มใส่รูปที่กลับมาในแถวเดิม
    requestFocus(`image:${choice.key}`)
    patchChoice(choice.key, { newImage: null, removeImage: choice.imageLink !== null })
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
        const hasImage = choiceHasImage(choice)
        const error = message(errors.choiceText?.[choice.key])
        const altError = message(errors.choiceAlt?.[choice.key])
        const errorId = `${ids.choices}-${choice.key}-error`
        const altId = `${ids.choices}-${choice.key}-alt`
        const altErrorId = `${altId}-error`
        // คำอธิบายใต้ช่อง (ขั้น 5.9 ง — ผู้ใช้ขอ) บอกความต่างของ 2 ช่อง: ข้อความ = ทุกคนเห็น / คำอธิบายรูป = ซ่อน
        const textHintId = `${ids.choices}-${choice.key}-text-hint`
        const altHintId = `${altId}-hint`

        const textInput = (
          <input
            ref={(element) => {
              if (element) choiceRefs.current.set(choice.key, element)
              else choiceRefs.current.delete(choice.key)
            }}
            aria-label={t('quizzes.choiceLabel', { number })}
            placeholder={hasImage ? t('quizzes.choiceTextOptional') : undefined}
            maxLength={CHOICE_TEXT_MAX}
            autoComplete="off"
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={
              [error && errorId, hasImage && textHintId].filter(Boolean).join(' ') || undefined
            }
            className={`${INPUT} ${hasImage ? 'h-10 text-sm' : 'grow max-[359px]:basis-full'} ${error ? 'border-danger' : 'border-field'}`}
            value={choice.text}
            onChange={(event) => patchChoice(choice.key, { text: event.target.value })}
          />
        )
        // คำตอบที่ถูก: วิทยุกลุ่มเดียวกัน ; จอใหญ่บอกเต็ม / มือถือ "ถูก" (ตาม board)
        const correctPick = (
          <label
            className={
              'inline-flex shrink-0 items-center gap-2 rounded-control border px-3 text-sm ' +
              'whitespace-nowrap lg:min-w-[180px] ' +
              (hasImage ? 'h-10 ' : 'h-[46px] ') +
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ' +
              (disabled ? 'cursor-not-allowed ' : 'cursor-pointer ') +
              (isCorrect
                ? 'border-ok bg-ok-soft font-semibold text-ok'
                : 'border-field bg-surface font-medium text-ink-muted')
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
        )
        const removeButton = !locked && (
          <button
            type="button"
            className={REMOVE_BUTTON}
            aria-label={t('quizzes.removeChoice', { number })}
            aria-disabled={disabled || !canRemove || undefined}
            onClick={() => remove(index)}
          >
            <RemoveIcon />
          </button>
        )

        if (!hasImage) {
          // ตัวเลือกข้อความ: [ข้อความ] [รูปภาพ] [คำตอบที่ถูก] [✕] (board ปรนัย)
          // จอแคบกว่า 360px: ช่องข้อความเต็มแถว ปุ่มลงแถวล่าง — ถ้าอยู่แถวเดียวช่องข้อความเหลือ ~57px
          // อ่านไม่ออก (พบตอนทดสอบที่ 320px ขั้น 5.5 ก3) ; 390px ยังแถวเดียวตาม board
          return (
            <div key={choice.key} className="flex flex-col gap-1">
              <div className="flex items-center gap-2 max-[359px]:flex-wrap lg:gap-3">
                {textInput}
                {!locked && (
                  <button
                    type="button"
                    data-focus={`image:${choice.key}`}
                    className={IMAGE_BUTTON}
                    aria-label={t('quizzes.choiceAddImage', { number })}
                    aria-disabled={disabled || undefined}
                    onClick={() => onPickImage(choice.key)}
                  >
                    <ContentKindIcon kind="image" size={18} />
                  </button>
                )}
                {correctPick}
                {removeButton}
              </div>
              {error && <FieldError id={errorId}>{error}</FieldError>}
            </div>
          )
        }

        // ตัวเลือกที่มีรูป: การ์ด [รูป | ข้อความ + คำอธิบายรูป | คำตอบที่ถูก / เปลี่ยนรูป / เอารูปออก]
        // (board "ปรนัยที่ตัวเลือกเป็นรูป" ; ตัวที่ถูกมีแถบเขียวด้านซ้าย)
        return (
          <div key={choice.key} className="flex flex-col gap-1">
            <div
              className={
                'grid gap-3 rounded-[10px] border bg-surface p-2.5 lg:grid-cols-[150px_minmax(0,1fr)_auto] ' +
                (isCorrect ? 'border-accent shadow-[inset_3px_0_0_var(--color-ok)]' : 'border-line')
              }
            >
              <ImageThumb file={choice.newImage} link={choice.removeImage ? null : choice.imageLink} />
              <div className="flex min-w-0 flex-col gap-2">
                {choice.newImage && (
                  <StatusBadge tone="mute" size="sm" className="self-start">
                    {t('quizzes.choiceImagePending')}
                  </StatusBadge>
                )}
                <div className="flex flex-col gap-1">
                  {textInput}
                  <p id={textHintId} className="m-0 text-[12.5px] leading-[1.5] text-ink-muted">
                    {t('quizzes.choiceTextHint')}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor={altId} className="text-[13.5px] font-semibold">
                    {t('quizzes.choiceAltLabel')}{' '}
                    <span className="font-normal text-ink-muted">{t('quizzes.choiceAltOptional')}</span>
                  </label>
                  <input
                    id={altId}
                    data-focus={`alt:${choice.key}`}
                    aria-label={t('quizzes.choiceAltLabelFull', { number })}
                    maxLength={300}
                    autoComplete="off"
                    disabled={disabled}
                    aria-invalid={altError ? true : undefined}
                    aria-describedby={
                      [altError && altErrorId, altHintId].filter(Boolean).join(' ') || undefined
                    }
                    className={`${INPUT} h-10 text-sm ${altError ? 'border-danger' : 'border-field'}`}
                    value={choice.imageAlt}
                    onChange={(event) => patchChoice(choice.key, { imageAlt: event.target.value })}
                  />
                  {altError && <FieldError id={altErrorId}>{altError}</FieldError>}
                  <p id={altHintId} className="m-0 text-[12.5px] leading-[1.5] text-ink-muted">
                    {t('quizzes.imageAltHint')}
                  </p>
                </div>
              </div>
              {/* แถวบน [คำตอบที่ถูก … ✕] แถวล่าง [เปลี่ยนรูป][เอารูปออก] (จอใหญ่เรียงลงขวา ตาม board) —
                  ลำดับใน DOM ตรงกับที่ตาเห็น ลำดับกด Tab จึงไม่กระโดด */}
              <div className="flex flex-col gap-1 lg:items-end">
                <div className="flex items-center justify-between gap-2">
                  {correctPick}
                  {removeButton}
                </div>
                {!locked && (
                  <div className="flex flex-wrap gap-x-3 lg:flex-col lg:items-end">
                    <Button
                      variant="text"
                      className={`h-10 ${LOCKED}`}
                      aria-label={t('quizzes.choiceChangeImageLabel', { number })}
                      aria-disabled={disabled || undefined}
                      onClick={() => {
                        if (!disabled) onPickImage(choice.key)
                      }}
                    >
                      {t('quizzes.choiceChangeImage')}
                    </Button>
                    <Button
                      variant="danger-text"
                      className={`h-10 ${LOCKED}`}
                      aria-label={t('quizzes.choiceRemoveImageLabel', { number })}
                      aria-disabled={disabled || undefined}
                      onClick={() => removeImage(choice)}
                    >
                      {t('quizzes.choiceRemoveImage')}
                    </Button>
                  </div>
                )}
              </div>
            </div>
            {error && <FieldError id={errorId}>{error}</FieldError>}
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
                (checked ? 'border-brand bg-canvas font-semibold' : 'border-field bg-surface')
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
