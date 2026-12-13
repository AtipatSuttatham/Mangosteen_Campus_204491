/**
 * test หน้าทำแบบทดสอบ (ขั้น 5.6 ข — UC-16)
 * - แสดงทุกข้อในหน้าเดียว + รายการข้อ (ขฟ1) ; ตอบแล้วบันทึกทันที + สถานะการบันทึก (ขท1)
 * - ยืนยันส่ง: บอกข้อที่ยังตอบไม่ครบ → ส่ง → กลับหน้าก่อนเริ่มพร้อมแถบ "ส่งคำตอบแล้ว"
 * - นาฬิกา: เวลาที่เหลือมาจาก server_now (ไม่ใช่นาฬิกาเครื่อง) ; < 1 นาทีขึ้นแถบเตือน ; ครบเวลา → ส่งให้ + หน้าต่างหมดเวลา
 * - การทำที่ส่งไปแล้ว → กลับหน้าก่อนเริ่ม ; ไม่ใช่การทำของแบบทดสอบนี้ → ไม่พบ
 * แทนที่ฟังก์ชันเรียก API ด้วยตัวปลอม ; ข้อมูลสมมติทั้งหมด
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../api/client'
import * as coursesApi from '../../../api/courses'
import * as studentQuizzesApi from '../../../api/studentQuizzes'
import QuizTakePage from './QuizTakePage'
import StudentQuizPage from './StudentQuizPage'
import { makeFullAttempt, makeQuizDetail } from './testData'

vi.mock('../../../api/courses', async (importOriginal) => ({
  ...(await importOriginal<typeof coursesApi>()),
  fetchStudentCourse: vi.fn(),
}))
vi.mock('../../../api/studentQuizzes', async (importOriginal) => ({
  ...(await importOriginal<typeof studentQuizzesApi>()),
  fetchStudentQuiz: vi.fn(),
  fetchAttempt: vi.fn(),
  saveAnswer: vi.fn(),
  submitAttempt: vi.fn(),
}))
const fetchStudentCourse = vi.mocked(coursesApi.fetchStudentCourse)
const fetchStudentQuiz = vi.mocked(studentQuizzesApi.fetchStudentQuiz)
const fetchAttempt = vi.mocked(studentQuizzesApi.fetchAttempt)
const saveAnswer = vi.mocked(studentQuizzesApi.saveAnswer)
const submitAttempt = vi.mocked(studentQuizzesApi.submitAttempt)

const course = {
  id: 5,
  academic_year: 2569,
  semester: 1 as const,
  code: '204111',
  name: 'Python พื้นฐาน',
  description: '',
  teacher: { id: 7, first_name: 'กมล', last_name: 'ศรีวงศ์', is_active: true },
  is_closed: false,
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchStudentCourse.mockResolvedValue(course)
  fetchStudentQuiz.mockResolvedValue(makeQuizDetail(1, { title: 'แบบทดสอบเรื่องเงื่อนไข', max_attempts: 3 }))
  saveAnswer.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

function renderAt(path = '/courses/5/quizzes/1/attempts/41', options: { fakeTimers?: boolean } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: '/courses/:courseId/quizzes/:quizId/attempts/:attemptId', element: <QuizTakePage /> },
      { path: '/courses/:courseId/quizzes/:quizId/*', element: <StudentQuizPage /> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  const user = options.fakeTimers
    ? userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    : userEvent.setup()
  return { user, router }
}

describe('หน้าทำแบบทดสอบ', () => {
  it('ทุกข้อในหน้าเดียว + หัวหน้า (วิชา / ชื่อ / ครั้งที่ / เวลาที่เหลือจากนาฬิกาเซิร์ฟเวอร์)', async () => {
    fetchAttempt.mockResolvedValue(makeFullAttempt(41))
    renderAt()
    expect(
      await screen.findByRole('heading', { level: 1, name: 'แบบทดสอบเรื่องเงื่อนไข' }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2, name: /^ข้อ \d$/ })).toHaveLength(3)
    expect(await screen.findByText('ทำครั้งที่ 2 จาก 3')).toBeInTheDocument()
    expect(await screen.findByText('Python พื้นฐาน')).toBeInTheDocument()
    // server_now ห่าง due_at 12:05 — นาฬิกาเครื่องใน test เป็นวันนี้จริง ห่างไกล แต่หน้าใช้ผลต่างจากเซิร์ฟเวอร์
    expect(screen.getByRole('timer')).toHaveAccessibleName(/เหลือเวลา 12:0[45]/)
    expect(screen.getByText('ตอบครบ 0 จาก 3 ข้อ')).toBeInTheDocument()
  })

  it('เลือกตัวเลือก → บันทึกทันที → "บันทึกแล้ว" + รายการข้อนับเพิ่ม', async () => {
    fetchAttempt.mockResolvedValue(makeFullAttempt(41))
    const { user } = renderAt()
    const first = (await screen.findByRole('heading', { name: 'ข้อ 1' })).closest('section')!
    await user.click(within(first).getByRole('radio', { name: 'ตัวเลือก 2' }))
    expect(saveAnswer).toHaveBeenCalledWith(5, 41, 1, { choice: 12 })
    expect(await within(first).findByText('บันทึกแล้ว')).toBeInTheDocument()
    expect(screen.getByText('ตอบครบ 1 จาก 3 ข้อ')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'ข้อ 1 ตอบแล้ว' }).length).toBeGreaterThan(0)
  })

  it('จับคู่บางคู่ = ตอบยังไม่ครบ ; ล้างคำตอบส่ง null แล้วโฟกัสหัวข้อของข้อ', async () => {
    fetchAttempt.mockResolvedValue(makeFullAttempt(41))
    const { user } = renderAt()
    const matching = (await screen.findByRole('heading', { name: 'ข้อ 3' })).closest('section')!
    await user.selectOptions(within(matching).getByRole('combobox', { name: 'คำตอบของ len("abc")' }), '3')
    expect(saveAnswer).toHaveBeenLastCalledWith(5, 41, 3, { pairs: { '31': '3' } })
    expect(await within(matching).findByText('จับคู่แล้ว 1 จาก 2')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'ข้อ 3 ตอบยังไม่ครบ' }).length).toBeGreaterThan(0)

    await user.click(within(matching).getByRole('button', { name: 'ล้างคำตอบข้อ 3' }))
    expect(saveAnswer).toHaveBeenLastCalledWith(5, 41, 3, null)
    expect(screen.getByRole('heading', { name: 'ข้อ 3' })).toHaveFocus()
  })

  it('บันทึกไม่ได้ → ข้อความแดง + ลองอีกครั้ง', async () => {
    fetchAttempt.mockResolvedValue(makeFullAttempt(41))
    saveAnswer.mockRejectedValueOnce(new ApiError(500, 'server_error'))
    const { user } = renderAt()
    const first = (await screen.findByRole('heading', { name: 'ข้อ 1' })).closest('section')!
    await user.click(within(first).getByRole('radio', { name: 'ตัวเลือก 1' }))
    expect(await within(first).findByText('ยังบันทึกไม่ได้')).toBeInTheDocument()
    await user.click(within(first).getByRole('button', { name: 'ลองอีกครั้ง' }))
    expect(await within(first).findByText('บันทึกแล้ว')).toBeInTheDocument()
    expect(saveAnswer).toHaveBeenCalledTimes(2)
  })

  it('ยืนยันส่ง: บอกข้อที่ยังตอบไม่ครบ ; โฟกัส "กลับไปทำต่อ" ; ส่ง → กลับหน้าก่อนเริ่ม + แถบส่งแล้ว', async () => {
    // โหลดครั้งแรก = กำลังทำ ; โหลดหลังส่ง = ส่งแล้ว (แบบ backend จริง) — เคยพลาด: ล้างแคชก่อนเปลี่ยนหน้า
    // ทำให้หน้าโหลดใหม่ เห็นว่าส่งแล้ว แล้วขึ้นข้อความ "ส่งไปแล้ว" แทน "ส่งคำตอบแล้ว"
    fetchAttempt
      .mockResolvedValueOnce(makeFullAttempt(41, { answers: { '1': { choice: 11 } } }))
      .mockResolvedValue(makeFullAttempt(41, { status: 'submitted' }))
    submitAttempt.mockResolvedValue(makeFullAttempt(41, { status: 'submitted' }))
    const { user, router } = renderAt()
    await screen.findByRole('heading', { name: 'ข้อ 1' })
    await user.click(screen.getAllByRole('button', { name: 'ส่งคำตอบ' })[0]!)

    const dialog = await screen.findByRole('alertdialog', { name: 'ส่งคำตอบตอนนี้?' })
    expect(dialog).toHaveTextContent('ยังตอบไม่ครบ 2 ข้อ')
    expect(within(dialog).getByRole('button', { name: 'ไปที่ข้อ 2' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'กลับไปทำต่อ' })).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: 'ส่งคำตอบ' }))
    expect(submitAttempt).toHaveBeenCalledWith(5, 41)
    expect(await screen.findByText('ส่งคำตอบแล้ว')).toBeInTheDocument()
    expect(screen.queryByText(/ส่งคำตอบครั้งนี้ไปแล้ว/)).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/courses/5/quizzes/1')
  })

  it('"ไปที่ข้อ N" ในหน้าต่างยืนยัน → ปิดหน้าต่าง + โฟกัสหัวข้อของข้อนั้น', async () => {
    fetchAttempt.mockResolvedValue(makeFullAttempt(41))
    const { user } = renderAt()
    await screen.findByRole('heading', { name: 'ข้อ 1' })
    await user.click(screen.getAllByRole('button', { name: 'ส่งคำตอบ' })[0]!)
    await user.click(await screen.findByRole('button', { name: 'ไปที่ข้อ 2' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await vi.waitFor(() => expect(screen.getByRole('heading', { name: 'ข้อ 2' })).toHaveFocus())
  })

  it('เหลือไม่ถึง 1 นาที → นาฬิกาแดง + แถบเตือน ; ครบเวลา → ส่งให้ + หน้าต่างหมดเวลา', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    fetchAttempt.mockResolvedValue(makeFullAttempt(41, { server_now: '2026-11-21T07:19:57Z' }))
    submitAttempt.mockResolvedValue(makeFullAttempt(41, { status: 'auto_submitted' }))
    const { user } = renderAt(undefined, { fakeTimers: true })
    expect(await screen.findByText(/เหลือเวลาไม่ถึง 1 นาที/)).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(4000)
    })
    const dialog = await screen.findByRole('alertdialog', { name: 'หมดเวลาแล้ว' })
    await vi.waitFor(() => expect(submitAttempt).toHaveBeenCalledWith(5, 41))
    expect(dialog).toHaveTextContent('ตอบไว้ 0 จาก 3 ข้อ')

    await user.click(within(dialog).getByRole('button', { name: 'กลับไปหน้าแบบทดสอบ' }))
    expect(await screen.findByText('หมดเวลา ระบบส่งคำตอบที่บันทึกไว้ให้แล้ว')).toBeInTheDocument()
  })

  it('บันทึกแล้วได้ 409 หมดเวลา (นาฬิกาเครื่องช้า) → หน้าต่างหมดเวลา', async () => {
    fetchAttempt.mockResolvedValue(makeFullAttempt(41))
    saveAnswer.mockRejectedValueOnce(new ApiError(409, 'quiz_time_over'))
    submitAttempt.mockResolvedValue(makeFullAttempt(41, { status: 'auto_submitted' }))
    const { user } = renderAt()
    const first = (await screen.findByRole('heading', { name: 'ข้อ 1' })).closest('section')!
    await user.click(within(first).getByRole('radio', { name: 'ตัวเลือก 1' }))
    expect(await screen.findByRole('alertdialog', { name: 'หมดเวลาแล้ว' })).toBeInTheDocument()
  })

  it('การทำที่ส่งไปแล้ว → กลับหน้าก่อนเริ่ม พร้อมบอกว่าส่งไปแล้ว', async () => {
    fetchAttempt.mockResolvedValue(makeFullAttempt(41, { status: 'submitted' }))
    const { router } = renderAt()
    expect(await screen.findByText(/ส่งคำตอบครั้งนี้ไปแล้ว/)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/courses/5/quizzes/1')
  })

  it('ไม่พบ (404) / การทำของแบบทดสอบอื่น → ข้อความไม่พบ', async () => {
    fetchAttempt.mockRejectedValue(new ApiError(404, 'not_found'))
    renderAt()
    expect(await screen.findByText('ไม่พบการทำแบบทดสอบนี้')).toBeInTheDocument()
  })

  it('ไม่จับเวลา → ไม่มีนาฬิกา บอก "ไม่จับเวลา"', async () => {
    fetchAttempt.mockResolvedValue(makeFullAttempt(41, { due_at: null }))
    renderAt()
    expect(await screen.findByText('ไม่จับเวลา')).toBeInTheDocument()
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  })
})
