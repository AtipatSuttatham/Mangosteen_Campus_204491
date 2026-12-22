/**
 * ฟังก์ชันแสดงวันที่และเวลา — รูปแบบเดียวทั้งระบบ: "25 ก.ค. 2569 23:59"
 *
 * - ปี พ.ศ. + ชื่อเดือนย่อภาษาไทย + นาฬิกา 24 ชั่วโมง
 * - แสดงเป็น "เวลาประเทศไทย" เสมอ ไม่ว่าเครื่องผู้ใช้ตั้งเขตเวลาไหน
 *   (backend เก็บเวลาเป็น UTC — ตาม docs/database.md §1)
 * - ทุกหน้าจอต้องแสดงวันที่ผ่านฟังก์ชันนี้ ห้ามจัดรูปแบบเอง
 */

/** เขตเวลาที่ใช้แสดงผลทั้งระบบ */
export const DISPLAY_TIME_ZONE = 'Asia/Bangkok'

/** ตัวจัดรูปแบบวันที่ภาษาไทย ปฏิทินพุทธศักราช (สร้างครั้งเดียวแล้วใช้ซ้ำ) */
const formatter = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: DISPLAY_TIME_ZONE,
})

/**
 * แปลงวันที่เป็นข้อความรูปแบบ "วัน เดือนย่อ ปีพ.ศ. ชั่วโมง:นาที"
 * @param value วันที่ (Date หรือข้อความรูปแบบ ISO ที่ได้จาก API เช่น "2026-07-25T16:59:00Z")
 */
export function formatDateTime(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value

  // แยกเป็นชิ้น (วัน/เดือน/ปี/ชั่วโมง/นาที) แล้วประกอบเอง เพื่อคุมรูปแบบให้คงที่
  // ไม่ขึ้นกับรุ่นของเบราว์เซอร์ (บางรุ่นอาจแทรกคำหรือเครื่องหมายเพิ่ม)
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((part) => [part.type, part.value]),
  ) as Partial<Record<Intl.DateTimeFormatPartTypes, string>>

  return `${parts.day} ${parts.month} ${parts.year} ${parts.hour}:${parts.minute}`
}

/** วัน + เดือนย่อแยกชิ้น เช่น { day: "27", month: "พ.ย." } — บล็อกวันที่กำหนดส่งหน้าแถวงาน (ขั้น 6.4) */
export function formatDayMonth(value: string): { day: string; month: string } {
  const [day = '', month = ''] = formatDateTime(value).split(' ')
  return { day, month }
}

/** เวลาอย่างเดียว เช่น "23:59" (เวลาประเทศไทย) */
export function formatTime(value: string): string {
  return formatDateTime(value).split(' ')[3] ?? ''
}

/** ตัวจัดรูปแบบวันที่แบบเต็ม (มีชื่อวัน + ชื่อเดือนเต็ม) — ใช้กับ formatLongDate */
const longDateFormatter = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: DISPLAY_TIME_ZONE,
})

/**
 * แปลงวันที่เป็นข้อความแบบเต็ม เช่น "วันอาทิตย์ที่ 11 ตุลาคม 2569" (ไม่มีเวลา)
 * ใช้ในหัวหน้าแรกหลังเข้าสู่ระบบ (wireframe "หน้าแรกหลังเข้าสู่ระบบ") — ยึดวันตามเวลาประเทศไทย
 * @param value วันที่ (Date หรือข้อความรูปแบบ ISO)
 */
export function formatLongDate(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value

  // ประกอบจากชิ้นเอง (เหตุผลเดียวกับ formatDateTime) — ชื่อวันจากเบราว์เซอร์มีคำว่า "วัน" นำหน้าแล้ว
  const parts = Object.fromEntries(
    longDateFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  ) as Partial<Record<Intl.DateTimeFormatPartTypes, string>>

  return `${parts.weekday}ที่ ${parts.day} ${parts.month} ${parts.year}`
}

/**
 * ชื่อวันในสัปดาห์ เช่น "วันศุกร์" (ตามเวลาประเทศไทย) — กล่องกำหนดส่งของหน้าส่งงาน ("วันศุกร์ เวลา 23:59" — ขั้น 6.5 ข)
 * @param value วันที่ (Date หรือข้อความรูปแบบ ISO)
 */
export function formatWeekday(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value
  return longDateFormatter.formatToParts(date).find((part) => part.type === 'weekday')?.value ?? ''
}

// ---------- ช่องกรอกวันเวลาแบบแยกช่อง พ.ศ. (ขั้น 5.5 ก1 — ผู้ใช้เลือกแบบ คต1) ----------

/**
 * วันเวลา 1 ค่าแยกเป็นชิ้นตาม "เวลาประเทศไทย" — ปีเป็น พ.ศ. ; เดือน 1–12
 * ใช้กับ DateTimeField (components/ui) ที่ให้ผู้สอนเลือกวัน / เดือน / ปี พ.ศ. / ชั่วโมง / นาที แยกช่อง
 * (ไม่ใช้ช่อง datetime-local ของเบราว์เซอร์ เพราะใช้ปี ค.ศ. ตามเครื่อง — พิมพ์ 2569 แล้วได้ปีผิดไป 543 ปี)
 */
export type ThaiDateParts = { day: number; month: number; year: number; hour: number; minute: number }

/** ประเทศไทยไม่มีเวลาออมแสง → ห่างจาก UTC คงที่ 7 ชั่วโมง (คำนวณเองได้ ไม่ต้องพึ่งข้อมูลเขตเวลาของเบราว์เซอร์) */
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000
/** พ.ศ. = ค.ศ. + 543 */
export const BUDDHIST_YEAR_OFFSET = 543

/** แยกวันเวลาแบบ ISO (จาก API) เป็นชิ้นตามเวลาประเทศไทย */
export function toThaiDateParts(value: string | Date): ThaiDateParts {
  const date = typeof value === 'string' ? new Date(value) : value
  const shifted = new Date(date.getTime() + BANGKOK_OFFSET_MS)
  return {
    day: shifted.getUTCDate(),
    month: shifted.getUTCMonth() + 1,
    year: shifted.getUTCFullYear() + BUDDHIST_YEAR_OFFSET,
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  }
}

/**
 * ประกอบชิ้นเวลาประเทศไทยกลับเป็นข้อความ ISO (UTC) สำหรับส่ง API
 * วันที่ไม่มีจริง (เช่น 31 ก.พ.) → null (ผู้เรียกแสดงข้อความ error)
 */
export function fromThaiDateParts(parts: ThaiDateParts): string | null {
  const year = parts.year - BUDDHIST_YEAR_OFFSET
  const utc = Date.UTC(year, parts.month - 1, parts.day, parts.hour, parts.minute) - BANGKOK_OFFSET_MS
  // Date.UTC เลื่อนวันที่เกินไปเดือนถัดไปเอง (31 ก.พ. → 3 มี.ค.) → ตรวจว่ากลับมาได้ชิ้นเดิมไหม
  const check = toThaiDateParts(new Date(utc))
  if (check.day !== parts.day || check.month !== parts.month || check.year !== parts.year) return null
  return new Date(utc).toISOString()
}
