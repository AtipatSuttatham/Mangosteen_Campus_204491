/**
 * แท็บ "งานที่ส่ง" ของหน้างาน — หน้าตรวจให้คะแนน (ขั้น 6.6 ข — UC-13)
 * ที่อยู่: /courses/:courseId/assignments/:assignmentId/submissions[/:studentId][?filter=pending]
 *
 *   จอใหญ่ (board C6Grading):   [รายชื่อ 296px] [งานของคนที่เลือก + แถบคะแนนตรึงล่าง]
 *   มือถือ (C6GradingListMobile → C6GradingMobile): รายชื่อ → แตะชื่อ → หน้าของคนนั้น (‹ งานที่ส่ง กลับรายชื่อ)
 *
 * - จอใหญ่ที่ยังไม่ได้เลือกใคร → เลือกคนแรกที่รอตรวจให้เลย (ไม่มีใครรอ → คนแรกของรายชื่อที่กรองอยู่)
 *   ใช้ replace ไม่เพิ่มประวัติ (กดย้อนกลับแล้วไม่วนกลับมาหน้าเดิม)
 * - ตัวกรองเก็บใน ?filter= และติดไปกับลิงก์ของแต่ละคน ; เปลี่ยนตัวกรองไม่เปลี่ยนคนที่เปิดอยู่
 * - รายชื่อมาจาก AssignmentPage (ใช้ร่วมกับเลขบนแท็บ) ; ไม่แบ่งหน้า (วิชาหนึ่งมีผู้เรียนหลักสิบ — block-6.md)
 */
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../../../api/client'
import { errorMessage } from '../../../api/errors'
import { Button, Card } from '../../../components/ui'
import { useAssignmentPage } from '../assignments/assignmentPageContext'
import { StateMessage } from '../courseBits'
import { BackIcon } from '../icons'
import { GradingPanel } from './GradingPanel'
import { matchesFilter, parseFilter, type RosterFilter } from './gradingLabels'
import { RosterList } from './RosterList'
import { useIsDesktop } from './useIsDesktop'

export default function SubmissionsTab() {
  const { t } = useTranslation()
  const { courseId, assignment, readOnly, isAdmin, rosterQuery } = useAssignmentPage()
  const navigate = useNavigate()
  const desktop = useIsDesktop()
  const studentId = useParams().studentId ?? null
  const [searchParams, setSearchParams] = useSearchParams()
  const filter = parseFilter(searchParams.get('filter'))
  const roster = rosterQuery.data

  const base = `/courses/${courseId}/assignments/${assignment.id}/submissions`
  const query = filter === 'all' ? '' : `?filter=${filter}`
  const studentPath = (id: string) => `${base}/${encodeURIComponent(id)}${query}`

  // จอใหญ่ยังไม่ได้เลือกใคร → เปิดคนแรกที่รอตรวจ
  const firstId =
    roster?.results.find((row) => row.status === 'pending')?.student.id ??
    roster?.results.find((row) => matchesFilter(row, filter))?.student.id ??
    null
  useEffect(() => {
    if (desktop && studentId === null && firstId !== null) {
      void navigate(`${base}/${encodeURIComponent(firstId)}${query}`, { replace: true })
    }
  }, [desktop, studentId, firstId, base, query, navigate])

  function changeFilter(next: RosterFilter) {
    setSearchParams(next === 'all' ? {} : { filter: next }, { replace: true })
  }

  if (rosterQuery.isPending) {
    return (
      <Card>
        <StateMessage>
          <p className="m-0" role="status">
            {t('grading.loading')}
          </p>
        </StateMessage>
      </Card>
    )
  }
  // มีรายชื่อแล้วแต่โหลดซ้ำเบื้องหลังล้มเหลว → แสดงรายชื่อเดิมต่อ (หน้าตรวจด้านในยังอยู่ ค่าที่พิมพ์ไม่หาย) — เหตุผลเดียวกับ GradingPanel
  if (!roster) {
    return (
      <Card>
        <StateMessage>
          <div role="alert">
            <p className="m-0 font-semibold text-ink">{t('grading.loadFailed')}</p>
            <p className="m-0">
              {errorMessage(rosterQuery.error instanceof ApiError ? rosterQuery.error.code : 'unknown')}
            </p>
          </div>
          <Button variant="secondary" onClick={() => void rosterQuery.refetch()}>
            {t('grading.retry')}
          </Button>
        </StateMessage>
      </Card>
    )
  }

  const panel = studentId !== null && (
    <GradingPanel
      // key = ผู้เรียน: เปลี่ยนคนแล้วหน้าของคนก่อน (ไฟล์ที่เลือก / ข้อความแจ้ง) ไม่ติดมา
      key={studentId}
      courseId={courseId}
      assignment={assignment}
      studentId={studentId}
      rows={roster.results}
      readOnly={readOnly}
      isAdmin={isAdmin}
      studentPath={studentPath}
    />
  )
  const list = (
    <RosterList
      roster={roster}
      maxScore={assignment.max_score}
      filter={filter}
      onFilter={changeFilter}
      selectedId={studentId}
      studentPath={studentPath}
    />
  )

  if (desktop) {
    return (
      <div className="flex items-start gap-[18px]">
        <div className="w-[296px] shrink-0">{list}</div>
        <div className="flex min-w-0 grow flex-col">
          {panel || (
            <Card>
              <StateMessage>
                <p className="m-0">{t('grading.pickStudent')}</p>
              </StateMessage>
            </Card>
          )}
        </div>
      </div>
    )
  }

  if (studentId === null) return list
  return (
    <div className="flex flex-col gap-3.5">
      <Link
        to={`${base}${query}`}
        className={
          '-ml-1.5 inline-flex min-h-11 w-fit items-center gap-1 rounded-control px-1.5 text-[14.5px] font-semibold ' +
          'text-brand no-underline hover:bg-track focus-visible:outline-2 focus-visible:outline-accent'
        }
      >
        <BackIcon />
        {t('grading.backToList')}
      </Link>
      {panel}
    </div>
  )
}
