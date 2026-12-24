/**
 * งานของผู้เรียน 1 คนในหน้าตรวจ (ขั้น 6.6 ข) — การ์ดขวาของ board C6Grading / ทั้งหน้าของ C6GradingMobile
 *
 *   สมใจ รักเรียน  670510123                              [ส่งตรงเวลา]
 *   ส่งล่าสุด 26 พ.ย. 2569 21:30
 *   ┌ หมายเหตุจากผู้เรียน ┐
 *   <FileViewer>
 *   <ScoreDock>                     ← ผู้ดูแลระบบ / วิชาที่ปิดแล้ว: กล่องคะแนนแบบอ่านอย่างเดียวแทน
 *
 * ยังไม่ส่ง (board C6GradingNotSubmitted): "เลยกำหนดส่งแล้ว x วัน" + "ยังไม่มีงานให้ตรวจ" + ปุ่ม "ไปคนถัดไปที่รอตรวจ"
 * ไม่มีช่องคะแนน (งท1 — ให้ 0 คนที่ไม่ส่งทำในก้อน 7)
 *
 * "บันทึกและไปคนถัดไป" → บันทึก → คนถัดไปที่รอตรวจ (วนกลับต้นรายชื่อ) ; ไม่เหลือใครแล้ว → อยู่ที่เดิม + "ตรวจครบทุกคนแล้ว"
 * พิมพ์ค้างแล้วจะไปคนอื่น / ออกจากหน้า → ถามก่อน (useLeaveGuard) ; เปลี่ยนตัวกรองไม่ถาม (คนที่เปิดอยู่ไม่เปลี่ยน)
 * โฟกัส: เปลี่ยนคน (กดในรายชื่อ / ไปคนถัดไป) → หัวข้อชื่อผู้เรียน ให้โปรแกรมอ่านหน้าจอรู้ว่าเปลี่ยนคนแล้ว
 */
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'
import type { Assignment } from '../../../api/assignments'
import { ApiError } from '../../../api/client'
import { errorMessage } from '../../../api/errors'
import {
  fetchGradingDetail,
  type GradingDetail,
  type GradingSubmission,
  type RosterRow,
} from '../../../api/grading'
import { Button, ConfirmDialog } from '../../../components/ui'
import { formatDateTime } from '../../../lib/datetime'
import { useLeaveGuard } from '../../../lib/useLeaveGuard'
import { AssignmentIcon } from '../assignments/assignmentIcons'
import { Notice, StateMessage, type NoticeValue } from '../courseBits'
import { gradingDetailKey } from '../courseCache'
import { LINK_FRESH_MS } from '../lesson/useFreshLinks'
import { formatPoints } from '../quizzes/quizLabels'
import { AssignmentFlagBadge } from '../studentAssignments/AssignmentFlagBadge'
import { dueDistanceText, punctualityFlag } from '../studentAssignments/studentAssignmentLabels'
import { FileViewer } from './FileViewer'
import { nextPendingId, statusFlag, studentName } from './gradingLabels'
import { ScoreDock } from './ScoreDock'
import { useGradeForm } from './useGradeForm'
import { useIsDesktop } from './useIsDesktop'

/** state ที่ส่งไปกับการเปลี่ยนคนหลัง "บันทึกและไปคนถัดไป" — บอกว่าเพิ่งบันทึกของใคร */
type SavedState = { savedName?: string } | null

export function GradingPanel({
  courseId,
  assignment,
  studentId,
  rows,
  readOnly,
  isAdmin,
  studentPath,
}: {
  courseId: string
  assignment: Assignment
  studentId: string
  /** รายชื่อเต็ม (ไม่กรอง) — ใช้หาคนถัดไปที่รอตรวจ */
  rows: RosterRow[]
  readOnly: boolean
  isAdmin: boolean
  studentPath: (studentId: string) => string
}) {
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: gradingDetailKey(courseId, assignment.id, studentId),
    queryFn: () => fetchGradingDetail(courseId, assignment.id, studentId),
    // ลิงก์ไฟล์หมดอายุใน ~1 ชั่วโมงตอน deploy — ขอใหม่ก่อนหมดอายุ (ค่าที่พิมพ์ในแถบคะแนนเก็บแยก ไม่ถูกทับ)
    refetchInterval: LINK_FRESH_MS,
    refetchIntervalInBackground: true,
  })

  if (query.isPending) {
    return (
      <PanelCard>
        <StateMessage>
          <p className="m-0" role="status">
            {t('grading.detailLoading')}
          </p>
        </StateMessage>
      </PanelCard>
    )
  }
  // มีข้อมูลแล้วแต่การโหลดซ้ำเบื้องหลังล้มเหลว (ขอลิงก์ใหม่ทุก ~50 นาที / กลับมาที่แท็บ / ล้างแคชหลังบันทึก)
  // → แสดงข้อมูลเดิมต่อ ไม่สลับเป็นกล่อง error — ไม่งั้นคะแนนและข้อเสนอแนะที่พิมพ์ค้างไว้หายไปพร้อมแถบคะแนน
  // (React Query เก็บ data เดิมไว้แม้ isError เป็น true ; พบตอนตรวจโค้ดขั้น 6.7)
  if (query.data === undefined) {
    const notFound = query.error instanceof ApiError && query.error.status === 404
    return (
      <PanelCard>
        <StateMessage>
          <div role="alert">
            <p className="m-0 font-semibold text-ink">
              {notFound ? t('grading.studentNotFound') : t('grading.detailLoadFailed')}
            </p>
            {!notFound && (
              <p className="m-0">
                {errorMessage(query.error instanceof ApiError ? query.error.code : 'unknown')}
              </p>
            )}
          </div>
          {!notFound && (
            <Button variant="secondary" onClick={() => void query.refetch()}>
              {t('grading.retry')}
            </Button>
          )}
        </StateMessage>
      </PanelCard>
    )
  }
  return (
    <LoadedPanel
      courseId={courseId}
      assignment={assignment}
      detail={query.data}
      rows={rows}
      readOnly={readOnly}
      isAdmin={isAdmin}
      studentPath={studentPath}
    />
  )
}

function PanelCard({ children }: { children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 lg:rounded-card lg:border lg:border-line lg:bg-surface lg:px-6 lg:py-5">
      {children}
    </section>
  )
}

function LoadedPanel({
  courseId,
  assignment,
  detail,
  rows,
  readOnly,
  isAdmin,
  studentPath,
}: {
  courseId: string
  assignment: Assignment
  detail: GradingDetail
  rows: RosterRow[]
  readOnly: boolean
  isAdmin: boolean
  studentPath: (studentId: string) => string
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const student = detail.student
  const submission = detail.submission
  const name = studentName(detail)
  const savedName = (location.state as SavedState)?.savedName
  // มือถือ: หัวงาน (h1 ชื่องาน) ถูกซ่อน → ชื่อผู้เรียนเป็นหัวข้อหลักของหน้า (board C6GradingMobile) ; จอใหญ่เป็นหัวข้อรอง
  const Heading = useIsDesktop() ? 'h2' : 'h1'

  // เปลี่ยนคน (ไม่ใช่ครั้งแรกที่เปิดหน้า) → โฟกัสหัวข้อชื่อ
  const firstStudent = useRef(student.id)
  useEffect(() => {
    if (firstStudent.current !== student.id || savedName) headingRef.current?.focus()
    firstStudent.current = ''
  }, [student.id, savedName])

  const flag = (
    <AssignmentFlagBadge
      size="sm"
      flag={submission ? punctualityFlag(t, submission.is_late) : statusFlag(t, 'not_submitted')}
    />
  )
  // ส่งแล้ว = เวลาส่งล่าสุด ; ยังไม่ส่งและเลยกำหนด = "เลยกำหนดแล้ว x วัน" (เวลาจากเซิร์ฟเวอร์ ไม่ใช้นาฬิกาเครื่อง)
  const serverNow = Date.parse(detail.server_now)
  const when = submission
    ? t('grading.lastSubmitted', { date: formatDateTime(submission.submitted_at) })
    : assignment.due_at && serverNow > Date.parse(assignment.due_at)
      ? dueDistanceText(t, assignment.due_at, serverNow)
      : null

  const nextId = nextPendingId(rows, student.id)
  const goNext = () => {
    if (nextId) navigate(studentPath(nextId))
  }

  return (
    <PanelCard>
      <div>
        {/* จอใหญ่: ชื่อ รหัส ……… ป้าย ในแถวเดียว ; มือถือ: ชื่อ / รหัส + เวลาส่ง / ป้าย (ตาม board แต่ละขนาด) */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Heading
            ref={headingRef}
            tabIndex={-1}
            className="m-0 font-display text-2xl leading-[1.35] font-semibold wrap-anywhere focus:outline-none"
          >
            {name}
          </Heading>
          <span className="text-sm text-ink-muted max-lg:hidden">{student.student_or_staff_id}</span>
          <span className="ml-auto max-lg:hidden">{flag}</span>
        </div>
        <p className="m-0 flex flex-wrap gap-x-3 text-sm leading-[1.6] text-ink-muted">
          <span className="lg:hidden">{student.student_or_staff_id}</span>
          {when && <span>{when}</span>}
        </p>
        <div className="mt-2 lg:hidden">{flag}</div>
      </div>
      {savedName && <Notice notice={{ tone: 'ok', text: t('grading.savedName', { name: savedName }) }} />}
      {submission === null ? (
        <NotSubmitted assignment={assignment} name={student.first_name} nextId={nextId} onNext={goNext} />
      ) : (
        <>
          {submission.note.trim() && (
            // มือถือไม่มีการ์ดครอบ (พื้นหน้าสีเดียวกับกล่อง) → กล่องพื้นขาวมีเส้นขอบ ; จอใหญ่อยู่ในการ์ดขาว → พื้นชมพูอ่อนตาม board
            <div className="rounded-[10px] border border-line bg-surface px-4 py-3 text-[15px] leading-[1.6] lg:border-0 lg:bg-canvas">
              <b className="block font-semibold">{t('grading.noteHeading')}</b>
              <span className="wrap-anywhere whitespace-pre-line">{submission.note}</span>
            </div>
          )}
          {/* key = ชุดไฟล์: ผู้เรียนส่งใหม่ → กลับไปไฟล์แรกของชุดใหม่ */}
          <FileViewer key={submission.submitted_at} courseId={courseId} files={submission.files} />
          {readOnly ? (
            <ReadOnlyScore assignment={assignment} submission={submission} isAdmin={isAdmin} />
          ) : (
            <GradeSection
              // key = ผู้เรียน: เปลี่ยนคนแล้วช่องคะแนนเริ่มจากค่าที่บันทึกไว้ของคนใหม่
              key={student.id}
              courseId={courseId}
              assignment={assignment}
              studentId={student.id}
              name={name}
              submission={submission}
              nextId={nextId}
              studentPath={studentPath}
            />
          )}
        </>
      )}
    </PanelCard>
  )
}

function GradeSection({
  courseId,
  assignment,
  studentId,
  name,
  submission,
  nextId,
  studentPath,
}: {
  courseId: string
  assignment: Assignment
  studentId: string
  name: string
  submission: GradingSubmission
  nextId: string | null
  studentPath: (studentId: string) => string
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const desktop = useIsDesktop()
  const [notice, setNotice] = useState<NoticeValue | null>(null)
  const form = useGradeForm({
    courseId,
    assignmentId: assignment.id,
    studentId,
    maxScore: assignment.max_score,
    submission,
  })
  // ถามก่อนไปหน้าอื่นเมื่อมีค่าที่ยังไม่บันทึก — เปลี่ยนแค่ ?filter= ไม่ถาม (คนที่เปิดอยู่ไม่เปลี่ยน)
  const leave = useLeaveGuard(
    form.dirty,
    ({ currentLocation, nextLocation }) =>
      form.dirtyRef.current && currentLocation.pathname !== nextLocation.pathname,
  )

  async function save(next: boolean) {
    setNotice(null)
    const outcome = await form.save()
    if (outcome.kind !== 'saved' || !next) return
    if (nextId) navigate(studentPath(nextId), { state: { savedName: name } satisfies SavedState })
    else setNotice({ tone: 'ok', text: t('grading.allDone') })
  }

  return (
    <>
      <ScoreDock
        form={form}
        maxScore={assignment.max_score}
        submission={submission}
        desktop={desktop}
        notice={notice}
        onSave={() => void save(false)}
        onSaveAndNext={() => void save(true)}
      />
      {/* มือถือ: เว้นที่ให้แถบคะแนนล่างจอ ไม่บังเนื้อหาส่วนท้าย */}
      {!desktop && <div aria-hidden="true" className="h-[74px] shrink-0" />}
      {leave.asking && (
        <ConfirmDialog
          title={t('grading.leaveTitle')}
          description={[t('grading.leaveBody')]}
          confirmLabel={t('grading.leaveConfirm')}
          cancelLabel={t('grading.leaveStay')}
          onConfirm={leave.proceed}
          onCancel={leave.stay}
        />
      )}
    </>
  )
}

/** ผู้ดูแลระบบ / วิชาที่ปิดแล้ว: เห็นคะแนน + ข้อเสนอแนะที่บันทึกไว้ แก้ไม่ได้ */
function ReadOnlyScore({
  assignment,
  submission,
  isAdmin,
}: {
  assignment: Assignment
  submission: GradingSubmission
  isAdmin: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2 rounded-[12px] border border-line bg-surface p-4">
      <p className="m-0 text-[15px] font-semibold">
        {submission.score === null
          ? t('grading.notGradedYet')
          : t('grading.gotScore', {
              score: formatPoints(submission.score),
              max: formatPoints(assignment.max_score),
            })}
      </p>
      {submission.feedback && (
        <p className="m-0 text-[15px] leading-[1.6] wrap-anywhere whitespace-pre-line">
          {submission.feedback}
        </p>
      )}
      <p className="m-0 text-[13.5px] text-ink-muted">
        {isAdmin ? t('grading.readOnlyAdmin') : t('grading.readOnlyClosed')}
      </p>
    </div>
  )
}

/** คนที่ยังไม่ส่ง (board C6GradingNotSubmitted) */
function NotSubmitted({
  assignment,
  name,
  nextId,
  onNext,
}: {
  assignment: Assignment
  name: string
  nextId: string | null
  onNext: () => void
}) {
  const { t } = useTranslation()
  const body =
    assignment.due_at === null
      ? t('grading.notSubmittedOpen', { name })
      : assignment.late_policy === 'accept_late'
        ? t('grading.notSubmittedAcceptLate', { name })
        : t('grading.notSubmittedClosed', { name })
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center lg:py-14">
      <span
        aria-hidden="true"
        className="flex size-14 items-center justify-center rounded-full bg-canvas text-brand"
      >
        <AssignmentIcon />
      </span>
      <h3 className="m-0 mt-1 font-display text-xl font-semibold">{t('grading.notSubmittedTitle')}</h3>
      <p className="m-0 max-w-[400px] text-[15px] leading-[1.6] text-ink-muted">{body}</p>
      {nextId ? (
        <Button className="mt-3" onClick={onNext}>
          {t('grading.goNextPending')}
        </Button>
      ) : (
        <p className="m-0 mt-3 text-[14.5px] font-semibold text-ink-muted">{t('grading.noPendingLeft')}</p>
      )}
    </div>
  )
}
