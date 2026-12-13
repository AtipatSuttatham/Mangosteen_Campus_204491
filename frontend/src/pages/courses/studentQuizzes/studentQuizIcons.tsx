/**
 * ไอคอนของหน้าแบบทดสอบฝั่งผู้เรียน (รูปทรงจาก board แถวก้อน 5 ใน design canvas — ขั้น 5.6 ก)
 * ตกแต่งอย่างเดียว (aria-hidden ผ่าน LineIcon) — ความหมายอยู่ในข้อความข้าง ๆ เสมอ
 */
import { LineIcon, LockIcon } from '../icons'
import { PublishedIcon, QuizIcon } from '../quizzes/quizIcons'
import type { QuizFlag } from './studentQuizLabels'

/** นาฬิกาจับเวลา: ป้าย "กำลังทำ" / "ส่งอัตโนมัติเมื่อหมดเวลา" */
export function ClockIcon() {
  return (
    <LineIcon size={15} strokeWidth={2}>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2M10 2h4" />
    </LineIcon>
  )
}

/** ดาว: ป้าย "ครั้งที่นับ" (ครั้งที่ได้คะแนนสูงสุด) */
export function StarIcon() {
  return (
    <LineIcon size={15} strokeWidth={2}>
      <path d="M12 3.5l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.4l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" />
    </LineIcon>
  )
}

/** ไอคอนของป้ายท้ายแถว (ชนิดมาจาก quizFlag()) */
export function FlagIcon({ icon }: { icon: QuizFlag['icon'] }) {
  if (icon === 'check') return <PublishedIcon />
  if (icon === 'clock') return <ClockIcon />
  if (icon === 'lock') return <LockIcon />
  return null
}

/**
 * ช่องสี่เหลี่ยมหน้าแถว (.qtile ใน board): เคยทำแล้ว = พื้นม่วงทึบ ; ยังไม่ทำ = พื้นจาง ;
 * ยังไม่เปิด = พื้นจาง + แม่กุญแจ — ให้เห็นจากสีว่าชุดไหนทำไปแล้วโดยไม่ต้องอ่านป้าย
 */
export function StudentQuizTile({
  filled,
  locked = false,
  large = false,
}: {
  filled: boolean
  locked?: boolean
  large?: boolean
}) {
  return (
    <span
      aria-hidden="true"
      className={
        'flex shrink-0 items-center justify-center rounded-[12px] ' +
        (large ? 'size-[52px] lg:size-14 ' : 'size-[46px] ') +
        (filled && !locked ? 'bg-brand text-surface' : 'bg-canvas text-brand')
      }
    >
      {locked ? (
        <LineIcon size={22} strokeWidth={1.8}>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </LineIcon>
      ) : (
        <QuizIcon />
      )}
    </span>
  )
}

/** ☰ ปุ่มเปิดรายการข้อ (แถบบนของหน้าทำ / หน้าผล บนมือถือ) */
export function MenuIcon() {
  return (
    <LineIcon strokeWidth={1.8}>
      <path d="M4 7h16M4 12h16M4 17h10" />
    </LineIcon>
  )
}

/** ✕ ป้าย "ผิด" ในหน้าผล */
export function WrongIcon() {
  return (
    <LineIcon size={15} strokeWidth={2.2}>
      <path d="M7 7l10 10M17 7L7 17" />
    </LineIcon>
  )
}

/** ◐ ป้าย "ถูกบางส่วน" ในหน้าผล (วงกลมทึบครึ่งเดียว) */
export function PartialIcon() {
  return (
    <LineIcon size={15} strokeWidth={2}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
    </LineIcon>
  )
}

/** ✕ ปิดแถบเตือนเวลา / แผ่นรายการข้อ (หน้าทำ / หน้าผล) */
export function CloseIcon() {
  return (
    <LineIcon size={20}>
      <path d="M6 6l12 12M18 6L6 18" />
    </LineIcon>
  )
}
