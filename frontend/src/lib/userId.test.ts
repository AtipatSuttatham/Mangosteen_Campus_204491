import { describe, expect, it } from 'vitest'
import { parseUserId } from './userId'

describe('parseUserId', () => {
  it('เก็บเลข 0 ข้างหน้าไว้ (ไม่แปลงเป็นตัวเลข)', () => {
    expect(parseUserId('012345')).toBe('012345')
  })

  it.each([null, undefined, '', 't0001', 'T-0001', '../1', 'A'.repeat(21)])(
    'รูปแบบผิด (%s) → undefined',
    (value) => {
      expect(parseUserId(value)).toBeUndefined()
    },
  )
})
