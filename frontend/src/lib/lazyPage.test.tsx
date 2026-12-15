/**
 * test การโหลดหน้าแยกไฟล์ + การรับมือไฟล์หน้าเก่าหลัง deploy (ขั้น D.2 ช — lib/lazyPage.ts, PageLoading, RouteError)
 *
 * กติกา:
 * - งญ1: ตัวโหลดไม่ขึ้นใน 0.3 วินาทีแรก (เน็ตเร็วไม่เห็นอะไรกระพริบ) ; เกินนั้นขึ้นวงหมุน + ข้อความ
 * - งฎ1: โหลดไฟล์ของหน้าไม่ได้ → โหลดหน้าใหม่อัตโนมัติ 1 ครั้ง ; ภายใน 60 วินาทีไม่โหลดซ้ำ (กันวน)
 *   → แสดงกล่อง "เว็บมีรุ่นใหม่" + ปุ่มโหลดหน้าใหม่ ; error อื่นไม่ใช่เรื่องของกล่องนี้
 */
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Suspense } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PAGE_LOADING_DELAY_MS, PageLoading } from '../components/layout/PageLoading'
import { RouteError } from '../components/layout/RouteError'
import { lazyPage, NewVersionError, RELOAD_KEY, reloadOnce } from './lazyPage'

const reload = vi.fn()

beforeEach(() => {
  sessionStorage.clear()
  reload.mockReset()
  vi.stubGlobal('location', { ...window.location, reload })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('reloadOnce (งฎ1)', () => {
  it('ครั้งแรก → โหลดหน้าใหม่ และจดเวลาไว้', () => {
    expect(reloadOnce(1_000_000)).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem(RELOAD_KEY)).toBe('1000000')
  })

  it('โหลดใหม่ไปแล้วไม่ถึง 60 วินาที → ไม่โหลดซ้ำ (กันรีเฟรชวนไม่จบ)', () => {
    reloadOnce(1_000_000)
    expect(reloadOnce(1_000_000 + 59_000)).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('ผ่านไปเกิน 60 วินาที (เช่น deploy รอบถัดไป) → โหลดใหม่ได้อีก', () => {
    reloadOnce(1_000_000)
    expect(reloadOnce(1_000_000 + 61_000)).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })
})

describe('PageLoading (งญ1)', () => {
  it('ไม่แสดงอะไรใน 0.3 วินาทีแรก แล้วจึงขึ้นตัวโหลดพร้อมข้อความ', () => {
    vi.useFakeTimers()
    render(<PageLoading />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    act(() => vi.advanceTimersByTime(PAGE_LOADING_DELAY_MS))

    expect(screen.getByRole('status')).toHaveTextContent('กำลังโหลดหน้า…')
  })
})

/** วาดหน้าเดียวที่โหลดแยกไฟล์ผ่าน router จริง (มี errorElement แบบเดียวกับแอป) */
function renderLazyRoute(load: () => Promise<{ default: () => React.JSX.Element }>) {
  const Page = lazyPage(load)
  const router = createMemoryRouter([
    {
      path: '/',
      errorElement: <RouteError />,
      element: (
        <Suspense fallback={<PageLoading />}>
          <Page />
        </Suspense>
      ),
    },
  ])
  return render(<RouterProvider router={router} />)
}

describe('lazyPage + RouteError (งฎ1)', () => {
  it('โหลดไฟล์ได้ → แสดงหน้าตามปกติ', async () => {
    renderLazyRoute(() => Promise.resolve({ default: () => <h1>หน้าทดสอบ</h1> }))
    expect(await screen.findByRole('heading', { name: 'หน้าทดสอบ' })).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })

  it('โหลดไฟล์ไม่ได้ครั้งแรก → โหลดหน้าใหม่อัตโนมัติ ไม่แสดงกล่อง', async () => {
    renderLazyRoute(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('heading', { name: 'เว็บมีรุ่นใหม่' })).not.toBeInTheDocument()
  })

  it('โหลดหน้าใหม่ไปแล้วยังไม่ได้ → กล่อง "เว็บมีรุ่นใหม่" (หัวข้อรับโฟกัส) + ปุ่มโหลดหน้าใหม่', async () => {
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
    renderLazyRoute(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))

    const heading = await screen.findByRole('heading', { name: 'เว็บมีรุ่นใหม่' })
    expect(heading).toHaveFocus()
    expect(reload).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'โหลดหน้าใหม่' }))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('NewVersionError เก็บ error เดิมไว้ให้นักพัฒนาดู', () => {
    const cause = new TypeError('x')
    expect(new NewVersionError(cause).cause).toBe(cause)
  })
})
