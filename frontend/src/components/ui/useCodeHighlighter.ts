/**
 * โหลดตัวลงสีโค้ด (rehype-highlight) เมื่อต้องใช้ — ใช้ใน Markdown.tsx ที่เดียว (ขั้น 6.18)
 *
 * ทำไมไม่ import ตรง ๆ: Markdown อยู่ในไฟล์หลักที่ทุกหน้าโหลด และ rehype-highlight พกกติกาของกว่า 30 ภาษามาด้วยเสมอ
 * (ตัดออกด้วย option languages ไม่ได้ — โค้ดข้างในอ้างชุดภาษาทั้งชุด) หน้าเข้าสู่ระบบจึงจะโหลดช้าลงโดยไม่ได้ใช้
 * แยกเป็นไฟล์ของตัวเอง แล้วโหลดครั้งแรกที่เจอบล็อกโค้ดที่ระบุภาษา ; ระหว่างรอโค้ดแสดงเป็นสีเดียว อ่านได้ทันที
 *
 * โหลดไม่สำเร็จ (เน็ตหลุด / ไฟล์รุ่นเก่าหลัง deploy) → คงเป็นสีเดียว ไม่แจ้ง error และไม่โหลดหน้าใหม่แบบ lazyPage
 * เพราะสีเป็นแค่ตัวช่วยอ่าน — ผู้เรียนที่กำลังทำแบบทดสอบต้องไม่ถูกรีเฟรชหน้าเพราะเรื่องนี้
 */
import { useEffect, useState } from 'react'

type Highlighter = (typeof import('rehype-highlight'))['default']

/** ตัวลงสีที่โหลดแล้ว — จำไว้ให้ข้อความถัดไปลงสีได้ตั้งแต่ครั้งแรกที่แสดง ไม่กระพริบ */
let loaded: Highlighter | null = null

/** บรรทัดเปิดบล็อกที่ระบุภาษา เช่น ```python (ไม่ระบุ = ไม่ลงสี เพราะให้เดาภาษาเองอาจลงสีผิด) ; รวมบล็อกในรายการ / คำพูดอ้างอิง */
const FENCE_WITH_LANGUAGE = /^[ \t>*+\-\d.)]*(`{3,}|~{3,})[ \t]*[A-Za-z]/m

/** ตัวลงสี หรือ null ถ้าข้อความนี้ไม่ต้องลงสี / ยังโหลดไม่เสร็จ */
export function useCodeHighlighter(text: string): Highlighter | null {
  const needed = FENCE_WITH_LANGUAGE.test(text)
  // ห่อด้วยฟังก์ชัน เพราะ useState / setState ที่ได้รับฟังก์ชันจะเรียกฟังก์ชันนั้นแทนการเก็บไว้
  const [highlighter, setHighlighter] = useState<Highlighter | null>(() => loaded)

  useEffect(() => {
    if (!needed || highlighter) return
    let active = true
    import('rehype-highlight').then(
      (module) => {
        loaded = module.default
        if (active) setHighlighter(() => module.default)
      },
      () => {}, // โหลดไม่ได้ → แสดงสีเดียวต่อไป (เหตุผลที่หัวไฟล์)
    )
    return () => {
      active = false
    }
  }, [needed, highlighter])

  return needed ? highlighter : null
}
