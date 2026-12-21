/**
 * หน้าสร้างงาน /courses/:courseId/assignments/new (UC-11 — ขั้น 6.4 ; board "สร้างงาน" จอใหญ่ + มือถือ)
 * เฉพาะผู้สอน (router ตรวจบทบาท) ; บันทึกครบแล้วกลับแท็บงาน — งานใหม่อยู่ในรายการให้เห็น จึงไม่ขึ้นแถบข้อความ
 * วิชาที่ปิดแล้ว → กลับแท็บงาน (ที่นั่นบอกเหตุผลว่าดูได้อย่างเดียว)
 */
import { useQuery } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useParams } from 'react-router'
import { ApiError } from '../../../api/client'
import { fetchModules } from '../../../api/content'
import { fetchCourse } from '../../../api/courses'
import { parseCourseId } from '../../../lib/courseId'
import { courseKey, modulesKey } from '../courseCache'
import { AssignmentForm } from './AssignmentForm'
import { AssignmentPageShell } from './AssignmentPageShell'

export default function NewAssignmentPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const courseId = parseCourseId(useParams().courseId) ?? ''
  const enabled = courseId !== ''
  const course = useQuery({ queryKey: courseKey(courseId), queryFn: () => fetchCourse(courseId), enabled })
  const modules = useQuery({ queryKey: modulesKey(courseId), queryFn: () => fetchModules(courseId), enabled })
  const listPath = `/courses/${courseId}/assignments`
  const backToList = useCallback(() => void navigate(listPath), [navigate, listPath])

  if (course.data?.is_closed) return <Navigate to={listPath} replace />
  const notFound = !enabled || (course.error instanceof ApiError && course.error.status === 404)
  // รอรายการบทด้วย (สำเร็จหรือไม่) — ไม่งั้นช่อง "บท" มีตัวเลือกโผล่ทีหลังระหว่างกรอก
  const loading = course.isPending || modules.isPending

  return (
    <AssignmentPageShell
      courseId={courseId}
      course={course.data}
      isAdmin={false}
      state={notFound ? 'notFound' : loading ? 'loading' : course.data ? 'ready' : 'failed'}
      error={course.error}
      onRetry={() => void course.refetch()}
    >
      <h1 className="m-0 font-display text-[26px] leading-[1.35] font-semibold lg:text-[30px]">
        {t('assignments.create')}
      </h1>
      <AssignmentForm
        courseId={courseId}
        assignment={null}
        modules={modules.data ?? []}
        readOnly={false}
        onSaved={backToList}
      />
    </AssignmentPageShell>
  )
}
