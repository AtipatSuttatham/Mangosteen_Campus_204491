/**
 * ตัวโหลดระหว่างรอไฟล์ของหน้า (ขั้น D.2 ช — งญ1) — ใช้เป็น fallback ของ <Suspense> รอบหน้าที่โหลดแยกไฟล์
 *
 * งญ1 (ผู้ใช้เลือก): **ไม่แสดงอะไรใน 0.3 วินาทีแรก** — เน็ตเร็วโหลดเสร็จก่อน จะไม่เห็นอะไรกระพริบ ;
 * เกินนั้นแสดงวงหมุนสีม่วงกลางพื้นที่เนื้อหา + ข้อความ (เมนูด้านข้างยังอยู่ เพราะ Suspense อยู่ใน AppShell)
 * ผู้ใช้ที่ตั้ง "ลดการเคลื่อนไหว" ในเครื่อง → วงหยุดหมุน แต่ข้อความยังบอกว่ากำลังโหลด
 * role="status" → โปรแกรมอ่านหน้าจออ่าน "กำลังโหลดหน้า…" เมื่อตัวโหลดขึ้น
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** รอกี่มิลลิวินาทีก่อนแสดงตัวโหลด (งญ1) */
export const PAGE_LOADING_DELAY_MS = 300

export function PageLoading() {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), PAGE_LOADING_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [])

  if (!visible) return null
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-16 text-ink-muted">
      <span
        aria-hidden="true"
        className="size-7 animate-spin rounded-full border-[3px] border-track border-t-brand motion-reduce:animate-none"
      />
      <span className="text-sm">{t('pageLoad.loading')}</span>
    </div>
  )
}
