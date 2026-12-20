import { describe, expect, it } from 'vitest'
import { parseCourseId } from './courseId'

describe('parseCourseId', () => {
  it.each(['204111-1-2569', '012345-3-2500', 'CS101-2-2700'])('รูปแบบถูก (%s) → คงเดิมทุกตัว', (value) => {
    expect(parseCourseId(value)).toBe(value)
  })

  it.each([
    null,
    undefined,
    '',
    '5', // เลข id แบบเดิมก่อนขั้น PK.3
    '204111',
    'cs101-1-2569',
    'CS-101-1-2569',
    '204111-4-2569',
    '204111-1-2026',
    '204111-1-2701',
  ])('รูปแบบผิด (%s) → undefined', (value) => {
    expect(parseCourseId(value)).toBeUndefined()
  })
})
