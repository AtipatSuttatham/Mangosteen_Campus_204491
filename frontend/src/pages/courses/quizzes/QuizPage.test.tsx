/**
 * test ของหน้าแบบทดสอบ /courses/:courseId/quizzes/:quizId + แท็บตั้งค่า (ขั้น 5.5 ก1)
 * (แท็บคำถาม — ขั้น 5.5 ก2 — อยู่ใน QuizQuestionsTab.test.tsx ; ไฟล์นี้ตรวจแค่ว่าเป็นแท็บแรก / หน้าเริ่มต้น)
 * แทนที่ฟังก์ชันเรียก API ด้วยตัวปลอม (ไม่เรียก backend จริง) ; ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Navigate, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authContext from '../../../auth/AuthContext'
import { ApiError } from '../../../api/client'
import * as contentApi from '../../../api/content'
import * as coursesApi from '../../../api/courses'
import * as quizResultsApi from '../../../api/quizResults'
import * as quizzesApi from '../../../api/quizzes'
import { makeModule } from '../content/testData'
import { makeCourse } from '../testUtils'
import QuizPage from './QuizPage'
import QuizQuestionsTab from './QuizQuestionsTab'
import QuizSettingsTab from './QuizSettingsTab'
import { makeQuiz } from './testData'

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
  updateQuiz: vi.fn(),
  runQuizAction: vi.fn(),
}))
vi.mock('../../../api/quizResults', async (importOriginal) => ({
  ...(await importOriginal<typeof quizResultsApi>()),
  fetchQuizResults: vi.fn(),
}))
const useAuth = vi.mocked(authContext.useAuth)
const api = vi.mocked(quizzesApi)

const QUIZ = makeQuiz(3, {
  title: 'แบบทดสอบท้ายบทที่ 2',
  module: 22,
  module_title: 'โครงสร้างควบคุม',
  time_limit_minutes: 20,
  max_attempts: 3,
  question_count: 6,
  total_points: '10.00',
})

function setRole(role: 'teacher' | 'admin') {
  useAuth.mockReturnValue({ user: { role } } as ReturnType<typeof authContext.useAuth>)
}

// ค่าเริ่มต้นเปิดแท็บตั้งค่าตรง ๆ (test ส่วนใหญ่ในไฟล์นี้เป็นของแท็บตั้งค่า)
function renderPage(path = '/courses/204111-1-2569/quizzes/3/settings') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: '/courses/:courseId/quizzes', element: <p>แท็บแบบทดสอบ</p> },
      {
        path: '/courses/:courseId/quizzes/:quizId',
        element: <QuizPage />,
        children: [
          { index: true, element: <Navigate to="questions" replace /> },
          { path: 'questions', element: <QuizQuestionsTab /> },
          { path: 'settings', element: <QuizSettingsTab /> },
        ],
      },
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

beforeEach(() => {
  vi.resetAllMocks()
  setRole('teacher')
  vi.mocked(coursesApi.fetchCourse).mockResolvedValue(makeCourse())
  vi.mocked(contentApi.fetchModules).mockResolvedValue([
    makeModule(21, { title: 'ก้าวแรกกับ Python' }),
    makeModule(22, { title: 'โครงสร้างควบคุม' }),
  ])
  api.fetchQuiz.mockResolvedValue(QUIZ)
  api.fetchQuizzes.mockResolvedValue([QUIZ])
  // ตัวเลขของแท็บ "ผลการทำ" = จำนวนผู้เรียนที่ส่งแล้ว (summary.done)
  vi.mocked(quizResultsApi.fetchQuizResults).mockResolvedValue({
    count: 0,
    next: null,
    previous: null,
    results: [],
    summary: { enrolled: 42, done: 38, in_progress: 2, not_started: 2, average_score: '7.20' },
    total_points: '10.00',
    server_now: '2026-12-01T03:00:00Z',
  })
})

describe('หัวหน้าแบบทดสอบ', () => {
  it('ชื่อ + สถานะร่าง + สรุป ; แท็บย่อย คำถาม (จำนวน) / ตั้งค่า / ผลการทำ (คนที่ส่งแล้ว) และเปิดแท็บคำถามเป็นหน้าเริ่มต้น ; ปุ่มกลับชื่อวิชา', async () => {
    const { router } = renderPage('/courses/204111-1-2569/quizzes/3')

    expect(await screen.findByRole('heading', { name: 'แบบทดสอบท้ายบทที่ 2', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('ร่าง (ผู้เรียนยังไม่เห็น)')).toBeInTheDocument()
    for (const text of ['โครงสร้างควบคุม', '6 ข้อ 10 คะแนน', 'จับเวลา 20 นาที', 'ทำได้ 3 ครั้ง']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    const tabs = screen.getByRole('navigation', { name: 'ส่วนของแบบทดสอบ' })
    expect(await within(tabs).findByText('38')).toBeInTheDocument()
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['คำถาม6', 'ตั้งค่า', 'ผลการทำ38'])
    expect(router.state.location.pathname).toBe('/courses/204111-1-2569/quizzes/3/questions')
    expect(screen.getByRole('link', { name: 'Python พื้นฐาน' })).toHaveAttribute(
      'href',
      '/courses/204111-1-2569/quizzes',
    )
  })

  it('เผยแพร่ไม่สำเร็จ (ยังไม่มีคำถาม) → แถบแดงบอกเหตุผล', async () => {
    api.runQuizAction.mockRejectedValue(new ApiError(409, 'quiz_has_no_questions'))
    const { user } = renderPage()

    await user.click(await screen.findByRole('button', { name: 'เผยแพร่' }))

    expect(api.runQuizAction).toHaveBeenCalledWith('204111-1-2569', 3, 'publish')
    expect(await screen.findByRole('alert')).toHaveTextContent('เพิ่มคำถามอย่างน้อย 1 ข้อก่อนเผยแพร่')
  })

  it('เผยแพร่สำเร็จ → ป้ายเปลี่ยน + ปุ่มกลายเป็น "ยกเลิกเผยแพร่"', async () => {
    const published = { ...QUIZ, is_published: true, published_at: '2026-12-01T03:00:00Z' }
    api.runQuizAction.mockResolvedValue(published)
    const { user } = renderPage()

    const button = await screen.findByRole('button', { name: 'เผยแพร่' })
    // หลังเผยแพร่ หน้าโหลดแบบทดสอบใหม่ → backend ปลอมตอบสถานะใหม่
    api.fetchQuiz.mockResolvedValue(published)
    await user.click(button)

    expect(await screen.findByText('เผยแพร่แล้ว ผู้เรียนเห็นแบบทดสอบนี้')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ยกเลิกเผยแพร่' })).toBeInTheDocument()
  })

  it('ไม่พบแบบทดสอบ (404) → "ไม่พบแบบทดสอบ"', async () => {
    api.fetchQuiz.mockRejectedValue(new ApiError(404, 'not_found'))
    renderPage()

    expect(await screen.findByText('ไม่พบแบบทดสอบ')).toBeInTheDocument()
  })

  it('ผู้ดูแลระบบ: แถบส้ม + ไม่มีปุ่มเผยแพร่ / บันทึก + ทุกช่องกดไม่ได้', async () => {
    setRole('admin')
    renderPage()

    expect(await screen.findByText(/คุณกำลังจัดการรายวิชานี้แทนผู้สอน/)).toBeInTheDocument()
    expect(await screen.findByLabelText('ชื่อแบบทดสอบ')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'เผยแพร่' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'บันทึกการตั้งค่า' })).not.toBeInTheDocument()
  })

  it('ร่างที่ยังไม่มีคำถาม → ข้อความแดงใต้ปุ่มเผยแพร่บอกก่อนกด (board "ยังไม่มีคำถาม")', async () => {
    api.fetchQuiz.mockResolvedValue(makeQuiz(3, { question_count: 0 }))
    renderPage()
    const button = await screen.findByRole('button', { name: 'เผยแพร่' })
    expect(button).toHaveAccessibleDescription('เพิ่มคำถามอย่างน้อย 1 ข้อก่อนเผยแพร่')
  })

  it('คะแนนรวมไม่ถึง 1 (เช่นมีข้อเดียว 0.5 คะแนน) → บอกก่อนกดว่าต้องมีอย่างน้อย 1 คะแนน', async () => {
    api.fetchQuiz.mockResolvedValue(makeQuiz(3, { question_count: 2, total_points: '0.50' }))
    renderPage()
    expect(await screen.findByRole('button', { name: 'เผยแพร่' })).toHaveAccessibleDescription(
      'คะแนนเต็มต้องมีอย่างน้อย 1 คะแนนก่อนเผยแพร่',
    )
  })
})

describe('กดเผยแพร่ทั้งที่การตั้งค่ายังไม่บันทึก (2026-12-27)', () => {
  /** แก้เวลาทำเป็น 5 นาทีค้างไว้ แล้วกดเผยแพร่ */
  async function publishWithUnsavedTime() {
    const rendered = renderPage()
    const minutes = await screen.findByLabelText('เวลาทำ (นาที)')
    await rendered.user.clear(minutes)
    await rendered.user.type(minutes, '5')
    await rendered.user.click(screen.getByRole('button', { name: 'เผยแพร่' }))
    return rendered
  }

  it('ถามก่อน ยังไม่เผยแพร่ ; "กลับไปบันทึก" → ค่าที่พิมพ์ยังอยู่', async () => {
    const { user } = await publishWithUnsavedTime()

    expect(screen.getByRole('alertdialog', { name: 'ยังไม่ได้บันทึกการแก้ไข' })).toHaveTextContent(
      'ผู้เรียนจะได้การตั้งค่าเดิม',
    )
    await user.click(screen.getByRole('button', { name: 'กลับไปบันทึก' }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('เวลาทำ (นาที)')).toHaveValue('5')
    expect(api.runQuizAction).not.toHaveBeenCalled()
  })

  it('"ทิ้งการแก้ไขและเผยแพร่" → เผยแพร่ + ฟอร์มกลับเป็นค่าที่ผู้เรียนได้จริง', async () => {
    const published = { ...QUIZ, is_published: true, published_at: '2026-12-01T03:00:00Z' }
    api.runQuizAction.mockResolvedValue(published)
    const { user } = await publishWithUnsavedTime()
    api.fetchQuiz.mockResolvedValue(published)

    await user.click(screen.getByRole('button', { name: 'ทิ้งการแก้ไขและเผยแพร่' }))

    expect(await screen.findByText('เผยแพร่แล้ว ผู้เรียนเห็นแบบทดสอบนี้')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('เวลาทำ (นาที)')).toHaveValue('20')
    expect(api.updateQuiz).not.toHaveBeenCalled()
  })

  it('เผยแพร่ไม่สำเร็จ → บอกเหตุผล และสิ่งที่พิมพ์ไว้ไม่หาย', async () => {
    api.runQuizAction.mockRejectedValue(new ApiError(409, 'quiz_has_no_questions'))
    const { user } = await publishWithUnsavedTime()

    await user.click(screen.getByRole('button', { name: 'ทิ้งการแก้ไขและเผยแพร่' }))

    expect(await screen.findByText(/เพิ่มคำถามอย่างน้อย 1 ข้อก่อนเผยแพร่/)).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('เวลาทำ (นาที)')).toHaveValue('5')
  })

  it('ยกเลิกเผยแพร่ → ไม่ถาม และค่าที่พิมพ์ไว้ยังอยู่', async () => {
    api.fetchQuiz.mockResolvedValue({ ...QUIZ, is_published: true })
    api.runQuizAction.mockResolvedValue(QUIZ)
    const { user } = renderPage()
    await user.type(await screen.findByLabelText('ชื่อแบบทดสอบ'), ' (แก้)')
    api.fetchQuiz.mockResolvedValue(QUIZ)

    await user.click(screen.getByRole('button', { name: 'ยกเลิกเผยแพร่' }))

    expect(await screen.findByRole('button', { name: 'เผยแพร่' })).toBeInTheDocument()
    expect(api.runQuizAction).toHaveBeenCalledWith('204111-1-2569', 3, 'unpublish')
    expect(screen.getByLabelText('ชื่อแบบทดสอบ')).toHaveValue('แบบทดสอบท้ายบทที่ 2 (แก้)')
  })
})

describe('แท็บตั้งค่า', () => {
  it('ค่าเริ่มต้นจากแบบทดสอบ ; ยังไม่แก้ = ปุ่มบันทึกกดไม่ได้', async () => {
    renderPage()

    expect(await screen.findByLabelText('ชื่อแบบทดสอบ')).toHaveValue('แบบทดสอบท้ายบทที่ 2')
    expect(screen.getByRole('switch', { name: 'แสดงท้ายบท' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('บท')).toHaveValue('22')
    expect(screen.getByLabelText('เวลาทำ (นาที)')).toHaveValue('20')
    expect(screen.getByRole('radio', { name: 'กำหนดจำนวน' })).toBeChecked()
    expect(screen.getByLabelText('จำนวนครั้ง')).toHaveValue('3')
    expect(screen.getByRole('button', { name: 'บันทึกการตั้งค่า' })).toBeDisabled()
  })

  it('แก้หลายช่อง → ส่งเฉพาะช่องที่เปลี่ยน ; ป้าย "บันทึกแล้ว" ขึ้น', async () => {
    // backend ปลอมจำค่าที่บันทึก (หลังบันทึก หน้าโหลดแบบทดสอบใหม่แล้วต้องได้ค่าใหม่)
    let saved = QUIZ
    api.fetchQuiz.mockImplementation(async () => saved)
    api.updateQuiz.mockImplementation(async (_c, _q, changes) => {
      saved = { ...QUIZ, ...changes } as quizzesApi.QuizDetail
      return saved
    })
    const { user } = renderPage()

    await user.click(await screen.findByRole('switch', { name: 'จับเวลา' }))
    await user.click(screen.getByRole('radio', { name: 'ไม่จำกัด' }))
    await user.click(screen.getByRole('switch', { name: 'สุ่มลำดับข้อ' }))
    await user.click(screen.getByRole('button', { name: 'บันทึกการตั้งค่า' }))

    expect(api.updateQuiz).toHaveBeenCalledWith('204111-1-2569', 3, {
      time_limit_minutes: null,
      max_attempts: null,
      shuffle_questions: true,
    })
    expect(await screen.findByText('บันทึกแล้ว')).toBeInTheDocument()
  })

  it('ตรวจในหน้าก่อนส่ง: เวลาทำ 0 นาที / จำนวนครั้ง 1 → ข้อความใต้ช่อง ไม่เรียก API', async () => {
    const { user } = renderPage()

    const minutes = await screen.findByLabelText('เวลาทำ (นาที)')
    await user.clear(minutes)
    await user.type(minutes, '0')
    const count = screen.getByLabelText('จำนวนครั้ง')
    await user.clear(count)
    await user.type(count, '1')
    await user.click(screen.getByRole('button', { name: 'บันทึกการตั้งค่า' }))

    expect(screen.getByText('ใส่เวลาทำเป็นจำนวนเต็ม 1–1440 นาที')).toBeInTheDocument()
    expect(screen.getByText('ใส่จำนวนครั้งเป็นจำนวนเต็ม 2–100 ครั้ง')).toBeInTheDocument()
    expect(screen.getByText(/ยังบันทึกไม่ได้/)).toBeInTheDocument()
    expect(api.updateQuiz).not.toHaveBeenCalled()
  })

  it('เลือกวันเวลาเปิดแบบ พ.ศ. ครบทุกช่อง → ส่งเป็นเวลา UTC (คต1)', async () => {
    api.updateQuiz.mockResolvedValue({ ...QUIZ, available_from: '2026-11-23T02:00:00Z' })
    const { user } = renderPage()

    const from = await screen.findByRole('group', { name: 'เปิดให้ทำตั้งแต่' })
    await user.selectOptions(within(from).getByLabelText('วัน'), '23')
    await user.selectOptions(within(from).getByLabelText('เดือน'), 'พ.ย.')
    await user.selectOptions(within(from).getByLabelText('ปี พ.ศ.'), '2569')
    // ยังเลือกไม่ครบ → กดบันทึกแล้วบอกให้เลือกให้ครบ
    await user.click(screen.getByRole('button', { name: 'บันทึกการตั้งค่า' }))
    expect(within(from).getByText(/เลือกวัน เดือน ปี ชั่วโมง และนาทีให้ครบ/)).toBeInTheDocument()

    await user.selectOptions(within(from).getByLabelText('ชั่วโมง'), '09')
    await user.selectOptions(within(from).getByLabelText('นาที'), '00')
    await user.click(screen.getByRole('button', { name: 'บันทึกการตั้งค่า' }))

    expect(api.updateQuiz).toHaveBeenCalledWith('204111-1-2569', 3, {
      available_from: '2026-11-23T02:00:00.000Z',
    })
  })

  it('backend ตอบเวลาปิดก่อนเวลาเปิด → ข้อความใต้ "ปิดรับคำตอบ"', async () => {
    api.fetchQuiz.mockResolvedValue({ ...QUIZ, available_from: '2026-11-23T02:00:00Z' })
    api.updateQuiz.mockRejectedValue(
      new ApiError(400, 'validation_error', { available_until: ['quiz_range_invalid'] }),
    )
    const { user } = renderPage()

    const until = await screen.findByRole('group', { name: 'ปิดรับคำตอบ' })
    await user.selectOptions(within(until).getByLabelText('วัน'), '1')
    await user.selectOptions(within(until).getByLabelText('เดือน'), 'พ.ย.')
    await user.selectOptions(within(until).getByLabelText('ปี พ.ศ.'), '2569')
    await user.selectOptions(within(until).getByLabelText('ชั่วโมง'), '09')
    await user.selectOptions(within(until).getByLabelText('นาที'), '00')
    await user.click(screen.getByRole('button', { name: 'บันทึกการตั้งค่า' }))

    expect(await within(until).findByText('เวลาปิดต้องอยู่หลังเวลาเปิด')).toBeInTheDocument()
  })

  it('มีผู้เรียนทำแล้ว: บอกเหตุผล + ช่องที่ล็อกกดไม่ได้ แต่ชื่อ / ช่วงเวลายังแก้ได้', async () => {
    api.fetchQuiz.mockResolvedValue({ ...QUIZ, is_published: true, is_locked: true, student_count: 38 })
    renderPage()

    expect(await screen.findByText(/มีผู้เรียนทำแล้ว 38 คน/)).toBeInTheDocument()
    expect(screen.getByLabelText('ชื่อแบบทดสอบ')).toBeEnabled()
    expect(screen.getByRole('switch', { name: 'จับเวลา' })).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'สุ่มลำดับข้อ' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'ไม่จำกัด' })).toBeDisabled()
    const from = screen.getByRole('group', { name: 'เปิดให้ทำตั้งแต่' })
    expect(within(from).getByLabelText('วัน')).toBeEnabled()
  })

  it('แก้แล้วยังไม่บันทึก → ถามก่อนออกจากหน้า', async () => {
    const { user, router } = renderPage()

    await user.type(await screen.findByLabelText('ชื่อแบบทดสอบ'), ' (แก้)')
    await user.click(screen.getByRole('link', { name: 'Python พื้นฐาน' }))

    const dialog = await screen.findByRole('alertdialog', { name: 'ออกโดยไม่บันทึก?' })
    await user.click(within(dialog).getByRole('button', { name: 'อยู่ต่อ' }))
    expect(router.state.location.pathname).toBe('/courses/204111-1-2569/quizzes/3/settings')
  })
})
