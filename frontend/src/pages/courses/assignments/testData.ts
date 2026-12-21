/** ข้อมูลสมมติของ test หน้างานฝั่งผู้สอน (ใช้เฉพาะในไฟล์ *.test.ts(x) — ไม่ถูกรวมในหน้าเว็บจริง) */
import type { Assignment, Attachment } from '../../../api/assignments'

export function makeAssignment(id: number, overrides: Partial<Assignment> = {}): Assignment {
  return {
    id,
    title: `งาน ${id}`,
    description: 'โจทย์',
    module: null,
    module_title: null,
    max_score: '10.00',
    due_at: null,
    late_policy: 'accept_late',
    is_published: false,
    published_at: null,
    attachments: [],
    student_count: 42,
    submitted_count: 0,
    pending_count: 0,
    graded_count: 0,
    max_score_locked: false,
    can_delete: true,
    created_at: '2026-12-20T03:00:00Z',
    updated_at: '2026-12-20T03:00:00Z',
    ...overrides,
  }
}

export function makeAttachment(id: number, name = `ไฟล์${id}.pdf`): Attachment {
  return {
    id,
    file_name: name,
    file_size: 184320,
    mime_type: 'application/pdf',
    file_link: `/media/${id}`,
    download_link: `/media/${id}?download`,
  }
}
