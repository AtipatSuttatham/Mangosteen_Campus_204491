/**
 * test ของหน้าสร้างงาน + หน้าแก้ไขงาน (ขั้น 6.4) ; API เป็นตัวปลอม ข้อมูลสมมติ
 * ลำดับการบันทึกละเอียดอยู่ใน saveAssignment.test.ts — ไฟล์นี้ตรวจสิ่งที่ผู้สอนเห็น
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as assignmentsApi from '../../../api/assignments'
import { ApiError } from '../../../api/client'
import * as contentApi from '../../../api/content'
import * as coursesApi from '../../../api/courses'
import * as authContext from '../../../auth/AuthContext'
import { makeModule } from '../content/testData'
import { makeCourse } from '../testUtils'
import * as gradingApi from '../../../api/grading'
import AssignmentPage from './AssignmentPage'
import AssignmentSettingsTab from './AssignmentSettingsTab'
import NewAssignmentPage from './NewAssignmentPage'
import { makeAssignment, makeAttachment } from './testData'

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
  createAssignment: vi.fn(),
  updateAssignment: vi.fn(),
  runAssignmentAction: vi.fn(),
  uploadAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
}))
vi.mock('../../../api/grading', async (importOriginal) => ({
  ...(await importOriginal<typeof gradingApi>()),
  fetchRoster: vi.fn(),
}))
const useAuth = vi.mocked(authContext.useAuth)
const fetchCourse = vi.mocked(coursesApi.fetchCourse)
const api = vi.mocked(assignmentsApi)

const setRole = (role: 'teacher' | 'admin') =>
  useAuth.mockReturnValue({ user: { role } } as ReturnType<typeof authContext.useAuth>)

function renderPage(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: '/courses/:courseId/assignments', element: <p>แท็บงาน</p> },
      { path: '/courses/:courseId/assignments/new', element: <NewAssignmentPage /> },
      {
        path: '/courses/:courseId/assignments/:assignmentId',
        element: <AssignmentPage />,
        // แท็บเริ่มต้นของหน้างาน = โจทย์และการตั้งค่า (ขั้น 6.6 ข — เหมือน router.tsx)
        children: [{ index: true, element: <AssignmentSettingsTab /> }],
      },
    ],
    { initialEntries: [`/courses/204111-1-2569/assignments/${path}`] },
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
  fetchCourse.mockResolvedValue(makeCourse())
  vi.mocked(contentApi.fetchModules).mockResolvedValue([makeModule(21)])
  vi.mocked(gradingApi.fetchRoster).mockResolvedValue({
    summary: { all: 0, pending: 0, graded: 0, late: 0, not_submitted: 0 },
    results: [],
    server_now: '2026-12-20T03:00:00Z',
  })
})

describe('หน้าสร้างงาน', () => {
  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText('ชื่องาน'), 'โปรแกรมเลขคู่')
    await user.type(screen.getByLabelText('คะแนนเต็ม'), '10')
  }

  it('กรอกไม่ครบ → บอกใต้ช่อง + โฟกัสช่องแรกที่ผิด ไม่เรียก API', async () => {
    const { user } = renderPage('new')
    await user.click(await screen.findByRole('button', { name: 'บันทึกและเผยแพร่' }))
    expect(await screen.findByText(/ใส่โจทย์ หรือแนบไฟล์ประกอบอย่างน้อย 1 ไฟล์/)).toBeInTheDocument()
    expect(screen.getByLabelText('ชื่องาน')).toHaveFocus()
    expect(api.createAssignment).not.toHaveBeenCalled()
  })

  it('"ถ้าเลยกำหนดส่ง" ซ่อนจนกว่าจะเริ่มกรอกกำหนดส่ง แล้วบังคับเลือก ; ล้างวันแล้วซ่อนอีก', async () => {
    const { user } = renderPage('new')
    await fill(user)
    const options = () => screen.queryAllByRole('radio')
    expect(options()).toHaveLength(0)

    await user.selectOptions(screen.getByRole('combobox', { name: 'วัน' }), '27')
    expect(options()).toHaveLength(2)
    options().forEach((option) => expect(option).not.toBeChecked())
    await user.click(screen.getByRole('button', { name: 'บันทึกร่าง' }))
    expect(await screen.findByText('เลือกว่าจะรับงานที่ส่งหลังกำหนดหรือไม่')).toBeInTheDocument()
    expect(api.createAssignment).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /^ล้าง/ }))
    expect(options()).toHaveLength(0)
  })

  it('ช่องเลือกบทแสดงแค่ชื่อที่ผู้สอนตั้ง ไม่มี "บทที่ N" นำหน้า', async () => {
    vi.mocked(contentApi.fetchModules).mockResolvedValue([
      makeModule(21),
      makeModule(22, { title: 'บทที่ 3' }),
    ])
    renderPage('new')
    const select = await screen.findByLabelText(/^บท/)
    expect(within(select).getAllByRole('option')[2]).toHaveTextContent(/^บทที่ 3$/)
  })

  it('บันทึกร่าง → กลับแท็บงาน โดยไม่ถูกถามว่าจะออกโดยไม่บันทึก', async () => {
    api.createAssignment.mockResolvedValue(makeAssignment(9, { title: 'โปรแกรมเลขคู่' }))
    const { user } = renderPage('new')
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'บันทึกร่าง' }))
    expect(await screen.findByText('แท็บงาน')).toBeInTheDocument()
    expect(api.createAssignment).toHaveBeenCalledWith('204111-1-2569', {
      title: 'โปรแกรมเลขคู่',
      description: '',
      module: null,
      max_score: '10',
      due_at: null,
      late_policy: 'accept_late',
    })
    expect(api.runAssignmentAction).not.toHaveBeenCalled()
  })

  it('ไฟล์ส่งไม่สำเร็จ → ยังเป็นร่าง ข้อมูลไม่หาย ; บันทึกอีกครั้งไม่สร้างงานซ้ำ', async () => {
    const created = makeAssignment(9, { title: 'โปรแกรมเลขคู่', description: '' })
    api.createAssignment.mockResolvedValue(created)
    api.runAssignmentAction.mockResolvedValue({ ...created, is_published: true })
    api.uploadAttachment.mockRejectedValueOnce(new ApiError(400, 'content_file_mismatch'))
    api.uploadAttachment.mockResolvedValueOnce(makeAttachment(5, 'โจทย์.pdf'))
    const { user } = renderPage('new')
    await fill(user)
    // มี 2 ชิ้นที่ชื่อนี้ได้บนมือถือ จึงเจาะจงช่องเลือกไฟล์
    await user.upload(screen.getByLabelText('เลือกไฟล์', { selector: 'input' }), new File(['x'], 'โจทย์.pdf'))
    await user.click(screen.getByRole('button', { name: 'บันทึกและเผยแพร่' }))
    expect(await screen.findByText(/งานจึงยังเป็นร่างและยังไม่เผยแพร่/)).toBeInTheDocument()
    expect(screen.getByText('เนื้อไฟล์ไม่ตรงกับนามสกุล ไฟล์อาจเสียหรือถูกเปลี่ยนชื่อ')).toBeInTheDocument()
    expect(screen.getByLabelText('ชื่องาน')).toHaveValue('โปรแกรมเลขคู่')
    // ฟอร์มยาวกว่าจอ → พาไปที่ไฟล์ที่มีปัญหา
    await waitFor(() => expect(screen.getByRole('button', { name: 'เอาไฟล์ โจทย์.pdf ออก' })).toHaveFocus())
    expect(api.runAssignmentAction).not.toHaveBeenCalled()

    const publish = screen.getByRole('button', { name: 'บันทึกและเผยแพร่' })
    await waitFor(() => expect(publish).toBeEnabled())
    await user.click(publish)
    expect(await screen.findByText('แท็บงาน')).toBeInTheDocument()
    expect(api.createAssignment).toHaveBeenCalledTimes(1)
    expect(api.runAssignmentAction).toHaveBeenCalledWith('204111-1-2569', 9, 'publish')
  })

  it('กรอกค้างแล้วกดกลับ → ถามก่อน', async () => {
    const { user, router } = renderPage('new')
    await user.type(await screen.findByLabelText('ชื่องาน'), 'ก')
    await user.click(screen.getByRole('link', { name: /งานทั้งหมดของ/ }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'อยู่ต่อ' }))
    expect(router.state.location.pathname).toMatch(/new$/)
  })

  it('วิชาที่ปิดแล้ว → กลับแท็บงาน', async () => {
    fetchCourse.mockResolvedValue(makeCourse({ is_closed: true }))
    renderPage('new')
    expect(await screen.findByText('แท็บงาน')).toBeInTheDocument()
  })
})

describe('หน้าแก้ไขงาน', () => {
  const PUBLISHED = makeAssignment(3, {
    title: 'โปรแกรมเลขคู่',
    is_published: true,
    can_delete: false,
    graded_count: 12,
    max_score_locked: true,
    attachments: [makeAttachment(5, 'โจทย์.pdf')],
  })

  it('คะแนนเต็มล็อกหลังตรวจคนแรก + บอกเหตุผล (งธ1) ; ส่งเฉพาะช่องที่แก้', async () => {
    api.fetchAssignment.mockResolvedValue(PUBLISHED)
    api.updateAssignment.mockResolvedValue({ ...PUBLISHED, title: 'ชื่อใหม่' })
    const { user } = renderPage('3')
    const title = await screen.findByLabelText('ชื่องาน')
    expect(screen.getByLabelText('คะแนนเต็ม')).toBeDisabled()
    expect(screen.getByText('แก้คะแนนเต็มไม่ได้ เพราะตรวจไปแล้ว 12 คน')).toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'บันทึก' })
    expect(save).toBeDisabled()
    await user.clear(title)
    await user.type(title, 'ชื่อใหม่')
    await user.click(save)
    expect(await screen.findByText('บันทึกแล้ว')).toBeInTheDocument()
    expect(api.updateAssignment).toHaveBeenCalledWith('204111-1-2569', 3, { title: 'ชื่อใหม่' })
  })

  it('เอาไฟล์ออกมีผลเมื่อบันทึก นำกลับได้ (งพ1)', async () => {
    api.fetchAssignment.mockResolvedValue(PUBLISHED)
    api.deleteAttachment.mockResolvedValue()
    const { user } = renderPage('3')
    await user.click(await screen.findByRole('button', { name: 'เอาไฟล์ โจทย์.pdf ออก' }))
    expect(screen.getByText('จะลบเมื่อบันทึก')).toBeInTheDocument()
    expect(api.deleteAttachment).not.toHaveBeenCalled()
    const restore = screen.getByRole('button', { name: 'นำไฟล์ โจทย์.pdf กลับ' })
    expect(restore).toHaveFocus()
    await user.click(restore)
    expect(screen.getByRole('button', { name: 'บันทึก' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'เอาไฟล์ โจทย์.pdf ออก' }))
    await user.click(screen.getByRole('button', { name: 'บันทึก' }))
    await waitFor(() => expect(api.deleteAttachment).toHaveBeenCalledWith('204111-1-2569', 5))
    expect(await screen.findByText('บันทึกแล้ว')).toBeInTheDocument()
  })

  it('ผู้ดูแลระบบ: ดูอย่างเดียว แต่เปิดไฟล์โจทย์ได้', async () => {
    setRole('admin')
    api.fetchAssignment.mockResolvedValue(PUBLISHED)
    renderPage('3')
    expect(await screen.findByLabelText('ชื่องาน')).toBeDisabled()
    expect(screen.getByRole('link', { name: /โจทย์\.pdf/ })).toHaveAttribute('href', '/media/5')
    expect(screen.queryByRole('button', { name: 'บันทึก' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ยกเลิกเผยแพร่' })).not.toBeInTheDocument()
  })

  it('ไม่พบ / ไม่มีสิทธิ์ → "ไม่พบงาน"', async () => {
    api.fetchAssignment.mockRejectedValue(new ApiError(404, 'not_found'))
    renderPage('3')
    expect(await screen.findByText('ไม่พบงาน')).toBeInTheDocument()
  })
})
