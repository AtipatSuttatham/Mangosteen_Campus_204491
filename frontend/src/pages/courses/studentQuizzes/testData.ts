/**
 * ข้อมูลสมมติของ test แบบทดสอบฝั่งผู้เรียน (ขั้น 5.6 ก / ข) — ใช้เฉพาะใน test ไม่ถูกรวมในหน้าเว็บจริง
 */
import type {
  Attempt,
  AttemptQuestion,
  AttemptSummary,
  StudentQuiz,
  StudentQuizDetail,
} from '../../../api/studentQuizzes'

export function makeStudentQuiz(id: number, overrides: Partial<StudentQuiz> = {}): StudentQuiz {
  return {
    id,
    title: `แบบทดสอบ ${id}`,
    description: '',
    module: null,
    module_title: null,
    time_limit_minutes: 20,
    max_attempts: 3,
    available_from: null,
    available_until: null,
    show_question_results: true,
    question_count: 6,
    total_points: '10.00',
    state: 'available',
    attempt_count: 0,
    attempts_left: 3,
    best_score: null,
    in_progress_attempt: null,
    ...overrides,
  }
}

export function makeAttempt(id: number, overrides: Partial<AttemptSummary> = {}): AttemptSummary {
  return {
    id,
    attempt_number: id,
    status: 'submitted',
    started_at: '2026-11-20T07:00:00Z',
    due_at: '2026-11-20T07:20:00Z',
    submitted_at: '2026-11-20T07:14:00Z',
    score: '6.50',
    graded_at: '2026-11-20T07:14:00Z',
    ...overrides,
  }
}

export function makeQuizDetail(id: number, overrides: Partial<StudentQuizDetail> = {}): StudentQuizDetail {
  return { ...makeStudentQuiz(id), attempts: [], ...overrides }
}

/** คำถาม 1 ข้อของการทำ (ค่าเริ่มเป็นปรนัย 3 ตัวเลือก id = id*10+1..3) */
export function makeAttemptQuestion(id: number, overrides: Partial<AttemptQuestion> = {}): AttemptQuestion {
  return {
    id,
    question_type: 'mcq',
    text: `โจทย์ข้อ ${id}`,
    points: '1.00',
    media: [],
    choices: [1, 2, 3].map((n) => ({
      id: id * 10 + n,
      text: `ตัวเลือก ${n}`,
      image_link: null,
      image_alt: '',
    })),
    pairs: [],
    options: [],
    ...overrides,
  }
}

/** ข้อจับคู่ 2 คู่ (id คู่ = id*10+1..2) + ตัวเลือก 3 ข้อความ (มีตัวหลอก) */
export function makeMatchingQuestion(id: number): AttemptQuestion {
  return makeAttemptQuestion(id, {
    question_type: 'matching',
    choices: [],
    pairs: [
      { id: id * 10 + 1, left_text: 'len("abc")', left_image_link: null, left_image_alt: '' },
      { id: id * 10 + 2, left_text: 'type(1.5)', left_image_link: null, left_image_alt: '' },
    ],
    options: ['3', 'float', 'int'],
  })
}

/** การทำที่กำลังทำอยู่ — server_now ห่าง due_at 12 นาที 5 วินาที */
export function makeFullAttempt(id: number, overrides: Partial<Attempt> = {}): Attempt {
  return {
    ...makeAttempt(id, { status: 'in_progress', submitted_at: null, score: null, graded_at: null }),
    attempt_number: 2,
    started_at: '2026-11-21T07:00:00Z',
    due_at: '2026-11-21T07:20:00Z',
    quiz: { id: 1, title: 'แบบทดสอบเรื่องเงื่อนไข', time_limit_minutes: 20, show_question_results: true },
    server_now: '2026-11-21T07:07:55Z',
    total_points: '3.00',
    questions: [makeAttemptQuestion(1), makeAttemptQuestion(2), makeMatchingQuestion(3)],
    answers: {},
    results: {},
    ...overrides,
  }
}

/**
 * การทำที่ส่งแล้ว + ผลรายข้อ (หน้าผล ขั้น 5.7 ก) — ข้อ 1 ถูก (เลือก 11) / ข้อ 2 ไม่ได้ตอบ /
 * ข้อ 3 จับคู่ถูก 1 จาก 2 คู่ ; คะแนน 1.5 / 3 ส่งหลังเริ่ม 14 นาที
 */
export function makeResultAttempt(id: number, overrides: Partial<Attempt> = {}): Attempt {
  return makeFullAttempt(id, {
    status: 'submitted',
    submitted_at: '2026-11-21T07:14:00Z',
    score: '1.50',
    graded_at: '2026-11-21T07:14:00Z',
    answers: { '1': { choice: 11 }, '3': { pairs: { '31': '3', '32': 'int' } } },
    results: {
      '1': { result: 'correct', points_awarded: '1.00', pair_results: null },
      '2': { result: 'unanswered', points_awarded: '0.00', pair_results: null },
      '3': { result: 'partial', points_awarded: '0.50', pair_results: { '31': true, '32': false } },
    },
    ...overrides,
  })
}
