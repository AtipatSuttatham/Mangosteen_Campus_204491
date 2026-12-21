/**
 * ไอคอนของหน้างานฝั่งผู้สอน (รูปทรงจาก board แถวก้อน 6 ใน design canvas — ขั้น 6.4)
 * ตกแต่งอย่างเดียว (aria-hidden ผ่าน LineIcon) — ความหมายอยู่ในข้อความข้าง ๆ เสมอ
 */
import { LineIcon } from '../icons'

/** เอกสาร + ✓ (หัวหน้างาน และบล็อกวันที่ของงานที่ไม่มีกำหนดส่ง) */
export function AssignmentIcon() {
  return (
    <LineIcon size={24} strokeWidth={1.8}>
      <path d="M6 3h8l4 4v5M6 3v18h6" />
      <path d="M14 3v4h4M9 11h5M9 15h3" />
      <path d="M15 18.5l2 2 4-4" />
    </LineIcon>
  )
}

/** เอกสาร + นาฬิกา (ป้าย "รอตรวจ") */
export function PendingIcon() {
  return (
    <LineIcon size={15} strokeWidth={2}>
      <path d="M11 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8l4 4v3" />
      <path d="M8 8h5M8 12h3" />
      <circle cx="17" cy="17" r="4.5" />
      <path d="M17 15v2.2l1.4 1" />
    </LineIcon>
  )
}

/** กากบาท (ปุ่มเอาไฟล์ออก) */
export function CrossIcon() {
  return (
    <LineIcon size={18} strokeWidth={2}>
      <path d="M7 7l10 10M17 7L7 17" />
    </LineIcon>
  )
}
