/**
 * ช่องเลือกวันเวลาแบบแยกช่อง ปี พ.ศ. (ขั้น 5.5 ก1 — ผู้ใช้เลือกแบบ คต1 ; ใช้ครั้งแรกกับ "เปิดให้ทำตั้งแต่ / ปิดรับคำตอบ"
 * ในแท็บตั้งค่าแบบทดสอบ ; ก้อน 6 ใช้กับกำหนดส่งงานได้)
 *
 *   เปิดให้ทำตั้งแต่
 *   [วัน ⌄] [เดือน ⌄] [ปี พ.ศ. ⌄]   [ชม. ⌄] : [นาที ⌄]   ล้าง
 *   เว้นว่าง = เปิดทันทีที่เผยแพร่                         ← hint (error แสดงแทนที่ตำแหน่งเดียวกัน)
 *
 * ทำไมไม่ใช้ <input type="datetime-local"> ของเบราว์เซอร์: ช่องนั้นใช้ปี ค.ศ. และหน้าตาตามเครื่อง —
 * ผู้สอนที่คุ้นกับ พ.ศ. พิมพ์ 2569 แล้วได้ปีผิดไป 543 ปี (คต1) ; ช่องแยกใช้ Select ที่มีอยู่แล้ว ไม่ต้องเพิ่มไลบรารี
 *
 * - เวลาที่เลือก = เวลาประเทศไทยเสมอ (แปลงเป็น UTC ด้วย lib/datetime.ts) ไม่ขึ้นกับเขตเวลาของเครื่อง
 * - ไม่ควบคุมจากภายนอก (uncontrolled): รับ defaultValue ตอนสร้าง ; จะล้างค่าเป็นของใหม่ให้เปลี่ยน key
 *   (ระหว่างเลือกยังไม่ครบ ค่ายังไม่ใช่วันเวลา จึงต้องเก็บชิ้นที่เลือกไว้ในช่องเอง)
 * - onChange ได้ { value, problem }: เลือกครบ = ISO ; ว่างทุกช่อง = null ; ครบไม่หมด = problem 'incomplete' ;
 *   วันที่ไม่มีจริง (31 ก.พ.) = problem 'invalid' — ผู้ใช้ช่องนี้แสดง error ตอนกดบันทึก
 * - ปีให้เลือก: ปีก่อนหน้า 1 ปี ถึงอีก 5 ปีข้างหน้า (+ ปีของค่าเดิมถ้าอยู่นอกช่วง)
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fromThaiDateParts, toThaiDateParts, type ThaiDateParts } from '../../lib/datetime'
import { Select } from './Select'

/** ผลของช่อง: ค่าที่ส่ง API ได้ + ปัญหา (ถ้ามี) */
export type DateTimeFieldResult = { value: string | null; problem: 'incomplete' | 'invalid' | null }

type DateTimeFieldProps = {
  label: string
  /** ค่าเริ่มต้น (ISO จาก API) ; null = ว่าง */
  defaultValue: string | null
  onChange: (result: DateTimeFieldResult) => void
  /** คำแนะนำใต้ช่อง (ซ่อนเมื่อมี error) */
  hint?: string
  error?: string
  disabled?: boolean
}

/** ชิ้นที่ผู้ใช้เลือกอยู่ — null = ยังไม่เลือกช่องนั้น */
type Draft = { [K in keyof ThaiDateParts]: number | null }

const EMPTY: Draft = { day: null, month: null, year: null, hour: null, minute: null }
const KEYS = Object.keys(EMPTY) as (keyof ThaiDateParts)[]

/** เลข 2 หลัก (ชั่วโมง / นาที) เช่น 09 */
const twoDigits = (value: number) => String(value).padStart(2, '0')
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index)

/** ผลจากชิ้นที่เลือก */
function resultOf(draft: Draft): DateTimeFieldResult {
  const filled = KEYS.filter((key) => draft[key] !== null)
  if (filled.length === 0) return { value: null, problem: null }
  if (filled.length < KEYS.length) return { value: null, problem: 'incomplete' }
  const value = fromThaiDateParts(draft as ThaiDateParts)
  return value === null ? { value: null, problem: 'invalid' } : { value, problem: null }
}

/** ช่องเลือกวันเวลา (วัน / เดือน / ปี พ.ศ. / ชั่วโมง / นาที) */
export function DateTimeField({
  label,
  defaultValue,
  onChange,
  hint,
  error,
  disabled = false,
}: DateTimeFieldProps) {
  const { t } = useTranslation()
  const labelId = useId()
  const messageId = useId()
  const [draft, setDraft] = useState<Draft>(() => (defaultValue ? toThaiDateParts(defaultValue) : EMPTY))

  const thisYear = toThaiDateParts(new Date()).year
  const years = range(thisYear - 1, thisYear + 5)
  if (draft.year !== null && !years.includes(draft.year)) years.push(draft.year)
  years.sort((a, b) => a - b)

  const update = (next: Draft) => {
    setDraft(next)
    onChange(resultOf(next))
  }
  const choose = (key: keyof ThaiDateParts) => (event: React.ChangeEvent<HTMLSelectElement>) =>
    update({ ...draft, [key]: event.target.value === '' ? null : Number(event.target.value) })

  const hasValue = KEYS.some((key) => draft[key] !== null)
  const message = error ?? hint
  const common = { disabled, 'aria-describedby': message ? messageId : undefined, 'aria-invalid': !!error }

  return (
    // fieldset + legend: โปรแกรมอ่านหน้าจออ่านชื่อกลุ่ม ("เปิดให้ทำตั้งแต่") คู่กับชื่อของแต่ละช่อง ("วัน")
    <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0" aria-labelledby={labelId}>
      <legend id={labelId} className="mb-1.5 p-0 text-[15px] font-semibold">
        {label}
      </legend>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {/* กลุ่มวันที่ขึ้นบรรทัดใหม่ได้ (flex-wrap): จอ 320px ในการ์ดเหลือที่ ~230px แต่ 3 ช่องรวม 294px
            ย่อช่องไม่ได้เพราะต้องเหลือที่ให้ตัวอักษร + ลูกศร 36px → ช่อง "ปี" ลงบรรทัดถัดไปแทนการถูกตัด
            (พบตอนทดสอบใน Chrome ขั้น 5.5 ก1 ; จอ 390px ขึ้นไปยังอยู่บรรทัดเดียว) */}
        <div className="flex flex-wrap gap-2">
          <Select
            className="w-[78px]"
            aria-label={t('dateField.day')}
            value={draft.day ?? ''}
            onChange={choose('day')}
            {...common}
          >
            <option value="">{t('dateField.day')}</option>
            {range(1, 31).map((day) => (
              <option key={day} value={day}>
                {day}
              </option>
            ))}
          </Select>
          <Select
            className="w-[100px]"
            aria-label={t('dateField.month')}
            value={draft.month ?? ''}
            onChange={choose('month')}
            {...common}
          >
            <option value="">{t('dateField.month')}</option>
            {range(1, 12).map((month) => (
              <option key={month} value={month}>
                {t(`dateField.month${month}` as 'dateField.month1')}
              </option>
            ))}
          </Select>
          <Select
            className="w-[100px]"
            aria-label={t('dateField.year')}
            value={draft.year ?? ''}
            onChange={choose('year')}
            {...common}
          >
            <option value="">{t('dateField.yearShort')}</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-center gap-1.5">
          <Select
            className="w-[78px]"
            aria-label={t('dateField.hour')}
            value={draft.hour ?? ''}
            onChange={choose('hour')}
            {...common}
          >
            <option value="">{t('dateField.hourShort')}</option>
            {range(0, 23).map((hour) => (
              <option key={hour} value={hour}>
                {twoDigits(hour)}
              </option>
            ))}
          </Select>
          <span aria-hidden="true" className="font-semibold text-ink-muted">
            :
          </span>
          <Select
            className="w-[78px]"
            aria-label={t('dateField.minute')}
            value={draft.minute ?? ''}
            onChange={choose('minute')}
            {...common}
          >
            <option value="">{t('dateField.minuteShort')}</option>
            {range(0, 59).map((minute) => (
              <option key={minute} value={minute}>
                {twoDigits(minute)}
              </option>
            ))}
          </Select>
          {hasValue && !disabled && (
            <button
              type="button"
              onClick={() => update(EMPTY)}
              aria-label={t('dateField.clearLabel', { name: label })}
              className={
                'ml-1 h-10 cursor-pointer rounded-control border-0 bg-transparent px-2 text-[14.5px] font-semibold ' +
                'text-brand hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
              }
            >
              {t('dateField.clear')}
            </button>
          )}
        </div>
      </div>
      {message && (
        <p
          id={messageId}
          className={`m-0 text-[13.5px] leading-[1.55] ${error ? 'text-danger' : 'text-ink-muted'}`}
        >
          {message}
        </p>
      )}
    </fieldset>
  )
}
