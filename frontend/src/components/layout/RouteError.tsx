/**
 * ตัวรับ error ของหน้า (errorElement ของ React Router — ขั้น D.2 ช)
 *
 * รับมือเฉพาะ NewVersionError (โหลดไฟล์ของหน้าไม่ได้แม้โหลดหน้าใหม่แล้ว 1 ครั้ง — งฎ1, lib/lazyPage.ts):
 * แสดงกล่อง "เว็บมีรุ่นใหม่" + ปุ่มโหลดหน้าใหม่ ในพื้นที่เนื้อหา (เมนูด้านข้างยังอยู่)
 * error อื่นโยนต่อ → React Router ส่งให้ตัวรับชั้นนอก (หน้า error เดิมของ React Router — พฤติกรรมเดิมไม่เปลี่ยน)
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteError } from 'react-router'
import { NewVersionError } from '../../lib/lazyPage'
import { Button, Card } from '../ui'

export function RouteError() {
  const error = useRouteError()
  if (!(error instanceof NewVersionError)) throw error
  return <NewVersionNotice />
}

/**
 * กล่องแจ้งว่าเว็บมีรุ่นใหม่ — หัวข้อรับโฟกัส (โปรแกรมอ่านหน้าจออ่านทันทีว่าเกิดอะไรขึ้น)
 * autoFocus={false} ใช้ในหน้าตัวอย่าง /dev/components (ไม่ให้ดึงโฟกัสไปกลางหน้า)
 */
export function NewVersionNotice({ autoFocus = true }: { autoFocus?: boolean }) {
  const { t } = useTranslation()
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (autoFocus) headingRef.current?.focus()
  }, [autoFocus])

  return (
    <Card className="mx-auto mt-8 max-w-md p-6 lg:p-8">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="m-0 font-display text-2xl font-semibold text-ink outline-none"
      >
        {t('pageLoad.newVersionTitle')}
      </h1>
      <p className="mt-3 mb-6 text-ink-muted">{t('pageLoad.newVersionBody')}</p>
      <Button onClick={() => window.location.reload()}>{t('pageLoad.reload')}</Button>
    </Card>
  )
}
