/**
 * หน้าส่งงานของผู้เรียน /courses/:courseId/assignments/:assignmentId (ขั้น 6.5 ข — UC-17)
 * หน้าตาตาม board แถวก้อน 6: C6SubmitMobile, C6SubmitRejected, C6SubmitSending, C6Submitted, C6LateConfirm,
 * C6SubmitClosed, C6Graded, C6GradedMobile
 *
 *   ‹ งานทั้งหมดของ Python พื้นฐาน       (กดมาจากท้ายบทเรียน = ‹ Python พื้นฐาน กลับไปหน้าบทเรียน — ขั้น 6.19)
 *   ┌ ชื่องาน (h1) / ชื่อบท ───────────────┐ ┌ กล่องข้าง (จอใหญ่) ┐
 *   │ โจทย์ (Markdown) + ไฟล์โจทย์                   │ │ สถานะ / กำหนดส่ง /  │
 *   │ ─────────────────────────────────           │ │ คะแนนเต็ม / กติกา   │
 *   │ ฟอร์มส่งงาน | งานที่ส่งแล้ว | ปิดรับแล้ว         │ └──────────────────┘
 *   └──────────────────────────────────────────┘
 *   ตรวจแล้ว: กล่องคะแนน + งานที่ส่ง ขึ้นก่อน แล้วโจทย์ไว้ท้าย (ตาม board C6Graded — สิ่งที่ผู้เรียนมาดูคือคะแนน)
 *   มือถือ: ไม่มีกล่องข้าง — ข้อมูลกำหนดส่งอยู่ในการ์ดโจทย์ ; การ์ดโจทย์ / การ์ดส่งงานแยกกัน (board C6SubmitMobile)
 *
 * - ผู้สอน / ผู้ดูแลระบบที่อยู่เดียวกันเห็นหน้าแก้งาน (CourseRoutes.AssignmentRoute สลับตามบทบาท)
 * - ไม่พบ / ไม่มีสิทธิ์ / งานร่าง → "ไม่พบงาน" (backend ตอบ 404 เหมือนกัน)
 * - ลิงก์ไฟล์หมดอายุใน ~1 ชั่วโมงตอน deploy → ขอข้อมูลใหม่ก่อนหมดอายุ (ฟอร์มเก็บไฟล์ที่เลือกเอง จึงไม่ถูกทับ)
 * - เลือกไฟล์ค้าง / กำลังส่ง → ถามก่อนออกจากหน้า (useLeaveGuard)
 */
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useParams } from 'react-router'
import { ApiError } from '../../../api/client'
import { fetchStudentModules } from '../../../api/content'
import { fetchStudentCourse } from '../../../api/courses'
import { errorMessage } from '../../../api/errors'
import { fetchStudentAssignment, type StudentAssignment } from '../../../api/studentAssignments'
import { Button, Card, ConfirmDialog, Markdown } from '../../../components/ui'
import { parseCourseId } from '../../../lib/courseId'
import { useLeaveGuard } from '../../../lib/useLeaveGuard'
import { StateMessage } from '../courseBits'
import { studentAssignmentKey, studentCourseKey, studentModulesKey } from '../courseCache'
import { BackIcon } from '../icons'
import { LINK_FRESH_MS } from '../lesson/useFreshLinks'
import { AssignmentSide, MobileDue, MobileStatus, MobileTerms } from './AssignmentFacts'
import { DownloadRow } from './FileRows'
import { LateSubmitDialog } from './LateSubmitDialog'
import type { AssignmentFrom } from './StudentAssignmentRow'
import { SubmissionForm } from './SubmissionForm'
import { ClosedNotice, GradeSummary, SubmittedWork } from './SubmittedWork'
import { studentModuleText } from './studentAssignmentLabels'
import { useNow } from './useNow'
import { useSubmission } from './useSubmission'

export default function StudentAssignmentPage() {
  const { t } = useTranslation()
  const params = useParams()
  const courseId = parseCourseId(params.courseId) ?? ''
  const assignmentId = Number(params.assignmentId)
  const valid = courseId !== '' && Number.isInteger(assignmentId) && assignmentId > 0

  // กดมาจากท้ายบทเรียน → ปุ่มกลับพากลับบทเรียน ; เปิดตรง ๆ / จากแท็บงาน → แท็บงาน
  const locationState = useLocation().state as { from?: AssignmentFrom } | null
  const fromLessons = locationState?.from === 'lessons'

  const assignmentQuery = useQuery({
    queryKey: studentAssignmentKey(courseId, assignmentId),
    queryFn: () => fetchStudentAssignment(courseId, assignmentId),
    enabled: valid,
    refetchInterval: LINK_FRESH_MS,
    refetchIntervalInBackground: true,
  })
  // ชื่อวิชา (ปุ่มกลับ) — แคชชุดเดียวกับหน้ารายวิชา
  const courseQuery = useQuery({
    queryKey: studentCourseKey(courseId),
    queryFn: () => fetchStudentCourse(courseId),
    enabled: valid,
  })
  // ลำดับบท ("บทที่ 4") — แคชชุดเดียวกับหน้าบทเรียน
  const modulesQuery = useQuery({
    queryKey: studentModulesKey(courseId),
    queryFn: () => fetchStudentModules(courseId),
    enabled: valid,
  })

  const { data: assignment, error, isPending, refetch } = assignmentQuery
  const notFound = !valid || (error instanceof ApiError && error.status === 404)
  const courseName = courseQuery.data?.name

  return (
    <div className="flex flex-col gap-3.5 lg:gap-[18px]">
      <Link
        to={!valid ? '/courses' : fromLessons ? `/courses/${courseId}` : `/courses/${courseId}/assignments`}
        className={
          '-ml-1.5 inline-flex min-h-11 w-fit max-w-full items-center gap-1 rounded-control px-1.5 text-[14.5px] ' +
          'font-semibold text-brand no-underline hover:bg-track focus-visible:outline-2 focus-visible:outline-accent'
        }
      >
        <BackIcon />
        {fromLessons ? (
          <span className="truncate">{courseName ?? t('studentQuizzes.backFallback')}</span>
        ) : (
          <span className="truncate">
            <span className="max-lg:hidden">
              {courseName ? t('assignments.backTo', { course: courseName }) : t('assignments.back')}
            </span>
            {/* มือถือ: "งานทั้งหมด" สั้น ๆ ตาม board C6SubmitMobile */}
            <span className="lg:hidden">{t('assignments.back')}</span>
          </span>
        )}
      </Link>

      {notFound ? (
        <Card>
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-display text-xl font-semibold text-ink">
                {t('assignments.notFoundTitle')}
              </p>
              <p className="m-0 mt-1">{t('studentAssignments.notFoundBody')}</p>
            </div>
          </StateMessage>
        </Card>
      ) : isPending ? (
        <Card>
          <StateMessage>
            <p className="m-0" role="status">
              {t('assignments.loading')}
            </p>
          </StateMessage>
        </Card>
      ) : !assignment ? (
        <Card>
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-semibold text-ink">{t('assignments.loadFailed')}</p>
              <p className="m-0">{errorMessage(error instanceof ApiError ? error.code : 'unknown')}</p>
            </div>
            <Button variant="secondary" onClick={() => void refetch()}>
              {t('assignments.retry')}
            </Button>
          </StateMessage>
        </Card>
      ) : (
        // key = รหัสงาน: เปลี่ยนงานโดยตรง (ย้อนกลับ / พิมพ์ที่อยู่) → ฟอร์มเริ่มใหม่ ไฟล์ที่เลือกไม่ติดไปงานอื่น
        <AssignmentDetail
          key={assignment.id}
          courseId={courseId}
          assignment={assignment}
          moduleText={studentModuleText(t, assignment, modulesQuery.data)}
        />
      )}
    </div>
  )
}

/** การ์ดของหน้า: มือถือเป็นการ์ดแยกกัน ; จอใหญ่รวมเป็นแผ่นเดียว คั่นด้วยเส้น (board จอใหญ่ใช้แผ่นเดียว) */
function Part({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-card border border-line bg-surface px-4 py-[18px] lg:rounded-none lg:border-0 lg:border-t lg:border-line-soft lg:px-0 lg:pt-[22px] lg:pb-0 lg:first:border-t-0 lg:first:pt-0">
      {children}
    </div>
  )
}

/** โจทย์: Markdown + ไฟล์โจทย์ */
function Brief({ assignment }: { assignment: StudentAssignment }) {
  const { t } = useTranslation()
  return (
    <>
      {assignment.description.trim() && (
        <Markdown text={assignment.description} headingLevel={3} className="max-w-[720px] lg:text-[15.5px]" />
      )}
      {assignment.attachments.length > 0 && (
        <ul
          aria-label={t('studentAssignments.attachmentsLabel')}
          className="m-0 mt-3.5 flex list-none flex-col gap-2 p-0"
        >
          {assignment.attachments.map((file) => (
            <DownloadRow key={file.id} file={file} />
          ))}
        </ul>
      )}
    </>
  )
}

function AssignmentDetail({
  courseId,
  assignment,
  moduleText,
}: {
  courseId: string
  assignment: StudentAssignment
  moduleText: string
}) {
  const { t } = useTranslation()
  const now = useNow()
  const state = useSubmission(courseId, assignment)
  const leave = useLeaveGuard(state.unsafeToLeave)
  const submission = assignment.my_submission
  const graded = submission?.status === 'graded'

  const title = (
    <>
      <h1 className="m-0 font-display text-2xl leading-[1.35] font-semibold wrap-anywhere lg:text-[28px]">
        {assignment.title}
      </h1>
      {moduleText && <div className="text-sm leading-[1.6] wrap-anywhere text-ink-muted">{moduleText}</div>}
      <MobileStatus assignment={assignment} />
    </>
  )

  const work = state.formOpen ? (
    <SubmissionForm assignment={assignment} state={state} />
  ) : submission ? (
    <SubmittedWork
      assignment={assignment}
      submission={submission}
      feedback={state.feedback}
      onChange={assignment.submit_block === null ? state.startEditing : undefined}
    />
  ) : (
    assignment.submit_block && <ClosedNotice block={assignment.submit_block} />
  )

  return (
    <div className="flex flex-col gap-3.5 lg:flex-row lg:items-start lg:gap-5">
      <div className="flex min-w-0 grow flex-col gap-3.5 lg:gap-[22px] lg:rounded-card lg:border lg:border-line lg:bg-surface lg:px-7 lg:py-[26px]">
        {graded && submission ? (
          <>
            <Part>
              {title}
              <div className="mt-4">
                <GradeSummary assignment={assignment} submission={submission} />
              </div>
              <div className="mt-6">{work}</div>
            </Part>
            <Part>
              <h2 className="m-0 mb-2 font-display text-xl leading-[1.4] font-semibold">
                {t('studentAssignments.briefHeading')}
              </h2>
              <Brief assignment={assignment} />
            </Part>
          </>
        ) : (
          <>
            <Part>
              {title}
              <MobileDue assignment={assignment} now={now} />
              <div className="mt-3 border-t border-line-soft pt-3.5 lg:mt-3 lg:border-0 lg:pt-0">
                <Brief assignment={assignment} />
              </div>
              <MobileTerms assignment={assignment} />
            </Part>
            <Part>{work}</Part>
          </>
        )}
      </div>
      <AssignmentSide assignment={assignment} now={now} />

      {state.askingLate && (
        <LateSubmitDialog assignment={assignment} onConfirm={state.confirmLate} onCancel={state.cancelLate} />
      )}
      {leave.asking && (
        <ConfirmDialog
          tone="primary"
          title={
            state.phase === 'idle'
              ? t('studentAssignments.leaveTitle')
              : t('studentAssignments.leaveBusyTitle')
          }
          description={[
            state.phase === 'idle'
              ? t('studentAssignments.leaveBody')
              : t('studentAssignments.leaveBusyBody'),
          ]}
          confirmLabel={t('assignments.leaveConfirm')}
          cancelLabel={t('assignments.leaveStay')}
          onConfirm={leave.proceed}
          onCancel={leave.stay}
        />
      )}
    </div>
  )
}
