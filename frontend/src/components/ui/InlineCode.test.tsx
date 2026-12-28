/** test ข้อความที่ใส่ `โค้ด` ได้ (ขั้น 6.17) */
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { InlineCode } from './InlineCode'
import { withoutCodeMarks } from './inlineCodeText'

describe('InlineCode', () => {
  it('`...` เป็นโค้ด ช่องว่างครบ ไม่มี ` หลงเหลือ ; ข้อความรอบข้างคงเดิม', () => {
    const { container } = render(<InlineCode text="ได้ `ขนมปัง  25` และ `x`" />)
    expect([...container.querySelectorAll('code')].map((code) => code.textContent)).toEqual([
      'ขนมปัง  25',
      'x',
    ])
    expect(container.querySelector('code')).toHaveClass('whitespace-pre-wrap')
    expect(container.textContent).toBe('ได้ ขนมปัง  25 และ x')
  })

  it.each(['2 * 3 * 4', '__init__', '# หัวข้อ', 'มี ` ตัวเดียว', '``', '<b>x</b>'])(
    'ไม่ใช่ Markdown — "%s" แสดงตามที่พิมพ์',
    (text) => {
      const { container } = render(<InlineCode text={text} />)
      expect(container.textContent).toBe(text)
      expect(container.querySelector('code, b, em, strong')).toBeNull()
    },
  )
})

it('withoutCodeMarks: เอา ` ที่ครอบโค้ดออก ` ที่ไม่มีคู่คงไว้', () => {
  expect(withoutCodeMarks('`int` หรือ `str`')).toBe('int หรือ str')
  expect(withoutCodeMarks('a ` b')).toBe('a ` b')
})
