/**
 * ค่าในฟอร์มสร้าง / แก้งาน: แปลง ตรวจ เทียบกับของเดิม (ขั้น 6.4) — แยกจากหน้าตา (AssignmentForm.tsx) ให้ทดสอบได้ตรง ๆ
 * แบบเดียวกับ quizzes/quizSettingsForm.ts ; ไม่ใช้ชื่อ assignmentForm.ts เพราะ Windows มองเป็นไฟล์เดียวกับ AssignmentForm.tsx
 *
 * ข้อความ error เป็นรหัส: 'required' = ข้อความกลาง (fieldErrors) ; 'assignments.*' = th.ts ; อื่น ๆ = แปลแล้วจาก backend
 */
import type { Assignment, AssignmentInput, LatePolicy } from '../../../api/assignments'
import type { DateTimeFieldResult } from '../../../components/ui'

/** ตรงกับช่องในตาราง (max_digits=7, decimal_places=2) — backend/assignments/serializers.py */
const MAX_SCORE_PATTERN = /^\d{1,5}(\.\d{1,2})?$/

export type AssignmentForm = {
  title: string
  description: string
  /** รหัสบท ('' = ไม่อยู่ในบทใด) */
  module: string
  maxScore: string
  dueAt: DateTimeFieldResult
  /**
   * '' = ยังไม่เลือก — ไม่มีค่าเริ่มต้น เพราะมีผลว่าผู้เรียนส่งได้หรือไม่ได้ (block-6.md)
   * ใช้เฉพาะเมื่อ hasDueDate() — ไม่มีกำหนดส่งก็ไม่มีคำว่า "เลยกำหนด" ช่องนี้จึงซ่อนอยู่
   */
  latePolicy: LatePolicy | ''
}

export type AssignmentField = 'title' | 'description' | 'module' | 'maxScore' | 'dueAt' | 'latePolicy'
export type AssignmentErrors = Partial<Record<AssignmentField, string>>

export const EMPTY_FORM: AssignmentForm = {
  title: '',
  description: '',
  module: '',
  maxScore: '',
  dueAt: { value: null, problem: null },
  latePolicy: '',
}

/**
 * เริ่มกรอกกำหนดส่งแล้วไหม (นับที่เลือกยังไม่ครบด้วย) — ใช้ตัดสินว่าต้องแสดงและบังคับเลือก "ถ้าเลยกำหนดส่ง" ไหม
 * นับตั้งแต่ช่องแรกที่เลือก เพื่อให้ผู้สอนเห็นว่ามีเรื่องต้องเลือกต่อ ไม่ใช่โผล่มาหลังเลือกครบ 5 ช่อง
 */
export function hasDueDate(form: AssignmentForm): boolean {
  return form.dueAt.value !== null || form.dueAt.problem !== null
}

export function formFromAssignment(assignment: Assignment): AssignmentForm {
  return {
    title: assignment.title,
    description: assignment.description,
    module: assignment.module === null ? '' : String(assignment.module),
    // "10.00" → "10" ; "2.50" → "2.5"
    maxScore: String(Number(assignment.max_score)),
    dueAt: { value: assignment.due_at, problem: null },
    // งานที่ไม่มีกำหนดส่ง: ค่าในฐานข้อมูลเป็นค่าที่หน้าเว็บใส่ให้ (toInput) ไม่ใช่สิ่งที่ผู้สอนเลือก
    // จึงเริ่มเป็น "ยังไม่เลือก" — เพิ่มกำหนดส่งภายหลังแล้วผู้สอนต้องเลือกเอง
    latePolicy: assignment.due_at === null ? '' : assignment.late_policy,
  }
}

/** วันเวลาเดียวกันไหม (API ส่ง "…Z" / ฟอร์มสร้าง "….000Z" — เทียบเป็นเวลา) */
function sameTime(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b
  return new Date(a).getTime() === new Date(b).getTime()
}

/**
 * ตรวจฟอร์ม
 * @param mustHaveBrief งานเผยแพร่อยู่ หรือกำลังจะเผยแพร่ → ต้องมีโจทย์หรือไฟล์อย่างน้อย 1 อย่าง (งผ1)
 * @param fileCount จำนวนไฟล์ที่งานจะมีหลังบันทึก
 */
export function validate(
  form: AssignmentForm,
  { mustHaveBrief, fileCount }: { mustHaveBrief: boolean; fileCount: number },
): AssignmentErrors {
  const errors: AssignmentErrors = {}
  if (form.title.trim() === '') errors.title = 'required'
  if (mustHaveBrief && form.description.trim() === '' && fileCount === 0)
    errors.description = 'assignments.briefRequired'
  const score = form.maxScore.trim()
  if (score === '') errors.maxScore = 'required'
  else if (!MAX_SCORE_PATTERN.test(score) || Number(score) <= 0)
    errors.maxScore = 'assignments.maxScoreInvalid'
  if (form.dueAt.problem)
    errors.dueAt = form.dueAt.problem === 'incomplete' ? 'quizzes.dateIncomplete' : 'quizzes.dateInvalid'
  if (hasDueDate(form) && form.latePolicy === '') errors.latePolicy = 'assignments.latePolicyRequired'
  return errors
}

/** ข้อมูลที่ส่ง API — เรียกหลัง validate ผ่านแล้ว */
export function toInput(form: AssignmentForm): AssignmentInput {
  return {
    title: form.title.trim(),
    description: form.description,
    module: form.module === '' ? null : Number(form.module),
    max_score: form.maxScore.trim(),
    due_at: form.dueAt.value,
    // API บังคับให้มีค่าเสมอ ; ไม่มีกำหนดส่ง = ค่านี้ไม่มีผล จึงส่งค่าที่ตรงกับความจริง (ส่งได้เรื่อย ๆ)
    late_policy: form.dueAt.value === null ? 'accept_late' : (form.latePolicy as LatePolicy),
  }
}

/** เฉพาะช่องที่ต่างจากค่าที่บันทึกไว้ */
export function changedInput(form: AssignmentForm, base: Assignment): Partial<AssignmentInput> {
  const input = toInput(form)
  const changes: Partial<AssignmentInput> = {}
  if (input.title !== base.title) changes.title = input.title
  if (input.description !== base.description) changes.description = input.description
  if (input.module !== base.module) changes.module = input.module
  if (Number(input.max_score) !== Number(base.max_score)) changes.max_score = input.max_score
  if (!sameTime(input.due_at, base.due_at)) changes.due_at = input.due_at
  // ไม่มีกำหนดส่ง → ไม่เทียบ: งานเก่าที่เคยเลือก "ปิดรับทันที" ไว้จะกลายเป็น "แก้ค้าง" ทั้งที่ยังไม่ได้แตะ
  if (input.due_at !== null && input.late_policy !== base.late_policy) changes.late_policy = input.late_policy
  return changes
}

/** ฟอร์มต่างจากของเดิมไหม (รวมช่องวันที่ที่เลือกค้างไม่ครบ) — ใช้เปิดปุ่มบันทึก + ถามก่อนออกจากหน้า */
export function isFormDirty(form: AssignmentForm, base: Assignment | null): boolean {
  if (form.dueAt.problem) return true
  if (base) return form.maxScore.trim() === '' || Object.keys(changedInput(form, base)).length > 0
  // ไม่ดู latePolicy: เลือกได้เฉพาะเมื่อมีกำหนดส่ง (ซึ่งนับว่าแก้แล้ว) ; ล้างกำหนดส่งแล้วค่าที่ซ่อนอยู่ไม่นับ
  return (
    (Object.keys(EMPTY_FORM) as (keyof AssignmentForm)[]).some(
      (key) => key !== 'dueAt' && key !== 'latePolicy' && form[key] !== EMPTY_FORM[key],
    ) || form.dueAt.value !== null
  )
}

/** กำหนดส่งผ่านไปแล้วไหม — ตั้งได้ (บันทึกงานย้อนหลัง) แต่หน้าจอถามยืนยันก่อน (UC-11) */
export function isPast(dueAt: string | null, now = Date.now()): boolean {
  return dueAt !== null && new Date(dueAt).getTime() < now
}
