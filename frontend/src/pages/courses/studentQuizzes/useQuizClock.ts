/**
 * นาฬิกานับถอยหลังของหน้าทำแบบทดสอบ (ขั้น 5.6 ข)
 *
 * ทำไมไม่ใช้นาฬิกาเครื่องตรง ๆ: นาฬิกาเครื่องผู้เรียนอาจเร็ว / ช้า — backend ส่ง `server_now` มาพร้อม `due_at`
 * หน้าเว็บจำ "ผลต่างระหว่างนาฬิกาเซิร์ฟเวอร์กับนาฬิกาเครื่อง" ตอนได้ข้อมูล แล้วใช้ผลต่างนั้นตลอด
 * → เวลาที่เหลือตรงกับที่ backend ใช้ตัดสิน (เวลาจริงบังคับที่ backend เสมอ — หน้าเว็บแค่แสดง)
 *
 * - อัปเดตทุก 1 วินาที (เฉพาะเมื่อมีกำหนดส่ง) ; ไม่มีกำหนด (due_at = null) = null
 * - แท็บถูกพักไว้แล้วกลับมา: setInterval อาจช้า แต่คำนวณจากเวลาจริงทุกครั้ง ค่าจึงไม่เพี้ยน
 */
import { useEffect, useState } from 'react'

/**
 * @param dueAt     เวลาที่ต้องส่ง (ISO) ; null = ไม่มีกำหนด
 * @param serverNow เวลาเซิร์ฟเวอร์ตอนตอบ (ISO)
 * @param receivedAt เวลาเครื่อง (ms) ตอนได้ข้อมูลนั้น — `dataUpdatedAt` ของ useQuery
 * @returns มิลลิวินาทีที่เหลือ (ไม่ติดลบ) ; ไม่มีกำหนด = null
 */
export function useQuizClock(dueAt: string | null, serverNow: string, receivedAt: number): number | null {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!dueAt) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [dueAt])

  if (!dueAt) return null
  // ผลต่าง = นาฬิกาเซิร์ฟเวอร์ − นาฬิกาเครื่อง (ณ ตอนได้ข้อมูล)
  const offset = Date.parse(serverNow) - receivedAt
  return Math.max(0, Date.parse(dueAt) - (now + offset))
}
