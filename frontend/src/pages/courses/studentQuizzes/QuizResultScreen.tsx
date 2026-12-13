/**
 * หน้าผลการทำแบบทดสอบของผู้เรียน (ขั้น 5.7 ก — UC-16) — ที่อยู่เดียวกับหน้าทำ
 * /courses/:courseId/quizzes/:quizId/attempts/:attemptId : ส่งแล้ว → QuizTakePage แสดงหน้านี้แทนหน้าทำ
 * (ส่งเสร็จเห็นผลทันทีโดยไม่ต้องเปลี่ยนหน้า + ลิงก์ "ดูผล" ในการทำที่ผ่านมาชี้ที่อยู่เดียวกัน — คป1)
 *
 *   แสดงรายข้อ (ผู้สอนเปิดสวิตช์ "แสดงถูก/ผิดรายข้อหลังส่ง" — board C5QuizResultDetail / Mobile)
 *   ┌ ← Python พื้นฐาน / ชื่อแบบทดสอบ                              [ผลการทำครั้งที่ 2] ┐ ← ติดบนจอ
 *   │ ┌ คะแนนครั้งที่ 2                                 ┐  ┌ รายการข้อ ──────────┐       │
 *   │ │ 7.5 / 10   [☆ ครั้งที่นับ (คะแนนสูงสุด)]           │  │ ถูก 3 ข้อ ผิด 1 ข้อ … │       │
 *   │ │            ส่งเมื่อ … ใช้เวลา 14 นาที              │  │ [1][2][3][4][5]     │       │
 *   │ │ ⓘ สีเขียวและแดงบอกว่าคำตอบของคุณถูกหรือผิด …       │  │ ■ ถูก ■ ผิด …        │       │
 *   │ └────────────────────────────────────────────┘  │ [กลับไปหน้าแบบทดสอบ]  │       │
 *   │ ┃ ข้อ 1 … (ResultQuestion)                          └───────────────────┘       │
 *   มือถือ: แถบ "☰ ข้อ 2 จาก 6 │ ถูก 3 ผิด 1 บางส่วน 1" (กดเปิดรายการข้อจากล่างจอ) + แถบล่าง [ข้อก่อนหน้า] [ข้อถัดไป]
 *
 *   แสดงเฉพาะคะแนนรวม (ผู้สอนปิดสวิตช์ — board C5QuizResultTotal): กล่องคะแนน + "ผู้สอนตั้งให้…แสดงเฉพาะคะแนนรวม"
 *   + ปุ่มกลับ ; backend ไม่ส่งโจทย์ / คำตอบมาเลย (ขป1)
 *
 * - ไม่มี sidebar เหมือนหน้าทำ (ให้ทั้งจอเป็นของผล) — board คะแนนรวมมี sidebar แต่ใช้แบบเดียวกันทั้ง 2 กรณี
 *   เพื่อให้ "ดูผล" ทุกครั้งหน้าตาเดียวกัน (Claude เลือก — แจ้งผู้ใช้แล้ว)
 * - ป้าย / ข้อความ "รอตรวจข้อเขียน" ใน board ยังไม่ทำ — ข้ออัตนัยมาในก้อน 5 ส่วนที่ 2 (คฝ1)
 * - ไม่แสดงคำตอบที่ถูก (ขถ1) — ดู ResultQuestion
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { Attempt, ResultKind } from '../../../api/studentQuizzes'
import { Button, buttonClassName, Dialog, StatusBadge } from '../../../components/ui'
import { formatDateTime } from '../../../lib/datetime'
import { BackIcon, CheckIcon, InfoIcon } from '../icons'
import { formatPoints } from '../quizzes/quizLabels'
import { ResultQuestion } from './ResultQuestion'
import { ResultCountsText, ResultNav } from './ResultNav'
import { minutesSpent, resultCounts, type ResultCounts } from './resultLabels'
import { ClockIcon, CloseIcon, MenuIcon, StarIcon } from './studentQuizIcons'
import { useQuestionScroll } from './useQuestionScroll'

/** ข้อความบนสุดเมื่อเพิ่งออกจากหน้าทำ: ส่งเอง / หมดเวลาระบบส่งให้ / ส่งไปแล้วจากอีกแท็บ */
export type FinishNotice = 'submitted' | 'time_up' | 'already_submitted'

/** ปุ่มแถบล่างของมือถือ — กดไม่ได้ใช้ aria-disabled (โฟกัสไม่หลุด กติกา กภ1) จึงทำให้จางเอง */
const DOCK_BUTTON = 'min-w-0 px-2! aria-disabled:cursor-default aria-disabled:opacity-50'

type QuizResultScreenProps = {
  attempt: Attempt
  courseName: string
  introPath: string
  /** ครั้งนี้คือครั้งที่นับ (คะแนนสูงสุด) — คิดจากรายการการทำในหน้าก่อนเริ่ม */
  counted: boolean
  notice: FinishNotice | null
}

export function QuizResultScreen({ attempt, courseName, introPath, counted, notice }: QuizResultScreenProps) {
  const { t } = useTranslation()
  const questions = attempt.questions
  const perQuestion = questions.length > 0
  const kinds = useMemo(
    () => questions.map((question) => attempt.results[String(question.id)]?.result ?? 'unanswered'),
    [questions, attempt.results],
  )
  const counts = resultCounts(attempt.results)
  const { headingRefs, headerRef, current, scrollTo } = useQuestionScroll(questions.length)
  const [sheetOpen, setSheetOpen] = useState(false)

  // เพิ่งส่ง (ปุ่มที่กดหายไปพร้อมหน้าทำ) → โฟกัสข้อความบนสุด ให้โปรแกรมอ่านหน้าจออ่านผลต่อจากตรงนั้น
  // (กติกาโฟกัส กภ1 — ของที่โฟกัสอยู่หายไปห้ามทิ้งโฟกัสไปต้นหน้า)
  const noticeRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (notice) noticeRef.current?.focus()
  }, [notice])

  const jumpTo = (index: number) => {
    setSheetOpen(false)
    scrollTo(index)
  }

  return (
    <>
      <header ref={headerRef} className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="flex h-16 items-center gap-3 px-4 lg:h-[76px] lg:gap-3.5 lg:px-10">
          <Link
            to={introPath}
            aria-label={t('take.backToQuiz')}
            className={
              'flex size-10 shrink-0 items-center justify-center rounded-control border border-line-strong bg-surface text-brand ' +
              'hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
            }
          >
            <BackIcon />
          </Link>
          <div className="min-w-0 grow">
            {/* มือถือ: บรรทัดเล็กบอกครั้งที่ (ป้ายด้านขวาไม่มีที่) ; จอใหญ่: ชื่อวิชา */}
            <p className="m-0 truncate text-[12.5px] text-ink-muted lg:hidden">
              {t('result.attemptChip', { number: attempt.attempt_number })}
            </p>
            <p className="m-0 hidden truncate text-[13.5px] text-ink-muted lg:block">{courseName}</p>
            <h1 className="m-0 truncate text-[14.5px] leading-normal font-semibold lg:text-base">
              {attempt.quiz.title}
            </h1>
          </div>
          <span className="hidden h-[30px] shrink-0 items-center rounded-full bg-track px-3 text-[13px] font-semibold text-ink-muted lg:inline-flex">
            {t('result.attemptChip', { number: attempt.attempt_number })}
          </span>
        </div>

        {perQuestion && (
          <div className="flex items-center gap-2.5 border-t border-line px-4 py-2.5 lg:hidden">
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              aria-haspopup="dialog"
              className={
                'inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-control border border-line-strong bg-surface px-3 ' +
                'text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
              }
            >
              <MenuIcon />
              {t('take.currentOf', { number: current + 1, total: questions.length })}
            </button>
            <span className="min-w-0 text-[13.5px]">
              <ResultCountsText counts={counts} short />
            </span>
          </div>
        )}
      </header>

      <main
        className={
          'mx-auto px-3 pt-3.5 lg:px-6 lg:py-8 ' +
          (perQuestion
            ? 'max-w-[1100px] pb-28 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-7'
            : 'max-w-[760px] pb-10')
        }
      >
        <div className="flex flex-col gap-3 lg:gap-4">
          {notice && (
            <p
              ref={noticeRef}
              tabIndex={-1}
              role="status"
              className="m-0 flex items-center gap-2.5 rounded-card bg-ok-soft px-4 py-3 text-[14.5px] font-semibold text-ok focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <CheckIcon />
              {notice === 'submitted'
                ? t('result.noticeSubmitted')
                : notice === 'time_up'
                  ? t('result.noticeTimeUp')
                  : t('result.noticeAlready')}
            </p>
          )}

          <ScoreCard attempt={attempt} counted={counted} perQuestion={perQuestion} introPath={introPath} />

          {questions.map((question, index) => (
            <ResultQuestion
              key={question.id}
              ref={headingRefs[index]}
              question={question}
              number={index + 1}
              response={attempt.answers[String(question.id)]}
              result={attempt.results[String(question.id)]}
            />
          ))}
        </div>

        {perQuestion && (
          <aside
            aria-labelledby="result-nav-heading"
            className="sticky top-[100px] hidden flex-col gap-4 rounded-card border border-line bg-surface px-[22px] pt-6 pb-[22px] lg:flex"
          >
            <div className="flex flex-col gap-1">
              <h2 id="result-nav-heading" className="m-0 text-base font-semibold">
                {t('take.navTitle')}
              </h2>
              <ResultCountsText counts={counts} />
            </div>
            <ResultNav kinds={kinds} current={current} onJump={jumpTo} />
            <div className="border-t border-line-soft pt-4">
              <Link to={introPath} className={`${buttonClassName('secondary')} w-full`}>
                {t('take.backToQuiz')}
              </Link>
            </div>
          </aside>
        )}
      </main>

      {perQuestion && (
        <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-2.5 border-t border-line bg-surface px-4 pt-3 pb-3.5 lg:hidden">
          <Button
            variant="secondary"
            className={DOCK_BUTTON}
            aria-disabled={current === 0 || undefined}
            onClick={() => current > 0 && jumpTo(current - 1)}
          >
            {t('take.previous')}
          </Button>
          <Button
            className={DOCK_BUTTON}
            aria-disabled={current >= questions.length - 1 || undefined}
            onClick={() => current < questions.length - 1 && jumpTo(current + 1)}
          >
            {t('take.next')}
          </Button>
        </div>
      )}

      {sheetOpen && (
        <ResultSheet
          kinds={kinds}
          counts={counts}
          current={current}
          onJump={jumpTo}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </>
  )
}

/**
 * กล่องคะแนน (board: "คะแนนครั้งที่ 2  7.5 / 10" ตัวเลขใหญ่ + ป้ายครั้งที่นับ + เวลาส่ง / เวลาที่ใช้)
 * แสดงเฉพาะคะแนนรวม → บอกเหตุที่ไม่มีผลรายข้อ + ปุ่มกลับ (ไม่มีกล่องรายการข้อให้วางปุ่ม)
 */
function ScoreCard({
  attempt,
  counted,
  perQuestion,
  introPath,
}: {
  attempt: Attempt
  counted: boolean
  perQuestion: boolean
  introPath: string
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const submittedAt = attempt.submitted_at
  const minutes = submittedAt ? minutesSpent(attempt.started_at, submittedAt) : null

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-card border border-line bg-surface"
    >
      <div className="px-4 pt-[18px] pb-4 lg:px-[30px] lg:pt-6 lg:pb-5">
        <div className="flex flex-wrap items-end gap-x-[26px] gap-y-3">
          <div>
            <h2 id={headingId} className="m-0 text-[13.5px] font-normal text-ink-muted">
              {t('result.scoreLabel', { number: attempt.attempt_number })}
            </h2>
            <p className="m-0 mt-1.5 font-display text-[50px] leading-none font-semibold tabular-nums lg:text-[64px]">
              {attempt.score !== null ? (
                <>
                  {formatPoints(attempt.score)}
                  <small className="ml-1.5 text-[0.42em] font-medium text-ink-muted">
                    {t('result.outOf', { total: formatPoints(attempt.total_points) })}
                  </small>
                </>
              ) : (
                // ยังไม่มีคะแนน (เผื่อข้ออัตนัยในก้อน 5 ส่วนที่ 2) — ป้ายรอตรวจเต็มรูปแบบยังไม่ทำ (คฝ1)
                <span className="font-sans text-xl font-normal text-ink-muted">
                  {t('studentQuizzes.pendingGrade')}
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 pb-1.5">
            {(counted || attempt.status === 'auto_submitted') && (
              <span className="flex flex-wrap gap-2">
                {counted && (
                  <StatusBadge tone="ok" size="sm" icon={<StarIcon />}>
                    {t('result.countedBadge')}
                  </StatusBadge>
                )}
                {attempt.status === 'auto_submitted' && (
                  <StatusBadge tone="warn" size="sm" icon={<ClockIcon />}>
                    {t('studentQuizzes.statusAuto')}
                  </StatusBadge>
                )}
              </span>
            )}
            {submittedAt && (
              <span className="text-[13.5px] text-ink-muted">
                {minutes === 0
                  ? t('result.submittedQuick', { date: formatDateTime(submittedAt) })
                  : t('result.submittedSpent', { date: formatDateTime(submittedAt), minutes })}
              </span>
            )}
          </div>
        </div>
        {perQuestion && (
          <p className="m-0 mt-3.5 flex items-start gap-2 text-[13.5px] text-ink-muted">
            <InfoIcon />
            <span>{t('result.colorNote')}</span>
          </p>
        )}
      </div>
      {!perQuestion && (
        <>
          <div className="border-t border-line-soft px-4 py-4 lg:px-[30px]">
            <p className="m-0 flex items-start gap-2.5 rounded-[10px] bg-canvas px-3.5 py-3 text-sm">
              <InfoIcon />
              <span>{t('result.totalOnly')}</span>
            </p>
          </div>
          <div className="border-t border-line-soft px-4 pt-4 pb-5 lg:px-[30px]">
            <Link to={introPath} className={buttonClassName('secondary')}>
              {t('take.backToQuiz')}
            </Link>
          </div>
        </>
      )}
    </section>
  )
}

/** มือถือ: รายการข้อ เลื่อนขึ้นจากล่างจอ (หน้าตาเดียวกับแผ่นของหน้าทำ — ไม่มีปุ่มส่ง) */
function ResultSheet({
  kinds,
  counts,
  current,
  onJump,
  onClose,
}: {
  kinds: ResultKind[]
  counts: ResultCounts
  current: number
  onJump: (index: number) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const titleId = useId()
  return (
    <Dialog layout="bottom" labelledBy={titleId} onClose={onClose}>
      <div className="flex flex-col gap-4 px-4 pt-2.5 pb-5">
        <span aria-hidden="true" className="mx-auto block h-1 w-10 rounded-full bg-line-strong" />
        <div className="flex items-start gap-3">
          <div className="flex grow flex-col gap-0.5">
            <h2 id={titleId} className="m-0 text-base font-semibold">
              {t('take.navTitle')}
            </h2>
            <ResultCountsText counts={counts} />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('dialog.close')}
            className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 bg-transparent text-ink-muted hover:bg-canvas focus-visible:outline-2 focus-visible:outline-accent"
          >
            <CloseIcon />
          </button>
        </div>
        <ResultNav kinds={kinds} current={current} onJump={onJump} columns={6} />
      </div>
    </Dialog>
  )
}
