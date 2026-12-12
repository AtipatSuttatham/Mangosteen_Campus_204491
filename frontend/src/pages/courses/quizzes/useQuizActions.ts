/**
 * กติกากลางของปุ่มในแท็บแบบทดสอบ (ขั้น 5.5 ก1) — แบบเดียวกับ content/useContentActions.ts
 *
 * - ล็อกปุ่มร่วมกัน (running): ระหว่างรอผลของปุ่มใด ปุ่มทุกแถวกดไม่ได้ (ปุ่มใช้ aria-disabled — กติกาโฟกัส กภ1)
 * - ทำเสร็จ (สำเร็จหรือไม่) → โหลดรายการแบบทดสอบใหม่เสมอ ให้จอตรงกับข้อมูลจริง
 * - ไม่สำเร็จ → แถบแดงใต้หัวรายวิชา ; ปุ่มในหน้าต่างยืนยัน (ลบ) → ข้อความในหน้าต่าง
 *
 * แยกจาก useContentActions เพราะล้างแคชคนละชุด (refreshQuizzes แทน refreshModules) — ถ้ามีแท็บที่ 3
 * ใช้กติกาเดียวกันอีก ค่อยรวมเป็นตัวกลางที่รับฟังก์ชันล้างแคช
 */
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { refreshQuizzes } from '../courseCache'
import { apiMessage, type ConfirmStep } from '../settings/useSettingsActions'
import { useCoursePage } from '../useCoursePage'

export function useQuizActions() {
  const { t } = useTranslation()
  const { course, notify } = useCoursePage()
  const queryClient = useQueryClient()
  const [running, setRunning] = useState(false)

  /** เริ่มงาน 1 อย่าง: ล็อกปุ่ม + ล้างแถบข้อความเดิม → ทำงาน → โหลดรายการใหม่ → ปลดล็อก */
  async function guarded<T>(task: () => Promise<T>): Promise<T> {
    setRunning(true)
    notify(null)
    try {
      return await task()
    } finally {
      await refreshQuizzes(queryClient, course.id)
      setRunning(false)
    }
  }

  /** ปุ่มที่ทำทันที (เผยแพร่ / ยกเลิกเผยแพร่) — ไม่สำเร็จขึ้นแถบแดง ; สำเร็จไม่ขึ้นแถบ (ป้ายในแถวเปลี่ยนให้เห็นแล้ว) */
  function runNow(task: () => Promise<unknown>) {
    return guarded(async () => {
      try {
        await task()
      } catch (caught) {
        notify({ tone: 'bad', text: t('quizzes.actionFailed', { reason: apiMessage(caught) }) })
      }
    })
  }

  /** ปุ่มยืนยันในหน้าต่าง (ลบ) — สำเร็จ: ปิดหน้าต่าง + แถบเขียว คืน true ; ไม่สำเร็จ: ข้อความในหน้าต่าง */
  function runInDialog(dialog: ConfirmStep, task: () => Promise<unknown>, successText: string) {
    return guarded(async () => {
      dialog.setError(undefined)
      try {
        await task()
        dialog.close()
        notify({ tone: 'ok', text: successText })
        return true
      } catch (caught) {
        dialog.setError(apiMessage(caught))
        return false
      }
    })
  }

  return { running, runNow, runInDialog }
}
