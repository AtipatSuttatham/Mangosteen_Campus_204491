/**
 * หน้าต่างสร้างแบบทดสอบ (ตาม board "สร้างแบบทดสอบ" จอใหญ่ + มือถือ แถวก้อน 5 — ผู้ใช้เลือกแบบ คด1 ขั้น 5.5 ก1)
 *
 *   ┌ สร้างแบบทดสอบ                                  ✕ ┐
 *   │ Python พื้นฐาน (204111)                          │
 *   │ ชื่อแบบทดสอบ  [______________________________]   │
 *   │ (●) แสดงท้ายบท                                    │
 *   │     ผู้เรียนเห็นแบบทดสอบนี้ท้ายบทที่เลือก …          │
 *   │     บท [บทที่ 4 ฟังก์ชัน ⌄]                        │  ← แสดงเมื่อเปิดสวิตช์
 *   │ ⓘ ชุดใหม่เป็นร่าง ผู้เรียนยังไม่เห็นจนกว่าจะเผยแพร่ …  │
 *   │                      [ยกเลิก] [สร้างแบบทดสอบ]     │
 *   └──────────────────────────────────────────────────┘
 *
 * - ใส่แค่ชื่อ + บท (ไม่บังคับ) ; เวลา / จำนวนครั้ง / สุ่ม ตั้งในแท็บตั้งค่าหลังสร้าง (หน้าต่างสั้นแบบ "เพิ่มบทเรียน")
 * - สร้างสำเร็จ → พาไปหน้าแบบทดสอบชุดใหม่ (ขั้น 5.5 ก1 เปิดแท็บตั้งค่า ; ก2 เปลี่ยนเป็นแท็บคำถาม)
 * - วิชายังไม่มีบท → ไม่แสดงสวิตช์ (ไม่มีบทให้เลือก)
 * - โฟกัสช่องชื่อเมื่อเปิด (หน้าต่างกรอกข้อมูล — ต่างจากหน้าต่างยืนยันที่โฟกัส "ยกเลิก" ก่อน)
 */
import { useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { ApiError } from '../../../api/client'
import type { Module } from '../../../api/content'
import { errorMessage, fieldErrorMessage, fieldErrorsMessage } from '../../../api/errors'
import { createQuiz } from '../../../api/quizzes'
import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Select,
  Switch,
  TextField,
} from '../../../components/ui'
import { refreshQuizzes } from '../courseCache'
import { InfoIcon } from '../icons'
import { useCoursePage } from '../useCoursePage'

type CreateQuizDialogProps = {
  /** บทของวิชา (ตัวเลือกของช่อง "บท") */
  modules: Module[]
  onClose: () => void
}

export function CreateQuizDialog({ modules, onClose }: CreateQuizDialogProps) {
  const { t } = useTranslation()
  const { course } = useCoursePage()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const headingId = useId()
  const switchLabelId = useId()
  const switchHintId = useId()
  const moduleId = useId()
  const moduleErrorId = useId()
  const titleRef = useRef<HTMLInputElement>(null)

  const [title, setTitle] = useState('')
  const [inModule, setInModule] = useState(false)
  const [module, setModule] = useState('')
  const [titleError, setTitleError] = useState<string>()
  const [moduleError, setModuleError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [saving, setSaving] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (saving) return
    // ตรวจในหน้าก่อน (backend ตรวจซ้ำเสมอ)
    const missingTitle = title.trim() === ''
    const missingModule = inModule && module === ''
    setTitleError(missingTitle ? fieldErrorMessage('required') : undefined)
    setModuleError(missingModule ? t('quizzes.moduleRequired') : undefined)
    if (missingTitle) {
      titleRef.current?.focus()
      return
    }
    if (missingModule) return
    setFormError(undefined)
    setSaving(true)
    try {
      const quiz = await createQuiz(course.id, {
        title: title.trim(),
        module: inModule ? Number(module) : null,
      })
      await refreshQuizzes(queryClient, course.id, quiz.id)
      // ไปหน้าแบบทดสอบชุดใหม่ (หน้าต่างหายไปพร้อมแท็บ ไม่ต้องสั่งปิด)
      void navigate(`/courses/${course.id}/quizzes/${quiz.id}`)
    } catch (caught) {
      setSaving(false)
      // ปัญหารายช่อง → ใต้ช่อง ; อื่น ๆ (เช่น วิชาเพิ่งถูกปิด) → ข้อความรวมเหนือปุ่ม
      if (caught instanceof ApiError) {
        const titleMessage = fieldErrorsMessage(caught.fields.title)
        const moduleMessage = fieldErrorsMessage(caught.fields.module)
        if (titleMessage || moduleMessage) {
          setTitleError(titleMessage)
          setModuleError(moduleMessage)
          return
        }
      }
      setFormError(errorMessage(caught instanceof ApiError ? caught.code : 'unknown'))
    }
  }

  const requestClose = () => {
    if (!saving) onClose()
  }

  return (
    <Dialog labelledBy={headingId} onClose={requestClose} initialFocusRef={titleRef}>
      <form noValidate onSubmit={(event) => void submit(event)} className="flex grow flex-col">
        <DialogHeader
          titleId={headingId}
          title={t('quizzes.createTitle')}
          subtitle={`${course.name} (${course.code})`}
          onClose={requestClose}
          closeDisabled={saving}
        />
        <DialogBody>
          <TextField
            ref={titleRef}
            label={t('quizzes.titleLabel')}
            autoComplete="off"
            maxLength={200}
            disabled={saving}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value)
              // พิมพ์แล้วข้อความแดงหาย — ให้เหมือนหน้าต่างอื่นที่ใช้ react-hook-form (ตรวจซ้ำตอนพิมพ์)
              // และเหมือนช่อง "บท" ด้านล่าง ; ตรวจจริงอีกครั้งตอนกดสร้าง
              setTitleError(undefined)
            }}
            error={titleError}
          />
          {modules.length > 0 && (
            <>
              <div className="flex items-start gap-4">
                <Switch
                  checked={inModule}
                  labelledBy={switchLabelId}
                  describedBy={switchHintId}
                  disabled={saving}
                  onChange={() => {
                    setInModule((value) => !value)
                    setModuleError(undefined)
                  }}
                />
                <div>
                  <div id={switchLabelId} className="text-[15px] font-semibold">
                    {t('quizzes.showInModule')}
                  </div>
                  <p id={switchHintId} className="m-0 text-[13.5px] leading-[1.55] text-ink-muted">
                    {t('quizzes.showInModuleCreateHint')}
                  </p>
                </div>
              </div>
              {inModule && (
                // เยื้องเข้าใต้สวิตช์ (48px สวิตช์ + 16px ช่องว่าง) ให้เห็นว่าเป็นของสวิตช์ — ตาม board ทั้งจอใหญ่และมือถือ
                <div className="ml-16 flex flex-col gap-1.5">
                  <label htmlFor={moduleId} className="text-[15px] font-semibold">
                    {t('quizzes.moduleLabel')}
                  </label>
                  <Select
                    id={moduleId}
                    value={module}
                    disabled={saving}
                    aria-invalid={!!moduleError}
                    aria-describedby={moduleError ? moduleErrorId : undefined}
                    onChange={(event) => {
                      setModule(event.target.value)
                      setModuleError(undefined)
                    }}
                  >
                    <option value="">{t('quizzes.modulePlaceholder')}</option>
                    {modules.map((item, index) => (
                      <option key={item.id} value={item.id}>
                        {t('quizzes.moduleOption', { number: index + 1, title: item.title })}
                      </option>
                    ))}
                  </Select>
                  {moduleError && (
                    <p id={moduleErrorId} className="m-0 text-[13.5px] leading-[1.55] text-danger">
                      {moduleError}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
          <div className="flex items-start gap-2.5 rounded-[10px] bg-mute-soft px-3.5 py-3 text-[13.5px] leading-[1.55] text-mute">
            <span className="mt-0.5">
              <InfoIcon />
            </span>
            <p className="m-0">{t('quizzes.createNote')}</p>
          </div>
          {formError && (
            <p role="alert" className="m-0 text-[14.5px] leading-[1.55] text-danger">
              {formError}
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={requestClose} disabled={saving}>
            {t('dialog.cancel')}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? t('quizzes.creating') : t('quizzes.createTitle')}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  )
}
