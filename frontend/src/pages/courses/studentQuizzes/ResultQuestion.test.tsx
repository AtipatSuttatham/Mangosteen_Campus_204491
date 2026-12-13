/**
 * test ผลรายข้อในหน้าผลการทำ (ขั้น 5.7 ก — ขอ1 / ขถ1):
 * ไฮไลต์เฉพาะคำตอบของฉัน (ถูก = เขียว / ผิด = แดง พร้อมข้อความ) และ **ไม่บอกคำตอบที่ถูก**
 */
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ResultQuestion } from './ResultQuestion'
import { makeAttemptQuestion, makeMatchingQuestion } from './testData'

describe('ResultQuestion', () => {
  it('ปรนัยที่ตอบผิด: ป้าย "ผิด" + คะแนน 0 / 1 ; ตัวที่เลือกบอก "คำตอบของคุณ (ผิด)" ; ตัวอื่นไม่มีป้ายใด (ไม่เฉลย)', () => {
    render(
      <ResultQuestion
        question={makeAttemptQuestion(1)}
        number={1}
        response={{ choice: 12 }}
        result={{ result: 'wrong', points_awarded: '0.00', pair_results: null }}
      />,
    )
    const section = screen.getByRole('region', { name: 'ข้อ 1' })
    expect(section).toHaveAttribute('data-result', 'wrong')
    expect(within(section).getByText('ผิด')).toBeInTheDocument()
    expect(within(section).getByLabelText('ได้ 0 / 1 คะแนน')).toBeInTheDocument()

    const items = within(screen.getByRole('list', { name: 'ตัวเลือกของข้อ 1' })).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[1]).toHaveTextContent('ตัวเลือก 2คำตอบของคุณ (ผิด)')
    // ตัวเลือกที่ไม่ได้เลือกไม่มีป้าย — แม้ข้อจะผิด ก็ไม่บอกว่าตัวไหนถูก (ขถ1)
    expect(items[0]).toHaveTextContent(/^ตัวเลือก 1$/)
    expect(items[2]).toHaveTextContent(/^ตัวเลือก 3$/)
    // อ่านอย่างเดียว: ไม่มี radio ให้กด
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })

  it('ไม่ได้ตอบ: ป้าย "ไม่ได้ตอบ" และไม่มีตัวเลือกใดถูกไฮไลต์', () => {
    render(
      <ResultQuestion
        question={makeAttemptQuestion(2)}
        number={2}
        response={undefined}
        result={{ result: 'unanswered', points_awarded: '0.00', pair_results: null }}
      />,
    )
    expect(screen.getByText('ไม่ได้ตอบ')).toBeInTheDocument()
    expect(screen.queryByText(/คำตอบของคุณ/)).not.toBeInTheDocument()
  })

  it('จับคู่ถูกบางส่วน: ถูก / ผิดรายคู่ + "ถูก 1 จาก 2 คู่ คู่ที่ผิดไม่แสดงคำตอบที่ถูก"', () => {
    render(
      <ResultQuestion
        question={makeMatchingQuestion(3)}
        number={3}
        response={{ pairs: { '31': '3', '32': 'int' } }}
        result={{ result: 'partial', points_awarded: '0.50', pair_results: { '31': true, '32': false } }}
      />,
    )
    expect(screen.getByText('ถูกบางส่วน')).toBeInTheDocument()
    expect(screen.getByText('3').parentElement).toHaveTextContent('3ถูก')
    expect(screen.getByText('int').parentElement).toHaveTextContent('intผิด')
    // ไม่บอกว่าคู่ที่ผิดควรเป็น "float"
    expect(screen.queryByText('float')).not.toBeInTheDocument()
    expect(screen.getByText('ถูก 1 จาก 2 คู่ คู่ที่ผิดไม่แสดงคำตอบที่ถูก')).toBeInTheDocument()
  })

  it('จับคู่ที่เลือกไม่ครบ: คู่ที่ว่างบอก "ไม่ได้เลือก" ; ถูกครบทุกคู่ไม่มีประโยค "คู่ที่ผิด…"', () => {
    const { unmount } = render(
      <ResultQuestion
        question={makeMatchingQuestion(3)}
        number={3}
        response={{ pairs: { '31': '3' } }}
        result={{ result: 'partial', points_awarded: '0.50', pair_results: { '31': true, '32': false } }}
      />,
    )
    expect(screen.getByText('ไม่ได้เลือก')).toBeInTheDocument()
    unmount()

    render(
      <ResultQuestion
        question={makeMatchingQuestion(3)}
        number={3}
        response={{ pairs: { '31': '3', '32': 'float' } }}
        result={{ result: 'correct', points_awarded: '1.00', pair_results: { '31': true, '32': true } }}
      />,
    )
    expect(screen.getByText('ถูก 2 จาก 2 คู่')).toBeInTheDocument()
  })
})
