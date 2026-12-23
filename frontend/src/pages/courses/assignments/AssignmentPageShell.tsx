/**
 * โครงของหน้างานที่ไม่อยู่ใต้หัวรายวิชา (สร้าง / แก้งาน — ขั้น 6.4): แถบส้มของผู้ดูแลระบบ + ปุ่มกลับแท็บงาน + เนื้อหา
 * และหน้าตาของสถานะ กำลังโหลด / ไม่พบ / โหลดไม่สำเร็จ ที่ 2 หน้าใช้เหมือนกัน
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ApiError } from '../../../api/client'
import type { Course } from '../../../api/courses'
import { errorMessage } from '../../../api/errors'
import { Button, Card } from '../../../components/ui'
import { ManagingBanner, StateMessage } from '../courseBits'
import { BackIcon } from '../icons'

type LoadState = 'loading' | 'notFound' | 'failed' | 'ready'

export function AssignmentPageShell({
  courseId,
  course,
  isAdmin,
  hideTopOnMobile = false,
  state,
  error,
  onRetry,
  children,
}: {
  /** '' = รหัสวิชาในที่อยู่ผิดรูปแบบ */
  courseId: string
  course: Course | undefined
  isAdmin: boolean
  /** มือถือที่เปิดงานของผู้เรียน 1 คนในหน้าตรวจ: ซ่อนแถบส้ม + ปุ่มกลับแท็บงาน (หน้านั้นมีปุ่ม "‹ งานที่ส่ง" ของตัวเอง) */
  hideTopOnMobile?: boolean
  state: LoadState
  error?: unknown
  onRetry: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-3.5 lg:gap-[18px]">
      {isAdmin && state !== 'notFound' && (
        <div className={hideTopOnMobile ? 'max-lg:hidden' : ''}>
          <ManagingBanner>{t('coursePage.managingBanner')}</ManagingBanner>
        </div>
      )}
      <Link
        to={courseId ? `/courses/${courseId}/assignments` : '/courses'}
        className={
          '-ml-1.5 inline-flex min-h-11 w-fit items-center gap-1 rounded-control px-1.5 text-[14.5px] font-semibold ' +
          'text-brand no-underline hover:bg-track focus-visible:outline-2 focus-visible:outline-accent ' +
          (hideTopOnMobile ? 'max-lg:hidden' : '')
        }
      >
        <BackIcon />
        {course ? t('assignments.backTo', { course: course.name }) : t('assignments.back')}
      </Link>
      {state === 'ready' ? (
        children
      ) : (
        <Card>
          <StateMessage>
            {state === 'loading' ? (
              <p className="m-0" role="status">
                {t('assignments.loading')}
              </p>
            ) : state === 'notFound' ? (
              <div role="alert">
                <p className="m-0 font-display text-xl font-semibold text-ink">
                  {t('assignments.notFoundTitle')}
                </p>
                <p className="m-0 mt-1">{t('assignments.notFoundBody')}</p>
              </div>
            ) : (
              <>
                <div role="alert">
                  <p className="m-0 font-semibold text-ink">{t('assignments.loadFailed')}</p>
                  <p className="m-0">{errorMessage(error instanceof ApiError ? error.code : 'unknown')}</p>
                </div>
                <Button variant="secondary" onClick={onRetry}>
                  {t('assignments.retry')}
                </Button>
              </>
            )}
          </StateMessage>
        </Card>
      )}
    </div>
  )
}
