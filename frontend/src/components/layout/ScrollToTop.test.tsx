/**
 * test กติกา "เปิดหน้าใหม่แล้วเริ่มที่บนสุด" (ScrollToTop — ขั้น 5.11)
 * (test ว่าแอปจริงวางตัวนี้ไว้แล้วอยู่ใน auth/auth-flow.test.tsx ซึ่งใช้แผนที่หน้าจริง)
 */
import { act, render } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { ScrollToTop } from './ScrollToTop'

let scrollTo: MockInstance<typeof window.scrollTo>

beforeEach(() => {
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      {
        element: (
          <>
            <ScrollToTop />
            <Outlet />
          </>
        ),
        children: [{ path: '*', element: null }],
      },
    ],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
  return router
}

describe('ScrollToTop', () => {
  it('กดไปหน้าใหม่ → เลื่อนขึ้นบนสุด 1 ครั้ง ; เปิดเว็บครั้งแรกไม่เลื่อน', async () => {
    const router = renderAt('/courses/1')
    expect(scrollTo).not.toHaveBeenCalled()

    await act(() => router.navigate('/courses/1/quizzes/2'))

    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 })
  })

  it('กดย้อนกลับ → ไม่เลื่อน (เบราว์เซอร์พากลับตำแหน่งเดิม)', async () => {
    const router = renderAt('/courses/1')
    await act(() => router.navigate('/profile'))
    scrollTo.mockClear()

    await act(() => router.navigate(-1))

    expect(router.state.location.pathname).toBe('/courses/1')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('เปลี่ยนแค่ตัวกรอง / เลขหน้าใน ?… → ไม่เลื่อน', async () => {
    const router = renderAt('/users')

    await act(() => router.navigate('/users?page=2'))

    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('แทนที่อยู่เดิม (เช่น แก้รหัสวิชาในหน้าตั้งค่า) → ไม่เลื่อน ; แต่เข้าสู่ระบบเสร็จ → เลื่อน', async () => {
    const router = renderAt('/courses/a/settings')
    await act(() => router.navigate('/courses/b/settings', { replace: true }))
    expect(scrollTo).not.toHaveBeenCalled()

    await act(() => router.navigate('/login', { replace: true }))
    await act(() => router.navigate('/', { replace: true }))
    expect(scrollTo).toHaveBeenCalledTimes(2)
  })
})
