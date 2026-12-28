/** test ของส่วนคำนวณในฟอร์มงาน + กติกาไฟล์โจทย์ + รายการไฟล์ (ขั้น 6.4) */
import { describe, expect, it } from 'vitest'
import { attachmentKind, checkAttachment, ATTACHMENT_MAX } from './assignmentFileRules'
import {
  changedInput,
  EMPTY_FORM,
  formFromAssignment,
  isFormDirty,
  isPast,
  toInput,
  validate,
  type AssignmentForm,
} from './assignmentValues'
import { addFiles, hasFileChanges, hasProblems, keptCount, savedItem } from './attachmentItems'
import { makeAssignment, makeAttachment } from './testData'

const VALID: AssignmentForm = { ...EMPTY_FORM, title: 'งาน', maxScore: '10' }
const DUE = { value: '2026-11-27T16:59:00.000Z', problem: null }
const draft = { mustHaveBrief: false, fileCount: 0 }

describe('validate', () => {
  it('ช่องจำเป็น: ชื่อ และคะแนนเต็ม', () => {
    expect(validate(EMPTY_FORM, draft)).toEqual({ title: 'required', maxScore: 'required' })
    expect(validate(VALID, draft)).toEqual({})
  })

  it('"ถ้าเลยกำหนดส่ง" บังคับเลือกเฉพาะเมื่อเริ่มกรอกกำหนดส่ง (ไม่มีค่าเริ่มต้น)', () => {
    const missing = 'assignments.latePolicyRequired'
    expect(validate({ ...VALID, dueAt: DUE }, draft)).toEqual({ latePolicy: missing })
    const incomplete = { value: null, problem: 'incomplete' as const }
    expect(validate({ ...VALID, dueAt: incomplete }, draft).latePolicy).toBe(missing)
    expect(validate({ ...VALID, dueAt: DUE, latePolicy: 'closed_after_due' }, draft)).toEqual({})
  })

  it.each(['0', '-1', '1.234', '100000', 'สิบ', '1e3'])('คะแนนเต็ม %s ใช้ไม่ได้', (maxScore) => {
    expect(validate({ ...VALID, maxScore }, draft).maxScore).toBe('assignments.maxScoreInvalid')
  })

  it('งานเปล่า (งผ1): ร่างบันทึกได้ ; เผยแพร่ต้องมีโจทย์หรือไฟล์อย่างน้อย 1 อย่าง', () => {
    expect(validate(VALID, { mustHaveBrief: true, fileCount: 0 }).description).toBe(
      'assignments.briefRequired',
    )
    expect(validate(VALID, { mustHaveBrief: true, fileCount: 1 })).toEqual({})
    expect(validate({ ...VALID, description: 'ทำข้อ 1' }, { mustHaveBrief: true, fileCount: 0 })).toEqual({})
  })

  it('กำหนดส่งเลือกไม่ครบ / วันที่ไม่มีจริง → บันทึกไม่ได้', () => {
    const dueAt = { value: null, problem: 'incomplete' as const }
    expect(validate({ ...VALID, dueAt }, draft).dueAt).toBe('quizzes.dateIncomplete')
  })
})

describe('changedInput / isFormDirty', () => {
  const base = makeAssignment(1, { max_score: '2.50', due_at: '2026-11-27T16:59:00Z', module: 21 })

  it('ไม่ได้แก้ → ไม่มีช่องที่ส่ง แม้รูปแบบคะแนน / เวลาต่างกัน', () => {
    const form = formFromAssignment(base)
    expect(form.maxScore).toBe('2.5')
    const same = { ...form, dueAt: { value: '2026-11-27T16:59:00.000Z', problem: null } }
    expect(changedInput(same, base)).toEqual({})
    expect(isFormDirty(same, base)).toBe(false)
  })

  it('ส่งเฉพาะช่องที่เปลี่ยน (คะแนนเต็มที่ล็อกอยู่จึงไม่ถูกส่งไปชน backend)', () => {
    const form = { ...formFromAssignment(base), title: 'ชื่อใหม่', module: '' }
    expect(changedInput(form, base)).toEqual({ title: 'ชื่อใหม่', module: null })
    expect(isFormDirty(form, base)).toBe(true)
  })

  it('ไม่มีกำหนดส่ง: ส่ง accept_late ให้ API เอง แม้เคยเลือกปิดรับไว้ก่อนล้างวัน', () => {
    expect(toInput(VALID).late_policy).toBe('accept_late')
    expect(toInput({ ...VALID, latePolicy: 'closed_after_due' }).late_policy).toBe('accept_late')
    expect(toInput({ ...VALID, dueAt: DUE, latePolicy: 'closed_after_due' }).late_policy).toBe(
      'closed_after_due',
    )
  })

  it('งานเดิมที่ไม่มีกำหนดส่ง: เปิดมาไม่นับว่าแก้ ; เพิ่มกำหนดส่งแล้วต้องเลือกเอง', () => {
    const noDue = makeAssignment(2, { late_policy: 'closed_after_due' })
    const form = formFromAssignment(noDue)
    expect(isFormDirty(form, noDue)).toBe(false)
    const withDue = { ...form, dueAt: DUE }
    expect(validate(withDue, draft)).toEqual({ latePolicy: 'assignments.latePolicyRequired' })
    expect(changedInput({ ...withDue, latePolicy: 'accept_late' }, noDue)).toEqual({
      due_at: DUE.value,
      late_policy: 'accept_late',
    })
  })

  it('หน้าสร้าง: ฟอร์มว่าง = ยังไม่แก้ ; วันที่เลือกค้าง = แก้แล้ว', () => {
    expect(isFormDirty(EMPTY_FORM, null)).toBe(false)
    expect(isFormDirty({ ...EMPTY_FORM, dueAt: { value: null, problem: 'incomplete' } }, null)).toBe(true)
    // เลือกแล้วล้างกำหนดส่ง: ค่าที่ซ่อนอยู่ไม่ทำให้ถูกถามก่อนออก
    expect(isFormDirty({ ...EMPTY_FORM, latePolicy: 'accept_late' }, null)).toBe(false)
  })
})

it('isPast: ไม่มีกำหนดส่ง = ไม่ผ่าน', () => {
  const now = Date.parse('2026-12-22T00:00:00Z')
  expect(isPast(null, now)).toBe(false)
  expect(isPast('2026-12-21T23:59:00Z', now)).toBe(true)
  expect(isPast('2026-12-22T00:01:00Z', now)).toBe(false)
})

describe('กติกาไฟล์โจทย์ (คู่กับ backend/assignments/file_types.py)', () => {
  it('รับไฟล์เนื้อหาทุกชนิด + .ipynb .c .java .csv (งฝ1)', () => {
    expect(['a.pdf', 'a.py', 'a.IPYNB', 'a.c', 'a.java', 'a.csv'].map(attachmentKind)).not.toContain(null)
    expect(attachmentKind('a.exe')).toBeNull()
  })

  it('ตรวจชนิด → ว่าง → ขนาด (20 MB)', () => {
    const MB = 1024 * 1024
    expect(checkAttachment({ name: 'a.exe', size: 0 })).toBe('assignment_file_type_not_allowed')
    expect(checkAttachment({ name: 'a.csv', size: 0 })).toBe('content_file_empty')
    expect(checkAttachment({ name: 'a.csv', size: 20 * MB })).toBeNull()
    expect(checkAttachment({ name: 'a.csv', size: 20 * MB + 1 })).toBe('content_file_too_large')
  })
})

describe('รายการไฟล์', () => {
  const file = (name: string) => new File(['x'], name)

  it('ไฟล์ที่ใช้ไม่ได้ยังอยู่ในรายการพร้อมเหตุผล แต่ไม่นับเป็นไฟล์ของงาน', () => {
    const items = addFiles([], [file('a.pdf'), file('b.exe')])!
    expect(items).toHaveLength(2)
    expect(hasProblems(items)).toBe(true)
    expect(keptCount(items)).toBe(1)
  })

  it('เกิน 10 ไฟล์ → ไม่รับทั้งชุด ; ไฟล์ที่จะลบไม่นับ (งป1)', () => {
    const saved = Array.from({ length: ATTACHMENT_MAX }, (_, index) => savedItem(makeAttachment(index + 1)))
    expect(hasFileChanges(saved)).toBe(false)
    expect(addFiles(saved, [file('a.pdf')])).toBeNull()
    const oneRemoved = saved.map((item, index) => (index === 0 ? { ...item, removed: true } : item))
    expect(addFiles(oneRemoved, [file('a.pdf')])).toHaveLength(ATTACHMENT_MAX + 1)
    expect(hasFileChanges(oneRemoved)).toBe(true)
  })
})
