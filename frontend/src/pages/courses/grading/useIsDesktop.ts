/**
 * จอกว้างตั้งแต่ 1024px ไหม (จุดเดียวกับ sidebar / ตาราง ↔ การ์ด — CLAUDE.md "รายการแบ่งหน้า") — ขั้น 6.6 ข
 *
 * หน้าตรวจต่างกันตามขนาดจอมากกว่าแค่ CSS (board C6Grading vs C6GradingMobile):
 * - จอใหญ่: รายชื่อ + งานของคนที่เลือกอยู่ข้างกัน → เปิดแท็บ "งานที่ส่ง" แล้วเลือกคนแรกที่รอตรวจให้เลย
 * - มือถือ: รายชื่อกับหน้าตรวจเป็นคนละหน้า ; ปุ่ม "บันทึกและไปคนถัดไป" อยู่ในแถบล่างจอคู่กับช่องคะแนน
 *   และปุ่มรองเขียนว่า "บันทึกโดยยังไม่ไปคนถัดไป"
 * ใช้ค่านี้เลือกว่าปุ่มไหนอยู่ตรงไหน (มีปุ่มละ 1 อันเสมอ — ไม่ซ่อนอันซ้ำด้วย CSS ให้โปรแกรมอ่านหน้าจอสับสน)
 * เบราว์เซอร์ที่ไม่มี matchMedia (เช่น jsdom ใน test) = มือถือ
 */
import { useEffect, useState } from 'react'

const DESKTOP_QUERY = '(min-width: 1024px)'

function matches(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches
}

export function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(matches)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(DESKTOP_QUERY)
    const handleChange = (event: MediaQueryListEvent) => setDesktop(event.matches)
    query.addEventListener('change', handleChange)
    return () => query.removeEventListener('change', handleChange)
  }, [])
  return desktop
}
