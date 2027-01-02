/**
 * test หน้าจองานของผู้เรียน (ขั้น 6.5 ข — UC-17)
 * - แท็บงาน: เลขบนแท็บ + แบ่ง 3 กลุ่ม (ต้องส่ง / ส่งแล้ว รอตรวจ / ตรวจแล้วหรือปิดรับแล้ว) + ทั้งการ์ดเป็นลิงก์
 * - หน้าส่งงาน: ยังไม่ส่ง (ฟอร์ม) / ส่งแล้ว (ไฟล์ + ปุ่มเปลี่ยนไฟล์) / ตรวจแล้ว (คะแนน + ข้อเสนอแนะ ไม่มีปุ่ม) /
 *   ปิดรับแล้วและยังไม่ส่ง / ไม่พบ
 * - ส่งงาน: ไฟล์ที่รับไม่ได้ไม่ถูกส่ง ; ส่งสำเร็จแล้วเห็น "งานที่ส่งแล้ว" ; เปลี่ยนไฟล์ = เลือกชุดใหม่ทั้งชุด
 *   ชุดเดิมยังอยู่จนกว่าจะส่งสำเร็จ (งย1) ; เลยกำหนด → ถามยืนยันส่งช้าก่อน
 * แทนที่ฟังก์ชันเรียก API ด้วยตัวปลอม ; ข้อมูลสมมติทั้งหมด
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../api/client'
import * as contentApi from '../../../api/content'
import * as coursesApi from '../../../api/courses'
import * as studentAssignmentsApi from '../../../api/studentAssignments'
import * as studentQuizzesApi from '../../../api/studentQuizzes'
import { makeContent } from '../content/testData'
import StudentCoursePage from '../StudentCoursePage'
import { makeStudentQuiz } from '../studentQuizzes/testData'
import StudentAssignmentPage from './StudentAssignmentPage'
import { makeFile, makeStudentAssignment, makeSubmission } from './testData'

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
}))
vi.mock('../../../api/studentAssignments', async (importOriginal) => ({
  ...(await importOriginal<typeof studentAssignmentsApi>()),
  fetchStudentAssignments: vi.fn(),
  fetchStudentAssignment: vi.fn(),
  submitAssignment: vi.fn(),
}))
const fetchStudentCourse = vi.mocked(coursesApi.fetchStudentCourse)
const fetchStudentModules = vi.mocked(contentApi.fetchStudentModules)
const fetchStudentQuizzes = vi.mocked(studentQuizzesApi.fetchStudentQuizzes)
const fetchStudentAssignments = vi.mocked(studentAssignmentsApi.fetchStudentAssignments)
const fetchStudentAssignment = vi.mocked(studentAssignmentsApi.fetchStudentAssignment)
const submitAssignment = vi.mocked(studentAssignmentsApi.submitAssignment)

const COURSE_ID = '204111-1-2569'
const course = {
  id: COURSE_ID,
  academic_year: 2569,
  semester: 1 as const,
  code: '204111',
  name: 'Python พื้นฐาน',
  description: '',
  teacher: { id: 7, first_name: 'กมล', last_name: 'ศรีวงศ์', is_active: true },
  is_closed: false,
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: '/courses/:courseId/*', element: <StudentCoursePage /> },
      { path: '/courses/:courseId/assignments/:assignmentId', element: <StudentAssignmentPage /> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  // applyAccept: false — ผู้เรียนเลือก "ไฟล์ทั้งหมด" ในหน้าต่างเลือกไฟล์ได้ (accept เป็นแค่ตัวกรองเริ่มต้น) จึงต้องตรวจไฟล์ที่ไม่รับเองด้วย
  return { user: userEvent.setup({ applyAccept: false }), router }
}

/** ฟอร์มส่งงาน: ช่องเลือกไฟล์ซ่อนอยู่ (ปุ่มลากวางกดแทน) — test ส่งไฟล์เข้าช่องโดยตรง */
function fileInput() {
  return screen.getByLabelText('เพิ่มไฟล์', { selector: 'input' })
}

beforeEach(() => {
  vi.resetAllMocks()
  fetchStudentCourse.mockResolvedValue(course)
  fetchStudentModules.mockResolvedValue([
    { id: 40, title: 'ฟังก์ชัน', description: '', contents: [makeContent(100)] },
  ])
  fetchStudentQuizzes.mockResolvedValue([])
  fetchStudentAssignments.mockResolvedValue([])
})

describe('แท็บงานของผู้เรียน', () => {
  it('แบ่ง 3 กลุ่มตามสถานะ + เลขบนแท็บ + ทั้งการ์ดไปหน้าส่งงาน', async () => {
    fetchStudentAssignments.mockResolvedValue([
      makeStudentAssignment(1, {
        title: 'เขียนฟังก์ชันคำนวณเกรด',
        module: 40,
        due_at: '2030-11-27T16:59:00Z',
      }),
      makeStudentAssignment(2, { title: 'แบบฝึกเงื่อนไข', my_submission: makeSubmission() }),
      makeStudentAssignment(3, {
        title: 'งานรอบแรก',
        my_submission: makeSubmission({ status: 'graded', score: '9.00' }),
        submit_block: 'submission_already_graded',
      }),
    ])
    renderAt(`/courses/${COURSE_ID}/assignments`)

    const todo = (await screen.findByRole('heading', { name: /ต้องส่ง/ })).closest('section')!
    expect(within(todo).getByRole('link', { name: /เขียนฟังก์ชันคำนวณเกรด/ })).toHaveAttribute(
      'href',
      `/courses/${COURSE_ID}/assignments/1`,
    )
    expect(within(todo).getByText('ฟังก์ชัน')).toBeInTheDocument()
    const waiting = screen.getByRole('heading', { name: /ส่งแล้ว รอตรวจ/ }).closest('section')!
    expect(within(waiting).getByText('แบบฝึกเงื่อนไข')).toBeInTheDocument()
    const finished = screen.getByRole('heading', { name: /ตรวจแล้วหรือปิดรับแล้ว/ }).closest('section')!
    expect(within(finished).getByText('ได้ 9 / 10')).toBeInTheDocument()

    expect(screen.getByRole('link', { name: /งาน\s*3/ })).toHaveAttribute('aria-current', 'page')
  })

  it('ยังไม่มีงาน → ข้อความว่าง', async () => {
    renderAt(`/courses/${COURSE_ID}/assignments`)
    expect(await screen.findByText('งานที่ผู้สอนเผยแพร่จะแสดงที่นี่')).toBeInTheDocument()
  })
})

describe('งานท้ายบทเรียน (ขั้น 6.19)', () => {
  beforeEach(() => {
    fetchStudentAssignments.mockResolvedValue([
      makeStudentAssignment(1, { title: 'งานไม่มีกำหนด', module: 40 }),
      makeStudentAssignment(2, { title: 'งานใกล้ส่ง', module: 40, due_at: '2030-11-27T16:59:00Z' }),
      makeStudentAssignment(3, { title: 'งานอิสระ' }),
    ])
  })

  it('งานที่ผูกบทแสดงท้ายบทนั้น เรียงตามกำหนดส่ง ; งานที่ไม่ผูกบทดูได้ในแท็บงานเท่านั้น', async () => {
    const { user } = renderAt(`/courses/${COURSE_ID}`)
    const toggle = await screen.findByRole('button', { name: /ฟังก์ชัน/ })
    await waitFor(() => expect(toggle).toHaveTextContent('1 รายการ และงาน 2 ชิ้น'))
    await user.click(toggle)

    const section = screen.getByRole('heading', { level: 4, name: 'งานของบทนี้' }).closest('section')!
    const rows = within(section).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('งานใกล้ส่ง')
    expect(rows[1]).toHaveTextContent('งานไม่มีกำหนด')
    // อยู่ในบทนั้นอยู่แล้ว ไม่บอกชื่อบทซ้ำ
    expect(rows[0]).not.toHaveTextContent('ฟังก์ชัน')
    expect(screen.queryByText('งานอิสระ')).not.toBeInTheDocument()
  })

  it('แท็บงานยังมีครบทุกชิ้น ทั้งที่ผูกบทและไม่ผูก', async () => {
    renderAt(`/courses/${COURSE_ID}/assignments`)
    expect(await screen.findByText('งานใกล้ส่ง')).toBeInTheDocument()
    expect(screen.getByText('งานอิสระ')).toBeInTheDocument()
  })

  it('บทที่มีแค่งาน ไม่ขึ้นว่า "ยังไม่มีเนื้อหา"', async () => {
    fetchStudentModules.mockResolvedValue([{ id: 40, title: 'ฟังก์ชัน', description: '', contents: [] }])
    const { user } = renderAt(`/courses/${COURSE_ID}`)
    const toggle = await screen.findByRole('button', { name: /ฟังก์ชัน/ })
    await waitFor(() => expect(toggle).toHaveTextContent('งาน 2 ชิ้น'))
    await user.click(toggle)
    expect(screen.queryByText('ยังไม่มีเนื้อหาในบทนี้')).not.toBeInTheDocument()
  })

  it('มีทั้งเนื้อหา แบบทดสอบ และงาน → หัวบทบอกครบ แบบทดสอบอยู่ก่อนงาน', async () => {
    fetchStudentQuizzes.mockResolvedValue([makeStudentQuiz(1, { module: 40 })])
    const { user } = renderAt(`/courses/${COURSE_ID}`)
    const toggle = await screen.findByRole('button', { name: /ฟังก์ชัน/ })
    await waitFor(() => expect(toggle).toHaveTextContent('1 รายการ แบบทดสอบ 1 ชุด และงาน 2 ชิ้น'))
    await user.click(toggle)
    const headings = screen.getAllByRole('heading', { level: 4 }).map((heading) => heading.textContent)
    expect(headings.slice(-2)).toEqual(['แบบทดสอบของบทนี้', 'งานของบทนี้'])
  })

  it('กดงานจากบทเรียน → ปุ่มกลับของหน้าส่งงานพากลับบทเรียน', async () => {
    fetchStudentAssignment.mockResolvedValue(makeStudentAssignment(2, { title: 'งานใกล้ส่ง', module: 40 }))
    const { user } = renderAt(`/courses/${COURSE_ID}`)
    await user.click(await screen.findByRole('button', { name: /ฟังก์ชัน/ }))
    await user.click(await screen.findByRole('link', { name: /งานใกล้ส่ง/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'งานใกล้ส่ง' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Python พื้นฐาน' })).toHaveAttribute(
      'href',
      `/courses/${COURSE_ID}`,
    )
  })
})

describe('หน้าส่งงาน', () => {
  it('ยังไม่ส่ง: ไฟล์ที่รับไม่ได้ขึ้นเหตุผลและไม่ถูกส่ง ; ส่งสำเร็จแล้วเห็นงานที่ส่ง', async () => {
    const assignment = makeStudentAssignment(5, { title: 'เขียนฟังก์ชันคำนวณเกรด' })
    fetchStudentAssignment.mockResolvedValue(assignment)
    const submitted = { ...assignment, my_submission: makeSubmission({ note: 'ลองหลายกรณีแล้ว' }) }
    submitAssignment.mockResolvedValue(submitted)
    const { user } = renderAt(`/courses/${COURSE_ID}/assignments/5`)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'เขียนฟังก์ชันคำนวณเกรด' }),
    ).toBeInTheDocument()
    await user.upload(fileInput(), [makeFile('calculate_gpa.py'), makeFile('old.rar')])
    expect(screen.getByText('ไม่รับไฟล์ .rar ให้รวมเป็น .zip แล้วเลือกใหม่')).toBeInTheDocument()
    expect(screen.getByText('ไฟล์ที่มีข้อความสีแดงจะไม่ถูกส่ง')).toBeInTheDocument()
    await user.type(screen.getByLabelText(/หมายเหตุถึงผู้สอน/), 'ลองหลายกรณีแล้ว')

    fetchStudentAssignment.mockResolvedValue(submitted)
    await user.click(screen.getByRole('button', { name: 'ส่งงาน 1 ไฟล์' }))
    const sent = submitAssignment.mock.calls[0]!
    expect(sent[2].files.map((file) => file.name)).toEqual(['calculate_gpa.py'])
    expect(sent[2]).toMatchObject({ note: 'ลองหลายกรณีแล้ว', confirmLate: false })

    expect(await screen.findByRole('heading', { name: 'งานที่ส่งแล้ว' })).toHaveFocus()
    expect(screen.getByText('ส่งงานแล้ว')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'ดาวน์โหลด calculate_gpa.py' })).toBeInTheDocument()
  })

  it('กด ✕ เอาไฟล์ออก → โฟกัสไปปุ่มเลือกไฟล์ ไม่หลุดไปต้นหน้า (กติกาโฟกัส — พบตอนทดสอบขั้น 6.7)', async () => {
    fetchStudentAssignment.mockResolvedValue(makeStudentAssignment(5))
    const { user } = renderAt(`/courses/${COURSE_ID}/assignments/5`)
    await screen.findByRole('heading', { level: 1 })
    await user.upload(fileInput(), [makeFile('a.py'), makeFile('b.py')])

    await user.click(screen.getByRole('button', { name: 'เอาไฟล์ a.py ออก' }))
    expect(screen.queryByText('a.py')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ลากไฟล์มาวาง/ })).toHaveFocus()
  })

  it('เปลี่ยนไฟล์ที่ส่ง: เลือกชุดใหม่ทั้งชุด ; "เก็บงานเดิมไว้" กลับไปเห็นชุดเดิม (งย1)', async () => {
    fetchStudentAssignment.mockResolvedValue(makeStudentAssignment(5, { my_submission: makeSubmission() }))
    const { user } = renderAt(`/courses/${COURSE_ID}/assignments/5`)

    await user.click(await screen.findByRole('button', { name: 'เปลี่ยนไฟล์ที่ส่ง' }))
    expect(screen.getByRole('heading', { name: 'เปลี่ยนไฟล์ที่ส่ง' })).toBeInTheDocument()
    // เปิดฟอร์มแล้วไม่มีไฟล์ชุดเดิมติดมา — ผู้เรียนเลือกชุดใหม่ทั้งชุด
    expect(screen.queryByRole('list', { name: 'ไฟล์ที่เลือก' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'เก็บงานเดิมไว้' }))
    expect(screen.getByRole('heading', { name: 'งานที่ส่งแล้ว' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'ดาวน์โหลด calculate_gpa.py' })).toBeInTheDocument()
  })

  it('เลยกำหนด (รับส่งช้า): เตือนก่อน + ถามยืนยัน แล้วส่งพร้อม confirmLate', async () => {
    const assignment = makeStudentAssignment(5, {
      due_at: '2026-11-27T16:59:00Z',
      is_past_due: true,
      would_be_late: true,
    })
    fetchStudentAssignment.mockResolvedValue(assignment)
    submitAssignment.mockResolvedValue({ ...assignment, my_submission: makeSubmission({ is_late: true }) })
    const { user } = renderAt(`/courses/${COURSE_ID}/assignments/5`)

    expect(await screen.findByText('เลยกำหนดส่งแล้ว ถ้าส่งตอนนี้งานจะติดป้าย "ส่งช้า"')).toBeInTheDocument()
    await user.upload(fileInput(), [makeFile('calculate_gpa.py')])
    await user.click(screen.getByRole('button', { name: 'ส่งงาน (ส่งช้า)' }))
    const dialog = screen.getByRole('alertdialog', { name: 'ส่งงานแบบส่งช้า?' })
    expect(submitAssignment).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'ส่งงาน (ส่งช้า)' }))
    expect(submitAssignment.mock.calls[0]![2]).toMatchObject({ confirmLate: true })
  })

  it('ตรวจแล้ว: คะแนน + ข้อเสนอแนะ ไม่มีปุ่มเปลี่ยนไฟล์', async () => {
    fetchStudentAssignment.mockResolvedValue(
      makeStudentAssignment(5, {
        submit_block: 'submission_already_graded',
        my_submission: makeSubmission({
          status: 'graded',
          score: '9.00',
          feedback: 'ดีมาก แต่ยังไม่ตรวจเกรดติดลบ',
          graded_at: '2026-11-28T03:00:00Z',
        }),
      }),
    )
    renderAt(`/courses/${COURSE_ID}/assignments/5`)

    const grade = await screen.findByRole('region', { name: 'คะแนนและข้อเสนอแนะ' })
    expect(grade).toHaveTextContent('9/ 10')
    expect(within(grade).getByText('ดีมาก แต่ยังไม่ตรวจเกรดติดลบ')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'งานที่ส่ง' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'เปลี่ยนไฟล์ที่ส่ง' })).not.toBeInTheDocument()
  })

  it('ปิดรับแล้วและยังไม่ได้ส่ง: กล่องปิดรับ ไม่มีฟอร์ม', async () => {
    fetchStudentAssignment.mockResolvedValue(
      makeStudentAssignment(5, {
        due_at: '2026-11-27T16:59:00Z',
        late_policy: 'closed_after_due',
        is_past_due: true,
        submit_block: 'submission_closed',
      }),
    )
    renderAt(`/courses/${COURSE_ID}/assignments/5`)

    expect(await screen.findByText('ปิดรับงานแล้ว')).toBeInTheDocument()
    expect(screen.queryByLabelText('เพิ่มไฟล์', { selector: 'input' })).not.toBeInTheDocument()
  })

  it('ไม่พบงาน (404) → "ไม่พบงาน"', async () => {
    fetchStudentAssignment.mockRejectedValue(new ApiError(404, 'not_found', {}))
    renderAt(`/courses/${COURSE_ID}/assignments/99`)
    expect(await screen.findByRole('alert')).toHaveTextContent('ไม่พบงาน')
  })
})
