/** ปุ่มในแท็บเนื้อหา (เลื่อน / เผยแพร่ / ลบ — ขั้น 4.5) — กติกากลางอยู่ใน useTabActions.ts */
import { useTranslation } from 'react-i18next'
import { refreshModules } from '../courseCache'
import { useTabActions } from '../useTabActions'

export function useContentActions() {
  const { t } = useTranslation()
  return useTabActions({
    refresh: refreshModules,
    failedText: (reason) => t('content.actionFailed', { reason }),
  })
}

/** สิ่งที่การ์ดหน่วย / แถวเนื้อหาได้รับจาก ContentTab */
export type ContentActions = ReturnType<typeof useContentActions>
