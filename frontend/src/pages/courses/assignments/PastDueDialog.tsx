/**
 * หน้าต่างยืนยันเมื่อกำหนดส่งผ่านไปแล้ว (UC-11 — ขั้น 6.4) — ใช้ในหน้าสร้าง / แก้งาน และปุ่มเผยแพร่ในแท็บงาน
 * ตั้งเวลาย้อนหลังได้ (บันทึกงานที่สั่งไปแล้ว) จึงแค่เตือน ; บอกผลตามนโยบายส่งช้าที่เลือกไว้
 * ปุ่มยืนยันเป็นสีม่วง ไม่ใช่แดง — แก้ภายหลังได้
 */
import { useTranslation } from 'react-i18next'
import type { LatePolicy } from '../../../api/assignments'
import { ConfirmDialog } from '../../../components/ui'
import { formatDateTime } from '../../../lib/datetime'

export function PastDueDialog({
  dueAt,
  latePolicy,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  dueAt: string
  latePolicy: LatePolicy
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  return (
    <ConfirmDialog
      tone="primary"
      title={t('assignments.pastTitle')}
      description={[
        t('assignments.pastBody', { date: formatDateTime(dueAt) }),
        latePolicy === 'accept_late' ? t('assignments.pastAcceptLate') : t('assignments.pastClosed'),
      ]}
      confirmLabel={confirmLabel}
      cancelLabel={t('assignments.pastBack')}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}
