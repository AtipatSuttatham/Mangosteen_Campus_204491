/**
 * เปิดหน้าใหม่แล้วเริ่มที่บนสุด (ขั้น 5.11) — วางครั้งเดียวที่ route นอกสุดใน router.tsx ไม่แสดงอะไรบนจอ
 *
 * ทำไมต้องมี: เว็บแบบ SPA เปลี่ยนแค่เนื้อหา เบราว์เซอร์จึงค้างตำแหน่งเลื่อนของหน้าก่อนไว้
 * (เคยพบ: กดแบบทดสอบท้ายบทแล้วไปโผล่ล่างสุดของหน้าใหม่ / หน้าทำแบบทดสอบเปิดมากลางข้อ 1)
 *
 * เลื่อนเฉพาะเมื่อ "ที่อยู่หน้า" (pathname) เปลี่ยน — เปลี่ยนตัวกรอง / เลขหน้าใน ?… ไม่เลื่อน และไม่เลื่อนเมื่อ:
 * - ย้อนกลับ / ไปข้างหน้า (POP): เบราว์เซอร์พากลับตำแหน่งเดิมให้เอง
 * - แทนที่อยู่เดิม (REPLACE): ยังเป็นหน้าเดิมในสายตาผู้ใช้ เช่น แก้รหัสวิชาแล้วที่อยู่เปลี่ยน ต้องเห็นป้าย
 *   "บันทึกแล้ว" ตรงที่กด ; ยกเว้นเข้า / ออกหน้าเข้าสู่ระบบ ซึ่งใช้ REPLACE แต่เป็นหน้าใหม่จริง
 *
 * ทำไมไม่ใช้ <ScrollRestoration /> ของ React Router: ตัวนั้นเลื่อนขึ้นบนทุกครั้งที่ ?… เปลี่ยนด้วย
 * ต้องใส่ preventScrollReset ทุกจุดที่มีตัวกรอง — ลืมจุดเดียวหน้าจะกระโดด
 */
import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

const LOGIN_PATH = '/login'

export function ScrollToTop() {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()
  const previous = useRef(pathname)

  // useLayoutEffect: เลื่อนก่อนวาดหน้าใหม่ (ไม่เห็นหน้ากระโดด) และก่อน effect ของหน้าที่ย้ายโฟกัสเอง
  useLayoutEffect(() => {
    const from = previous.current
    previous.current = pathname
    if (from === pathname || navigationType === 'POP') return
    if (navigationType === 'REPLACE' && from !== LOGIN_PATH && pathname !== LOGIN_PATH) return
    window.scrollTo({ top: 0 })
  }, [pathname, navigationType])

  return null
}
