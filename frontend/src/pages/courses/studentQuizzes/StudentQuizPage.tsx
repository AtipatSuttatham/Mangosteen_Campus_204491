/**
 * หน้าก่อนเริ่มทำแบบทดสอบของผู้เรียน /courses/:courseId/quizzes/:quizId (ขั้น 5.6 ก — UC-16)
 * หน้าตาตาม board "ก่อนเริ่มทำแบบทดสอบ — การทำที่ผ่านมา + ครั้งที่นับ" แถวก้อน 5 ใน design canvas
 *
 *   ‹ Python พื้นฐาน                                 ← กลับไปหน้าที่กดมา (บทเรียน / แท็บแบบทดสอบ)
 *   ┌ [▣] บทที่ 3 โครงสร้างควบคุมทิศทาง                                       ┐
 *   │     แบบทดสอบท้ายบทที่ 3 (h1)                                            │
 *   │     คำอธิบาย (Markdown)                                                 │
 *   ├ เวลาทำ 20 นาที │ คำถาม 6 ข้อ 10 คะแนน │ ทำได้ 3 ครั้ง เหลือ 1 │ เปิดให้ทำถึง … ┤  ← มือถือ 2 × 2
 *   │ ⓘ เหตุที่เริ่มทำไม่ได้ (ยังไม่เปิด / ทำครบแล้ว / ปิดแล้ว)                      │
 *   └──────────────────────────────────────────────────────────┘
 *   การทำที่ผ่านมา (AttemptHistory — ซ่อนถ้ายังไม่เคยทำ)
 *
 * - ปุ่ม "เริ่มทำครั้งที่ n" / "ทำต่อ" + ข้อความ "เมื่อกดเริ่ม นาฬิกาจะเดิน…" เพิ่มในขั้น 5.6 ข พร้อมหน้าทำแบบทดสอบ
 *   (กติกา "แสดงเฉพาะสิ่งที่ทำงานได้แล้ว" — ตอนนี้กดแล้วยังไม่มีหน้าไปต่อ)
 * - ผู้สอน / ผู้ดูแลระบบที่อยู่เดียวกันเห็นหน้าแก้แบบทดสอบ (CourseRoutes.QuizRoute สลับตามบทบาท)
 * - ไม่พบ / ไม่มีสิทธิ์ / ที่อยู่ย่อยของผู้สอน (/questions, /settings) → "ไม่พบแบบทดสอบ" (backend ตอบ 404 เหมือนกัน)
 */
import { useQuery } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useMatch, useParams } from 'react-router'
import { ApiError } from '../../../api/client'
import { fetchStudentModules } from '../../../api/content'
import { fetchStudentCourse } from '../../../api/courses'
import { errorMessage } from '../../../api/errors'
import { fetchStudentQuiz, type StudentQuizDetail } from '../../../api/studentQuizzes'
import { Button, Card, Markdown } from '../../../components/ui'
import { formatDateTime } from '../../../lib/datetime'
import { StateMessage } from '../courseBits'
import { studentCourseKey, studentModulesKey, studentQuizKey } from '../courseCache'
import { BackIcon, InfoIcon } from '../icons'
import { formatPoints } from '../quizzes/quizLabels'
import { AttemptHistory } from './AttemptHistory'
import { StudentQuizTile } from './studentQuizIcons'
import type { QuizIntroFrom } from './StudentQuizRow'

export default function StudentQuizPage() {
  const { t } = useTranslation()
  const params = useParams()
  const courseId = Number(params.courseId)
  const quizId = Number(params.quizId)
  // ที่อยู่ย่อยของผู้สอน (/questions, /settings) ไม่มีสำหรับผู้เรียน
  const rest = useMatch('/courses/:courseId/quizzes/:quizId/*')?.params['*'] ?? ''
  const valid =
    [courseId, quizId].every((id) => Number.isInteger(id) && id > 0) && rest.replace(/\/$/, '') === ''
  const from = (useLocation().state as { from?: QuizIntroFrom } | null)?.from

  const quizQuery = useQuery({
    queryKey: studentQuizKey(courseId, quizId),
    queryFn: () => fetchStudentQuiz(courseId, quizId),
    enabled: valid,
  })
  // ชื่อวิชา (ปุ่มกลับ) + วิชาปิดแล้วไหม — แคชชุดเดียวกับหน้ารายวิชา
  const courseQuery = useQuery({
    queryKey: studentCourseKey(courseId),
    queryFn: () => fetchStudentCourse(courseId),
    enabled: valid,
  })
  // ลำดับบท ("บทที่ 3") — แคชชุดเดียวกับหน้าบทเรียน
  const modulesQuery = useQuery({
    queryKey: studentModulesKey(courseId),
    queryFn: () => fetchStudentModules(courseId),
    enabled: valid,
  })

  const { data: quiz, error, isPending, refetch } = quizQuery
  const notFound = !valid || (error instanceof ApiError && error.status === 404)
  // กลับไปหน้าที่กดมา — เปิดจากที่อื่น (พิมพ์ที่อยู่ / รีเฟรชหลังล้างประวัติ) = แท็บแบบทดสอบ
  const backTo = from === 'lessons' ? `/courses/${courseId}` : `/courses/${courseId}/quizzes`

  return (
    <div className="flex flex-col gap-3.5 lg:gap-[18px]">
      <Link
        to={backTo}
        className={
          '-ml-1.5 inline-flex h-9 w-fit max-w-full items-center gap-1 rounded-control px-1.5 text-[14.5px] ' +
          'font-semibold text-brand no-underline hover:bg-track focus-visible:outline-2 focus-visible:outline-accent'
        }
      >
        <BackIcon />
        <span className="truncate">{courseQuery.data?.name ?? t('studentQuizzes.backFallback')}</span>
      </Link>

      {notFound ? (
        <Card>
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-display text-xl font-semibold text-ink">{t('quizzes.notFoundTitle')}</p>
              <p className="m-0 mt-1">{t('quizzes.notFoundBody')}</p>
            </div>
          </StateMessage>
        </Card>
      ) : isPending ? (
        <Card>
          <StateMessage>
            <p className="m-0" role="status">
              {t('quizzes.pageLoading')}
            </p>
          </StateMessage>
        </Card>
      ) : !quiz ? (
        <Card>
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-semibold text-ink">{t('quizzes.loadFailed')}</p>
              <p className="m-0">{errorMessage(error instanceof ApiError ? error.code : 'unknown')}</p>
            </div>
            <Button variant="secondary" onClick={() => void refetch()}>
              {t('quizzes.retry')}
            </Button>
          </StateMessage>
        </Card>
      ) : (
        <>
          <QuizIntro
            quiz={quiz}
            courseClosed={courseQuery.data?.is_closed ?? false}
            moduleNumber={moduleNumber(quiz, modulesQuery.data)}
          />
          {quiz.attempts.length > 0 && (
            <AttemptHistory attempts={quiz.attempts} totalPoints={quiz.total_points} />
          )}
        </>
      )}
    </div>
  )
}

/** ลำดับบทของแบบทดสอบในหน้าบทเรียน (1, 2, …) ; ไม่ผูกบท / บทที่ผู้เรียนมองไม่เห็น / ยังโหลดไม่เสร็จ = null */
function moduleNumber(quiz: StudentQuizDetail, modules: { id: number }[] | undefined): number | null {
  if (quiz.module === null || !modules) return null
  const index = modules.findIndex((module) => module.id === quiz.module)
  return index >= 0 ? index + 1 : null
}

type QuizIntroProps = { quiz: StudentQuizDetail; courseClosed: boolean; moduleNumber: number | null }

/** การ์ดหัว: ชื่อ + คำอธิบาย + ข้อมูล 4 ช่อง + เหตุที่เริ่มทำไม่ได้ */
function QuizIntro({ quiz, courseClosed, moduleNumber }: QuizIntroProps) {
  const { t } = useTranslation()
  const description = quiz.description.trim()
  const blocked = blockedReason(t, quiz, courseClosed)
  const notOpenYet = quiz.state === 'not_yet_open' && quiz.available_from !== null

  return (
    <section className="overflow-hidden rounded-card border border-line bg-surface">
      <div className="flex items-start gap-3.5 px-[18px] pt-5 pb-[18px] lg:gap-5 lg:px-8 lg:pt-7 lg:pb-[22px]">
        <StudentQuizTile filled={quiz.attempt_count > 0} large />
        <div className="min-w-0">
          {moduleNumber !== null && (
            <p className="m-0 text-[13.5px] text-ink-muted">
              {t('studentQuizzes.moduleEyebrow', { number: moduleNumber, title: quiz.module_title ?? '' })}
            </p>
          )}
          <h1 className="m-0 mt-0.5 font-display text-2xl leading-[1.35] font-semibold break-words lg:text-[30px]">
            {quiz.title}
          </h1>
          {description && (
            // หัวข้อในคำอธิบายเริ่มที่ h2 (อยู่ใต้ชื่อแบบทดสอบ h1)
            <Markdown text={description} headingLevel={2} className="mt-2.5 max-w-[680px] lg:text-[15.5px]" />
          )}
        </div>
      </div>

      <dl className="m-0 grid grid-cols-2 border-y border-line-soft lg:grid-cols-4">
        <Fact label={t('studentQuizzes.factTime')}>
          {quiz.time_limit_minutes === null
            ? t('quizzes.noTimeLimit')
            : t('studentQuizzes.minutes', { count: quiz.time_limit_minutes })}
        </Fact>
        <Fact
          label={t('studentQuizzes.factQuestions')}
          note={t('studentQuizzes.points', { points: formatPoints(quiz.total_points) })}
        >
          {t('quizzes.questionsOnly', { count: quiz.question_count })}
        </Fact>
        <Fact
          label={t('studentQuizzes.factAttempts')}
          note={
            // ใช้ครบแล้ว (เหลือ 0) ไม่ขึ้น "เหลือ 0 ครั้ง" — ข้อความใต้ข้อมูลบอกไว้แล้วว่าทำครบ
            quiz.attempts_left === null || quiz.attempts_left === 0
              ? null
              : t('studentQuizzes.attemptsLeft', { count: quiz.attempts_left })
          }
        >
          {quiz.max_attempts === null
            ? t('studentQuizzes.unlimited')
            : t('studentQuizzes.times', { count: quiz.max_attempts })}
        </Fact>
        <Fact label={t(notOpenYet ? 'studentQuizzes.factOpensAt' : 'studentQuizzes.factUntil')} small>
          {notOpenYet && quiz.available_from
            ? formatDateTime(quiz.available_from)
            : quiz.available_until
              ? formatDateTime(quiz.available_until)
              : t('studentQuizzes.noDeadline')}
        </Fact>
      </dl>

      {blocked && (
        <div className="px-[18px] pt-4 pb-5 lg:px-8 lg:pt-[22px] lg:pb-[26px]">
          <p className="m-0 flex items-start gap-2.5 rounded-[10px] bg-canvas px-3.5 py-3 text-sm leading-[1.55]">
            <span className="mt-0.5 flex text-ink-muted">
              <InfoIcon />
            </span>
            {blocked}
          </p>
        </div>
      )}
    </section>
  )
}

/**
 * เหตุที่เริ่มทำไม่ได้ (บอกแทนปุ่มเริ่ม) ; เริ่มได้ / มีการทำค้าง = null
 * กลุ่มมาจาก backend (state) — หน้าเว็บไม่คิดเวลาเอง (นาฬิกาเครื่องผู้เรียนอาจเพี้ยน)
 */
function blockedReason(t: TFunction, quiz: StudentQuizDetail, courseClosed: boolean): string | null {
  switch (quiz.state) {
    case 'not_yet_open':
      return quiz.available_from
        ? t('studentQuizzes.blockedNotOpen', { date: formatDateTime(quiz.available_from) })
        : t('errors.quiz_not_open')
    case 'done':
      return t('studentQuizzes.blockedDone', { count: quiz.attempt_count })
    case 'closed':
      return t(courseClosed ? 'studentQuizzes.blockedCourseClosed' : 'studentQuizzes.blockedClosed')
    default:
      return null
  }
}

type FactProps = { label: string; children: ReactNode; note?: string | null; small?: boolean }

/** ข้อมูล 1 ช่อง (.facts ใน board): ป้ายเล็ก + ค่าตัวใหญ่ (+ ข้อความเล็กต่อท้าย) ; small = ค่ายาว (วันเวลา) */
function Fact({ label, children, note, small = false }: FactProps) {
  return (
    <div
      className={
        'flex min-w-0 flex-col gap-0.5 border-line-soft px-[18px] py-3.5 lg:px-5 lg:py-4 ' +
        // เส้นคั่น: มือถือ 2 × 2 (คอลัมน์ขวามีเส้นซ้าย แถวล่างมีเส้นบน) ; จอใหญ่ 4 ช่องเรียง (มีเส้นซ้ายทุกช่องยกเว้นช่องแรก)
        'even:border-l max-lg:nth-[n+3]:border-t lg:not-first:border-l'
      }
    >
      <dt className="text-[13.5px] text-ink-muted">{label}</dt>
      <dd
        className={
          'm-0 font-display leading-[1.35] font-semibold ' +
          (small ? 'text-base lg:text-[19px]' : 'text-lg lg:text-[21px]')
        }
      >
        {children}
        {note && <small className="ml-1.5 font-sans text-[13.5px] font-medium text-ink-muted">{note}</small>}
      </dd>
    </div>
  )
}
