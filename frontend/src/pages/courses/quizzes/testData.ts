/**
 * ข้อมูลสมมติของ test หน้าแบบทดสอบฝั่งผู้สอน (ใช้เฉพาะในไฟล์ *.test.tsx — ไม่ถูกรวมในหน้าเว็บจริง)
 */
import type { QuizChoice, QuizDetail, QuizPair, QuizQuestion } from '../../../api/quizzes'

export function makeQuiz(id: number, overrides: Partial<QuizDetail> = {}): QuizDetail {
  return {
    id,
    title: `แบบทดสอบ ${id}`,
    description: '',
    module: null,
    module_title: null,
    time_limit_minutes: null,
    max_attempts: 1,
    available_from: null,
    available_until: null,
    shuffle_questions: false,
    shuffle_choices: false,
    show_question_results: false,
    is_published: false,
    published_at: null,
    question_count: 0,
    total_points: '0.00',
    student_count: 0,
    is_locked: false,
    can_delete: true,
    created_at: '2026-11-20T03:00:00Z',
    updated_at: '2026-11-20T03:00:00Z',
    questions: [],
    ...overrides,
  }
}

/** คำถามสมมติ (ค่าเริ่มต้น = ปรนัยข้อที่ 1 ยังไม่มีตัวเลือก 1 คะแนน) */
export function makeQuestion(id: number, overrides: Partial<QuizQuestion> = {}): QuizQuestion {
  return {
    id,
    question_type: 'mcq',
    text: `โจทย์ข้อ ${id}`,
    order: 1,
    points: '1.00',
    media: [],
    choices: [],
    pairs: [],
    ...overrides,
  }
}

/** ตัวเลือกสมมติ (ค่าเริ่มต้น = ข้อความล้วน ไม่ใช่คำตอบที่ถูก) */
export function makeChoice(id: number, overrides: Partial<QuizChoice> = {}): QuizChoice {
  return {
    id,
    blank_no: null,
    text: `ตัวเลือก ${id}`,
    image_link: null,
    image_alt: '',
    is_correct: false,
    order: 1,
    ...overrides,
  }
}

/** คู่ 1 คู่ของข้อจับคู่ (ขั้น 5.5 ข) — ค่าเริ่มต้น = คู่ปกติไม่มีรูป */
export function makePair(id: number, overrides: Partial<QuizPair> = {}): QuizPair {
  return {
    id,
    left_text: `ซ้าย ${id}`,
    left_image_link: null,
    left_image_alt: '',
    right_text: `ขวา ${id}`,
    is_distractor: false,
    order: 1,
    ...overrides,
  }
}
