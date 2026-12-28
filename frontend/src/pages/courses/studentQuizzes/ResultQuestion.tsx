/**
 * ผลของคำถาม 1 ข้อในหน้าผลการทำ (ขั้น 5.7 ก — ขอ1 "ผลรายข้อแบบหน้าทำ + ไฮไลต์")
 * หน้าตาตาม board "ผลการทำ แสดงรายข้อ" (C5QuizResultDetail / C5QuizResultMobile)
 *
 *   ┃ ข้อ 2 [ถูก/ผิด]                              [✕ ผิด]  0 / 1 ┐  ← แถบซ้ายสีตามผล
 *   ┃ โจทย์ + รูป / วิดีโอ (ส่วนเดียวกับหน้าทำ — questionParts.tsx)       │     เขียว ถูก / แดง ผิด·ไม่ได้ตอบ / ส้ม บางส่วน
 *   ┃ (●) ถูก                           ✕ คำตอบของคุณ (ผิด)   ← ตัวเลือกที่ฉันเลือก: กรอบ + พื้นสีตามผล
 *   ┃ ( ) ผิด                                                │
 *   ┃ จับคู่:  5  ›  [int        ✓ ถูก]                         │
 *   ┃          10 ›  [float      ✕ ผิด]   ← คู่ที่ผิดไม่บอกว่าควรตอบอะไร
 *   ┃ ถูก 2 จาก 3 คู่ คู่ที่ผิดไม่แสดงคำตอบที่ถูก                         ┘
 *
 * - **ไม่แสดงคำตอบที่ถูก** (ขถ1 — กันเฉลยหลุดไปถึงคนที่ยังไม่ได้ทำ) — backend ก็ไม่ส่งมา ;
 *   ตัวเลือกที่ไม่ได้เลือกจึงเป็นสีปกติทั้งหมด แม้ข้อนั้นจะผิด
 * - สีอย่างเดียวคนตาบอดสีแยกไม่ได้ → ทุกที่มีข้อความกำกับ (ป้าย "ผิด", "คำตอบของคุณ (ผิด)", "ถูก" รายคู่)
 * - อ่านอย่างเดียว: ตัวเลือกเป็นรายการธรรมดา (ไม่ใช่ radio ที่กดไม่ได้ — โปรแกรมอ่านหน้าจอจะไม่บอกว่า "กดได้")
 */
import { forwardRef, useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AnswerResponse,
  AttemptChoice,
  AttemptQuestion,
  QuestionResult,
} from '../../../api/studentQuizzes'
import { InlineCode, withoutCodeMarks, StatusBadge } from '../../../components/ui'
import { CheckIcon, ChevronIcon } from '../icons'
import { ExpandIcon } from '../lesson/lessonIcons'
import { questionTypeName } from '../quizzes/quizLabels'
import { ImageZoomDialog, QuestionMediaList, QuestionText } from './questionParts'
import { pairOutcome, pairsRight, pointsOf, resultTone, type ResultTone } from './resultLabels'
import { PartialIcon, WrongIcon } from './studentQuizIcons'

/** แถบซ้ายของข้อ (board .q.r.rs-*) */
const EDGE: Record<ResultTone, string> = {
  ok: 'border-l-ok',
  bad: 'border-l-bad',
  part: 'border-l-warn-edge',
}

/** กรอบ + พื้นของคำตอบที่ฉันเลือก (board .ch.mine.ok / .bad และ .rb.ok / .bad) — ขอบ 2px จึงลด padding 1px ชดเชย */
const MINE: Record<'ok' | 'bad', string> = {
  ok: 'border-2 border-ok bg-ok-soft',
  bad: 'border-2 border-bad bg-bad-soft',
}

type ResultQuestionProps = {
  question: AttemptQuestion
  number: number
  response: AnswerResponse | undefined
  result: QuestionResult | undefined
}

/** ผลของข้อ 1 ข้อ — ref ชี้ที่หัวข้อ "ข้อ N" (หน้าใช้เลื่อน / โฟกัสเมื่อกดเลขข้อในรายการข้อ) */
export const ResultQuestion = forwardRef<HTMLHeadingElement, ResultQuestionProps>(function ResultQuestion(
  { question, number, response, result },
  headingRef,
) {
  const { t } = useTranslation()
  const headingId = useId()
  const kind = result?.result ?? 'unanswered'
  const tone = resultTone(kind)
  const points = pointsOf(question, result)

  return (
    <section
      aria-labelledby={headingId}
      data-question={question.id}
      data-result={kind}
      // scroll-mt: เลื่อนมาที่ข้อนี้แล้วหัวข้อไม่ถูกแถบหัว (ติดบนจอ) บัง
      className={
        'scroll-mt-[130px] rounded-card border border-l-[5px] border-line bg-surface px-4 pt-5 pb-5 ' +
        `lg:scroll-mt-[100px] lg:px-[30px] lg:pt-[26px] lg:pb-7 ${EDGE[tone]}`
      }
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
        <span className="ml-auto flex items-center gap-2.5">
          <ResultFlag kind={kind} />
          <span
            aria-label={t('result.pointsLabel', { points })}
            className="font-display text-lg font-semibold whitespace-nowrap tabular-nums"
          >
            {points}
          </span>
        </span>
      </div>

      <QuestionText text={question.text} />
      {question.media.length > 0 && <QuestionMediaList media={question.media} number={number} />}

      <div className="mt-4">
        {question.question_type === 'mcq' || question.question_type === 'true_false' ? (
          <ChoiceResult question={question} number={number} chosen={response?.choice} tone={tone} />
        ) : question.question_type === 'matching' ? (
          <MatchingResult question={question} response={response} result={result} />
        ) : (
          <p className="m-0 rounded-[10px] bg-mute-soft px-3.5 py-3 text-sm text-mute">
            {t('result.unsupported', { type: questionTypeName(t, question.question_type) })}
          </p>
        )}
      </div>
    </section>
  )
})

/** ป้ายผลของข้อ: ✓ ถูก / ✕ ผิด / ◐ ถูกบางส่วน / ✕ ไม่ได้ตอบ */
function ResultFlag({ kind }: { kind: QuestionResult['result'] }) {
  const { t } = useTranslation()
  if (kind === 'correct') {
    return (
      <StatusBadge tone="ok" icon={<CheckIcon />}>
        {t('result.flagCorrect')}
      </StatusBadge>
    )
  }
  if (kind === 'partial') {
    return (
      <StatusBadge tone="warn" icon={<PartialIcon />}>
        {t('result.flagPartial')}
      </StatusBadge>
    )
  }
  return (
    <StatusBadge tone="bad" icon={<WrongIcon />}>
      {kind === 'wrong' ? t('result.flagWrong') : t('result.flagUnanswered')}
    </StatusBadge>
  )
}

/** วงกลมหน้าตัวเลือก (board .dot) — เลือก = วงหนาสีตามผล */
function Dot({ mine }: { mine: 'ok' | 'bad' | null }) {
  const ring =
    mine === 'ok'
      ? 'border-[6px] border-ok'
      : mine === 'bad'
        ? 'border-[6px] border-bad'
        : 'border-[1.5px] border-line-strong'
  return <span aria-hidden="true" className={`size-[19px] shrink-0 rounded-full bg-surface ${ring}`} />
}

/** "✓ คำตอบของคุณ" / "✕ คำตอบของคุณ (ผิด)" ท้ายตัวเลือกที่เลือก */
function MineMark({ tone }: { tone: 'ok' | 'bad' }) {
  const { t } = useTranslation()
  return (
    <span
      className={`ml-auto inline-flex shrink-0 items-center gap-1.5 text-[13.5px] font-semibold whitespace-nowrap ${tone === 'ok' ? 'text-ok' : 'text-bad'}`}
    >
      {tone === 'ok' ? <CheckIcon /> : <WrongIcon />}
      {tone === 'ok' ? t('result.yourAnswer') : t('result.yourAnswerWrong')}
    </span>
  )
}

/**
 * ปรนัย / ถูก-ผิด: ตัวเลือกทุกตัวตามลำดับที่เห็นตอนทำ ; ตัวที่ฉันเลือกมีกรอบสีตามผล
 * ข้อปรนัยได้แค่ถูก / ผิด (ไม่มีบางส่วน) จึงใช้ tone ของข้อเป็นสีของตัวที่เลือกได้เลย
 */
function ChoiceResult({
  question,
  number,
  chosen,
  tone,
}: {
  question: AttemptQuestion
  number: number
  chosen: number | undefined
  tone: ResultTone
}) {
  const { t } = useTranslation()
  const mineTone = tone === 'ok' ? 'ok' : 'bad'
  const withImages = question.choices.some((choice) => choice.image_link)
  const isTrueFalse = question.question_type === 'true_false'
  return (
    <ul
      aria-label={t('result.choicesLabel', { number })}
      className={
        'm-0 list-none p-0 ' +
        (withImages
          ? 'grid grid-cols-2 gap-2.5 lg:gap-3'
          : isTrueFalse
            ? 'flex flex-col gap-2.5 sm:flex-row'
            : 'flex flex-col gap-2.5')
      }
    >
      {question.choices.map((choice, index) => {
        const mine = choice.id === chosen ? mineTone : null
        return withImages ? (
          <ImageChoiceResult key={choice.id} choice={choice} index={index} mine={mine} />
        ) : (
          <li
            key={choice.id}
            className={
              'flex min-h-[54px] items-center gap-3.5 rounded-[10px] text-base leading-normal ' +
              (mine ? `${MINE[mine]} px-[17px] py-[7px] ` : 'border border-line bg-surface px-[18px] py-2 ') +
              (isTrueFalse ? 'sm:flex-1' : '')
            }
          >
            <Dot mine={mine} />
            <span className="min-w-0 break-words">
              <InlineCode text={choice.text} />
            </span>
            {mine && <MineMark tone={mine} />}
          </li>
        )
      })}
    </ul>
  )
}

/** ตัวเลือกที่เป็นรูป (board .ich) — ปุ่มดูรูปใหญ่มุมขวาบนเหมือนตอนทำ */
function ImageChoiceResult({
  choice,
  index,
  mine,
}: {
  choice: AttemptChoice
  index: number
  mine: 'ok' | 'bad' | null
}) {
  const { t } = useTranslation()
  const [zoomed, setZoomed] = useState(false)
  const text = choice.text || t('take.imageChoice', { number: index + 1 })
  // ชื่อปุ่ม / คำอธิบายรูป / หัวหน้าต่าง เป็นตัวอักษรธรรมดา → ไม่มี `
  const label = withoutCodeMarks(text)
  const alt = choice.image_alt || label
  return (
    <li
      className={
        'relative flex min-w-0 flex-col overflow-hidden rounded-[10px] ' +
        (mine ? MINE[mine] : 'border border-line bg-surface')
      }
    >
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
      <span className="flex min-h-[46px] flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-1.5 text-[15px]">
        <Dot mine={mine} />
        <span className="min-w-0 break-words">
          <InlineCode text={text} />
        </span>
        {mine && <MineMark tone={mine} />}
      </span>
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
    </li>
  )
}

/**
 * จับคู่: ฝั่งซ้าย › ข้อความที่ฉันเลือก + ถูก / ผิด รายคู่ (จอใหญ่ 3 คอลัมน์ ; มือถือซ้ายอยู่บน)
 * คู่ที่ไม่ได้เลือก = กรอบประ "ไม่ได้เลือก" ; ใต้ข้อบอก "ถูก n จาก m คู่" (+ "คู่ที่ผิดไม่แสดงคำตอบที่ถูก" ถ้ามีคู่ที่ไม่ถูก)
 */
function MatchingResult({
  question,
  response,
  result,
}: {
  question: AttemptQuestion
  response: AnswerResponse | undefined
  result: QuestionResult | undefined
}) {
  const { t } = useTranslation()
  const right = pairsRight(result)
  const total = question.pairs.length
  return (
    <>
      <div className="grid grid-cols-1 gap-x-2 gap-y-2.5 lg:grid-cols-[minmax(0,1fr)_28px_minmax(0,1.4fr)] lg:items-center">
        {question.pairs.map((pair, index) => {
          const chosen = response?.pairs?.[String(pair.id)]
          const outcome = pairOutcome(pair.id, chosen, result)
          const leftName = withoutCodeMarks(
            pair.left_text || pair.left_image_alt || t('take.imageChoice', { number: index + 1 }),
          )
          return (
            <PairRow key={pair.id}>
              <div className="flex min-h-[46px] min-w-0 items-center gap-3 rounded-[10px] bg-canvas px-4 py-2 text-[15.5px] font-medium break-words">
                {pair.left_image_link && (
                  <img
                    src={pair.left_image_link}
                    alt={pair.left_image_alt || leftName}
                    loading="lazy"
                    className="h-auto max-h-[120px] w-[150px] shrink-0 rounded-[7px] border border-line-soft bg-surface object-contain"
                  />
                )}
                {pair.left_text && (
                  <span className="min-w-0">
                    <InlineCode text={pair.left_text} />
                  </span>
                )}
              </div>
              <span className="hidden justify-center text-brand lg:flex">
                <ChevronIcon />
                <span className="sr-only">{t('result.pairWith')}</span>
              </span>
              <div
                className={
                  'flex min-h-[46px] min-w-0 items-center gap-2.5 rounded-control text-[15px] ' +
                  (outcome === 'empty'
                    ? 'border border-dashed border-line-strong px-3.5 text-ink-muted'
                    : `${MINE[outcome]} px-[13px]`)
                }
              >
                <span className="min-w-0 break-words">
                  {outcome === 'empty' ? t('result.pairEmpty') : <InlineCode text={chosen ?? ''} />}
                </span>
                {outcome !== 'empty' && (
                  <span
                    className={`ml-auto inline-flex shrink-0 items-center gap-1.5 text-[13.5px] font-semibold ${outcome === 'ok' ? 'text-ok' : 'text-bad'}`}
                  >
                    {outcome === 'ok' ? <CheckIcon /> : <WrongIcon />}
                    {outcome === 'ok' ? t('result.pairRight') : t('result.pairWrong')}
                  </span>
                )}
              </div>
            </PairRow>
          )
        })}
      </div>
      {result?.pair_results && (
        <p className="m-0 mt-3 text-[13.5px] text-ink-muted">
          {right < total
            ? t('result.pairsCountHidden', { right, total })
            : t('result.pairsCount', { right, total })}
        </p>
      )}
    </>
  )
}

/** 1 คู่: จอใหญ่กระจายลง 3 คอลัมน์ของตาราง (display: contents) ; มือถือเป็นกลุ่มซ้อนกัน */
function PairRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-1.5 lg:contents">{children}</div>
}
