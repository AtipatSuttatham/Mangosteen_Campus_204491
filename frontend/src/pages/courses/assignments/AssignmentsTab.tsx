/**
 * แท็บงานของผู้สอน /courses/:courseId/assignments (UC-11 — ขั้น 6.4)
 * หน้าตาตาม board "แท็บงาน (ผู้สอน)" จอใหญ่ + มือถือ แถวก้อน 6 ใน design canvas ; โครงเดียวกับแท็บแบบทดสอบ
 *
 *   งาน                                                    [+ สร้างงาน]
 *   5 งาน   เผยแพร่แล้ว 4 งาน   รอตรวจ 67 ชิ้น
 *   ┌ [วันที่] ชื่อ [ป้าย] / รายละเอียด         แก้ไข  เผยแพร่ / ยกเลิก  ลบ ┐  ← AssignmentRow
 *   ลบได้เฉพาะงานที่ยังไม่มีผู้เรียนส่ง …
 *
 * - ผู้ดูแลระบบ และวิชาที่ปิดแล้ว: ดูอย่างเดียว + ข้อความบอกเหตุผล (backend ตรวจซ้ำ)
 * - เผยแพร่งานที่กำหนดส่งผ่านไปแล้ว → ถามยืนยันก่อน (ผู้เรียนจะเห็นว่าเลยกำหนดทันที หรือส่งไม่ได้เลย)
 * - เผยแพร่งานเปล่า → backend ตอบ assignment_empty → แถบแดงบอกเหตุผล (งผ1)
 * - รายการใช้แคชชุดเดียวกับเลขบนแท็บ (assignmentsKey) ; ลบสำเร็จ → แถบเขียว + โฟกัสหัวข้อ (กภ1)
 */
import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import {
  deleteAssignment,
  fetchAssignments,
  runAssignmentAction,
  type Assignment,
} from '../../../api/assignments'
import { ApiError } from '../../../api/client'
import { fetchModules } from '../../../api/content'
import { errorMessage } from '../../../api/errors'
import { Button, Card, ConfirmDialog, buttonClassName } from '../../../components/ui'
import { StateMessage } from '../courseBits'
import { assignmentsKey, modulesKey } from '../courseCache'
import { InfoIcon, PlusIcon } from '../icons'
import { useConfirmStep } from '../settings/useSettingsActions'
import { useCoursePage } from '../useCoursePage'
import { isPast } from './assignmentValues'
import { AssignmentRow } from './AssignmentRow'
import { PastDueDialog } from './PastDueDialog'
import { useAssignmentActions } from './useAssignmentActions'

export default function AssignmentsTab() {
  const { t } = useTranslation()
  const { course, isAdmin } = useCoursePage()
  const readOnly = isAdmin || course.is_closed
  const actions = useAssignmentActions()
  const confirm = useConfirmStep()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [deleteTarget, setDeleteTarget] = useState<Assignment | null>(null)
  /** งานที่กดเผยแพร่แต่กำหนดส่งผ่านไปแล้ว — รอผู้สอนยืนยัน */
  const [pastTarget, setPastTarget] = useState<Assignment | null>(null)

  const {
    data: assignments,
    error,
    isPending,
    refetch,
  } = useQuery({ queryKey: assignmentsKey(course.id), queryFn: () => fetchAssignments(course.id) })
  // บทของวิชา: แปลงเป็น "บทที่ n" (โหลดไม่ได้ = แสดงชื่อบทแทน)
  const { data: modules } = useQuery({
    queryKey: modulesKey(course.id),
    queryFn: () => fetchModules(course.id),
  })

  const toggle = (assignment: Assignment) =>
    actions.runNow(() =>
      runAssignmentAction(course.id, assignment.id, assignment.is_published ? 'unpublish' : 'publish'),
    )

  async function confirmDelete() {
    if (!deleteTarget) return
    const deleted = await actions.runInDialog(
      confirm,
      () => deleteAssignment(course.id, deleteTarget.id),
      t('assignments.deleted', { name: deleteTarget.title }),
    )
    if (deleted) headingRef.current?.focus()
  }

  const publishedCount = assignments?.filter((item) => item.is_published).length ?? 0
  const pendingCount = assignments?.reduce((sum, item) => sum + item.pending_count, 0) ?? 0
  const createLink = !readOnly && (
    <Link to="new" className={buttonClassName('primary')}>
      <PlusIcon />
      {t('assignments.create')}
    </Link>
  )

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between lg:gap-4">
        <div>
          {/* tabIndex -1: โฟกัสด้วยโค้ดได้ (หลังลบ) แต่ไม่อยู่ในลำดับ Tab */}
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="m-0 font-display text-[21px] font-semibold outline-none lg:text-[22px]"
          >
            {t('assignments.heading')}
          </h2>
          {assignments && assignments.length > 0 && (
            <div className="mt-0.5 flex flex-wrap gap-x-5 text-sm text-ink-muted">
              <span>{t('assignments.count', { count: assignments.length })}</span>
              <span>{t('assignments.publishedCount', { count: publishedCount })}</span>
              {pendingCount > 0 && <span>{t('assignments.pendingCount', { count: pendingCount })}</span>}
            </div>
          )}
        </div>
        {assignments && assignments.length > 0 && createLink && (
          <div className="max-lg:[&>a]:w-full">{createLink}</div>
        )}
      </div>

      {readOnly && (
        <div className="flex items-start gap-2.5 rounded-[10px] bg-mute-soft px-3.5 py-3 text-sm leading-[1.55] text-mute">
          <span className="mt-0.5 shrink-0">
            <InfoIcon />
          </span>
          <p className="m-0">{isAdmin ? t('assignments.readOnlyAdmin') : t('assignments.readOnlyClosed')}</p>
        </div>
      )}

      {isPending ? (
        <Card>
          <StateMessage>
            <p className="m-0" role="status">
              {t('assignments.loading')}
            </p>
          </StateMessage>
        </Card>
      ) : !assignments ? (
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
      ) : assignments.length === 0 ? (
        <Card>
          <StateMessage>
            <p className="m-0 font-display text-xl font-semibold text-ink">{t('assignments.emptyTitle')}</p>
            <p className="m-0">{readOnly ? t('assignments.emptyReadOnly') : t('assignments.emptyBody')}</p>
            {createLink}
          </StateMessage>
        </Card>
      ) : (
        <>
          <ul aria-label={t('assignments.heading')} className="m-0 flex list-none flex-col gap-2.5 p-0">
            {assignments.map((assignment) => (
              <AssignmentRow
                key={assignment.id}
                assignment={assignment}
                modules={modules}
                readOnly={readOnly}
                disabled={actions.running}
                onTogglePublish={() => {
                  if (!assignment.is_published && isPast(assignment.due_at)) setPastTarget(assignment)
                  else void toggle(assignment)
                }}
                onDelete={() => {
                  setDeleteTarget(assignment)
                  confirm.show()
                }}
              />
            ))}
          </ul>
          {!readOnly && (
            <p className="m-0 text-[13.5px] leading-[1.6] text-ink-muted">{t('assignments.deleteRule')}</p>
          )}
        </>
      )}

      {pastTarget?.due_at && (
        <PastDueDialog
          dueAt={pastTarget.due_at}
          latePolicy={pastTarget.late_policy}
          confirmLabel={t('assignments.pastPublish')}
          onConfirm={() => {
            setPastTarget(null)
            void toggle(pastTarget)
          }}
          onCancel={() => setPastTarget(null)}
        />
      )}
      {confirm.open && deleteTarget && (
        <ConfirmDialog
          title={t('assignments.deleteTitle')}
          description={[
            deleteTarget.attachments.length > 0
              ? t('assignments.deleteWithFiles', {
                  name: deleteTarget.title,
                  count: deleteTarget.attachments.length,
                })
              : t('assignments.deleteBody', { name: deleteTarget.title }),
            t('assignments.deleteHint'),
          ]}
          confirmLabel={t('assignments.deleteConfirm')}
          pendingLabel={t('assignments.deleting')}
          pending={actions.running}
          error={confirm.error}
          onConfirm={() => void confirmDelete()}
          onCancel={confirm.close}
        />
      )}
    </div>
  )
}
