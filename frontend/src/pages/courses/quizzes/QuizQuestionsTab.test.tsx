/**
 * test ของแท็บคำถาม /courses/:courseId/quizzes/:quizId/questions (ขั้น 5.5 ก2 ; ไฟล์ประกอบโจทย์ + รูปตัวเลือก ก3 ;
 * จับคู่ ข)
 * แทนที่ฟังก์ชันเรียก API ด้วยตัวปลอม (ไม่เรียก backend จริง) ; ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
 * หมายเหตุ: jsdom ไม่คำนวณ CSS → ส่วนของมือถือ (ช่องเลือกข้อ) และจอใหญ่ (รายการ) อยู่ในหน้าพร้อมกัน
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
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
import { makeChoice, makePair, makeQuestion, makeQuiz } from './testData'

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
  uploadQuestionMedia: vi.fn(),
  addQuestionYoutube: vi.fn(),
  updateQuestionMedia: vi.fn(),
  runQuizAction: vi.fn(),
}))
const useAuth = vi.mocked(authContext.useAuth)
const api = vi.mocked(quizzesApi)

// order ของข้อเริ่มที่ 0 เหมือน backend จริง (หน้าจอแสดงเป็น ข้อ 1, 2, …) — เดิมข้อมูลจำลองเริ่มที่ 1
// ทำให้ไม่เห็นบั๊ก "บันทึกข้อนี้ให้แล้ว เป็นข้อ 0" (ขั้น 5.11)
const MCQ = makeQuestion(31, {
  text: 'ข้อใดคือผลลัพธ์ของ `print(2 ** 3)`',
  order: 0,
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
  order: 1,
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
    { initialEntries: ['/courses/204111-1-2569/quizzes/3/questions'] },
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
    api.moveQuestion.mockResolvedValue({ ...MCQ, order: 1 })
    const { user } = renderTab()
    await editor('ข้อ 1')
    expect(screen.getByRole('button', { name: 'เลื่อนข้อ 1 ขึ้น' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'เลื่อนข้อ 1 ลง' }))
    expect(api.moveQuestion).toHaveBeenCalledWith('204111-1-2569', 31, 'down')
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

    expect(api.updateQuestion).toHaveBeenCalledWith(
      '204111-1-2569',
      31,
      {
        text: 'โจทย์ใหม่',
        points: '2',
        choices: [
          { id: 311, text: '6', is_correct: false },
          { id: 312, text: '8', is_correct: false },
          { id: 313, text: '9', is_correct: true },
        ],
      },
      // ไม่มีรูปใหม่ของตัวเลือก → ไม่มีไฟล์แนบ (ส่งเป็น JSON ตามเดิม)
      new Map(),
    )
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
      order: 2,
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

    expect(api.createQuestion).toHaveBeenCalledWith(
      '204111-1-2569',
      3,
      { question_type: 'true_false', text: 'ข้อความจริง', points: '1', answer: true },
      new Map(),
    )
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
      api.fetchQuiz.mockResolvedValue({ ...QUIZ, question_count: 1, questions: [{ ...TF, order: 0 }] })
    })
    const { user } = renderTab()
    const form = await editor('ข้อ 1')

    await user.click(within(form).getByRole('button', { name: 'ลบข้อนี้' }))
    const dialog = screen.getByRole('alertdialog', { name: 'ลบข้อ 1?' })
    await user.click(within(dialog).getByRole('button', { name: 'ลบข้อนี้' }))

    expect(api.deleteQuestion).toHaveBeenCalledWith('204111-1-2569', 31)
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
    // ข้อใหม่ไม่มี "ลบข้อนี้" ด้านบน — ทิ้งข้อด้วย "ยกเลิก" ข้างปุ่มบันทึก (คว1 ขั้น 5.9 ข)
    expect(within(form).queryByRole('button', { name: 'ลบข้อนี้' })).not.toBeInTheDocument()
    expect(within(form).getByRole('button', { name: 'ยกเลิก' })).not.toHaveAttribute('aria-disabled')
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

  it('ข้อชนิดที่หน้านี้ยังแก้ไม่ได้ (เติมคำ — ก้อน 5 ส่วนที่ 2) → แสดงโจทย์ + บอกเหตุผล + ลบได้', async () => {
    api.fetchQuiz.mockResolvedValue(
      makeQuiz(3, {
        question_count: 1,
        questions: [makeQuestion(40, { question_type: 'dropdown', text: 'เติมคำ' })],
      }),
    )
    renderTab()
    expect(await screen.findByText('คำถามชนิดเติมคำยังแก้ในหน้านี้ไม่ได้')).toBeInTheDocument()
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

describe('ปุ่ม "ยกเลิก" ข้างปุ่มบันทึก (ขั้น 5.9 ข — คว1)', () => {
  it('ข้อที่บันทึกแล้ว: ยังไม่แก้ → กดไม่ได้ ; แก้แล้วกด → ถามยืนยัน → กลับเป็นแบบที่บันทึกไว้ ไม่เรียก API', async () => {
    const { user } = renderTab()
    const form = await editor('ข้อ 1')
    const cancel = within(form).getByRole('button', { name: 'ยกเลิก' })
    expect(cancel).toHaveAttribute('aria-disabled', 'true')

    await user.clear(within(form).getByLabelText('โจทย์'))
    await user.type(within(form).getByLabelText('โจทย์'), 'โจทย์ที่พิมพ์ผิด')
    await user.click(within(form).getByRole('radio', { name: 'ตัวเลือกที่ 1 เป็นคำตอบที่ถูก' }))
    expect(cancel).not.toHaveAttribute('aria-disabled')
    await user.click(cancel)

    const dialog = screen.getByRole('alertdialog', { name: 'ยกเลิกการแก้ไขข้อนี้?' })
    expect(
      within(dialog).getByText('ไฟล์ประกอบโจทย์ที่แนบไปแล้วยังอยู่ เพราะบันทึกทันทีตอนแนบ'),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'ยกเลิกการแก้ไข' }))

    expect(within(form).getByLabelText('โจทย์')).toHaveValue(MCQ.text)
    expect(within(form).getByRole('radio', { name: 'ตัวเลือกที่ 2 เป็นคำตอบที่ถูก' })).toBeChecked()
    expect(cancel).toHaveAttribute('aria-disabled', 'true')
    expect(api.updateQuestion).not.toHaveBeenCalled()
  })

  it('กด "กลับไปแก้ต่อ" → สิ่งที่แก้ยังอยู่', async () => {
    const { user } = renderTab()
    const form = await editor('ข้อ 1')
    await user.type(within(form).getByLabelText('โจทย์'), ' เพิ่ม')

    await user.click(within(form).getByRole('button', { name: 'ยกเลิก' }))
    await user.click(screen.getByRole('button', { name: 'กลับไปแก้ต่อ' }))

    expect(within(form).getByLabelText('โจทย์')).toHaveValue(`${MCQ.text} เพิ่ม`)
  })

  it('ข้อใหม่: กดได้ทันที → ถามยืนยัน → ข้อใหม่หายไป กลับไปข้อสุดท้าย', async () => {
    const { user } = renderTab()
    await editor('ข้อ 1')
    await user.click(screen.getByRole('button', { name: 'เพิ่มคำถามแบบปรนัย' }))
    const form = await editor('ข้อใหม่')
    await user.type(within(form).getByLabelText('โจทย์'), 'ร่าง')

    await user.click(within(form).getByRole('button', { name: 'ยกเลิก' }))
    const dialog = screen.getByRole('alertdialog', { name: 'ยกเลิกข้อใหม่นี้?' })
    await user.click(within(dialog).getByRole('button', { name: 'ยกเลิกข้อนี้' }))

    expect(await editor('ข้อ 2')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'ข้อใหม่' })).not.toBeInTheDocument()
    expect(api.createQuestion).not.toHaveBeenCalled()
  })
})

describe('ไฟล์ประกอบโจทย์ (ขั้น 5.5 ก3 — คธ1 / คท3)', () => {
  const png = (name = 'while-loop.png') => new File(['png'], name, { type: 'image/png' })
  /** ช่องเลือกไฟล์ (ซ่อน) ของไฟล์ประกอบโจทย์ — ตัวเดียวที่รับวิดีโอ */
  const mediaInput = () => document.querySelector<HTMLInputElement>('input[type=file][accept*=".mp4"]')!
  const media = (id: number, file_name: string) => ({
    id,
    media_type: 'image' as const,
    order: 1,
    file_link: null,
    file_name,
    file_size: 2048,
    mime_type: 'image/png',
    external_url: '',
    youtube_id: null,
    alt_text: '',
  })

  it('ข้อใหม่ที่ยังไม่ครบ → กดแนบแล้วไม่บันทึก ไม่เปิดหน้าต่างเลือกไฟล์ + บอกให้แก้ช่องแดงก่อน (คท3)', async () => {
    const { user } = renderTab()
    await editor('ข้อ 1')
    await user.click(screen.getByRole('button', { name: 'เพิ่มคำถามแบบถูก/ผิด' }))
    const form = await editor('ข้อใหม่')
    const click = vi.spyOn(mediaInput(), 'click')

    await user.click(within(form).getByRole('button', { name: 'อัปโหลดรูปหรือวิดีโอ' }))

    expect(click).not.toHaveBeenCalled()
    expect(api.createQuestion).not.toHaveBeenCalled()
    expect(within(form).getByText('แก้ช่องที่มีข้อความสีแดงให้ครบก่อน แล้วจึงแนบไฟล์ได้')).toBeInTheDocument()
    expect(within(form).getByLabelText('โจทย์')).toHaveAttribute('aria-invalid', 'true')
  })

  it('ข้อความเตือนแนบไฟล์หายเองเมื่อกรอกครบ (ขั้น 5.9 ข) — ครบแค่บางช่องยังอยู่', async () => {
    const { user } = renderTab()
    await editor('ข้อ 1')
    await user.click(screen.getByRole('button', { name: 'เพิ่มคำถามแบบถูก/ผิด' }))
    const form = await editor('ข้อใหม่')
    await user.click(within(form).getByRole('button', { name: 'อัปโหลดรูปหรือวิดีโอ' }))
    const warning = 'แก้ช่องที่มีข้อความสีแดงให้ครบก่อน แล้วจึงแนบไฟล์ได้'

    await user.type(within(form).getByLabelText('โจทย์'), 'ข้อความจริง')
    expect(within(form).getByText(warning)).toBeInTheDocument()

    await user.click(within(form).getByRole('radio', { name: 'ถูก' }))
    expect(within(form).queryByText(warning)).not.toBeInTheDocument()
  })

  it('ข้อใหม่ที่ครบ → เลือกไฟล์ → ระบบบันทึกข้อให้ก่อน แล้วส่งไฟล์ไปที่ข้อที่เพิ่งสร้าง (คท3)', async () => {
    const created = makeQuestion(33, {
      question_type: 'true_false',
      text: 'ข้อความจริง',
      order: 2,
      choices: [
        makeChoice(331, { text: 'ถูก', order: 1, is_correct: true }),
        makeChoice(332, { text: 'ผิด', order: 2 }),
      ],
    })
    api.createQuestion.mockImplementation(async () => {
      api.fetchQuiz.mockResolvedValue({ ...QUIZ, question_count: 3, questions: [MCQ, TF, created] })
      return created
    })
    api.uploadQuestionMedia.mockResolvedValue(media(901, 'while-loop.png'))
    const { user } = renderTab()
    await editor('ข้อ 1')
    await user.click(screen.getByRole('button', { name: 'เพิ่มคำถามแบบถูก/ผิด' }))
    const form = await editor('ข้อใหม่')
    await user.type(within(form).getByLabelText('โจทย์'), 'ข้อความจริง')
    await user.click(within(form).getByRole('radio', { name: 'ถูก' }))
    const click = vi.spyOn(mediaInput(), 'click')

    await user.click(within(form).getByRole('button', { name: 'อัปโหลดรูปหรือวิดีโอ' }))
    // เปิดหน้าต่างเลือกไฟล์ในการกดเดียวกัน (ยังไม่บันทึกข้อ — กดยกเลิกหน้าต่าง = ไม่บันทึกอะไร)
    expect(click).toHaveBeenCalled()
    expect(api.createQuestion).not.toHaveBeenCalled()
    await user.upload(mediaInput(), png())

    expect(api.createQuestion).toHaveBeenCalledTimes(1)
    expect(api.uploadQuestionMedia).toHaveBeenCalledWith(
      '204111-1-2569',
      33,
      expect.any(File),
      expect.any(Object),
    )
    const saved = await editor('ข้อ 3')
    expect(within(saved).getByText('บันทึกข้อนี้ให้แล้ว เป็นข้อ 3')).toBeInTheDocument()
    expect(await within(saved).findByText('while-loop.png')).toBeInTheDocument()
    expect(within(saved).getByText('1 จาก 3 ไฟล์')).toBeInTheDocument()
  })

  it('ส่งไม่สำเร็จเพราะเน็ตหลุด → กล่องแดงมี "ลองใหม่" ; ลองใหม่สำเร็จ → ได้ไฟล์', async () => {
    api.uploadQuestionMedia
      .mockRejectedValueOnce(new ApiError(0, 'network_error'))
      .mockResolvedValueOnce(media(902, 'while-loop.png'))
    const { user } = renderTab()
    const form = await editor('ข้อ 1')

    await user.upload(mediaInput(), png())
    const alert = await within(form).findByRole('alert')
    expect(alert).toHaveTextContent('while-loop.png')
    await user.click(within(alert).getByRole('button', { name: 'ลองอัปโหลด while-loop.png อีกครั้ง' }))

    expect(api.uploadQuestionMedia).toHaveBeenCalledTimes(2)
    // ปุ่มลองใหม่หายไปพร้อมกล่องแดง → โฟกัสหัวข้อของส่วน (ไม่ตกไปที่ body — บั๊กที่พบใน Chrome)
    expect(within(form).getByText('ไฟล์ประกอบโจทย์', { exact: false })).toHaveFocus()
    expect(await within(form).findByText('1 จาก 3 ไฟล์')).toBeInTheDocument()
    expect(within(form).queryByRole('button', { name: /ลองอัปโหลด/ })).not.toBeInTheDocument()
  })

  it('คำอธิบายรูป: กด Enter = บันทึก (PATCH) โดยโฟกัสอยู่ที่ช่องเดิม ; กดซ้ำ / ออกจากช่องไม่ส่งซ้ำ', async () => {
    const withMedia = { ...MCQ, media: [media(905, 'while-loop.png')] }
    api.fetchQuiz.mockResolvedValue({ ...QUIZ, questions: [withMedia, TF] })
    api.updateQuestionMedia.mockResolvedValue({ ...media(905, 'while-loop.png'), alt_text: 'โค้ดวนรอบ' })
    const { user } = renderTab()
    const form = await editor('ข้อ 1')

    const field = within(form).getByLabelText('คำอธิบายรูป while-loop.png')
    await user.type(field, 'โค้ดวนรอบ{Enter}')
    // บั๊กที่พบใน Chrome: เดิมสั่ง blur() โฟกัสตกไปที่ body
    expect(field).toHaveFocus()
    await user.tab()

    expect(api.updateQuestionMedia).toHaveBeenCalledTimes(1)
    expect(api.updateQuestionMedia).toHaveBeenCalledWith('204111-1-2569', 905, 'โค้ดวนรอบ')
  })

  it('ถูกล็อก: เห็นไฟล์ + คำอธิบายรูปเป็นข้อความ ; ไม่มีปุ่มแนบ / เลื่อน / เอาออก', async () => {
    const withMedia = { ...MCQ, media: [{ ...media(906, 'while-loop.png'), alt_text: 'โค้ดวนรอบ' }] }
    api.fetchQuiz.mockResolvedValue({
      ...QUIZ,
      is_locked: true,
      student_count: 3,
      questions: [withMedia, TF],
    })
    renderTab()
    const form = await editor('ข้อ 1')

    expect(within(form).getByText('while-loop.png')).toBeInTheDocument()
    expect(within(form).getByText('คำอธิบายรูป: โค้ดวนรอบ')).toBeInTheDocument()
    for (const name of [
      'อัปโหลดรูปหรือวิดีโอ',
      'วางลิงก์ YouTube',
      'เอา while-loop.png ออก',
      'เลื่อน while-loop.png ลง',
      'ใส่รูปให้ตัวเลือกที่ 1',
    ]) {
      expect(within(form).queryByRole('button', { name })).not.toBeInTheDocument()
    }
  })

  it('ไฟล์ชนิดที่ไม่รับ → ไม่ส่ง กล่องแดงมีแค่ "ปิด" (ลองใหม่ก็ไม่ผ่าน)', async () => {
    renderTab()
    const user = userEvent.setup({ applyAccept: false })
    const form = await editor('ข้อ 1')

    await user.upload(mediaInput(), new File(['pdf'], 'notes.pdf', { type: 'application/pdf' }))

    const alert = await within(form).findByRole('alert')
    expect(alert).toHaveTextContent('notes.pdf')
    expect(within(alert).queryByRole('button', { name: /ลองอัปโหลด/ })).not.toBeInTheDocument()
    expect(within(alert).getByRole('button', { name: 'ปิดข้อความของ notes.pdf' })).toBeInTheDocument()
    expect(api.uploadQuestionMedia).not.toHaveBeenCalled()
  })

  it('แนบไฟล์ตอนข้อเดิมแก้ค้าง → ไฟล์บันทึกแล้ว แต่บอกว่าสิ่งที่แก้ยังไม่บันทึก', async () => {
    api.uploadQuestionMedia.mockResolvedValue(media(903, 'while-loop.png'))
    const { user } = renderTab()
    const form = await editor('ข้อ 1')
    await user.type(within(form).getByLabelText('โจทย์'), ' (แก้)')

    await user.upload(mediaInput(), png())

    expect(
      await within(form).findByText(/แนบ while-loop.png แล้ว ; สิ่งที่แก้ในข้อนี้ยังไม่บันทึก/),
    ).toBeInTheDocument()
    expect(api.updateQuestion).not.toHaveBeenCalled()
  })

  it('วางลิงก์ที่ไม่ใช่ YouTube → บอกทันที ไม่ส่ง ; ลิงก์ YouTube → เพิ่มเป็นแถวใหม่', async () => {
    api.addQuestionYoutube.mockResolvedValue({
      ...media(904, ''),
      media_type: 'youtube',
      file_size: null,
      mime_type: '',
      external_url: 'https://www.youtube.com/watch?v=8DvywoWv6fI',
      youtube_id: '8DvywoWv6fI',
    })
    const { user } = renderTab()
    const form = await editor('ข้อ 1')

    await user.click(within(form).getByRole('button', { name: 'วางลิงก์ YouTube' }))
    const field = within(form).getByLabelText('ลิงก์ YouTube')
    expect(field).toHaveFocus()
    await user.type(field, 'https://drive.google.com/file/d/1a2b')
    await user.click(within(form).getByRole('button', { name: 'เพิ่ม' }))
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(api.addQuestionYoutube).not.toHaveBeenCalled()

    await user.clear(field)
    await user.type(field, 'https://youtu.be/8DvywoWv6fI')
    await user.click(within(form).getByRole('button', { name: 'เพิ่ม' }))

    expect(api.addQuestionYoutube).toHaveBeenCalledWith('204111-1-2569', 31, 'https://youtu.be/8DvywoWv6fI')
    expect(await within(form).findByText('วิดีโอจาก YouTube')).toBeInTheDocument()
    // ช่องลิงก์ปิด → โฟกัสกลับปุ่มเดิม
    expect(within(form).getByRole('button', { name: 'วางลิงก์ YouTube' })).toHaveFocus()
  })
})

describe('รูปของตัวเลือก (ขั้น 5.5 ก3 — คธ1)', () => {
  it('ใส่รูปให้ตัวเลือก → ยังไม่ส่ง ("รอบันทึกพร้อมข้อนี้") ; กดบันทึก → ส่งรูปพร้อมข้อตามลำดับแถว', async () => {
    api.updateQuestion.mockResolvedValue(MCQ)
    const { user } = renderTab()
    const form = await editor('ข้อ 1')

    await user.click(within(form).getByRole('button', { name: 'ใส่รูปให้ตัวเลือกที่ 1' }))
    const file = new File(['png'], 'flow.png', { type: 'image/png' })
    await user.upload(
      document.querySelector<HTMLInputElement>('input[type=file]:not([accept*=".mp4"])')!,
      file,
    )

    expect(within(form).getByText('รอบันทึกพร้อมข้อนี้')).toBeInTheDocument()
    // ช่องคำอธิบายรูปเกิดใหม่ ; ไม่บังคับเสมอ (คฮ2 — ขั้น 5.9 ค)
    // (การย้ายโฟกัสไปช่องนี้ตรวจใน Chrome — jsdom ไม่รู้ว่าช่องเลือกไฟล์ถูกซ่อน user.upload จึงโฟกัสช่องนั้นทับ)
    const altField = within(form).getByLabelText('คำอธิบายรูปของตัวเลือกที่ 1')
    expect(altField.parentElement).toHaveTextContent('คำอธิบายรูป (ไม่บังคับ)')
    // คำอธิบายใต้ 2 ช่อง (ขั้น 5.9 ง) ผูกกับช่อง — โปรแกรมอ่านหน้าจออ่านให้ด้วย
    expect(within(form).getByLabelText('ตัวเลือกที่ 1')).toHaveAccessibleDescription(
      expect.stringContaining('ผู้เรียนทุกคนเห็น'),
    )
    expect(altField).toHaveAccessibleDescription(expect.stringContaining('ไม่แสดงบนจอ'))
    expect(api.updateQuestion).not.toHaveBeenCalled()

    await user.click(within(form).getByRole('button', { name: 'บันทึกข้อนี้' }))
    expect(api.updateQuestion).toHaveBeenCalledWith(
      '204111-1-2569',
      31,
      expect.any(Object),
      new Map([[0, file]]),
    )
  })
})

describe('ข้อจับคู่ (ขั้น 5.5 ข)', () => {
  /** ข้อตัวอย่างใน board: 5→int, "5"→str, 10→int + ตัวหลอก float, bool */
  const MATCH = makeQuestion(50, {
    question_type: 'matching',
    text: 'จับคู่ค่ากับชนิดข้อมูลให้ถูกต้อง',
    points: '3.00',
    pairs: [
      makePair(501, { left_text: '5', right_text: 'int', order: 1 }),
      makePair(502, { left_text: '"5"', right_text: 'str', order: 2 }),
      makePair(503, { left_text: '10', right_text: 'int', order: 3 }),
      makePair(504, { left_text: '', right_text: 'float', is_distractor: true, order: 4 }),
      makePair(505, { left_text: '', right_text: 'bool', is_distractor: true, order: 5 }),
    ],
  })
  beforeEach(() => {
    api.fetchQuiz.mockResolvedValue(makeQuiz(3, { question_count: 1, questions: [MATCH] }))
  })

  it('แสดงคู่ / ตัวหลอก / ตัวเลือกที่ผู้เรียนเห็น (คำตอบซ้ำรวมเป็นตัวเดียว) / คะแนนต่อคู่', async () => {
    renderTab()
    const form = await editor('ข้อ 1')
    expect(within(form).getByLabelText('ฝั่งซ้าย คู่ที่ 2')).toHaveValue('"5"')
    expect(within(form).getByLabelText('ฝั่งขวา คู่ที่ 3')).toHaveValue('int')
    expect(within(form).getByLabelText('ตัวเลือกหลอกที่ 2')).toHaveValue('bool')
    expect(within(form).getByText('คู่ที่ถูกต้อง 3 คู่')).toBeInTheDocument()
    expect(within(form).getByText('เพิ่มได้อีก 7 คู่ (1–10 คู่)')).toBeInTheDocument()
    const options = within(form).getByRole('region', { name: /ผู้เรียนจะเห็นตัวเลือก 4 แบบ/ })
    expect(within(options).getByText('ใช้กับ 2 คู่')).toBeInTheDocument()
    expect(within(options).getByText('คู่ที่ 2')).toBeInTheDocument()
    expect(within(options).getAllByText('ตัวหลอก')).toHaveLength(2)
    expect(within(form).getByText(/แบ่งเท่ากันทุกคู่ 3 คู่ = คู่ละ 1 คะแนน/)).toBeInTheDocument()
  })

  it('แก้คำตอบ + ลบตัวหลอก → ส่งทั้งข้อ (คู่ก่อน ตัวหลอกตามหลัง ; ตัวหลอกที่ลบไม่ได้ส่ง)', async () => {
    api.updateQuestion.mockResolvedValue(MATCH)
    const { user } = renderTab()
    const form = await editor('ข้อ 1')
    await user.clear(within(form).getByLabelText('ฝั่งขวา คู่ที่ 2'))
    await user.type(within(form).getByLabelText('ฝั่งขวา คู่ที่ 2'), 'string')
    await user.click(within(form).getByRole('button', { name: 'ลบตัวเลือกหลอกที่ 1' }))
    // ลบแล้วโฟกัสตัวหลอกที่ขึ้นมาแทน (สิ่งที่โฟกัสอยู่หายไป — กติกาโฟกัส)
    expect(within(form).getByLabelText('ตัวเลือกหลอกที่ 1')).toHaveFocus()
    await user.click(within(form).getByRole('button', { name: 'บันทึกข้อนี้' }))
    expect(api.updateQuestion).toHaveBeenCalledWith(
      '204111-1-2569',
      50,
      {
        text: MATCH.text,
        points: '3',
        pairs: [
          { id: 501, left_text: '5', right_text: 'int', is_distractor: false },
          { id: 502, left_text: '"5"', right_text: 'string', is_distractor: false },
          { id: 503, left_text: '10', right_text: 'int', is_distractor: false },
          { id: 505, left_text: '', right_text: 'bool', is_distractor: true },
        ],
      },
      new Map(),
    )
    expect(await within(form).findByText('บันทึกแล้ว')).toBeInTheDocument()
  })

  it('ตัวหลอกซ้ำกับคำตอบ → บันทึกไม่ได้ บอกว่าซ้ำกับคู่ไหน (board ข้อความเตือน) ไม่เรียก API', async () => {
    const { user } = renderTab()
    const form = await editor('ข้อ 1')
    await user.clear(within(form).getByLabelText('ตัวเลือกหลอกที่ 1'))
    await user.type(within(form).getByLabelText('ตัวเลือกหลอกที่ 1'), 'int')
    await user.click(within(form).getByRole('button', { name: 'บันทึกข้อนี้' }))
    expect(
      within(form).getByText(
        'int เป็นคำตอบของคู่ที่ 1 และ 3 อยู่แล้ว ตัวหลอกต้องเป็นคำที่ไม่ใช่คำตอบของคู่ใด ลบแถวนี้ หรือเปลี่ยนเป็นคำอื่น',
      ),
    ).toBeInTheDocument()
    expect(within(form).getByLabelText('ตัวเลือกหลอกที่ 1')).toHaveAttribute('aria-invalid', 'true')
    expect(api.updateQuestion).not.toHaveBeenCalled()
  })

  it('เหลือคู่เดียว → ปุ่มลบคู่กดไม่ได้ (aria-disabled) ; ไม่มีตัวหลอก → กล่องตัวเลือกแดง บอกให้เพิ่ม', async () => {
    const { user } = renderTab()
    const form = await editor('ข้อ 1')
    await user.click(within(form).getByRole('button', { name: 'ลบคู่ที่ 3' }))
    await user.click(within(form).getByRole('button', { name: 'ลบคู่ที่ 2' }))
    const removeLast = within(form).getByRole('button', { name: 'ลบคู่ที่ 1' })
    expect(removeLast).toHaveAttribute('aria-disabled', 'true')
    await user.click(within(form).getByRole('button', { name: 'ลบตัวเลือกหลอกที่ 2' }))
    await user.click(within(form).getByRole('button', { name: 'ลบตัวเลือกหลอกที่ 1' }))
    // ไม่มีตัวหลอกเหลือ → โฟกัสปุ่มเพิ่มตัวหลอก
    expect(within(form).getByRole('button', { name: 'เพิ่มตัวเลือกหลอก' })).toHaveFocus()

    await user.click(within(form).getByRole('button', { name: 'บันทึกข้อนี้' }))
    expect(within(form).getByText(/ต้องมีอย่างน้อย 2 แบบ/)).toBeInTheDocument()
    expect(api.updateQuestion).not.toHaveBeenCalled()
  })

  it('เพิ่มคำถามแบบจับคู่ → ฟอร์มข้อใหม่ 3 คู่ว่าง → บันทึก = สร้างพร้อมชนิด matching', async () => {
    api.fetchQuiz.mockResolvedValue(QUIZ)
    api.createQuestion.mockResolvedValue({ ...MATCH, id: 60, order: 3 })
    const { user } = renderTab()
    await editor('ข้อ 1')
    await user.click(screen.getAllByRole('button', { name: 'เพิ่มคำถามแบบจับคู่' })[0]!)
    const form = await editor('ข้อใหม่')
    expect(within(form).getByText('คู่ที่ถูกต้อง 3 คู่')).toBeInTheDocument()
    await user.type(within(form).getByLabelText('โจทย์'), 'จับคู่')
    for (const [number, left, right] of [
      [1, 'a', 'x'],
      [2, 'b', 'y'],
      [3, 'c', 'z'],
    ] as const) {
      await user.type(within(form).getByLabelText(`ฝั่งซ้าย คู่ที่ ${number}`), left)
      await user.type(within(form).getByLabelText(`ฝั่งขวา คู่ที่ ${number}`), right)
    }
    await user.click(within(form).getByRole('button', { name: 'บันทึกข้อนี้' }))
    expect(api.createQuestion).toHaveBeenCalledWith(
      '204111-1-2569',
      3,
      expect.objectContaining({ question_type: 'matching', text: 'จับคู่' }),
      new Map(),
    )
  })

  it('ใส่รูปฝั่งซ้าย → รอส่งพร้อมข้อ ; มีแต่รูปบันทึกได้โดยไม่ต้องกรอกคำอธิบาย (คฮ2) ; ส่งรูปตามลำดับคู่', async () => {
    api.updateQuestion.mockResolvedValue(MATCH)
    const { user } = renderTab()
    const form = await editor('ข้อ 1')
    await user.click(within(form).getByRole('button', { name: 'ใส่รูปให้ฝั่งซ้าย คู่ที่ 2' }))
    const file = new File(['png'], 'flow.png', { type: 'image/png' })
    await user.upload(
      document.querySelector<HTMLInputElement>('input[type=file]:not([accept*=".mp4"])')!,
      file,
    )
    expect(within(form).getByText('รอบันทึกพร้อมข้อนี้')).toBeInTheDocument()
    // คำอธิบายใต้ช่อง (ขั้น 5.9 ง): ข้อความแสดงข้างรูป / คำอธิบายรูปไม่แสดงบนจอ
    expect(within(form).getByLabelText('ฝั่งซ้าย คู่ที่ 2')).toHaveAccessibleDescription(
      'แสดงข้างรูป ผู้เรียนทุกคนเห็น เว้นว่างได้',
    )
    expect(within(form).getByLabelText('คำอธิบายรูปฝั่งซ้าย คู่ที่ 2')).toHaveAccessibleDescription(
      expect.stringContaining('ไม่แสดงบนจอ'),
    )
    await user.clear(within(form).getByLabelText('ฝั่งซ้าย คู่ที่ 2'))
    expect(within(form).getByLabelText('คำอธิบายรูปฝั่งซ้าย คู่ที่ 2')).toHaveValue('')
    await user.click(within(form).getByRole('button', { name: 'บันทึกข้อนี้' }))
    expect(api.updateQuestion).toHaveBeenCalledWith(
      '204111-1-2569',
      50,
      expect.any(Object),
      new Map([[1, file]]),
    )
  })

  it('backend ตอบตัวหลอกซ้ำคำตอบ (pairs.3.right_text) → ข้อความที่ตัวหลอกที่ 1', async () => {
    api.updateQuestion.mockRejectedValue(
      new ApiError(400, 'validation_error', { 'pairs.3.right_text': ['distractor_matches_answer'] }),
    )
    const { user } = renderTab()
    const form = await editor('ข้อ 1')
    await user.type(within(form).getByLabelText('ตัวเลือกหลอกที่ 2'), 's')
    await user.click(within(form).getByRole('button', { name: 'บันทึกข้อนี้' }))
    expect(await within(form).findByText('ตัวหลอกซ้ำกับคำตอบของคู่อื่น')).toBeInTheDocument()
    expect(within(form).getByLabelText('ตัวเลือกหลอกที่ 1')).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('กดเผยแพร่ทั้งที่คำถามยังไม่บันทึก (2026-12-27)', () => {
  it('แก้โจทย์ค้าง → ถามก่อน ; ทิ้งการแก้ไขและเผยแพร่ → โจทย์กลับเป็นฉบับที่บันทึกไว้', async () => {
    const published = { ...QUIZ, is_published: true }
    api.runQuizAction.mockResolvedValue(published)
    const { user } = renderTab()
    await user.type(within(await editor('ข้อ 1')).getByLabelText('โจทย์'), 'เพิ่ม')

    await user.click(screen.getByRole('button', { name: 'เผยแพร่' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('ผู้เรียนจะได้คำถามที่บันทึกไว้ล่าสุด')
    expect(api.runQuizAction).not.toHaveBeenCalled()

    api.fetchQuiz.mockResolvedValue(published)
    await user.click(screen.getByRole('button', { name: 'ทิ้งการแก้ไขและเผยแพร่' }))

    expect(await screen.findByRole('button', { name: 'ยกเลิกเผยแพร่' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('โจทย์')).toHaveValue(MCQ.text))
  })

  it('กำลังอัปโหลดไฟล์ประกอบโจทย์ → ให้รอหรือหยุดก่อน ไม่เผยแพร่', async () => {
    api.uploadQuestionMedia.mockReturnValue(new Promise(() => {}))
    const { user } = renderTab()
    await editor('ข้อ 1')
    await user.upload(
      document.querySelector<HTMLInputElement>('input[type=file][accept*=".mp4"]')!,
      new File(['x'], 'a.png', { type: 'image/png' }),
    )

    await user.click(screen.getByRole('button', { name: 'เผยแพร่' }))

    expect(await screen.findByText(/ไฟล์ประกอบโจทย์ยังอัปโหลดไม่เสร็จ/)).toBeInTheDocument()
    expect(api.runQuizAction).not.toHaveBeenCalled()
  })
})
