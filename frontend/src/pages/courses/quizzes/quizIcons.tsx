/**
 * ไอคอนของหน้าแบบทดสอบฝั่งผู้สอน (รูปทรงจาก board แถวก้อน 5 ใน design canvas — ขั้น 5.5 ก1)
 * ตกแต่งอย่างเดียว (aria-hidden ผ่าน LineIcon) — ความหมายอยู่ในข้อความข้าง ๆ เสมอ
 */
import { LineIcon } from '../icons'

/** กระดานหนีบกระดาษ + ✓ (ช่องสี่เหลี่ยมหน้าแถวแบบทดสอบ — .qtile ใน board) */
export function QuizIcon({ size = 24 }: { size?: number }) {
  return (
    <LineIcon size={size} strokeWidth={1.8}>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3h6v1M9 12.5l2 2 4-4" />
    </LineIcon>
  )
}

/** ดินสอ (ป้าย "ร่าง") */
export function DraftIcon() {
  return (
    <LineIcon size={15} strokeWidth={2}>
      <path d="M4 20h4L19 9l-4-4L4 16z" />
      <path d="M13.5 6.5l4 4" />
    </LineIcon>
  )
}

/** ✓ (ป้าย "เผยแพร่แล้ว") */
export function PublishedIcon() {
  return (
    <LineIcon size={15} strokeWidth={2}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </LineIcon>
  )
}

/**
 * ช่องสี่เหลี่ยมหน้าแถว / หัวหน้าแบบทดสอบ: เผยแพร่แล้ว = พื้นม่วงทึบ ; ร่าง = พื้นจาง (.qtile / .qtile.lite)
 * size: 46px ในแถว / 52px บนหัวหน้าแบบทดสอบ
 */
export function QuizTile({ published, large = false }: { published: boolean; large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={
        'flex shrink-0 items-center justify-center rounded-[12px] ' +
        (large ? 'size-[52px] ' : 'size-[46px] ') +
        (published ? 'bg-brand text-surface' : 'bg-canvas text-brand')
      }
    >
      <QuizIcon />
    </span>
  )
}

/** ถังขยะ: ปุ่ม "เอาไฟล์ออก" ในแถวไฟล์ประกอบโจทย์ (ขั้น 5.5 ก3 — ตาม board) */
export function TrashIcon() {
  return (
    <LineIcon size={18} strokeWidth={1.8}>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
    </LineIcon>
  )
}

/** สามเหลี่ยมเล่น: รูปย่อของวิดีโอ / YouTube ในแถวไฟล์ประกอบโจทย์ */
export function PlayIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path d="M9 7.5v9l7.5-4.5z" fill="currentColor" />
    </svg>
  )
}

/** ลูกศรจากฝั่งซ้ายไปฝั่งขวาของคู่ (จอใหญ่ — แถวเดียว [ซ้าย] → [ขวา] ตาม board จับคู่ ขั้น 5.5 ข) */
export function PairArrowIcon() {
  return (
    <LineIcon size={18} strokeWidth={1.8}>
      <path d="M4 12h15M14 7l5 5-5 5" />
    </LineIcon>
  )
}

/** ลูกศรหักลง ↳ (มือถือ — บรรทัดล่างของการ์ดคู่คือคำตอบของบรรทัดบน ตาม board จับคู่มือถือ) */
export function PairTurnIcon() {
  return (
    <LineIcon size={18} strokeWidth={1.8}>
      <path d="M6 4v8a3 3 0 0 0 3 3h10M15 11l4 4-4 4" />
    </LineIcon>
  )
}
