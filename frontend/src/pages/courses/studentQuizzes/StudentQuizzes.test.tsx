/**
 * test หน้าแบบทดสอบของผู้เรียน (ขั้น 5.6 ก — UC-16)
 * - แท็บ บทเรียน │ แบบทดสอบ + เลขบนแท็บ (ขภ2) ; แท็บแบบทดสอบแบ่ง 3 กลุ่ม ; ชุดที่ยังไม่เปิดกดไม่ได้
 * - แบบทดสอบท้ายบท (ขย2) + หัวบทบอกจำนวน
 * - หน้าก่อนเริ่ม: ข้อมูล 4 ช่อง / เหตุที่เริ่มไม่ได้ / การทำที่ผ่านมา + ครั้งที่นับ / ปุ่มกลับไปหน้าที่กดมา / ไม่พบ
 * แทนที่ฟังก์ชันเรียก API ด้วยตัวปลอม ; ข้อมูลสมมติทั้งหมด
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../api/client'
import * as contentApi from '../../../api/content'
import * as coursesApi from '../../../api/courses'
import * as studentQuizzesApi from '../../../api/studentQuizzes'
import { makeContent } from '../content/testData'
import StudentCoursePage from '../StudentCoursePage'
import StudentQuizPage from './StudentQuizPage'
import { makeAttempt, makeFullAttempt, makeQuizDetail, makeStudentQuiz } from './testData'

vi.mock('../../../api/courses', async (importOriginal) => ({
  ...(await importOriginal<typeof coursesApi>()),
  fetchStudentCourse: vi.fn(),
}))
vi.mock('../../../api/content', async (importOriginal) => ({
  ...(await importOriginal<typeof contentApi>()),
  fetchStudentModules: vi.fn(),
}))
vi.mock('../../../api/studentQuizzes', async (importOriginal) => ({
  ...(await importOriginal<typeof studentQuizzesApi>()),
  fetchStudentQuizzes: vi.fn(),
  fetchStudentQuiz: vi.fn(),
  startAttempt: vi.fn(),
}))
const fetchStudentCourse = vi.mocked(coursesApi.fetchStudentCourse)
const fetchStudentModules = vi.mocked(contentApi.fetchStudentModules)
const fetchStudentQuizzes = vi.mocked(studentQuizzesApi.fetchStudentQuizzes)
const fetchStudentQuiz = vi.mocked(studentQuizzesApi.fetchStudentQuiz)
const startAttempt = vi.mocked(studentQuizzesApi.startAttempt)

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: '/courses/:courseId/*', element: <StudentCoursePage /> },
      { path: '/courses/:courseId/quizzes/:quizId/*', element: <StudentQuizPage /> },
      { path: '/courses/:courseId/quizzes/:quizId/attempts/:attemptId', element: <p>หน้าทำแบบทดสอบ</p> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), router }
}

const course = {
  id: '204111-1-2569',
  academic_year: 2569,
  semester: 1 as const,
  code: '204111',
  name: 'Python พื้นฐาน',
  description: '',
  teacher: { id: 7, first_name: 'กมล', last_name: 'ศรีวงศ์', is_active: true },
  is_closed: false,
}

const quizzes = [
  makeStudentQuiz(1, {
    title: 'แบบทดสอบเรื่องเงื่อนไข',
    module: 30,
    module_title: 'โครงสร้างควบคุม',
    attempt_count: 2,
    attempts_left: 1,
    best_score: '7.50',
    available_until: '2026-11-30T16:59:00Z',
  }),
  makeStudentQuiz(2, {
    title: 'สอบย่อยครั้งที่ 2',
    state: 'not_yet_open',
    available_from: '2026-12-05T02:00:00Z',
  }),
  makeStudentQuiz(3, {
    title: 'สอบย่อยครั้งที่ 1',
    state: 'done',
    max_attempts: 1,
    attempt_count: 1,
    best_score: '6.00',
  }),
  makeStudentQuiz(4, {
    title: 'แบบฝึกหัด',
    module: 30,
    max_attempts: null,
    attempts_left: null,
    state: 'in_progress',
    attempt_count: 1,
  }),
]

beforeEach(() => {
  vi.resetAllMocks()
  fetchStudentCourse.mockResolvedValue(course)
  fetchStudentModules.mockResolvedValue([
    { id: 10, title: 'ก้าวแรกกับ Python', description: '', contents: [makeContent(100)] },
    { id: 30, title: 'โครงสร้างควบคุม', description: '', contents: [makeContent(101), makeContent(102)] },
  ])
  fetchStudentQuizzes.mockResolvedValue(quizzes)
})

describe('แท็บแบบทดสอบของผู้เรียน (ขภ2)', () => {
  it('มีแท็บ บทเรียน │ แบบทดสอบ + เลขจำนวนชุด', async () => {
    renderAt('/courses/204111-1-2569/quizzes')
    const tabs = await screen.findByRole('navigation', { name: 'ส่วนของรายวิชา' })
    expect(within(tabs).getByRole('link', { name: 'บทเรียน' })).toHaveAttribute(
      'href',
      '/courses/204111-1-2569',
    )
    expect(await within(tabs).findByRole('link', { name: 'แบบทดสอบ4' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('แบ่ง 3 กลุ่ม: กำลังทำขึ้นก่อนในกลุ่มทำได้ตอนนี้ ; ข้อมูลในแถวใช้เลขบทของผู้เรียน', async () => {
    renderAt('/courses/204111-1-2569/quizzes')
    const now = (await screen.findByRole('heading', { name: 'ทำได้ตอนนี้2' })).closest('section')!
    const rows = within(now).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('แบบฝึกหัด')
    expect(rows[0]).toHaveTextContent('กำลังทำ')
    expect(rows[0]).toHaveTextContent('ทำแล้ว 1 ครั้ง')
    expect(rows[1]).toHaveTextContent('บทที่ 2')
    expect(rows[1]).toHaveTextContent('คะแนนที่นับ 7.5 / 10')
    expect(rows[1]).toHaveTextContent('ทำแล้ว 2 จาก 3 ครั้ง')
    expect(rows[1]).toHaveTextContent('เปิดถึง 30 พ.ย. 2569 23:59')
    expect(screen.getByRole('heading', { name: 'ยังไม่เปิดให้ทำ1' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'ทำครบแล้วหรือปิดแล้ว1' })).toBeInTheDocument()
  })

  it('ชุดที่ทำได้เป็นลิงก์ไปหน้าก่อนเริ่ม ; ชุดที่ยังไม่เปิดกดไม่ได้ (ยังไม่มีอะไรให้ดู)', async () => {
    renderAt('/courses/204111-1-2569/quizzes')
    const link = await screen.findByRole('link', { name: /แบบทดสอบเรื่องเงื่อนไข/ })
    expect(link).toHaveAttribute('href', '/courses/204111-1-2569/quizzes/1')
    const soon = screen.getByText('สอบย่อยครั้งที่ 2')
    expect(soon.closest('a')).toBeNull()
    expect(soon.closest('li')).toHaveTextContent('ยังไม่ถึงเวลาเปิด')
    expect(soon.closest('li')).toHaveTextContent('เปิดให้ทำ 5 ธ.ค. 2569 09:00')
  })

  it('ยังไม่มีแบบทดสอบ → กล่องว่าง', async () => {
    fetchStudentQuizzes.mockResolvedValue([])
    renderAt('/courses/204111-1-2569/quizzes')
    expect(await screen.findByRole('heading', { name: 'ยังไม่มีแบบทดสอบ' })).toBeInTheDocument()
  })

  it('โหลดไม่สำเร็จ → บอกเหตุ + ปุ่มลองอีกครั้ง', async () => {
    fetchStudentQuizzes.mockRejectedValueOnce(new ApiError(500, 'server_error'))
    const { user } = renderAt('/courses/204111-1-2569/quizzes')
    expect(await screen.findByText('โหลดแบบทดสอบไม่สำเร็จ')).toBeInTheDocument()
    fetchStudentQuizzes.mockResolvedValue(quizzes)
    await user.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }))
    expect(await screen.findByRole('heading', { name: 'ทำได้ตอนนี้2' })).toBeInTheDocument()
  })

  it('ที่อยู่ของผู้สอน (/students) → ไม่พบรายวิชา', async () => {
    renderAt('/courses/204111-1-2569/students')
    expect(await screen.findByText('ไม่พบรายวิชา')).toBeInTheDocument()
    expect(fetchStudentCourse).not.toHaveBeenCalled()
  })
})

describe('แบบทดสอบท้ายบท (ขย2)', () => {
  it('หัวบทบอกจำนวน ; เปิดบทแล้วเห็นแบบทดสอบใต้หัวข้อ "แบบทดสอบของบทนี้" (ไม่บอกเลขบทซ้ำ)', async () => {
    const { user } = renderAt('/courses/204111-1-2569')
    const toggle = await screen.findByRole('button', { name: /โครงสร้างควบคุม/ })
    expect(toggle).toHaveTextContent('2 รายการ และแบบทดสอบ 2 ชุด')
    expect(screen.getByRole('button', { name: /ก้าวแรกกับ Python/ })).toHaveTextContent('1 รายการ')
    await user.click(toggle)
    const section = screen.getByRole('heading', { name: 'แบบทดสอบของบทนี้' }).closest('section')!
    const rows = within(section).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).not.toHaveTextContent('บทที่')
    expect(within(rows[0]!).getByRole('link')).toHaveAttribute('href', '/courses/204111-1-2569/quizzes/1')
  })

  it('กดแบบทดสอบจากบทเรียน → ปุ่มกลับของหน้าก่อนเริ่มพากลับบทเรียน', async () => {
    fetchStudentQuiz.mockResolvedValue(makeQuizDetail(1, { title: 'แบบทดสอบเรื่องเงื่อนไข' }))
    const { user } = renderAt('/courses/204111-1-2569')
    await user.click(await screen.findByRole('button', { name: /โครงสร้างควบคุม/ }))
    await user.click(screen.getByRole('link', { name: /แบบทดสอบเรื่องเงื่อนไข/ }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'แบบทดสอบเรื่องเงื่อนไข' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Python พื้นฐาน' })).toHaveAttribute(
      'href',
      '/courses/204111-1-2569',
    )
  })
})

describe('หน้าก่อนเริ่มทำ', () => {
  it('ข้อมูล 4 ช่อง + บทที่ ; ปุ่มกลับไปแท็บแบบทดสอบเมื่อเปิดตรง ๆ', async () => {
    fetchStudentQuiz.mockResolvedValue(
      makeQuizDetail(1, {
        title: 'แบบทดสอบเรื่องเงื่อนไข',
        description: 'ทบทวน **เงื่อนไข**',
        module: 30,
        module_title: 'โครงสร้างควบคุม',
        attempt_count: 2,
        attempts_left: 1,
        available_until: '2026-11-30T16:59:00Z',
      }),
    )
    renderAt('/courses/204111-1-2569/quizzes/1')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'แบบทดสอบเรื่องเงื่อนไข' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('บทที่ 2 โครงสร้างควบคุม')).toBeInTheDocument()
    expect(screen.getByText('เงื่อนไข').tagName).toBe('STRONG')
    const facts = screen.getByRole('heading', { level: 1 }).closest('section')!.querySelector('dl')!
    expect(facts).toHaveTextContent('เวลาทำ20 นาที')
    expect(facts).toHaveTextContent('คำถาม6 ข้อ10 คะแนน')
    expect(facts).toHaveTextContent('ทำได้3 ครั้งเหลือ 1 ครั้ง')
    expect(facts).toHaveTextContent('เปิดให้ทำถึง30 พ.ย. 2569 23:59')
    expect(await screen.findByRole('link', { name: 'Python พื้นฐาน' })).toHaveAttribute(
      'href',
      '/courses/204111-1-2569/quizzes',
    )
    // ยังไม่เคยทำ → ไม่มีส่วนการทำที่ผ่านมา ; เริ่มได้ → ปุ่มเริ่มทำครั้งถัดไป (ขั้น 5.6 ข) + กติกาเวลา
    expect(screen.queryByRole('heading', { name: 'การทำที่ผ่านมา' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'เริ่มทำครั้งที่ 3' })).toBeInTheDocument()
    expect(screen.getByText(/เมื่อกดเริ่ม นาฬิกาจะเดินทันที/)).toBeInTheDocument()
  })

  it('ไม่จับเวลา / ไม่จำกัดครั้ง / ไม่มีกำหนดปิด', async () => {
    fetchStudentQuiz.mockResolvedValue(
      makeQuizDetail(1, { time_limit_minutes: null, max_attempts: null, attempts_left: null }),
    )
    renderAt('/courses/204111-1-2569/quizzes/1')
    const heading = await screen.findByRole('heading', { level: 1 })
    const facts = heading.closest('section')!.querySelector('dl')!
    expect(facts).toHaveTextContent('เวลาทำไม่จับเวลา')
    expect(facts).toHaveTextContent('ทำได้ไม่จำกัด')
    expect(facts).toHaveTextContent('เปิดให้ทำถึงไม่มีกำหนดปิด')
  })

  it.each([
    [
      { state: 'not_yet_open', available_from: '2026-12-05T02:00:00Z' },
      'ยังไม่ถึงเวลาเปิด เริ่มทำได้ตั้งแต่ 5 ธ.ค. 2569 09:00',
    ],
    [{ state: 'done', attempt_count: 3 }, 'คุณทำแบบทดสอบนี้ครบ 3 ครั้งแล้ว ระบบนับครั้งที่ได้คะแนนสูงสุด'],
    [{ state: 'closed' }, 'แบบทดสอบนี้ปิดแล้ว ดูการทำที่ผ่านมาได้อย่างเดียว'],
  ] as const)('เริ่มทำไม่ได้ → บอกเหตุแทนปุ่มเริ่ม (%o)', async (overrides, message) => {
    fetchStudentQuiz.mockResolvedValue(makeQuizDetail(1, overrides))
    renderAt('/courses/204111-1-2569/quizzes/1')
    expect(await screen.findByText(message)).toBeInTheDocument()
  })

  it('ทำครบแล้ว → ไม่ขึ้น "เหลือ 0 ครั้ง" ; ครั้งที่ส่งแล้วแต่ยังไม่มีคะแนน → "รอตรวจ" แทนขีด', async () => {
    fetchStudentQuiz.mockResolvedValue(
      makeQuizDetail(1, {
        state: 'done',
        max_attempts: 1,
        attempt_count: 1,
        attempts_left: 0,
        attempts: [makeAttempt(1, { score: null, graded_at: null })],
      }),
    )
    renderAt('/courses/204111-1-2569/quizzes/1')
    const heading = await screen.findByRole('heading', { level: 1 })
    const facts = heading.closest('section')!.querySelector('dl')!
    expect(facts).toHaveTextContent('ทำได้1 ครั้ง')
    expect(facts).not.toHaveTextContent('เหลือ')
    const table = screen.getByRole('table')
    expect(within(table).getByText('รอตรวจ')).toBeInTheDocument()
  })

  it('วิชาปิดแล้ว → บอกว่ารายวิชาปิด', async () => {
    fetchStudentCourse.mockResolvedValue({ ...course, is_closed: true })
    fetchStudentQuiz.mockResolvedValue(makeQuizDetail(1, { state: 'closed' }))
    renderAt('/courses/204111-1-2569/quizzes/1')
    expect(await screen.findByText('รายวิชานี้ปิดแล้ว ดูการทำที่ผ่านมาได้อย่างเดียว')).toBeInTheDocument()
  })

  it('การทำที่ผ่านมา: สถานะ + คะแนน + ป้าย ★ ครั้งที่นับอยู่ที่ครั้งที่ได้สูงสุด ; ครั้งที่ค้างอยู่ไม่มีเวลาส่ง / คะแนน', async () => {
    fetchStudentQuiz.mockResolvedValue(
      makeQuizDetail(1, {
        attempt_count: 3,
        attempts: [
          makeAttempt(3, { status: 'in_progress', submitted_at: null, score: null, graded_at: null }),
          makeAttempt(2, { score: '7.50', submitted_at: '2026-11-21T03:14:00Z' }),
          makeAttempt(1, { status: 'auto_submitted', score: '6.50', submitted_at: '2026-11-20T07:20:00Z' }),
        ],
      }),
    )
    renderAt('/courses/204111-1-2569/quizzes/1')
    const table = await screen.findByRole('table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('3—กำลังทำ—')
    expect(rows[1]).toHaveTextContent('221 พ.ย. 2569 10:14ส่งแล้วครั้งที่นับ7.5 / 10')
    expect(rows[2]).toHaveTextContent('120 พ.ย. 2569 14:20ส่งอัตโนมัติเมื่อหมดเวลา6.5 / 10')
    expect(rows[2]).not.toHaveTextContent('ครั้งที่นับ')
    // ดูผล (ขั้น 5.7 ก): เฉพาะครั้งที่ส่งแล้ว → หน้าผลที่ที่อยู่ของการทำครั้งนั้น
    expect(within(rows[0]!).queryByRole('link')).not.toBeInTheDocument()
    expect(within(rows[1]!).getByRole('link', { name: 'ดูผลการทำครั้งที่ 2' })).toHaveAttribute(
      'href',
      '/courses/204111-1-2569/quizzes/1/attempts/2',
    )
  })

  it('ไม่พบแบบทดสอบ (404) → ข้อความไม่พบ', async () => {
    fetchStudentQuiz.mockRejectedValue(new ApiError(404, 'not_found'))
    renderAt('/courses/204111-1-2569/quizzes/9')
    expect(await screen.findByText('ไม่พบแบบทดสอบ')).toBeInTheDocument()
  })

  it('ที่อยู่ย่อยของผู้สอน (/questions) → ไม่พบ โดยไม่ถาม backend', async () => {
    renderAt('/courses/204111-1-2569/quizzes/1/questions')
    expect(await screen.findByText('ไม่พบแบบทดสอบ')).toBeInTheDocument()
    expect(fetchStudentQuiz).not.toHaveBeenCalled()
  })
})

describe('ปุ่มเริ่มทำ / ทำต่อ (ขั้น 5.6 ข)', () => {
  it('กดเริ่ม → ถามยืนยัน → backend สร้างการทำ → ไปหน้าทำของครั้งนั้น', async () => {
    fetchStudentQuiz.mockResolvedValue(makeQuizDetail(1))
    startAttempt.mockResolvedValue({ attempt: makeFullAttempt(41), created: true })
    const { user, router } = renderAt('/courses/204111-1-2569/quizzes/1')
    await user.click(await screen.findByRole('button', { name: 'เริ่มทำครั้งที่ 1' }))
    expect(startAttempt).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'เริ่มทำ' }))
    expect(await screen.findByText('หน้าทำแบบทดสอบ')).toBeInTheDocument()
    expect(startAttempt).toHaveBeenCalledWith('204111-1-2569', 1)
    expect(router.state.location.pathname).toBe('/courses/204111-1-2569/quizzes/1/attempts/41')
  })

  it('เริ่มไม่ได้ (409 — เช่นผู้สอนเพิ่งปิด) → บอกเหตุ + โหลดข้อมูลใหม่', async () => {
    fetchStudentQuiz.mockResolvedValue(makeQuizDetail(1))
    startAttempt.mockRejectedValue(new ApiError(409, 'quiz_closed'))
    const { user } = renderAt('/courses/204111-1-2569/quizzes/1')
    await user.click(await screen.findByRole('button', { name: 'เริ่มทำครั้งที่ 1' }))
    await user.click(screen.getByRole('button', { name: 'เริ่มทำ' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(fetchStudentQuiz.mock.calls.length).toBeGreaterThan(1)
  })

  it('ยืนยันก่อนเริ่มทุกครั้ง (คส1): ครั้งที่ 2 บอกเวลา + ครั้งที่เหลือ ; กด "ยกเลิก" → ไม่เริ่ม', async () => {
    fetchStudentQuiz.mockResolvedValue(
      makeQuizDetail(1, { time_limit_minutes: 20, max_attempts: 3, attempt_count: 1, attempts_left: 2 }),
    )
    const { user } = renderAt('/courses/204111-1-2569/quizzes/1')
    await user.click(await screen.findByRole('button', { name: 'เริ่มทำครั้งที่ 2' }))

    const dialog = screen.getByRole('alertdialog', { name: 'เริ่มทำครั้งที่ 2?' })
    expect(within(dialog).getByText(/มีเวลา 20 นาที นาฬิกาเดินทันทีที่เริ่ม/)).toBeInTheDocument()
    expect(within(dialog).getByText(/หลังเริ่มครั้งนี้ จะทำได้อีก 1 ครั้ง/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'ยกเลิก' })).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: 'ยกเลิก' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(startAttempt).not.toHaveBeenCalled()
  })

  it('มีการทำค้าง → ปุ่ม "ทำต่อ" เป็นลิงก์ไปหน้าทำของครั้งนั้น (ไม่สร้างครั้งใหม่)', async () => {
    fetchStudentQuiz.mockResolvedValue(
      makeQuizDetail(1, { state: 'in_progress', in_progress_attempt: 41, attempt_count: 1 }),
    )
    renderAt('/courses/204111-1-2569/quizzes/1')
    expect(await screen.findByRole('link', { name: 'ทำต่อ' })).toHaveAttribute(
      'href',
      '/courses/204111-1-2569/quizzes/1/attempts/41',
    )
    expect(screen.queryByRole('button', { name: /เริ่มทำ/ })).not.toBeInTheDocument()
  })

  it('เริ่มไม่ได้ (ทำครบแล้ว) → ไม่มีปุ่มเริ่ม', async () => {
    fetchStudentQuiz.mockResolvedValue(
      makeQuizDetail(1, { state: 'done', attempts_left: 0, attempt_count: 3 }),
    )
    renderAt('/courses/204111-1-2569/quizzes/1')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('button', { name: /เริ่มทำ/ })).not.toBeInTheDocument()
  })
})
