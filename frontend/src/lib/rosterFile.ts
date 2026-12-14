/**
 * อ่านไฟล์รายชื่อในหน้าเว็บ — หน้าต่างเพิ่มผู้เรียน (ขั้น 3.6)
 *
 *   readRosterFile(file)   ไฟล์ .xlsx / .csv / .txt → รายการรหัสนักศึกษาหรืออีเมล
 *   findIdentifiers(rows)  ตารางข้อความ → หาคอลัมน์ที่ใช้ แล้วดึงรายการออกมา
 *   rosterSampleCsv(kind)  ไฟล์ตัวอย่างให้ผู้สอนดาวน์โหลด — แบบรหัสนักศึกษา / แบบอีเมล (ขั้น 5.9 ข)
 *   excelShortened(list)   รายการที่ Excel ย่อเป็นเลขวิทยาศาสตร์ (เช่น 6.9E+08) — ขั้น 5.9 ค
 *
 * ไฟล์ไม่ถูกส่งขึ้น server — ส่งเฉพาะรายการที่ดึงได้ตอนผู้สอนกดตรวจรายการ
 *
 * กฎหาคอลัมน์ (ผู้ใช้ยืนยันแล้ว — CLAUDE.md "การตัดสินใจก้อน 3"):
 *   1. หาแถวหัวตารางใน 10 แถวแรก (เหนือตารางอาจมีแถวชื่อเอกสาร) ; ชื่อคอลัมน์ไม่สนตัวพิมพ์
 *   2. มีทั้งรหัสและอีเมล → ใช้รหัส ; แถวที่ช่องรหัสว่าง → ใช้อีเมลของแถวนั้น
 *   3. ไม่มีหัวตาราง + มีข้อมูลคอลัมน์เดียว → ใช้คอลัมน์นั้น
 *   4. ระบุไม่ได้ → แจ้งผู้ใช้ ไม่เดาเอง
 *
 * ตัวอ่าน Excel โหลดเฉพาะตอนเลือกไฟล์ .xlsx (คนที่ไม่ได้ใช้ไม่ต้องโหลด)
 */
import { MAX_IDENTIFIERS } from '../api/enrollments'
import { excelText, toCsv, unwrapExcelText } from './csvFiles'

/** ขนาดไฟล์สูงสุด (เท่ากับการนำเข้า CSV ของก้อน 2) */
export const MAX_ROSTER_FILE_BYTES = 1024 * 1024

/** จำนวนแถวแรกที่หาหัวตาราง */
const HEADER_SEARCH_ROWS = 10

/** ชื่อหัวคอลัมน์ที่รู้จัก (ตัวพิมพ์เล็ก) — รวมหัวตารางของไฟล์นำเข้าบัญชี */
// หัวตารางของไฟล์ตัวอย่าง (rosterSampleCsv) อยู่ในรายการที่รู้จักด้วยเสมอ — ไฟล์ตัวอย่างจึงอ่านได้แน่นอน
const ID_SAMPLE_HEADER = 'รหัสนักศึกษา'
const EMAIL_SAMPLE_HEADER = 'อีเมล'
const ID_HEADERS = [ID_SAMPLE_HEADER, 'รหัสนักศึกษา/พนักงาน', 'รหัส', 'student_or_staff_id']
const EMAIL_HEADERS = [EMAIL_SAMPLE_HEADER, 'email']

/** สาเหตุที่อ่านไฟล์ไม่ได้ (หน้าจอแปลเป็นข้อความจาก th.ts) */
export type RosterFileProblem =
  'wrong_type' | 'old_excel' | 'too_large' | 'unreadable' | 'empty' | 'no_column' | 'too_many'

/** อ่านไฟล์ไม่ได้ — total = จำนวนรายการที่พบ (เฉพาะ too_many) */
export class RosterFileError extends Error {
  readonly problem: RosterFileProblem
  readonly total: number

  constructor(problem: RosterFileProblem, total = 0) {
    super(problem)
    this.name = 'RosterFileError'
    this.problem = problem
    this.total = total
  }
}

/** ผลการอ่านไฟล์ — sheet มีเฉพาะไฟล์ Excel ; column = null เมื่อไม่มีหัวตาราง */
export type RosterFile = {
  name: string
  identifiers: string[]
  sheet: string | null
  column: string | null
}

const normalize = (value: string) => value.trim().toLowerCase()

/** ค่าในช่อง: ตัดช่องว่าง + ลอกรูปแบบ ="…" ของไฟล์ตัวอย่างออก (คอ2) */
const cellValue = (value: string | undefined) => unwrapExcelText((value ?? '').trim()).trim()

/**
 * รหัสที่ Excel ย่อเป็นเลขวิทยาศาสตร์ เช่น 6.9E+08 (คอ1 — ขั้น 5.9 ค)
 * เกิดเมื่อเซลล์ถูกตั้งรูปแบบเป็น "วิทยาศาสตร์" แล้วบันทึก / คัดลอก → เลขจริงหายแล้ว ระบบกู้คืนไม่ได้
 * ต้องมีเครื่องหมาย + / − หลัง E เสมอ (แบบที่ Excel แสดง) → รหัสจริงอย่าง 12E3 ไม่ถูกเข้าใจผิด
 * แก้รูปแบบนี้ต้องแก้ EXCEL_NUMBER ใน backend/accounts/models.py ด้วย
 */
const EXCEL_NUMBER = /^\d+(?:[.,]\d+)?[eE][+-]\d+$/

/** รายการที่หน้าตาเหมือนตัวเลขที่ Excel ย่อแล้ว — หน้าเพิ่มผู้เรียนบอกผู้สอนแทนที่จะขึ้นว่า "ไม่พบผู้ใช้" */
export function excelShortened(identifiers: string[]): string[] {
  return identifiers.filter((value) => EXCEL_NUMBER.test(value))
}

/** ตารางข้อความ → รายการที่ใช้ + ชื่อคอลัมน์ที่อ่าน */
export function findIdentifiers(rows: string[][]): { identifiers: string[]; column: string | null } {
  for (const [index, row] of rows.slice(0, HEADER_SEARCH_ROWS).entries()) {
    const headers = row.map(normalize)
    const idColumn = headers.findIndex((header) => ID_HEADERS.includes(header))
    const emailColumn = headers.findIndex((header) => EMAIL_HEADERS.includes(header))
    if (idColumn < 0 && emailColumn < 0) continue

    const identifiers = rows
      .slice(index + 1)
      .map((cells) => cellValue(cells[idColumn]) || cellValue(cells[emailColumn]))
      .filter(Boolean)
    return { identifiers, column: (row[idColumn >= 0 ? idColumn : emailColumn] ?? '').trim() }
  }

  // ไม่มีหัวตาราง: ใช้ได้เฉพาะเมื่อทุกแถวมีข้อมูลอย่างมาก 1 ช่อง
  const filled = rows.map((cells) => cells.map(cellValue).filter(Boolean))
  if (filled.some((cells) => cells.length > 1)) throw new RosterFileError('no_column')
  return { identifiers: filled.flat(), column: null }
}

/** แยกไฟล์ข้อความเป็นตาราง: คั่นด้วย , ; หรือ tab ; ช่องครอบด้วย " ได้ ("" = " 1 ตัว) */
export function parseDelimited(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[index + 1] === '"') {
        cell += '"'
        index += 1
      } else quoted = false
    } else if (char === '"' && cell === '') {
      quoted = true
    } else if (char === ',' || char === ';' || char === '\t') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      rows.push([...row, cell.replace(/\r$/, '')])
      row = []
      cell = ''
    } else {
      cell += char
    }
  }
  if (cell || row.length > 0) rows.push([...row, cell.replace(/\r$/, '')])
  return rows
}

/**
 * ถอดรหัสไฟล์ข้อความ: ไฟล์ "Unicode Text" ของ Excel (UTF-16 มี BOM) ดูจาก 2 byte แรก ;
 * นอกนั้นลอง UTF-8 ก่อน ถ้าไม่ใช่ใช้ TIS-620 / cp874 (Excel ไทย) เหมือนการนำเข้า CSV
 */
export function decodeText(bytes: ArrayBuffer): string {
  const [first, second] = new Uint8Array(bytes)
  if (first === 0xff && second === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (first === 0xfe && second === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-874').decode(bytes)
  }
}

/** อ่านชีตแรกของไฟล์ Excel */
async function readExcel(file: File): Promise<{ rows: string[][]; sheet: string }> {
  const { default: readXlsxFile } = await import('read-excel-file/browser')
  const [first] = await readXlsxFile(file)
  if (!first) throw new RosterFileError('empty')
  return {
    sheet: first.sheet,
    // ค่าในช่องเป็นได้หลายชนิด (รหัสที่เก็บเป็นตัวเลข ฯลฯ) → แปลงเป็นข้อความ ; ช่องว่าง = ''
    rows: first.data.map((cells) => cells.map((cell) => (cell === null ? '' : String(cell)))),
  }
}

/** อ่านไฟล์รายชื่อ ; อ่านไม่ได้ทุกกรณีโยน RosterFileError */
export async function readRosterFile(file: File): Promise<RosterFile> {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (extension === 'xls') throw new RosterFileError('old_excel')
  if (!['xlsx', 'csv', 'txt'].includes(extension)) throw new RosterFileError('wrong_type')
  if (file.size > MAX_ROSTER_FILE_BYTES) throw new RosterFileError('too_large')

  let rows: string[][]
  let sheet: string | null = null
  try {
    if (extension === 'xlsx') {
      ;({ rows, sheet } = await readExcel(file))
    } else {
      rows = parseDelimited(decodeText(await file.arrayBuffer()))
    }
  } catch {
    throw new RosterFileError('unreadable')
  }

  const { identifiers, column } = findIdentifiers(rows)
  if (identifiers.length === 0) throw new RosterFileError('empty')
  if (identifiers.length > MAX_IDENTIFIERS) {
    throw new RosterFileError('too_many', identifiers.length)
  }
  return { name: file.name, identifiers, sheet, column }
}

/** ชนิดของไฟล์ตัวอย่าง: รายการรหัสนักศึกษา หรือรายการอีเมล */
export type RosterSampleKind = 'id' | 'email'

/**
 * ไฟล์ตัวอย่างรายชื่อ (ขั้น 5.9 ข — ผู้ใช้ขอ 2 แบบ: รหัส / อีเมล) — CSV คอลัมน์เดียว หัวตาราง + ข้อมูลสมมติ 3 แถว
 * หัวตารางใช้ ID_SAMPLE_HEADER / EMAIL_SAMPLE_HEADER ซึ่งอยู่ใน ID_HEADERS / EMAIL_HEADERS ของไฟล์นี้
 * (ไฟล์ตัวอย่างจึงอ่านด้วย readRosterFile ได้เสมอ — test ตรวจโดยอ่านย้อนกลับ)
 * รหัสเขียนด้วย excelText() → เปิดใน Excel เห็นเลขเต็ม ไม่ย่อเป็น 6.9E+08 (คอ2 — ขั้น 5.9 ค)
 * ข้อมูลในไฟล์เป็นเนื้อหาของไฟล์ ไม่ใช่ข้อความบนหน้าจอ จึงไม่อยู่ใน th.ts (แบบเดียวกับ sampleCsv ของก้อน 2)
 */
export function rosterSampleCsv(kind: RosterSampleKind): string {
  if (kind === 'id') {
    return toCsv([
      [ID_SAMPLE_HEADER],
      ...['690000001', '690000002', '690000003'].map((id) => [excelText(id)]),
    ])
  }
  return toCsv([
    [EMAIL_SAMPLE_HEADER],
    ['s690000001@example.com'],
    ['s690000002@example.com'],
    ['s690000003@example.com'],
  ])
}
