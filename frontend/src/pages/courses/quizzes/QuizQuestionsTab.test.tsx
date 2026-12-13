/**
 * test ของแท็บคำถาม /courses/:courseId/quizzes/:quizId/questions (ขั้น 5.5 ก2)
 * แทนที่ฟังก์ชันเรียก API ด้วยตัวปลอม (ไม่เรียก backend จริง) ; ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
 * หมายเหตุ: jsdom ไม่คำนวณ CSS → ส่วนของมือถือ (ช่องเลือกข้อ) และจอใหญ่ (รายการ) อยู่ในหน้าพร้อมกัน
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authContext from '../../../auth/AuthContext'
import { ApiError } from '../../../api/client'
import * as contentApi from '../../../api/content'
import * as coursesApi from '../../../api/courses'
import * as quizzesApi from '../../../api/quizzes'
import { makeCourse } from '../testUtils'
import QuizPage from './QuizPage'
import QuizQuestionsTab from './QuizQuestionsTab'
import { makeChoice, makeQuestion, makeQuiz } from './testData'

vi.mock('../../../auth/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof authContext>()),
  useAuth: vi.fn(),
}))
vi.mock('../../../api/courses', async (importOriginal) => ({
  ...(await importOriginal<typeof coursesApi>()),
  fetchCourse: vi.fn(),
}))
vi.mock('../../../api/content', async (importOriginal) => ({
  ...(await importOriginal<typeof contentApi>()),
  fetchModules: vi.fn(),
}))
vi.mock('../../../api/quizzes', async (importOriginal) => ({
  ...(await importOriginal<typeof quizzesApi>()),
  fetchQuiz: vi.fn(),
  fetchQuizzes: vi.fn(),
  createQuestion: vi.fn(),
  updateQuestion: vi.fn(),
  deleteQuestion: vi.fn(),
  moveQuestion: vi.fn(),
}))
const useAuth = vi.mocked(authContext.useAuth)
const api = vi.mocked(quizzesApi)

const MCQ = makeQuestion(31, {
  text: 'ข้อใดคือผลลัพธ์ของ `print(2 ** 3)`',
  order: 1,
  points: '1.00',
  choices: [
    makeChoice(311, { text: '6', order: 1 }),
    makeChoice(312, { text: '8', order: 2, is_correct: true }),
    makeChoice(313, { text: '9', order: 3 }),
  ],
})
const TF = makeQuestion(32, {
  question_type: 'true_false',
  text: 'Python แยกตัวพิมพ์เล็กใหญ่',
  order: 2,
  points: '0.00',
  choices: [
    makeChoice(321, { text: 'ถูก', order: 1, is_correct: true }),
    makeChoice(322, { text: 'ผิด', order: 2 }),
  ],
})
const QUIZ = makeQuiz(3, { question_count: 2, total_points: '1.00', questions: [MCQ, TF] })

function renderTab(role: 'teacher' | 'admin' = 'teacher') {
  useAuth.mockReturnValue({ user: { role } } as ReturnType<typeof authContext.useAuth>)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/courses/:courseId/quizzes/:quizId',
        element: <QuizPage />,
        children: [{ path: 'questions', element: <QuizQuestionsTab /> }],
      },
      { path: '/elsewhere', element: <p>หน้าอื่น</p> },
    ],
    { initialEntries: ['/courses/5/quizzes/3/questions'] },
  )
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), router }
}

/** การ์ดตัวแก้ (form ที่ชื่อ = หัวข้อ "ข้อ N" / "ข้อใหม่") */
const editor = (name: string | RegExp) => screen.findByRole('form', { name })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(coursesApi.fetchCourse).mockResolvedValue(makeCourse())
  vi.mocked(contentApi.fetchModules).mockResolvedValue([])
  api.fetchQuiz.mockResolvedValue(QUIZ)
  api.fetchQuizzes.mockResolvedValue([QUIZ])
})

describe('รายการคำถาม', () => {
  it('แสดงทุกข้อ + ชนิด / คะแนน (0 = "ไม่คิดคะแนน" — คฏ2) ; เลือกข้อแรกให้อัตโนมัติ', async () => {
    renderTab()
    const form = await editor('ข้อ 1')
    expect(screen.getByRole('heading', { name: 'คำถาม 2 ข้อ' })).toBeInTheDocument()
    expect(screen.getByText('รวม 1 คะแนน')).toBeInTheDocument()
    expect(screen.getByText('ปรนัย · 1 คะแนน')).toBeInTheDocument()
    expect(screen.getByText('ถูก/ผิด · ไม่คิดคะแนน')).toBeInTheDocument()
    // ตัวแก้ของข้อแรก: โจทย์ / ตัวเลือก / คำตอบที่ถูก
    expect(within(form).getByLabelText('โจทย์')).toHaveValue(MCQ.text)
    expect(within(form).getByLabelText('ตัวเลือกที่ 2')).toHaveValue('8')
    expect(within(form).getByRole('radio', { name: 'ตัวเลือกที่ 2 เป็นคำตอบที่ถูก' })).toBeChecked()
    expect(within(form).getByText('ตัวเลือก 3 ข้อ')).toBeInTheDocument()
    expect(within(form).getByText('เพิ่มได้อีก 3 ข้อ (2–6 ข้อ)')).toBeInTheDocument()
  })

  it('เลื่อนข้อ 1 ลง → เรียก API ทิศ down', async () => {
    api.moveQuestion.mockResolvedValue({ ...MCQ, order: 2 })
    const { user } = renderTab()
    await editor('ข้อ 1')
    expect(screen.getByRole('button', { name: 'เลื่อนข้อ 1 ขึ้น' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'เลื่อนข้อ 1 ลง' }))
    expect(api.moveQuestion).toHaveBeenCalledWith(5, 31, 'down')
  })
})

describe('แก้ข้อปรนัย', () => {
  it('แก้โจทย์ + เปลี่ยนคำตอบ + คะแนน → ส่งทั้งข้อ (ตัวเลือกเดิมมี id) ; ป้าย "บันทึกแล้ว" ขึ้น', async () => {
    api.updateQuestion.mockImplementation(async (_course, _id, data) => ({
      ...MCQ,
      text: data.text,
      points: '2.00',
    }))
    const { user } = renderTab()
    const form = await editor('ข้อ 1')

    await user.clear(within(form).getByLabelText('โจทย์'))
    await user.type(within(form).getByLabelText('โจทย์'), 'โจทย์ใหม่')
    await user.click(within(form).getByRole('radio', { name: 'ตัวเลือกที่ 3 เป็นคำตอบที่ถูก' }))
    await user.clear(within(form).getByLabelText('คะแนน'))
    await user.type(within(form).getByLabelText('คะแนน'), '2')
    await user.click(within(form).getByRole('button', { name: 'บันทึกข้อนี้' }))

    expect(api.updateQuestion).toHaveBeenCalledWith(5, 31, {
      text: 'โจทย์ใหม่',
      points: '2',
      choices: [
        { id: 311, text: '6', is_correct: false },
        { id: 312, text: '8', is_correct: false },
        { id: 313, text: '9', is_correct: true },
      ],
    })
    expect(await within(form).findByText('บันทึกแล้ว')).toBeInTheDocument()
  })

  it('ลบตัวเลือกที่เป็นคำตอบ → บันทึกไม่ได้ ขึ้นข้อความ "เลือกคำตอบที่ถูก" ไม่เรียก API', async () => {
    const { user } = renderTab()
    const form = await editor('ข้อ 1')

    await user.click(within(form).getByRole('button', { name: 'ลบตัวเลือกที่ 2' }))
    expect(within(form).getByText('ตัวเลือก 2 ข้อ')).toBeInTheDocument()
    await user.click(within(form).getByRole('button', { name: 'บันทึกข้อนี้' }))

    expect(api.updateQuestion).not.toHaveBeenCalled()
    expect(within(form).getByText('ยังบันทึกไม่ได้ แก้ช่องที่มีข้อความสีแดงก่อน')).toBeInTheDocument()
    expect(within(form).getAllByRole('alert').length).toBeGreaterThan(1)
  })

  it('เหลือ 2 ตัวเลือก → ปุ่มลบกดไม่ได้ (aria-disabled — โฟกัสไม่หลุด) ; ครบ 6 → ปุ่มเพิ่มกดไม่ได้', async () => {
    const { user } = renderTab()
    const form = await editor('ข้อ 1')

    await user.click(within(form).getByRole('button', { name: 'ลบตัวเลือกที่ 3' }))
    const removeFirst = within(form).getByRole('button', { name: 'ลบตัวเลือกที่ 1' })
    expect(removeFirst).toHaveAttribute('aria-disabled', 'true')
    await user.click(removeFirst)
    expect(within(form).getByText('ตัวเลือก 2 ข้อ')).toBeInTheDocument()

    const add = within(form).getByRole('button', { name: 'เพิ่มตัวเลือก' })
    for (let i = 0; i < 4; i += 1) await user.click(add)
    expect(within(form).getByText('ตัวเลือก 6 ข้อ')).toBeInTheDocument()
    expect(within(form).getByLabelText('ตัวเลือกที่ 6')).toHaveFocus()
    expect(add).toHaveAttribute('aria-disabled', 'true')
    expect(within(form).getByText('ครบ 6 ข้อแล้ว (2–6 ข้อ)')).toBeInTheDocument()
  })

  it('backend ตอบตัวเลือกซ้ำ (choices.1.text) → ข้อความใต้ตัวเลือกที่ 2', async () => {
    api.updateQuestion.mockRejectedValue(
      new ApiError(400, 'validation_error', { 'choices.1.text': ['choice_duplicate'] }),
    )
    const { user } = renderTab()
    const form = await editor('ข้อ 1')
    await user.type(within(form).getByLabelText('โจทย์'), ' ')
    await user.click(within(form).getByRole('button', { name: 'บันทึกข้อนี้' }))

    expect(await within(form).findByLabelText('ตัวเลือกที่ 2')).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('เพิ่ม / เปลี่ยน / ลบข้อ', () => {
  it('เพิ่มข้อถูก/ผิด → ฟอร์มข้อใหม่ → บันทึก = สร้างพร้อมชนิด แล้วกลายเป็นข้อ 3 ที่ "บันทึกแล้ว"', async () => {
    const created = makeQuestion(33, {
      question_type: 'true_false',
      text: 'ข้อความจริง',
      order: 3,
      choices: [
        makeChoice(331, { text: 'ถูก', order: 1, is_correct: true }),
        makeChoice(332, { text: 'ผิด', order: 2 }),
      ],
    })
    api.createQuestion.mockImplementation(async () => {
      api.fetchQuiz.mockResolvedValue({ ...QUIZ, question_count: 3, questions: [MCQ, TF, created] })
      return created
    })
    const { user } = renderTab()
    await editor('ข้อ 1')

    await user.click(screen.getByRole('button', { name: 'เพิ่มคำถามแบบถูก/ผิด' }))
    const form = await editor('ข้อใหม่')
    await user.type(within(form).getByLabelText('โจทย์'), 'ข้อความจริง')
    await user.click(within(form).getByRole('radio', { name: 'ถูก' }))
    await user.click(within(form).getByRole('button', { name: 'บันทึกข้อนี้' }))

    expect(api.createQuestion).toHaveBeenCalledWith(5, 3, {
      question_type: 'true_false',
      text: 'ข้อความจริง',
      points: '1',
      answer: true,
    })
    const saved = await editor('ข้อ 3')
    expect(within(saved).getByText('บันทึกแล้ว')).toBeInTheDocument()
    expect(within(saved).getByRole('radio', { name: 'ถูก' })).toBeChecked()
  })

  it('แก้ค้างแล้วเลือกข้ออื่น → ถามก่อน ; "กลับไปแก้ต่อ" อยู่ข้อเดิม ; "ทิ้งการแก้ไข" ไปข้อใหม่', async () => {
    const { user } = renderTab()
    const form = await editor('ข้อ 1')
    await user.type(within(form).getByLabelText('โจทย์'), 'เพิ่ม')

    await user.click(screen.getByRole('button', { name: /Python แยกตัวพิมพ์เล็กใหญ่/ }))
    expect(screen.getByRole('alertdialog', { name: 'ทิ้งการแก้ไขข้อนี้?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'กลับไปแก้ต่อ' }))
    expect(within(form).getByLabelText('โจทย์')).toHaveValue(`${MCQ.text}เพิ่ม`)

    await user.click(screen.getByRole('button', { name: /Python แยกตัวพิมพ์เล็กใหญ่/ }))
    await user.click(screen.getByRole('button', { name: 'ทิ้งการแก้ไข' }))
    expect(await editor('ข้อ 2')).toBeInTheDocument()
  })

  it('ลบข้อ → ถามยืนยัน → ลบ → แถบเขียว "ลบข้อ 1 แล้ว" + ข้อถัดไปถูกเลือก', async () => {
    api.deleteQuestion.mockImplementation(async () => {
      api.fetchQuiz.mockResolvedValue({ ...QUIZ, question_count: 1, questions: [{ ...TF, order: 1 }] })
    })
    const { user } = renderTab()
    const form = await editor('ข้อ 1')

    await user.click(within(form).getByRole('button', { name: 'ลบข้อนี้' }))
    const dialog = screen.getByRole('alertdialog', { name: 'ลบข้อ 1?' })
    await user.click(within(dialog).getByRole('button', { name: 'ลบข้อนี้' }))

    expect(api.deleteQuestion).toHaveBeenCalledWith(5, 31)
    expect(await screen.findByText('ลบข้อ 1 แล้ว')).toBeInTheDocument()
    expect(within(await editor('ข้อ 1')).getByLabelText('โจทย์')).toHaveValue(TF.text)
    // ปุ่ม "ลบข้อนี้" หายไป → โฟกัสต้องไปที่หัวรายการ (มือถือ = ช่องเลือกข้อ) ไม่ตกไปที่ body
    // (บั๊กที่พบใน Chrome: หน้าต่างยืนยันคืนโฟกัสให้ปุ่มที่ถูกถอดแล้ว) — jsdom ไม่คำนวณ layout จึงเข้าทางมือถือ
    expect(screen.getByLabelText('เลือกข้อที่จะแก้')).toHaveFocus()
  })

  it('ยังไม่มีคำถาม → หน้าว่างพร้อมปุ่มเลือกชนิด ; กดปรนัย → ฟอร์มข้อใหม่ 4 ตัวเลือก', async () => {
    api.fetchQuiz.mockResolvedValue(makeQuiz(3))
    const { user } = renderTab()

    expect(await screen.findByRole('heading', { name: 'ยังไม่มีคำถาม' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'เพิ่มคำถามแบบปรนัย' }))
    const form = await editor('ข้อใหม่')
    expect(within(form).getByText('ตัวเลือก 4 ข้อ')).toBeInTheDocument()
    // ปุ่มที่กดหายไปแล้ว → โฟกัสช่องโจทย์ (ไม่ตกไปที่ body)
    expect(within(form).getByLabelText('โจทย์')).toHaveFocus()
    expect(within(form).getByRole('button', { name: 'ทิ้งข้อนี้' })).toBeInTheDocument()
  })
})

describe('ดูอย่างเดียว', () => {
  it('มีผู้เรียนทำแล้ว → แถบส้มบอกเหตุผล ; ไม่มีปุ่มบันทึก / ลบ / เลื่อน / เพิ่ม ; ช่องกดไม่ได้', async () => {
    api.fetchQuiz.mockResolvedValue({ ...QUIZ, is_locked: true, student_count: 38 })
    renderTab()
    const form = await editor('ข้อ 1')

    expect(screen.getByText('มีผู้เรียนทำแล้ว 38 คน คำถามจึงถูกล็อก')).toBeInTheDocument()
    expect(within(form).getByLabelText('โจทย์')).toBeDisabled()
    expect(within(form).getByLabelText('ตัวเลือกที่ 1')).toBeDisabled()
    for (const name of [
      'บันทึกข้อนี้',
      'ลบข้อนี้',
      'เพิ่มตัวเลือก',
      'เลื่อนข้อ 1 ลง',
      'เพิ่มคำถามแบบปรนัย',
    ]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
  })

  it('ผู้ดูแลระบบ: ดูได้แต่แก้ไม่ได้ (ไม่มีแถบส้มของการล็อก)', async () => {
    renderTab('admin')
    const form = await editor('ข้อ 1')
    expect(within(form).getByLabelText('โจทย์')).toBeDisabled()
    expect(screen.queryByText(/คำถามจึงถูกล็อก/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'บันทึกข้อนี้' })).not.toBeInTheDocument()
  })

  it('ข้อชนิดที่หน้านี้ยังแก้ไม่ได้ (จับคู่) → แสดงโจทย์ + บอกเหตุผล + ลบได้', async () => {
    api.fetchQuiz.mockResolvedValue(
      makeQuiz(3, {
        question_count: 1,
        questions: [makeQuestion(40, { question_type: 'matching', text: 'จับคู่ชนิดข้อมูล' })],
      }),
    )
    renderTab()
    expect(await screen.findByText('คำถามชนิดจับคู่ยังแก้ในหน้านี้ไม่ได้')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ลบข้อนี้' })).toBeInTheDocument()
  })
})

describe('ข้อใหม่ที่ยังไม่ได้พิมพ์', () => {
  it('กดเพิ่มแล้วเลือกข้ออื่นทันที → ไม่ถาม (ไม่มีอะไรหาย) ; ข้อใหม่หายไป', async () => {
    const { user } = renderTab()
    await editor('ข้อ 1')
    await user.click(screen.getByRole('button', { name: 'เพิ่มคำถามแบบปรนัย' }))
    await editor('ข้อใหม่')

    await user.click(screen.getByRole('button', { name: /Python แยกตัวพิมพ์เล็กใหญ่/ }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(await editor('ข้อ 2')).toBeInTheDocument()
    expect(screen.queryByText('ปรนัย · ยังไม่บันทึก')).not.toBeInTheDocument()
  })
})
