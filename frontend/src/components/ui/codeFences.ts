/**
 * จัดบล็อกโค้ดที่พิมพ์ติดกับ ``` ให้ถูกรูปแบบก่อนส่งให้ Markdown แสดง (ขั้น 6.16) — ใช้ใน Markdown.tsx ที่เดียว
 *
 *   ```print("ล้างแก้ว")          ```
 *   print("เสิร์ฟ")```      →     print("ล้างแก้ว")
 *                                 print("เสิร์ฟ")
 *                                 ```
 *
 * ทำไม: ตามมาตรฐาน Markdown ข้อความหลัง ``` เปิดคือ "ชื่อภาษา" ซึ่งไม่แสดง และ ``` ปิดต้องอยู่บรรทัดของตัวเอง
 * ผู้สอนที่พิมพ์ติดกันจึงเสียโค้ดบรรทัดแรกไปเงียบ ๆ ผู้เรียนเห็นโจทย์ไม่ครบและตอบผิดได้
 * แก้ตอนแสดง ไม่แก้ข้อความที่บันทึก — โจทย์ที่ถูกล็อกแล้ว (มีคนเริ่มทำ) จึงแสดงถูกด้วยโดยไม่ต้องแก้โจทย์
 *
 * ข้อความที่เขียนถูกตามมาตรฐานอยู่แล้วต้องได้ผลเหมือนเดิม
 */

/** บรรทัดเปิดบล็อก: เยื้องไม่เกิน 3 ช่อง + ``` + ข้อความที่ไม่มี ` (มี ` = โค้ดในบรรทัดเดียว ```a``` ซึ่งแสดงถูกอยู่แล้ว) */
const OPENING = /^( {0,3})(`{3,})([^`]*)$/
/** ชื่อภาษา = คำเดียว เช่น python, c++, objective-c — นอกนั้น (มีวงเล็บ เว้นวรรค = ฯลฯ) ถือเป็นโค้ด */
const LANGUAGE = /^[A-Za-z][\w+#.-]*$/

export function normalizeCodeFences(text: string): string {
  if (!text.includes('```')) return text
  const lines = text.split(/\r?\n/)
  const result: string[] = []
  /** บล็อกที่เปิดอยู่ (null = อยู่นอกบล็อก) */
  let open: { indent: string; ticks: string; glued: boolean } | null = null

  for (const [index, line] of lines.entries()) {
    if (open === null) {
      const match = OPENING.exec(line)
      if (!match) {
        result.push(line)
        continue
      }
      const [, indent = '', ticks = '', rest = ''] = match
      const glued = rest.trim() !== '' && !LANGUAGE.test(rest.trim())
      open = { indent, ticks, glued }
      if (glued) result.push(indent + ticks, indent + rest)
      else result.push(line)
      continue
    }

    const { indent, ticks, glued } = open
    if (isClosing(line, ticks)) {
      result.push(line)
      open = null
      continue
    }
    // ``` ปิดที่ติดท้ายโค้ด: นับเป็นปิดเมื่อเปิดแบบติดกันมาแล้ว หรือไม่มีบรรทัดปิดที่ถูกต้องเหลืออยู่
    // (มีบรรทัดปิดที่ถูกต้อง = ผู้เขียนตั้งใจให้ ``` ท้ายบรรทัดนี้เป็นส่วนหนึ่งของโค้ด)
    const code = line.trimEnd().replace(/`+$/, '')
    const trailing = line.trimEnd().length - code.length
    if (
      trailing >= ticks.length &&
      (glued || !lines.slice(index + 1).some((later) => isClosing(later, ticks)))
    ) {
      result.push(code, indent + ticks)
      open = null
      continue
    }
    result.push(line)
  }
  return result.join('\n')
}

/** บรรทัดปิดบล็อกตามมาตรฐาน: มีแต่ ` อย่างน้อยเท่ากับตอนเปิด */
function isClosing(line: string, ticks: string): boolean {
  const closing = /^ {0,3}(`{3,})\s*$/.exec(line)?.[1]
  return closing !== undefined && closing.length >= ticks.length
}
