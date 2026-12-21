/**
 * กติกากลางของปุ่มในแท็บของหน้ารายวิชา (รวมจาก useContentActions / useQuizActions ในขั้น 6.4 เมื่อมีแท็บที่ 3)
 *
 * - ล็อกปุ่มร่วมกัน (running): ระหว่างรอผลของปุ่มใด ปุ่มทุกแถวกดไม่ได้ (ปุ่มใช้ aria-disabled — กติกาโฟกัส กภ1)
 *   กันกดซ้อนกันจนสถานะบนจอสับสน
 * - ทำเสร็จ (สำเร็จหรือไม่) → โหลดรายการใหม่เสมอ ให้จอตรงกับข้อมูลจริง
 * - ไม่สำเร็จ → แถบแดงใต้หัวรายวิชา ; ปุ่มในหน้าต่างยืนยัน → ข้อความในหน้าต่าง
 *
 * แต่ละแท็บมี hook ของตัวเองที่บอกแค่ 2 อย่างที่ต่างกัน: ล้างแคชชุดไหน + ข้อความเมื่อไม่สำเร็จ
 */
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { apiMessage, type ConfirmStep } from './settings/useSettingsActions'
import { useCoursePage } from './useCoursePage'

export function useTabActions({
  refresh,
  failedText,
}: {
  /** โหลดรายการของแท็บนี้ใหม่ (ฟังก์ชันจาก courseCache.ts) */
  refresh: (queryClient: QueryClient, courseId: string) => Promise<void>
  /** ข้อความแถบแดง จากเหตุผลที่แปลแล้ว */
  failedText: (reason: string) => string
}) {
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
      await refresh(queryClient, course.id)
      setRunning(false)
    }
  }

  /** ปุ่มที่ทำทันที (เลื่อน / เผยแพร่) — ไม่สำเร็จขึ้นแถบแดง ; สำเร็จไม่ขึ้นแถบ (เห็นผลในแถวแล้ว) */
  function runNow(task: () => Promise<unknown>) {
    return guarded(async () => {
      try {
        await task()
      } catch (caught) {
        notify({ tone: 'bad', text: failedText(apiMessage(caught)) })
      }
    })
  }

  /**
   * ปุ่มยืนยันในหน้าต่าง (ลบ) — สำเร็จ: ปิดหน้าต่าง + แถบเขียว ; ไม่สำเร็จ: ข้อความในหน้าต่าง
   * คืนค่า true เมื่อสำเร็จ (หลังโหลดรายการใหม่แล้ว) — ผู้เรียกใช้ย้ายโฟกัส เพราะแถวที่ลบหายไปแล้ว
   */
  function runInDialog(
    dialog: ConfirmStep,
    task: () => Promise<unknown>,
    successText: string,
  ): Promise<boolean> {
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
