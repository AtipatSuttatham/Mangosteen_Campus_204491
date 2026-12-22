/**
 * test ของฟังก์ชันแสดงวันที่ formatDateTime, formatLongDate และ formatWeekday
 */
import { describe, expect, it } from 'vitest'
import {
  formatDateTime,
  formatDayMonth,
  formatLongDate,
  formatTime,
  formatWeekday,
  fromThaiDateParts,
  toThaiDateParts,
} from './datetime'

// 25 ก.ค. 2026 เวลา 16:59 UTC = 23:59 เวลาไทย (UTC+7)
const SAMPLE_UTC = '2026-07-25T16:59:00Z'

describe('formatDateTime', () => {
  it('แสดงปี พ.ศ. เดือนย่อภาษาไทย และเวลาไทย', () => {
    expect(formatDateTime(SAMPLE_UTC)).toBe('25 ก.ค. 2569 23:59')
  })

  it('รับค่าเป็น Date ได้เหมือนข้อความ ISO', () => {
    expect(formatDateTime(new Date(SAMPLE_UTC))).toBe('25 ก.ค. 2569 23:59')
  })

  it('เวลาข้ามวันตามเวลาไทย: 18:30 UTC = 01:30 ของวันถัดไปในไทย', () => {
    expect(formatDateTime('2026-07-25T18:30:00Z')).toBe('26 ก.ค. 2569 01:30')
  })

  it('ชั่วโมง/นาทีหลักเดียวเติม 0 ข้างหน้า และวันหลักเดียวไม่เติม 0', () => {
    // 01:05 UTC = 08:05 เวลาไทย
    expect(formatDateTime('2026-01-02T01:05:00Z')).toBe('2 ม.ค. 2569 08:05')
  })

  it('ข้ามปี: 31 ธ.ค. 2026 20:00 UTC = 1 ม.ค. 2570 03:00 เวลาไทย', () => {
    expect(formatDateTime('2026-12-31T20:00:00Z')).toBe('1 ม.ค. 2570 03:00')
  })
})

it('formatDayMonth / formatTime: ชิ้นส่วนของวันที่ในบล็อกกำหนดส่ง ตามเวลาไทย', () => {
  expect(formatDayMonth(SAMPLE_UTC)).toEqual({ day: '25', month: 'ก.ค.' })
  expect(formatTime(SAMPLE_UTC)).toBe('23:59')
})

describe('formatLongDate', () => {
  it('แสดงชื่อวัน วันที่ ชื่อเดือนเต็ม และปี พ.ศ. ตามแบบใน wireframe', () => {
    // 11 ต.ค. 2026 10:00 เวลาไทย
    expect(formatLongDate('2026-10-11T03:00:00Z')).toBe('วันอาทิตย์ที่ 11 ตุลาคม 2569')
  })

  it('ยึดวันตามเวลาไทย: 17:30 UTC วันเสาร์ = 00:30 วันอาทิตย์ในไทย', () => {
    expect(formatLongDate(new Date('2026-10-10T17:30:00Z'))).toBe('วันอาทิตย์ที่ 11 ตุลาคม 2569')
  })
})

describe('formatWeekday', () => {
  it('ชื่อวันตามเวลาไทย: 16:59 UTC วันเสาร์ 25 ก.ค. = 23:59 วันเสาร์ ; 17:30 UTC = 00:30 วันอาทิตย์', () => {
    expect(formatWeekday(SAMPLE_UTC)).toBe('วันเสาร์')
    expect(formatWeekday('2026-07-25T17:30:00Z')).toBe('วันอาทิตย์')
  })
})

// ช่องวันเวลาแบบแยกช่อง พ.ศ. (ขั้น 5.5 ก1 แบบ คต1): ชิ้นที่ผู้สอนเลือกเป็นเวลาประเทศไทย ส่ง API เป็น UTC
describe('toThaiDateParts / fromThaiDateParts', () => {
  it('แยกเวลา UTC เป็นเวลาประเทศไทย ปี พ.ศ.', () => {
    // 16:59 UTC = 23:59 เวลาไทย
    expect(toThaiDateParts('2026-07-25T16:59:00Z')).toEqual({
      day: 25,
      month: 7,
      year: 2569,
      hour: 23,
      minute: 59,
    })
  })

  it('ข้ามวันตามเวลาไทย (20:00 UTC = 03:00 วันถัดไป)', () => {
    expect(toThaiDateParts('2026-11-30T20:00:00Z')).toMatchObject({ day: 1, month: 12, hour: 3 })
  })

  it('ประกอบกลับเป็น ISO (UTC) — ปี พ.ศ. 2569 = ค.ศ. 2026', () => {
    expect(fromThaiDateParts({ day: 23, month: 11, year: 2569, hour: 9, minute: 0 })).toBe(
      '2026-11-23T02:00:00.000Z',
    )
  })

  it('วันที่ไม่มีจริง (31 ก.พ.) ได้ null', () => {
    expect(fromThaiDateParts({ day: 31, month: 2, year: 2570, hour: 0, minute: 0 })).toBeNull()
  })
})
