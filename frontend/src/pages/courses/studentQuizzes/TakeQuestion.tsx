/**
 * คำถาม 1 ข้อในหน้าทำแบบทดสอบ (ขั้น 5.6 ข) — หน้าตาตาม board "ทำแบบทดสอบ" (C5QuizTake / C5QuizTakeMobile)
 *
 *   ┌ ข้อ 3 [จับคู่]                                       3 คะแนน ┐
 *   │ โจทย์ (Markdown)                                            │
 *   │ [รูป / วิดีโอประกอบโจทย์ — กว้าง 320px + ปุ่มขยาย]              │
 *   │ คำตอบ: ปรนัย (ตัวเลือกข้อความ / รูป 2 คอลัมน์) / ถูก-ผิด 2 ช่อง / จับคู่ ซ้าย › ช่องเลือก │
 *   │ ✓ บันทึกแล้ว  จับคู่แล้ว 2 จาก 3                        ล้างคำตอบ │
 *   └────────────────────────────────────────────────────┘
 *
 * - ตอบแล้วบันทึกทันที (useAnswerSaver) — ไม่มีปุ่มบันทึก
 * - ตัวเลือกใช้ radio จริงของเบราว์เซอร์ (แป้นลูกศรเลื่อนตัวเลือกได้ / โปรแกรมอ่านหน้าจออ่านเป็นกลุ่ม)
 * - กด "ล้างคำตอบ" แล้วปุ่มหายไป → โฟกัสหัวข้อของข้อ (กติกาโฟกัส กภ1 — ของที่โฟกัสอยู่หายไปห้ามทิ้งโฟกัสไปต้นหน้า)
 * - ชนิดเติมคำ / อัตนัย ยังสร้างไม่ได้ (ก้อน 5 ส่วนที่ 2) — ถ้าเจอ แสดงโจทย์ + บอกว่ายังตอบในหน้านี้ไม่ได้
 */
import { forwardRef, useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { AnswerResponse, AttemptChoice, AttemptQuestion } from '../../../api/studentQuizzes'
import type { QuizMedia } from '../../../api/quizzes'
import { Dialog, DialogBody, DialogHeader, Markdown, Select } from '../../../components/ui'
import { CheckIcon, ChevronIcon, RefreshIcon, WarnIcon } from '../icons'
import { ExpandBox, FileImage, FileVideo } from '../lesson/MediaBox'
import { ExpandIcon } from '../lesson/lessonIcons'
import { questionPointsLabel, questionTypeName } from '../quizzes/quizLabels'
import { answerState, matchingResponse, pairedCount } from './takeLabels'
import type { SaveState } from './useAnswerSaver'

type TakeQuestionProps = {
  question: AttemptQuestion
  number: number
  response: AnswerResponse | null | undefined
  saveState: SaveState | undefined
  onAnswer: (response: AnswerResponse | null) => void
  onRetry: () => void
}

/** คำถาม 1 ข้อ — ref ชี้ที่หัวข้อ "ข้อ N" (หน้าใช้เลื่อน / โฟกัสเมื่อกดเลขข้อในรายการข้อ) */
export const TakeQuestion = forwardRef<HTMLHeadingElement, TakeQuestionProps>(function TakeQuestion(
  { question, number, response, saveState, onAnswer, onRetry },
  headingRef,
) {
  const { t } = useTranslation()
  const headingId = useId()
  const state = answerState(question, response)

  /** ล้างคำตอบ: ปุ่มจะหายไป → ย้ายโฟกัสไปหัวข้อของข้อ */
  const clear = () => {
    onAnswer(null)
    if (headingRef && typeof headingRef !== 'function') headingRef.current?.focus()
  }

  return (
    <section
      aria-labelledby={headingId}
      data-question={question.id}
      // scroll-mt: เลื่อนมาที่ข้อนี้แล้วหัวข้อไม่ถูกแถบหัว (ติดบนจอ) บัง
      className="scroll-mt-[150px] rounded-card border border-line bg-surface px-4 pt-5 pb-4 lg:scroll-mt-[110px] lg:px-[30px] lg:pt-[26px] lg:pb-6"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="m-0 font-display text-[17px] font-semibold text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {t('take.questionNumber', { number })}
        </h2>
        <span className="inline-flex h-6 items-center rounded-full bg-track px-2.5 text-[12.5px] font-semibold text-ink-muted">
          {questionTypeName(t, question.question_type)}
        </span>
        <span className="ml-auto text-[13.5px] text-ink-muted">
          {questionPointsLabel(t, question.points)}
        </span>
      </div>

      <Markdown
        text={question.text}
        headingLevel={3}
        // บล็อกโค้ดในโจทย์เป็นพื้นม่วงเข้มตาม board (โจทย์วิชาเขียนโปรแกรมมีโค้ดบ่อย — อ่านง่ายกว่าพื้นอ่อน)
        className={
          'mt-2.5 text-base font-medium lg:text-[17px] lg:leading-[1.65] ' +
          '[&_pre]:bg-brand-hover [&_pre]:px-5 [&_pre]:py-4 [&_pre]:text-[15px] [&_pre]:leading-[1.75] [&_pre]:font-normal [&_pre]:text-white'
        }
      />

      {question.media.length > 0 && <QuestionMediaList media={question.media} number={number} />}

      <div className="mt-4">
        {question.question_type === 'mcq' || question.question_type === 'true_false' ? (
          <ChoiceAnswer question={question} number={number} response={response} onAnswer={onAnswer} />
        ) : question.question_type === 'matching' ? (
          <MatchingAnswer question={question} response={response} onAnswer={onAnswer} />
        ) : (
          <p className="m-0 rounded-[10px] bg-mute-soft px-3.5 py-3 text-sm text-mute">
            {t('take.unsupported', { type: questionTypeName(t, question.question_type) })}
          </p>
        )}
      </div>

      <div className="mt-4 flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1.5">
        <SaveIndicator state={saveState} answered={state !== 'unanswered'} onRetry={onRetry} />
        {question.question_type === 'matching' && state !== 'unanswered' && (
          <span className="text-[13px] text-ink-muted">
            {t('take.pairedCount', { count: pairedCount(question, response), total: question.pairs.length })}
          </span>
        )}
        {state !== 'unanswered' && (
          <button
            type="button"
            onClick={clear}
            aria-label={t('take.clearLabel', { number })}
            className={
              'ml-auto h-9 cursor-pointer rounded-control border-0 bg-transparent px-1.5 text-sm font-semibold text-ink-muted ' +
              'hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
            }
          >
            {t('take.clear')}
          </button>
        )}
      </div>
    </section>
  )
})

/**
 * สถานะการบันทึกของข้อ:
 * - ยังไม่เคยแตะในหน้านี้: มีคำตอบเดิม = บันทึกแล้ว ; ไม่มี = ยังไม่ได้ตอบ
 * - บันทึกไม่ได้ → ข้อความแดง + ปุ่มลองอีกครั้ง (role="alert" ให้โปรแกรมอ่านหน้าจอบอกทันที)
 */
function SaveIndicator({
  state,
  answered,
  onRetry,
}: {
  state: SaveState | undefined
  answered: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  if (state === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ink-muted">
        <span
          aria-hidden="true"
          className="size-3.5 rounded-full border-2 border-line-strong border-t-brand motion-safe:animate-spin"
        />
        {t('take.saving')}
      </span>
    )
  }
  if (state === 'error') {
    return (
      <span role="alert" className="inline-flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-bad">
          <WarnIcon />
          {t('take.saveFailed')}
        </span>
        <button
          type="button"
          onClick={onRetry}
          className={
            'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 ' +
            'text-sm font-semibold text-ink hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
          }
        >
          <RefreshIcon />
          {t('take.retry')}
        </button>
      </span>
    )
  }
  if (state === 'saved' || answered) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ok">
        <CheckIcon />
        {t('take.saved')}
      </span>
    )
  }
  return <span className="text-[13.5px] font-semibold text-ink-muted">{t('take.notAnswered')}</span>
}

/** รูป / วิดีโอประกอบโจทย์ (ข้อละไม่เกิน 3 ชิ้น) — ใช้ตัวแสดงผลเดียวกับหน้าบทเรียน (กว้าง 320px + ปุ่มขยาย — กณ1) */
function QuestionMediaList({ media, number }: { media: QuizMedia[]; number: number }) {
  const { t } = useTranslation()
  return (
    <div className="mt-3.5 flex flex-col gap-3">
      {media.map((item, index) => {
        const title = item.alt_text || t('take.mediaTitle', { number, index: index + 1 })
        if (item.media_type === 'youtube' && item.youtube_id) {
          return (
            <ExpandBox key={item.id} title={title}>
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${item.youtube_id}`}
                title={t('lesson.youtubeTitle', { title })}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                loading="lazy"
                className="block aspect-video w-full rounded-[12px] border-0 bg-ink"
              />
            </ExpandBox>
          )
        }
        if (!item.file_link) return null
        return (
          <ExpandBox key={item.id} title={title}>
            {item.media_type === 'video' ? (
              // ไม่ให้ดาวน์โหลด: สื่อในโจทย์ไม่ใช่เนื้อหาให้เก็บไว้ (ลดการส่งต่อข้อสอบ)
              <FileVideo contentId={item.id} title={title} src={item.file_link} allowDownload={false} />
            ) : (
              <FileImage contentId={item.id} title={title} src={item.file_link} />
            )}
          </ExpandBox>
        )
      })}
    </div>
  )
}

const OPTION_CARD =
  'flex cursor-pointer items-center gap-3.5 rounded-[10px] border border-line bg-surface text-base leading-normal ' +
  'hover:border-line-strong has-checked:border-brand has-checked:bg-canvas has-checked:shadow-[inset_0_0_0_1px_var(--color-brand)] ' +
  'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent'

const RADIO = 'size-[19px] shrink-0 cursor-pointer accent-brand focus-visible:outline-none'

/** ปรนัย / ถูก-ผิด: radio 1 กลุ่ม (ชื่อกลุ่ม "คำตอบข้อ N") */
function ChoiceAnswer({
  question,
  number,
  response,
  onAnswer,
}: {
  question: AttemptQuestion
  number: number
  response: AnswerResponse | null | undefined
  onAnswer: (response: AnswerResponse) => void
}) {
  const { t } = useTranslation()
  const name = `question-${question.id}`
  const withImages = question.choices.some((choice) => choice.image_link)
  const isTrueFalse = question.question_type === 'true_false'

  return (
    <fieldset
      className={
        'm-0 min-w-0 border-0 p-0 ' +
        (withImages
          ? 'grid grid-cols-2 gap-2.5 lg:gap-3'
          : isTrueFalse
            ? 'flex flex-col gap-2.5 sm:flex-row'
            : 'flex flex-col gap-2.5')
      }
    >
      <legend className="sr-only">{t('take.answerLegend', { number })}</legend>
      {question.choices.map((choice, index) =>
        withImages ? (
          <ImageChoice
            key={choice.id}
            choice={choice}
            index={index}
            name={name}
            checked={response?.choice === choice.id}
            onSelect={() => onAnswer({ choice: choice.id })}
          />
        ) : (
          <label
            key={choice.id}
            className={`${OPTION_CARD} min-h-[54px] px-[18px] py-2 ${isTrueFalse ? 'sm:flex-1' : ''}`}
          >
            <input
              type="radio"
              name={name}
              className={RADIO}
              checked={response?.choice === choice.id}
              onChange={() => onAnswer({ choice: choice.id })}
            />
            <span className="min-w-0 break-words">{choice.text}</span>
          </label>
        ),
      )}
    </fieldset>
  )
}

/** ตัวเลือกที่เป็นรูป: รูป + ปุ่มดูรูปใหญ่มุมขวาบน + radio ด้านล่าง (board .ich) */
function ImageChoice({
  choice,
  index,
  name,
  checked,
  onSelect,
}: {
  choice: AttemptChoice
  index: number
  name: string
  checked: boolean
  onSelect: () => void
}) {
  const { t } = useTranslation()
  const [zoomed, setZoomed] = useState(false)
  const label = choice.text || t('take.imageChoice', { number: index + 1 })
  const alt = choice.image_alt || label

  return (
    // ปุ่มดูรูปใหญ่อยู่นอก <label> — ปุ่มที่อยู่ใน label กดแล้วจะเลือกตัวเลือกไปด้วย
    <div className="relative min-w-0">
      <label className={`${OPTION_CARD} h-full flex-col items-stretch gap-0 overflow-hidden`}>
        {choice.image_link && (
          <span className="block border-b border-line-soft bg-canvas-soft">
            <img
              src={choice.image_link}
              alt={alt}
              loading="lazy"
              className="block aspect-[4/3] w-full object-contain"
            />
          </span>
        )}
        <span className="flex min-h-[46px] items-center gap-3 px-3.5 py-1.5 text-[15px]">
          <input type="radio" name={name} className={RADIO} checked={checked} onChange={onSelect} />
          <span className="min-w-0 break-words">{label}</span>
        </span>
      </label>
      {choice.image_link && (
        <button
          type="button"
          onClick={() => setZoomed(true)}
          aria-label={t('take.zoomImage', { label })}
          className={
            'absolute top-2 right-2 flex size-[34px] cursor-pointer items-center justify-center rounded-control border border-line-strong ' +
            'bg-surface text-brand hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
          }
        >
          <ExpandIcon />
        </button>
      )}
      {zoomed && choice.image_link && (
        <ImageZoomDialog src={choice.image_link} alt={alt} title={label} onClose={() => setZoomed(false)} />
      )}
    </div>
  )
}

/** ดูรูปตัวเลือกขนาดใหญ่ (หน้าต่างกว้าง 880px ; มือถือเต็มจอ) */
function ImageZoomDialog({
  src,
  alt,
  title,
  onClose,
}: {
  src: string
  alt: string
  title: string
  onClose: () => void
}) {
  const titleId = useId()
  return (
    <Dialog labelledBy={titleId} onClose={onClose} size="xl">
      <DialogHeader titleId={titleId} title={title} onClose={onClose} />
      <DialogBody>
        <img
          src={src}
          alt={alt}
          className="block h-auto max-h-[70vh] w-full rounded-[12px] bg-surface object-contain"
        />
      </DialogBody>
    </Dialog>
  )
}

/**
 * จับคู่: ฝั่งซ้าย › ช่องเลือกข้อความฝั่งขวา (จอใหญ่ 3 คอลัมน์ ; มือถือ ซ้ายอยู่บน ช่องเลือกอยู่ล่าง)
 * ช่องที่ยังไม่เลือกมีขอบประ (บอกว่ายังว่างโดยไม่ต้องอ่าน) ; เลือก "เลือกคำตอบ" = ลบคู่นั้น
 */
function MatchingAnswer({
  question,
  response,
  onAnswer,
}: {
  question: AttemptQuestion
  response: AnswerResponse | null | undefined
  onAnswer: (response: AnswerResponse | null) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="grid grid-cols-1 gap-x-2 gap-y-2.5 lg:grid-cols-[minmax(0,1fr)_28px_minmax(0,1.4fr)] lg:items-center">
      {question.pairs.map((pair, index) => {
        const value = response?.pairs?.[String(pair.id)] ?? ''
        const leftName = pair.left_text || pair.left_image_alt || t('take.imageChoice', { number: index + 1 })
        return (
          <MatchingRow key={pair.id}>
            <div className="flex min-h-[46px] min-w-0 items-center gap-3 rounded-[10px] bg-canvas px-4 py-2 text-[15.5px] font-medium break-words">
              {pair.left_image_link && (
                <img
                  src={pair.left_image_link}
                  alt={pair.left_image_alt || leftName}
                  loading="lazy"
                  className="h-auto max-h-[120px] w-[150px] shrink-0 rounded-[7px] border border-line-soft bg-surface object-contain"
                />
              )}
              {pair.left_text && <span className="min-w-0">{pair.left_text}</span>}
            </div>
            <span aria-hidden="true" className="hidden justify-center text-brand lg:flex">
              <ChevronIcon />
            </span>
            <Select
              value={value}
              onChange={(event) => onAnswer(matchingResponse(response, pair.id, event.target.value))}
              aria-label={t('take.pairLabel', { left: leftName })}
              className={value === '' ? '[&_select]:border-dashed [&_select]:text-ink-muted' : ''}
            >
              <option value="">{t('take.pickAnswer')}</option>
              {question.options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </MatchingRow>
        )
      })}
    </div>
  )
}

/** 1 คู่: จอใหญ่กระจายลง 3 คอลัมน์ของตาราง (display: contents) ; มือถือเป็นกลุ่มซ้อนกัน */
function MatchingRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-1.5 lg:contents">{children}</div>
}
