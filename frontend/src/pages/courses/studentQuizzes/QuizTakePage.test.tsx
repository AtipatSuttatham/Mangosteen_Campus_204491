/**
 * test หน้าทำแบบทดสอบ (ขั้น 5.6 ข — UC-16)
 * - แสดงทุกข้อในหน้าเดียว + รายการข้อ (ขฟ1) ; ตอบแล้วบันทึกทันที + สถานะการบันทึก (ขท1)
 * - ยืนยันส่ง: บอกข้อที่ยังตอบไม่ครบ → ส่ง → หน้าผลที่ที่อยู่เดิม พร้อมแถบ "ส่งคำตอบแล้ว" (ขั้น 5.7 ก)
 * - นาฬิกา: เวลาที่เหลือมาจาก server_now (ไม่ใช่นาฬิกาเครื่อง) ; < 1 นาทีขึ้นแถบเตือน ; ครบเวลา → ส่งให้ + หน้าต่างหมดเวลา
 * - การทำที่ส่งไปแล้ว → หน้าผล ; ไม่ใช่การทำของแบบทดสอบนี้ → ไม่พบ
 * - หน้าผล (ขั้น 5.7 ก): คะแนน / ครั้งที่นับ / เวลาที่ใช้ / รายการข้อสีตามผล / แสดงเฉพาะคะแนนรวม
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
import { makeAttempt, makeFullAttempt, makeQuizDetail, makeResultAttempt } from './testData'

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
  id: '204111-1-2569',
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

function renderAt(
  path = '/courses/204111-1-2569/quizzes/1/attempts/41',
  options: { fakeTimers?: boolean } = {},
) {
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
    expect(saveAnswer).toHaveBeenCalledWith('204111-1-2569', 41, 1, { choice: 12 })
    expect(await within(first).findByText('บันทึกแล้ว')).toBeInTheDocument()
    expect(screen.getByText('ตอบครบ 1 จาก 3 ข้อ')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'ข้อ 1 ตอบแล้ว' }).length).toBeGreaterThan(0)
  })

  it('จับคู่บางคู่ = ตอบยังไม่ครบ ; ล้างคำตอบส่ง null แล้วโฟกัสหัวข้อของข้อ', async () => {
    fetchAttempt.mockResolvedValue(makeFullAttempt(41))
    const { user } = renderAt()
    const matching = (await screen.findByRole('heading', { name: 'ข้อ 3' })).closest('section')!
    await user.selectOptions(within(matching).getByRole('combobox', { name: 'คำตอบของ len("abc")' }), '3')
    expect(saveAnswer).toHaveBeenLastCalledWith('204111-1-2569', 41, 3, { pairs: { '31': '3' } })
    expect(await within(matching).findByText('จับคู่แล้ว 1 จาก 2')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'ข้อ 3 ตอบยังไม่ครบ' }).length).toBeGreaterThan(0)

    await user.click(within(matching).getByRole('button', { name: 'ล้างคำตอบข้อ 3' }))
    expect(saveAnswer).toHaveBeenLastCalledWith('204111-1-2569', 41, 3, null)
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

  it('ยืนยันส่ง: บอกข้อที่ยังตอบไม่ครบ ; โฟกัส "กลับไปทำต่อ" ; ส่ง → หน้าผลที่ที่อยู่เดิม + แถบส่งแล้ว', async () => {
    fetchAttempt.mockResolvedValue(makeFullAttempt(41, { answers: { '1': { choice: 11 } } }))
    submitAttempt.mockResolvedValue(makeResultAttempt(41))
    const { user, router } = renderAt()
    await screen.findByRole('heading', { name: 'ข้อ 1' })
    await user.click(screen.getAllByRole('button', { name: 'ส่งคำตอบ' })[0]!)

    const dialog = await screen.findByRole('alertdialog', { name: 'ส่งคำตอบตอนนี้?' })
    expect(dialog).toHaveTextContent('ยังตอบไม่ครบ 2 ข้อ')
    expect(within(dialog).getByRole('button', { name: 'ไปที่ข้อ 2' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'กลับไปทำต่อ' })).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: 'ส่งคำตอบ' }))
    expect(submitAttempt).toHaveBeenCalledWith('204111-1-2569', 41)
    // ผลมากับคำตอบของการส่ง → แสดงเลย ไม่ขอการทำซ้ำ ; ที่อยู่เดิม (กดย้อนกลับ = หน้าก่อนเริ่ม)
    const notice = await screen.findByText('ส่งคำตอบแล้ว')
    expect(notice).toHaveFocus()
    expect(screen.getByRole('heading', { name: 'คะแนนครั้งที่ 2' })).toBeInTheDocument()
    expect(fetchAttempt).toHaveBeenCalledTimes(1)
    expect(router.state.location.pathname).toBe('/courses/204111-1-2569/quizzes/1/attempts/41')
  })

  it('มีข้อที่บันทึกพลาด → กดส่งแล้วส่งซ้ำก่อน ; ยังไม่ได้ = ไม่ส่งแบบทดสอบ + บอกเหตุผล ; ได้แล้วจึงส่ง (ขั้น 5.13)', async () => {
    fetchAttempt.mockResolvedValue(makeFullAttempt(41))
    submitAttempt.mockResolvedValue(makeResultAttempt(41))
    saveAnswer.mockRejectedValue(new ApiError(0, 'network_error'))
    const { user } = renderAt()
    const first = (await screen.findByRole('heading', { name: 'ข้อ 1' })).closest('section')!
    await user.click(within(first).getByRole('radio', { name: 'ตัวเลือก 1' }))
    await within(first).findByText('ยังบันทึกไม่ได้')

    // เน็ตยังหลุด: ลองซ้ำแล้วไม่ได้ → ห้ามส่ง (ส่งแล้วแก้ไม่ได้ ข้อนั้นจะได้ 0)
    await user.click(screen.getAllByRole('button', { name: 'ส่งคำตอบ' })[0]!)
    const dialog = await screen.findByRole('alertdialog', { name: 'ส่งคำตอบตอนนี้?' })
    await user.click(within(dialog).getByRole('button', { name: 'ส่งคำตอบ' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'ยังไม่ได้ส่ง เพราะบางข้อยังบันทึกไม่ได้',
    )
    expect(saveAnswer).toHaveBeenCalledTimes(2)
    expect(submitAttempt).not.toHaveBeenCalled()

    // เน็ตกลับมา: กดส่งอีกครั้ง → คำตอบถึงก่อน แล้วจึงส่ง
    saveAnswer.mockResolvedValue(undefined)
    await user.click(within(dialog).getByRole('button', { name: 'ส่งคำตอบ' }))
    expect(await screen.findByText('ส่งคำตอบแล้ว')).toBeInTheDocument()
    expect(saveAnswer).toHaveBeenLastCalledWith('204111-1-2569', 41, 1, { choice: 11 })
    expect(saveAnswer.mock.invocationCallOrder.at(-1)!).toBeLessThan(
      submitAttempt.mock.invocationCallOrder[0]!,
    )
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
    submitAttempt.mockResolvedValue(makeResultAttempt(41, { status: 'auto_submitted' }))
    const { user } = renderAt(undefined, { fakeTimers: true })
    expect(await screen.findByText(/เหลือเวลาไม่ถึง 1 นาที/)).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(4000)
    })
    const dialog = await screen.findByRole('alertdialog', { name: 'หมดเวลาแล้ว' })
    await vi.waitFor(() => expect(submitAttempt).toHaveBeenCalledWith('204111-1-2569', 41))
    expect(dialog).toHaveTextContent('ตอบไว้ 0 จาก 3 ข้อ')

    await user.click(within(dialog).getByRole('button', { name: 'ดูผลการทำแบบทดสอบ' }))
    expect(await screen.findByText('หมดเวลาแล้ว ระบบส่งคำตอบที่บันทึกไว้ให้แล้ว')).toBeInTheDocument()
    expect(screen.getByText('ส่งอัตโนมัติเมื่อหมดเวลา')).toBeInTheDocument()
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

  it('บันทึกแล้วได้ 409 ส่งไปแล้ว (ส่งจากอีกแท็บ) → ขอใหม่ แล้วแสดงผลพร้อมบอกว่าส่งไปแล้ว', async () => {
    fetchAttempt.mockResolvedValueOnce(makeFullAttempt(41)).mockResolvedValue(makeResultAttempt(41))
    saveAnswer.mockRejectedValueOnce(new ApiError(409, 'quiz_attempt_submitted'))
    const { user } = renderAt()
    const first = (await screen.findByRole('heading', { name: 'ข้อ 1' })).closest('section')!
    await user.click(within(first).getByRole('radio', { name: 'ตัวเลือก 1' }))
    expect(await screen.findByText('การทำครั้งนี้ส่งไปแล้ว นี่คือผลของครั้งนี้')).toBeInTheDocument()
    expect(fetchAttempt).toHaveBeenCalledTimes(2)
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

describe('หน้าผลการทำ (ขั้น 5.7 ก)', () => {
  it('เปิดการทำที่ส่งแล้ว → คะแนน + ครั้งที่นับ + เวลาที่ใช้ ; ไม่มีแถบข้อความ', async () => {
    fetchAttempt.mockResolvedValue(makeResultAttempt(41))
    fetchStudentQuiz.mockResolvedValue(
      makeQuizDetail(1, {
        attempts: [makeAttempt(41, { attempt_number: 2, score: '1.50' }), makeAttempt(40, { score: '1.00' })],
      }),
    )
    renderAt()
    const score = (await screen.findByRole('heading', { name: 'คะแนนครั้งที่ 2' })).closest('section')!
    expect(score).toHaveTextContent('1.5/ 3')
    expect(score).toHaveTextContent('ส่งเมื่อ 21 พ.ย. 2569 14:14 ใช้เวลา 14 นาที')
    expect(await within(score).findByText('ครั้งที่นับ (คะแนนสูงสุด)')).toBeInTheDocument()
    expect(score).toHaveTextContent('หน้านี้ไม่แสดงคำตอบที่ถูก')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  })

  it('ไม่ใช่ครั้งที่ได้คะแนนสูงสุด → ไม่มีป้ายครั้งที่นับ', async () => {
    fetchAttempt.mockResolvedValue(makeResultAttempt(41))
    fetchStudentQuiz.mockResolvedValue(
      makeQuizDetail(1, {
        attempts: [makeAttempt(41, { attempt_number: 2, score: '1.50' }), makeAttempt(40, { score: '3.00' })],
      }),
    )
    renderAt()
    await screen.findByRole('heading', { name: 'คะแนนครั้งที่ 2' })
    await vi.waitFor(() => expect(fetchStudentQuiz).toHaveBeenCalled())
    expect(screen.queryByText('ครั้งที่นับ (คะแนนสูงสุด)')).not.toBeInTheDocument()
  })

  it('รายการข้อ: นับถูก / ผิด / บางส่วน (ไม่ได้ตอบนับเป็นผิด) ; ชื่อปุ่มบอกผล ; กดแล้วโฟกัสหัวข้อของข้อ', async () => {
    fetchAttempt.mockResolvedValue(makeResultAttempt(41))
    const { user } = renderAt()
    const nav = await screen.findByRole('complementary', { name: 'รายการข้อ' })
    expect(nav).toHaveTextContent('ถูก 1 ข้อ ผิด 1 ข้อ ถูกบางส่วน 1 ข้อ')
    expect(within(nav).getByRole('button', { name: 'ไปข้อ 1 ถูก' })).toBeInTheDocument()
    expect(within(nav).getByRole('button', { name: 'ไปข้อ 3 ถูกบางส่วน' })).toBeInTheDocument()
    await user.click(within(nav).getByRole('button', { name: 'ไปข้อ 2 ไม่ได้ตอบ' }))
    await vi.waitFor(() => expect(screen.getByRole('heading', { name: 'ข้อ 2' })).toHaveFocus())
    // อ่านอย่างเดียว — ไม่มีช่องให้ตอบ / ปุ่มส่ง
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ส่งคำตอบ' })).not.toBeInTheDocument()
  })

  it('ผู้สอนปิดผลรายข้อ → คะแนนรวม + บอกเหตุ + ปุ่มกลับ ; ไม่มีรายการข้อ', async () => {
    fetchAttempt.mockResolvedValue(
      makeResultAttempt(41, {
        quiz: {
          id: 1,
          title: 'แบบทดสอบเรื่องเงื่อนไข',
          time_limit_minutes: 20,
          show_question_results: false,
        },
        questions: [],
        answers: {},
        results: {},
      }),
    )
    renderAt()
    expect(
      await screen.findByText('ผู้สอนตั้งให้แบบทดสอบนี้แสดงเฉพาะคะแนนรวม จึงไม่มีผลรายข้อ'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(screen.queryByText(/หน้านี้ไม่แสดงคำตอบที่ถูก/)).not.toBeInTheDocument()
    const backLinks = screen.getAllByRole('link', { name: 'กลับไปหน้าแบบทดสอบ' })
    expect(backLinks.at(-1)).toHaveAttribute('href', '/courses/204111-1-2569/quizzes/1')
  })
})
