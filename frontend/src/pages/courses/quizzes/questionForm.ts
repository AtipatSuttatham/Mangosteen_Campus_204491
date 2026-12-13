/**
 * ส่วนคำนวณของตัวแก้คำถาม (ขั้น 5.5 ก2) — แยกจากหน้าตา (QuestionEditor.tsx) ให้ทดสอบตรง ๆ ได้
 *
 * - formFromQuestion / newQuestionForm: ข้อมูลข้อ ↔ ค่าในฟอร์ม
 * - validateQuestion: ตรวจในหน้าก่อนส่ง (กติกาเดียวกับ backend `assessments/question_services.py` —
 *   backend ตรวจซ้ำเสมอ ; ถ้าแก้กติกาฝั่งนั้น ต้องแก้ที่นี่ด้วย)
 * - buildQuestionInput: ค่าในฟอร์ม → ข้อมูลที่ส่ง backend ("บันทึกทั้งข้อ" — docs/api.md §11.4)
 * - errorsFromServer: error รายช่องจาก backend → ช่องในฟอร์ม
 * - questionPreview / ADDABLE_TYPES: ใช้ในรายการข้อ (แยกจากไฟล์หน้าตา — ไฟล์ .tsx ส่งออกได้แค่ component)
 *
 * ค่าของ error เป็น "รหัส": ขึ้นต้น `quizzes.` = ข้อความของหน้านี้ใน th.ts ; อื่น ๆ = รหัส error กลาง
 * (เช่น choice_duplicate) แปลด้วย fieldErrorMessage — แบบเดียวกับ quizSettingsForm.ts
 */
import type { ChoiceInput, QuestionInput, QuizQuestion } from '../../../api/quizzes'

/** ปรนัยมีได้ 2–6 ตัวเลือก (คฎ2 — ค่าเดียวกับ MCQ_MIN_CHOICES / MCQ_MAX_CHOICES ของ backend) */
export const MCQ_MIN_CHOICES = 2
export const MCQ_MAX_CHOICES = 6
/** ข้อใหม่เริ่มที่ 4 ช่อง (คฎ2) */
export const MCQ_DEFAULT_CHOICES = 4
/** ความยาวสูงสุด — ตรงกับ QUESTION_TEXT_MAX / ChoiceRowSerializer ของ backend */
export const QUESTION_TEXT_MAX = 5000
export const CHOICE_TEXT_MAX = 500
/**
 * คะแนนต่อข้อ: 0 ได้ (ข้อฝึกหัด — คฏ2), ทศนิยมไม่เกิน 2 ตำแหน่ง, ไม่เกิน 9999.99
 * (backend เก็บ DecimalField max_digits=6 decimal_places=2)
 */
const POINTS_PATTERN = /^\d{1,4}(\.\d{1,2})?$/

/** ชนิดที่ตัวแก้ในหน้านี้ทำได้แล้ว — จับคู่เพิ่มในขั้น 5.5 ข ; ชนิดอื่นแสดงข้อความแทนตัวแก้ */
export type EditableType = 'mcq' | 'true_false'
export function isEditableType(type: QuizQuestion['question_type']): type is EditableType {
  return type === 'mcq' || type === 'true_false'
}
/** ชนิดที่ปุ่ม "เพิ่มคำถาม" มีให้เลือก เรียงตาม board */
export const ADDABLE_TYPES: EditableType[] = ['mcq', 'true_false']

/**
 * โจทย์แบบบรรทัดเดียวสำหรับรายการข้อ: ตัดบล็อกโค้ด ``` + เครื่องหมาย Markdown ที่พบบ่อย ให้อ่านง่าย
 * ข้อความในโค้ดบรรทัดเดียว (`…`) คงไว้ตามเดิม — โจทย์โปรแกรมมีเครื่องหมาย เช่น `2 ** 3` ที่ต้องเห็นครบ
 * (เดิมตัด * ทั้งหมด → รายการแสดง "print(2 3)" — พบตอนทดสอบใน Chrome ขั้น 5.5 ก2)
 */
export function questionPreview(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/(`[^`\n]*`)/)
    .map((part, index) =>
      // ส่วนเลขคี่ = โค้ดบรรทัดเดียว (ตัวคั่นจาก split) → เอาแค่ backtick ออก
      index % 2 === 1
        ? part.slice(1, -1)
        : part.replace(/^\s{0,3}(#{1,6}|>)\s*/gm, '').replace(/(\*\*|__|\*|_)(\S(?:.*?\S)?)\1/g, '$2'),
    )
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}

/** ตัวเลือก 1 ช่องในฟอร์ม — key ใช้ผูก React / error (id มีเฉพาะตัวเลือกที่บันทึกแล้ว) */
export type ChoiceDraft = {
  key: string
  id?: number
  text: string
  /** รูปเดิมของตัวเลือก (ตั้งผ่าน API / ขั้น ก3) — ฟอร์มนี้ไม่แก้รูป แต่ต้องรู้เพื่อตรวจ "ข้อความหรือรูป" */
  imageLink: string | null
  imageAlt: string
}

type FormBase = { text: string; points: string }
export type QuestionForm =
  | (FormBase & { kind: 'mcq'; choices: ChoiceDraft[]; correctKey: string | null })
  | (FormBase & { kind: 'true_false'; answer: boolean | null })

/** error ต่อช่อง: choiceText ผูกกับ key ของตัวเลือก (ตัวเลือกเลื่อน / ลบแล้ว error ไม่ไปติดช่องอื่น) */
export type QuestionErrors = {
  text?: string
  points?: string
  /** ปัญหาของทั้งกลุ่มตัวเลือก (จำนวน / ยังไม่เลือกคำตอบที่ถูก) */
  choices?: string
  choiceText?: Record<string, string>
  answer?: string
}

let keySeed = 0
/** key ใหม่ของตัวเลือกที่เพิ่มในหน้า (ไม่ซ้ำตลอดอายุหน้า) */
export function newChoiceKey(): string {
  keySeed += 1
  return `new-${keySeed}`
}

export function emptyChoice(): ChoiceDraft {
  return { key: newChoiceKey(), text: '', imageLink: null, imageAlt: '' }
}

/** "1.00" → "1", "0.50" → "0.5" (ช่องกรอกไม่ต้องมี .00 ท้าย ; ไม่ใส่จุลภาคหลักพัน) */
function pointsText(points: string): string {
  return String(Number(points))
}

/** ข้อใหม่: ปรนัย 4 ช่องว่าง / ถูก-ผิดยังไม่เลือก — 1 คะแนน (ค่าเริ่มต้นเดียวกับ backend) */
export function newQuestionForm(kind: EditableType): QuestionForm {
  if (kind === 'mcq') {
    return {
      kind,
      text: '',
      points: '1',
      choices: Array.from({ length: MCQ_DEFAULT_CHOICES }, emptyChoice),
      correctKey: null,
    }
  }
  return { kind, text: '', points: '1', answer: null }
}

/** ข้อที่บันทึกแล้ว → ฟอร์ม (เรียกเฉพาะชนิดที่ isEditableType) */
export function formFromQuestion(question: QuizQuestion): QuestionForm {
  const choices = [...question.choices].sort((a, b) => a.order - b.order)
  if (question.question_type === 'true_false') {
    // backend สร้าง "ถูก" (ลำดับแรกเสมอ) / "ผิด" ให้ ; คำตอบ = ตัวเลือกแรกถูกไหม
    return {
      kind: 'true_false',
      text: question.text,
      points: pointsText(question.points),
      answer: choices[0] ? choices[0].is_correct : null,
    }
  }
  const drafts = choices.map<ChoiceDraft>((choice) => ({
    key: `c${choice.id}`,
    id: choice.id,
    text: choice.text,
    imageLink: choice.image_link,
    imageAlt: choice.image_alt,
  }))
  const correct = choices.find((choice) => choice.is_correct)
  return {
    kind: 'mcq',
    text: question.text,
    points: pointsText(question.points),
    choices: drafts,
    correctKey: correct ? `c${correct.id}` : null,
  }
}

/** ฟอร์ม 2 ชุดเหมือนกันไหม (ใช้หาว่ามีการแก้ที่ยังไม่บันทึก) — ไม่สน key ของตัวเลือกใหม่ */
export function sameForm(a: QuestionForm, b: QuestionForm): boolean {
  const normal = (form: QuestionForm) =>
    form.kind === 'mcq'
      ? {
          text: form.text,
          points: form.points,
          choices: form.choices.map((choice) => [choice.id ?? null, choice.text]),
          correct: form.choices.findIndex((choice) => choice.key === form.correctKey),
        }
      : { text: form.text, points: form.points, answer: form.answer }
  return JSON.stringify(normal(a)) === JSON.stringify(normal(b))
}

/** ตรวจในหน้า — คืน {} ถ้าไม่มีปัญหา */
export function validateQuestion(form: QuestionForm): QuestionErrors {
  const errors: QuestionErrors = {}
  if (!form.text.trim()) errors.text = 'required'
  if (!POINTS_PATTERN.test(form.points.trim())) errors.points = 'quizzes.pointsInvalid'

  if (form.kind === 'true_false') {
    if (form.answer === null) errors.answer = 'quizzes.answerRequired'
    return errors
  }

  if (form.choices.length < MCQ_MIN_CHOICES || form.choices.length > MCQ_MAX_CHOICES) {
    errors.choices = 'choice_count_invalid'
  } else if (!form.choices.some((choice) => choice.key === form.correctKey)) {
    errors.choices = 'correct_choice_required'
  }
  const choiceText: Record<string, string> = {}
  const seen = new Set<string>()
  for (const choice of form.choices) {
    // เทียบซ้ำแบบตัดช่องว่างหัวท้าย ตัวพิมพ์เล็ก / ใหญ่นับว่าต่างกัน (same_text() ของ backend)
    const text = choice.text.trim()
    if (!text && !choice.imageLink) choiceText[choice.key] = 'choice_text_or_image_required'
    else if (text && seen.has(text)) choiceText[choice.key] = 'choice_duplicate'
    if (text) seen.add(text)
  }
  if (Object.keys(choiceText).length > 0) errors.choiceText = choiceText
  return errors
}

export function hasErrors(errors: QuestionErrors): boolean {
  return Boolean(
    errors.text ||
    errors.points ||
    errors.choices ||
    errors.answer ||
    (errors.choiceText && Object.keys(errors.choiceText).length > 0),
  )
}

/**
 * ฟอร์ม → ข้อมูลที่ส่ง ; creating = เพิ่มข้อใหม่ (ต้องบอกชนิด) / แก้ (ชนิดเปลี่ยนไม่ได้ ไม่ต้องส่ง)
 * เรียกหลัง validateQuestion ผ่านแล้วเท่านั้น
 */
export function buildQuestionInput(form: QuestionForm, creating: boolean): QuestionInput {
  const base = { text: form.text.trim(), points: form.points.trim() }
  if (form.kind === 'true_false') {
    return {
      ...(creating ? { question_type: 'true_false' as const } : {}),
      ...base,
      answer: form.answer === true,
    }
  }
  const choices = form.choices.map<ChoiceInput>((choice) => ({
    ...(choice.id !== undefined ? { id: choice.id } : {}),
    text: choice.text.trim(),
    is_correct: choice.key === form.correctKey,
    // ส่งคำอธิบายรูปเดิมกลับไปด้วย — ไม่ส่ง = backend ตั้งเป็นค่าว่าง (รูปที่ไม่มีข้อความจะบันทึกไม่ได้)
    ...(choice.imageLink ? { image_alt: choice.imageAlt } : {}),
  }))
  return { ...(creating ? { question_type: 'mcq' as const } : {}), ...base, choices }
}

/**
 * error รายช่องจาก backend → ช่องในฟอร์ม (ชื่อช่องแบบ "choices.2.text" นับจาก 0 — docs/api.md §11.4)
 * ช่องที่หน้านี้ไม่มี (เช่น choices.0.image_alt) รวมไปที่ข้อความของกลุ่มตัวเลือก
 */
export function errorsFromServer(fields: Record<string, string[]>, form: QuestionForm): QuestionErrors {
  const errors: QuestionErrors = {}
  const first = (name: string) => fields[name]?.[0]
  if (first('text')) errors.text = first('text')
  if (first('points')) errors.points = first('points')
  if (first('answer')) errors.answer = first('answer')
  if (first('choices')) errors.choices = first('choices')
  if (form.kind === 'mcq') {
    const choiceText: Record<string, string> = {}
    for (const [name, codes] of Object.entries(fields)) {
      const match = /^choices\.(\d+)\.(\w+)$/.exec(name)
      if (!match || !codes[0]) continue
      const choice = form.choices[Number(match[1])]
      if (choice && match[2] === 'text') choiceText[choice.key] = codes[0]
      else errors.choices ??= codes[0]
    }
    if (Object.keys(choiceText).length > 0) errors.choiceText = choiceText
  }
  return errors
}
