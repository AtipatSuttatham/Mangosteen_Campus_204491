/**
 * ติดตาม "ข้อที่กำลังดู" + พาไปที่ข้อ — ใช้ร่วมกันในหน้าทำแบบทดสอบ (ขั้น 5.6 ข) และหน้าผลการทำ (ขั้น 5.7 ก)
 * ทั้ง 2 หน้าเรียงทุกข้อในหน้าเดียว มีรายการข้อ (ปุ่มเลข) + แถบล่างบนมือถือ [ข้อก่อนหน้า] [ข้อถัดไป]
 *
 * - headingRefs: ref ของหัวข้อ "ข้อ N" แต่ละข้อ (ส่งให้คอมโพเนนต์ของข้อ)
 * - headerRef: แถบหัวที่ติดบนจอ — ข้อที่กำลังดู = ข้อสุดท้ายที่ขอบบนเลื่อนขึ้นมาถึงใต้แถบหัว (+80px)
 *   เลื่อนถึงท้ายหน้าแล้ว = ข้อสุดท้าย (ข้อท้าย ๆ ที่สั้นเลื่อนขึ้นไปไม่ถึงเส้น)
 * - scrollTo(index): เลื่อนไปที่ข้อ + โฟกัสหัวข้อ (โปรแกรมอ่านหน้าจออ่านต่อจากข้อนั้น)
 *   รอรอบถัดไป (setTimeout 0): ถ้ามีหน้าต่างที่เพิ่งสั่งปิด หน้าต่างจะคืนโฟกัสให้ปุ่มที่เปิดมันตอนปิด —
 *   ถ้าโฟกัสหัวข้อทันที จะถูกดึงกลับไป
 */
import { createRef, useEffect, useMemo, useRef, useState, type RefObject } from 'react'

export function useQuestionScroll(count: number) {
  const headingRefs = useMemo<RefObject<HTMLHeadingElement | null>[]>(
    () => Array.from({ length: count }, () => createRef<HTMLHeadingElement>()),
    [count],
  )
  const headerRef = useRef<HTMLElement>(null)
  const [current, setCurrent] = useState(0)

  useEffect(() => {
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const line = (headerRef.current?.getBoundingClientRect().bottom ?? 0) + 80
        const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
        let index = 0
        headingRefs.forEach((ref, i) => {
          const section = ref.current?.closest('section')
          if (section && section.getBoundingClientRect().top <= line) index = i
        })
        setCurrent(atBottom ? headingRefs.length - 1 : index)
      })
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [headingRefs])

  const scrollTo = (index: number) => {
    setCurrent(index)
    window.setTimeout(() => {
      const heading = headingRefs[index]?.current
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      heading?.closest('section')?.scrollIntoView?.({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
      heading?.focus({ preventScroll: true })
    }, 0)
  }

  return { headingRefs, headerRef, current, scrollTo }
}
