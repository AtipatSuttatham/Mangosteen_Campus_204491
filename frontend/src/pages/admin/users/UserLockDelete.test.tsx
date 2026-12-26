/**
 * test ขั้น 5.9 ก — หน้าต่าง "แก้ไขข้อมูลผู้ใช้":
 *   - อีเมล / รหัสล็อกหลังเจ้าของบัญชีเข้าสู่ระบบครั้งแรก (คร2)
 *   - ส่วน "ลบบัญชีถาวร" → หน้าต่างยืนยัน → ลบ (คห1) ; บัญชีที่มีข้อมูลผูกบอกเหตุผลและไม่มีปุ่ม
 * แทนที่ฟังก์ชันเรียก API ด้วยตัวปลอม (ไม่เรียก backend จริง)
 */
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as adminUsersApi from '../../../api/adminUsers'
import { ApiError } from '../../../api/client'
import { ADMIN, makeUser, page, renderUsersPage } from './testUtils'

vi.mock('../../../api/adminUsers', async (importOriginal) => ({
  ...(await importOriginal<typeof adminUsersApi>()),
  fetchAdminUsers: vi.fn(),
  updateAdminUser: vi.fn(),
  deleteAdminUser: vi.fn(),
}))
const fetchAdminUsers = vi.mocked(adminUsersApi.fetchAdminUsers)
const updateAdminUser = vi.mocked(adminUsersApi.updateAdminUser)
const deleteAdminUser = vi.mocked(adminUsersApi.deleteAdminUser)

/** บัญชีใหม่ — ยังไม่เคยเข้าสู่ระบบ ไม่มีข้อมูลผูก */
const FRESH = makeUser(7, { first_name: 'กันต์พงษ์', last_name: 'วิไลรัตน์', email: 'k@example.com' })
/** บัญชีที่ใช้งานแล้ว — ล็อกอีเมล / รหัส และมีข้อมูลผูก */
const USED = makeUser(8, {
  first_name: 'มานี',
  last_name: 'มีนา',
  email: 'm@example.com',
  last_login: '2026-12-01T03:00:00Z',
  identity_locked: true,
  has_linked_data: true,
  role_locked: true,
})
const SELF = makeUser(ADMIN.id, { first_name: ADMIN.first_name, last_name: ADMIN.last_name, role: 'admin' })

beforeEach(() => {
  fetchAdminUsers.mockReset()
  updateAdminUser.mockReset()
  deleteAdminUser.mockReset()
  fetchAdminUsers.mockResolvedValue(page([FRESH, USED, SELF]))
})

async function openEdit(name: string) {
  const rendered = renderUsersPage()
  const table = await screen.findByRole('table')
  await rendered.user.click(within(table).getByRole('button', { name: `แก้ไข ${name}` }))
  return { ...rendered, dialog: screen.getByRole('dialog', { name: 'แก้ไขข้อมูลผู้ใช้' }) }
}

describe('ล็อกอีเมล / รหัส (คร2)', () => {
  it('ยังไม่เคยเข้าสู่ระบบ → แก้ได้ พร้อมหมายเหตุว่าแก้ได้ถึงเมื่อไร', async () => {
    const { dialog } = await openEdit('กันต์พงษ์ วิไลรัตน์')

    expect(within(dialog).getByLabelText('อีเมล')).not.toHaveAttribute('readonly')
    expect(within(dialog).getByLabelText('รหัสนักศึกษา/พนักงาน')).not.toHaveAttribute('readonly')
    expect(
      within(dialog).getByText('อีเมลและรหัสแก้ได้จนกว่าเจ้าของบัญชีจะเข้าสู่ระบบครั้งแรก'),
    ).toBeInTheDocument()
  })

  it('เคยเข้าสู่ระบบแล้ว → 2 ช่องอ่านอย่างเดียว อ่านหมายเหตุประกอบ และไม่ส่ง 2 ช่องนี้ตอนบันทึก', async () => {
    updateAdminUser.mockResolvedValue({ ...USED, first_name: 'มาณี' })
    const { user, dialog } = await openEdit('มานี มีนา')
    const email = within(dialog).getByLabelText('อีเมล')

    expect(email).toHaveAttribute('readonly')
    expect(within(dialog).getByLabelText('รหัสนักศึกษา/พนักงาน')).toHaveAttribute('readonly')
    expect(email).toHaveAccessibleDescription('อีเมลและรหัสล็อกแล้ว เพราะเจ้าของบัญชีเข้าสู่ระบบแล้ว')

    await user.type(email, 'x')
    expect(email).toHaveValue('m@example.com')
    await user.clear(within(dialog).getByLabelText('ชื่อ'))
    await user.type(within(dialog).getByLabelText('ชื่อ'), 'มาณี')
    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }))

    await waitFor(() => expect(updateAdminUser).toHaveBeenCalledWith(USED.id, { first_name: 'มาณี' }))
  })

  it('backend ตอบ "locked" (เจ้าของบัญชีเพิ่งเข้าสู่ระบบ) → ข้อความใต้ช่องนั้น', async () => {
    updateAdminUser.mockRejectedValue(new ApiError(400, 'validation_error', { email: ['locked'] }))
    const { user, dialog } = await openEdit('กันต์พงษ์ วิไลรัตน์')

    await user.clear(within(dialog).getByLabelText('อีเมล'))
    await user.type(within(dialog).getByLabelText('อีเมล'), 'new@example.com')
    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }))

    expect(
      await within(dialog).findByText(
        'แก้ไม่ได้แล้ว เพราะเจ้าของบัญชีเพิ่งเข้าสู่ระบบ ปิดหน้าต่างแล้วเปิดใหม่',
      ),
    ).toBeInTheDocument()
  })
})

describe('ลบบัญชีถาวร (คห1)', () => {
  it('บัญชีไม่มีข้อมูลผูก → ปุ่มลบ → หน้าต่างยืนยัน (โฟกัส "ยกเลิก") → ลบ → แถบเขียว', async () => {
    deleteAdminUser.mockResolvedValue(undefined)
    const { user, dialog } = await openEdit('กันต์พงษ์ วิไลรัตน์')

    await user.click(within(dialog).getByRole('button', { name: 'ลบบัญชีถาวร' }))

    // หน้าต่างแก้ไขปิด เหลือหน้าต่างยืนยันอย่างเดียว (ไม่ซ้อน 2 ชั้น)
    expect(screen.queryByRole('dialog', { name: 'แก้ไขข้อมูลผู้ใช้' })).not.toBeInTheDocument()
    const confirm = screen.getByRole('alertdialog', { name: 'ลบบัญชี กันต์พงษ์ วิไลรัตน์ ถาวร?' })
    expect(within(confirm).getByRole('button', { name: 'ยกเลิก' })).toHaveFocus()

    await user.click(within(confirm).getByRole('button', { name: 'ลบบัญชีถาวร' }))

    expect(deleteAdminUser).toHaveBeenCalledWith(FRESH.id)
    expect(await screen.findByText('ลบบัญชี กันต์พงษ์ วิไลรัตน์ แล้ว')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('กด "ยกเลิก" ในหน้าต่างยืนยัน → ไม่ลบ', async () => {
    const { user, dialog } = await openEdit('กันต์พงษ์ วิไลรัตน์')
    await user.click(within(dialog).getByRole('button', { name: 'ลบบัญชีถาวร' }))

    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(deleteAdminUser).not.toHaveBeenCalled()
  })

  it('มีข้อมูลผูก → บอกเหตุผลและให้ระงับแทน ไม่มีปุ่มลบ', async () => {
    const { dialog } = await openEdit('มานี มีนา')

    expect(within(dialog).getByText(/ลบบัญชีนี้ถาวรไม่ได้ เพราะมีข้อมูลในระบบแล้ว/)).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'ลบบัญชีถาวร' })).not.toBeInTheDocument()
  })

  it('บัญชีตัวเอง → ไม่มีส่วนลบ', async () => {
    const { dialog } = await openEdit('สุดา แก้วมณี')

    expect(within(dialog).queryByRole('heading', { name: 'ลบบัญชีถาวร' })).not.toBeInTheDocument()
  })

  it('backend ตอบ user_has_data (มีข้อมูลเกิดขึ้นระหว่างนั้น) → ข้อความในหน้าต่างยืนยัน ยังไม่ปิด', async () => {
    deleteAdminUser.mockRejectedValue(new ApiError(409, 'user_has_data'))
    const { user, dialog } = await openEdit('กันต์พงษ์ วิไลรัตน์')
    await user.click(within(dialog).getByRole('button', { name: 'ลบบัญชีถาวร' }))
    const confirm = screen.getByRole('alertdialog')

    await user.click(within(confirm).getByRole('button', { name: 'ลบบัญชีถาวร' }))

    expect(await within(confirm).findByText(/ลบบัญชีนี้ไม่ได้ เพราะมีข้อมูลในระบบแล้ว/)).toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })
})

describe('ล็อกบทบาทของบัญชีที่มีรายวิชาผูกอยู่ (2026-12-27)', () => {
  it('role_locked → ไม่มีตัวเลือกบทบาท บอกเหตุผล ; แก้ชื่อได้โดยไม่ส่งบทบาท', async () => {
    updateAdminUser.mockResolvedValue({ ...USED, first_name: 'มาณี' })
    const { user, dialog } = await openEdit('มานี มีนา')

    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument()
    expect(within(dialog).getByText(/^บทบาทล็อกแล้ว เพราะบัญชีนี้เคยลงทะเบียนเรียน/)).toBeInTheDocument()

    await user.clear(within(dialog).getByLabelText('ชื่อ'))
    await user.type(within(dialog).getByLabelText('ชื่อ'), 'มาณี')
    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }))
    await waitFor(() => expect(updateAdminUser).toHaveBeenCalledWith(USED.id, { first_name: 'มาณี' }))
  })

  it('ยังไม่มีรายวิชา → เปลี่ยนได้ ; backend ตอบ role_locked (เพิ่งเข้าวิชา) → บอกเหตุผล หน้าต่างยังเปิด', async () => {
    updateAdminUser.mockRejectedValue(new ApiError(409, 'role_locked'))
    const { user, dialog } = await openEdit('กันต์พงษ์ วิไลรัตน์')

    await user.click(within(dialog).getByRole('radio', { name: /ผู้สอน/ }))
    await user.click(within(dialog).getByRole('button', { name: 'บันทึก' }))

    expect(await within(dialog).findByText(/^เปลี่ยนบทบาทไม่ได้ เพราะ/)).toBeInTheDocument()
    expect(updateAdminUser).toHaveBeenCalledWith(FRESH.id, { role: 'teacher' })
  })
})
