/**
 * หน้าต่าง "แก้ไขข้อมูลผู้ใช้" (UC-04 — ขั้น 2.6) เปิดจากปุ่ม "แก้ไข" ในแถว/การ์ดของรายชื่อ
 * หน้าตาตาม board "แก้ไขบัญชีตัวเอง — บทบาทล็อก" (จอใหญ่) ; มือถือใช้รูปแบบเดียวกับ "เพิ่มผู้ใช้ (มือถือ)"
 * (ผู้ใช้เลือกข้อ 2.ก ขั้น 2.6)
 *
 *   ช่องเหมือนหน้าต่างเพิ่มผู้ใช้ แต่ไม่มีรหัสผ่าน (เปลี่ยนรหัสใช้ปุ่ม "รีเซ็ตรหัสผ่าน")
 *   บัญชีตัวเอง: บทบาทล็อก + คำอธิบาย (การตัดสินใจก้อน 2 "กันล็อกตัวเอง")
 *   บัญชีที่มีรายวิชาผูกอยู่ (role_locked): บทบาทล็อกแบบเดียวกัน + บอกเหตุผลและทางออก (2026-12-27)
 *
 * - ส่งไป backend เฉพาะช่องที่เปลี่ยนจริง (PATCH) → AuditLog จดเฉพาะช่องที่เปลี่ยน
 *   ยังไม่แก้อะไร → ปุ่ม "บันทึก" กดไม่ได้
 * - บันทึกสำเร็จ → ปิดหน้าต่าง + รายชื่อโหลดใหม่ + แถบข้อความใต้หัวหน้า (onSaved) ; แก้บัญชีตัวเอง → ชื่อใน sidebar/ทุกแท็บเปลี่ยนทันที
 * - backend ปฏิเสธรายช่อง → ข้อความใต้ช่อง ; อื่น ๆ (เช่น last_active_admin) → ข้อความเหนือปุ่ม
 *
 * ขั้น 5.9 ก:
 * - อีเมล / รหัสล็อกเมื่อเจ้าของบัญชีเคยเข้าสู่ระบบ (identity_locked — คร2) → ไม่ส่ง 2 ช่องนี้
 * - ส่วนท้าย "ลบบัญชีถาวร" (ไม่แสดงในบัญชีตัวเอง — คห1):
 *     ไม่มีข้อมูลผูก → คำอธิบาย + ปุ่ม "ลบบัญชีถาวร" → onRequestDelete (หน้ารายชื่อเปิด DeleteUserDialog แทนหน้าต่างนี้
 *                     — ไม่ซ้อนหน้าต่าง 2 ชั้น ซึ่งทำให้โฟกัสและปุ่ม Esc สับสน)
 *     มีข้อมูลผูก   → บอกเหตุผลว่าลบไม่ได้ ให้ใช้ระงับแทน (ไม่มีปุ่ม)
 */
import { useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { updateAdminUser, type AdminUser, type AdminUserUpdate } from '../../../api/adminUsers'
import { useAuth } from '../../../auth/AuthContext'
import { Button, Dialog, DialogBody, DialogFooter, DialogHeader } from '../../../components/ui'
import { WarnIcon } from './icons'
import { UserFields } from './UserFields'
import { applySaveError, type UserFormValues } from './userForm'
import { invalidateUserLists } from './invalidateUsers'

/** ช่องที่แก้ได้ (ส่งเฉพาะช่องที่ค่าเปลี่ยน) */
const EDITABLE = ['first_name', 'last_name', 'email', 'student_or_staff_id', 'role'] as const

type EditUserDialogProps = {
  user: AdminUser
  /** เป็นบัญชีของผู้ดูแลระบบที่เข้าสู่ระบบอยู่ (บทบาทล็อก) */
  isSelf: boolean
  onClose: () => void
  /** บันทึกสำเร็จ (หน้าแสดงข้อความ "บันทึกข้อมูลของ … แล้ว") */
  onSaved?: (user: AdminUser) => void
  /** กด "ลบบัญชีถาวร" (หน้ารายชื่อเปิดหน้าต่างยืนยันแทนหน้าต่างนี้) ; ไม่ส่ง = ไม่มีส่วนลบ */
  onRequestDelete?: (user: AdminUser) => void
}

export function EditUserDialog({ user, isSelf, onClose, onSaved, onRequestDelete }: EditUserDialogProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { updateUser } = useAuth()
  const titleId = useId()
  const deleteHeadingId = useId()
  const firstFieldRef = useRef<HTMLInputElement | null>(null)
  // error ที่ไม่ผูกกับช่องใด (เช่น last_active_admin / ติดต่อเซิร์ฟเวอร์ไม่ได้)
  const [formError, setFormError] = useState<string>()

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<UserFormValues>({
    defaultValues: {
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      student_or_staff_id: user.student_or_staff_id,
      role: user.role,
      password: '',
    },
  })

  // เหตุผลที่บทบาทล็อก (แสดงใต้ช่อง) ; undefined = เปลี่ยนได้
  const roleLockReason = isSelf
    ? t('userForm.roleLockedHint')
    : user.role_locked
      ? t('userForm.roleLockedByCourses')
      : undefined

  /** ส่งฟอร์ม: เทียบกับค่าเดิม แล้วส่งเฉพาะช่องที่เปลี่ยน */
  async function onSubmit(values: UserFormValues) {
    setFormError(undefined)
    const original: Record<(typeof EDITABLE)[number], string> = {
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      student_or_staff_id: user.student_or_staff_id,
      role: user.role,
    }
    const changes: AdminUserUpdate = {}
    for (const field of EDITABLE) {
      // บัญชีตัวเอง / มีรายวิชาผูกอยู่ ไม่ส่งบทบาท (ล็อกไว้) ; อีเมล / รหัสที่ล็อกแล้วไม่ส่ง (คร2)
      // ตัดช่องว่างหัวท้ายก่อนเทียบ (backend ก็ตัดเหมือนกัน)
      if (field === 'role' && roleLockReason) continue
      if ((field === 'email' || field === 'student_or_staff_id') && user.identity_locked) continue
      if (values[field].trim() !== original[field]) Object.assign(changes, { [field]: values[field] })
    }
    // แก้แค่ช่องว่างหัวท้าย = ไม่มีอะไรเปลี่ยนจริง → ปิดเฉย ๆ
    if (Object.keys(changes).length === 0) {
      onClose()
      return
    }
    try {
      const updated = await updateAdminUser(user.id, changes)
      void invalidateUserLists(queryClient)
      if (isSelf) {
        // ชื่อ/อีเมลของตัวเองเปลี่ยน → ทั่วหน้าจอและทุกแท็บเปลี่ยนตาม (เหมือนหน้าข้อมูลส่วนตัว)
        updateUser({
          id: updated.id,
          email: updated.email,
          student_or_staff_id: updated.student_or_staff_id,
          role: updated.role,
          first_name: updated.first_name,
          last_name: updated.last_name,
          avatar_url: updated.avatar_url,
        })
      }
      onSaved?.(updated)
      onClose()
    } catch (caught) {
      setFormError(applySaveError(caught, setError))
    }
  }

  // ระหว่างบันทึกปิดหน้าต่างไม่ได้ (รอผลก่อน)
  const requestClose = () => {
    if (!isSubmitting) onClose()
  }

  const name = `${user.first_name} ${user.last_name}`
  const subtitle = isSelf
    ? t('userForm.selfAccount', { name })
    : t('userForm.nameWithId', { name, id: user.student_or_staff_id })

  return (
    <Dialog labelledBy={titleId} onClose={requestClose} initialFocusRef={firstFieldRef}>
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex grow flex-col">
        <DialogHeader
          titleId={titleId}
          title={t('userForm.editTitle')}
          subtitle={subtitle}
          eyebrow={t('adminUsers.title')}
          onClose={requestClose}
          closeDisabled={isSubmitting}
        />
        <DialogBody>
          <UserFields
            register={register}
            errors={errors}
            firstFieldRef={firstFieldRef}
            lockedRole={roleLockReason ? { role: user.role, reason: roleLockReason } : undefined}
            identity={user.identity_locked ? 'locked' : 'editable'}
          />
          {formError && (
            <p role="alert" className="m-0 text-[14.5px] leading-[1.55] text-danger">
              {formError}
            </p>
          )}
          {!isSelf && onRequestDelete && (
            // ส่วนลบบัญชี — คนละเรื่องกับ "บันทึก" จึงแยกออกมา:
            //   มือถือ: กล่องแบบเดียวกับ FormGroup (ข้อมูลผู้ใช้ / บทบาท) หัวกล่องมีไอคอนเตือน
            //   จอใหญ่: ไม่มีกล่อง มีเส้นคั่นด้านบน + หัวข้อเล็ก (แก้จากการทดสอบใน Chrome ขั้น 5.9 ก)
            <section
              aria-labelledby={deleteHeadingId}
              className={
                'flex flex-col gap-2 rounded-card border border-line bg-surface px-4 pt-[18px] pb-4 ' +
                'lg:rounded-none lg:border-0 lg:border-t lg:bg-transparent lg:px-0 lg:pt-4 lg:pb-0'
              }
            >
              <h3
                id={deleteHeadingId}
                className="m-0 flex items-center gap-2.5 font-display text-lg font-semibold text-ink lg:font-sans lg:text-[15px]"
              >
                <span
                  aria-hidden="true"
                  className="flex size-[30px] items-center justify-center rounded-full bg-bad-soft text-bad lg:hidden"
                >
                  <WarnIcon />
                </span>
                {t('adminUsers.deleteSection')}
              </h3>
              <p className="m-0 text-[13.5px] leading-[1.55] text-ink-muted">
                {t(user.has_linked_data ? 'adminUsers.deleteBlocked' : 'adminUsers.deleteAllowed')}
              </p>
              {!user.has_linked_data && (
                <div>
                  {/* -ml-2: ตัวอักษรของปุ่มตรงขอบซ้ายของข้อความด้านบน แต่ยังเหลือที่ว่างรอบปุ่มให้กรอบโฟกัส */}
                  <Button
                    variant="danger-text"
                    className="-ml-2"
                    disabled={isSubmitting}
                    onClick={() => onRequestDelete(user)}
                  >
                    {t('adminUsers.deleteButton')}
                  </Button>
                </div>
              )}
            </section>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={requestClose} disabled={isSubmitting}>
            {t('dialog.cancel')}
          </Button>
          <Button type="submit" disabled={!isDirty || isSubmitting}>
            {isSubmitting ? t('userForm.saving') : t('userForm.save')}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  )
}
