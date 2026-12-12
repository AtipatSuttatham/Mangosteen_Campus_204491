/**
 * ข้อมูลสมมติของ test หน้าแบบทดสอบฝั่งผู้สอน (ใช้เฉพาะในไฟล์ *.test.tsx — ไม่ถูกรวมในหน้าเว็บจริง)
 */
import type { QuizDetail } from '../../../api/quizzes'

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
