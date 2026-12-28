/**
 * test ของแท็บงานของผู้สอน /courses/:courseId/assignments (ขั้น 6.4)
 * แทนที่ฟังก์ชันเรียก API ด้วยตัวปลอม ; ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
 */
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as assignmentsApi from '../../../api/assignments'
import { ApiError } from '../../../api/client'
import * as contentApi from '../../../api/content'
import * as coursesApi from '../../../api/courses'
import { makeModule } from '../content/testData'
import { makeCourse, renderCoursePage } from '../testUtils'
import AssignmentsTab from './AssignmentsTab'
import { makeAssignment } from './testData'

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
  fetchAssignments: vi.fn(),
  runAssignmentAction: vi.fn(),
  deleteAssignment: vi.fn(),
}))
const fetchCourse = vi.mocked(coursesApi.fetchCourse)
const fetchModules = vi.mocked(contentApi.fetchModules)
const api = vi.mocked(assignmentsApi)

const PUBLISHED = makeAssignment(1, {
  title: 'โปรแกรมเลขคู่',
  module: 22,
  module_title: 'โครงสร้างควบคุม',
  // 16:59 UTC = 23:59 เวลาไทย
  due_at: '2099-11-27T16:59:00Z',
  is_published: true,
  submitted_count: 38,
  pending_count: 26,
  can_delete: false,
})
const DRAFT = makeAssignment(2, { title: 'งานร่าง' })

const renderTab = (isAdmin = false) =>
  renderCoursePage('/courses/204111-1-2569/assignments', null, null, isAdmin, {
    prefillAssignments: null,
    assignments: <AssignmentsTab />,
  })

async function row(title: string) {
  const link = await screen.findByRole('link', { name: title })
  return link.closest('li') as HTMLElement
}

beforeEach(() => {
  vi.resetAllMocks()
  fetchCourse.mockResolvedValue(makeCourse())
  fetchModules.mockResolvedValue([makeModule(21), makeModule(22, { title: 'บทที่ 3' })])
  api.fetchAssignments.mockResolvedValue([PUBLISHED, DRAFT])
})

describe('รายการงาน', () => {
  // บทลำดับที่ 2 ที่ผู้สอนตั้งชื่อว่า "บทที่ 3" → แสดงแค่ชื่อ ไม่มีลำดับนำหน้า
  it('แถวบอกชื่อบท คะแนน กำหนดส่งเต็มสำหรับโปรแกรมอ่านหน้าจอ และจำนวนคนส่ง + เลขบนแท็บ', async () => {
    renderTab()
    const item = within(await row('โปรแกรมเลขคู่'))
    expect(await item.findByText('บทที่ 3')).toBeInTheDocument()
    expect(item.getByText('10 คะแนน')).toBeInTheDocument()
    expect(item.getByText('กำหนดส่ง 27 พ.ย. 2642 23:59')).toBeInTheDocument()
    expect(item.getAllByText('รอตรวจ 26').length).toBeGreaterThan(0)
    expect(item.getAllByText('ส่งแล้ว 38 / 42 คน').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'งาน2' })).toBeInTheDocument()
    expect(screen.getByText('รอตรวจ 26 ชิ้น')).toBeInTheDocument()
  })

  it('งานร่างไม่บอกจำนวนคนส่ง ; ไม่มีกำหนดส่งจึงไม่บอกเรื่องส่งช้า ; ปุ่มลบตาม can_delete', async () => {
    renderTab()
    const draft = within(await row('งานร่าง'))
    expect(draft.getByText('ไม่มีกำหนดส่ง')).toBeInTheDocument()
    expect(draft.queryByText('รับส่งช้า')).not.toBeInTheDocument()
    expect(draft.queryByText(/ส่งแล้ว/)).not.toBeInTheDocument()
    expect(draft.getByRole('button', { name: 'ลบ งานร่าง' })).toBeInTheDocument()
    expect(within(await row('โปรแกรมเลขคู่')).queryByRole('button', { name: /^ลบ/ })).not.toBeInTheDocument()
  })

  it('ยังไม่มีงาน → ชวนสร้างงานแรก', async () => {
    api.fetchAssignments.mockResolvedValue([])
    renderTab()
    expect(await screen.findByText('ยังไม่มีงาน')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'สร้างงาน' })).toHaveLength(1)
  })

  it.each([
    ['ผู้ดูแลระบบ', true, {}, /ผู้ดูแลระบบดูงานได้อย่างเดียว/],
    ['วิชาที่ปิดแล้ว', false, { is_closed: true }, /รายวิชานี้ปิดแล้ว/],
  ])('%s: ดูอย่างเดียว', async (_name, isAdmin, course, reason) => {
    fetchCourse.mockResolvedValue(makeCourse(course))
    renderTab(isAdmin)
    const item = await row('งานร่าง')
    expect(screen.getByText(reason)).toBeInTheDocument()
    expect(within(item).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'สร้างงาน' })).not.toBeInTheDocument()
  })
})

describe('ปุ่มในแถว', () => {
  it('ปุ่ม "ตรวจงาน" เฉพาะงานที่มีงานรอตรวจ → แท็บงานที่ส่ง กรองรอตรวจ (ขั้น 6.6 ข)', async () => {
    renderTab()
    const published = await row('โปรแกรมเลขคู่')
    expect(within(published).getByRole('link', { name: 'ตรวจงาน โปรแกรมเลขคู่' })).toHaveAttribute(
      'href',
      '/courses/204111-1-2569/assignments/1/submissions?filter=pending',
    )
    expect(within(await row('งานร่าง')).queryByRole('link', { name: /ตรวจงาน/ })).not.toBeInTheDocument()
  })

  it('เผยแพร่ไม่สำเร็จ (งานเปล่า) → แถบแดงบอกเหตุผล', async () => {
    api.runAssignmentAction.mockRejectedValue(new ApiError(409, 'assignment_empty'))
    const { user } = renderTab()
    await user.click(within(await row('งานร่าง')).getByRole('button', { name: 'เผยแพร่ งานร่าง' }))
    expect(await screen.findByText(/ทำรายการไม่สำเร็จ/)).toBeInTheDocument()
    expect(api.runAssignmentAction).toHaveBeenCalledWith('204111-1-2569', 2, 'publish')
  })

  it('เผยแพร่งานที่เลยกำหนดแล้ว → ถามก่อน บอกผลตามนโยบายส่งช้า', async () => {
    api.fetchAssignments.mockResolvedValue([
      makeAssignment(2, {
        title: 'งานร่าง',
        due_at: '2026-01-01T00:00:00Z',
        late_policy: 'closed_after_due',
      }),
    ])
    api.runAssignmentAction.mockResolvedValue(DRAFT)
    const { user } = renderTab()
    await user.click(within(await row('งานร่าง')).getByRole('button', { name: 'เผยแพร่ งานร่าง' }))
    const dialog = within(screen.getByRole('alertdialog'))
    expect(dialog.getByText(/ผู้เรียนจึงส่งไม่ได้/)).toBeInTheDocument()
    expect(api.runAssignmentAction).not.toHaveBeenCalled()
    await user.click(dialog.getByRole('button', { name: 'เผยแพร่ตามนี้' }))
    await waitFor(() => expect(api.runAssignmentAction).toHaveBeenCalledTimes(1))
  })

  it('มีคนส่งเข้ามาก่อนกดยืนยันลบ → บอกเหตุผลในหน้าต่าง งานยังอยู่', async () => {
    api.deleteAssignment.mockRejectedValue(new ApiError(409, 'assignment_has_submissions'))
    const { user } = renderTab()
    await user.click(within(await row('งานร่าง')).getByRole('button', { name: 'ลบ งานร่าง' }))
    const dialog = within(screen.getByRole('alertdialog'))
    await user.click(dialog.getByRole('button', { name: 'ลบงาน' }))
    expect(await dialog.findByText(/มีผู้เรียนส่งงานนี้แล้วจึงลบไม่ได้/)).toBeInTheDocument()
  })

  it('ลบสำเร็จ → แถบเขียว + โฟกัสหัวข้อ (แถวที่โฟกัสอยู่หายไปแล้ว — กภ1)', async () => {
    api.deleteAssignment.mockResolvedValue()
    const { user } = renderTab()
    await user.click(within(await row('งานร่าง')).getByRole('button', { name: 'ลบ งานร่าง' }))
    api.fetchAssignments.mockResolvedValue([PUBLISHED])
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'ลบงาน' }))
    expect(await screen.findByText('ลบ "งานร่าง" แล้ว')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'งาน' })).toHaveFocus()
  })
})
