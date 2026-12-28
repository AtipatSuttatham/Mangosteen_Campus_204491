/**
 * ตัวเลือก "ถ้าเลยกำหนดส่ง" ในหน้าสร้าง / แก้งาน (.ropt ใน board "สร้างงาน" — ขั้น 6.4)
 * แสดงเฉพาะเมื่อเริ่มกรอกกำหนดส่งแล้ว (AssignmentForm.tsx)
 * ไม่มีค่าเริ่มต้น เพราะมีผลว่าผู้เรียนส่งได้หรือไม่ได้ (block-6.md) — แต่ละตัวเลือกจึงบอกผลไว้ในการ์ด
 */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { LatePolicy } from '../../../api/assignments'

type LatePolicyFieldProps = {
  value: LatePolicy | ''
  disabled: boolean
  error?: string
  onChange: (value: LatePolicy) => void
}

export function LatePolicyField({ value, disabled, error, onChange }: LatePolicyFieldProps) {
  const { t } = useTranslation()
  const id = useId()
  const options: { value: LatePolicy; title: string; body: string }[] = [
    { value: 'accept_late', title: t('assignments.acceptLate'), body: t('assignments.acceptLateBody') },
    {
      value: 'closed_after_due',
      title: t('assignments.closeAfterDue'),
      body: t('assignments.closeAfterDueBody'),
    },
  ]
  return (
    <fieldset
      aria-describedby={error ? `${id}-error` : undefined}
      className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
    >
      <legend className="mb-1.5 p-0 text-[15px] font-semibold">{t('assignments.lateLegend')}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className={
            'flex items-start gap-3 rounded-[10px] border px-3.5 py-3 has-focus-visible:outline-2 ' +
            'has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ' +
            (disabled ? 'cursor-not-allowed text-ink-muted ' : 'cursor-pointer ') +
            (value === option.value
              ? 'border-brand bg-canvas inset-ring-1 inset-ring-brand'
              : error
                ? 'border-danger bg-surface'
                : 'border-field bg-surface')
          }
        >
          <input
            type="radio"
            name={id}
            checked={value === option.value}
            disabled={disabled}
            onChange={() => onChange(option.value)}
            aria-label={option.title}
            aria-describedby={`${id}-${option.value}`}
            className="m-0 mt-[3px] size-[18px] shrink-0 accent-brand focus-visible:outline-none"
          />
          <span>
            <b className="block text-[15px] font-semibold">{option.title}</b>
            <span id={`${id}-${option.value}`} className="block text-[13.5px] leading-[1.5] text-ink-muted">
              {option.body}
            </span>
          </span>
        </label>
      ))}
      {error && (
        <p id={`${id}-error`} role="alert" className="m-0 text-[14.5px] leading-[1.55] text-danger">
          {error}
        </p>
      )}
    </fieldset>
  )
}
