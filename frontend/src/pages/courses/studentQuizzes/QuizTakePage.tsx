/**
 * หน้าทำแบบทดสอบ /courses/:courseId/quizzes/:quizId/attempts/:attemptId (ขั้น 5.6 ข — UC-16)
 * หน้าตาตาม board แถวก้อน 5: "ทำแบบทดสอบ" (จอใหญ่ + มือถือ), "เตือนเวลา", "ยืนยันส่ง", "หมดเวลา"
 *
 *   จอใหญ่ (ไม่มี sidebar — ขฟ1: ให้ทั้งจอเป็นของข้อสอบ)
 *   ┌ [ตรา] Python พื้นฐาน / ชื่อแบบทดสอบ        [ทำครั้งที่ 3 จาก 3] [⏱ เหลือเวลา 12:05] ┐ ← ติดบนจอ
 *   ├ ⚠ เหลือเวลาไม่ถึง 1 นาที …                                               ✕ ┤ ← เฉพาะช่วงสุดท้าย
 *   │ ┌ ข้อ 1 ─────────────────────┐  ┌ รายการข้อ ─────────┐                     │
 *   │ │ …                         │  │ ตอบครบ 4 จาก 6 ข้อ   │ ← ติดจอตอนเลื่อน      │
 *   │ └───────────────────────────┘  │ [1][2][3][4][5][6] │                     │
 *   │ ┌ ข้อ 2 …                    ┐  │ [ส่งคำตอบ]          │                     │
 *   │ ┌ ถึงข้อสุดท้ายแล้ว   [ส่งคำตอบ] ┐  └──────────────────┘                     │
 *
 *   มือถือ: แถบบน (ชื่อ + นาฬิกา) + แถบ "☰ ข้อ 3 จาก 6 │ ตอบครบ 4 ข้อ ▬▬" (กดเปิดรายการข้อจากล่างจอ)
 *           + แถบล่าง [ข้อก่อนหน้า] [ข้อถัดไป] [ส่งคำตอบ]
 *
 * เวลา (บังคับที่ backend เสมอ — หน้านี้แค่แสดงและส่งให้ตอนครบเวลา):
 * - นับถอยหลังจาก due_at + server_now (useQuizClock) ; ≤ 5 นาทีนาฬิกาสีส้ม ; < 1 นาทีสีแดง + แถบเตือน
 * - ครบเวลา → รอคำตอบที่กำลังบันทึก → ขอส่ง (backend บันทึกเป็น "ส่งอัตโนมัติ" เวลาส่ง = due_at)
 *   → หน้าต่าง "หมดเวลาแล้ว" ; ส่งไม่สำเร็จก็ไม่เป็นไร — backend ปิดให้เองตอนมีคำขอถัดไป (lazy)
 * - บันทึกคำตอบแล้วได้ 409 quiz_time_over (นาฬิกาเครื่องช้ากว่าจริง) → หน้าต่างหมดเวลาเหมือนกัน
 * - 409 quiz_attempt_submitted (ส่งจากอีกแท็บ) → กลับหน้าแบบทดสอบพร้อมข้อความ
 *
 * ออกจากหน้า: ระหว่างมีคำตอบที่ยังบันทึกไม่เสร็จ / บันทึกไม่ได้ → ถามก่อน (useLeaveGuard) ;
 * คำตอบที่บันทึกแล้วไม่หาย — ปิดหน้าแล้วกลับมาทำต่อได้ภายในเวลาที่เหลือ (ขท1)
 *
 * หลังส่ง: ยังไม่มีหน้าผล (ขั้น 5.7) → กลับหน้าก่อนเริ่มพร้อมแถบเขียว "ส่งคำตอบแล้ว" (คบ1)
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createRef, useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { ApiError } from '../../../api/client'
import { fetchStudentCourse } from '../../../api/courses'
import { errorMessage } from '../../../api/errors'
import { fetchAttempt, fetchStudentQuiz, submitAttempt, type Attempt } from '../../../api/studentQuizzes'
import { Button, ConfirmDialog, Dialog, Logo } from '../../../components/ui'
import { formatDateTime } from '../../../lib/datetime'
import { useLeaveGuard } from '../../../lib/useLeaveGuard'
import { refreshStudentQuiz, studentAttemptKey, studentCourseKey, studentQuizKey } from '../courseCache'
import { BackIcon, WarnIcon } from '../icons'
import { AnsweredProgress, QuestionNav } from './QuestionNav'
import { ClockIcon } from './studentQuizIcons'
import { SubmitDialog, TimeUpDialog, type SubmitProblem } from './TakeDialogs'
import { TakeQuestion } from './TakeQuestion'
import {
  answerState,
  clockLevel,
  LONG_DEADLINE_MS,
  pairedCount,
  remainingText,
  type ClockLevel,
} from './takeLabels'
import { useAnswerSaver, type ClosedCode } from './useAnswerSaver'
import { useQuizClock } from './useQuizClock'

/**
 * ปุ่มในแถบล่างของมือถือ: หดได้ + ตัดบรรทัดได้ ; จอแคบกว่า 360px ตัวเล็กลง ;
 * กดไม่ได้ (ข้อแรก / ข้อสุดท้าย) ใช้ aria-disabled ให้โฟกัสไม่หลุด (กติกา กภ1) จึงต้องทำให้จางเอง
 * `!` = ชนะคลาสเดิมของ Button (px-5 / whitespace-nowrap) — Button ต่อคลาสเฉย ๆ ไม่ได้รวมคลาสที่ชนกัน
 */
const DOCK_BUTTON =
  'min-w-0 px-1.5! leading-tight whitespace-normal! max-[359px]:text-sm! aria-disabled:cursor-default aria-disabled:opacity-50'

/** ข้อความที่หน้าก่อนเริ่มแสดงหลังออกจากหน้าทำ (ส่ง location.state) */
export type TakeNotice = 'submitted' | 'time_up' | 'already_submitted'

export default function QuizTakePage() {
  const { t } = useTranslation()
  const params = useParams()
  const courseId = Number(params.courseId)
  const quizId = Number(params.quizId)
  const attemptId = Number(params.attemptId)
  const valid = [courseId, quizId, attemptId].every((id) => Number.isInteger(id) && id > 0)
  const introPath = `/courses/${courseId}/quizzes/${quizId}`

  const attemptQuery = useQuery({
    queryKey: studentAttemptKey(courseId, attemptId),
    queryFn: () => fetchAttempt(courseId, attemptId),
    enabled: valid,
    // ไม่โหลดใหม่เองระหว่างทำ — คำตอบอยู่ในหน้า (useAnswerSaver) และนาฬิกาใช้เวลาตอนได้ข้อมูล
    staleTime: Infinity,
  })
  // ชื่อวิชา + จำนวนครั้งที่ทำได้ ("ทำครั้งที่ 3 จาก 3") — แคชชุดเดียวกับหน้าก่อนเริ่ม
  const courseQuery = useQuery({
    queryKey: studentCourseKey(courseId),
    queryFn: () => fetchStudentCourse(courseId),
    enabled: valid,
  })
  const quizQuery = useQuery({
    queryKey: studentQuizKey(courseId, quizId),
    queryFn: () => fetchStudentQuiz(courseId, quizId),
    enabled: valid,
  })

  const { data: attempt, error, isPending, refetch, dataUpdatedAt } = attemptQuery
  const notFound =
    !valid || (error instanceof ApiError && error.status === 404) || (attempt && attempt.quiz.id !== quizId)

  if (attempt && !notFound && attempt.status !== 'in_progress') {
    // ส่งไปแล้ว (เปิดที่อยู่เก่า / ย้อนกลับมา) → หน้าก่อนเริ่มที่มีการทำที่ผ่านมา
    return <Navigate to={introPath} replace state={{ notice: 'already_submitted' satisfies TakeNotice }} />
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      {attempt && !notFound ? (
        <TakeScreen
          courseId={courseId}
          introPath={introPath}
          attempt={attempt}
          receivedAt={dataUpdatedAt}
          courseName={courseQuery.data?.name ?? ''}
          maxAttempts={quizQuery.data?.max_attempts ?? null}
        />
      ) : (
        <div className="mx-auto flex max-w-xl flex-col items-start gap-4 px-4 py-10">
          <Logo size={34} withWordmark wordmarkSize="sm" />
          <div className="w-full rounded-card border border-line bg-surface px-6 py-8">
            {notFound ? (
              <div role="alert">
                <p className="m-0 font-display text-xl font-semibold">{t('take.notFoundTitle')}</p>
                <p className="m-0 mt-1 text-ink-muted">{t('take.notFoundBody')}</p>
              </div>
            ) : isPending ? (
              <p className="m-0" role="status">
                {t('take.loading')}
              </p>
            ) : (
              <div role="alert" className="flex flex-col items-start gap-3">
                <div>
                  <p className="m-0 font-semibold">{t('take.loadFailed')}</p>
                  <p className="m-0 text-ink-muted">
                    {errorMessage(error instanceof ApiError ? error.code : 'unknown')}
                  </p>
                </div>
                <Button variant="secondary" onClick={() => void refetch()}>
                  {t('take.retry')}
                </Button>
              </div>
            )}
          </div>
          <Link
            to={introPath}
            className="inline-flex items-center gap-1 text-[14.5px] font-semibold text-brand no-underline hover:underline"
          >
            <BackIcon />
            {t('take.backToQuiz')}
          </Link>
        </div>
      )}
    </div>
  )
}

type TakeScreenProps = {
  courseId: number
  introPath: string
  attempt: Attempt
  /** เวลาเครื่องตอนได้ข้อมูลการทำ (ใช้คู่กับ server_now) */
  receivedAt: number
  courseName: string
  maxAttempts: number | null
}

function TakeScreen({ courseId, introPath, attempt, receivedAt, courseName, maxAttempts }: TakeScreenProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const questions = attempt.questions

  // ---- ออกจากหน้า: ตั้งค่าก่อน แล้วค่อยพาไปใน effect (ตัวกันออกจากหน้าจะได้ปิดก่อนเปลี่ยนหน้า) ----
  const [exit, setExit] = useState<TakeNotice | null>(null)
  // 409 quiz_time_over ตอนบันทึกคำตอบ (นาฬิกาเครื่องช้ากว่าจริง)
  const [closedByServer, setClosedByServer] = useState(false)

  const onClosed = (code: ClosedCode) => {
    if (code === 'quiz_time_over') setClosedByServer(true)
    else setExit('already_submitted')
  }
  const saver = useAnswerSaver({ courseId, attemptId: attempt.id, initial: attempt.answers, onClosed })

  const remaining = useQuizClock(attempt.due_at, attempt.server_now, receivedAt)
  const level: ClockLevel = remaining === null ? 'normal' : clockLevel(remaining)
  // หมดเวลา = นาฬิกาถึง 0 หรือ backend บอกว่าหมดแล้ว (คำนวณจากค่าเดิม ไม่เก็บเป็น state ซ้ำ)
  const timeUp = level === 'over' || closedByServer

  const states = useMemo(
    () => questions.map((question) => answerState(question, saver.answers[String(question.id)])),
    [questions, saver.answers],
  )
  const answeredCount = states.filter((state) => state === 'answered').length

  // ---- หัวข้อของแต่ละข้อ (ใช้เลื่อน / โฟกัส / หาข้อที่กำลังดู) ----
  const headingRefs = useMemo<RefObject<HTMLHeadingElement | null>[]>(
    () => questions.map(() => createRef<HTMLHeadingElement>()),
    [questions],
  )
  const headerRef = useRef<HTMLElement>(null)
  const [current, setCurrent] = useState(0)

  // ---- หน้าต่าง ----
  const [submitOpen, setSubmitOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [warnDismissed, setWarnDismissed] = useState(false)

  // ---- ครบเวลา: รอคำตอบที่กำลังบันทึก แล้วขอส่ง (backend บันทึกเป็นส่งอัตโนมัติ) ----
  useEffect(() => {
    if (!timeUp) return
    let active = true
    void (async () => {
      await saver.flush()
      // ส่งไม่สำเร็จ (เน็ตหลุด) ไม่เป็นไร: backend ปิดการทำที่เลยเวลาให้เองตอนมีคำขอถัดไป
      await submitAttempt(courseId, attempt.id).catch(() => undefined)
      if (active) void refreshStudentQuiz(queryClient, courseId, attempt.quiz.id)
    })()
    return () => {
      active = false
    }
    // saver.flush คงที่ (useCallback) — ทำครั้งเดียวเมื่อหมดเวลา
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp])

  // ---- ถามก่อนออกจากหน้า ระหว่างมีคำตอบที่ยังบันทึกไม่เสร็จ ----
  const leaveGuard = useLeaveGuard(saver.pending && exit === null && !timeUp)

  useEffect(() => {
    if (exit === null) return
    // ล้างแคชการทำ "หลัง" เปลี่ยนหน้าเสร็จ (กลับมาที่อยู่นี้อีกต้องโหลดสถานะใหม่) — ถ้าล้างก่อน หน้านี้ที่ยังเปิดอยู่
    // จะโหลดใหม่ทันที เห็นว่าส่งแล้ว แล้วพาไปพร้อมข้อความ "ส่งไปแล้ว" แทน "ส่งคำตอบแล้ว" (พบตอนทดสอบใน Chrome)
    void Promise.resolve(navigate(introPath, { replace: true, state: { notice: exit } })).then(() =>
      queryClient.removeQueries({ queryKey: studentAttemptKey(courseId, attempt.id) }),
    )
  }, [exit, navigate, introPath, queryClient, courseId, attempt.id])

  // ---- ข้อที่กำลังดู: ข้อสุดท้ายที่หัวข้อเลื่อนขึ้นมาถึงใต้แถบบน ----
  useEffect(() => {
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const line = (headerRef.current?.getBoundingClientRect().bottom ?? 0) + 80
        const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
        let index = 0
        headingRefs.forEach((ref, i) => {
          const section = ref.current?.closest('section')
          if (section && section.getBoundingClientRect().top <= line) index = i
        })
        setCurrent(atBottom ? headingRefs.length - 1 : index)
      })
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [headingRefs])

  // ---- ไปที่ข้อ: ปิดหน้าต่างก่อน แล้วค่อยเลื่อน + โฟกัส ----
  // รอรอบถัดไป (setTimeout 0): หน้าต่างที่ปิดจะคืนโฟกัสให้ปุ่มที่เปิดมันตอนปิด — ถ้าโฟกัสหัวข้อทันที จะถูกดึงกลับไป
  const jumpTo = (index: number) => {
    setSubmitOpen(false)
    setSheetOpen(false)
    setCurrent(index)
    window.setTimeout(() => {
      const heading = headingRefs[index]?.current
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      heading?.closest('section')?.scrollIntoView?.({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
      heading?.focus({ preventScroll: true })
    }, 0)
  }

  // ---- ส่งคำตอบ ----
  const problems: SubmitProblem[] = questions.flatMap((question, index): SubmitProblem[] => {
    if (saver.states[String(question.id)] === 'error') return [{ index, kind: 'unsaved' }]
    if (states[index] === 'partial') {
      const paired = pairedCount(question, saver.answers[String(question.id)])
      return [{ index, kind: 'partial', paired, pairs: question.pairs.length }]
    }
    return states[index] === 'unanswered' ? [{ index, kind: 'unanswered' }] : []
  })

  const openSubmit = () => {
    setSheetOpen(false)
    setSubmitError(null)
    setSubmitOpen(true)
  }

  const submit = async () => {
    setSubmitting(true)
    setSubmitError(null)
    try {
      // คำตอบสุดท้ายต้องถึง backend ก่อนตรวจ
      await saver.flush()
      const result = await submitAttempt(courseId, attempt.id)
      await refreshStudentQuiz(queryClient, courseId, attempt.quiz.id)
      setSubmitOpen(false)
      setExit(result.status === 'auto_submitted' ? 'time_up' : 'submitted')
    } catch (caught) {
      setSubmitError(errorMessage(caught instanceof ApiError ? caught.code : 'unknown'))
      setSubmitting(false)
    }
  }

  const remainingLabel = remaining !== null && remaining < LONG_DEADLINE_MS ? remainingText(remaining) : null

  return (
    <>
      <header ref={headerRef} className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="flex h-16 items-center gap-3 px-4 lg:h-[76px] lg:gap-3.5 lg:px-10">
          <span className="hidden lg:block">
            <Logo size={34} />
          </span>
          <div className="min-w-0 grow">
            <p className="m-0 truncate text-[13px] text-ink-muted">{courseName}</p>
            <h1 className="m-0 truncate text-[15px] leading-normal font-semibold lg:text-base">
              {attempt.quiz.title}
            </h1>
          </div>
          <span className="hidden h-[30px] shrink-0 items-center rounded-full bg-track px-3 text-[13px] font-semibold text-ink-muted lg:inline-flex">
            {maxAttempts === null
              ? t('take.attemptNumber', { number: attempt.attempt_number })
              : t('take.attemptOf', { number: attempt.attempt_number, max: maxAttempts })}
          </span>
          <QuizTimer remaining={remaining} level={level} dueAt={attempt.due_at} />
        </div>

        {/* มือถือ: ข้อที่กำลังดู (กดเปิดรายการข้อ) + ความคืบหน้า */}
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
          <span className="shrink-0 text-[13px] text-ink-muted">
            {t('take.answeredShort', { count: answeredCount })}
          </span>
          <span aria-hidden="true" className="h-1.5 grow overflow-hidden rounded-full bg-track">
            <span
              className="block h-full rounded-full bg-brand transition-[width]"
              style={{ width: `${questions.length ? (answeredCount / questions.length) * 100 : 0}%` }}
            />
          </span>
        </div>

        {level === 'urgent' && !warnDismissed && (
          <div
            role="alert"
            className="flex items-center gap-3 border-t border-bad-line bg-bad-soft px-4 py-3 text-bad lg:px-10"
          >
            <WarnIcon />
            <p className="m-0 grow text-sm font-semibold">{t('take.warnBanner')}</p>
            <button
              type="button"
              onClick={() => setWarnDismissed(true)}
              aria-label={t('take.dismissWarn')}
              className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 bg-transparent text-bad hover:bg-surface/60 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <CloseIcon />
            </button>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1100px] px-3 pt-3.5 pb-28 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-7 lg:px-6 lg:py-8">
        <div className="flex flex-col gap-3 lg:gap-4">
          {questions.map((question, index) => (
            <TakeQuestion
              key={question.id}
              ref={headingRefs[index]}
              question={question}
              number={index + 1}
              response={saver.answers[String(question.id)]}
              saveState={saver.states[String(question.id)]}
              onAnswer={(response) => saver.setAnswer(question.id, response)}
              onRetry={() => saver.retry(question.id)}
            />
          ))}
          <div className="hidden items-center gap-4 rounded-card border border-line bg-surface px-[30px] py-[22px] lg:flex">
            <div className="grow">
              <p className="m-0 font-semibold">{t('take.endTitle')}</p>
              <p className="m-0 text-sm text-ink-muted">{t('take.endBody')}</p>
            </div>
            <Button onClick={openSubmit}>{t('take.submit')}</Button>
          </div>
        </div>

        {/* จอใหญ่: รายการข้อ ติดจอตอนเลื่อน */}
        <aside
          aria-labelledby="take-nav-heading"
          className="sticky top-[100px] hidden flex-col gap-4 rounded-card border border-line bg-surface px-[22px] pt-6 pb-[22px] lg:flex"
        >
          <div className="flex flex-col gap-1">
            <h2 id="take-nav-heading" className="m-0 text-base font-semibold">
              {t('take.navTitle')}
            </h2>
            <AnsweredProgress answered={answeredCount} total={questions.length} />
          </div>
          <QuestionNav states={states} current={current} onJump={jumpTo} />
          <div className="border-t border-line-soft pt-4">
            <Button className="w-full" onClick={openSubmit}>
              {t('take.submit')}
            </Button>
            <p className="m-0 mt-3 text-[13px] leading-[1.6] text-ink-muted">
              {attempt.due_at ? t('take.helpTimed') : t('take.helpUntimed')}
            </p>
          </div>
        </aside>
      </main>

      {/* มือถือ: แถบล่าง */}
      {/* minmax(0, …) + ตัดบรรทัดได้: จอ 320px ปุ่มกว้างไม่ถึง 90px — ถ้าไม่ให้หด "ส่งคำตอบ" ล้นออกนอกจอ (พบตอนทดสอบใน Chrome) */}
      <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)] gap-2 border-t border-line bg-surface px-3 pt-3 pb-3.5 lg:hidden">
        <Button
          variant="secondary"
          className={DOCK_BUTTON}
          aria-disabled={current === 0 || undefined}
          onClick={() => current > 0 && jumpTo(current - 1)}
        >
          {t('take.previous')}
        </Button>
        <Button
          variant="secondary"
          className={DOCK_BUTTON}
          aria-disabled={current >= questions.length - 1 || undefined}
          onClick={() => current < questions.length - 1 && jumpTo(current + 1)}
        >
          {t('take.next')}
        </Button>
        <Button className={DOCK_BUTTON} onClick={openSubmit}>
          {t('take.submit')}
        </Button>
      </div>

      {sheetOpen && !timeUp && (
        <NavSheet
          states={states}
          current={current}
          answered={answeredCount}
          onJump={jumpTo}
          onSubmit={openSubmit}
          onClose={() => setSheetOpen(false)}
        />
      )}

      {submitOpen && !timeUp && (
        <SubmitDialog
          problems={problems}
          remaining={remainingLabel}
          pending={submitting}
          error={submitError}
          onJump={jumpTo}
          onCancel={() => setSubmitOpen(false)}
          onConfirm={() => void submit()}
        />
      )}

      {timeUp && exit === null && (
        <TimeUpDialog
          submittedAt={attempt.due_at}
          answered={states.filter((state) => state !== 'unanswered').length}
          total={questions.length}
          onDone={() => setExit('time_up')}
        />
      )}

      {leaveGuard.asking && (
        <ConfirmDialog
          title={t('take.leaveTitle')}
          description={[t('take.leaveBody')]}
          confirmLabel={t('take.leaveConfirm')}
          cancelLabel={t('take.leaveStay')}
          onConfirm={leaveGuard.proceed}
          onCancel={leaveGuard.stay}
        />
      )}
    </>
  )
}

/**
 * นาฬิกาที่หัวหน้า (board .timer): ปกติ = กล่องขาว ; ≤ 5 นาที = ส้ม ; < 1 นาที / หมดเวลา = แดงทึบ
 * role="timer" — โปรแกรมอ่านหน้าจอไม่อ่านทุกวินาที (ช่วงสุดท้ายมีแถบเตือน role="alert" แทน)
 * ไม่มีกำหนดส่ง = "ไม่จับเวลา" ; กำหนดส่งไกลกว่า 1 วัน (ไม่จับเวลาแต่มีวันปิด) = "ส่งได้ถึง <วันเวลา>"
 */
function QuizTimer({
  remaining,
  level,
  dueAt,
}: {
  remaining: number | null
  level: ClockLevel
  dueAt: string | null
}) {
  const { t } = useTranslation()
  if (remaining === null || !dueAt) {
    return <span className="shrink-0 text-[13.5px] font-medium text-ink-muted">{t('take.untimed')}</span>
  }
  if (remaining >= LONG_DEADLINE_MS) {
    return (
      <span className="shrink-0 text-right text-[13px] leading-snug text-ink-muted">
        {t('take.dueAt', { date: formatDateTime(dueAt) })}
      </span>
    )
  }
  const tone =
    level === 'warn'
      ? 'border-warn-soft bg-warn-soft text-warn'
      : level === 'urgent' || level === 'over'
        ? 'border-bad bg-bad text-white'
        : 'border-line bg-surface text-ink'
  const label = level === 'over' ? t('take.timeOver') : t('take.timeLeft')
  const time = remainingText(remaining)
  return (
    <div
      role="timer"
      aria-label={`${label} ${time}`}
      className={`flex h-[42px] shrink-0 items-center gap-2 rounded-[10px] border px-3 lg:h-[46px] lg:gap-2.5 lg:px-4 ${tone}`}
    >
      <ClockIcon />
      <span className="hidden text-sm font-medium lg:inline">{label}</span>
      <span className="font-display text-xl font-semibold tracking-[0.02em] tabular-nums lg:text-[23px]">
        {time}
      </span>
    </div>
  )
}

/** มือถือ: รายการข้อ เลื่อนขึ้นจากล่างจอ (board C5QuizTakeMobile) */
function NavSheet({
  states,
  current,
  answered,
  onJump,
  onSubmit,
  onClose,
}: {
  states: ReturnType<typeof answerState>[]
  current: number
  answered: number
  onJump: (index: number) => void
  onSubmit: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const titleId = useId()
  return (
    <Dialog layout="bottom" labelledBy={titleId} onClose={onClose}>
      <div className="flex flex-col gap-4 px-4 pt-2.5 pb-5">
        <span aria-hidden="true" className="mx-auto block h-1 w-10 rounded-full bg-line-strong" />
        <div className="flex items-start gap-3">
          <div className="grow">
            <h2 id={titleId} className="m-0 text-base font-semibold">
              {t('take.navTitle')}
            </h2>
            <p className="m-0 mt-0.5 text-sm text-ink-muted">
              {t('take.sheetHint', { count: answered, total: states.length })}
            </p>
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
        <QuestionNav states={states} current={current} onJump={onJump} columns={6} />
        <Button variant="secondary" className="w-full" onClick={onSubmit}>
          {t('take.submit')}
        </Button>
      </div>
    </Dialog>
  )
}

/** ☰ ปุ่มเปิดรายการข้อ */
function MenuIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 7h16M4 12h16M4 17h10" />
    </svg>
  )
}

/** ✕ */
function CloseIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}
