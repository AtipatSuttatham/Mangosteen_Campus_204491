/** test ของลายกลีบเลี้ยง — กันกติกาเรื่องการเลื่อนหน้าหายไป (jsdom ไม่จัดวางหน้าจอ จึงตรวจได้แค่ว่ามี class) */
import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { CalyxPattern } from './CalyxPattern'

it('ลายพื้นหลังไม่เป็นหลักยึดตำแหน่งเลื่อนของ Chrome — เนื้อหายาวขึ้นแล้วหน้าไม่เลื่อนตาม (ขั้น 6.15)', () => {
  const { container } = render(<CalyxPattern size={100} strokeWidth={1} className="text-brand" />)
  expect(container.firstElementChild).toHaveClass('[overflow-anchor:none]', 'text-brand')
})
