/**
 * แยกข้อความที่มี `โค้ด` เป็นท่อน ๆ (ขั้น 6.17) — ใช้โดย InlineCode.tsx และจุดที่แสดงได้แค่ตัวอักษรธรรมดา
 */

/** `...` ที่มีข้อความข้างในและอยู่ในบรรทัดเดียว — ` ตัวเดียวที่ไม่มีคู่ถือเป็นตัวอักษรธรรมดา */
const INLINE_CODE = /`([^`\n]+)`/g

export type CodeSegment = { code: boolean; text: string }

export function codeSegments(text: string): CodeSegment[] {
  // split ด้วย regex ที่มีวงเล็บ: ตำแหน่งคี่ = ข้อความใน `...`
  return text
    .split(INLINE_CODE)
    .map((part, index) => ({ code: index % 2 === 1, text: part }))
    .filter((segment) => segment.text !== '')
}

/**
 * ข้อความที่เอา ` ออกแล้ว — สำหรับที่ที่จัดหน้าตาไม่ได้: ช่องเลือกของข้อจับคู่ (<option>), ชื่อปุ่ม, คำอธิบายรูป
 * ใช้เพื่อแสดงเท่านั้น ห้ามใช้เป็นค่าคำตอบ (ค่าที่ส่งให้ backend ต้องตรงกับที่ผู้สอนบันทึก)
 */
export function withoutCodeMarks(text: string): string {
  return text.replace(INLINE_CODE, '$1')
}
