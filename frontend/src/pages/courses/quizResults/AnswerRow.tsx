/**
 * คำถาม 1 ข้อในหน้า "ดู" ของผู้สอน (ขั้น 5.7 ข — board C5QuizAttemptView / C5QuizAttemptViewMobile)
 *
 *   (2)  `range(5)` สร้างตัวเลข 1, 2, 3, 4, 5                      0 / 1
 *        ตอบ "ถูก"  [✕ ไม่ถูกต้อง]
 *        [เฉลย "ผิด"]
 *
 * - วงกลมเลขข้อ: เขียว = ถูก ; แดง = ผิดหรือไม่ได้ตอบ ; ส้ม = ถูกบางส่วน (สีเดียวกับหน้าผลของผู้เรียน — resultTone)
 * - ป้ายตัดสินใช้คำว่า "ถูกต้อง / ไม่ถูกต้อง" ไม่ใช่ "ถูก / ผิด" — ข้อถูก/ผิดมีตัวเลือกชื่อ "ถูก" กับ "ผิด" อยู่แล้ว
 *   ("ตอบ ถูก ✕ ผิด" อ่านแล้วงง — ผู้ใช้อนุมัติหลังตรวจ wireframe รอบ 2) ; คำตอบข้อถูก/ผิดใส่เครื่องหมายคำพูด
 * - เฉลยขึ้นเฉพาะเมื่อตอบผิด / ไม่ได้ตอบ (ตอบถูกแล้วเฉลยซ้ำกับคำตอบ)
 * - "ข้อ N" มีแค่สำหรับโปรแกรมอ่านหน้าจอ — ตาเห็นเลขในวงกลมแล้ว (ตัดคำซ้ำตามการตรวจ wireframe รอบ 2)
 * - โจทย์แสดงแบบย่อ (Markdown ขนาดเล็ก) ไม่มีไฟล์ประกอบ — ผู้สอนเป็นคนเขียนโจทย์เอง หน้านี้เน้นดูคำตอบ
 */
import { useTranslation } from 'react-i18next'
import type { AnswerKey } from '../../../api/quizResults'
import type { AnswerResponse, AttemptQuestion, QuestionResult } from '../../../api/studentQuizzes'
import { InlineCode, Markdown } from '../../../components/ui'
import { CheckIcon } from '../icons'
import { questionTypeName } from '../quizzes/quizLabels'
import { pointsOf, resultTone, type ResultTone } from '../studentQuizzes/resultLabels'
import { WrongIcon } from '../studentQuizzes/studentQuizIcons'
import { choiceText, describeAnswer, pairText } from './resultsLabels'

const CIRCLE: Record<ResultTone, string> = {
  ok: 'bg-ok-soft text-ok',
  bad: 'bg-bad-soft text-bad',
  part: 'bg-warn-soft text-warn',
}

type Props = {
  question: AttemptQuestion
  /** ลำดับข้อในการทำครั้งนี้ (เริ่ม 1) */
  number: number
  response: AnswerResponse | undefined
  result: QuestionResult | undefined
  answerKey: AnswerKey | undefined
}

export function AnswerRow({ question, number, response, result, answerKey }: Props) {
  const { t } = useTranslation()
  const tone = resultTone(result?.result ?? 'unanswered')
  const view = describeAnswer(question, response, result, answerKey)
  const points = pointsOf(question, result)
  const choiceFallback = (n: number) => t('quizResults.choiceN', { number: n })
  // คำตอบของข้อถูก/ผิดใส่เครื่องหมายคำพูด ("ถูก") ให้แยกจากป้ายตัดสินได้
  const show = (value: string) =>
    question.question_type === 'true_false' ? t('quizResults.quoted', { value }) : value

  return (
    <li className="flex gap-3 border-t border-line-soft px-4 py-3.5 first:border-t-0 lg:gap-4 lg:px-6 lg:py-4">
      <span
        aria-hidden="true"
        className={`flex size-[34px] shrink-0 items-center justify-center rounded-full font-display text-[15px] font-semibold ${CIRCLE[tone]}`}
      >
        {number}
      </span>
      <div className="min-w-0 grow pt-[5px]">
        <h3 className="sr-only">{t('quizResults.questionN', { number })}</h3>
        <Markdown
          text={question.text}
          headingLevel={4}
          className="text-[14.5px] leading-[1.55] font-medium lg:text-[15px] [&_pre]:text-[13.5px]"
        />
        <ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0 text-sm leading-[1.6] text-ink-muted lg:text-[14.5px]">
          {view.kind === 'choice' && (
            <>
              <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {view.mine ? (
                  <>
                    <span>{t('quizResults.answerLabel')}</span>
                    <b className="font-semibold text-ink">
                      <InlineCode text={show(choiceText(question, view.mine, choiceFallback))} />
                    </b>
                    <Verdict ok={view.ok} />
                  </>
                ) : (
                  <span>{t('quizResults.noAnswer')}</span>
                )}
              </li>
              {!view.ok && view.correct.length > 0 && (
                <li>
                  <KeyChip
                    text={view.correct
                      .map((choice) => show(choiceText(question, choice, choiceFallback)))
                      .join(', ')}
                  />
                </li>
              )}
            </>
          )}
          {view.kind === 'matching' &&
            view.pairs.map((item) => (
              <li key={item.pair.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <b className="font-semibold text-ink">
                  <InlineCode
                    text={pairText(question, item.pair, (n) => t('quizResults.pairN', { number: n }))}
                  />
                </b>
                {item.chosen === null ? (
                  <span>{t('quizResults.pairEmpty')}</span>
                ) : (
                  <>
                    <span>{t('quizResults.pairWith')}</span>
                    <b className="font-semibold text-ink">
                      <InlineCode text={item.chosen} />
                    </b>
                    <Verdict ok={item.ok} />
                  </>
                )}
                {!item.ok && item.right && <KeyChip text={item.right} />}
              </li>
            ))}
          {view.kind === 'other' && (
            <li>{t('result.unsupported', { type: questionTypeName(t, question.question_type) })}</li>
          )}
        </ul>
      </div>
      <span
        className="shrink-0 pt-[5px] font-display text-base font-semibold whitespace-nowrap tabular-nums lg:text-[17px]"
        aria-label={t('result.pointsLabel', { points })}
      >
        {points}
      </span>
    </li>
  )
}

/** ป้ายตัดสินเล็ก ✓ ถูกต้อง / ✕ ไม่ถูกต้อง */
function Verdict({ ok }: { ok: boolean }) {
  const { t } = useTranslation()
  return (
    <span
      className={
        'inline-flex items-center gap-1 rounded-md px-1.5 text-[13px] font-semibold ' +
        (ok ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad')
      }
    >
      {ok ? <CheckIcon /> : <WrongIcon />}
      {ok ? t('quizResults.verdictOk') : t('quizResults.verdictBad')}
    </span>
  )
}

/** ป้ายเฉลยสีเขียว "เฉลย <ค่า>" */
function KeyChip({ text }: { text: string }) {
  const { t } = useTranslation()
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 rounded-md bg-ok-soft px-2 py-px text-[13.5px] text-ok">
      {t('quizResults.keyBadge')}
      <b className="font-semibold">
        <InlineCode text={text} />
      </b>
    </span>
  )
}
