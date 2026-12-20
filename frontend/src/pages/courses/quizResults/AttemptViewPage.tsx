/**
 * หน้า "ดู" การทำของผู้เรียน 1 คน ฝั่งผู้สอน (UC-11 — ขั้น 5.7 ข)
 * /courses/:courseId/quizzes/:quizId/results/:studentId?attempt=<id>
 * หน้าตาตาม board C5QuizAttemptView (จอใหญ่) / C5QuizAttemptViewMobile
 *
 *   ‹ ผลการทำ                                              ← กลับแท็บผลการทำ (คงตัวกรองที่เลือกไว้ไม่ได้ — ที่อยู่ใหม่)
 *   แบบทดสอบท้ายบทที่ 3: โครงสร้างควบคุมทิศทาง
 *   ┌ (สร) สมใจ รักเรียน 670510123               คะแนนที่นับ (คะแนนสูงสุด) ┐
 *   │      ทำไปแล้ว 3 จาก 3 ครั้ง                                 5 / 8 │
 *   └──────────────────────────────────────────────────────┘
 *   [ครั้งที่ 3 กำลังทำ] [ครั้งที่ 2 5/8 ☆ครั้งที่นับ] [ครั้งที่ 1 3/8 ส่งอัตโนมัติ]   ← AttemptPicker
 *   ┌ ครั้งที่ 2  ส่งเมื่อ … ใช้เวลา 14 นาที   ถูก 2 ข้อ ผิด 2 ข้อ …              ┐
 *   │ [เฉลย] เฉลยแสดงให้ผู้สอนเห็นเท่านั้น ผู้เรียนไม่เห็นเฉลย                       │
 *   │ (1) โจทย์ … ตอบ 7 ✓ถูกต้อง                                         1 / 1 │ ← AnswerRow ทีละข้อ
 *   └──────────────────────────────────────────────────────┘
 *
 * - เปิดครั้งไหน: ?attempt=<id> ในที่อยู่ (ต้องเป็นครั้งที่ส่งแล้วของผู้เรียนคนนี้) → ไม่มี / ไม่ถูก = ครั้งที่นับ
 *   (คะแนนสูงสุด) → ยังไม่มี = ครั้งที่ส่งล่าสุด
 * - ครั้งที่ยังทำอยู่ดูไม่ได้ (คฟ1 — กันผู้สอนเห็นคำตอบครึ่งทาง และกันสับสนว่าคะแนนยังไม่จบ) ;
 *   ผู้เรียนที่มีแต่ครั้งที่กำลังทำ → กล่อง "ผู้เรียนยังทำครั้งนี้อยู่"
 * - ผู้สอนเห็นโจทย์ + เฉลยเสมอ แม้แบบทดสอบตั้ง "แสดงเฉพาะคะแนนรวม" (สวิตช์นั้นใช้กับผู้เรียนเท่านั้น)
 * - หน้านี้ดูอย่างเดียว — ปุ่ม "ตรวจ" ข้อเขียนเพิ่มในก้อน 5 ส่วนที่ 2 (คผ2)
 */
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../../../api/client'
import { errorMessage } from '../../../api/errors'
import { fetchQuiz } from '../../../api/quizzes'
import { fetchStudentResult, fetchTeacherAttempt, type TeacherAttempt } from '../../../api/quizResults'
import { Button, Card } from '../../../components/ui'
import { formatDateTime } from '../../../lib/datetime'
import { initials } from '../../../lib/names'
import { StateMessage } from '../courseBits'
import { quizKey, studentResultKey, teacherAttemptKey } from '../courseCache'
import { BackIcon } from '../icons'
import { formatPoints } from '../quizzes/quizLabels'
import { minutesSpent, resultCounts } from '../studentQuizzes/resultLabels'
import { countedAttemptId } from '../studentQuizzes/studentQuizLabels'
import { AnswerRow } from './AnswerRow'
import { AttemptPicker } from './AttemptPicker'
import { pickAttempt, studentName } from './resultsLabels'
import { parseUserId } from '../../../lib/userId'
import { parseCourseId } from '../../../lib/courseId'

export default function AttemptViewPage() {
  const { t } = useTranslation()
  const params = useParams()
  const [searchParams] = useSearchParams()
  const courseId = parseCourseId(params.courseId) ?? ''
  const quizId = Number(params.quizId)
  const studentId = parseUserId(params.studentId) ?? ''
  const validIds = studentId !== '' && courseId !== '' && Number.isInteger(quizId) && quizId > 0
  const requested = Number.parseInt(searchParams.get('attempt') ?? '', 10)

  const quizQuery = useQuery({
    queryKey: quizKey(courseId, quizId),
    queryFn: () => fetchQuiz(courseId, quizId),
    enabled: validIds,
  })
  const resultQuery = useQuery({
    queryKey: studentResultKey(courseId, quizId, studentId),
    queryFn: () => fetchStudentResult(courseId, quizId, studentId),
    enabled: validIds,
  })
  const result = resultQuery.data
  const selectedId = result
    ? pickAttempt(result.attempts, Number.isInteger(requested) ? requested : null)
    : null
  const attemptQuery = useQuery({
    queryKey: teacherAttemptKey(courseId, selectedId ?? 0),
    queryFn: () => fetchTeacherAttempt(courseId, selectedId ?? 0),
    enabled: selectedId !== null,
  })

  const failed = resultQuery.error ?? quizQuery.error
  const notFound = !validIds || (failed instanceof ApiError && failed.status === 404)
  const resultsHref = `/courses/${courseId}/quizzes/${quizId}/results`
  const total = result ? formatPoints(result.total_points) : ''
  const maxAttempts = quizQuery.data?.max_attempts ?? null

  return (
    <div className="flex flex-col gap-3.5 lg:gap-[18px]">
      <Link
        to={validIds ? resultsHref : '/courses'}
        className={
          '-ml-1.5 inline-flex h-9 w-fit items-center gap-1 rounded-control px-1.5 text-[14.5px] font-semibold ' +
          'text-brand no-underline hover:bg-track focus-visible:outline-2 focus-visible:outline-accent'
        }
      >
        <BackIcon />
        {t('quizResults.tab')}
      </Link>

      {notFound ? (
        <Card>
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-display text-xl font-semibold text-ink">
                {t('quizResults.notFoundTitle')}
              </p>
              <p className="m-0 mt-1">{t('quizResults.notFoundBody')}</p>
            </div>
          </StateMessage>
        </Card>
      ) : resultQuery.isPending ? (
        <Card>
          <StateMessage>
            <p className="m-0" role="status">
              {t('quizResults.pageLoading')}
            </p>
          </StateMessage>
        </Card>
      ) : !result ? (
        <Card>
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-semibold text-ink">{t('quizResults.pageLoadFailed')}</p>
              <p className="m-0">{errorMessage(failed instanceof ApiError ? failed.code : 'unknown')}</p>
            </div>
            <Button variant="secondary" onClick={() => void resultQuery.refetch()}>
              {t('quizResults.retry')}
            </Button>
          </StateMessage>
        </Card>
      ) : (
        <>
          <section className="flex flex-col gap-3.5 rounded-card border border-line bg-surface px-4 py-4 lg:flex-row lg:items-center lg:gap-5 lg:px-7 lg:py-5">
            <div className="flex min-w-0 grow items-center gap-3.5">
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand font-display text-lg font-semibold text-white"
              >
                {initials({ ...result.student, email: '' })}
              </span>
              <div className="min-w-0">
                {quizQuery.data && (
                  <p className="m-0 text-[13.5px] leading-[1.5] text-ink-muted">{quizQuery.data.title}</p>
                )}
                <h1 className="m-0 flex flex-wrap items-baseline gap-x-2.5 font-display text-[22px] leading-[1.35] font-semibold lg:text-[24px]">
                  {studentName(result.student)}
                  <span className="font-sans text-[14.5px] font-medium text-ink-muted">
                    {result.student.student_or_staff_id}
                  </span>
                </h1>
                <p className="m-0 text-sm text-ink-muted">
                  {maxAttempts === null
                    ? t('quizResults.attemptsUsed', { count: result.attempts.length })
                    : t('quizResults.attemptsUsedOf', { count: result.attempts.length, max: maxAttempts })}
                </p>
              </div>
            </div>
            <div className="flex items-baseline justify-between gap-3 border-t border-line-soft pt-3 lg:flex-col lg:items-end lg:gap-0 lg:border-0 lg:pt-0">
              <span className="text-[13.5px] text-ink-muted">
                <span className="lg:hidden">{t('quizResults.countedScoreShort')}</span>
                <span className="max-lg:hidden">{t('quizResults.countedScore')}</span>
              </span>
              <span className="font-display text-[28px] leading-tight font-semibold tabular-nums">
                {result.best_score === null ? t('quizResults.noValue') : formatPoints(result.best_score)}
                <small className="ml-1 font-sans text-sm font-normal text-ink-muted">
                  {t('quizResults.outOf', { total })}
                </small>
              </span>
            </div>
          </section>

          <AttemptPicker
            attempts={result.attempts}
            selectedId={selectedId}
            countedId={countedAttemptId(result.attempts)}
            totalPoints={result.total_points}
            serverNow={result.server_now}
            hrefFor={(id) => `?attempt=${id}`}
          />

          {selectedId === null ? (
            <Card>
              <StateMessage>
                <p className="m-0 font-semibold text-ink">{t('quizResults.inProgressBody')}</p>
              </StateMessage>
            </Card>
          ) : attemptQuery.isPending ? (
            <Card>
              <StateMessage>
                <p className="m-0" role="status">
                  {t('quizResults.pageLoading')}
                </p>
              </StateMessage>
            </Card>
          ) : !attemptQuery.data ? (
            <Card>
              <StateMessage>
                <div role="alert">
                  <p className="m-0 font-semibold text-ink">{t('quizResults.pageLoadFailed')}</p>
                  <p className="m-0">
                    {errorMessage(
                      attemptQuery.error instanceof ApiError ? attemptQuery.error.code : 'unknown',
                    )}
                  </p>
                </div>
                <Button variant="secondary" onClick={() => void attemptQuery.refetch()}>
                  {t('quizResults.retry')}
                </Button>
              </StateMessage>
            </Card>
          ) : (
            <AttemptDetail attempt={attemptQuery.data} />
          )}
        </>
      )}
    </div>
  )
}

/** การทำ 1 ครั้ง: หัว (ครั้งที่ / เวลาส่ง / ถูกกี่ข้อ) + หมายเหตุเฉลย + คำถามทีละข้อ */
function AttemptDetail({ attempt }: { attempt: TeacherAttempt }) {
  const { t } = useTranslation()
  const counts = resultCounts(attempt.results)
  const spent = attempt.submitted_at ? minutesSpent(attempt.started_at, attempt.submitted_at) : 0

  return (
    <section
      aria-labelledby={`attempt-${attempt.id}`}
      className="overflow-hidden rounded-card border border-line bg-surface"
    >
      <div className="flex flex-col gap-1 border-b border-line px-4 py-3.5 lg:flex-row lg:flex-wrap lg:items-baseline lg:gap-x-4 lg:px-6">
        <h2 id={`attempt-${attempt.id}`} className="m-0 font-display text-lg font-semibold">
          {t('quizResults.attemptN', { number: attempt.attempt_number })}
        </h2>
        {attempt.submitted_at && (
          <p className="m-0 text-sm text-ink-muted">
            {t('quizResults.submittedAt', { date: formatDateTime(attempt.submitted_at) })}{' '}
            {/* ไม่ตัดกลางวลี "ใช้เวลาไม่ถึง 1 นาที" บนจอแคบ — ขึ้นบรรทัดใหม่ทั้งวลีแทน */}
            <span className="whitespace-nowrap">
              {spent < 1 ? t('quizResults.spentQuick') : t('quizResults.spent', { minutes: spent })}
            </span>
          </p>
        )}
        <p className="m-0 text-sm text-ink-muted lg:ml-auto">{t('result.countsSummary', counts)}</p>
      </div>
      <p className="m-0 flex flex-wrap items-center gap-2 border-b border-line-soft bg-canvas-soft px-4 py-2.5 text-[13.5px] text-ink-muted lg:px-6">
        <span className="rounded-md bg-ok-soft px-2 py-px font-semibold text-ok">
          {t('quizResults.keyBadge')}
        </span>
        <span className="lg:hidden">{t('quizResults.keyNoteShort')}</span>
        <span className="max-lg:hidden">{t('quizResults.keyNote')}</span>
      </p>
      <ol className="m-0 list-none p-0">
        {attempt.questions.map((question, index) => {
          const id = String(question.id)
          return (
            <AnswerRow
              key={question.id}
              question={question}
              number={index + 1}
              response={attempt.answers[id]}
              result={attempt.results[id]}
              answerKey={attempt.answer_key[id]}
            />
          )
        })}
      </ol>
    </section>
  )
}
