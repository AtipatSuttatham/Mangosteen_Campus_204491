/**
 * test ของแท็บ "ผลการทำ" + หน้า "ดู" การทำของผู้เรียน ฝั่งผู้สอน (ขั้น 5.7 ข)
 * แทนที่ฟังก์ชันเรียก API ด้วยตัวปลอม (ไม่เรียก backend จริง) ; ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
 *
 * กติกาที่ตรวจ:
 * - ตัวเลขสรุป / ป้ายสถานะ "ส่งแล้ว" (คบ1) / "กำลังทำ เหลือ x นาที" (คิดจากเวลาเซิร์ฟเวอร์) / "ยังไม่ทำ"
 * - ไม่มี "รอตรวจ" (คฝ1) ; "ดู" มีเฉพาะคนที่มีครั้งที่ส่งแล้ว (คฟ1)
 * - ตัวกรอง / คำค้นเก็บในที่อยู่ของหน้า (คพ1)
 * - หน้า "ดู": เปิดครั้งที่นับก่อน ; ครั้งที่กำลังทำกดไม่ได้ ; คำตอบ + เฉลย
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
import * as resultsApi from '../../../api/quizResults'
import * as quizzesApi from '../../../api/quizzes'
import type { QuizResults, StudentResult, TeacherAttempt } from '../../../api/quizResults'
import type { AttemptSummary } from '../../../api/studentQuizzes'
import QuizPage from '../quizzes/QuizPage'
import { makeQuiz } from '../quizzes/testData'
import { makeCourse } from '../testUtils'
import AttemptViewPage from './AttemptViewPage'
import { pickAttempt } from './resultsLabels'
import ResultsTab from './ResultsTab'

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
}))
vi.mock('../../../api/quizResults', async (importOriginal) => ({
  ...(await importOriginal<typeof resultsApi>()),
  fetchQuizResults: vi.fn(),
  fetchStudentResult: vi.fn(),
  fetchTeacherAttempt: vi.fn(),
}))
const api = vi.mocked(resultsApi)

const QUIZ = makeQuiz(3, {
  title: 'แบบทดสอบท้ายบทที่ 3',
  is_published: true,
  max_attempts: 3,
  question_count: 3,
  total_points: '8.00',
})
const NOW = '2026-11-22T03:12:00Z'
const STUDENT = {
  id: '670510123',
  first_name: 'สมใจ',
  last_name: 'รักเรียน',
  student_or_staff_id: '670510123',
}

const RESULTS: QuizResults = {
  count: 3,
  next: null,
  previous: null,
  results: [
    { student: STUDENT, status: 'submitted', attempt_count: 3, best_score: '5.00', in_progress_due_at: null },
    {
      student: {
        id: '670510140',
        first_name: 'กิตติ',
        last_name: 'ศรีสุข',
        student_or_staff_id: '670510140',
      },
      status: 'in_progress',
      attempt_count: 1,
      best_score: null,
      in_progress_due_at: '2026-11-22T03:20:00Z',
    },
    {
      student: {
        id: '670510166',
        first_name: 'ณัฐพล',
        last_name: 'วงศ์ใหญ่',
        student_or_staff_id: '670510166',
      },
      status: 'not_started',
      attempt_count: 0,
      best_score: null,
      in_progress_due_at: null,
    },
  ],
  summary: { enrolled: 42, done: 38, in_progress: 2, not_started: 2, average_score: '7.20' },
  total_points: '8.00',
  server_now: NOW,
}

function summaryOf(id: number, number: number, overrides: Partial<AttemptSummary> = {}): AttemptSummary {
  return {
    id,
    attempt_number: number,
    status: 'submitted',
    started_at: '2026-11-21T03:00:00Z',
    due_at: '2026-11-21T03:20:00Z',
    submitted_at: '2026-11-21T03:14:00Z',
    score: '3.00',
    graded_at: '2026-11-21T03:14:00Z',
    ...overrides,
  }
}

const ATTEMPTS = [
  summaryOf(903, 3, {
    status: 'in_progress',
    submitted_at: null,
    score: null,
    graded_at: null,
    due_at: '2026-11-22T03:20:00Z',
  }),
  summaryOf(902, 2, { score: '5.00' }),
  summaryOf(901, 1, { status: 'auto_submitted', submitted_at: '2026-11-21T03:20:00Z' }),
]
const STUDENT_RESULT: StudentResult = {
  student: STUDENT,
  total_points: '8.00',
  best_score: '5.00',
  attempts: ATTEMPTS,
  server_now: NOW,
}

function teacherAttempt(id: number, number: number): TeacherAttempt {
  return {
    ...summaryOf(id, number, { score: '3.00' }),
    quiz: { id: 3, title: QUIZ.title, time_limit_minutes: 20, show_question_results: false },
    server_now: NOW,
    total_points: '8.00',
    questions: [
      {
        id: 1,
        question_type: 'true_false',
        text: '`range(5)` สร้างตัวเลข 1 ถึง 5',
        points: '1.00',
        media: [],
        choices: [
          { id: 11, text: 'ถูก', image_link: null, image_alt: '' },
          { id: 12, text: 'ผิด', image_link: null, image_alt: '' },
        ],
        pairs: [],
        options: [],
      },
      {
        id: 2,
        question_type: 'matching',
        text: 'จับคู่ค่ากับชนิดข้อมูล',
        points: '2.00',
        media: [],
        choices: [],
        pairs: [
          { id: 21, left_text: '5', left_image_link: null, left_image_alt: '' },
          { id: 22, left_text: '5.0', left_image_link: null, left_image_alt: '' },
        ],
        options: ['int', 'float', 'bool'],
      },
      {
        id: 3,
        question_type: 'mcq',
        text: 'คำสั่งใดรับข้อมูลจากแป้นพิมพ์',
        points: '1.00',
        media: [],
        choices: [
          { id: 31, text: 'print()', image_link: null, image_alt: '' },
          { id: 32, text: 'input()', image_link: null, image_alt: '' },
        ],
        pairs: [],
        options: [],
      },
    ],
    answers: { '1': { choice: 11 }, '2': { pairs: { '21': 'int', '22': 'bool' } } },
    results: {
      '1': { result: 'wrong', points_awarded: '0.00', pair_results: null },
      '2': { result: 'partial', points_awarded: '1.00', pair_results: { '21': true, '22': false } },
      '3': { result: 'unanswered', points_awarded: '0.00', pair_results: null },
    },
    student: STUDENT,
    answer_key: {
      '1': { choices: [12] },
      '2': { pairs: { '21': 'int', '22': 'float' } },
      '3': { choices: [32] },
    },
  }
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/courses/:courseId/quizzes/:quizId',
        element: <QuizPage />,
        children: [{ path: 'results', element: <ResultsTab /> }],
      },
      { path: '/courses/:courseId/quizzes/:quizId/results/:studentId', element: <AttemptViewPage /> },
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
  vi.mocked(authContext.useAuth).mockReturnValue({ user: { role: 'teacher' } } as ReturnType<
    typeof authContext.useAuth
  >)
  vi.mocked(coursesApi.fetchCourse).mockResolvedValue(makeCourse())
  vi.mocked(contentApi.fetchModules).mockResolvedValue([])
  vi.mocked(quizzesApi.fetchQuiz).mockResolvedValue(QUIZ)
  api.fetchQuizResults.mockResolvedValue(RESULTS)
  api.fetchStudentResult.mockResolvedValue(STUDENT_RESULT)
  api.fetchTeacherAttempt.mockImplementation((_course, id) =>
    Promise.resolve(teacherAttempt(id, id === 902 ? 2 : 1)),
  )
})

describe('แท็บผลการทำ', () => {
  it('ตัวเลขสรุป + ป้ายสถานะ ส่งแล้ว / กำลังทำ เหลือ 8 นาที / ยังไม่ทำ ; ไม่มี "รอตรวจ"', async () => {
    renderAt('/courses/204111-1-2569/quizzes/3/results')

    expect(await screen.findByText('ทำแล้ว')).toBeInTheDocument()
    expect(screen.getAllByText('จาก 42 คน').length).toBeGreaterThan(0)
    expect(screen.getAllByText('7.2').length).toBeGreaterThan(0)
    const table = screen.getByRole('table')
    expect(within(table).getByText('ส่งแล้ว')).toBeInTheDocument()
    expect(within(table).getByText('กำลังทำ เหลือ 8 นาที')).toBeInTheDocument()
    expect(within(table).getByText('ยังไม่ทำ')).toBeInTheDocument()
    expect(screen.queryByText(/รอตรวจ/)).not.toBeInTheDocument()
  })

  it('"ดู" มีเฉพาะคนที่ส่งแล้ว และพาไปหน้าการทำของคนนั้น', async () => {
    renderAt('/courses/204111-1-2569/quizzes/3/results')

    const table = await screen.findByRole('table')
    const links = within(table).getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAccessibleName('ดูการทำของ สมใจ รักเรียน')
    expect(links[0]).toHaveAttribute('href', '/courses/204111-1-2569/quizzes/3/results/670510123')
  })

  it('ตัวกรอง "ยังไม่ทำ" เก็บในที่อยู่ของหน้า และส่งไปกับคำขอ', async () => {
    const { user, router } = renderAt('/courses/204111-1-2569/quizzes/3/results')

    await user.click(await screen.findByRole('button', { name: /ยังไม่ทำ/ }))

    expect(router.state.location.search).toBe('?filter=not_started')
    expect(api.fetchQuizResults).toHaveBeenLastCalledWith('204111-1-2569', 3, {
      filter: 'not_started',
      search: '',
      page: 1,
    })
  })

  it('ค่าตัวกรองแปลก ๆ ในที่อยู่ (filter=pending) = ทั้งหมด', async () => {
    renderAt('/courses/204111-1-2569/quizzes/3/results?filter=pending')

    await screen.findByRole('table')
    expect(api.fetchQuizResults).toHaveBeenCalledWith('204111-1-2569', 3, {
      filter: 'all',
      search: '',
      page: 1,
    })
  })
})

describe('หน้า "ดู" การทำของผู้เรียน', () => {
  it('เปิดครั้งที่นับ (คะแนนสูงสุด) ก่อน ; หัวมีชื่อ รหัส ทำไปแล้วกี่ครั้ง คะแนนที่นับ', async () => {
    renderAt('/courses/204111-1-2569/quizzes/3/results/670510123')

    expect(await screen.findByRole('heading', { level: 1, name: /สมใจ รักเรียน/ })).toBeInTheDocument()
    expect(screen.getByText('ทำไปแล้ว 3 จาก 3 ครั้ง')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 2, name: 'ครั้งที่ 2' })).toBeInTheDocument()
    expect(api.fetchTeacherAttempt).toHaveBeenCalledWith('204111-1-2569', 902)
    expect(screen.getByRole('link', { name: 'ครั้งที่ 2 ได้ 5 จาก 8 คะแนน' })).toHaveAttribute(
      'aria-current',
      'true',
    )
  })

  it('ครั้งที่กำลังทำไม่ใช่ลิงก์ (ดูได้หลังส่ง — คฟ1)', async () => {
    renderAt('/courses/204111-1-2569/quizzes/3/results/670510123')

    const nav = await screen.findByRole('navigation', { name: 'การทำแต่ละครั้ง' })
    expect(within(nav).getAllByRole('link')).toHaveLength(2)
    expect(within(nav).getByText('ครั้งที่ 3 กำลังทำอยู่ ดูได้หลังผู้เรียนส่ง')).toBeInTheDocument()
  })

  it('เลือกครั้งอื่น → ?attempt= ในที่อยู่ + โหลดครั้งนั้น', async () => {
    const { user, router } = renderAt('/courses/204111-1-2569/quizzes/3/results/670510123')

    await user.click(await screen.findByRole('link', { name: 'ครั้งที่ 1 ได้ 3 จาก 8 คะแนน' }))

    expect(router.state.location.search).toBe('?attempt=901')
    expect(await screen.findByRole('heading', { level: 2, name: 'ครั้งที่ 1' })).toBeInTheDocument()
  })

  it('คำตอบ + ป้ายตัดสิน + เฉลย: ถูก/ผิดใส่เครื่องหมายคำพูด ; จับคู่ทีละคู่ ; ไม่ได้ตอบ', async () => {
    renderAt('/courses/204111-1-2569/quizzes/3/results/670510123')

    expect(await screen.findByText('"ถูก"')).toBeInTheDocument()
    expect(screen.getByText('"ผิด"')).toBeInTheDocument() // เฉลยข้อถูก/ผิด
    expect(screen.getAllByText('ไม่ถูกต้อง')).toHaveLength(2) // ข้อ 1 + คู่ 5.0
    expect(screen.getByText('ถูกต้อง')).toBeInTheDocument() // คู่ 5 → int
    expect(screen.getByText('float')).toBeInTheDocument() // เฉลยคู่ 5.0
    expect(screen.getByText('ไม่ได้ตอบ')).toBeInTheDocument()
    expect(screen.getByText('input()')).toBeInTheDocument() // เฉลยข้อที่ไม่ได้ตอบ
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
  })

  it('ผู้เรียนไม่มีการทำ (404) → "ไม่พบการทำของผู้เรียน"', async () => {
    api.fetchStudentResult.mockRejectedValue(new ApiError(404, 'not_found'))
    renderAt('/courses/204111-1-2569/quizzes/3/results/99')

    expect(await screen.findByText('ไม่พบการทำของผู้เรียน')).toBeInTheDocument()
  })
})

describe('pickAttempt', () => {
  it('ที่ขอในที่อยู่ (ถ้าส่งแล้ว) → ครั้งที่นับ → ครั้งที่ส่งล่าสุด ; ไม่เลือกครั้งที่กำลังทำ', () => {
    expect(pickAttempt(ATTEMPTS, 901)).toBe(901)
    expect(pickAttempt(ATTEMPTS, 903)).toBe(902) // กำลังทำ → ครั้งที่นับแทน
    expect(pickAttempt(ATTEMPTS, null)).toBe(902)
    expect(pickAttempt([ATTEMPTS[0]!], null)).toBeNull()
  })
})
