/**
 * ฟอร์มสร้าง / แก้งาน (UC-11 — ขั้น 6.4) — ใช้ร่วมกันใน NewAssignmentPage และ AssignmentPage ; ส่วนทำงานอยู่ใน useAssignmentForm.ts
 * หน้าตาตาม board "สร้างงาน" (จอใหญ่ + มือถือ) และ "แก้ไขงาน คะแนนเต็มล็อก" แถวก้อน 6
 *
 *   โจทย์              ชื่องาน / โจทย์ (Markdown) / บท
 *   ไฟล์ประกอบโจทย์     AttachmentsField
 *   คะแนนและกำหนดส่ง    คะแนนเต็ม (ล็อกหลังตรวจคนแรก — งธ1) / กำหนดส่ง / ถ้าเลยกำหนดส่ง (เมื่อมีกำหนดส่ง)
 *   ──────────── ร่าง: [บันทึกร่าง] [บันทึกและเผยแพร่]   เผยแพร่แล้ว: [บันทึก]
 *
 * - ตรวจไม่ผ่าน → โฟกัสช่อง / ไฟล์แรกที่ผิด (ฟอร์มยาวกว่าจอ) โดยหาจาก data-invalid ที่ครอบแต่ละช่อง / แถวไฟล์
 * - แก้ค้าง / กำลังบันทึก → ถามก่อนออกจากหน้า (useLeaveGuard)
 */
import { useEffect, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { Assignment } from '../../../api/assignments'
import type { Module } from '../../../api/content'
import { Button, ConfirmDialog, DateTimeField, Select, StatusBadge, TextField } from '../../../components/ui'
import { useLeaveGuard } from '../../../lib/useLeaveGuard'
import { CheckIcon, LockIcon } from '../icons'
import { Section } from '../settings/SettingsSection'
import { hasDueDate } from './assignmentValues'
import { AttachmentsField } from './AttachmentsField'
import { LatePolicyField } from './LatePolicyField'
import { PastDueDialog } from './PastDueDialog'
import { useAssignmentForm } from './useAssignmentForm'

const TEXTAREA =
  'w-full resize-y rounded-control border bg-surface px-3.5 py-3 text-[15px] leading-[1.6] ' +
  'text-ink focus:outline-2 focus:outline-offset-1 focus:outline-brand ' +
  'disabled:border-line disabled:bg-canvas disabled:text-ink-muted'

type AssignmentFormProps = {
  courseId: string
  /** งานที่กำลังแก้ ; null = สร้างใหม่ */
  assignment: Assignment | null
  modules: Module[]
  readOnly: boolean
  /** ส่งมา = บันทึกครบแล้วออกจากหน้า (หน้าสร้าง) */
  onSaved?: () => void
}

export function AssignmentForm({ courseId, assignment, modules, readOnly, onSaved }: AssignmentFormProps) {
  const { t } = useTranslation()
  const ids = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const editor = useAssignmentForm({
    courseId,
    assignment,
    readOnly,
    leaveWhenSaved: onSaved !== undefined,
  })
  const { form, base, busy, saving, published, errors, messageOf, invalidCount } = editor
  const { finished } = editor
  const leave = useLeaveGuard(editor.unsafeToLeave)

  // ⚠ effect นี้ต้องอยู่ **หลัง** useLeaveGuard: React ทำ effect ตามลำดับที่เขียน และตัวเฝ้าปลดล็อกใน effect ของมัน
  //   ย้ายขึ้นไปก่อน → ถูกถาม "ออกโดยไม่บันทึก?" ทั้งที่บันทึกแล้ว
  useEffect(() => {
    if (finished) onSaved?.()
  }, [finished, onSaved])

  const disabled = readOnly || busy
  const scoreLocked = assignment?.max_score_locked ?? false
  const descriptionError = messageOf('description')
  const moduleError = messageOf('module')

  useEffect(() => {
    if (invalidCount === 0) return
    formRef.current
      ?.querySelector<HTMLElement>('[data-invalid=true] :is(input, textarea, select, button)')
      ?.focus()
  }, [invalidCount])

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        // กด Enter ในช่อง = บันทึกแบบที่ไม่เปลี่ยนการเผยแพร่ (ไม่เผยแพร่โดยไม่ตั้งใจ)
        editor.submit(false)
      }}
      className={
        'flex flex-col gap-3 lg:gap-0 lg:divide-y lg:divide-line-soft lg:overflow-hidden lg:rounded-card ' +
        'lg:border lg:border-line lg:bg-surface'
      }
    >
      <Section title={t('assignments.briefHeading')} body={t('assignments.briefBody')}>
        <div data-invalid={!!errors.title}>
          <TextField
            label={t('assignments.titleLabel')}
            autoComplete="off"
            maxLength={200}
            disabled={disabled}
            value={form.title}
            onChange={(event) => editor.change('title', event.target.value)}
            error={messageOf('title')}
          />
        </div>
        <div className="flex flex-col gap-1.5" data-invalid={!!descriptionError}>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`${ids}-description`} className="text-[15px] font-semibold">
              {t('assignments.descriptionLabel')}
            </label>
            <span id={`${ids}-markdown`} className="text-[13.5px] text-ink-muted">
              {t('assignments.markdownHint')}
            </span>
          </div>
          <textarea
            id={`${ids}-description`}
            rows={5}
            disabled={disabled}
            aria-invalid={!!descriptionError || undefined}
            aria-describedby={`${ids}-markdown${descriptionError ? ` ${ids}-description-error` : ''}`}
            className={`${TEXTAREA} ${descriptionError ? 'border-danger' : 'border-field'}`}
            value={form.description}
            onChange={(event) => editor.change('description', event.target.value)}
          />
          {descriptionError && (
            <p
              id={`${ids}-description-error`}
              role="alert"
              className="m-0 text-[14.5px] leading-[1.55] text-danger"
            >
              {descriptionError}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5" data-invalid={!!moduleError}>
          <label htmlFor={`${ids}-module`} className="text-[15px] font-semibold">
            {t('assignments.moduleLabel')}{' '}
            <span className="text-[13.5px] font-normal text-ink-muted">{t('assignments.optional')}</span>
          </label>
          <Select
            id={`${ids}-module`}
            value={form.module}
            disabled={disabled}
            aria-invalid={!!moduleError}
            aria-describedby={moduleError ? `${ids}-module-error` : `${ids}-module-hint`}
            onChange={(event) => editor.change('module', event.target.value)}
          >
            <option value="">{t('assignments.noModule')}</option>
            {modules.map((module) => (
              <option key={module.id} value={module.id}>
                {module.title}
              </option>
            ))}
            {/* รายการบทโหลดไม่ได้ → ยังแสดงบทเดิมของงาน ไม่ใช่ช่องว่าง */}
            {base && base.module !== null && !modules.some((module) => module.id === base.module) && (
              <option value={base.module}>{base.module_title}</option>
            )}
          </Select>
          {moduleError ? (
            <p id={`${ids}-module-error`} role="alert" className="m-0 text-[14.5px] text-danger">
              {moduleError}
            </p>
          ) : (
            <p id={`${ids}-module-hint`} className="m-0 text-[13.5px] text-ink-muted">
              {t('assignments.moduleHint')}
            </p>
          )}
        </div>
      </Section>

      <Section title={t('assignments.filesHeading')} body={t('assignments.filesBody')}>
        <AttachmentsField
          items={editor.items}
          attachments={assignment?.attachments ?? []}
          busy={busy}
          readOnly={readOnly}
          onChange={editor.changeItems}
        />
      </Section>

      <Section title={t('assignments.scoreHeading')} body={t('assignments.scoreBody')}>
        <div data-invalid={!!errors.maxScore} className="flex flex-col gap-1.5">
          <TextField
            label={t('assignments.maxScoreLabel')}
            inputMode="decimal"
            autoComplete="off"
            inputClassName="max-w-[120px]"
            disabled={disabled || scoreLocked}
            value={form.maxScore}
            onChange={(event) => editor.change('maxScore', event.target.value)}
            error={messageOf('maxScore')}
            errorDescribedBy={`${ids}-score-hint`}
          />
          <p
            id={`${ids}-score-hint`}
            className="m-0 flex items-center gap-1.5 text-[13.5px] leading-[1.55] text-ink-muted"
          >
            {scoreLocked && <LockIcon />}
            {scoreLocked
              ? t('assignments.maxScoreLocked', { count: assignment?.graded_count ?? 0 })
              : t('assignments.maxScoreHint')}
          </p>
        </div>
        <div data-invalid={!!errors.dueAt}>
          <DateTimeField
            key={editor.savedCount}
            label={t('assignments.dueLabel')}
            hint={t('assignments.dueHint')}
            defaultValue={form.dueAt.value}
            disabled={disabled}
            error={messageOf('dueAt')}
            onChange={(result) => editor.change('dueAt', result)}
          />
        </div>
        {/* ไม่มีกำหนดส่ง = ไม่มีวันเลยกำหนด ค่านี้ไม่มีผล จึงไม่ถาม (block-6.md) */}
        {hasDueDate(form) && (
          <div data-invalid={!!errors.latePolicy}>
            <LatePolicyField
              value={form.latePolicy}
              disabled={disabled}
              error={messageOf('latePolicy')}
              onChange={(value) => editor.change('latePolicy', value)}
            />
          </div>
        )}
      </Section>

      {!readOnly && (
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:px-7 lg:py-[18px]">
          {/* จอใหญ่: ข้อความซ้าย ปุ่มขวา ; มือถือ: ปุ่มหลักอยู่บน (ตาม board) — เหตุผลที่บันทึกไม่ได้อยู่เหนือปุ่มเสมอ */}
          <div className={`min-w-0 grow ${editor.formError || editor.saved ? '' : 'max-lg:order-last'}`}>
            {editor.formError ? (
              <p role="alert" className="m-0 text-[14.5px] leading-[1.55] text-danger">
                {editor.formError}
              </p>
            ) : (
              !published && (
                <p className="m-0 text-sm text-ink-muted max-lg:text-center">{t('assignments.draftNote')}</p>
              )
            )}
            {/* role=status อยู่ตลอด ให้โปรแกรมอ่านหน้าจออ่านเมื่อป้ายปรากฏ */}
            <div role="status">
              {editor.saved && (
                <StatusBadge tone="ok" icon={<CheckIcon />} className="mt-1 w-fit">
                  {t('assignments.saved')}
                </StatusBadge>
              )}
            </div>
          </div>
          {editor.canStop && (
            <Button variant="text" onClick={editor.stop} className="max-lg:order-2">
              {t('assignments.stopUpload')}
            </Button>
          )}
          {!published && (
            <Button
              variant="secondary"
              type="submit"
              disabled={!editor.dirty || busy}
              className="h-[46px]! max-lg:order-2 max-lg:w-full"
            >
              {saving === 'save' ? t('assignments.saving') : t('assignments.saveDraft')}
            </Button>
          )}
          {published ? (
            <Button type="submit" disabled={!editor.dirty || busy} className="max-lg:w-full">
              {busy ? t('assignments.saving') : t('assignments.save')}
            </Button>
          ) : (
            <Button
              type="button"
              disabled={busy}
              onClick={() => editor.submit(true)}
              className="max-lg:order-1 max-lg:w-full"
            >
              {saving === 'publish' ? t('assignments.publishing') : t('assignments.savePublish')}
            </Button>
          )}
        </div>
      )}

      {editor.askPast && form.dueAt.value && form.latePolicy !== '' && (
        <PastDueDialog
          dueAt={form.dueAt.value}
          latePolicy={form.latePolicy}
          confirmLabel={editor.askPast.publish ? t('assignments.savePublish') : t('assignments.pastSave')}
          onConfirm={() => void editor.save(editor.askPast?.publish ?? false)}
          onCancel={editor.closeAskPast}
        />
      )}
      {leave.asking && (
        <ConfirmDialog
          title={busy ? t('assignments.leaveBusyTitle') : t('assignments.leaveTitle')}
          description={[busy ? t('assignments.leaveBusyBody') : t('assignments.leaveBody')]}
          confirmLabel={t('assignments.leaveConfirm')}
          cancelLabel={t('assignments.leaveStay')}
          onConfirm={leave.proceed}
          onCancel={leave.stay}
        />
      )}
    </form>
  )
}
