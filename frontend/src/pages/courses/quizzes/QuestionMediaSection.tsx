/**
 * ส่วน "ไฟล์ประกอบโจทย์" ในตัวแก้คำถาม (ขั้น 5.5 ก3 — docs/api.md §11.6)
 * หน้าตาตาม board "แก้คำถาม — สถานะของไฟล์ประกอบโจทย์และรูปตัวเลือก" (+ มือถือ) และ
 * ส่วนไฟล์ของ board "ปรนัยที่ตัวเลือกเป็นรูป"
 *
 *   ไฟล์ประกอบโจทย์ (ไม่บังคับ)                      2 จาก 3 ไฟล์
 *   [▶] ลูป while ทำงานทีละรอบ / วิดีโอจาก YouTube        ↑ ↓ 🗑
 *   [รูป] while-loop.png / PNG 184 KB [คำอธิบายรูป…]      ↑ ↓ 🗑
 *   [⇪ อัปโหลดรูปหรือวิดีโอ] [🔗 วางลิงก์ YouTube]
 *
 * กติกา (block-5.md):
 * - **ส่งทันทีที่เลือกไฟล์ (คธ1)** แยกจากปุ่ม "บันทึกข้อนี้" — มีแถบความคืบหน้าแบบแท็บเนื้อหา (api/upload.ts)
 *   ส่งครบทุกไบต์แล้วซ่อนปุ่มหยุด + "ส่งไฟล์ครบแล้ว กำลังบันทึก…" (กศ1)
 * - **อัปโหลดทีละไฟล์** (ผู้ใช้อนุมัติกับ board 2026-12-13): ระหว่างส่ง ปุ่มเพิ่มกดไม่ได้ — ลำดับไฟล์ชัด
 *   และข้อใหม่ถูกบันทึกให้แค่ครั้งเดียว
 * - **ข้อใหม่ (คท3)**: กดแนบ → ตรวจข้อในหน้าทันที (ไม่ครบ = ไม่เปิดหน้าต่างเลือกไฟล์ + ชี้ช่องแดง) →
 *   เปิดหน้าต่างเลือกไฟล์ → **เลือกไฟล์แล้วจึงบันทึกข้อ** → ส่งไฟล์
 *   ทำไมบันทึกหลังเลือกไฟล์ ไม่ใช่ก่อน: เบราว์เซอร์เปิดหน้าต่างเลือกไฟล์ได้เฉพาะตอนที่ผู้ใช้เพิ่งกด
 *   (user gesture) — ถ้ารอบันทึกข้อเสร็จก่อนแล้วค่อยสั่งเปิด เบราว์เซอร์จะไม่ยอมเปิด ;
 *   และกดยกเลิกหน้าต่างเลือกไฟล์ = ไม่บันทึกอะไร
 *   บันทึกข้อไม่สำเร็จ → ทิ้งไฟล์ (ตัวแก้บอกเหตุผล) ; บันทึกได้แต่ส่งไฟล์ไม่สำเร็จ → ข้อยังบันทึกอยู่ + กล่องแดง
 * - ไฟล์ผิดชนิด / ใหญ่เกิน ตรวจในหน้าก่อน (quizFileRules.ts) → กล่องแดง "ปิด" อย่างเดียว ไม่บันทึกข้อ ;
 *   ส่งไม่สำเร็จเพราะเน็ต / ระบบขัดข้อง → มี "ลองใหม่" (ลองแล้วอาจผ่าน) ; error อื่นลองใหม่ก็ไม่ผ่าน → "ปิด"
 * - คำอธิบายรูป: แก้ในแถวแล้วบันทึกเมื่อออกจากช่อง (PATCH) — ไม่รวมกับ "บันทึกข้อนี้" เพราะไฟล์บันทึกแยกอยู่แล้ว
 * - เอาออกถามยืนยันก่อน (ไฟล์ถูกลบจริง กู้คืนไม่ได้) ; เสร็จแล้วโฟกัสหัวข้อของส่วนนี้ (สิ่งที่โฟกัสอยู่หายไป)
 * - ปุ่มที่กดไม่ได้ชั่วคราวใช้ aria-disabled ไม่ใช่ disabled (Chrome ทิ้งโฟกัสไปต้นหน้า — กภ1) ;
 *   ลูกศรที่ถึงบนสุด / ล่างสุดใช้ disabled จริง แล้วคืนโฟกัสให้ลูกศรอีกตัว (แบบ RowControls)
 * - locked (มีผู้เรียนทำแล้ว / ผู้ดูแลระบบ / วิชาที่ปิด): ดูอย่างเดียว คำอธิบายรูปแสดงเป็นข้อความ
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../../api/client'
import { errorMessage, fieldErrorMessage } from '../../../api/errors'
import {
  addQuestionYoutube,
  deleteQuestionMedia,
  moveQuestionMedia,
  updateQuestionMedia,
  uploadQuestionMedia,
  type QuizMedia,
  type QuizQuestion,
} from '../../../api/quizzes'
import { UploadAbortedError } from '../../../api/upload'
import { Button, ConfirmDialog } from '../../../components/ui'
import { formatFileSize, youtubeVideoId } from '../content/contentLabels'
import { ArrowDownIcon, ArrowUpIcon, ContentKindIcon } from '../content/contentIcons'
import { LOCKED } from '../content/RowControls'
import { InfoIcon } from '../icons'
import { checkQuizFile, quizAccept } from './quizFileRules'
import { PlayIcon, TrashIcon } from './quizIcons'

/** ข้อละไม่เกิน 3 ชิ้น (MEDIA_MAX_PER_QUESTION ของ backend — ขร3 / ขศ2) */
export const MEDIA_MAX = 3

/** ปุ่มไอคอนในแถว (↑ ↓ 🗑) ขนาด 36px ตาม board */
const ICON_BUTTON =
  'inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 ' +
  'bg-transparent p-0 text-brand not-disabled:not-aria-disabled:hover:bg-canvas disabled:cursor-not-allowed ' +
  'disabled:text-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
  LOCKED

/** แถวไฟล์: รูปย่อ | ชื่อ + รายละเอียด | ปุ่ม — มือถือปุ่มลงไปอยู่ใต้ชื่อ (board มือถือ) */
const ROW =
  'grid grid-cols-[64px_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-[10px] border px-3 py-2.5 ' +
  'lg:grid-cols-[84px_minmax(0,1fr)_auto]'
const THUMB =
  'flex h-[42px] w-16 items-center justify-center overflow-hidden rounded-[7px] border lg:h-[54px] lg:w-[84px]'
const ROW_ACTIONS = 'col-start-2 -ml-2 flex items-center gap-1 lg:col-start-3 lg:ml-0'

/** ข้อความของรหัสปัญหาไฟล์ (รหัสของหน้านี้ `quizzes.*` หรือรหัส error กลาง) */
function useCodeMessage() {
  const { t } = useTranslation()
  return (code: string) =>
    code.startsWith('quizzes.') ? t(code as 'quizzes.imageTooLarge') : errorMessage(code)
}

/** ส่งไม่สำเร็จแบบที่ลองใหม่แล้วอาจผ่าน: เน็ตหลุด / ระบบขัดข้อง / ส่งถี่เกิน */
function isRetryable(caught: unknown): boolean {
  if (!(caught instanceof ApiError)) return false
  return caught.status === 0 || caught.status >= 500 || caught.status === 429
}

/** ไฟล์ที่กำลังส่ง */
type ActiveUpload = { name: string; loaded: number; total: number; sent: boolean }
/** กล่องแดงของไฟล์ที่ส่งไม่สำเร็จ — retry มีเฉพาะกรณีที่ลองใหม่แล้วอาจผ่าน */
type FailedUpload = {
  key: number
  name: string
  kind: 'image' | 'video'
  reason: string
  retry: { file: File; questionId: number } | null
}

export type QuestionMediaSectionProps = {
  courseId: number
  /** ข้อที่บันทึกแล้ว ; null = ข้อใหม่ (แนบแล้วระบบบันทึกข้อให้ก่อน — คท3) */
  question: QuizQuestion | null
  locked: boolean
  /** ตัวแก้กำลังบันทึกข้อ → ปุ่มเพิ่มกดไม่ได้ชั่วคราว */
  busy: boolean
  /**
   * ข้อใหม่: ตรวจข้อในหน้าทันที (ตัวแก้แสดงช่องแดงเอง) — true = พร้อมบันทึก
   * ต้องเป็นงานทันที (ไม่ใช่ Promise) เพราะเรียกก่อนเปิดหน้าต่างเลือกไฟล์ในการกดครั้งเดียวกัน
   */
  checkBeforeAttach: () => boolean
  /**
   * ข้อในตัวแก้กรอกครบตามเงื่อนไขแล้ว (ตรวจในหน้าแบบเดียวกับ checkBeforeAttach) — ขั้น 5.9 ข:
   * ข้อความเตือน "แก้ช่องสีแดงก่อนแนบไฟล์" หายเองเมื่อค่านี้เป็น true
   */
  formReady: boolean
  /** ข้อใหม่: บันทึกข้อ ; ไม่สำเร็จ = null (ตัวแก้แสดงเหตุผลเอง) */
  saveBeforeAttach: () => Promise<QuizQuestion | null>
  /** สื่อของข้อเปลี่ยน → แท็บแก้แคช (หน้าจอเปลี่ยนทันที) */
  onMediaChange: (questionId: number, update: (media: QuizMedia[]) => QuizMedia[]) => void
  /** แนบสำเร็จ (ตัวแก้ใช้บอกว่าการแก้อื่นยังไม่บันทึก) */
  onAttached: (name: string) => void
  /** กำลังส่งไฟล์อยู่ไหม (แท็บถามก่อนเปลี่ยนข้อ / ออกจากหน้า) */
  onUploadingChange: (uploading: boolean) => void
}

export function QuestionMediaSection({
  courseId,
  question,
  locked,
  busy,
  checkBeforeAttach,
  formReady,
  saveBeforeAttach,
  onMediaChange,
  onAttached,
  onUploadingChange,
}: QuestionMediaSectionProps) {
  const { t } = useTranslation()
  const codeMessage = useCodeMessage()
  const ids = { label: useId(), hint: useId(), youtube: useId(), youtubeError: useId(), need: useId() }
  const fileInputRef = useRef<HTMLInputElement>(null)
  const labelRef = useRef<HTMLSpanElement>(null)
  const youtubeButtonRef = useRef<HTMLButtonElement>(null)
  const youtubeInputRef = useRef<HTMLInputElement>(null)
  /** คำอธิบายรูปของไฟล์ที่กำลังบันทึก (กันส่งซ้ำ) */
  const savingAlt = useRef(new Set<number>())
  const arrowRefs = useRef(new Map<string, HTMLButtonElement>())
  const controllerRef = useRef<AbortController | null>(null)
  const failKey = useRef(0)
  /** โฟกัสที่ต้องย้ายหลังหน้าจอวาดใหม่ (สิ่งที่โฟกัสอยู่หายไป / ย้ายที่) */
  const focusNext = useRef<string | null>(null)

  const [active, setActive] = useState<ActiveUpload | null>(null)
  const [failures, setFailures] = useState<FailedUpload[]>([])
  const [needQuestion, setNeedQuestion] = useState(false)
  const [youtubeOpen, setYoutubeOpen] = useState(false)
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [youtubeError, setYoutubeError] = useState<string>()
  const [youtubeBusy, setYoutubeBusy] = useState(false)
  const [rowBusy, setRowBusy] = useState(false)
  const [actionError, setActionError] = useState<string>()
  const [confirmRemove, setConfirmRemove] = useState<QuizMedia | null>(null)
  const [removeError, setRemoveError] = useState<string>()
  const [altDrafts, setAltDrafts] = useState<Record<number, string>>({})
  const [altErrors, setAltErrors] = useState<Record<number, string>>({})

  // ขั้น 5.9 ข (ผู้ใช้ขอ): ข้อความเตือนแนบไฟล์หายเองเมื่อกรอกครบ — ปรับ state ระหว่างวาด (แบบที่ React แนะนำ
  // สำหรับค่าที่ขึ้นกับ prop) แทน useEffect เพื่อไม่ให้มีจังหวะที่ยังเห็นข้อความเก่าอยู่ 1 ภาพ ;
  // กรอกผิดอีกครั้งไม่ขึ้นเองจนกว่าจะกดแนบใหม่ (ไม่ให้ข้อความแดงเด้งขึ้นระหว่างพิมพ์ทั้งที่ยังไม่ได้กดแนบ)
  if (needQuestion && formReady) setNeedQuestion(false)

  const media = [...(question?.media ?? [])].sort((a, b) => a.order - b.order)
  const full = media.length >= MEDIA_MAX
  // ปุ่มเพิ่มกดไม่ได้ชั่วคราว (ยังรับโฟกัส): กำลังส่ง / กำลังบันทึกข้อ / ครบ 3 ชิ้น
  const addBlocked = busy || active !== null || youtubeBusy || rowBusy || full

  // ตัวแก้ถูกถอด (เปลี่ยนข้อ / ออกจากหน้า) ระหว่างส่ง → หยุดส่ง (แท็บถามยืนยันก่อนแล้ว)
  useEffect(() => () => controllerRef.current?.abort(), [])

  useEffect(() => {
    const target = focusNext.current
    if (target === null || rowBusy) return
    focusNext.current = null
    if (target === 'label') labelRef.current?.focus()
    else if (target === 'youtube-button') youtubeButtonRef.current?.focus()
    else if (target === 'youtube-input') youtubeInputRef.current?.focus()
    else {
      // ลูกศรที่กด — ถึงบนสุด / ล่างสุดแล้ว (disabled) → ลูกศรอีกตัวของแถวเดียวกัน
      const pressed = arrowRefs.current.get(target)
      const other = arrowRefs.current.get(
        target.endsWith(':up') ? target.replace(':up', ':down') : target.replace(':down', ':up'),
      )
      ;(pressed && !pressed.disabled ? pressed : other)?.focus()
    }
  })

  /** ข้อใหม่: ตรวจก่อนแนบ — ไม่ครบ = บอกเหตุผลใต้ปุ่ม (ช่องแดงตัวแก้แสดงเอง) */
  function readyToAttach(): boolean {
    if (question) return true
    const ready = checkBeforeAttach()
    setNeedQuestion(!ready)
    return ready
  }

  function chooseFile() {
    if (addBlocked || locked) return
    setActionError(undefined)
    // ต้องสั่งเปิดหน้าต่างเลือกไฟล์ในการกดครั้งนี้ทันที (user gesture) — จึงตรวจแบบทันที ไม่บันทึกก่อน (คท3)
    if (!readyToAttach()) return
    fileInputRef.current?.click()
  }

  async function handleFile(file: File) {
    const problem = checkQuizFile(file, 'media')
    if (problem) {
      // ผิดชนิด / ใหญ่เกิน: ไม่บันทึกข้อ ไม่ส่ง — ลองใหม่ก็ไม่ผ่าน จึงมีแค่ "ปิด"
      addFailure(file, codeMessage(problem), null)
      return
    }
    // ข้อใหม่: บันทึกข้อก่อน (คท3) — ไม่สำเร็จ = ทิ้งไฟล์ ตัวแก้บอกเหตุผลที่ช่องแดง / ท้ายฟอร์ม
    const target = question ?? (await saveBeforeAttach())
    if (!target) return
    await upload(target.id, file)
  }

  function addFailure(file: File, reason: string, retry: FailedUpload['retry']) {
    failKey.current += 1
    const kind = file.type.startsWith('video/') || /\.(mp4|webm)$/i.test(file.name) ? 'video' : 'image'
    setFailures((list) => [...list, { key: failKey.current, name: file.name, kind, reason, retry }])
  }

  async function upload(questionId: number, file: File) {
    const controller = new AbortController()
    controllerRef.current = controller
    setActive({ name: file.name, loaded: 0, total: file.size, sent: false })
    onUploadingChange(true)
    try {
      const created = await uploadQuestionMedia(courseId, questionId, file, {
        signal: controller.signal,
        onProgress: ({ loaded, total }) =>
          setActive((current) => (current ? { ...current, loaded, total } : current)),
        onSent: () => setActive((current) => (current ? { ...current, sent: true } : current)),
      })
      onMediaChange(questionId, (list) => [...list, created])
      onAttached(file.name)
    } catch (caught) {
      // กดหยุดเอง = ไม่ใช่ข้อผิดพลาด ไม่ขึ้นกล่องแดง
      if (!(caught instanceof UploadAbortedError)) {
        const reason = errorMessage(caught instanceof ApiError ? caught.code : 'unknown')
        addFailure(file, reason, isRetryable(caught) ? { file, questionId } : null)
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      setActive(null)
      onUploadingChange(false)
    }
  }

  function retry(failure: FailedUpload) {
    if (!failure.retry || addBlocked) return
    setFailures((list) => list.filter((item) => item.key !== failure.key))
    // ปุ่มที่กดหายไปพร้อมกล่องแดง → โฟกัสหัวข้อของส่วนนี้ (ไม่งั้นตกไปที่ body — พบตอนทดสอบใน Chrome)
    focusNext.current = 'label'
    void upload(failure.retry.questionId, failure.retry.file)
  }

  function dismiss(failure: FailedUpload) {
    setFailures((list) => list.filter((item) => item.key !== failure.key))
    focusNext.current = 'label'
  }

  function openYoutube() {
    if (addBlocked || locked) return
    setActionError(undefined)
    setYoutubeOpen(true)
    setYoutubeError(undefined)
    focusNext.current = 'youtube-input'
  }

  function closeYoutube() {
    setYoutubeOpen(false)
    setYoutubeUrl('')
    setYoutubeError(undefined)
    focusNext.current = 'youtube-button'
  }

  async function addYoutube(event: FormEvent) {
    event.preventDefault()
    event.stopPropagation()
    if (youtubeBusy || busy) return
    const url = youtubeUrl.trim()
    // กติกาเดียวกับ backend content/youtube.py — บอกทันทีไม่ต้องรอส่ง
    if (!youtubeVideoId(url)) {
      setYoutubeError(fieldErrorMessage('youtube_url_required'))
      youtubeInputRef.current?.focus()
      return
    }
    if (!readyToAttach()) return
    setYoutubeBusy(true)
    setYoutubeError(undefined)
    try {
      const target = question ?? (await saveBeforeAttach())
      if (!target) return
      const created = await addQuestionYoutube(courseId, target.id, url)
      onMediaChange(target.id, (list) => [...list, created])
      onAttached(t('quizzes.youtubeVideo'))
      closeYoutube()
    } catch (caught) {
      const field = caught instanceof ApiError ? caught.fields.url?.[0] : undefined
      setYoutubeError(
        field ? fieldErrorMessage(field) : errorMessage(caught instanceof ApiError ? caught.code : 'unknown'),
      )
    } finally {
      setYoutubeBusy(false)
    }
  }

  async function move(item: QuizMedia, direction: 'up' | 'down') {
    if (!question || rowBusy || active) return
    const index = media.findIndex((entry) => entry.id === item.id)
    const other = media[direction === 'up' ? index - 1 : index + 1]
    if (!other) return
    setRowBusy(true)
    setActionError(undefined)
    focusNext.current = `${item.id}:${direction}`
    try {
      await moveQuestionMedia(courseId, item.id, direction)
      // สลับลำดับในแคชทันที (backend สลับ order กับชิ้นข้างเคียงแบบเดียวกัน)
      onMediaChange(question.id, (list) =>
        list.map((entry) =>
          entry.id === item.id
            ? { ...entry, order: other.order }
            : entry.id === other.id
              ? { ...entry, order: item.order }
              : entry,
        ),
      )
    } catch (caught) {
      setActionError(t('quizzes.mediaActionFailed', { reason: errorMessage(apiCode(caught)) }))
    } finally {
      setRowBusy(false)
    }
  }

  async function runRemove(item: QuizMedia) {
    if (!question || rowBusy) return
    setRowBusy(true)
    setRemoveError(undefined)
    try {
      await deleteQuestionMedia(courseId, item.id)
      setConfirmRemove(null)
      onMediaChange(question.id, (list) => list.filter((entry) => entry.id !== item.id))
      // ปุ่มที่โฟกัสอยู่หายไปกับแถว → หัวข้อของส่วนนี้ (รอหน้าต่างยืนยันปิดก่อน — กติกาโฟกัส)
      focusNext.current = 'label'
    } catch (caught) {
      setRemoveError(errorMessage(apiCode(caught)))
    } finally {
      setRowBusy(false)
    }
  }

  async function saveAlt(item: QuizMedia) {
    if (!question) return
    const draft = altDrafts[item.id]
    // กด Enter แล้วออกจากช่องทันที = เรียก 2 ครั้ง → ข้ามครั้งที่ 2 ระหว่างครั้งแรกยังไม่เสร็จ
    if (draft === undefined || draft.trim() === item.alt_text || savingAlt.current.has(item.id)) return
    savingAlt.current.add(item.id)
    setAltErrors((errors) => withoutKey(errors, item.id))
    try {
      const updated = await updateQuestionMedia(courseId, item.id, draft.trim())
      onMediaChange(question.id, (list) => list.map((entry) => (entry.id === item.id ? updated : entry)))
      setAltDrafts((drafts) => withoutKey(drafts, item.id))
    } catch (caught) {
      setAltErrors((errors) => ({
        ...errors,
        [item.id]: t('quizzes.mediaAltFailed', { reason: errorMessage(apiCode(caught)) }),
      }))
    } finally {
      savingAlt.current.delete(item.id)
    }
  }

  const percent = active && active.total > 0 ? Math.round((active.loaded / active.total) * 100) : 0

  return (
    <div className="flex flex-col gap-2" role="group" aria-labelledby={ids.label}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span
          ref={labelRef}
          id={ids.label}
          tabIndex={-1}
          className="text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-accent"
        >
          {t('quizzes.mediaLabel')}{' '}
          <span className="text-[13.5px] font-normal text-ink-muted">{t('quizzes.mediaOptional')}</span>
        </span>
        <span className="text-[13.5px] text-ink-muted">
          {t('quizzes.mediaCount', { count: media.length })}
        </span>
      </div>

      {media.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {media.map((item, index) => (
            <MediaRow
              key={item.id}
              item={item}
              first={index === 0}
              last={index === media.length - 1}
              locked={locked}
              disabled={rowBusy || active !== null}
              altValue={altDrafts[item.id] ?? item.alt_text}
              altError={altErrors[item.id]}
              arrowRefs={arrowRefs}
              onAltChange={(value) => setAltDrafts((drafts) => ({ ...drafts, [item.id]: value }))}
              onAltBlur={() => void saveAlt(item)}
              onMove={(direction) => void move(item, direction)}
              onRemove={() => {
                if (!rowBusy && !active) setConfirmRemove(item)
              }}
            />
          ))}
        </ul>
      )}

      {/* ไฟล์ที่กำลังส่ง (ทีละไฟล์) */}
      {active && (
        <div className={`${ROW} border-line bg-surface`}>
          <span className={`${THUMB} border-line-soft bg-canvas text-brand`}>
            <ContentKindIcon kind={/\.(mp4|webm)$/i.test(active.name) ? 'video' : 'image'} />
          </span>
          <div className="min-w-0">
            <p className="m-0 truncate text-[14.5px] font-semibold">{active.name}</p>
            <div
              role="progressbar"
              aria-label={t('quizzes.mediaProgressLabel', { name: active.name })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={active.sent ? 100 : percent}
              className="mt-1.5 h-2 overflow-hidden rounded-full bg-track"
            >
              <span
                className="block h-full rounded-full bg-brand"
                style={{ width: `${active.sent ? 100 : percent}%` }}
              />
            </div>
            <p role="status" className="m-0 mt-1 text-[12.5px] text-ink-muted">
              {active.sent
                ? t('content.uploadSaving')
                : t('content.uploadProgress', {
                    loaded: formatFileSize(active.loaded, t),
                    total: formatFileSize(active.total, t),
                    percent,
                  })}
            </p>
          </div>
          {/* ส่งครบแล้วหยุดไม่ได้ (เซิร์ฟเวอร์ได้ไฟล์ครบแล้ว — กศ1) → ซ่อนปุ่ม */}
          {!active.sent && (
            <div className={ROW_ACTIONS}>
              <Button
                variant="text"
                aria-label={t('quizzes.mediaStopLabel', { name: active.name })}
                onClick={() => {
                  // ปุ่มหยุดหายไปพร้อมแถวที่กำลังส่ง → โฟกัสหัวข้อของส่วนนี้
                  focusNext.current = 'label'
                  controllerRef.current?.abort()
                }}
              >
                {t('quizzes.mediaStop')}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ส่งไม่สำเร็จ */}
      {failures.map((failure) => (
        <div key={failure.key} role="alert" className={`${ROW} border-bad-line bg-bad-soft`}>
          <span className={`${THUMB} border-bad-line bg-bad-line/60 text-bad`}>
            {failure.kind === 'video' ? <PlayIcon /> : <ContentKindIcon kind="image" />}
          </span>
          <div className="min-w-0">
            <p className="m-0 truncate text-[14.5px] font-semibold text-bad">{failure.name}</p>
            <p className="m-0 text-[13.5px] leading-[1.5] text-bad">
              {t('quizzes.mediaFailed', { reason: failure.reason })}
            </p>
          </div>
          <div className={ROW_ACTIONS}>
            {failure.retry && (
              <Button
                variant="text"
                className={LOCKED}
                aria-disabled={addBlocked || undefined}
                aria-label={t('quizzes.mediaRetryLabel', { name: failure.name })}
                onClick={() => retry(failure)}
              >
                {t('quizzes.mediaRetry')}
              </Button>
            )}
            <Button
              variant="text"
              aria-label={t('quizzes.mediaDismissLabel', { name: failure.name })}
              onClick={() => dismiss(failure)}
            >
              {t('quizzes.mediaDismiss')}
            </Button>
          </div>
        </div>
      ))}

      {!locked &&
        (youtubeOpen ? (
          // ช่องลิงก์เปิดแทนที่ปุ่มทั้ง 2 จนกด เพิ่ม / ยกเลิก (board) — ใช้ div ไม่ใช่ form เพราะอยู่ในฟอร์มของข้อ
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.youtube} className="text-sm font-semibold">
              {t('quizzes.youtubeLabel')}
            </label>
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
              <input
                ref={youtubeInputRef}
                id={ids.youtube}
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://www.youtube.com/watch?v=…"
                aria-invalid={youtubeError ? true : undefined}
                aria-describedby={youtubeError ? ids.youtubeError : undefined}
                className={
                  'h-[46px] w-full min-w-0 rounded-control border bg-surface px-3.5 text-[15px] text-ink ' +
                  'focus:outline-2 focus:outline-offset-1 focus:outline-brand lg:grow ' +
                  (youtubeError ? 'border-danger' : 'border-line-strong')
                }
                value={youtubeUrl}
                onChange={(event) => {
                  setYoutubeUrl(event.target.value)
                  setYoutubeError(undefined)
                }}
                onKeyDown={(event) => {
                  // Enter ในช่องนี้ = เพิ่มลิงก์ (ไม่ใช่บันทึกทั้งข้อของฟอร์มรอบนอก)
                  if (event.key === 'Enter') void addYoutube(event)
                  if (event.key === 'Escape') closeYoutube()
                }}
              />
              <div className="flex gap-2">
                <Button
                  className={`max-lg:flex-1 ${LOCKED}`}
                  aria-disabled={youtubeBusy || busy || undefined}
                  onClick={(event) => void addYoutube(event)}
                >
                  {youtubeBusy ? t('quizzes.youtubeAdding') : t('quizzes.youtubeAdd')}
                </Button>
                <Button
                  variant="secondary"
                  className={`max-lg:flex-1 ${LOCKED}`}
                  aria-disabled={youtubeBusy || undefined}
                  onClick={() => {
                    if (!youtubeBusy) closeYoutube()
                  }}
                >
                  {t('quizzes.youtubeCancel')}
                </Button>
              </div>
            </div>
            {youtubeError && (
              <p
                id={ids.youtubeError}
                role="alert"
                className="m-0 flex items-start gap-2 text-sm text-danger"
              >
                <span className="mt-0.5 shrink-0">
                  <InfoIcon />
                </span>
                {youtubeError}
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap">
            <Button
              variant="secondary"
              className={`h-10 px-3 text-[13.5px] ${LOCKED}`}
              aria-disabled={addBlocked || undefined}
              aria-describedby={needQuestion ? ids.need : ids.hint}
              onClick={chooseFile}
            >
              <ContentKindIcon kind="file" size={16} />
              {t('quizzes.mediaUpload')}
            </Button>
            <Button
              ref={youtubeButtonRef}
              variant="secondary"
              className={`h-10 px-3 text-[13.5px] ${LOCKED}`}
              aria-disabled={addBlocked || undefined}
              aria-describedby={needQuestion ? ids.need : ids.hint}
              onClick={openYoutube}
            >
              <ContentKindIcon kind="link" size={16} />
              {t('quizzes.mediaYoutube')}
            </Button>
            {/* ซ่อนไว้ — ปุ่ม "อัปโหลดรูปหรือวิดีโอ" สั่งเปิด (ปุ่มหน้าตาเดียวกับปุ่มอื่นทั้งหน้า) */}
            <input
              ref={fileInputRef}
              type="file"
              accept={quizAccept('media')}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const file = event.target.files?.[0]
                // ล้างค่า ให้เลือกไฟล์ชื่อเดิมซ้ำได้ (เช่น ลองใหม่หลังแก้ไฟล์)
                event.target.value = ''
                if (file) void handleFile(file)
              }}
            />
          </div>
        ))}

      {!locked && needQuestion && (
        <p id={ids.need} role="alert" className="m-0 flex items-start gap-2 text-sm text-danger">
          <span className="mt-0.5 shrink-0">
            <InfoIcon />
          </span>
          {t('quizzes.mediaNeedQuestion')}
        </p>
      )}
      {actionError && (
        <p role="alert" className="m-0 text-sm text-danger">
          {actionError}
        </p>
      )}
      {!locked && (
        <p id={ids.hint} className="m-0 text-[13.5px] leading-[1.55] text-ink-muted">
          {active
            ? t('quizzes.mediaWaitUpload')
            : full
              ? t('quizzes.mediaFull')
              : question
                ? t('quizzes.mediaHint')
                : `${t('quizzes.mediaNewHint')} ${t('quizzes.mediaHint')}`}
        </p>
      )}

      {confirmRemove && (
        <ConfirmDialog
          title={t('quizzes.removeMediaTitle', { name: mediaName(confirmRemove, t) })}
          description={[t('quizzes.removeMediaBody')]}
          confirmLabel={t('quizzes.removeMediaConfirm')}
          pendingLabel={t('quizzes.removingMedia')}
          pending={rowBusy}
          error={removeError}
          onConfirm={() => void runRemove(confirmRemove)}
          onCancel={() => {
            setConfirmRemove(null)
            setRemoveError(undefined)
          }}
        />
      )}
    </div>
  )
}

/** สำเนาของ record ที่ไม่มี key นี้ */
function withoutKey<T>(record: Record<number, T>, key: number): Record<number, T> {
  const copy = { ...record }
  delete copy[key]
  return copy
}

function apiCode(caught: unknown): string {
  return caught instanceof ApiError ? caught.code : 'unknown'
}

/** ชื่อที่แสดงของสื่อ: ไฟล์ = ชื่อไฟล์ ; YouTube = คำอธิบาย (ถ้ามี) หรือ "วิดีโอจาก YouTube" */
function mediaName(item: QuizMedia, t: TFunction): string {
  if (item.media_type === 'youtube') return item.alt_text || t('quizzes.youtubeVideo')
  return item.file_name
}

/** รายละเอียดใต้ชื่อ: "PNG 184 KB" / YouTube = ลิงก์แบบย่อ */
function mediaMeta(item: QuizMedia, t: TFunction): string {
  if (item.media_type === 'youtube') {
    return item.alt_text ? t('quizzes.youtubeVideo') : item.external_url.replace(/^https?:\/\/(www\.)?/, '')
  }
  const extension = item.file_name.includes('.') ? item.file_name.split('.').pop()!.toUpperCase() : ''
  const size = item.file_size !== null ? formatFileSize(item.file_size, t) : ''
  return [extension, size].filter(Boolean).join(' ')
}

/** แถวสื่อ 1 ชิ้น */
function MediaRow({
  item,
  first,
  last,
  locked,
  disabled,
  altValue,
  altError,
  arrowRefs,
  onAltChange,
  onAltBlur,
  onMove,
  onRemove,
}: {
  item: QuizMedia
  first: boolean
  last: boolean
  locked: boolean
  disabled: boolean
  altValue: string
  altError: string | undefined
  arrowRefs: React.RefObject<Map<string, HTMLButtonElement>>
  onAltChange: (value: string) => void
  onAltBlur: () => void
  onMove: (direction: 'up' | 'down') => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const altErrorId = useId()
  const [broken, setBroken] = useState(false)
  const name = mediaName(item, t)
  const isImage = item.media_type === 'image'
  const setArrow = (direction: 'up' | 'down') => (element: HTMLButtonElement | null) => {
    const key = `${item.id}:${direction}`
    if (element) arrowRefs.current.set(key, element)
    else arrowRefs.current.delete(key)
  }

  return (
    <li className={`${ROW} border-line bg-surface`}>
      <span
        className={`${THUMB} ${isImage ? 'border-line-soft bg-canvas-soft text-brand' : 'border-brand-hover bg-brand-hover text-surface'}`}
      >
        {isImage && item.file_link && !broken ? (
          // รูปย่อเป็นของตกแต่ง — ชื่อไฟล์อยู่ข้าง ๆ แล้ว (alt ว่าง) ; ลิงก์ชั่วคราวหมดอายุ → แสดงไอคอนแทน
          <img
            src={item.file_link}
            alt=""
            className="size-full object-cover"
            onError={() => setBroken(true)}
          />
        ) : isImage ? (
          <ContentKindIcon kind="image" />
        ) : (
          <PlayIcon />
        )}
      </span>
      <div className="min-w-0">
        <p className="m-0 truncate text-[14.5px] leading-[1.4] font-semibold">{name}</p>
        <p className="m-0 truncate text-[12.5px] text-ink-muted">{mediaMeta(item, t)}</p>
        {isImage &&
          (locked ? (
            item.alt_text && (
              <p className="m-0 mt-1 text-[13.5px] leading-[1.5] text-ink-muted">
                {t('quizzes.mediaAltReadOnly', { alt: item.alt_text })}
              </p>
            )
          ) : (
            <>
              <input
                aria-label={t('quizzes.mediaAltLabel', { name })}
                placeholder={t('quizzes.mediaAltPlaceholder')}
                maxLength={300}
                autoComplete="off"
                aria-invalid={altError ? true : undefined}
                aria-describedby={altError ? altErrorId : undefined}
                className={
                  'mt-1.5 h-[38px] w-full min-w-0 rounded-control border bg-surface px-3 text-sm text-ink ' +
                  'focus:outline-2 focus:outline-offset-1 focus:outline-brand ' +
                  (altError ? 'border-danger' : 'border-line-strong')
                }
                value={altValue}
                onChange={(event) => onAltChange(event.target.value)}
                onBlur={onAltBlur}
                onKeyDown={(event) => {
                  // Enter = บันทึกคำอธิบาย (ไม่ส่งฟอร์มของทั้งข้อ) ; โฟกัสอยู่ที่ช่องเดิม — ถ้าสั่ง blur()
                  // โฟกัสจะตกไปที่ body (พบตอนทดสอบใน Chrome ขั้น 5.5 ก3) คนใช้แป้นพิมพ์ต้องกด Tab จากต้นหน้าใหม่
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    onAltBlur()
                  }
                }}
              />
              {altError && (
                <p id={altErrorId} role="alert" className="m-0 mt-1 text-[13.5px] text-danger">
                  {altError}
                </p>
              )}
            </>
          ))}
      </div>
      {!locked && (
        <div className={ROW_ACTIONS}>
          <button
            ref={setArrow('up')}
            type="button"
            className={ICON_BUTTON}
            aria-label={t('quizzes.mediaMoveUp', { name })}
            disabled={first}
            aria-disabled={disabled || undefined}
            onClick={() => {
              if (!disabled) onMove('up')
            }}
          >
            <ArrowUpIcon />
          </button>
          <button
            ref={setArrow('down')}
            type="button"
            className={ICON_BUTTON}
            aria-label={t('quizzes.mediaMoveDown', { name })}
            disabled={last}
            aria-disabled={disabled || undefined}
            onClick={() => {
              if (!disabled) onMove('down')
            }}
          >
            <ArrowDownIcon />
          </button>
          <button
            type="button"
            className={`${ICON_BUTTON} text-ink-muted`}
            aria-label={t('quizzes.mediaRemove', { name })}
            aria-disabled={disabled || undefined}
            onClick={onRemove}
          >
            <TrashIcon />
          </button>
        </div>
      )}
    </li>
  )
}
