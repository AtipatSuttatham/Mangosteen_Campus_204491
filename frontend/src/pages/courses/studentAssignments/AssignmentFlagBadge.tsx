/**
 * ป้ายสถานะของงานฝั่งผู้เรียน (ขั้น 6.5 ข) — ป้ายเดียวกันทั้งแท็บงานและหน้าส่งงาน
 * ชนิด / สี / ข้อความมาจาก studentAssignmentLabels.ts ; ไอคอนตกแต่งอย่างเดียว (ความหมายอยู่ในข้อความเสมอ)
 * wrap: ป้าย "ปิดรับเมื่อ 26 ธ.ค. 2569 10:00" ยาวเกินการ์ดบนจอ 320px จึงให้ขึ้นบรรทัดใหม่ได้ (ขั้น 5.11)
 * ไอคอนใช้ชุดเดิมของระบบ: ✓ (เผยแพร่ / ตรวจแล้ว), นาฬิกา (แบบทดสอบ), เอกสาร + นาฬิกา (รอตรวจ ฝั่งผู้สอน), ห้าม
 */
import { StatusBadge, type StatusSize } from '../../../components/ui'
import { PendingIcon } from '../assignments/assignmentIcons'
import { BlockedIcon } from '../icons'
import { PublishedIcon } from '../quizzes/quizIcons'
import { ClockIcon } from '../studentQuizzes/studentQuizIcons'
import type { AssignmentFlag } from './studentAssignmentLabels'

function FlagIcon({ icon }: { icon: AssignmentFlag['icon'] }) {
  if (icon === 'check') return <PublishedIcon />
  if (icon === 'clock') return <ClockIcon />
  if (icon === 'pending') return <PendingIcon />
  if (icon === 'blocked') return <BlockedIcon />
  return null
}

export function AssignmentFlagBadge({ flag, size = 'md' }: { flag: AssignmentFlag; size?: StatusSize }) {
  return (
    <StatusBadge wrap tone={flag.tone} size={size} icon={<FlagIcon icon={flag.icon} />}>
      {flag.text}
    </StatusBadge>
  )
}
