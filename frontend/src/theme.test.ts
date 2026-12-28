/**
 * ตรวจสีในธีม (index.css) ว่ายังมองเห็นได้ตามเกณฑ์การเข้าถึง
 *
 * ขอบช่องกรอก (--color-field) ต้องต่างจากพื้นอย่างน้อย 3:1 (WCAG 1.4.11 ระดับ AA)
 * ไม่เช่นนั้นคนสายตาไม่ดีหรือใช้จอกลางแดดจะมองไม่เห็นว่าช่องอยู่ตรงไหน
 * ที่มา: docs/decisions/block-6.md (งบ1) — สีเดิม #cdbfc8 ได้แค่ 1.77:1
 */
import { describe, expect, it } from 'vitest'
import css from './index.css?raw'

/** อ่านรหัสสีจากธีมตามชื่อ เช่น color('field') → '#917c8b' */
function color(name: string): string {
  const found = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6});`, 'i'))
  if (!found?.[1]) throw new Error(`ไม่พบสี --color-${name} ใน index.css`)
  return found[1]
}

/** ความสว่างสัมพัทธ์ตามสูตรของ WCAG */
function luminance(hex: string): number {
  const channel = (start: number) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/** อัตราส่วนความต่างสี (1 = สีเดียวกัน, 21 = ดำบนขาว) */
function contrast(first: string, second: string): number {
  const a = luminance(first)
  const b = luminance(second)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

describe('สีในธีม', () => {
  it.each(['surface', 'canvas-soft', 'canvas'])('ขอบช่องกรอกต่างจากพื้น %s อย่างน้อย 3:1', (background) => {
    expect(contrast(color('field'), color(background))).toBeGreaterThanOrEqual(3)
  })

  it.each(['keyword', 'string', 'number', 'name', 'comment'])(
    'สีโค้ด %s อ่านออกบนพื้นทั้งสองแบบ (ตัวอักษรต้องต่างจากพื้นอย่างน้อย 4.5:1 — WCAG 1.4.3)',
    (part) => {
      expect(contrast(color(`code-${part}`), color('canvas'))).toBeGreaterThanOrEqual(4.5)
      expect(contrast(color(`code-${part}-dark`), color('brand-hover'))).toBeGreaterThanOrEqual(4.5)
    },
  )
})
