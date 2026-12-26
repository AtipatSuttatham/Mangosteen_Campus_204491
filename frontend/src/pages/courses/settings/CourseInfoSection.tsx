/**
 * ส่วน "ข้อมูลรายวิชา" ของแท็บตั้งค่า (ขั้น 3.6) — ฟอร์มแก้รหัส / ชื่อ / ปี / ภาค / คำอธิบาย
 *
 * - บันทึกส่งเฉพาะช่องที่เปลี่ยน ; ปุ่มบันทึกกดไม่ได้จนกว่าจะแก้
 * - สำเร็จ → ป้าย "บันทึกข้อมูลรายวิชาแล้ว" ข้างปุ่ม จนกว่าจะแก้ช่องใดอีก (แบบหน้าข้อมูลส่วนตัว)
 * - รหัสวิชา / ปี / ภาคประกอบกันเป็น id ของวิชา (ขั้น PK.3): วิชาที่เผยแพร่แล้วหรือเคยมีผู้เรียนแก้ 3 ช่องนี้ไม่ได้ ;
 *   แก้แล้วที่อยู่ของหน้าเปลี่ยน → พาไปที่อยู่ใหม่ (แทนที่อยู่เดิมในประวัติ เพราะกดย้อนกลับไปจะ "ไม่พบรายวิชา")
 * - วิชาที่ปิดแล้ว: ดูได้อย่างเดียว ไม่มีปุ่มบันทึก
 * - แก้แล้วยังไม่บันทึก → ถามก่อนไปแท็บ / หน้าอื่น (useLeaveGuard — ขั้น 5.13 ; เดิมสลับแท็บแล้วหายเงียบ ๆ)
 * - ใช้สถานะ "กำลังบันทึก" ของฟอร์มเอง ไม่ล็อกปุ่มของส่วนอื่น (เหมือนก่อนแยกไฟล์)
 */
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'
import { ApiError } from '../../../api/client'
import { updateCourse } from '../../../api/courses'
import { fieldErrorMessage } from '../../../api/errors'
import { Button, ConfirmDialog, StatusBadge } from '../../../components/ui'
import { useLeaveGuard } from '../../../lib/useLeaveGuard'
import { afterCourseIdChanged, afterCourseSaved, courseKey } from '../courseCache'
import { CourseFields } from '../CourseFields'
import {
  applyCourseSaveError,
  changedCourseData,
  COURSE_IDENTITY_FIELDS,
  courseToForm,
  isIdentityLockedError,
  type CourseFormValues,
} from '../courseForm'
import { CheckIcon } from '../icons'
import { useCoursePage, useRefreshCourse } from '../useCoursePage'
import { Hint, Section } from './SettingsSection'

export function CourseInfoSection({ className }: { className: string }) {
  const { t } = useTranslation()
  const { course, notify, isAdmin } = useCoursePage()
  const refresh = useRefreshCourse(course.id)
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState<string>()
  // บันทึกสำเร็จ → ป้าย "บันทึกข้อมูลรายวิชาแล้ว" ข้างปุ่ม จนกว่าจะแก้ช่องใดอีก
  // (id เปลี่ยน = หน้านี้ถูกสร้างใหม่ที่ที่อยู่ใหม่ → รู้ว่าเพิ่งบันทึกจาก state ที่ส่งมากับที่อยู่)
  const navigate = useNavigate()
  const justSaved = (useLocation().state as { courseSaved?: boolean } | null)?.courseSaved === true
  const [saved, setSaved] = useState(justSaved)
  const {
    register,
    handleSubmit,
    reset,
    resetField,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<CourseFormValues>({ values: courseToForm(course) })
  const closed = course.is_closed

  // เปลี่ยนหน้าที่ไม่ต้องถาม: ที่อยู่ใหม่หลังบันทึกรหัสวิชา (courseSaved) และหลังลบวิชา (courseDeleted — DangerSection)
  // ตอนนั้นฟอร์มยังนับว่าแก้ค้างอยู่ แต่ข้อมูลบันทึกแล้ว / วิชาไม่มีแล้ว ถามไปผู้ใช้จะสับสน
  const leave = useLeaveGuard(isDirty && !closed, ({ currentLocation, nextLocation }) => {
    const state = nextLocation.state as { courseSaved?: boolean; courseDeleted?: boolean } | null
    if (state?.courseSaved || state?.courseDeleted) return false
    return isDirty && !closed && currentLocation.pathname !== nextLocation.pathname
  })
  const teacher = `${course.teacher.first_name} ${course.teacher.last_name}`

  async function onSubmit(values: CourseFormValues) {
    setFormError(undefined)
    setSaved(false)
    notify(null)
    const changes = changedCourseData(course, values)
    // ต่างแค่ช่องว่างหน้า / หลัง → ไม่มีอะไรต้องบันทึก คืนค่าในช่องให้ตรงข้อมูลจริง
    if (Object.keys(changes).length === 0) {
      reset(courseToForm(course))
      return
    }
    try {
      const updated = await updateCourse(course.id, changes)
      queryClient.setQueryData(courseKey(updated.id), updated)
      if (updated.id !== course.id) {
        await navigate(`/courses/${updated.id}/settings`, { replace: true, state: { courseSaved: true } })
        await afterCourseIdChanged(queryClient, course.id)
        return
      }
      reset(courseToForm(updated))
      await afterCourseSaved(queryClient)
      setSaved(true)
    } catch (caught) {
      if (isIdentityLockedError(caught)) {
        // วิชาเพิ่งถูกใช้ระหว่างที่แก้อยู่ → คืนค่าเดิมของ 3 ช่องนั้น (ช่องอื่นที่พิมพ์ไว้ยังอยู่) แล้วโหลดใหม่ให้ช่องล็อก
        COURSE_IDENTITY_FIELDS.forEach((field) => resetField(field))
        setFormError(fieldErrorMessage('course_identity_locked'))
        await refresh()
        return
      }
      setFormError(applyCourseSaveError(caught, setError))
      if (caught instanceof ApiError && caught.code === 'course_closed') await refresh()
    }
  }

  return (
    <Section title={t('courseSettings.infoTitle')} body={t('courseSettings.infoBody')} className={className}>
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <CourseFields
          register={register}
          errors={errors}
          disabled={closed || isSubmitting}
          identityLocked={!course.can_delete}
          readOnlyView={closed}
        />
        {/* ผู้ดูแลระบบมีส่วน "ผู้สอน" แยกอยู่แล้ว → ไม่ต้องบอกซ้ำ */}
        {!isAdmin && <Hint>{t('courseSettings.teacherHint', { name: teacher })}</Hint>}
        {formError && (
          <p role="alert" className="m-0 text-[14.5px] leading-[1.55] text-danger">
            {formError}
          </p>
        )}
        {!closed && (
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-end">
            {/* role=status: โปรแกรมอ่านหน้าจออ่านเมื่อป้ายปรากฏ ; แก้ช่องใดอีก (isDirty) → ป้ายหาย */}
            <div role="status">
              {saved && !isDirty && (
                <StatusBadge tone="ok" icon={<CheckIcon />} className="w-fit">
                  {t('courseSettings.saved')}
                </StatusBadge>
              )}
            </div>
            <Button type="submit" disabled={!isDirty || isSubmitting} className="max-lg:w-full">
              {isSubmitting ? t('courseSettings.saving') : t('courseSettings.save')}
            </Button>
          </div>
        )}
      </form>
      {leave.asking && (
        <ConfirmDialog
          title={t('courseSettings.leaveTitle')}
          description={[t('courseSettings.leaveBody')]}
          confirmLabel={t('courseSettings.leaveConfirm')}
          cancelLabel={t('courseSettings.leaveStay')}
          onConfirm={leave.proceed}
          onCancel={leave.stay}
        />
      )}
    </Section>
  )
}
