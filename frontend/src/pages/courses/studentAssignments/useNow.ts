/**
 * เวลาปัจจุบัน (มิลลิวินาที) ที่อัปเดตเองทุก ๆ ช่วง — ให้ป้าย "เหลืออีก 40 นาที" ในแท็บงาน / หน้าส่งงาน
 * เปลี่ยนตามเวลาโดยไม่ต้องรีเฟรชหน้า (ขั้น 6.5 ข)
 *
 * ใช้แสดงอย่างเดียว — ส่งได้ไหมใช้ค่าจากเซิร์ฟเวอร์เสมอ (ดู studentAssignmentLabels.ts)
 * ค่าเริ่มต้น 1 นาที = หน่วยเล็กสุดที่ป้ายแสดง
 */
import { useEffect, useState } from 'react'

export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(timer)
  }, [intervalMs])
  return now
}
