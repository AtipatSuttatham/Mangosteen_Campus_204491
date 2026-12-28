/**
 * หน้าแบบทดสอบ 1 ชุดของผู้สอน /courses/:courseId/quizzes/:quizId (UC-10 — ขั้น 5.5 ก1)
 * หน้าตาตาม board "ตั้งค่าแบบทดสอบ" แถวก้อน 5 ใน design canvas
 *
 *   ‹ Python พื้นฐาน                                   ← กลับแท็บแบบทดสอบของวิชา
 *   ┌ [▣] ชื่อแบบทดสอบ [ร่าง (ผู้เรียนยังไม่เห็น)]          [เผยแพร่] ┐
 *   │     ชื่อบท  6 ข้อ 10 คะแนน   จับเวลา 20 นาที   ทำได้ 3 ครั้ง     │
 *   │                          ⚠ เพิ่มคำถามอย่างน้อย 1 ข้อก่อนเผยแพร่ │  ← เฉพาะร่างที่ยังเผยแพร่ไม่ได้
 *   │ คำถาม (6)  ตั้งค่า  ผลการทำ (38)                              │  ← แท็บย่อย
 *   └────────────────────────────────────────────────────┘
 *   ✓ แถบข้อความหลังเผยแพร่ / ยกเลิก
 *   <แท็บย่อย>                              ← QuizQuestionsTab / QuizSettingsTab / ResultsTab ตรง <Outlet />
 *
 * - ไม่อยู่ใต้หน้ารายวิชา (ไม่มีหัวรายวิชา — board ใช้ปุ่มกลับชื่อวิชาแทน) ; ข้อมูลวิชามาจากแคชชุดเดียวกับหน้ารายวิชา
 * - แท็บย่อยแสดงเฉพาะที่ทำงานได้แล้ว (กติกา "เมนูแสดงเฉพาะสิ่งที่ทำงานได้"): "คำถาม" (ก2 — แท็บแรก + หน้าเริ่มต้น)
 *   / "ตั้งค่า" (ก1) / "ผลการทำ" (ขั้น 5.7 ข — ตัวเลขในแท็บ = จำนวนผู้เรียนที่ส่งแล้ว ตาม board C5QuizAttemptsMobile ;
 *   ขอผลหน้าแรกด้วยคำขอเดียวกับแท็บผลการทำ (ชื่อแคชเดียวกัน) จึงไม่โหลดซ้ำตอนเปิดแท็บ)
 * - ร่างที่ยังไม่มีคำถาม / คะแนนรวมเป็น 0: ข้อความแดงใต้ปุ่มเผยแพร่บอกก่อนกด (board "ยังไม่มีคำถาม") —
 *   ปุ่มยังกดได้ (backend ตอบ quiz_has_no_questions / quiz_no_points แล้วแถบแดงบอกซ้ำ) เพื่อไม่ให้ปุ่มดูเสีย
 * - กดเผยแพร่ทั้งที่แท็บย่อยยังแก้ค้าง → ถามก่อน (กลับไปบันทึก / ทิ้งการแก้ไขและเผยแพร่ — ผู้ใช้เลือก 2026-12-27)
 *   เพราะเดิมเผยแพร่ฉบับเก่าออกไปเงียบ ๆ และเมื่อมีผู้เรียนเริ่มทำแล้วจะแก้เวลา / คำถามไม่ได้อีก ;
 *   กำลังส่งไฟล์ประกอบโจทย์ → ให้รอหรือหยุดก่อน ; ยกเลิกเผยแพร่ไม่ถาม (ค่าที่แก้ค้างยังอยู่)
 * - ผู้ดูแลระบบ: แถบส้ม "กำลังจัดการแทนผู้สอน" + ดูอย่างเดียว ; วิชาที่ปิดแล้ว: ดูอย่างเดียว (backend ตรวจซ้ำ)
 * - ไม่พบวิชา / แบบทดสอบ / ไม่มีสิทธิ์ → backend ตอบ 404 เหมือนกัน → "ไม่พบแบบทดสอบ"
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, useId, useState } from 'react'
import { PageLoading } from '../../../components/layout/PageLoading'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useParams } from 'react-router'
import { useAuth } from '../../../auth/AuthContext'
import { ApiError } from '../../../api/client'
import { fetchModules } from '../../../api/content'
import { fetchCourse } from '../../../api/courses'
import { errorMessage } from '../../../api/errors'
import { fetchQuizResults } from '../../../api/quizResults'
import { fetchQuiz, runQuizAction, type QuizDetail } from '../../../api/quizzes'
import { Button, Card, ConfirmDialog, StatusBadge } from '../../../components/ui'
import { parseCourseId } from '../../../lib/courseId'
import { CountPill, ManagingBanner, Notice, StateMessage, type NoticeValue } from '../courseBits'
import { tabClass } from '../tabClass'
import { courseKey, modulesKey, quizKey, quizResultsKey, refreshQuizzes } from '../courseCache'
import { BackIcon, WarnIcon } from '../icons'
import { apiMessage } from '../settings/useSettingsActions'
import { DraftIcon, PublishedIcon, QuizTile } from './quizIcons'
import { attemptsLabel, MIN_TOTAL_POINTS, moduleLabel, sizeLabel, timeLabel } from './quizLabels'
import type { QuizPageContext, UnsavedWork } from './useQuizPage'

export default function QuizPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const params = useParams()
  const courseId = parseCourseId(params.courseId) ?? ''
  const quizId = Number(params.quizId)
  const validIds = courseId !== '' && Number.isInteger(quizId) && quizId > 0
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState<NoticeValue | null>(null)
  const [running, setRunning] = useState(false)
  // งานค้างของแท็บที่เปิดอยู่ (แท็บแจ้งผ่าน useReportUnsaved)
  const [unsaved, reportUnsaved] = useState<UnsavedWork>(null)
  // หน้าต่างถามก่อนเผยแพร่ที่เปิดอยู่ (ค้างที่แท็บไหน)
  const [askPublish, setAskPublish] = useState<'settings' | 'question' | null>(null)
  // เปลี่ยนเลขนี้ = สร้างแท็บย่อยใหม่จากข้อมูลที่บันทึกไว้ (ทิ้งการแก้ไขค้าง)
  const [tabRound, setTabRound] = useState(0)

  const courseQuery = useQuery({
    queryKey: courseKey(courseId),
    queryFn: () => fetchCourse(courseId),
    enabled: validIds,
  })
  const quizQuery = useQuery({
    queryKey: quizKey(courseId, quizId),
    queryFn: () => fetchQuiz(courseId, quizId),
    enabled: validIds,
  })
  const { data: modules } = useQuery({
    queryKey: modulesKey(courseId),
    queryFn: () => fetchModules(courseId),
    enabled: validIds,
  })

  // ตัวเลขของแท็บ "ผลการทำ" — ค่าตัวกรองเริ่มต้นต้องตรงกับ useResultFilters (ทั้งหมด / ไม่ค้น / หน้า 1)
  // ให้ชื่อแคชตรงกับคำขอของแท็บผลการทำตอนเปิดแบบไม่มีตัวกรอง
  const { data: results } = useQuery({
    queryKey: [...quizResultsKey(courseId, quizId), { filter: 'all', search: '', page: 1 }],
    queryFn: () => fetchQuizResults(courseId, quizId, { filter: 'all', search: '', page: 1 }),
    enabled: validIds,
  })

  const course = courseQuery.data
  const quiz = quizQuery.data
  const failed = courseQuery.error ?? quizQuery.error
  const notFound = !validIds || (failed instanceof ApiError && failed.status === 404)
  const isPending = validIds && (courseQuery.isPending || quizQuery.isPending)
  const readOnly = isAdmin || !!course?.is_closed

  /** กดปุ่มเผยแพร่ / ยกเลิกเผยแพร่: จะเผยแพร่แต่ยังมีงานค้าง → ถามก่อน */
  function requestToggle(current: QuizDetail) {
    const work = current.is_published ? null : unsaved
    if (work === 'upload') setNotice({ tone: 'bad', text: t('quizzes.publishUploading') })
    else if (work) setAskPublish(work)
    else void togglePublish(current)
  }

  /** ทิ้งการแก้ไขและเผยแพร่ — ทิ้งหลังเผยแพร่สำเร็จเท่านั้น ถ้าไม่สำเร็จสิ่งที่พิมพ์ไว้ต้องยังอยู่ */
  async function discardAndPublish(current: QuizDetail) {
    const published = await togglePublish(current)
    setAskPublish(null)
    if (published) setTabRound((round) => round + 1)
  }

  /** เผยแพร่ / ยกเลิกเผยแพร่ (คืนว่าสำเร็จไหม): ใช้ข้อมูลล่าสุดที่ backend ส่งกลับ + ให้แท็บแบบทดสอบโหลดใหม่ ; ไม่สำเร็จ = แถบแดงบอกเหตุผล */
  async function togglePublish(current: QuizDetail): Promise<boolean> {
    if (running) return false
    setRunning(true)
    setNotice(null)
    try {
      const updated = await runQuizAction(courseId, quizId, current.is_published ? 'unpublish' : 'publish')
      queryClient.setQueryData(quizKey(courseId, quizId), updated)
      setNotice({
        tone: 'ok',
        text: updated.is_published ? t('quizzes.publishedNotice') : t('quizzes.unpublishedNotice'),
      })
      return true
    } catch (caught) {
      setNotice({ tone: 'bad', text: t('quizzes.actionFailed', { reason: apiMessage(caught) }) })
      return false
    } finally {
      await refreshQuizzes(queryClient, courseId, quizId)
      setRunning(false)
    }
  }

  // บอกก่อนกดเผยแพร่ว่ายังเผยแพร่ไม่ได้เพราะอะไร (เงื่อนไขเดียวกับ backend assessments/services.py)
  const publishHintId = useId()
  const publishHint =
    !quiz || quiz.is_published
      ? null
      : quiz.question_count === 0
        ? t('quizzes.needQuestions')
        : Number(quiz.total_points) < MIN_TOTAL_POINTS
          ? t('quizzes.needPoints')
          : null

  const context: QuizPageContext | null =
    course && quiz ? { course, quiz, modules: modules ?? [], readOnly, isAdmin, reportUnsaved } : null

  return (
    <div className="flex flex-col gap-3.5 lg:gap-[18px]">
      {isAdmin && !notFound && (isPending || context) && (
        <ManagingBanner>{t('coursePage.managingBanner')}</ManagingBanner>
      )}
      <Link
        to={validIds ? `/courses/${courseId}/quizzes` : '/courses'}
        className={
          '-ml-1.5 inline-flex h-9 w-fit items-center gap-1 rounded-control px-1.5 text-[14.5px] font-semibold ' +
          'text-brand no-underline hover:bg-track focus-visible:outline-2 focus-visible:outline-accent'
        }
      >
        <BackIcon />
        {course?.name ?? t('coursePage.back')}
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
      ) : !context ? (
        <Card>
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-semibold text-ink">{t('quizzes.loadFailed')}</p>
              <p className="m-0">{errorMessage(failed instanceof ApiError ? failed.code : 'unknown')}</p>
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                void courseQuery.refetch()
                void quizQuery.refetch()
              }}
            >
              {t('quizzes.retry')}
            </Button>
          </StateMessage>
        </Card>
      ) : (
        <>
          <section className="overflow-hidden rounded-card border border-line bg-surface">
            <div className="flex flex-col gap-3.5 px-4 pt-4 lg:flex-row lg:items-start lg:gap-[18px] lg:px-7 lg:pt-6">
              <div className="flex min-w-0 grow items-start gap-3.5 lg:gap-[18px]">
                <span className="max-lg:hidden">
                  <QuizTile published={context.quiz.is_published} large />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h1 className="m-0 font-display text-[22px] leading-[1.35] font-semibold lg:text-[26px]">
                      {context.quiz.title}
                    </h1>
                    {context.quiz.is_published ? (
                      <StatusBadge tone="ok" size="sm" icon={<PublishedIcon />}>
                        {t('quizzes.published')}
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="mute" size="sm" icon={<DraftIcon />}>
                        {t('quizzes.draftLong')}
                      </StatusBadge>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-ink-muted lg:text-[14.5px]">
                    <span className="wrap-anywhere">{moduleLabel(t, context.quiz, modules)}</span>
                    <span>{sizeLabel(t, context.quiz)}</span>
                    <span>{timeLabel(t, context.quiz)}</span>
                    <span>{attemptsLabel(t, context.quiz)}</span>
                  </div>
                </div>
              </div>
              {!readOnly && (
                <div className="flex flex-col gap-1.5 lg:shrink-0 lg:items-end">
                  <Button
                    variant={context.quiz.is_published ? 'secondary' : 'primary'}
                    className="max-lg:w-full"
                    disabled={running}
                    aria-describedby={publishHint ? publishHintId : undefined}
                    onClick={() => requestToggle(context.quiz)}
                  >
                    {running
                      ? context.quiz.is_published
                        ? t('quizzes.unpublishing')
                        : t('quizzes.publishing')
                      : context.quiz.is_published
                        ? t('quizzes.unpublish')
                        : t('quizzes.publish')}
                  </Button>
                  {publishHint && (
                    <p
                      id={publishHintId}
                      className="m-0 flex items-center gap-1.5 text-[13.5px] font-semibold text-danger"
                    >
                      <WarnIcon />
                      {publishHint}
                    </p>
                  )}
                </div>
              )}
            </div>
            <nav
              aria-label={t('quizzes.tabsLabel')}
              className="mt-3 flex gap-5 overflow-x-auto border-t border-line-soft px-4 lg:mt-4 lg:gap-7 lg:px-7"
            >
              <NavLink to="questions" className={tabClass}>
                {t('quizzes.tabQuestions')}
                <CountPill>{context.quiz.question_count.toLocaleString('th-TH')}</CountPill>
              </NavLink>
              <NavLink to="settings" className={tabClass}>
                {t('quizzes.tabSettings')}
              </NavLink>
              <NavLink to="results" className={tabClass}>
                {t('quizResults.tab')}
                {results && <CountPill>{results.summary.done.toLocaleString('th-TH')}</CountPill>}
              </NavLink>
            </nav>
          </section>
          {notice && <Notice notice={notice} />}
          {/* key = รหัสแบบทดสอบ: เปลี่ยนชุดโดยตรง (ย้อนกลับ / พิมพ์ที่อยู่) → ฟอร์มในแท็บถูกสร้างใหม่ ค่าที่แก้ค้างไม่ติดไปชุดอื่น ; tabRound = ทิ้งการแก้ไขหลังเผยแพร่ */}
          {/* แท็บโหลดแยกไฟล์ (ขั้น D.2 ช) — ระหว่างรอ หัว + แถบแท็บยังอยู่ แสดงตัวโหลดใต้แท็บ (งญ1) */}
          <Suspense fallback={<PageLoading />}>
            <Outlet key={`${context.quiz.id}-${tabRound}`} context={context} />
          </Suspense>
          {askPublish && (
            <ConfirmDialog
              title={t('quizzes.publishUnsavedTitle')}
              description={[
                t(
                  askPublish === 'settings'
                    ? 'quizzes.publishUnsavedSettings'
                    : 'quizzes.publishUnsavedQuestion',
                ),
              ]}
              cancelLabel={t('quizzes.publishUnsavedStay')}
              confirmLabel={t('quizzes.publishUnsavedConfirm')}
              pendingLabel={t('quizzes.publishing')}
              pending={running}
              onConfirm={() => void discardAndPublish(context.quiz)}
              onCancel={() => setAskPublish(null)}
            />
          )}
        </>
      )}
    </div>
  )
}
