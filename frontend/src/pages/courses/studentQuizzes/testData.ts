/**
 * ข้อมูลสมมติของ test แบบทดสอบฝั่งผู้เรียน (ขั้น 5.6 ก) — ใช้เฉพาะใน test ไม่ถูกรวมในหน้าเว็บจริง
 */
import type { AttemptSummary, StudentQuiz, StudentQuizDetail } from '../../../api/studentQuizzes'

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
