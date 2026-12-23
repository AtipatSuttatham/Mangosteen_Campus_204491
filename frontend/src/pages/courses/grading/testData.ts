/** ข้อมูลสมมติของ test หน้าตรวจงาน (ใช้เฉพาะในไฟล์ *.test.ts(x) — ไม่ถูกรวมในหน้าเว็บจริง) */
import type { GradingDetail, GradingSubmission, Roster, RosterRow } from '../../../api/grading'
import { makeAttachment } from '../assignments/testData'

export const SERVER_NOW = '2026-11-29T05:00:00Z'

/** แถวในรายชื่อ — status กำหนดว่าส่งแล้วหรือยัง / ตรวจแล้วหรือยัง */
export function makeRow(
  id: string,
  first: string,
  status: RosterRow['status'],
  overrides: { is_late?: boolean; score?: string | null } = {},
): RosterRow {
  return {
    student: { id, first_name: first, last_name: 'ทดสอบ', student_or_staff_id: id },
    status,
    submission:
      status === 'not_submitted'
        ? null
        : {
            id: Number(id.slice(-3)),
            status: status === 'graded' ? 'graded' : 'submitted',
            submitted_at: '2026-11-26T14:30:00Z',
            is_late: overrides.is_late ?? false,
            score: status === 'graded' ? (overrides.score ?? '9.50') : null,
            graded_at: status === 'graded' ? '2026-11-28T03:00:00Z' : null,
          },
  }
}

export function makeRoster(rows: RosterRow[]): Roster {
  return {
    summary: {
      all: rows.length,
      pending: rows.filter((row) => row.status === 'pending').length,
      graded: rows.filter((row) => row.status === 'graded').length,
      late: rows.filter((row) => row.submission?.is_late).length,
      not_submitted: rows.filter((row) => row.status === 'not_submitted').length,
    },
    results: rows,
    server_now: SERVER_NOW,
  }
}

export function makeGradingSubmission(overrides: Partial<GradingSubmission> = {}): GradingSubmission {
  return {
    id: 900,
    status: 'submitted',
    submitted_at: '2026-11-26T14:30:00Z',
    is_late: false,
    note: '',
    files: [{ ...makeAttachment(901, 'calculate_gpa.py'), mime_type: 'text/x-python' }],
    score: null,
    feedback: '',
    graded_at: null,
    graded_by_name: null,
    ...overrides,
  }
}

/** งานของผู้เรียน 1 คน (ใช้แถวในรายชื่อเป็นข้อมูลผู้เรียน) ; submission = null → ยังไม่ส่ง */
export function makeDetail(row: RosterRow, submission: GradingSubmission | null): GradingDetail {
  return { student: row.student, submission, server_now: SERVER_NOW }
}
