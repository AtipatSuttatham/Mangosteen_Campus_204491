/**
 * ข้อความธรรมดาที่ใส่ `โค้ด` ได้ (ขั้น 6.17 — ผู้ใช้เลือก 2026-12-29) — ใช้กับตัวเลือก / คู่ของแบบทดสอบ
 *
 * ทำไมไม่ใช้ Markdown ทั้งชุด: ตัวเลือกวิชาเขียนโปรแกรมมีเครื่องหมายที่ Markdown แปลงเอง เช่น 2 * 3 * 4 หรือ __init__
 * จึงรับแค่ `...` อย่างเดียว ที่เหลือแสดงตามที่พิมพ์ (ขบ1)
 * ช่องว่างในโค้ดแสดงครบทุกช่อง (pre-wrap) — ข้อที่ถามผลลัพธ์มักต่างกันแค่ช่องว่าง
 * พื้น bg-track (เข้มกว่า bg-canvas ของ Markdown) เพราะตัวเลือกที่เลือกอยู่มีพื้น bg-canvas — ใช้สีเดียวกันแล้วกรอบโค้ดหาย
 */
import { codeSegments } from './inlineCodeText'

export function InlineCode({ text }: { text: string }) {
  return codeSegments(text).map((segment, index) =>
    segment.code ? (
      <code
        key={index}
        className="rounded-md bg-track box-decoration-clone px-1.5 py-px text-[0.92em] whitespace-pre-wrap"
      >
        {segment.text}
      </code>
    ) : (
      segment.text
    ),
  )
}
