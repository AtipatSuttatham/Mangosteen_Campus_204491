/** ข้อมูลสมมติของ test หน้างานฝั่งผู้เรียน (ใช้เฉพาะในไฟล์ *.test.ts(x) — ไม่ถูกรวมในหน้าเว็บจริง) */
import type { MySubmission, StudentAssignment } from '../../../api/studentAssignments'
import { makeAttachment } from '../assignments/testData'

export function makeStudentAssignment(
  id: number,
  overrides: Partial<StudentAssignment> = {},
): StudentAssignment {
  return {
    id,
    title: `งาน ${id}`,
    description: 'โจทย์',
    module: null,
    module_title: null,
    max_score: '10.00',
    due_at: null,
    late_policy: 'accept_late',
    is_published: true,
    attachments: [],
    my_submission: null,
    is_past_due: false,
    submit_block: null,
    would_be_late: false,
    ...overrides,
  }
}

export function makeSubmission(overrides: Partial<MySubmission> = {}): MySubmission {
  return {
    id: 900,
    status: 'submitted',
    submitted_at: '2026-11-26T14:30:00Z',
    is_late: false,
    note: '',
    files: [makeAttachment(901, 'calculate_gpa.py')],
    score: null,
    feedback: '',
    graded_at: null,
    ...overrides,
  }
}

/** ไฟล์ปลอมขนาดที่ต้องการ (ไม่ต้องสร้างเนื้อไฟล์จริง — ตั้ง size ทับ) */
export function makeFile(name: string, size = 1024): File {
  const file = new File(['x'], name)
  Object.defineProperty(file, 'size', { value: size })
  return file
}
