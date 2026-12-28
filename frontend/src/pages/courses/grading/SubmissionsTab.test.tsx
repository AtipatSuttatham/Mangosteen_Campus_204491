/**
 * test ของแท็บงานที่ส่ง / หน้าตรวจ (ขั้น 6.6 ข) ; API เป็นตัวปลอม ข้อมูลสมมติ
 * jsdom ไม่มี matchMedia → ทำงานแบบมือถือ (รายชื่อ → แตะชื่อ → หน้าของคนนั้น) ; บาง test จำลองจอใหญ่เอง
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as assignmentsApi from '../../../api/assignments'
import { ApiError } from '../../../api/client'
import * as contentApi from '../../../api/content'
import * as coursesApi from '../../../api/courses'
import * as gradingApi from '../../../api/grading'
import * as authContext from '../../../auth/AuthContext'
import AssignmentPage from '../assignments/AssignmentPage'
import AssignmentSettingsTab from '../assignments/AssignmentSettingsTab'
import { makeAssignment, makeAttachment } from '../assignments/testData'
import { makeCourse } from '../testUtils'
import SubmissionsTab from './SubmissionsTab'
import { makeDetail, makeGradingSubmission, makeRoster, makeRow } from './testData'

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
vi.mock('../../../api/assignments', async (importOriginal) => ({
  ...(await importOriginal<typeof assignmentsApi>()),
  fetchAssignment: vi.fn(),
}))
vi.mock('../../../api/grading', async (importOriginal) => ({
  ...(await importOriginal<typeof gradingApi>()),
  fetchRoster: vi.fn(),
  fetchGradingDetail: vi.fn(),
  saveGrade: vi.fn(),
  fetchFileText: vi.fn(),
}))
const useAuth = vi.mocked(authContext.useAuth)
const api = vi.mocked(gradingApi)

const COURSE = '204111-1-2569'
const ROWS = [
  makeRow('670510001', 'กมล', 'graded'),
  makeRow('670510002', 'ขวัญ', 'pending'),
  makeRow('670510003', 'คณิน', 'not_submitted'),
  makeRow('670510004', 'จิรา', 'pending', { is_late: true }),
]
const detailOf = (id: string, submission = makeGradingSubmission()) => {
  const row = ROWS.find((item) => item.student.id === id)!
  return makeDetail(row, row.status === 'not_submitted' ? null : submission)
}

function setRole(role: 'teacher' | 'admin') {
  useAuth.mockReturnValue({ user: { role } } as ReturnType<typeof authContext.useAuth>)
}

function renderTab(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/courses/:courseId/assignments/:assignmentId',
        element: <AssignmentPage />,
        children: [
          { index: true, element: <AssignmentSettingsTab /> },
          { path: 'submissions/:studentId?', element: <SubmissionsTab /> },
        ],
      },
      { path: '/courses/:courseId/assignments', element: <p>แท็บงาน</p> },
    ],
    { initialEntries: [`/courses/${COURSE}/assignments/7/${path}`] },
  )
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), router, queryClient }
}

/** จำลองจอกว้าง ≥ 1024px (jsdom ไม่มี matchMedia) */
function asDesktop() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  setRole('teacher')
  vi.mocked(coursesApi.fetchCourse).mockResolvedValue(makeCourse())
  vi.mocked(contentApi.fetchModules).mockResolvedValue([])
  vi.mocked(assignmentsApi.fetchAssignment).mockResolvedValue(
    makeAssignment(7, { title: 'เขียนฟังก์ชันคำนวณเกรด', is_published: true, submitted_count: 3 }),
  )
  api.fetchRoster.mockResolvedValue(makeRoster(ROWS))
  api.fetchGradingDetail.mockImplementation(async (_course, _assignment, id) => detailOf(id))
  api.fetchFileText.mockResolvedValue({
    id: 901,
    file_name: 'calculate_gpa.py',
    text: 'print(1)\nprint(2)\n',
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('รายชื่อ', () => {
  it('ปุ่มกรองมีจำนวนจาก backend ; เลือกรอตรวจ → เห็นเฉพาะคนที่รอ + เก็บใน ?filter=', async () => {
    const { user, router } = renderTab('submissions')
    const list = await screen.findByRole('region', { name: 'ผู้เรียน' })
    expect(within(list).getAllByRole('link')).toHaveLength(4)
    await user.click(screen.getByRole('button', { name: 'รอตรวจ 2' }))
    expect(
      within(list)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([expect.stringContaining('ขวัญ'), expect.stringContaining('จิรา')])
    expect(router.state.location.search).toBe('?filter=pending')
    expect(screen.getByRole('button', { name: 'รอตรวจ 2' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('แท็บ "งานที่ส่ง" แสดงจำนวนคนที่ส่งแล้ว และเป็นแท็บที่เลือกอยู่', async () => {
    renderTab('submissions')
    const tab = await screen.findByRole('link', { name: /งานที่ส่ง/ })
    await waitFor(() => expect(tab).toHaveTextContent('3'))
    expect(tab).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'โจทย์และการตั้งค่า' })).not.toHaveAttribute('aria-current')
  })

  it('จอใหญ่ที่ยังไม่ได้เลือกใคร → เปิดคนแรกที่รอตรวจให้เลย (แทนที่ประวัติ)', async () => {
    asDesktop()
    const { router } = renderTab('submissions')
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/courses/${COURSE}/assignments/7/submissions/670510002`),
    )
    expect(router.state.historyAction).toBe('REPLACE')
    expect(await screen.findByRole('heading', { name: 'ขวัญ ทดสอบ' })).toBeInTheDocument()
  })
})

describe('ให้คะแนน', () => {
  it('เนื้อไฟล์โค้ดแสดงพร้อมเลขบรรทัด', async () => {
    renderTab('submissions/670510002')
    const code = await screen.findByRole('group', { name: 'เนื้อหาไฟล์ calculate_gpa.py' })
    expect(within(code).getByText('print(2)')).toBeInTheDocument()
    expect(within(code).getByText('2')).toHaveAttribute('aria-hidden', 'true')
  })

  it('สลับไฟล์แล้วกล่องเนื้อไฟล์ไม่หดลง — หน้าจึงไม่เลื่อนเอง (ขั้น 6.15)', async () => {
    const files = [
      { ...makeAttachment(901, 'long.py'), mime_type: 'text/x-python' },
      { ...makeAttachment(902, 'short.zip'), mime_type: 'application/zip' },
    ]
    api.fetchGradingDetail.mockImplementation(async (_course, _assignment, id) =>
      detailOf(id, makeGradingSubmission({ files })),
    )
    const { user } = renderTab('submissions/670510002')
    const code = await screen.findByRole('group', { name: 'เนื้อหาไฟล์ long.py' })
    // jsdom ไม่จัดวางหน้าจอ ความสูงเป็น 0 เสมอ → จำลองว่าไฟล์แรกสูง 560px
    const body = code.parentElement!
    vi.spyOn(body, 'offsetHeight', 'get').mockReturnValue(560)
    await user.click(screen.getByRole('button', { name: 'short.zip' }))
    expect(screen.queryByRole('group', { name: 'เนื้อหาไฟล์ long.py' })).not.toBeInTheDocument()
    expect(body).toHaveStyle({ minHeight: '560px' })
  })

  it('คะแนนเกินคะแนนเต็ม → บอกใต้ช่อง ไม่ส่ง', async () => {
    const { user } = renderTab('submissions/670510002')
    await user.type(await screen.findByLabelText('คะแนน'), '11')
    await user.click(screen.getByRole('button', { name: 'บันทึกโดยยังไม่ไปคนถัดไป' }))
    expect(await screen.findByText('คะแนนต้องไม่เกินคะแนนเต็ม')).toBeInTheDocument()
    expect(screen.getByLabelText('คะแนน')).toHaveAttribute('aria-invalid', 'true')
    expect(api.saveGrade).not.toHaveBeenCalled()
  })

  it('บันทึกและไปคนถัดไป → ส่งพร้อม submitted_at ที่เห็น แล้วเปิดคนถัดไปที่รอตรวจ (ไม่ถามออกโดยไม่บันทึก)', async () => {
    api.saveGrade.mockResolvedValue(
      detailOf('670510002', makeGradingSubmission({ status: 'graded', score: '9.00', feedback: 'ดีมาก' })),
    )
    const { user, router } = renderTab('submissions/670510002')
    await user.type(await screen.findByLabelText('คะแนน'), '9')
    await user.type(screen.getByLabelText(/ข้อเสนอแนะถึงผู้เรียน/), ' ดีมาก ')
    await user.click(screen.getByRole('button', { name: 'บันทึกและไปคนถัดไป' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/courses/${COURSE}/assignments/7/submissions/670510004`),
    )
    expect(api.saveGrade).toHaveBeenCalledWith(COURSE, 7, '670510002', {
      score: '9',
      feedback: 'ดีมาก',
      submitted_at: '2026-11-26T14:30:00Z',
    })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(await screen.findByText('บันทึกคะแนนของ ขวัญ ทดสอบ แล้ว')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'จิรา ทดสอบ' })).toHaveFocus()
  })

  it('ผู้เรียนส่งใหม่ระหว่างตรวจ (409) → บอกเหตุผล โหลดงานใหม่ คะแนนที่พิมพ์ยังอยู่', async () => {
    api.saveGrade.mockRejectedValue(new ApiError(409, 'submission_changed'))
    const { user } = renderTab('submissions/670510002')
    await user.type(await screen.findByLabelText('คะแนน'), '8')
    await user.click(screen.getByRole('button', { name: 'บันทึกโดยยังไม่ไปคนถัดไป' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/ส่งงานใหม่/)
    expect(screen.getByLabelText('คะแนน')).toHaveValue('8')
    await waitFor(() => expect(api.fetchGradingDetail).toHaveBeenCalledTimes(2))
  })

  it('โหลดงานซ้ำเบื้องหลังล้มเหลว → หน้าตรวจยังอยู่ คะแนนที่พิมพ์ไม่หาย (พบตอนตรวจโค้ดขั้น 6.7)', async () => {
    const { user, queryClient } = renderTab('submissions/670510002')
    await user.type(await screen.findByLabelText('คะแนน'), '8')
    api.fetchGradingDetail.mockRejectedValue(new ApiError(503, 'unknown'))
    api.fetchRoster.mockRejectedValue(new ApiError(503, 'unknown'))
    await queryClient.refetchQueries()
    // รอจนแคชเป็นสถานะ error จริง (ข้อมูลเดิมยังอยู่) แล้วหน้าวาดใหม่ตามนั้น
    await waitFor(() =>
      expect(queryClient.getQueryCache().findAll({ queryKey: ['grading-detail'] })[0]!.state.status).toBe(
        'error',
      ),
    )
    expect(screen.queryByText('โหลดงานที่ส่งไม่สำเร็จ')).not.toBeInTheDocument()
    expect(screen.queryByText('โหลดรายชื่อไม่สำเร็จ')).not.toBeInTheDocument()
    expect(screen.getByLabelText('คะแนน')).toHaveValue('8')
  })

  it('ผู้เรียนส่งใหม่แล้วหน้าโหลดซ้ำเงียบ ๆ → บันทึกยังส่ง submitted_at ของชุดที่เปิดดู ได้ 409 ก่อน ; บันทึกอีกครั้งใช้ชุดใหม่', async () => {
    const { user, queryClient } = renderTab('submissions/670510002')
    await user.type(await screen.findByLabelText('คะแนน'), '8')
    const resubmitted = detailOf('670510002', makeGradingSubmission({ submitted_at: '2026-11-27T09:00:00Z' }))
    api.fetchGradingDetail.mockResolvedValue(resubmitted)
    await queryClient.refetchQueries({ queryKey: ['grading-detail'] })

    api.saveGrade.mockRejectedValueOnce(new ApiError(409, 'submission_changed'))
    await user.click(screen.getByRole('button', { name: 'บันทึกโดยยังไม่ไปคนถัดไป' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/ส่งงานใหม่/)
    expect(api.saveGrade.mock.calls[0]![3].submitted_at).toBe('2026-11-26T14:30:00Z')

    api.saveGrade.mockResolvedValueOnce(resubmitted)
    await user.click(screen.getByRole('button', { name: 'บันทึกโดยยังไม่ไปคนถัดไป' }))
    await waitFor(() => expect(api.saveGrade).toHaveBeenCalledTimes(2))
    expect(api.saveGrade.mock.calls[1]![3].submitted_at).toBe('2026-11-27T09:00:00Z')
  })

  it('พิมพ์คะแนนค้างแล้วกดกลับรายชื่อ → ถามก่อน ; อยู่ต่อ = ค่ายังอยู่', async () => {
    const { user, router } = renderTab('submissions/670510002')
    await user.type(await screen.findByLabelText('คะแนน'), '7')
    await user.click(screen.getByRole('link', { name: 'งานที่ส่ง' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'ออกโดยไม่บันทึกคะแนน?' })
    await user.click(within(dialog).getByRole('button', { name: 'อยู่ต่อ' }))
    expect(router.state.location.pathname).toBe(`/courses/${COURSE}/assignments/7/submissions/670510002`)
    expect(screen.getByLabelText('คะแนน')).toHaveValue('7')
  })

  it('คนที่ยังไม่ส่ง: ไม่มีช่องคะแนน มีปุ่มไปคนถัดไปที่รอตรวจ', async () => {
    const { user, router } = renderTab('submissions/670510003')
    expect(await screen.findByRole('heading', { name: 'ยังไม่มีงานให้ตรวจ' })).toBeInTheDocument()
    expect(screen.queryByLabelText('คะแนน')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ไปคนถัดไปที่รอตรวจ' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/courses/${COURSE}/assignments/7/submissions/670510004`),
    )
  })

  it('ผู้ดูแลระบบ: เห็นคะแนนที่บันทึกไว้ แก้ไม่ได้', async () => {
    setRole('admin')
    api.fetchGradingDetail.mockResolvedValue(
      detailOf('670510001', makeGradingSubmission({ status: 'graded', score: '9.50', feedback: 'ดี' })),
    )
    renderTab('submissions/670510001')
    expect(await screen.findByText('ได้ 9.5 / 10')).toBeInTheDocument()
    expect(screen.getByText('ผู้ดูแลระบบดูงานที่ส่งได้อย่างเดียว ผู้สอนเป็นคนให้คะแนน')).toBeInTheDocument()
    expect(screen.queryByLabelText('คะแนน')).not.toBeInTheDocument()
  })
})
