/**
 * หน้าต่างยืนยันส่งช้า (ขั้น 6.5 ข — board C6LateConfirm) — เปิดเมื่อกดส่งตอนเลยกำหนดแล้ว (งานที่รับส่งช้า)
 *
 *   ส่งครั้งแรก:               "ส่งงานแบบส่งช้า?"      [ยังไม่ส่ง]        [ส่งงาน (ส่งช้า)]
 *   ส่งใหม่ (เดิมส่งตรงเวลา):   "ส่งงานใหม่แบบส่งช้า?"  [เก็บงานเดิมไว้]  [ส่งใหม่ (ส่งช้า)]   ← ตาม board
 *   ส่งใหม่ (เดิมก็ส่งช้าอยู่):  "ส่งงานใหม่?"          [เก็บงานเดิมไว้]  [ส่งใหม่]
 *
 * ปุ่มยืนยันสีม่วง ไม่ใช่แดง (ส่งช้าไม่ใช่การกระทำที่ทำลายข้อมูล — แบบหน้าต่างกำหนดส่งย้อนหลังของผู้สอน)
 * ConfirmDialog โฟกัสปุ่มยกเลิกก่อน (ขั้น 2.6) — กด Enter โดยไม่ตั้งใจจะไม่ส่งช้า
 */
import { useTranslation } from 'react-i18next'
import type { StudentAssignment } from '../../../api/studentAssignments'
import { ConfirmDialog } from '../../../components/ui'
import { formatDateTime } from '../../../lib/datetime'

export function LateSubmitDialog({
  assignment,
  onConfirm,
  onCancel,
}: {
  assignment: StudentAssignment
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const submission = assignment.my_submission

  if (!submission) {
    return (
      <ConfirmDialog
        tone="primary"
        title={t('studentAssignments.lateFirstTitle')}
        description={[
          assignment.due_at
            ? t('studentAssignments.lateFirstBody', { date: formatDateTime(assignment.due_at) })
            : t('studentAssignments.lateFirstBodyNoDate'),
        ]}
        confirmLabel={t('studentAssignments.submitLate')}
        cancelLabel={t('studentAssignments.notYet')}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    )
  }
  const date = formatDateTime(submission.submitted_at)
  return (
    <ConfirmDialog
      tone="primary"
      title={submission.is_late ? t('studentAssignments.againTitle') : t('studentAssignments.lateAgainTitle')}
      description={[
        submission.is_late
          ? t('studentAssignments.againStillLateBody', { date })
          : t('studentAssignments.lateAgainBody', { date }),
      ]}
      confirmLabel={
        submission.is_late ? t('studentAssignments.submitAgain') : t('studentAssignments.submitAgainLate')
      }
      cancelLabel={t('studentAssignments.keepOld')}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}
