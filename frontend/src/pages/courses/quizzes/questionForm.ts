/**
 * ส่วนคำนวณของตัวแก้คำถาม (ขั้น 5.5 ก2 ; รูปของตัวเลือก ขั้น 5.5 ก3 ; จับคู่ ขั้น 5.5 ข) —
 * แยกจากหน้าตา (QuestionEditor.tsx / MatchingPairs.tsx) ให้ทดสอบตรง ๆ ได้
 *
 * - formFromQuestion / newQuestionForm: ข้อมูลข้อ ↔ ค่าในฟอร์ม
 * - validateQuestion: ตรวจในหน้าก่อนส่ง (กติกาเดียวกับ backend `assessments/question_services.py` —
 *   backend ตรวจซ้ำเสมอ ; ถ้าแก้กติกาฝั่งนั้น ต้องแก้ที่นี่ด้วย)
 * - buildQuestionInput / questionImages: ค่าในฟอร์ม → ข้อมูล + รูปใหม่ที่ส่ง backend
 *   ("บันทึกทั้งข้อ" — docs/api.md §11.4–11.5 ; รูปของตัวเลือกส่งพร้อมการบันทึก — คธ1)
 * - errorsFromServer: error รายช่องจาก backend → ช่องในฟอร์ม
 * - questionPreview / ADDABLE_TYPES: ใช้ในรายการข้อ (แยกจากไฟล์หน้าตา — ไฟล์ .tsx ส่งออกได้แค่ component)
 * - matchingOptions / pointsPerPair: กล่อง "ผู้เรียนจะเห็นตัวเลือก N แบบ" + คะแนนต่อคู่ของข้อจับคู่
 *
 * ค่าของ error เป็น "รหัส": ขึ้นต้น `quizzes.` = ข้อความของหน้านี้ใน th.ts ; อื่น ๆ = รหัส error กลาง
 * (เช่น choice_duplicate) แปลด้วย fieldErrorMessage — แบบเดียวกับ quizSettingsForm.ts
 */
import type {
  ChoiceInput,
  PairInput,
  QuestionImages,
  QuestionInput,
  QuizQuestion,
} from '../../../api/quizzes'

/** ปรนัยมีได้ 2–6 ตัวเลือก (คฎ2 — ค่าเดียวกับ MCQ_MIN_CHOICES / MCQ_MAX_CHOICES ของ backend) */
export const MCQ_MIN_CHOICES = 2
export const MCQ_MAX_CHOICES = 6
/** ข้อใหม่เริ่มที่ 4 ช่อง (คฎ2) */
export const MCQ_DEFAULT_CHOICES = 4
/** ความยาวสูงสุด — ตรงกับ QUESTION_TEXT_MAX / ChoiceRowSerializer ของ backend */
export const QUESTION_TEXT_MAX = 5000
export const CHOICE_TEXT_MAX = 500
/** คำอธิบายรูป ≤ 300 ตัว (ChoiceRowSerializer / PairRowSerializer ของ backend) */
export const IMAGE_ALT_MAX = 300
/**
 * จับคู่: คู่ปกติ 1–10 คู่ ; ตัวเลือกฝั่งขวาที่ไม่ซ้ำ (รวมตัวหลอก) 2–10 แบบ — ค่าเดียวกับ MATCHING_MAX_PAIRS /
 * MATCHING_MIN_OPTIONS / MATCHING_MAX_OPTIONS ใน backend `assessments/question_services.py` (แก้ต้องแก้คู่กัน)
 * ข้อความแต่ละฝั่ง ≤ 500 ตัว (PairRowSerializer)
 */
export const MATCHING_MIN_PAIRS = 1
export const MATCHING_MAX_PAIRS = 10
export const MATCHING_MIN_OPTIONS = 2
export const MATCHING_MAX_OPTIONS = 10
export const PAIR_TEXT_MAX = 500
/** ข้อจับคู่ใหม่เริ่มที่ 3 คู่ว่าง ไม่มีตัวหลอก — 3 คู่มีตัวเลือก 3 แบบอยู่แล้ว บันทึกได้โดยไม่ต้องมีตัวหลอก */
export const MATCHING_DEFAULT_PAIRS = 3
/**
 * คะแนนต่อข้อ: 0 ได้ (ข้อฝึกหัด — คฏ2), ทศนิยมไม่เกิน 2 ตำแหน่ง, ไม่เกิน 9999.99
 * (backend เก็บ DecimalField max_digits=6 decimal_places=2)
 */
const POINTS_PATTERN = /^\d{1,4}(\.\d{1,2})?$/

/**
 * ชนิดที่ตัวแก้ในหน้านี้ทำได้แล้ว (จับคู่เพิ่มในขั้น 5.5 ข) ; เติมคำ / อัตนัยรอก้อน 5 ส่วนที่ 2 (คซ1) —
 * ชนิดอื่นแสดงข้อความ "ยังแก้ในหน้านี้ไม่ได้" แทนตัวแก้
 */
export type EditableType = 'mcq' | 'true_false' | 'matching'
export function isEditableType(type: QuizQuestion['question_type']): type is EditableType {
  return type === 'mcq' || type === 'true_false' || type === 'matching'
}
/** ชนิดที่ปุ่ม "เพิ่มคำถาม" มีให้เลือก เรียงตาม board */
export const ADDABLE_TYPES: EditableType[] = ['mcq', 'true_false', 'matching']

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
  /** ลิงก์รูปที่บันทึกไว้แล้ว ; ไม่มี = null */
  imageLink: string | null
  /** คำอธิบายรูป — ต้องกรอกเมื่อตัวเลือกมีแต่รูปไม่มีข้อความ (image_alt_required ของ backend) */
  imageAlt: string
  /** รูปใหม่ที่เลือกแล้วแต่ยังไม่ส่ง — ส่งตอนกด "บันทึกข้อนี้" (คธ1) */
  newImage: File | null
  /** สั่งเอารูปที่บันทึกไว้ออกตอนบันทึก (ส่ง remove_image: true) */
  removeImage: boolean
}

/** หลังบันทึกตัวเลือกนี้จะมีรูปไหม: เลือกรูปใหม่ไว้ หรือมีรูปเดิมที่ไม่ได้สั่งเอาออก */
export function choiceHasImage(choice: ChoiceDraft): boolean {
  return choice.newImage !== null || (choice.imageLink !== null && !choice.removeImage)
}

/**
 * คู่ปกติ 1 คู่ของข้อจับคู่: ฝั่งซ้ายมีข้อความหรือรูป (หรือทั้งสอง) ; ฝั่งขวา = คำตอบ (ข้อความเท่านั้น —
 * ผู้เรียนเลือกจากช่องเลือก) ; รูปฝั่งซ้ายใช้กติกาเดียวกับรูปของตัวเลือกปรนัย (ส่งพร้อม "บันทึกข้อนี้" — คธ1)
 */
export type PairDraft = {
  key: string
  id?: number
  leftText: string
  imageLink: string | null
  imageAlt: string
  newImage: File | null
  removeImage: boolean
  rightText: string
}

/** ตัวเลือกหลอก 1 ตัว = ฝั่งขวาที่ไม่มีคู่ (ส่งเป็นแถว is_distractor: true) */
export type DistractorDraft = { key: string; id?: number; text: string }

type FormBase = { text: string; points: string }
export type QuestionForm =
  | (FormBase & { kind: 'mcq'; choices: ChoiceDraft[]; correctKey: string | null })
  | (FormBase & { kind: 'true_false'; answer: boolean | null })
  | (FormBase & { kind: 'matching'; pairs: PairDraft[]; distractors: DistractorDraft[] })

/** error ต่อช่อง: choiceText ผูกกับ key ของตัวเลือก (ตัวเลือกเลื่อน / ลบแล้ว error ไม่ไปติดช่องอื่น) */
export type QuestionErrors = {
  text?: string
  points?: string
  /** ปัญหาของทั้งกลุ่มตัวเลือก (จำนวน / ยังไม่เลือกคำตอบที่ถูก) */
  choices?: string
  choiceText?: Record<string, string>
  /** error ของช่องคำอธิบายรูป ผูกกับ key ของตัวเลือกเหมือน choiceText */
  choiceAlt?: Record<string, string>
  answer?: string
  /** จับคู่ — ปัญหาของทั้งข้อ (จำนวนคู่ / จำนวนตัวเลือกที่ผู้เรียนเห็น) แสดงในกล่องตัวเลือกที่ผู้เรียนเห็น */
  pairs?: string
  /** จับคู่ — error รายช่อง ผูกกับ key ของคู่ / ตัวหลอก (แบบเดียวกับ choiceText) */
  pairLeft?: Record<string, string>
  pairAlt?: Record<string, string>
  pairRight?: Record<string, string>
  distractor?: Record<string, string>
}

let keySeed = 0
/** key ใหม่ของตัวเลือกที่เพิ่มในหน้า (ไม่ซ้ำตลอดอายุหน้า) */
export function newChoiceKey(): string {
  keySeed += 1
  return `new-${keySeed}`
}

export function emptyChoice(): ChoiceDraft {
  return { key: newChoiceKey(), text: '', imageLink: null, imageAlt: '', newImage: null, removeImage: false }
}

export function emptyPair(): PairDraft {
  return {
    key: newChoiceKey(),
    leftText: '',
    imageLink: null,
    imageAlt: '',
    newImage: null,
    removeImage: false,
    rightText: '',
  }
}

export function emptyDistractor(): DistractorDraft {
  return { key: newChoiceKey(), text: '' }
}

/** หลังบันทึกฝั่งซ้ายของคู่นี้จะมีรูปไหม (กติกาเดียวกับ choiceHasImage) */
export function pairHasImage(pair: PairDraft): boolean {
  return pair.newImage !== null || (pair.imageLink !== null && !pair.removeImage)
}

/** ไฟล์เทียบด้วย JSON ไม่ได้ — ใช้ชื่อ + ขนาด + เวลาแก้ไฟล์แทน (ใช้หาว่ามีการแก้) */
function fileSignature(file: File | null): string | null {
  return file ? `${file.name}:${file.size}:${file.lastModified}` : null
}

/** "1.00" → "1", "0.50" → "0.5" (ช่องกรอกไม่ต้องมี .00 ท้าย ; ไม่ใส่จุลภาคหลักพัน) */
function pointsText(points: string): string {
  return String(Number(points))
}

/** ข้อใหม่: ปรนัย 4 ช่องว่าง / ถูก-ผิดยังไม่เลือก / จับคู่ 3 คู่ว่าง — 1 คะแนน (ค่าเริ่มต้นเดียวกับ backend) */
export function newQuestionForm(kind: EditableType): QuestionForm {
  if (kind === 'matching') {
    return {
      kind,
      text: '',
      points: '1',
      pairs: Array.from({ length: MATCHING_DEFAULT_PAIRS }, emptyPair),
      distractors: [],
    }
  }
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
  if (question.question_type === 'matching') {
    // backend เก็บคู่ปกติ + ตัวหลอกในตารางเดียว (is_distractor) — ฟอร์มแยกเป็น 2 ส่วนตาม board
    const rows = [...question.pairs].sort((a, b) => a.order - b.order)
    return {
      kind: 'matching',
      text: question.text,
      points: pointsText(question.points),
      pairs: rows
        .filter((row) => !row.is_distractor)
        .map((row) => ({
          key: `p${row.id}`,
          id: row.id,
          leftText: row.left_text,
          imageLink: row.left_image_link,
          imageAlt: row.left_image_alt,
          newImage: null,
          removeImage: false,
          rightText: row.right_text,
        })),
      distractors: rows
        .filter((row) => row.is_distractor)
        .map((row) => ({ key: `p${row.id}`, id: row.id, text: row.right_text })),
    }
  }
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
    newImage: null,
    removeImage: false,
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

/**
 * ฟอร์ม 2 ชุดเหมือนกันไหม (ใช้หาว่ามีการแก้ที่ยังไม่บันทึก) — ไม่สน key ของตัวเลือกใหม่
 * รูปใหม่ที่เลือกไว้ / สั่งเอารูปออก / แก้คำอธิบายรูป นับเป็นการแก้ (ยังไม่ส่งจนกด "บันทึกข้อนี้" — คธ1)
 */
export function sameForm(a: QuestionForm, b: QuestionForm): boolean {
  const normal = (form: QuestionForm) =>
    form.kind === 'mcq'
      ? {
          text: form.text,
          points: form.points,
          choices: form.choices.map((choice) => [
            choice.id ?? null,
            choice.text,
            choice.imageAlt,
            choice.removeImage,
            fileSignature(choice.newImage),
          ]),
          correct: form.choices.findIndex((choice) => choice.key === form.correctKey),
        }
      : form.kind === 'matching'
        ? {
            text: form.text,
            points: form.points,
            pairs: form.pairs.map((pair) => [
              pair.id ?? null,
              pair.leftText,
              pair.imageAlt,
              pair.removeImage,
              fileSignature(pair.newImage),
              pair.rightText,
            ]),
            distractors: form.distractors.map((item) => [item.id ?? null, item.text]),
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
  if (form.kind === 'matching') return { ...errors, ...validateMatching(form) }

  if (form.choices.length < MCQ_MIN_CHOICES || form.choices.length > MCQ_MAX_CHOICES) {
    errors.choices = 'choice_count_invalid'
  } else if (!form.choices.some((choice) => choice.key === form.correctKey)) {
    errors.choices = 'correct_choice_required'
  }
  const choiceText: Record<string, string> = {}
  const choiceAlt: Record<string, string> = {}
  const seen = new Set<string>()
  for (const choice of form.choices) {
    // เทียบซ้ำแบบตัดช่องว่างหัวท้าย ตัวพิมพ์เล็ก / ใหญ่นับว่าต่างกัน (same_text() ของ backend)
    const text = choice.text.trim()
    const image = choiceHasImage(choice)
    if (!text && !image) choiceText[choice.key] = 'choice_text_or_image_required'
    else if (text && seen.has(text)) choiceText[choice.key] = 'choice_duplicate'
    // มีแต่รูป → ต้องบอกว่ารูปคืออะไร ให้โปรแกรมอ่านหน้าจออ่านได้ (validate_mcq ของ backend)
    if (image && !text && !choice.imageAlt.trim()) choiceAlt[choice.key] = 'image_alt_required'
    if (text) seen.add(text)
  }
  if (Object.keys(choiceText).length > 0) errors.choiceText = choiceText
  if (Object.keys(choiceAlt).length > 0) errors.choiceAlt = choiceAlt
  return errors
}

/**
 * ตัวเลือกฝั่งขวาที่ผู้เรียนจะเห็น (ไม่ซ้ำ) เรียงตามคำตอบของคู่ก่อน แล้วตามด้วยตัวหลอก — ใช้ทั้งนับจำนวนในการตรวจ
 * และกล่อง "ผู้เรียนจะเห็นตัวเลือก N แบบ" ; ช่องว่างไม่นับ (ยังไม่ได้กรอก)
 * เทียบซ้ำแบบตัดช่องว่างหัวท้าย ตัวพิมพ์เล็ก / ใหญ่นับว่าต่างกัน (same_text() ของ backend — `True` ≠ `true`)
 * pairNumbers = คู่ที่ใช้คำตอบนี้ (นับจาก 1) ; ว่าง = ตัวหลอกล้วน
 */
export type MatchingOption = { text: string; pairNumbers: number[]; distractor: boolean }
export function matchingOptions(form: QuestionForm & { kind: 'matching' }): MatchingOption[] {
  const options = new Map<string, MatchingOption>()
  form.pairs.forEach((pair, index) => {
    const text = pair.rightText.trim()
    if (!text) return
    const option = options.get(text) ?? { text, pairNumbers: [], distractor: false }
    option.pairNumbers.push(index + 1)
    options.set(text, option)
  })
  for (const item of form.distractors) {
    const text = item.text.trim()
    if (!text) continue
    const option = options.get(text) ?? { text, pairNumbers: [], distractor: false }
    option.distractor = true
    options.set(text, option)
  }
  return [...options.values()]
}

/**
 * กติกาข้อจับคู่ — ตรงกับ validate_matching() ของ backend (block-5.md "จับคู่ — …"):
 * คู่ปกติ 1–10 คู่ ; ตัวเลือกไม่ซ้ำรวมตัวหลอก 2–10 แบบ (คู่เดียวต้องมีตัวหลอก ไม่งั้นได้คะแนนฟรี) ;
 * ฝั่งซ้ายมีข้อความหรือรูป (มีแต่รูปต้องมีคำอธิบายรูป) ; ฝั่งขวาต้องกรอก ; ตัวหลอกห้ามซ้ำกับคำตอบของคู่ใด
 * (ผู้เรียนเลือกตัวหลอกแล้วจะถูก)
 */
function validateMatching(form: QuestionForm & { kind: 'matching' }): QuestionErrors {
  const errors: QuestionErrors = {}
  const optionCount = matchingOptions(form).length
  if (form.pairs.length < MATCHING_MIN_PAIRS || form.pairs.length > MATCHING_MAX_PAIRS) {
    errors.pairs = 'pair_count_invalid'
  } else if (optionCount < MATCHING_MIN_OPTIONS || optionCount > MATCHING_MAX_OPTIONS) {
    errors.pairs = 'option_count_invalid'
  }
  const pairLeft: Record<string, string> = {}
  const pairAlt: Record<string, string> = {}
  const pairRight: Record<string, string> = {}
  const answers = new Set<string>()
  for (const pair of form.pairs) {
    const left = pair.leftText.trim()
    const image = pairHasImage(pair)
    if (!left && !image) pairLeft[pair.key] = 'pair_left_required'
    else if (image && !left && !pair.imageAlt.trim()) pairAlt[pair.key] = 'image_alt_required'
    const right = pair.rightText.trim()
    if (!right) pairRight[pair.key] = 'required'
    else answers.add(right)
  }
  const distractor: Record<string, string> = {}
  for (const item of form.distractors) {
    const text = item.text.trim()
    if (!text) distractor[item.key] = 'required'
    else if (answers.has(text)) distractor[item.key] = 'distractor_matches_answer'
  }
  if (Object.keys(pairLeft).length > 0) errors.pairLeft = pairLeft
  if (Object.keys(pairAlt).length > 0) errors.pairAlt = pairAlt
  if (Object.keys(pairRight).length > 0) errors.pairRight = pairRight
  if (Object.keys(distractor).length > 0) errors.distractor = distractor
  return errors
}

/**
 * คะแนนต่อคู่ของข้อจับคู่ (แบ่งเท่ากันทุกคู่ — block-5.md "คะแนนต่อข้อ") สำหรับข้อความใต้ช่องคะแนน ;
 * คืน null ถ้าคะแนนยังไม่ถูกรูปแบบ / เป็น 0 / ยังไม่มีคู่ ; exact = หารลงตัวที่ทศนิยม 2 ตำแหน่ง
 */
export function pointsPerPair(points: string, pairCount: number): { each: string; exact: boolean } | null {
  const text = points.trim()
  if (!POINTS_PATTERN.test(text) || pairCount < 1) return null
  const total = Number(text)
  if (total === 0) return null
  const each = Math.round((total / pairCount) * 100) / 100
  return { each: String(each), exact: Math.abs(each * pairCount - total) < 1e-9 }
}

const hasEntries = (record: Record<string, string> | undefined) =>
  record !== undefined && Object.keys(record).length > 0

export function hasErrors(errors: QuestionErrors): boolean {
  return Boolean(
    errors.text ||
    errors.points ||
    errors.choices ||
    errors.answer ||
    errors.pairs ||
    hasEntries(errors.choiceText) ||
    hasEntries(errors.choiceAlt) ||
    hasEntries(errors.pairLeft) ||
    hasEntries(errors.pairAlt) ||
    hasEntries(errors.pairRight) ||
    hasEntries(errors.distractor),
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
  if (form.kind === 'matching') {
    // ส่งคู่ปกติก่อนแล้วตามด้วยตัวหลอก — ลำดับแถวนี้คือ N ใน pairs.N.* / pair_image_N (errorsFromServer ใช้ลำดับเดียวกัน)
    const pairs = form.pairs.map<PairInput>((pair) => ({
      ...(pair.id !== undefined ? { id: pair.id } : {}),
      left_text: pair.leftText.trim(),
      ...(pairHasImage(pair) ? { left_image_alt: pair.imageAlt.trim() } : {}),
      right_text: pair.rightText.trim(),
      is_distractor: false,
      ...(pair.removeImage && pair.imageLink && !pair.newImage ? { remove_image: true } : {}),
    }))
    const distractors = form.distractors.map<PairInput>((item) => ({
      ...(item.id !== undefined ? { id: item.id } : {}),
      left_text: '',
      right_text: item.text.trim(),
      is_distractor: true,
    }))
    return {
      ...(creating ? { question_type: 'matching' as const } : {}),
      ...base,
      pairs: [...pairs, ...distractors],
    }
  }
  const choices = form.choices.map<ChoiceInput>((choice) => ({
    ...(choice.id !== undefined ? { id: choice.id } : {}),
    text: choice.text.trim(),
    is_correct: choice.key === form.correctKey,
    // ส่งคำอธิบายรูปทุกครั้งที่มีรูป — ไม่ส่ง = backend ตั้งเป็นค่าว่าง (รูปที่ไม่มีข้อความจะบันทึกไม่ได้)
    ...(choiceHasImage(choice) ? { image_alt: choice.imageAlt.trim() } : {}),
    // เอารูปเดิมออกโดยไม่ได้เลือกรูปใหม่แทน (เลือกรูปใหม่ = backend แทนรูปเดิมให้เอง)
    ...(choice.removeImage && choice.imageLink && !choice.newImage ? { remove_image: true } : {}),
  }))
  return { ...(creating ? { question_type: 'mcq' as const } : {}), ...base, choices }
}

/** รูปใหม่ของตัวเลือก {ลำดับแถว: ไฟล์} ตามลำดับเดียวกับ choices ที่ส่ง (choice_image_N — §11.5) */
export function questionImages(form: QuestionForm): QuestionImages {
  const images: QuestionImages = new Map()
  if (form.kind === 'mcq') {
    form.choices.forEach((choice, index) => {
      if (choice.newImage) images.set(index, choice.newImage)
    })
  }
  // จับคู่: ลำดับแถว = ลำดับคู่ปกติ (ส่งก่อนตัวหลอก — buildQuestionInput) ; ตัวหลอกไม่มีรูป
  if (form.kind === 'matching') {
    form.pairs.forEach((pair, index) => {
      if (pair.newImage) images.set(index, pair.newImage)
    })
  }
  return images
}

/**
 * error รายช่องจาก backend → ช่องในฟอร์ม (ชื่อช่องแบบ "choices.2.text" นับจาก 0 — docs/api.md §11.4)
 * choices.N.image_alt → ช่องคำอธิบายรูป ; ไฟล์ choice_image_N ผิด → ใต้ตัวเลือกแถวนั้น ;
 * ช่องอื่นที่หน้านี้ไม่มี รวมไปที่ข้อความของกลุ่มตัวเลือก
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
    const choiceAlt: Record<string, string> = {}
    for (const [name, codes] of Object.entries(fields)) {
      if (!codes[0]) continue
      const image = /^choice_image_(\d+)$/.exec(name)
      const match = /^choices\.(\d+)\.(\w+)$/.exec(name)
      const choice = form.choices[Number((image ?? match)?.[1] ?? -1)]
      if (choice && image) choiceText[choice.key] = codes[0]
      else if (choice && match?.[2] === 'text') choiceText[choice.key] = codes[0]
      else if (choice && match?.[2] === 'image_alt') choiceAlt[choice.key] = codes[0]
      else if (match || image) errors.choices ??= codes[0]
    }
    if (Object.keys(choiceText).length > 0) errors.choiceText = choiceText
    if (Object.keys(choiceAlt).length > 0) errors.choiceAlt = choiceAlt
  }
  if (form.kind === 'matching') Object.assign(errors, matchingErrorsFromServer(fields, form))
  return errors
}

/**
 * error ของข้อจับคู่จาก backend: แถวที่ N < จำนวนคู่ = คู่ปกติ ; ที่เหลือ = ตัวหลอก (ลำดับเดียวกับที่ส่ง) ;
 * pairs.N.left_text → ฝั่งซ้าย, pairs.N.left_image_alt → คำอธิบายรูป, pairs.N.right_text → ฝั่งขวา / ตัวหลอก,
 * pair_image_N → ใต้ฝั่งซ้าย ; ช่องอื่นรวมไปที่กล่องตัวเลือกที่ผู้เรียนเห็น
 */
function matchingErrorsFromServer(
  fields: Record<string, string[]>,
  form: QuestionForm & { kind: 'matching' },
): QuestionErrors {
  const errors: QuestionErrors = {}
  const pairLeft: Record<string, string> = {}
  const pairAlt: Record<string, string> = {}
  const pairRight: Record<string, string> = {}
  const distractor: Record<string, string> = {}
  if (fields.pairs?.[0]) errors.pairs = fields.pairs[0]
  for (const [name, codes] of Object.entries(fields)) {
    const code = codes[0]
    if (!code) continue
    const image = /^pair_image_(\d+)$/.exec(name)
    const match = /^pairs\.(\d+)\.(\w+)$/.exec(name)
    if (!image && !match) continue
    const index = Number((image ?? match)?.[1])
    const pair = form.pairs[index]
    const item = form.distractors[index - form.pairs.length]
    if (pair && (image || match?.[2] === 'left_text')) pairLeft[pair.key] = code
    else if (pair && match?.[2] === 'left_image_alt') pairAlt[pair.key] = code
    else if (pair && match?.[2] === 'right_text') pairRight[pair.key] = code
    else if (item && match?.[2] === 'right_text') distractor[item.key] = code
    else errors.pairs ??= code
  }
  if (Object.keys(pairLeft).length > 0) errors.pairLeft = pairLeft
  if (Object.keys(pairAlt).length > 0) errors.pairAlt = pairAlt
  if (Object.keys(pairRight).length > 0) errors.pairRight = pairRight
  if (Object.keys(distractor).length > 0) errors.distractor = distractor
  return errors
}
