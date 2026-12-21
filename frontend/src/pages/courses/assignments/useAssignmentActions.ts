/** ปุ่มในแท็บงาน (เผยแพร่ / ยกเลิก / ลบ — ขั้น 6.4) — กติกากลางอยู่ใน useTabActions.ts */
import { useTranslation } from 'react-i18next'
import { refreshAssignments } from '../courseCache'
import { useTabActions } from '../useTabActions'

export function useAssignmentActions() {
  const { t } = useTranslation()
  return useTabActions({
    refresh: refreshAssignments,
    failedText: (reason) => t('assignments.actionFailed', { reason }),
  })
}
