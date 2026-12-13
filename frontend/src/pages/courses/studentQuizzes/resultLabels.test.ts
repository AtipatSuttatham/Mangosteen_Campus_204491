/**
 * test กติกาเล็ก ๆ ของหน้าผล (ขั้น 5.7 ก): สีของข้อ / จำนวนถูกผิด / คะแนนรายข้อ / เวลาที่ใช้ / ผลรายคู่
 */
import { describe, expect, it } from 'vitest'
import type { QuestionResult } from '../../../api/studentQuizzes'
import { minutesSpent, pairOutcome, pairsRight, pointsOf, resultCounts, resultTone } from './resultLabels'
import { makeAttemptQuestion } from './testData'

const result = (overrides: Partial<QuestionResult> = {}): QuestionResult => ({
  result: 'correct',
  points_awarded: '1.00',
  pair_results: null,
  ...overrides,
})

describe('resultTone / resultCounts', () => {
  it('ถูก = เขียว ; ผิดและไม่ได้ตอบ = แดง (board: "ผิด หรือไม่ได้ตอบ") ; ถูกบางส่วน = ส้ม', () => {
    expect(resultTone('correct')).toBe('ok')
    expect(resultTone('wrong')).toBe('bad')
    expect(resultTone('unanswered')).toBe('bad')
    expect(resultTone('partial')).toBe('part')
  })

  it('นับไม่ได้ตอบรวมกับผิด', () => {
    expect(
      resultCounts({
        '1': result(),
        '2': result({ result: 'wrong' }),
        '3': result({ result: 'unanswered' }),
        '4': result({ result: 'partial' }),
      }),
    ).toEqual({ correct: 1, wrong: 2, partial: 1 })
  })
})

describe('pointsOf / minutesSpent', () => {
  it('คะแนนข้อ "ได้ / เต็ม" ตัดศูนย์ท้าย ; ไม่มีผล = 0', () => {
    expect(pointsOf(makeAttemptQuestion(1, { points: '2.00' }), result({ points_awarded: '1.50' }))).toBe(
      '1.5 / 2',
    )
    expect(pointsOf(makeAttemptQuestion(1), undefined)).toBe('0 / 1')
  })

  it('นาทีที่ใช้ปัดเศษ ; ไม่ถึงครึ่งนาที = 0', () => {
    expect(minutesSpent('2026-11-21T07:00:00Z', '2026-11-21T07:14:10Z')).toBe(14)
    expect(minutesSpent('2026-11-21T07:00:00Z', '2026-11-21T07:00:20Z')).toBe(0)
  })
})

describe('pairOutcome / pairsRight — จับคู่ไฮไลต์รายคู่ ไม่บอกคำตอบที่ถูก (ขอ1)', () => {
  const matching = result({ result: 'partial', pair_results: { '31': true, '32': false, '33': false } })

  it('เลือกแล้วดูว่าถูกไหม ; ไม่ได้เลือก = empty', () => {
    expect(pairOutcome(31, 'int', matching)).toBe('ok')
    expect(pairOutcome(32, 'str', matching)).toBe('bad')
    expect(pairOutcome(33, undefined, matching)).toBe('empty')
    expect(pairOutcome(33, '', matching)).toBe('empty')
  })

  it('นับคู่ที่ถูก', () => {
    expect(pairsRight(matching)).toBe(1)
    expect(pairsRight(undefined)).toBe(0)
  })
})
