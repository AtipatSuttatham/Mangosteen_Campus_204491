/**
 * test ของกติกาหน้าตรวจงาน (ขั้น 6.6 ข): ตัวกรอง, คนถัดไปที่รอตรวจ, บรรทัดใต้ชื่อ, ตรวจคะแนน, ชนิดการแสดงไฟล์
 * กติกาอ้างอิง docs/decisions/block-6.md หัวข้อ "หน้าตรวจ (ขั้น 6.6)"
 */
import i18n from 'i18next'
import { describe, expect, it } from 'vitest'
import '../../../i18n'
import {
  matchesFilter,
  nextPendingId,
  parseFilter,
  previewKind,
  rowDetail,
  sameScore,
  scoreInputValue,
  scoreProblem,
} from './gradingLabels'
import { makeRow } from './testData'

const t = i18n.t.bind(i18n)

describe('ตัวกรอง', () => {
  it('อ่านจากที่อยู่ — ค่าที่ไม่รู้จัก / ไม่มี = ทั้งหมด', () => {
    expect(parseFilter('pending')).toBe('pending')
    expect(parseFilter('อะไรก็ได้')).toBe('all')
    expect(parseFilter(null)).toBe('all')
  })

  it('"ส่งช้า" นับซ้อนกับรอตรวจ / ตรวจแล้ว', () => {
    const latePending = makeRow('670510001', 'ก', 'pending', { is_late: true })
    const lateGraded = makeRow('670510002', 'ข', 'graded', { is_late: true })
    const onTime = makeRow('670510003', 'ค', 'pending')
    const missing = makeRow('670510004', 'ง', 'not_submitted')
    expect([latePending, lateGraded, onTime, missing].filter((row) => matchesFilter(row, 'late'))).toEqual([
      latePending,
      lateGraded,
    ])
    expect(matchesFilter(latePending, 'pending')).toBe(true)
    expect(matchesFilter(missing, 'not_submitted')).toBe(true)
    expect(matchesFilter(missing, 'pending')).toBe(false)
  })
})

describe('คนถัดไปที่รอตรวจ', () => {
  const rows = [
    makeRow('670510001', 'ก', 'graded'),
    makeRow('670510002', 'ข', 'pending'),
    makeRow('670510003', 'ค', 'not_submitted'),
    makeRow('670510004', 'ง', 'pending'),
  ]

  it('ข้ามคนที่ตรวจแล้ว / ยังไม่ส่ง', () => {
    expect(nextPendingId(rows, '670510002')).toBe('670510004')
    expect(nextPendingId(rows, '670510001')).toBe('670510002')
  })

  it('ถึงท้ายรายชื่อแล้ววนกลับต้นรายชื่อ', () => {
    expect(nextPendingId(rows, '670510004')).toBe('670510002')
  })

  it('ไม่นับคนที่เปิดอยู่ — เหลือรอตรวจแค่คนนี้ = ไม่มีคนถัดไป', () => {
    const one = [makeRow('670510001', 'ก', 'graded'), makeRow('670510002', 'ข', 'pending')]
    expect(nextPendingId(one, '670510002')).toBeNull()
    expect(nextPendingId(one, '670510001')).toBe('670510002')
  })

  it('คนที่เปิดอยู่ไม่อยู่ในรายชื่อ (เช่น ถูกถอน) → เริ่มจากต้นรายชื่อ', () => {
    expect(nextPendingId(rows, '999')).toBe('670510002')
  })
})

describe('บรรทัดใต้ชื่อในรายชื่อ', () => {
  it('ส่งตรงเวลา / ส่งช้า (สีส้ม) / ตรวจแล้ว / ยังไม่ส่ง', () => {
    expect(rowDetail(t, makeRow('1', 'ก', 'pending'), '10.00')).toEqual({
      text: 'ส่ง 26 พ.ย. 21:30',
      late: false,
    })
    expect(rowDetail(t, makeRow('1', 'ก', 'pending', { is_late: true }), '10.00')).toEqual({
      text: 'ส่งช้า 26 พ.ย. 21:30',
      late: true,
    })
    expect(rowDetail(t, makeRow('1', 'ก', 'graded', { score: '9.50' }), '10.00').text).toBe('ได้ 9.5 / 10')
    expect(rowDetail(t, makeRow('1', 'ก', 'not_submitted'), '10.00').text).toBe('ไม่มีไฟล์')
  })
})

describe('ตรวจคะแนนก่อนส่ง (ชุดรหัสเดียวกับ backend)', () => {
  it.each([
    ['', 'required'],
    ['  ', 'required'],
    ['abc', 'invalid'],
    ['-1', 'invalid'],
    ['9.125', 'max_decimal_places'],
    ['10.01', 'submission_score_over_max'],
  ])('"%s" → %s', (text, code) => {
    expect(scoreProblem(text, '10.00')).toBe(code)
  })

  it.each(['0', '10', '9.5', '9.75', ' 8 '])('"%s" ผ่าน', (text) => {
    expect(scoreProblem(text, '10.00')).toBeNull()
  })

  it('ค่าเริ่มต้นในช่องตัดศูนย์ท้าย และไม่ใส่จุลภาคหลักพัน', () => {
    expect(scoreInputValue('9.50')).toBe('9.5')
    expect(scoreInputValue('1000.00')).toBe('1000')
    expect(scoreInputValue(null)).toBe('')
  })

  it('"9.5" กับ "9.50" ถือว่าเท่ากัน (ไม่ถามว่าออกโดยไม่บันทึก)', () => {
    expect(sameScore('9.5', '9.50')).toBe(true)
    expect(sameScore('9', '9.50')).toBe(false)
    expect(sameScore('', null)).toBe(true)
    expect(sameScore('0', null)).toBe(false)
  })
})

describe('ชนิดการแสดงไฟล์', () => {
  it('โค้ด / ข้อความ / รูป / PDF / อื่น ๆ', () => {
    expect(previewKind({ mime_type: 'text/x-python' })).toBe('text')
    expect(previewKind({ mime_type: 'text/plain' })).toBe('text')
    expect(previewKind({ mime_type: 'image/png' })).toBe('image')
    expect(previewKind({ mime_type: 'application/pdf' })).toBe('pdf')
    expect(previewKind({ mime_type: 'application/zip' })).toBe('other')
  })
})
