/**
 * test ของช่องเลือกวันเวลาแบบแยกช่อง พ.ศ. (ขั้น 5.5 ก1 แบบ คต1)
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DateTimeField } from './DateTimeField'

describe('DateTimeField', () => {
  it('ค่าเดิมแสดงเป็นเวลาไทย ปี พ.ศ. (ไม่ขึ้นกับเขตเวลาของเครื่อง)', () => {
    render(<DateTimeField label="ปิดรับคำตอบ" defaultValue="2026-11-30T16:59:00Z" onChange={() => {}} />)

    expect(screen.getByLabelText('วัน')).toHaveValue('30')
    expect(screen.getByLabelText('เดือน')).toHaveValue('11')
    expect(screen.getByLabelText('ปี พ.ศ.')).toHaveValue('2569')
    expect(screen.getByLabelText('ชั่วโมง')).toHaveValue('23')
    expect(screen.getByLabelText('นาที')).toHaveValue('59')
  })

  it('เลือกไม่ครบ = incomplete ; ล้าง = null ; วันที่ไม่มีจริง = invalid', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<DateTimeField label="เปิดให้ทำตั้งแต่" defaultValue="2026-11-30T16:59:00Z" onChange={onChange} />)

    await user.selectOptions(screen.getByLabelText('ชั่วโมง'), 'ชม.')
    expect(onChange).toHaveBeenLastCalledWith({ value: null, problem: 'incomplete' })

    await user.selectOptions(screen.getByLabelText('ชั่วโมง'), '08')
    await user.selectOptions(screen.getByLabelText('วัน'), '31')
    expect(onChange).toHaveBeenLastCalledWith({ value: null, problem: 'invalid' })

    await user.click(screen.getByRole('button', { name: 'ล้าง เปิดให้ทำตั้งแต่' }))
    expect(onChange).toHaveBeenLastCalledWith({ value: null, problem: null })
    expect(screen.getByLabelText('วัน')).toHaveValue('')
  })
})
