/**
 * ส่วนทำงานของฟอร์มสร้าง / แก้งาน (ขั้น 6.4) — ค่าในฟอร์ม, รายการไฟล์, การตรวจ และการบันทึก ; หน้าตาอยู่ใน AssignmentForm.tsx
 *
 * - ตรวจในหน้าก่อน (assignmentValues.validate) ; backend ตรวจซ้ำแล้วเหตุผลขึ้นใต้ช่องเดียวกัน
 * - ลำดับการบันทึก + ไฟล์อยู่ใน saveAssignment.ts ; บันทึกไม่ครบ (ไฟล์ส่งไม่สำเร็จ / กดหยุด) ข้อมูลที่กรอกไม่หาย
 *   กดบันทึกอีกครั้ง = ทำต่อจากจุดเดิม
 * - กำหนดส่งผ่านไปแล้ว → ถามยืนยัน เมื่อเพิ่งตั้งเวลานั้น หรือกำลังจะเผยแพร่ (ไม่ถามซ้ำตอนแก้คำผิดในงานเก่า)
 */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Assignment } from '../../../api/assignments'
import { ApiError } from '../../../api/client'
import { errorMessage, fieldErrorMessage, fieldErrorsMessage } from '../../../api/errors'
import { refreshAssignments } from '../courseCache'
import {
  EMPTY_FORM,
  changedInput,
  formFromAssignment,
  isFormDirty,
  isPast,
  toInput,
  validate,
  type AssignmentErrors,
  type AssignmentField,
  type AssignmentForm,
} from './assignmentValues'
import { hasFileChanges, hasProblems, keptCount, savedItem, type FileItem } from './attachmentItems'
import { saveAssignment } from './saveAssignment'

export function useAssignmentForm({
  courseId,
  assignment,
  readOnly,
  leaveWhenSaved,
}: {
  courseId: string
  /** งานที่กำลังแก้ ; null = สร้างใหม่ */
  assignment: Assignment | null
  readOnly: boolean
  /** true = บันทึกครบแล้วออกจากหน้า (หน้าสร้าง) ; false = อยู่หน้าเดิม ขึ้น "บันทึกแล้ว" */
  leaveWhenSaved: boolean
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()

  /** ค่าที่บันทึกไว้ล่าสุด (ใช้หาช่องที่เปลี่ยน) — หน้าสร้างได้ค่านี้ทันทีที่ร่างถูกสร้าง แม้ไฟล์ยังส่งไม่ครบ */
  const [base, setBase] = useState(assignment)
  const [form, setForm] = useState<AssignmentForm>(() =>
    assignment ? formFromAssignment(assignment) : EMPTY_FORM,
  )
  const [items, setItems] = useState<FileItem[]>(() => assignment?.attachments.map(savedItem) ?? [])
  const [errors, setErrors] = useState<AssignmentErrors>({})
  const [formError, setFormError] = useState<string>()
  const [saving, setSaving] = useState<'save' | 'publish' | null>(null)
  const [saved, setSaved] = useState(false)
  const [finished, setFinished] = useState(false)
  /** เพิ่มทุกครั้งที่บันทึกสำเร็จ — ใช้เป็น key ให้ช่องวันเวลาอ่านค่าใหม่ (ช่องนั้นเก็บค่าเอง) */
  const [savedCount, setSavedCount] = useState(0)
  /** เพิ่มทุกครั้งที่ตรวจไม่ผ่าน — หน้าจอใช้เป็นสัญญาณให้โฟกัสช่อง / ไฟล์แรกที่ผิด */
  const [invalidCount, setInvalidCount] = useState(0)
  /** รอยืนยันกำหนดส่งย้อนหลัง (null = ไม่ได้ถาม) */
  const [askPast, setAskPast] = useState<{ publish: boolean } | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const published = assignment?.is_published ?? false
  const busy = saving !== null
  const dirty = isFormDirty(form, base) || hasFileChanges(items)

  // ออกจากหน้าระหว่างส่งไฟล์ → หยุดส่ง และไม่ทำขั้นถัดไป (ไม่เผยแพร่ลับหลัง)
  useEffect(() => () => abortRef.current?.abort(), [])

  function change<K extends AssignmentField>(key: K, value: AssignmentForm[K]) {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
    setFormError(undefined)
    setSaved(false)
  }

  function changeItems(next: FileItem[]) {
    setItems(next)
    // เพิ่มไฟล์แล้ว = ไม่ใช่งานเปล่าแล้ว (งผ1)
    setErrors((current) => ({ ...current, description: undefined }))
    setFormError(undefined)
    setSaved(false)
  }

  /** ข้อความใต้ช่อง (รหัสจาก validate → ข้อความ ; จาก backend แปลแล้ว) */
  function messageOf(field: AssignmentField): string | undefined {
    const value = errors[field]
    if (!value) return undefined
    if (value === 'required') return fieldErrorMessage('required')
    return /^(assignments|quizzes)\./.test(value) ? t(value as 'assignments.briefRequired') : value
  }

  function showErrors(found: AssignmentErrors) {
    setErrors(found)
    setFormError(t('assignments.fixErrors'))
  }

  const focusInvalid = () => setInvalidCount((count) => count + 1)

  /** กดปุ่มบันทึก: ตรวจฟอร์ม → ถามเรื่องกำหนดส่งย้อนหลังถ้าจำเป็น → บันทึก */
  function submit(publish: boolean) {
    if (readOnly || busy || (!dirty && !publish)) return
    const found = validate(form, { mustHaveBrief: publish || published, fileCount: keptCount(items) })
    if (Object.keys(found).length > 0) {
      showErrors(found)
      return focusInvalid()
    }
    if (hasProblems(items)) {
      setFormError(t('assignments.fixFiles'))
      return focusInvalid()
    }
    const dueChanged = !base || 'due_at' in changedInput(form, base)
    if (isPast(form.dueAt.value) && (publish || dueChanged)) return setAskPast({ publish })
    void save(publish)
  }

  async function save(publish: boolean) {
    const abort = new AbortController()
    abortRef.current = abort
    setAskPast(null)
    setSaving(publish ? 'publish' : 'save')
    setFormError(undefined)
    setSaved(false)
    let invalid = false
    try {
      const { outcome, assignment: latest } = await saveAssignment(
        {
          courseId,
          base,
          input: toInput(form),
          changes: base ? changedInput(form, base) : {},
          items,
          publish,
          signal: abort.signal,
        },
        {
          onAssignment: setBase,
          onFile: (key, patch) =>
            setItems((current) =>
              current.map((item) => (item.key === key && item.type === 'new' ? { ...item, ...patch } : item)),
            ),
          onUploaded: (key, attachment) =>
            setItems((current) => current.map((item) => (item.key === key ? savedItem(attachment) : item))),
          onRemoved: (key) => setItems((current) => current.filter((item) => item.key !== key)),
        },
      )
      if (outcome === 'done') {
        // backend อาจจัดรูปค่า (ตัดช่องว่างหัวท้าย) → แสดงตามที่บันทึกจริง
        setForm(formFromAssignment(latest))
        setSavedCount((count) => count + 1)
        if (leaveWhenSaved) setFinished(true)
        else setSaved(true)
      } else if (outcome === 'uploadFailed') {
        invalid = true
        setFormError(published ? t('assignments.uploadFailedPublished') : t('assignments.uploadFailedDraft'))
      } else {
        setFormError(published ? t('assignments.stoppedPublished') : t('assignments.stoppedDraft'))
      }
    } catch (caught) {
      if (caught instanceof ApiError && Object.keys(caught.fields).length > 0) {
        invalid = true
        showErrors({
          title: fieldErrorsMessage(caught.fields.title),
          description: fieldErrorsMessage(caught.fields.description),
          module: fieldErrorsMessage(caught.fields.module),
          maxScore: fieldErrorsMessage(caught.fields.max_score),
          dueAt: fieldErrorsMessage(caught.fields.due_at),
          latePolicy: fieldErrorsMessage(caught.fields.late_policy),
        })
      } else {
        setFormError(errorMessage(caught instanceof ApiError ? caught.code : 'unknown'))
      }
    } finally {
      abortRef.current = null
      // บันทึกได้บางขั้นก็ต้องโหลดใหม่ (เช่น ร่างถูกสร้างแล้วแต่ไฟล์ส่งไม่สำเร็จ)
      await refreshAssignments(queryClient, courseId)
      setSaving(null)
      // หลังปลดล็อกแล้วเท่านั้น — ระหว่างบันทึกช่องเป็น disabled รับโฟกัสไม่ได้
      if (invalid) focusInvalid()
    }
  }

  // ไฟล์ที่กำลังส่ง: หยุดได้จนกว่าจะส่งครบทุกไบต์ (หลังจากนั้นเซิร์ฟเวอร์ได้ไฟล์ไปแล้ว — กศ1)
  const canStop = items.some((item) => item.type === 'new' && item.status === 'uploading' && !item.sent)

  return {
    form,
    items,
    base,
    published,
    dirty,
    saving,
    busy,
    /** ป้าย "บันทึกแล้ว" — หายเมื่อแก้ต่อ */
    saved: saved && !dirty,
    /** บันทึกครบแล้ว และหน้านี้ต้องออก (leaveWhenSaved) — หน้าจอเรียก onSaved */
    finished,
    /** ออกจากหน้าตอนนี้จะเสียข้อมูล */
    unsafeToLeave: !readOnly && !finished && (dirty || busy),
    errors,
    messageOf,
    formError,
    savedCount,
    invalidCount,
    askPast,
    closeAskPast: () => setAskPast(null),
    change,
    changeItems,
    submit,
    save,
    canStop,
    stop: () => abortRef.current?.abort(),
  }
}
