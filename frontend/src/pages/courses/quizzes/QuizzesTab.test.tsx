/**
 * test ของแท็บแบบทดสอบของผู้สอน /courses/:courseId/quizzes (ขั้น 5.5 ก1)
 * แทนที่ฟังก์ชันเรียก API ด้วยตัวปลอม (ไม่เรียก backend จริง) ; ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
 */
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../api/client'
import * as contentApi from '../../../api/content'
import * as coursesApi from '../../../api/courses'
import * as quizzesApi from '../../../api/quizzes'
import { makeModule } from '../content/testData'
import { makeCourse, renderCoursePage } from '../testUtils'
import QuizzesTab from './QuizzesTab'
import { makeQuiz } from './testData'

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
  fetchQuizzes: vi.fn(),
  createQuiz: vi.fn(),
  runQuizAction: vi.fn(),
  deleteQuiz: vi.fn(),
}))
const fetchCourse = vi.mocked(coursesApi.fetchCourse)
const fetchModules = vi.mocked(contentApi.fetchModules)
const api = vi.mocked(quizzesApi)

const MODULES = [makeModule(21, { title: 'ก้าวแรกกับ Python' }), makeModule(22, { title: 'โครงสร้างควบคุม' })]
const PUBLISHED = makeQuiz(1, {
  title: 'แบบทดสอบท้ายบทที่ 2',
  module: 22,
  module_title: 'โครงสร้างควบคุม',
  time_limit_minutes: 20,
  question_count: 6,
  total_points: '10.00',
  is_published: true,
  published_at: '2026-11-21T03:00:00Z',
  student_count: 1,
  is_locked: true,
  can_delete: false,
})
const DRAFT = makeQuiz(2, {
  title: 'สอบย่อยครั้งที่ 2',
  question_count: 3,
  total_points: '2.50',
  // 02:00 UTC = 09:00 เวลาไทย
  available_from: '2026-12-05T02:00:00Z',
})

const renderTab = (isAdmin = false) =>
  renderCoursePage('/courses/204111-1-2569/quizzes', null, null, isAdmin, {
    prefillQuizzes: null,
    quizzes: <QuizzesTab />,
  })

/** แถวของแบบทดสอบชื่อนี้ */
async function row(title: string) {
  const link = await screen.findByRole('link', { name: title })
  return link.closest('li') as HTMLElement
}

beforeEach(() => {
  vi.resetAllMocks()
  fetchCourse.mockResolvedValue(makeCourse())
  fetchModules.mockResolvedValue(MODULES)
  api.fetchQuizzes.mockResolvedValue([PUBLISHED, DRAFT])
})

describe('รายการแบบทดสอบ', () => {
  it('แท็บแบบทดสอบมีเลขจำนวนชุด + สรุป + ข้อมูลแต่ละแถวตาม board', async () => {
    renderTab()

    const tabs = await screen.findByRole('navigation', { name: 'ส่วนของรายวิชา' })
    const quizTab = await within(tabs).findByRole('link', { name: 'แบบทดสอบ2' })
    expect(quizTab).toHaveAttribute('aria-current', 'page')
    expect(await screen.findByText('2 ชุด')).toBeInTheDocument()
    expect(screen.getByText('เผยแพร่แล้ว 1 ชุด')).toBeInTheDocument()

    const published = await row('แบบทดสอบท้ายบทที่ 2')
    // ชื่อบทล้วน ๆ ไม่มีลำดับนำหน้า ; คะแนนตัดศูนย์ท้าย ; ตัวหารคือผู้เรียนที่กำลังเรียนในวิชา (2 คน)
    expect(within(published).getByText('โครงสร้างควบคุม')).toBeInTheDocument()
    expect(within(published).getByText('6 ข้อ 10 คะแนน')).toBeInTheDocument()
    expect(within(published).getByText('จับเวลา 20 นาที')).toBeInTheDocument()
    expect(within(published).getAllByText('ทำแล้ว 1 / 2 คน').length).toBeGreaterThan(0)
    expect(within(published).getAllByText('เผยแพร่แล้ว').length).toBeGreaterThan(0)

    const draft = await row('สอบย่อยครั้งที่ 2')
    expect(within(draft).getByText('ไม่อยู่ในบทใด')).toBeInTheDocument()
    expect(within(draft).getByText('3 ข้อ 2.5 คะแนน')).toBeInTheDocument()
    expect(within(draft).getByText('ไม่จับเวลา')).toBeInTheDocument()
    expect(within(draft).getAllByText('เปิดให้ทำ 5 ธ.ค. 2569 09:00').length).toBeGreaterThan(0)
    expect(within(draft).getAllByText('ร่าง').length).toBeGreaterThan(0)
  })

  it('"ลบ" แสดงตาม can_delete + ข้อความใต้รายการบอกเหตุผล', async () => {
    renderTab()

    const published = await row('แบบทดสอบท้ายบทที่ 2')
    expect(
      within(published).getByRole('button', { name: 'ยกเลิกเผยแพร่ แบบทดสอบท้ายบทที่ 2' }),
    ).toBeInTheDocument()
    expect(within(published).queryByRole('button', { name: /^ลบ/ })).not.toBeInTheDocument()
    const draft = await row('สอบย่อยครั้งที่ 2')
    expect(within(draft).getByRole('button', { name: 'เผยแพร่ สอบย่อยครั้งที่ 2' })).toBeInTheDocument()
    expect(within(draft).getByRole('button', { name: 'ลบ สอบย่อยครั้งที่ 2' })).toBeInTheDocument()
    expect(screen.getByText(/ลบได้เฉพาะแบบทดสอบที่ยังไม่มีผู้เรียนเริ่มทำ/)).toBeInTheDocument()
    // "แก้ไข" พาไปหน้าแบบทดสอบ
    expect(within(draft).getByRole('link', { name: 'แก้ไข สอบย่อยครั้งที่ 2' })).toHaveAttribute(
      'href',
      '/courses/204111-1-2569/quizzes/2',
    )
  })

  it('ยังไม่มีแบบทดสอบ → ข้อความชวนสร้าง', async () => {
    api.fetchQuizzes.mockResolvedValue([])
    renderTab()

    expect(await screen.findByText('ยังไม่มีแบบทดสอบ')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'สร้างแบบทดสอบ' })).toBeInTheDocument()
  })

  it('ผู้ดูแลระบบดูอย่างเดียว: ไม่มีปุ่มสร้าง / ปุ่มในแถว + ข้อความบอกเหตุผล', async () => {
    renderTab(true)

    await row('สอบย่อยครั้งที่ 2')
    expect(screen.getByText(/ผู้ดูแลระบบดูแบบทดสอบได้อย่างเดียว/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'สร้างแบบทดสอบ' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^(ลบ|เผยแพร่|ยกเลิกเผยแพร่) / })).not.toBeInTheDocument()
  })
})

describe('เผยแพร่ / ลบ', () => {
  it('เผยแพร่ชุดที่ยังไม่มีคำถาม → แถบแดงบอกเหตุผลจาก backend', async () => {
    api.runQuizAction.mockRejectedValue(new ApiError(409, 'quiz_has_no_questions'))
    const { user } = renderTab()

    await user.click(
      within(await row('สอบย่อยครั้งที่ 2')).getByRole('button', { name: 'เผยแพร่ สอบย่อยครั้งที่ 2' }),
    )

    expect(api.runQuizAction).toHaveBeenCalledWith('204111-1-2569', 2, 'publish')
    expect(await screen.findByRole('alert')).toHaveTextContent('เพิ่มคำถามอย่างน้อย 1 ข้อก่อนเผยแพร่')
  })

  it('ยกเลิกเผยแพร่ → เรียก unpublish แล้วโหลดรายการใหม่', async () => {
    api.runQuizAction.mockResolvedValue(makeQuiz(1))
    const { user } = renderTab()

    await user.click(
      within(await row('แบบทดสอบท้ายบทที่ 2')).getByRole('button', {
        name: 'ยกเลิกเผยแพร่ แบบทดสอบท้ายบทที่ 2',
      }),
    )

    expect(api.runQuizAction).toHaveBeenCalledWith('204111-1-2569', 1, 'unpublish')
    await waitFor(() => expect(api.fetchQuizzes).toHaveBeenCalledTimes(2))
  })

  it('มีคนเริ่มทำก่อนกดยืนยันลบ → บอกเหตุผลในหน้าต่าง แบบทดสอบยังอยู่', async () => {
    api.deleteQuiz.mockRejectedValue(new ApiError(409, 'quiz_has_attempts'))
    const { user } = renderTab()
    await user.click(
      within(await row('สอบย่อยครั้งที่ 2')).getByRole('button', { name: 'ลบ สอบย่อยครั้งที่ 2' }),
    )
    const dialog = within(await screen.findByRole('alertdialog'))
    await user.click(dialog.getByRole('button', { name: 'ลบแบบทดสอบ' }))
    expect(await dialog.findByText(/มีผู้เรียนเริ่มทำแบบทดสอบนี้แล้วจึงลบไม่ได้/)).toBeInTheDocument()
    expect(await row('สอบย่อยครั้งที่ 2')).toBeInTheDocument()
  })

  it('ลบ: หน้าต่างบอกจำนวนข้อ → ยืนยัน → แถบเขียว + โฟกัสหัวข้อ', async () => {
    api.deleteQuiz.mockResolvedValue()
    const { user } = renderTab()

    await user.click(
      within(await row('สอบย่อยครั้งที่ 2')).getByRole('button', { name: 'ลบ สอบย่อยครั้งที่ 2' }),
    )
    const dialog = await screen.findByRole('alertdialog', { name: 'ลบแบบทดสอบนี้?' })
    expect(dialog).toHaveTextContent('สอบย่อยครั้งที่ 2 และคำถามทั้ง 3 ข้อจะถูกลบถาวร กู้คืนไม่ได้')
    api.fetchQuizzes.mockResolvedValue([PUBLISHED])
    await user.click(within(dialog).getByRole('button', { name: 'ลบแบบทดสอบ' }))

    expect(api.deleteQuiz).toHaveBeenCalledWith('204111-1-2569', 2)
    expect(await screen.findByText('ลบ "สอบย่อยครั้งที่ 2" แล้ว')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'แบบทดสอบ', level: 2 })).toHaveFocus())
  })
})

describe('สร้างแบบทดสอบ (คด1)', () => {
  it('ชื่อห้ามว่าง (พิมพ์แล้วข้อความหาย) ; เปิดแสดงท้ายบทแต่ไม่เลือกบท → บอกให้เลือก', async () => {
    const { user } = renderTab()
    await user.click(await screen.findByRole('button', { name: 'สร้างแบบทดสอบ' }))
    const dialog = await screen.findByRole('dialog', { name: 'สร้างแบบทดสอบ' })
    // โฟกัสช่องชื่อตั้งแต่เปิด (หน้าต่างกรอกข้อมูล)
    expect(within(dialog).getByLabelText('ชื่อแบบทดสอบ')).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: 'สร้างแบบทดสอบ' }))
    expect(within(dialog).getByText('กรุณากรอกข้อมูลช่องนี้')).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('ชื่อแบบทดสอบ'), 'สอบย่อยครั้งที่ 3')
    // พิมพ์แล้วข้อความแดงหาย (เหมือนหน้าต่างอื่น — พบตอนทดสอบใน Chrome ว่าเดิมค้างอยู่)
    expect(within(dialog).queryByText('กรุณากรอกข้อมูลช่องนี้')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('switch', { name: 'แสดงท้ายบท' }))
    await user.click(within(dialog).getByRole('button', { name: 'สร้างแบบทดสอบ' }))
    expect(within(dialog).getByText(/เลือกบทที่จะแสดงแบบทดสอบนี้/)).toBeInTheDocument()
    expect(api.createQuiz).not.toHaveBeenCalled()
  })

  it('สร้างสำเร็จ → ส่งชื่อ + บท แล้วพาไปหน้าแบบทดสอบชุดใหม่', async () => {
    api.createQuiz.mockResolvedValue(makeQuiz(9, { title: 'สอบย่อยครั้งที่ 3', module: 22 }))
    const { user, router } = renderTab()
    await user.click(await screen.findByRole('button', { name: 'สร้างแบบทดสอบ' }))
    const dialog = await screen.findByRole('dialog', { name: 'สร้างแบบทดสอบ' })

    await user.type(within(dialog).getByLabelText('ชื่อแบบทดสอบ'), '  สอบย่อยครั้งที่ 3 ')
    await user.click(within(dialog).getByRole('switch', { name: 'แสดงท้ายบท' }))
    await user.selectOptions(within(dialog).getByLabelText('บท'), 'โครงสร้างควบคุม')
    await user.click(within(dialog).getByRole('button', { name: 'สร้างแบบทดสอบ' }))

    expect(api.createQuiz).toHaveBeenCalledWith('204111-1-2569', { title: 'สอบย่อยครั้งที่ 3', module: 22 })
    await waitFor(() => expect(router.state.location.pathname).toBe('/courses/204111-1-2569/quizzes/9'))
  })

  it('วิชายังไม่มีบท → ไม่มีสวิตช์แสดงท้ายบท ; สร้างแบบไม่ผูกบท', async () => {
    fetchModules.mockResolvedValue([])
    api.createQuiz.mockResolvedValue(makeQuiz(9))
    const { user } = renderTab()
    await user.click(await screen.findByRole('button', { name: 'สร้างแบบทดสอบ' }))
    const dialog = await screen.findByRole('dialog', { name: 'สร้างแบบทดสอบ' })

    expect(within(dialog).queryByRole('switch')).not.toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('ชื่อแบบทดสอบ'), 'แบบฝึกหัด')
    await user.click(within(dialog).getByRole('button', { name: 'สร้างแบบทดสอบ' }))
    expect(api.createQuiz).toHaveBeenCalledWith('204111-1-2569', { title: 'แบบฝึกหัด', module: null })
  })
})
