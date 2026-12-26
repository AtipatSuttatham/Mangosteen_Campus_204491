/**
 * test การเข้าสู่ระบบแบบครบเส้นทาง: AuthProvider + ยามหน้าประตู + router + หน้าชั่วคราว
 * ไม่เรียก backend จริง: แทนที่ fetch ด้วย "backend ปลอม" ที่ตอบตามที่อยู่
 */
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryRouter, Route, RouterProvider, Routes } from 'react-router'
import { fetchMe } from '../api/auth'
import LoginPage from '../pages/LoginPage'
import { appRoutes } from '../router'
import { AUTH_CHANNEL_NAME, AuthProvider } from './AuthProvider'
import { RedirectIfAuthed, RequireAuth } from './guards'
import { setAccessToken } from './session'

/** ผู้ใช้ตัวอย่าง (ข้อมูลสมมติ) */
const STUDENT = {
  id: 3,
  email: 'student@example.com',
  student_or_staff_id: '690000001',
  role: 'student' as const,
  first_name: 'สมใจ',
  last_name: 'รักเรียน',
  avatar_url: null,
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}
const UNAUTHORIZED = () => json({ code: 'authentication_failed', detail: 'x' }, 401)

/**
 * backend ปลอม
 * - hasSession: มี cookie ที่ใช้แลกบัตรได้ไหม
 * - meExpired: GET me/ ตอบ 401 (จำลองบัตรหมดอายุกลางคัน) จนกว่าจะเข้าสู่ระบบใหม่
 */
function fakeBackend(options: { hasSession: boolean; meExpired?: boolean }) {
  let hasSession = options.hasSession
  const calls: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString()
    calls.push(url)
    if (url.endsWith('/auth/refresh/')) {
      return hasSession ? json({ access: 'access-1', user: STUDENT }) : UNAUTHORIZED()
    }
    if (url.endsWith('/auth/login/')) {
      const body = JSON.parse(String(init?.body)) as { identifier: string; password: string }
      if (body.identifier === '690000001' && body.password === 'correct-pass') {
        hasSession = true
        options.meExpired = false
        return json({ access: 'access-1', user: STUDENT })
      }
      return json({ code: 'invalid_credentials', detail: 'x' }, 400)
    }
    if (url.endsWith('/auth/logout/')) {
      hasSession = false
      return new Response(null, { status: 204 })
    }
    if (url.endsWith('/auth/me/')) {
      if (options.meExpired) {
        hasSession = false
        return UNAUTHORIZED()
      }
      return json(STUDENT)
    }
    return json({ code: 'not_found', detail: 'x' }, 404)
  })
  return { calls }
}

/** ช่องสื่อสารระหว่างแท็บแบบปลอม — เก็บทุกช่องที่เปิดไว้ ส่งข้อความหาได้ */
class FakeChannel {
  static instances: FakeChannel[] = []
  readonly name: string
  onmessage: ((event: MessageEvent) => void) | null = null
  posted: unknown[] = []
  constructor(name: string) {
    this.name = name
    FakeChannel.instances.push(this)
  }
  postMessage(data: unknown) {
    this.posted.push(data)
  }
  close() {}
  /**
   * จำลองข้อความที่มาจากแท็บอื่น — ห่อด้วย act() ให้ React ทำงานที่ตามมาให้เสร็จก่อนตรวจผล
   * (data router จัดการเปลี่ยนหน้าเป็นงานรอคิว ; นอก act() เครื่อง CI ที่ช้าอาจทำไม่ทันเวลารอ)
   */
  receive(data: unknown) {
    act(() => {
      this.onmessage?.(new MessageEvent('message', { data }))
    })
  }
}

/** หน้าทดสอบ: เรียก GET me ตอนเปิด (ใช้จำลองบัตรหมดอายุกลางคันระหว่างดึงข้อมูล) */
function FetchMePage() {
  const { data } = useQuery({ queryKey: ['me'], queryFn: fetchMe })
  return <p>{data?.email}</p>
}

/**
 * วาดแอปที่ที่อยู่ที่กำหนด (ใช้แผนที่หน้าจริงของแอป ใน router แบบหน่วยความจำ — โครงเดียวกับ Root.tsx)
 * ส่ง <Routes> ของ test เองได้ (เช่น หน้าทดสอบที่เรียก API) — วางเป็นหน้าเดียวที่รับทุกที่อยู่
 */
function renderApp(path: string, routes?: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(routes ? [{ path: '*', element: routes }] : appRoutes, {
    initialEntries: [path],
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

/** กรอกและส่งฟอร์มเข้าสู่ระบบ */
async function submitLogin(identifier: string, password: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('รหัสนักศึกษา/รหัสพนักงาน หรืออีเมล'), identifier)
  await user.type(screen.getByLabelText('รหัสผ่าน'), password)
  await user.click(screen.getByRole('button', { name: 'เข้าสู่ระบบ' }))
}

beforeEach(() => {
  FakeChannel.instances = []
  vi.stubGlobal('BroadcastChannel', FakeChannel)
})

afterEach(() => {
  setAccessToken(null)
  vi.unstubAllGlobals()
})

describe('เปิดหน้าเว็บ', () => {
  it('ระหว่างตรวจบัตร → พื้นว่าง (aria-busy) ไม่แสดงหน้าใดก่อน', async () => {
    // backend ยังไม่ตอบ (ตอบทีหลังด้วย respond) — ต้องให้ตอบก่อนจบข้อ ไม่งั้นการแลกบัตรที่ค้าง
    // จะถูกใช้ต่อในข้อถัดไป (ตัวแลกบัตรรวมคำขอที่กำลังทำอยู่ให้เป็นครั้งเดียว)
    let respond: (response: Response) => void = () => {}
    vi.spyOn(globalThis, 'fetch').mockReturnValue(
      new Promise<Response>((resolve) => {
        respond = resolve
      }),
    )

    renderApp('/')

    expect(screen.getByText('กำลังโหลด').parentElement).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()

    respond(UNAUTHORIZED())
    expect(await screen.findByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeInTheDocument()
  })

  it('มี cookie ที่ใช้ได้ → ยังอยู่ในระบบ ไม่ต้อง login ซ้ำ', async () => {
    fakeBackend({ hasSession: true })

    renderApp('/')

    expect(await screen.findByRole('heading', { name: 'สวัสดี สมใจ' })).toBeInTheDocument()
  })

  it('ไม่มี cookie → ไปหน้าเข้าสู่ระบบ (ไม่มีข้อความหมดเวลา)', async () => {
    fakeBackend({ hasSession: false })

    renderApp('/')

    expect(await screen.findByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeInTheDocument()
    expect(screen.queryByText('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบอีกครั้ง')).not.toBeInTheDocument()
  })

  it('ที่อยู่ที่ไม่มีจริง → พากลับหน้าแรก', async () => {
    fakeBackend({ hasSession: true })

    renderApp('/abc')

    expect(await screen.findByRole('heading', { name: 'สวัสดี สมใจ' })).toBeInTheDocument()
  })
})

describe('เข้าสู่ระบบ', () => {
  it('เข้าหน้าที่ต้อง login → ไปหน้าเข้าสู่ระบบ → login แล้วกลับหน้าเดิม', async () => {
    fakeBackend({ hasSession: false })
    renderApp('/profile')

    await submitLogin('690000001', 'correct-pass')

    expect(await screen.findByRole('heading', { level: 1, name: 'ข้อมูลส่วนตัว' })).toBeInTheDocument()
    expect(await screen.findByDisplayValue('student@example.com')).toBeInTheDocument()
  })

  it('รหัสผิด → แสดงข้อความรวมตาม wireframe และยังอยู่หน้าเดิม', async () => {
    fakeBackend({ hasSession: false })
    renderApp('/login')

    await submitLogin('690000001', 'wrong')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'รหัสหรืออีเมล หรือรหัสผ่านไม่ถูกต้อง ตรวจสอบแล้วลองอีกครั้ง',
    )
    expect(screen.getByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeInTheDocument()
  })

  it('เข้าสู่ระบบอยู่แล้วแต่เปิด /login → พาไปหน้าแรก', async () => {
    fakeBackend({ hasSession: true })

    renderApp('/login')

    expect(await screen.findByRole('heading', { name: 'สวัสดี สมใจ' })).toBeInTheDocument()
  })
})

describe('ออกจากระบบ / ถูกให้ออก', () => {
  it('กดออกจากระบบ → ไปหน้าเข้าสู่ระบบ และบอกแท็บอื่น', async () => {
    fakeBackend({ hasSession: true })
    renderApp('/')

    await userEvent.setup().click(await screen.findByRole('button', { name: 'ออกจากระบบ' }))

    expect(await screen.findByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeInTheDocument()
    const channel = FakeChannel.instances.find((c) => c.name === AUTH_CHANNEL_NAME)
    expect(channel?.posted).toContainEqual({ type: 'logout' })
  })

  it('กดออกจากระบบเอง แล้วเข้าสู่ระบบใหม่ในแท็บเดิม → หน้าแรก ไม่ใช่หน้าที่คนก่อนเปิดค้างไว้ (ขั้น 5.11)', async () => {
    fakeBackend({ hasSession: true })
    renderApp('/profile')
    await userEvent.setup().click(await screen.findByRole('button', { name: 'ออกจากระบบ' }))

    await submitLogin('690000001', 'correct-pass')

    expect(await screen.findByRole('heading', { name: 'สวัสดี สมใจ' })).toBeInTheDocument()
  })

  it('แท็บอื่นกดออกจากระบบ แล้วเข้าสู่ระบบใหม่ในแท็บนี้ → หน้าแรกเช่นกัน (ขั้น 5.11)', async () => {
    fakeBackend({ hasSession: true })
    renderApp('/profile')
    await screen.findByRole('heading', { level: 1, name: 'ข้อมูลส่วนตัว' })
    FakeChannel.instances.at(-1)?.receive({ type: 'logout' })

    await submitLogin('690000001', 'correct-pass')

    expect(await screen.findByRole('heading', { name: 'สวัสดี สมใจ' })).toBeInTheDocument()
  })

  it('หมดเวลากลางคัน แล้วเข้าสู่ระบบใหม่ → กลับหน้าเดิม (ทำงานต่อได้)', async () => {
    fakeBackend({ hasSession: true, meExpired: true })
    renderApp(
      '/data',
      <Routes>
        <Route path="/" element={<h1>หน้าแรกทดสอบ</h1>} />
        <Route
          path="/login"
          element={
            <RedirectIfAuthed>
              <LoginPage />
            </RedirectIfAuthed>
          }
        />
        <Route
          path="/data"
          element={
            <RequireAuth>
              <FetchMePage />
            </RequireAuth>
          }
        />
      </Routes>,
    )
    await screen.findByText('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบอีกครั้ง')

    await submitLogin('690000001', 'correct-pass')

    expect(await screen.findByText('student@example.com')).toBeInTheDocument()
  })

  it('แท็บอื่นออกจากระบบ → แท็บนี้ไปหน้าเข้าสู่ระบบทันที', async () => {
    fakeBackend({ hasSession: true })
    renderApp('/')
    await screen.findByRole('heading', { name: 'สวัสดี สมใจ' })

    FakeChannel.instances.at(-1)?.receive({ type: 'logout' })

    expect(await screen.findByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeInTheDocument()
  })

  it('แท็บอื่นออกจากระบบทันทีที่หน้าแรกขึ้นจอ (ก่อน effect ของ React ทำงาน) → ยังออกจากระบบ', async () => {
    // จำลองจังหวะที่ทำให้ test ข้างบนตกบน CI เป็นครั้งคราว (3 ครั้ง ต.ค.–พ.ย. 2569):
    // ส่งข้อความทันทีที่หัวข้อหน้าแรกโผล่ใน DOM — ก่อนที่ useEffect หลังวาดหน้าจะได้ทำงาน
    // เดิมสถานะ "เข้าสู่ระบบแล้ว" ใน statusRef อัปเดตใน useEffect → ข้อความถูกทิ้ง ไม่ออกจากระบบ
    fakeBackend({ hasSession: true })
    const observer = new MutationObserver(() => {
      if (screen.queryByRole('heading', { name: 'สวัสดี สมใจ' })) {
        observer.disconnect()
        FakeChannel.instances.at(-1)?.receive({ type: 'logout' })
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    renderApp('/')

    expect(await screen.findByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeInTheDocument()
    observer.disconnect()
  })

  it('แท็บอื่นแก้ข้อมูลส่วนตัว → ชื่อในแท็บนี้เปลี่ยนตาม (ไม่ต้องรีเฟรช)', async () => {
    fakeBackend({ hasSession: true })
    renderApp('/')
    await screen.findByRole('heading', { name: 'สวัสดี สมใจ' })

    FakeChannel.instances
      .at(-1)
      ?.receive({ type: 'user-updated', user: { ...STUDENT, first_name: 'สมหญิง' } })

    expect(await screen.findByRole('heading', { name: 'สวัสดี สมหญิง' })).toBeInTheDocument()
  })

  it('ข้อมูลที่แท็บอื่นส่งมาเป็นของผู้ใช้คนอื่น → ไม่เปลี่ยน', async () => {
    fakeBackend({ hasSession: true })
    renderApp('/')
    await screen.findByRole('heading', { name: 'สวัสดี สมใจ' })

    FakeChannel.instances
      .at(-1)
      ?.receive({ type: 'user-updated', user: { ...STUDENT, id: 99, first_name: 'คนอื่น' } })

    await waitFor(() => expect(screen.getByRole('heading', { name: 'สวัสดี สมใจ' })).toBeInTheDocument())
  })

  it('บัตรหมดอายุกลางคันและแลกไม่ได้ → หน้าเข้าสู่ระบบพร้อม "หมดเวลาการใช้งาน"', async () => {
    fakeBackend({ hasSession: true, meExpired: true })

    // หน้าทดสอบที่เรียก API (GET me) ตอนเปิด — จำลองหน้าใดก็ได้ที่ดึงข้อมูลแล้วบัตรใช้ไม่ได้
    renderApp(
      '/data',
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/data"
          element={
            <RequireAuth>
              <FetchMePage />
            </RequireAuth>
          }
        />
      </Routes>,
    )

    expect(await screen.findByText('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบอีกครั้ง')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeInTheDocument()
  })
})

describe('ตำแหน่งเลื่อนของหน้า (ขั้น 5.11)', () => {
  it('กดลิงก์ไปหน้าอื่นในแอปจริง → หน้าใหม่เริ่มที่บนสุด (ScrollToTop อยู่ใน router.tsx)', async () => {
    fakeBackend({ hasSession: true })
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    renderApp('/')
    const [link] = await screen.findAllByRole('link', { name: 'ข้อมูลส่วนตัว' })

    await userEvent.setup().click(link as HTMLElement)

    await screen.findByRole('heading', { level: 1, name: 'ข้อมูลส่วนตัว' })
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 })
  })
})

describe('ยามหน้าประตูตามบทบาท', () => {
  it('บทบาทไม่ตรง → กลับหน้าแรก', async () => {
    fakeBackend({ hasSession: true })

    renderApp(
      '/admin-only',
      <Routes>
        <Route path="/" element={<h1>หน้าแรกทดสอบ</h1>} />
        <Route
          path="/admin-only"
          element={
            <RequireAuth roles={['admin']}>
              <h1>หน้าผู้ดูแลระบบ</h1>
            </RequireAuth>
          }
        />
      </Routes>,
    )

    expect(await screen.findByRole('heading', { name: 'หน้าแรกทดสอบ' })).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'หน้าผู้ดูแลระบบ' })).not.toBeInTheDocument(),
    )
  })

  it('ผู้เรียนพิมพ์ที่อยู่ /users เอง → กลับหน้าแรก ไม่เห็นหน้าจัดการผู้ใช้ (ขั้น 2.5)', async () => {
    const { calls } = fakeBackend({ hasSession: true })

    renderApp('/users')

    expect(await screen.findByRole('heading', { name: /สวัสดี/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'จัดการบัญชีผู้ใช้' })).not.toBeInTheDocument()
    // ไม่มีคำขอรายชื่อผู้ใช้ออกไปเลย
    expect(calls.some((url) => url.includes('/admin/users/'))).toBe(false)
  })
})
