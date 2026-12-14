/**
 * หน้าต่างยืนยันการลบบัญชีถาวร (ขั้น 5.9 ก — ผู้ใช้เลือก คห1) เปิดจากปุ่ม "ลบบัญชีถาวร" ในหน้าต่างแก้ไขผู้ใช้
 * ใช้ ConfirmDialog แบบเดียวกับระงับบัญชี (ปุ่มแดงทึบ, โฟกัส "ยกเลิก" ก่อน — ลบแล้วย้อนกลับไม่ได้)
 *
 *   ลบบัญชี สมชาย ใจดี ถาวร?
 *   บัญชีจะถูกลบออกจากระบบ ผู้ใช้เข้าสู่ระบบไม่ได้อีก และกู้คืนไม่ได้
 *   ประวัติการใช้งานจะบันทึกว่าคุณลบบัญชีนี้ พร้อมอีเมลและรหัสของบัญชี
 *                                   [ยกเลิก] [ลบบัญชีถาวร]
 *
 * - ยืนยัน → DELETE /api/v1/admin/users/{id}/ → สำเร็จ: รายชื่อโหลดใหม่ + แจ้งหน้า (onDeleted — แถบเขียว)
 * - ไม่สำเร็จ (เช่น user_has_data — มีข้อมูลผูกเกิดขึ้นระหว่างเปิดหน้าต่าง) → ข้อความในหน้าต่าง
 *   และโหลดรายชื่อใหม่ด้วย ให้หน้าแก้ไขครั้งถัดไปรู้ว่าบัญชีนี้ลบไม่ได้แล้ว
 */
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { deleteAdminUser, type AdminUser } from '../../../api/adminUsers'
import { ApiError } from '../../../api/client'
import { errorMessage } from '../../../api/errors'
import { ConfirmDialog } from '../../../components/ui'
import { invalidateUserLists } from './invalidateUsers'

type DeleteUserDialogProps = {
  user: AdminUser
  onClose: () => void
  /** ลบสำเร็จ (หน้าแสดงข้อความ "ลบบัญชี … แล้ว") */
  onDeleted: (user: AdminUser) => void
}

export function DeleteUserDialog({ user, onClose, onDeleted }: DeleteUserDialogProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const name = `${user.first_name} ${user.last_name}`

  async function confirm() {
    setPending(true)
    setError(undefined)
    try {
      await deleteAdminUser(user.id)
      void invalidateUserLists(queryClient)
      onDeleted(user)
    } catch (caught) {
      setError(errorMessage(caught instanceof ApiError ? caught.code : 'unknown'))
      void invalidateUserLists(queryClient)
      setPending(false)
    }
  }

  return (
    <ConfirmDialog
      title={t('adminUsers.deleteTitle', { name })}
      description={[t('adminUsers.deleteEffect'), t('adminUsers.deleteLogged')]}
      confirmLabel={t('adminUsers.deleteConfirm')}
      pendingLabel={t('adminUsers.deleting')}
      pending={pending}
      error={error}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  )
}
