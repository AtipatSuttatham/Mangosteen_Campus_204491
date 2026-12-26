/**
 * ถามก่อนทิ้งสิ่งที่พิมพ์ไว้ในหน้าต่างของแท็บเนื้อหา (ขั้น 5.13 — block-4.md)
 * ใช้ใน TextContentDialog / ContentEditDialog / LinkDialog / ModuleDialog
 *
 * เหตุผล: เดิมกด ✕ / Esc / "ยกเลิก" พลาดครั้งเดียว ข้อความบทเรียนที่พิมพ์ไว้ยาว ๆ หายทันทีโดยไม่มีคำเตือน
 *
 * ถามด้วยหน้าต่างเดียวกันทั้ง 2 ทาง:
 *   - ปิดหน้าต่าง (✕ / Esc / "ยกเลิก")            → requestClose
 *   - ย้อนกลับ ← / ออกจากระบบ / รีเฟรช / ปิดแท็บ  → useLeaveGuard (หน้าต่างอยู่ในหน้า ออกจากหน้าแล้วหายไปด้วย)
 * ไม่ได้แก้อะไร = ปิดได้ทันที ไม่ถาม ; ระหว่างบันทึก (busy) ปิดไม่ได้เหมือนเดิม
 *
 * วิธีใช้: วาง dialog **ไว้นอก** <Dialog> (เป็นพี่น้องกัน) — ถ้าซ้อนข้างใน เหตุการณ์แป้นพิมพ์ของหน้าต่างถาม
 * จะลอยขึ้นไปถึงตัววน Tab ของหน้าต่างหลักตามโครง React
 */
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '../../../components/ui'
import { useLeaveGuard } from '../../../lib/useLeaveGuard'

type DiscardGuardOptions = {
  /** มีสิ่งที่แก้แล้วยังไม่บันทึก */
  dirty: boolean
  /** กำลังบันทึกอยู่ — ขอปิดแล้วไม่ทำอะไร */
  busy: boolean
  onClose: () => void
}

export function useDiscardGuard({ dirty, busy, onClose }: DiscardGuardOptions): {
  requestClose: () => void
  dialog: ReactNode
} {
  const { t } = useTranslation()
  const [closing, setClosing] = useState(false)
  const leave = useLeaveGuard(dirty)

  const requestClose = () => {
    if (busy) return
    if (dirty) setClosing(true)
    else onClose()
  }

  const dialog = (closing || leave.asking) && (
    <ConfirmDialog
      title={t('content.discardTitle')}
      description={[t('content.discardBody')]}
      confirmLabel={t('content.discardConfirm')}
      cancelLabel={t('content.discardStay')}
      onConfirm={() => {
        if (leave.asking) leave.proceed()
        else onClose()
      }}
      onCancel={() => {
        setClosing(false)
        leave.stay()
      }}
    />
  )

  return { requestClose, dialog }
}
