/** ปุ่มในแท็บแบบทดสอบ (เผยแพร่ / ยกเลิก / ลบ — ขั้น 5.5 ก1) — กติกากลางอยู่ใน useTabActions.ts */
import { useTranslation } from 'react-i18next'
import { refreshQuizzes } from '../courseCache'
import { useTabActions } from '../useTabActions'

export function useQuizActions() {
  const { t } = useTranslation()
  return useTabActions({
    refresh: refreshQuizzes,
    failedText: (reason) => t('quizzes.actionFailed', { reason }),
  })
}
