/** test กติกาของแท็บผลการทำ / หน้า "ดู" ฝั่งผู้สอน (ขั้น 5.7 ข) — resultsLabels.ts */
import { describe, expect, it } from 'vitest'
import type { AttemptQuestion } from '../../../api/studentQuizzes'
import { choiceText, describeAnswer, minutesLeft, pairText, studentName } from './resultsLabels'

const mcq: AttemptQuestion = {
  id: 1,
  question_type: 'mcq',
  text: 'พิมพ์อะไร',
  points: '1.00',
  media: [],
  choices: [
    { id: 11, text: '34', image_link: null, image_alt: '' },
    { id: 12, text: '7', image_link: null, image_alt: '' },
    { id: 13, text: '', image_link: 'x', image_alt: 'ผังงานวนซ้ำ' },
    { id: 14, text: '', image_link: 'y', image_alt: '' },
  ],
  pairs: [],
  options: [],
}

const matching: AttemptQuestion = {
  id: 2,
  question_type: 'matching',
  text: 'จับคู่',
  points: '3.00',
  media: [],
  choices: [],
  pairs: [
    { id: 21, left_text: '5', left_image_link: null, left_image_alt: '' },
    { id: 22, left_text: '5.0', left_image_link: null, left_image_alt: '' },
    { id: 23, left_text: '', left_image_link: 'z', left_image_alt: '' },
  ],
  options: ['int', 'float', 'bool'],
}

describe('minutesLeft', () => {
  it('ปัดขึ้น — เหลือ 30 วินาทีบอก 1 นาที', () => {
    expect(minutesLeft('2026-11-22T10:08:30Z', '2026-11-22T10:08:00Z')).toBe(1)
    expect(minutesLeft('2026-11-22T10:20:00Z', '2026-11-22T10:12:00Z')).toBe(8)
  })
  it('เลยเวลาแล้ว = 0 (ไม่ติดลบ)', () => {
    expect(minutesLeft('2026-11-22T10:00:00Z', '2026-11-22T10:05:00Z')).toBe(0)
  })
})

describe('studentName', () => {
  it('ชื่อ + นามสกุล', () => {
    expect(studentName({ first_name: 'สมใจ', last_name: 'รักเรียน' })).toBe('สมใจ รักเรียน')
  })
})

describe('describeAnswer', () => {
  it('ปรนัยตอบผิด → ตัวที่เลือก + เฉลย', () => {
    const view = describeAnswer(mcq, { choice: 11 }, undefined, { choices: [12] })
    expect(view).toEqual({ kind: 'choice', mine: mcq.choices[0], ok: false, correct: [mcq.choices[1]] })
  })
  it('ปรนัยตอบถูก', () => {
    const view = describeAnswer(mcq, { choice: 12 }, undefined, { choices: [12] })
    expect(view.kind === 'choice' && view.ok).toBe(true)
  })
  it('ไม่ได้ตอบ → mine = null และไม่ถูก', () => {
    const view = describeAnswer(mcq, undefined, undefined, { choices: [12] })
    expect(view).toMatchObject({ kind: 'choice', mine: null, ok: false })
  })
  it('จับคู่: ถูก/ผิดรายคู่มาจาก pair_results ของ backend + ฝั่งขวาที่ถูกจากเฉลย', () => {
    const view = describeAnswer(
      matching,
      { pairs: { '21': 'int', '22': 'bool' } },
      { result: 'partial', points_awarded: '1.00', pair_results: { '21': true, '22': false, '23': false } },
      { pairs: { '21': 'int', '22': 'float', '23': 'str' } },
    )
    expect(view.kind).toBe('matching')
    if (view.kind !== 'matching') return
    expect(view.pairs.map((p) => [p.chosen, p.ok, p.right])).toEqual([
      ['int', true, 'int'],
      ['bool', false, 'float'],
      [null, false, 'str'],
    ])
  })
  it('ชนิดที่ยังไม่มี (เติมคำ / อัตนัย) → other', () => {
    expect(
      describeAnswer({ ...mcq, question_type: 'short_answer' }, undefined, undefined, undefined),
    ).toEqual({
      kind: 'other',
    })
  })
})

describe('choiceText / pairText', () => {
  const fallback = (n: number) => `ตัวเลือกที่ ${n}`
  it('ข้อความ → คำอธิบายรูป → ลำดับ', () => {
    expect(choiceText(mcq, mcq.choices[1]!, fallback)).toBe('7')
    expect(choiceText(mcq, mcq.choices[2]!, fallback)).toBe('ผังงานวนซ้ำ')
    expect(choiceText(mcq, mcq.choices[3]!, fallback)).toBe('ตัวเลือกที่ 4')
  })
  it('ฝั่งซ้ายที่เป็นรูปไม่มีคำอธิบาย → คู่ที่ N', () => {
    expect(pairText(matching, matching.pairs[2]!, (n) => `คู่ที่ ${n}`)).toBe('คู่ที่ 3')
  })
})
