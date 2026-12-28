/** test การจัดบล็อกโค้ดที่พิมพ์ติดกับ ``` (ขั้น 6.16) */
import { describe, expect, it } from 'vitest'
import { normalizeCodeFences } from './codeFences'

describe('พิมพ์ติดกับ ``` → จัดให้โค้ดแสดงครบ', () => {
  it.each([
    [
      'ติดทั้งเปิดและปิด',
      'โจทย์\n```print("ก")\nprint("ข")```\nท้าย',
      'โจทย์\n```\nprint("ก")\nprint("ข")\n```\nท้าย',
    ],
    ['ติดเฉพาะเปิด', '```x = 5\nprint(x)\n```', '```\nx = 5\nprint(x)\n```'],
    ['ติดเฉพาะปิด', '```python\nprint(1)```\nท้าย', '```python\nprint(1)\n```\nท้าย'],
    ['ขึ้นบรรทัดแบบ Windows', '```print(1)\r\nprint(2)```', '```\nprint(1)\nprint(2)\n```'],
    ['หลายบล็อก', '```a = 1\nb```\nคั่น\n```c = 2\nd```', '```\na = 1\nb\n```\nคั่น\n```\nc = 2\nd\n```'],
  ])('%s', (_name, input, expected) => {
    expect(normalizeCodeFences(input)).toBe(expected)
  })
})

describe('เขียนถูกอยู่แล้ว → ไม่เปลี่ยน', () => {
  it.each([
    ['ไม่มีโค้ด', 'ข้อความ `print` ธรรมดา'],
    ['บล็อกปกติ', '```\nprint(1)\n```'],
    ['มีชื่อภาษา', '```python\nprint(1)\n```'],
    ['โค้ดบรรทัดเดียว', '```print(1)```'],
    ['``` ท้ายบรรทัดในบล็อกที่ปิดถูกต้อง', '```\nเขียน a```\nต่อ\n```'],
    ['บล็อก 4 ขีดครอบ 3 ขีด', '````\n```x = 1\n```\n````'],
  ])('%s', (_name, input) => {
    expect(normalizeCodeFences(input)).toBe(input)
  })
})
