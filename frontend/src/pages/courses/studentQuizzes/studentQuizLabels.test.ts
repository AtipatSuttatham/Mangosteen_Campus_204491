/**
 * test ของข้อความ + การแบ่งกลุ่มแบบทดสอบฝั่งผู้เรียน (ขั้น 5.6 ก)
 * ตรวจกติกา: กลุ่มตามสถานะ (ขภ2), กำลังทำขึ้นก่อน, เลขบทของผู้เรียน, ป้ายท้ายแถว, ครั้งที่นับ (คะแนนสูงสุด)
 */
import i18n from 'i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import '../../../i18n'
import { makeAttempt, makeStudentQuiz } from './testData'
import {
  countedAttemptId,
  groupQuizzes,
  quizFlag,
  startConfirmLines,
  studentModuleLabel,
  usedLabel,
  windowLabel,
} from './studentQuizLabels'

const t = i18n.t.bind(i18n)

beforeAll(async () => {
  await i18n.changeLanguage('th')
})

describe('groupQuizzes — แบ่ง 3 กลุ่มตามสถานะ (ขภ2)', () => {
  it('ทำได้ตอนนี้ = available + in_progress (กำลังทำขึ้นก่อน) ; ยังไม่เปิด ; ทำครบแล้วหรือปิดแล้ว = done + closed', () => {
    const groups = groupQuizzes([
      makeStudentQuiz(1, { state: 'available' }),
      makeStudentQuiz(2, { state: 'not_yet_open' }),
      makeStudentQuiz(3, { state: 'in_progress' }),
      makeStudentQuiz(4, { state: 'done' }),
      makeStudentQuiz(5, { state: 'closed' }),
      makeStudentQuiz(6, { state: 'available' }),
    ])
    expect(groups.now.map((quiz) => quiz.id)).toEqual([3, 1, 6])
    expect(groups.soon.map((quiz) => quiz.id)).toEqual([2])
    expect(groups.finished.map((quiz) => quiz.id)).toEqual([4, 5])
  })
})

describe('studentModuleLabel — ชื่อบทที่ผู้เรียนเห็น', () => {
  const modules = [
    { id: 10, title: 'ตัวแปร' },
    { id: 30, title: 'บทที่ 3' },
  ]

  it('ชื่อที่ผู้สอนตั้งล้วน ๆ ไม่มีลำดับนำหน้า (เดิมได้ "บทที่ 2")', () => {
    expect(studentModuleLabel(t, { module: 30 }, modules)).toBe('บทที่ 3')
  })

  it('บทที่ผู้เรียนมองไม่เห็น (ยังไม่เผยแพร่) หรือไม่ผูกบท = "ไม่อยู่ในบทใด"', () => {
    expect(studentModuleLabel(t, { module: 99 }, modules)).toBe('ไม่อยู่ในบทใด')
    expect(studentModuleLabel(t, { module: null }, modules)).toBe('ไม่อยู่ในบทใด')
  })

  it('รายการบทยังโหลดไม่เสร็จ = ยังไม่แสดง (กันข้อความเปลี่ยนไปมา)', () => {
    expect(studentModuleLabel(t, { module: 30 }, undefined)).toBe('')
  })
})

describe('windowLabel — ช่องท้ายของข้อมูลในแถว', () => {
  it('ยังไม่เปิด → "เปิดให้ทำ <วัน>" (ปี พ.ศ.)', () => {
    const quiz = makeStudentQuiz(1, { state: 'not_yet_open', available_from: '2026-12-05T02:00:00Z' })
    expect(windowLabel(t, quiz)).toBe('เปิดให้ทำ 5 ธ.ค. 2569 09:00')
  })

  it('ทำได้และมีวันปิด → "เปิดถึง <วัน>" ; ไม่มีวันปิด → จำนวนครั้งที่ทำได้', () => {
    const until = makeStudentQuiz(1, { available_until: '2026-11-30T16:59:00Z' })
    expect(windowLabel(t, until)).toBe('เปิดถึง 30 พ.ย. 2569 23:59')
    expect(windowLabel(t, makeStudentQuiz(2, { max_attempts: null }))).toBe('ทำได้ไม่จำกัดครั้ง')
  })

  it('ปิดแล้ว → จำนวนครั้ง (วันปิดผ่านไปแล้ว ไม่ต้องบอก)', () => {
    const quiz = makeStudentQuiz(1, {
      state: 'closed',
      max_attempts: 1,
      available_until: '2026-11-30T16:59:00Z',
    })
    expect(windowLabel(t, quiz)).toBe('ทำได้ครั้งเดียว')
  })
})

describe('quizFlag / usedLabel — ป้ายท้ายแถว', () => {
  it('มีคะแนนที่นับ → เขียว "คะแนนที่นับ 7.5 / 10" + "ทำแล้ว 2 จาก 3 ครั้ง"', () => {
    const quiz = makeStudentQuiz(1, { attempt_count: 2, best_score: '7.50' })
    expect(quizFlag(t, quiz)).toEqual({ tone: 'ok', icon: 'check', text: 'คะแนนที่นับ 7.5 / 10' })
    expect(usedLabel(t, quiz)).toBe('ทำแล้ว 2 จาก 3 ครั้ง')
  })

  it('กำลังทำ → ส้ม (มาก่อนคะแนนที่นับ) ; ยังไม่เปิด → เทา + แม่กุญแจ', () => {
    const doing = makeStudentQuiz(1, { state: 'in_progress', attempt_count: 2, best_score: '7.50' })
    expect(quizFlag(t, doing)?.text).toBe('กำลังทำ')
    expect(quizFlag(t, makeStudentQuiz(2, { state: 'not_yet_open' }))).toMatchObject({ icon: 'lock' })
  })

  it('ยังไม่เคยทำ → "ยังไม่ได้ทำ" ; ปิดไปแล้วโดยไม่ได้ทำ → "ไม่ได้ทำ" ; ไม่มีข้อความจำนวนครั้ง', () => {
    expect(quizFlag(t, makeStudentQuiz(1))?.text).toBe('ยังไม่ได้ทำ')
    expect(quizFlag(t, makeStudentQuiz(2, { state: 'closed' }))?.text).toBe('ไม่ได้ทำ')
    expect(usedLabel(t, makeStudentQuiz(3))).toBeNull()
  })

  it('ส่งแล้วแต่ยังไม่มีคะแนน (รอผู้สอนตรวจอัตนัย) → เทา "รอตรวจ" — ไม่ใช่แถวที่ไม่มีป้าย', () => {
    const quiz = makeStudentQuiz(1, { state: 'done', max_attempts: 1, attempt_count: 1, best_score: null })
    expect(quizFlag(t, quiz)).toEqual({ tone: 'mute', icon: null, text: 'รอตรวจ' })
  })

  it('ไม่จำกัดครั้ง → "ทำแล้ว 4 ครั้ง"', () => {
    expect(usedLabel(t, makeStudentQuiz(1, { max_attempts: null, attempt_count: 4 }))).toBe('ทำแล้ว 4 ครั้ง')
  })
})

describe('countedAttemptId — ครั้งที่นับ = คะแนนสูงสุด', () => {
  it('เลือกครั้งที่ได้คะแนนสูงสุด', () => {
    const attempts = [makeAttempt(2, { score: '7.50' }), makeAttempt(1, { score: '6.50' })]
    expect(countedAttemptId(attempts)).toBe(2)
  })

  it('คะแนนเท่ากัน → ครั้งที่ทำก่อน', () => {
    const attempts = [makeAttempt(3, { score: '8.00' }), makeAttempt(2, { score: '8.00' }), makeAttempt(1)]
    expect(countedAttemptId(attempts)).toBe(2)
  })

  it('ครั้งที่ยังทำอยู่ / ยังไม่ตรวจไม่นับ ; ไม่มีครั้งที่ตรวจแล้วเลย = null', () => {
    const doing = makeAttempt(2, { status: 'in_progress', score: null, graded_at: null, submitted_at: null })
    expect(countedAttemptId([doing, makeAttempt(1, { score: '3.00' })])).toBe(1)
    expect(countedAttemptId([doing])).toBeNull()
  })
})

describe('startConfirmLines — หน้าต่างยืนยันก่อนเริ่ม (คส1 ขั้น 5.9 ข)', () => {
  it('จับเวลา + เหลือหลังเริ่ม (attempts_left นับก่อนเริ่ม → ลบ 1)', () => {
    const quiz = makeStudentQuiz(1, { time_limit_minutes: 20, max_attempts: 3, attempts_left: 3 })
    expect(startConfirmLines(t, quiz)).toEqual([
      'มีเวลา 20 นาที นาฬิกาเดินทันทีที่เริ่ม และเดินต่อแม้ปิดหน้านี้',
      'หลังเริ่มครั้งนี้ จะทำได้อีก 2 ครั้ง ระบบนับครั้งที่ได้คะแนนสูงสุด',
    ])
  })

  it('ครั้งสุดท้าย → บอกว่าเป็นครั้งสุดท้าย', () => {
    const quiz = makeStudentQuiz(1, { max_attempts: 2, attempts_left: 1 })
    expect(startConfirmLines(t, quiz)[1]).toBe('นี่เป็นครั้งสุดท้ายที่ทำได้')
  })

  it('ไม่จับเวลา + ไม่จำกัดครั้ง', () => {
    const quiz = makeStudentQuiz(1, { time_limit_minutes: null, max_attempts: null, attempts_left: null })
    expect(startConfirmLines(t, quiz)).toEqual([
      'ไม่จับเวลา ปิดหน้าแล้วกลับมาทำต่อได้จนถึงวันปิด',
      'ทำได้ไม่จำกัดจำนวนครั้ง ระบบนับครั้งที่ได้คะแนนสูงสุด',
    ])
  })
})
