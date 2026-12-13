/**
 * test กติกาเล็ก ๆ ของหน้าทำแบบทดสอบ (ขั้น 5.6 ข) — สถานะข้อ / คำตอบจับคู่ / สีนาฬิกา / ข้อความเวลา
 */
import { describe, expect, it } from 'vitest'
import { answerState, clockLevel, matchingResponse, pairedCount, remainingText } from './takeLabels'
import { makeAttemptQuestion, makeMatchingQuestion } from './testData'

describe('answerState — สถานะในรายการข้อ (ขฟ1)', () => {
  it('ปรนัย: เลือกแล้ว = ตอบแล้ว ; ยังไม่เลือก / ล้างแล้ว = ยังไม่ตอบ', () => {
    const question = makeAttemptQuestion(1)
    expect(answerState(question, { choice: 11 })).toBe('answered')
    expect(answerState(question, undefined)).toBe('unanswered')
    expect(answerState(question, null)).toBe('unanswered')
  })

  it('จับคู่: ครบทุกคู่ = ตอบแล้ว ; บางคู่ = ตอบยังไม่ครบ ; ไม่มีคู่ = ยังไม่ตอบ', () => {
    const question = makeMatchingQuestion(3)
    expect(answerState(question, { pairs: { '31': '3', '32': 'float' } })).toBe('answered')
    expect(answerState(question, { pairs: { '31': '3' } })).toBe('partial')
    expect(pairedCount(question, { pairs: { '31': '3' } })).toBe(1)
    expect(answerState(question, { pairs: {} })).toBe('unanswered')
  })

  it('ชนิดที่หน้านี้ยังตอบไม่ได้ (อัตนัย) = ยังไม่ตอบ', () => {
    expect(answerState(makeAttemptQuestion(4, { question_type: 'short_answer' }), null)).toBe('unanswered')
  })
})

describe('matchingResponse', () => {
  it('เลือกคู่ = เพิ่ม/เปลี่ยน ; เลือก "เลือกคำตอบ" = ลบคู่นั้น ; ไม่เหลือสักคู่ = ลบคำตอบทั้งข้อ (null)', () => {
    const first = matchingResponse(null, 31, '3')
    expect(first).toEqual({ pairs: { '31': '3' } })
    const second = matchingResponse(first, 32, 'int')
    expect(second).toEqual({ pairs: { '31': '3', '32': 'int' } })
    expect(matchingResponse(second, 32, '')).toEqual({ pairs: { '31': '3' } })
    expect(matchingResponse({ pairs: { '31': '3' } }, 31, '')).toBeNull()
  })
})

describe('นาฬิกา', () => {
  it('สี: > 5 นาที ปกติ ; ≤ 5 นาที ส้ม ; < 1 นาที แดง (board "เตือนเวลา") ; 0 = หมดเวลา', () => {
    expect(clockLevel(5 * 60_000 + 1)).toBe('normal')
    expect(clockLevel(5 * 60_000)).toBe('warn')
    expect(clockLevel(60_000)).toBe('warn')
    expect(clockLevel(59_999)).toBe('urgent')
    expect(clockLevel(0)).toBe('over')
  })

  it('ข้อความ: นาที:วินาที ; ตั้งแต่ 1 ชั่วโมงมีชั่วโมง ; ปัดวินาทีขึ้น (00:00 = หมดจริงเท่านั้น)', () => {
    expect(remainingText(725_000)).toBe('12:05')
    expect(remainingText(3_930_000)).toBe('1:05:30')
    expect(remainingText(400)).toBe('00:01')
    expect(remainingText(0)).toBe('00:00')
    expect(remainingText(-5)).toBe('00:00')
  })
})
