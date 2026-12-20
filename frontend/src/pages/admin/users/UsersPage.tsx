/**
 * หน้าจัดการบัญชีผู้ใช้ /users (UC-04 — ขั้น 2.5) เฉพาะผู้ดูแลระบบ
 * หน้าตาตาม board "รายชื่อผู้ใช้" + "รายชื่อผู้ใช้ (มือถือ)" ใน design canvas (ผู้ใช้อนุมัติ 2026-10-12)
 * แสดงภายในโครงหน้าจอ (AppShell) — sidebar / แถบมือถือ อยู่ที่โครง
 *
 *   จัดการบัญชีผู้ใช้
 *   ทั้งหมด 248 บัญชี
 *   ┌ การ์ด (จอใหญ่) ─────────────────────────────────────────────────────┐
 *   │ [ค้นหาชื่อ รหัส หรืออีเมล]  บทบาท [ทุกบทบาท ⌄]  สถานะ [ทุกสถานะ ⌄]   │  ← ตัวกรอง (UserFilterBar)
 *   │ ตาราง (UsersTable)                                                   │  ← มือถือ: การ์ดทีละคน (UsersCards)
 *   │ แสดง 1–20 จาก 248 บัญชี        [‹ ก่อนหน้า] หน้า 1 จาก 13 [ถัดไป ›] │  ← Pagination
 *   └──────────────────────────────────────────────────────────────────────┘
 *
 * ข้อมูล: GET /api/v1/admin/users/ ผ่าน TanStack Query ; ตัวกรองเก็บในที่อยู่ (useUserFilters)
 * ระหว่างโหลดหน้าถัดไปยังแสดงหน้าเดิมไว้ (ไม่กระพริบ)
 * ขั้น 2.6: ปุ่ม "เพิ่มผู้ใช้" เปิด CreateUserDialog ; ปุ่มในแถว/การ์ด เปิด EditUserDialog /
 * ResetPasswordDialog / SuspendUserDialog (ยืนยันก่อน) หรือเปิดใช้งานทันที ;
 * ขั้น 5.9 ก: ปุ่ม "ลบบัญชีถาวร" ในหน้าต่างแก้ไข → ปิดหน้าต่างแก้ไขแล้วเปิด DeleteUserDialog (ไม่ซ้อน 2 ชั้น) ;
 * หลังแก้ไข/ระงับ/เปิดใช้งาน มีแถบข้อความใต้หัวหน้า (ตาม board "รายชื่อผู้ใช้ — ข้อความหลังระงับ")
 * ขั้น 2.7: ปุ่ม "นำเข้าจาก CSV" ไปหน้า /users/import
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import {
  activateAdminUser,
  ADMIN_USERS_PAGE_SIZE,
  fetchAdminUsers,
  type AdminUser,
} from '../../../api/adminUsers'
import { ApiError } from '../../../api/client'
import { errorMessage } from '../../../api/errors'
import { useAuth } from '../../../auth/AuthContext'
import { Button, buttonClassName, Pagination } from '../../../components/ui'
import { CreateUserDialog } from './CreateUserDialog'
import { DeleteUserDialog } from './DeleteUserDialog'
import { EditUserDialog } from './EditUserDialog'
import { ResetPasswordDialog } from './ResetPasswordDialog'
import { SuspendUserDialog } from './SuspendUserDialog'
import { CheckIcon, PlusIcon, UploadIcon } from './icons'
import { UserFilterBar } from './UserFilterBar'
import { UsersCards } from './UsersCards'
import { UsersTable } from './UsersTable'
import { useUserFilters } from './useUserFilters'
import { invalidateUserLists } from './invalidateUsers'

/** ตัวเลขแบบมีจุลภาคคั่นหลักพัน เช่น 1,248 */
const formatCount = (value: number) => value.toLocaleString('th-TH')

export default function UsersPage() {
  const { t } = useTranslation()
  const { user: currentUser } = useAuth()
  const { filters, isFiltered, changeFilters, changePage, clearFilters } = useUserFilters()
  // หัวข้อของหน้า — เลื่อนกลับมาที่นี่หลังเปลี่ยนหน้า (บนมือถือปุ่มเปลี่ยนหน้าอยู่ท้ายรายการ)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const queryClient = useQueryClient()
  // หน้าต่างที่เปิดอยู่ (null = ไม่มี)
  const [dialog, setDialog] = useState<
    { type: 'create' } | { type: 'edit' | 'reset' | 'suspend' | 'delete'; user: AdminUser } | null
  >(null)
  const closeDialog = () => setDialog(null)
  // แถบข้อความใต้หัวหน้าหลังทำรายการ เช่น "ระงับบัญชี … แล้ว" (ตาม board) — อยู่จนกว่าจะมีข้อความใหม่
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null)
  // บัญชีที่กำลังเปิดใช้งาน (ปุ่มของแถวนั้นกดไม่ได้ระหว่างรอ)
  const [activatingId, setActivatingId] = useState<string | null>(null)

  const fullName = (user: AdminUser) => `${user.first_name} ${user.last_name}`

  /** เปิดใช้งานบัญชีที่ถูกระงับ — ทำทันทีไม่ถามยืนยัน (การตัดสินใจก้อน 2) */
  async function activate(user: AdminUser) {
    setActivatingId(user.id)
    setNotice(null)
    try {
      await activateAdminUser(user.id)
      await invalidateUserLists(queryClient)
      setNotice({ tone: 'ok', text: t('adminUsers.activated', { name: fullName(user) }) })
    } catch (caught) {
      const reason = errorMessage(caught instanceof ApiError ? caught.code : 'unknown')
      setNotice({ tone: 'bad', text: t('adminUsers.activateFailed', { name: fullName(user), reason }) })
    } finally {
      setActivatingId(null)
    }
  }

  // ปุ่มในแต่ละแถว/การ์ด → เปิดหน้าต่างของบัญชีนั้น / เปิดใช้งานทันที
  const rowActions = {
    onEdit: (user: AdminUser) => setDialog({ type: 'edit', user }),
    onResetPassword: (user: AdminUser) => setDialog({ type: 'reset', user }),
    onSuspend: (user: AdminUser) => setDialog({ type: 'suspend', user }),
    onActivate: (user: AdminUser) => void activate(user),
    activatingId,
  }

  const query = useQuery({
    queryKey: ['admin-users', filters],
    queryFn: () => fetchAdminUsers(filters),
    // ระหว่างโหลดชุดใหม่ ยังแสดงชุดเดิม (ไม่กระพริบเป็นหน้าว่าง)
    placeholderData: keepPreviousData,
  })
  const { data, error, isPending, isFetching, refetch } = query

  // ขอหน้าที่ไม่มีอยู่ (เช่น ลิงก์เก่า ?page=99 หรือรายการหดลง) → backend ตอบ 404 → กลับไปหน้า 1
  const pageNotFound = error instanceof ApiError && error.status === 404 && filters.page > 1
  useEffect(() => {
    if (pageNotFound) changePage(1, { replace: true })
  }, [pageNotFound, changePage])

  const pageCount = data ? Math.max(1, Math.ceil(data.count / ADMIN_USERS_PAGE_SIZE)) : 1
  const firstIndex = (filters.page - 1) * ADMIN_USERS_PAGE_SIZE + 1

  /** เปลี่ยนหน้า แล้วเลื่อนกลับไปหัวหน้า */
  const goToPage = (page: number) => {
    changePage(page)
    headingRef.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-[18px]">
      {/* หัวหน้า: จอใหญ่ = หัวข้อซ้าย ปุ่มขวา ; มือถือ = ปุ่มอยู่ใต้หัวข้อ (ตาม board) */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-1 lg:gap-0">
          <h1
            ref={headingRef}
            className="m-0 scroll-mt-20 font-display text-[26px] leading-[1.35] font-semibold lg:text-[32px]"
          >
            {t('adminUsers.title')}
          </h1>
          {/* จำนวนบัญชี: ไม่กรอง = "ทั้งหมด N บัญชี" ; กรองอยู่ = "พบ N บัญชี" (กันเข้าใจผิดว่าระบบมีแค่นั้น) */}
          <p className="m-0 min-h-[1.6em] text-sm leading-[1.6] text-ink-muted" aria-live="polite">
            {data &&
              t(isFiltered ? 'adminUsers.found' : 'adminUsers.total', {
                total: formatCount(data.count),
              })}
          </p>
        </div>
        {/* จอใหญ่: [นำเข้าจาก CSV] [เพิ่มผู้ใช้] ; มือถือ: ครึ่งแถวละปุ่ม เพิ่มผู้ใช้อยู่ซ้าย (ตาม board) */}
        <div className="grid grid-cols-2 gap-2 lg:flex lg:gap-2.5">
          <Button onClick={() => setDialog({ type: 'create' })} className="px-3 lg:order-2 lg:px-5">
            <PlusIcon />
            {t('adminUsers.addUser')}
          </Button>
          {/* ลิงก์ไปหน้านำเข้า (หน้าตาเหมือนปุ่มรอง ; มือถือสูงเท่าปุ่มหลัก) — ขั้น 2.7 */}
          <Link
            to="/users/import"
            className={`${buttonClassName('secondary')} h-[46px] px-3 lg:order-1 lg:h-11 lg:px-[18px]`}
          >
            <UploadIcon />
            {t('adminUsers.importCsv')}
          </Link>
        </div>
      </div>

      {/* ข้อความหลังทำรายการ: สำเร็จ = แถบเขียว ✓ (role=status) ; ไม่สำเร็จ = แถบแดง (role=alert) */}
      {notice && (
        <div
          role={notice.tone === 'ok' ? 'status' : 'alert'}
          className={
            'flex items-center gap-2.5 rounded-[10px] px-3.5 py-2.5 text-sm leading-[1.55] font-semibold ' +
            (notice.tone === 'ok' ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad')
          }
        >
          {notice.tone === 'ok' && <CheckIcon />}
          {notice.text}
        </div>
      )}

      {/* จอใหญ่: ทั้งหมดอยู่ในการ์ดเดียว ; มือถือ: ตัวกรอง / รายการ / แถบเปลี่ยนหน้า วางเรียงกันเฉย ๆ */}
      <section
        aria-label={t('adminUsers.listLabel')}
        className="flex flex-col gap-4 lg:gap-0 lg:overflow-hidden lg:rounded-card lg:border lg:border-line lg:bg-surface"
      >
        <UserFilterBar filters={filters} onChange={changeFilters} />

        {isPending ? (
          <StateMessage>
            <p className="m-0" role="status">
              {t('adminUsers.loading')}
            </p>
          </StateMessage>
        ) : !data ? (
          // โหลดไม่สำเร็จ (และไม่มีข้อมูลเดิมให้แสดง) → บอกสาเหตุ + ปุ่มลองใหม่
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-semibold text-ink">{t('adminUsers.loadFailed')}</p>
              <p className="m-0">{errorMessage(error instanceof ApiError ? error.code : 'unknown')}</p>
            </div>
            <Button variant="secondary" onClick={() => void refetch()}>
              {t('adminUsers.retry')}
            </Button>
          </StateMessage>
        ) : data.results.length === 0 ? (
          <StateMessage>
            <div>
              <p className="m-0 font-semibold text-ink">{t('adminUsers.empty')}</p>
              {isFiltered && <p className="m-0">{t('adminUsers.emptyHint')}</p>}
            </div>
            {isFiltered && (
              <Button variant="secondary" onClick={clearFilters}>
                {t('adminUsers.clearFilters')}
              </Button>
            )}
          </StateMessage>
        ) : (
          // aria-busy + จางลงเล็กน้อย ระหว่างโหลดหน้าถัดไป (ยังเห็นข้อมูลเดิม)
          <div
            aria-busy={isFetching || undefined}
            className={isFetching ? 'opacity-60 motion-safe:transition-opacity' : ''}
          >
            {/* จอใหญ่ = ตาราง ; จอเล็ก = การ์ด (สลับที่ 1024px — จุดเดียวกับ sidebar ↔ เมนูมือถือ) */}
            <UsersTable users={data.results} currentUserId={currentUser?.id ?? ''} actions={rowActions} />
            <UsersCards users={data.results} currentUserId={currentUser?.id ?? ''} actions={rowActions} />
          </div>
        )}

        {data && data.results.length > 0 && (
          <Pagination
            page={filters.page}
            pageCount={pageCount}
            onPageChange={goToPage}
            summary={t('adminUsers.range', {
              from: formatCount(firstIndex),
              to: formatCount(firstIndex + data.results.length - 1),
              total: formatCount(data.count),
            })}
            className="lg:border-t lg:border-line lg:py-3 lg:pr-4 lg:pl-6"
          />
        )}
      </section>

      {dialog?.type === 'create' && <CreateUserDialog onClose={closeDialog} />}
      {dialog?.type === 'edit' && (
        <EditUserDialog
          user={dialog.user}
          isSelf={dialog.user.id === currentUser?.id}
          onClose={closeDialog}
          onSaved={(user) => setNotice({ tone: 'ok', text: t('adminUsers.saved', { name: fullName(user) }) })}
          onRequestDelete={(user) => setDialog({ type: 'delete', user })}
        />
      )}
      {dialog?.type === 'delete' && (
        <DeleteUserDialog
          user={dialog.user}
          onClose={closeDialog}
          onDeleted={(user) => {
            closeDialog()
            setNotice({ tone: 'ok', text: t('adminUsers.deleted', { name: fullName(user) }) })
          }}
        />
      )}
      {dialog?.type === 'reset' && <ResetPasswordDialog user={dialog.user} onClose={closeDialog} />}
      {dialog?.type === 'suspend' && (
        <SuspendUserDialog
          user={dialog.user}
          onClose={closeDialog}
          onSuspended={(user) => {
            closeDialog()
            setNotice({ tone: 'ok', text: t('adminUsers.suspended', { name: fullName(user) }) })
          }}
        />
      )}
    </div>
  )
}

/** กล่องข้อความสถานะ (กำลังโหลด / ไม่พบ / ผิดพลาด) — มือถือเป็นการ์ดของตัวเอง จอใหญ่อยู่ในการ์ดใหญ่ */
function StateMessage({ children }: { children: ReactNode }) {
  return (
    <div
      className={
        'flex flex-col items-start gap-4 rounded-card border border-line bg-surface px-5 py-8 ' +
        'text-[15px] leading-[1.6] text-ink-muted lg:rounded-none lg:border-0 lg:px-6 lg:py-12'
      }
    >
      {children}
    </div>
  )
}
