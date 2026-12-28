/**
 * หน้างาน 1 ชิ้นของผู้สอน /courses/:courseId/assignments/:assignmentId (UC-11 — ขั้น 6.4)
 * หน้าตาตาม board "แก้ไขงาน คะแนนเต็มล็อก" แถวก้อน 6
 *
 *   ‹ งานทั้งหมดของ Python พื้นฐาน
 *   ┌ [▣] ชื่องาน [เผยแพร่แล้ว]                      [ยกเลิกเผยแพร่] ┐
 *   │     ชื่อบท  10 คะแนน  กำหนดส่ง 27 พ.ย. 2569 23:59  รับส่งช้า   │
 *   │ งานที่ส่ง (38) │ โจทย์และการตั้งค่า                                  │  ← แท็บย่อย (ขั้น 6.6 ข)
 *   └──────────────────────────────────────────────────┘
 *   <Outlet>  แท็บเริ่มต้น (ที่อยู่เดิม) = โจทย์และการตั้งค่า (AssignmentSettingsTab) ; /submissions = งานที่ส่ง
 *
 * - แท็บเริ่มต้นเป็น "โจทย์และการตั้งค่า" (ไม่ใช่งานที่ส่ง ตามลำดับใน board) เพราะลิงก์ "แก้ไข" ของแท็บงานชี้ที่อยู่นี้มาตั้งแต่
 *   ขั้น 6.4 ; ปุ่ม "ตรวจงาน" ชี้ไป /submissions โดยตรง
 * - มือถือที่เปิดงานของผู้เรียน 1 คน: ซ่อนปุ่มกลับ + หัวงาน + แท็บ (board C6GradingMobile มีแค่ "‹ งานที่ส่ง" + ชื่อผู้เรียน)
 * - งานร่างไม่มีปุ่มเผยแพร่ที่หัว: ใช้ "บันทึกและเผยแพร่" ท้ายฟอร์ม กันเผยแพร่ฉบับเก่าทั้งที่แก้ค้างอยู่ในฟอร์ม
 * - ผู้ดูแลระบบ / วิชาที่ปิดแล้ว: ดูอย่างเดียว ; ไม่พบ / ไม่มีสิทธิ์ = "ไม่พบงาน" เหมือนกัน
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, useParams } from 'react-router'
import { fetchAssignment, runAssignmentAction } from '../../../api/assignments'
import { ApiError } from '../../../api/client'
import { fetchModules } from '../../../api/content'
import { fetchCourse } from '../../../api/courses'
import { fetchRoster } from '../../../api/grading'
import { useAuth } from '../../../auth/AuthContext'
import { Button, StatusBadge } from '../../../components/ui'
import { parseCourseId } from '../../../lib/courseId'
import { formatDateTime } from '../../../lib/datetime'
import { PageLoading } from '../../../components/layout/PageLoading'
import { CountPill, Notice, type NoticeValue } from '../courseBits'
import { assignmentKey, courseKey, gradingRosterKey, modulesKey, refreshAssignments } from '../courseCache'
import { LINK_FRESH_MS } from '../lesson/useFreshLinks'
import { DraftIcon, PublishedIcon } from '../quizzes/quizIcons'
import { apiMessage } from '../settings/useSettingsActions'
import { tabClass } from '../tabClass'
import type { AssignmentPageContext } from './assignmentPageContext'
import { AssignmentPageShell } from './AssignmentPageShell'
import { AssignmentIcon } from './assignmentIcons'
import { lateLabel, moduleLabel, scoreLabel } from './assignmentLabels'

export default function AssignmentPage() {
  const { t } = useTranslation()
  const isAdmin = useAuth().user?.role === 'admin'
  const queryClient = useQueryClient()
  const params = useParams()
  const courseId = parseCourseId(params.courseId) ?? ''
  const assignmentId = Number(params.assignmentId)
  const enabled = courseId !== '' && Number.isInteger(assignmentId) && assignmentId > 0
  const [notice, setNotice] = useState<NoticeValue | null>(null)
  const [running, setRunning] = useState(false)

  const courseQuery = useQuery({
    queryKey: courseKey(courseId),
    queryFn: () => fetchCourse(courseId),
    enabled,
  })
  const assignmentQuery = useQuery({
    queryKey: assignmentKey(courseId, assignmentId),
    queryFn: () => fetchAssignment(courseId, assignmentId),
    enabled,
    // ลิงก์ไฟล์โจทย์หมดอายุใน ~1 ชั่วโมงตอน deploy — ขอใหม่ก่อนหมดอายุ (ฟอร์มเก็บค่าที่กรอกเอง จึงไม่ถูกทับ)
    refetchInterval: LINK_FRESH_MS,
    refetchIntervalInBackground: true,
  })
  const modulesQuery = useQuery({
    queryKey: modulesKey(courseId),
    queryFn: () => fetchModules(courseId),
    enabled,
  })
  // รายชื่อ + สถานะการส่ง (ขั้น 6.6 ข) — เลขบนแท็บ "งานที่ส่ง" + เนื้อหาแท็บนั้น ; ไม่รอข้อมูลนี้ก่อนแสดงหน้า
  const rosterQuery = useQuery({
    queryKey: gradingRosterKey(courseId, assignmentId),
    queryFn: () => fetchRoster(courseId, assignmentId),
    enabled,
  })
  // มือถือที่เปิดงานของผู้เรียน 1 คน → ซ่อนส่วนหัวของหน้า (board C6GradingMobile)
  const onStudent = params.studentId !== undefined

  const course = courseQuery.data
  const assignment = assignmentQuery.data
  const failed = courseQuery.error ?? assignmentQuery.error
  const notFound = !enabled || (failed instanceof ApiError && failed.status === 404)
  const loading = courseQuery.isPending || assignmentQuery.isPending || modulesQuery.isPending
  const readOnly = isAdmin || !!course?.is_closed

  async function unpublish() {
    if (running) return
    setRunning(true)
    setNotice(null)
    try {
      await runAssignmentAction(courseId, assignmentId, 'unpublish')
      setNotice({ tone: 'ok', text: t('assignments.unpublishedNotice') })
    } catch (caught) {
      setNotice({ tone: 'bad', text: t('assignments.actionFailed', { reason: apiMessage(caught) }) })
    } finally {
      await refreshAssignments(queryClient, courseId)
      setRunning(false)
    }
  }

  const late = assignment ? lateLabel(t, assignment) : null
  const summary = rosterQuery.data?.summary
  const submittedCount = summary ? summary.all - summary.not_submitted : null
  const context: AssignmentPageContext | null =
    course && assignment
      ? {
          courseId,
          course,
          assignment,
          modules: modulesQuery.data ?? [],
          readOnly,
          isAdmin,
          rosterQuery,
        }
      : null

  return (
    <AssignmentPageShell
      courseId={courseId}
      course={course}
      isAdmin={isAdmin}
      hideTopOnMobile={onStudent}
      state={notFound ? 'notFound' : loading ? 'loading' : course && assignment ? 'ready' : 'failed'}
      error={failed}
      onRetry={() => {
        void courseQuery.refetch()
        void assignmentQuery.refetch()
      }}
    >
      {context && course && assignment && (
        <>
          <section
            className={`overflow-hidden rounded-card border border-line bg-surface ${onStudent ? 'max-lg:hidden' : ''}`}
          >
            <div className="flex flex-col gap-3.5 p-4 pb-0 lg:flex-row lg:items-center lg:gap-[18px] lg:px-7 lg:pt-[22px]">
              <div className="flex min-w-0 grow items-start gap-[18px]">
                <span
                  aria-hidden="true"
                  className="flex size-[52px] shrink-0 items-center justify-center rounded-[12px] bg-brand text-surface max-lg:hidden"
                >
                  <AssignmentIcon />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h1 className="m-0 font-display text-[22px] leading-[1.35] font-semibold wrap-anywhere lg:text-[26px]">
                      {assignment.title}
                    </h1>
                    {assignment.is_published ? (
                      <StatusBadge tone="ok" size="sm" icon={<PublishedIcon />}>
                        {t('assignments.published')}
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="mute" size="sm" icon={<DraftIcon />}>
                        {t('assignments.draftLong')}
                      </StatusBadge>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-ink-muted lg:text-[14.5px]">
                    <span className="wrap-anywhere">{moduleLabel(t, assignment, modulesQuery.data)}</span>
                    <span>{scoreLabel(t, assignment)}</span>
                    <span>
                      {assignment.due_at === null
                        ? t('assignments.noDue')
                        : t('assignments.dueFull', { date: formatDateTime(assignment.due_at) })}
                    </span>
                    {late && <span>{late}</span>}
                    {summary && submittedCount !== null && (
                      // ตาม board มือถือ (C6GradingListMobile) — จอใหญ่เห็นตัวเลขบนแท็บ + ปุ่มกรองอยู่แล้ว
                      <span className="lg:hidden">
                        {t('grading.submittedOf', { count: submittedCount, total: summary.all })}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {!readOnly && assignment.is_published && (
                <Button
                  variant="secondary"
                  className="shrink-0 max-lg:w-full"
                  disabled={running}
                  onClick={() => void unpublish()}
                >
                  {running ? t('assignments.unpublishing') : t('assignments.unpublish')}
                </Button>
              )}
            </div>
            <nav
              aria-label={t('grading.tabsLabel')}
              className="mt-3 flex gap-6 overflow-x-auto border-t border-line-soft px-4 lg:mt-4 lg:gap-7 lg:px-7"
            >
              <NavLink to="submissions" className={tabClass}>
                {t('grading.tabSubmissions')}
                {submittedCount !== null && <CountPill>{submittedCount.toLocaleString('th-TH')}</CountPill>}
              </NavLink>
              {/* end: แท็บนี้เป็นที่อยู่ของหน้าเอง — ไม่ให้ขึ้นว่าเลือกอยู่ตอนเปิด /submissions */}
              <NavLink to="." end className={tabClass}>
                {t('grading.tabSettings')}
              </NavLink>
            </nav>
          </section>
          {notice && <Notice notice={notice} />}
          {/* แท็บโหลดแยกไฟล์ — ระหว่างรอ หัว + แถบแท็บยังอยู่ แสดงตัวโหลดใต้แท็บ (งญ1) */}
          <Suspense fallback={<PageLoading />}>
            <Outlet context={context} />
          </Suspense>
        </>
      )}
    </AssignmentPageShell>
  )
}
