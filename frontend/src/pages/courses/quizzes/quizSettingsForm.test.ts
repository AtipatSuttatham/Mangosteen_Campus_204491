/**
 * test ของส่วนคำนวณฟอร์มตั้งค่าแบบทดสอบ (ขั้น 5.5 ก1) — แปลงค่าหน้าจอ ↔ ค่าของ API + ส่งเฉพาะช่องที่เปลี่ยน
 */
import { describe, expect, it } from 'vitest'
import { buildChanges, formFromQuiz, isDirty } from './quizSettingsForm'
import { makeQuiz } from './testData'

const QUIZ = makeQuiz(1, { max_attempts: 3, time_limit_minutes: 20, available_from: '2026-11-23T02:00:00Z' })

describe('quizSettingsForm', () => {
  it('ค่าเดิมทุกช่อง → ไม่มีอะไรเปลี่ยน ไม่มี error', () => {
    const { changes, errors } = buildChanges(formFromQuiz(QUIZ), QUIZ)
    expect(changes).toEqual({})
    expect(Object.values(errors).filter(Boolean)).toEqual([])
    expect(isDirty(formFromQuiz(QUIZ), QUIZ)).toBe(false)
  })

  it('ทำได้กี่ครั้ง: ครั้งเดียว = 1 / ไม่จำกัด = null / กำหนดจำนวนต้อง 2–100', () => {
    const form = formFromQuiz(QUIZ)
    expect(form.attemptsMode).toBe('count')
    expect(buildChanges({ ...form, attemptsMode: 'once' }, QUIZ).changes).toEqual({ max_attempts: 1 })
    expect(buildChanges({ ...form, attemptsMode: 'unlimited' }, QUIZ).changes).toEqual({ max_attempts: null })
    expect(buildChanges({ ...form, attemptsCount: '1' }, QUIZ).errors.attemptsCount).toBe(
      'quizzes.attemptsInvalid',
    )
    expect(buildChanges({ ...form, attemptsCount: '101' }, QUIZ).errors.attemptsCount).toBe(
      'quizzes.attemptsInvalid',
    )
  })

  it('ปิดสวิตช์จับเวลา = null ; เวลาทำต้องเป็นจำนวนเต็ม 1–1440', () => {
    const form = formFromQuiz(QUIZ)
    expect(buildChanges({ ...form, timed: false }, QUIZ).changes).toEqual({ time_limit_minutes: null })
    expect(buildChanges({ ...form, timeLimit: '1.5' }, QUIZ).errors.timeLimit).toBe(
      'quizzes.timeLimitInvalid',
    )
    expect(buildChanges({ ...form, timeLimit: '1441' }, QUIZ).errors.timeLimit).toBe(
      'quizzes.timeLimitInvalid',
    )
    expect(buildChanges({ ...form, timeLimit: ' 45 ' }, QUIZ).changes).toEqual({ time_limit_minutes: 45 })
  })

  it('วันเวลา: เวลาเดียวกันคนละรูปแบบข้อความ = ไม่เปลี่ยน ; เลือกไม่ครบ = error + ถือว่ายังแก้ค้าง', () => {
    const form = formFromQuiz(QUIZ)
    const same = { ...form, availableFrom: { value: '2026-11-23T02:00:00.000Z', problem: null } }
    expect(buildChanges(same, QUIZ).changes).toEqual({})
    const incomplete = { ...form, availableFrom: { value: null, problem: 'incomplete' as const } }
    expect(buildChanges(incomplete, QUIZ).errors.availableFrom).toBe('quizzes.dateIncomplete')
    expect(buildChanges(incomplete, QUIZ).changes).toEqual({})
    expect(isDirty(incomplete, QUIZ)).toBe(true)
    const cleared = { ...form, availableFrom: { value: null, problem: null } }
    expect(buildChanges(cleared, QUIZ).changes).toEqual({ available_from: null })
  })

  it('สวิตช์แสดงท้ายบท: ปิด = module null ; เปิดแต่ไม่เลือกบท = error', () => {
    const quiz = makeQuiz(2, { module: 7 })
    const form = formFromQuiz(quiz)
    expect(buildChanges({ ...form, inModule: false }, quiz).changes).toEqual({ module: null })
    expect(buildChanges({ ...form, module: '' }, quiz).errors.module).toBe('quizzes.moduleRequired')
    expect(buildChanges({ ...form, title: '   ' }, quiz).errors.title).toBe('required')
  })
})
