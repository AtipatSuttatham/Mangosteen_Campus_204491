/**
 * test ของส่วนคำนวณตัวแก้คำถาม (questionForm.ts — ขั้น 5.5 ก2 ; รูปของตัวเลือก ขั้น 5.5 ก3)
 * กติกาที่ตรวจตรงกับ backend `assessments/question_services.py` (ถ้า test นี้แดงหลังแก้กติกา ให้ดูฝั่งนั้นด้วย)
 */
import { describe, expect, it } from 'vitest'
import type { QuizQuestion } from '../../../api/quizzes'
import {
  buildQuestionInput,
  emptyChoice,
  errorsFromServer,
  formFromQuestion,
  hasErrors,
  newQuestionForm,
  questionImages,
  questionPreview,
  sameForm,
  validateQuestion,
  type QuestionForm,
} from './questionForm'
import { makeChoice, makeQuestion } from './testData'

type McqForm = QuestionForm & { kind: 'mcq' }

/** ข้อปรนัยใหม่ที่กรอกครบ (ตัวเลือก 3 ช่อง ตัวที่ 2 ถูก) */
function filledMcq(): McqForm {
  const form = newQuestionForm('mcq') as McqForm
  const choices = form.choices
    .slice(0, 3)
    .map((choice, index) => ({ ...choice, text: `ตัวเลือก ${index + 1}` }))
  return { ...form, text: 'โจทย์', choices, correctKey: choices[1]!.key }
}

describe('ข้อใหม่', () => {
  it('ปรนัยเริ่มที่ 4 ช่องว่าง ยังไม่เลือกคำตอบ 1 คะแนน (คฎ2) ; ถูก/ผิดยังไม่เลือกคำตอบ', () => {
    const mcq = newQuestionForm('mcq') as McqForm
    expect(mcq.choices).toHaveLength(4)
    expect(mcq.correctKey).toBeNull()
    expect(mcq.points).toBe('1')
    expect(newQuestionForm('true_false')).toMatchObject({ kind: 'true_false', answer: null, points: '1' })
  })
})

describe('validateQuestion', () => {
  it('ข้อที่กรอกครบไม่มีปัญหา', () => {
    expect(hasErrors(validateQuestion(filledMcq()))).toBe(false)
  })

  it('โจทย์ว่าง / มีแต่ช่องว่าง → required', () => {
    expect(validateQuestion({ ...filledMcq(), text: '   ' }).text).toBe('required')
  })

  it('คะแนน: 0 ได้ (ข้อฝึกหัด — คฏ2) ; ทศนิยม 2 ตำแหน่งได้ ; 3 ตำแหน่ง / ติดลบ / เกิน 9999.99 / ตัวอักษร ไม่ได้', () => {
    for (const ok of ['0', '1', '2.5', '0.25', '9999.99']) {
      expect(validateQuestion({ ...filledMcq(), points: ok }).points, ok).toBeUndefined()
    }
    for (const bad of ['', '-1', '1.234', '10000', 'abc', '1e2']) {
      expect(validateQuestion({ ...filledMcq(), points: bad }).points, bad).toBe('quizzes.pointsInvalid')
    }
  })

  it('ยังไม่เลือกคำตอบที่ถูก → correct_choice_required', () => {
    expect(validateQuestion({ ...filledMcq(), correctKey: null }).choices).toBe('correct_choice_required')
  })

  it('จำนวนตัวเลือกนอก 2–6 → choice_count_invalid', () => {
    const form = filledMcq()
    expect(validateQuestion({ ...form, choices: form.choices.slice(0, 1) }).choices).toBe(
      'choice_count_invalid',
    )
  })

  it('ตัวเลือกว่าง → choice_text_or_image_required ; ว่างแต่มีรูปเดิม → ผ่าน', () => {
    const form = filledMcq()
    const empty = { ...form.choices[0]!, text: ' ' }
    const errors = validateQuestion({ ...form, choices: [empty, ...form.choices.slice(1)] })
    expect(errors.choiceText).toEqual({ [empty.key]: 'choice_text_or_image_required' })

    const withImage = { ...empty, imageLink: '/media/x.png', imageAlt: 'รูป' }
    expect(
      validateQuestion({ ...form, choices: [withImage, ...form.choices.slice(1)] }).choiceText,
    ).toBeUndefined()
  })

  it('ข้อความซ้ำ (ตัดช่องว่างหัวท้าย) → choice_duplicate ที่ตัวหลัง ; ตัวพิมพ์ต่างกันไม่นับว่าซ้ำ', () => {
    const form = filledMcq()
    const [a, b, c] = form.choices as [McqForm['choices'][0], McqForm['choices'][0], McqForm['choices'][0]]
    const errors = validateQuestion({ ...form, choices: [a, { ...b, text: ` ${a.text} ` }, c] })
    expect(errors.choiceText).toEqual({ [b.key]: 'choice_duplicate' })

    const caseOnly = validateQuestion({
      ...form,
      choices: [{ ...a, text: 'True' }, { ...b, text: 'true' }, c],
    })
    expect(caseOnly.choiceText).toBeUndefined()
  })

  it('ถูก/ผิดยังไม่เลือกคำตอบ → quizzes.answerRequired', () => {
    const form = { ...newQuestionForm('true_false'), text: 'โจทย์' }
    expect(validateQuestion(form).answer).toBe('quizzes.answerRequired')
  })
})

describe('formFromQuestion / buildQuestionInput', () => {
  const saved: QuizQuestion = makeQuestion(7, {
    text: 'ข้อใดถูก',
    points: '2.50',
    choices: [
      makeChoice(71, { text: 'ก', order: 1 }),
      makeChoice(72, {
        text: '',
        order: 2,
        is_correct: true,
        image_link: '/media/b.png',
        image_alt: 'รูป ข',
      }),
    ],
  })

  it('ข้อที่บันทึกแล้ว: คะแนนไม่มี .00 ท้าย ; จำคำตอบที่ถูก ; ฟอร์มที่ยังไม่แก้ = ไม่มีการเปลี่ยน', () => {
    const form = formFromQuestion(saved) as McqForm
    expect(form.points).toBe('2.5')
    expect(form.correctKey).toBe('c72')
    expect(sameForm(form, formFromQuestion(saved))).toBe(true)
    expect(sameForm({ ...form, text: 'แก้แล้ว' }, formFromQuestion(saved))).toBe(false)
  })

  it('แก้ข้อเดิม: ไม่ส่งชนิด ; ตัวเลือกเดิมส่ง id (รูปเดิมคงไว้) + คำอธิบายรูปเดิม ; ตัวใหม่ไม่มี id', () => {
    const form = formFromQuestion(saved) as McqForm
    const added = emptyChoice()
    const input = buildQuestionInput(
      { ...form, choices: [...form.choices, { ...added, text: ' ค ' }] },
      false,
    )
    expect(input).toEqual({
      text: 'ข้อใดถูก',
      points: '2.5',
      choices: [
        { id: 71, text: 'ก', is_correct: false },
        { id: 72, text: '', is_correct: true, image_alt: 'รูป ข' },
        { text: 'ค', is_correct: false },
      ],
    })
  })

  it('ถูก/ผิด: คำตอบมาจากตัวเลือกแรก ("ถูก") ; ข้อใหม่ส่งชนิด + answer', () => {
    const tf = makeQuestion(8, {
      question_type: 'true_false',
      choices: [
        makeChoice(81, { text: 'ถูก', order: 1 }),
        makeChoice(82, { text: 'ผิด', order: 2, is_correct: true }),
      ],
    })
    expect(formFromQuestion(tf)).toMatchObject({ kind: 'true_false', answer: false })
    const form = { ...newQuestionForm('true_false'), text: 'x', answer: true } as QuestionForm
    expect(buildQuestionInput(form, true)).toEqual({
      question_type: 'true_false',
      text: 'x',
      points: '1',
      answer: true,
    })
  })
})

describe('errorsFromServer', () => {
  it('choices.N.text / image_alt → ช่องของตัวเลือกนั้น (นับจาก 0) ; ช่องที่หน้านี้ไม่มี → ข้อความของกลุ่ม', () => {
    const form = filledMcq()
    const errors = errorsFromServer(
      {
        text: ['max_length'],
        'choices.2.text': ['choice_duplicate'],
        'choices.0.image_alt': ['image_alt_required'],
        choice_image_1: ['invalid'],
        'choices.3.is_correct': ['invalid'],
      },
      form,
    )
    expect(errors.text).toBe('max_length')
    expect(errors.choiceText).toEqual({
      [form.choices[2]!.key]: 'choice_duplicate',
      // ไฟล์รูปของแถวที่ 2 ผิด → แสดงใต้ตัวเลือกแถวนั้น
      [form.choices[1]!.key]: 'invalid',
    })
    expect(errors.choiceAlt).toEqual({ [form.choices[0]!.key]: 'image_alt_required' })
    expect(errors.choices).toBe('invalid')
  })
})

describe('questionPreview', () => {
  it('ตัดบล็อกโค้ด / หัวข้อ / ตัวหนา ให้เหลือบรรทัดเดียว', () => {
    expect(questionPreview('## ข้อใด\n```python\nprint(1)\n```\nคือ **ผลลัพธ์**')).toBe('ข้อใด คือ ผลลัพธ์')
  })

  it('โค้ดบรรทัดเดียวคงเครื่องหมายไว้ครบ (บั๊กที่พบใน Chrome: `2 ** 3` เหลือ "2 3")', () => {
    expect(questionPreview('ข้อใดคือผลลัพธ์ของ `print(2 ** 3)`')).toBe('ข้อใดคือผลลัพธ์ของ print(2 ** 3)')
    expect(questionPreview('ตัวแปร `my_var` กับ _เน้น_')).toBe('ตัวแปร my_var กับ เน้น')
  })
})

describe('รูปของตัวเลือก (ขั้น 5.5 ก3 — คธ1)', () => {
  const png = () => new File(['x'], 'flow.png', { type: 'image/png', lastModified: 1 })

  it('ตัวเลือกที่มีแต่รูป (ไม่มีข้อความ) ผ่านได้ แต่ต้องกรอกคำอธิบายรูป (image_alt_required ของ backend)', () => {
    const form = filledMcq()
    const choices = form.choices.map((choice, index) =>
      index === 0 ? { ...choice, text: '', newImage: png() } : choice,
    )
    const errors = validateQuestion({ ...form, choices })
    expect(errors.choiceText).toBeUndefined()
    expect(errors.choiceAlt).toEqual({ [choices[0]!.key]: 'image_alt_required' })

    const withAlt = choices.map((choice, index) => (index === 0 ? { ...choice, imageAlt: 'ผังงาน' } : choice))
    expect(hasErrors(validateQuestion({ ...form, choices: withAlt }))).toBe(false)
  })

  it('มีข้อความแล้ว คำอธิบายรูปไม่บังคับ ; เอารูปเดิมออกแล้วไม่มีข้อความ = ต้องใส่ข้อความหรือรูป', () => {
    const form = filledMcq()
    const withText = form.choices.map((choice, index) =>
      index === 0 ? { ...choice, newImage: png() } : choice,
    )
    expect(hasErrors(validateQuestion({ ...form, choices: withText }))).toBe(false)

    const removed = form.choices.map((choice, index) =>
      index === 0 ? { ...choice, text: '', imageLink: '/img.png', removeImage: true } : choice,
    )
    expect(validateQuestion({ ...form, choices: removed }).choiceText).toEqual({
      [removed[0]!.key]: 'choice_text_or_image_required',
    })
  })

  it('ส่ง: รูปใหม่ไปเป็นไฟล์ตามลำดับแถว + image_alt ; เอารูปเดิมออก = remove_image ; รูปเดิมคงไว้ = ส่งแค่ id', () => {
    const question = makeQuestion(9, {
      choices: [
        makeChoice(1, { text: '', image_link: '/a.png', image_alt: 'รูป ก', order: 0 }),
        makeChoice(2, { text: 'ข', image_link: '/b.png', is_correct: true, order: 1 }),
        makeChoice(3, { text: 'ค', order: 2 }),
      ],
    })
    const form = formFromQuestion(question) as McqForm
    const file = png()
    const choices = form.choices.map((choice) =>
      choice.id === 2
        ? { ...choice, removeImage: true }
        : choice.id === 3
          ? { ...choice, newImage: file, imageAlt: '  ผังงาน  ' }
          : choice,
    )
    const next = { ...form, choices }
    const input = buildQuestionInput(next, false)
    expect(input).toMatchObject({
      choices: [
        { id: 1, text: '', is_correct: false, image_alt: 'รูป ก' },
        { id: 2, text: 'ข', is_correct: true, remove_image: true },
        { id: 3, text: 'ค', is_correct: false, image_alt: 'ผังงาน' },
      ],
    })
    expect(questionImages(next)).toEqual(new Map([[2, file]]))
    // รูปใหม่ / เอารูปออก = มีการแก้ที่ยังไม่บันทึก
    expect(sameForm(form, next)).toBe(false)
  })
})
