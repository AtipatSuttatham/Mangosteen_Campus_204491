/**
 * แท็บตั้งค่าของหน้าแบบทดสอบ /courses/:courseId/quizzes/:quizId/settings (UC-10 — ขั้น 5.5 ก1)
 * หน้าตาตาม board "ตั้งค่าแบบทดสอบ" แถวก้อน 5 — 3 ส่วนในการ์ดเดียว (มือถือเป็นการ์ดแยก แบบแท็บตั้งค่ารายวิชา)
 *
 *   ข้อมูลทั่วไป          ชื่อ / คำอธิบาย (Markdown) / สวิตช์แสดงท้ายบท + บท
 *   เวลาและจำนวนครั้ง     สวิตช์จับเวลา + นาที / ทำได้กี่ครั้ง / เปิดให้ทำตั้งแต่ / ปิดรับคำตอบ (DateTimeField — คต1)
 *   ลำดับและการแสดงผล    สุ่มลำดับข้อ / สุ่มลำดับตัวเลือก / แสดงถูก-ผิดรายข้อหลังส่ง
 *   ─────────────────────────────────────────────── [บันทึกแล้ว] [บันทึกการตั้งค่า]
 *
 * - บันทึกทีเดียวทั้งหน้า ส่งเฉพาะช่องที่เปลี่ยน (quizSettingsForm.buildChanges) ; ตรวจในหน้าก่อน backend ตรวจซ้ำ
 * - มีผู้เรียนทำแล้ว (is_locked): แก้ได้เฉพาะชื่อ / คำอธิบาย / ช่วงเวลา — ช่องอื่นกดไม่ได้ + ข้อความบอกเหตุผล
 *   (backend ตอบ 409 quiz_locked ถ้าส่งช่องที่ล็อก)
 * - ผู้ดูแลระบบ / วิชาที่ปิดแล้ว: ทุกช่องกดไม่ได้ ไม่มีปุ่มบันทึก
 * - แก้แล้วยังไม่บันทึก → ถามก่อนออกจากหน้า (useLeaveGuard)
 * - บันทึกสำเร็จ → ป้าย "บันทึกแล้ว" ข้างปุ่ม (หายเมื่อแก้อีก) + หัวหน้าแบบทดสอบ / แท็บแบบทดสอบใช้ค่าใหม่
 */
import { useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../../api/client'
import { errorMessage, fieldErrorMessage, fieldErrorsMessage } from '../../../api/errors'
import { updateQuiz } from '../../../api/quizzes'
import {
  Button,
  ConfirmDialog,
  DateTimeField,
  Select,
  StatusBadge,
  Switch,
  TextField,
  type DateTimeFieldResult,
} from '../../../components/ui'
import { useLeaveGuard } from '../../../lib/useLeaveGuard'
import { quizKey, refreshQuizzes } from '../courseCache'
import { CheckIcon, InfoIcon } from '../icons'
import { Section } from '../settings/SettingsSection'
import {
  buildChanges,
  formFromQuiz,
  isDirty,
  type AttemptsMode,
  type QuizSettingsForm,
  type SettingsErrors,
  type SettingsField,
} from './quizSettingsForm'
import { useQuizPage, useReportUnsaved } from './useQuizPage'

/** ช่องกรอกข้อความหลายบรรทัด (คำอธิบาย) — หน้าตาเดียวกับคำอธิบายในหน้าต่างเพิ่มบทเรียน */
const TEXTAREA =
  'w-full resize-y rounded-control border border-field bg-surface px-3.5 py-3 text-[15px] leading-[1.6] ' +
  'text-ink focus:outline-2 focus:outline-offset-1 focus:outline-brand ' +
  'disabled:border-line disabled:bg-canvas disabled:text-ink-muted'

/** สวิตช์ + ชื่อ + คำอธิบาย (แบบเดียวกันทั้งหน้า) ; children = ช่องที่ขึ้นกับสวิตช์ เยื้องเข้าใต้สวิตช์ */
function SwitchRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
  children,
}: {
  label: string
  hint: string
  checked: boolean
  disabled: boolean
  onChange: () => void
  children?: ReactNode
}) {
  const labelId = useId()
  const hintId = useId()
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-4">
        <Switch
          checked={checked}
          labelledBy={labelId}
          describedBy={hintId}
          disabled={disabled}
          onChange={onChange}
        />
        <div>
          <div id={labelId} className="text-[15px] font-semibold">
            {label}
          </div>
          <p id={hintId} className="m-0 text-[13.5px] leading-[1.55] text-ink-muted">
            {hint}
          </p>
        </div>
      </div>
      {/* เยื้อง 64px = สวิตช์ 48px + ช่องว่าง 16px (ตาม board) */}
      {children && <div className="ml-16">{children}</div>}
    </div>
  )
}

/** ตัวเลือก 1 อันของ "ทำได้กี่ครั้ง" (.opt ใน board: กรอบเทา ; เลือกแล้วกรอบม่วงพื้นจาง) */
function AttemptOption({
  name,
  value,
  current,
  disabled,
  label,
  onChange,
}: {
  name: string
  value: AttemptsMode
  current: AttemptsMode
  disabled: boolean
  label: string
  onChange: (value: AttemptsMode) => void
}) {
  const checked = value === current
  return (
    <label
      className={
        'flex h-11 cursor-pointer items-center gap-2 rounded-control border px-3.5 text-[15px] ' +
        'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ' +
        (disabled
          ? 'cursor-not-allowed border-line bg-canvas text-ink-muted '
          : checked
            ? 'border-brand bg-canvas font-semibold '
            : 'border-field bg-surface ') +
        (checked && disabled ? 'font-semibold' : '')
      }
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        className="m-0 size-[17px] accent-brand focus-visible:outline-none"
      />
      {label}
    </label>
  )
}

export default function QuizSettingsTab() {
  const { t } = useTranslation()
  const { course, quiz, modules, readOnly } = useQuizPage()
  const queryClient = useQueryClient()
  const descriptionId = useId()
  const descriptionHintId = useId()
  const moduleSelectId = useId()
  const moduleErrorId = useId()
  const attemptsName = useId()
  const attemptsErrorId = useId()

  const [form, setForm] = useState<QuizSettingsForm>(() => formFromQuiz(quiz))
  // ข้อความ error ต่อช่อง (แสดงหลังกดบันทึก) — แก้ช่องนั้นแล้วข้อความหาย
  const [errors, setErrors] = useState<SettingsErrors>({})
  const [formError, setFormError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  // key ของช่องวันเวลา: เปลี่ยนเมื่อบันทึกสำเร็จ ให้ช่องอ่านค่าใหม่ที่บันทึกแล้ว
  const [dateKey, setDateKey] = useState(0)

  const dirty = isDirty(form, quiz)
  const leave = useLeaveGuard(dirty && !readOnly)
  useReportUnsaved(dirty && !readOnly ? 'settings' : null)
  // ล็อกเฉพาะช่องที่แก้ไม่ได้เมื่อมีผู้เรียนทำแล้ว ; ชื่อ / คำอธิบาย / ช่วงเวลาแก้ได้เสมอ (ยกเว้นดูอย่างเดียว)
  const lockedFields = readOnly || quiz.is_locked || saving
  const openFields = readOnly || saving

  /** แก้ค่าช่องหนึ่ง: ล้าง error ของช่องนั้น + ซ่อนป้าย "บันทึกแล้ว" */
  function change<K extends keyof QuizSettingsForm>(
    key: K,
    value: QuizSettingsForm[K],
    field?: SettingsField,
  ) {
    setForm((current) => ({ ...current, [key]: value }))
    setSaved(false)
    setFormError(undefined)
    if (field) setErrors((current) => ({ ...current, [field]: undefined }))
  }

  /** ข้อความของ error 1 ช่อง: 'required' ใช้ข้อความกลาง ; รหัสกลุ่ม quizzes แปลจาก th.ts ; อื่น ๆ = แปลแล้ว */
  const message = (field: SettingsField): string | undefined => {
    const value = errors[field]
    if (!value) return undefined
    if (value === 'required') return fieldErrorMessage('required')
    return value.startsWith('quizzes.') ? t(value as 'quizzes.moduleRequired') : value
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (saving || readOnly) return
    const { changes, errors: found } = buildChanges(form, quiz)
    if (Object.values(found).some(Boolean)) {
      setErrors(found)
      setFormError(t('quizzes.fixErrors'))
      return
    }
    if (Object.keys(changes).length === 0) return
    setSaving(true)
    setFormError(undefined)
    try {
      const updated = await updateQuiz(course.id, quiz.id, changes)
      queryClient.setQueryData(quizKey(course.id, quiz.id), updated)
      await refreshQuizzes(queryClient, course.id, quiz.id)
      setForm(formFromQuiz(updated))
      setDateKey((value) => value + 1)
      setSaved(true)
    } catch (caught) {
      if (caught instanceof ApiError && Object.keys(caught.fields).length > 0) {
        // ปัญหารายช่องจาก backend (เช่น เวลาปิดก่อนเวลาเปิด → available_until: quiz_range_invalid)
        const fromServer: SettingsErrors = {
          title: fieldErrorsMessage(caught.fields.title),
          module: fieldErrorsMessage(caught.fields.module),
          timeLimit: fieldErrorsMessage(caught.fields.time_limit_minutes),
          attemptsCount: fieldErrorsMessage(caught.fields.max_attempts),
          availableFrom: fieldErrorsMessage(caught.fields.available_from),
          availableUntil: fieldErrorsMessage(caught.fields.available_until),
        }
        setErrors(fromServer)
        setFormError(t('quizzes.fixErrors'))
      } else {
        setFormError(errorMessage(caught instanceof ApiError ? caught.code : 'unknown'))
      }
    } finally {
      setSaving(false)
    }
  }

  const dateChange = (key: 'availableFrom' | 'availableUntil') => (result: DateTimeFieldResult) =>
    change(key, result, key)

  return (
    <form noValidate onSubmit={(event) => void save(event)} className="flex flex-col gap-3.5">
      {quiz.is_locked && (
        <div className="flex items-start gap-2.5 rounded-[10px] bg-warn-soft px-3.5 py-3 text-sm leading-[1.55] text-warn">
          <span className="mt-0.5 shrink-0">
            <InfoIcon />
          </span>
          <p className="m-0">{t('quizzes.lockedNote', { count: quiz.student_count })}</p>
        </div>
      )}
      <div className="flex flex-col gap-3 lg:gap-0 lg:divide-y lg:divide-line-soft lg:overflow-hidden lg:rounded-card lg:border lg:border-line lg:bg-surface">
        <Section title={t('quizzes.generalHeading')} body={t('quizzes.generalBody')}>
          <TextField
            label={t('quizzes.titleLabel')}
            autoComplete="off"
            maxLength={200}
            disabled={openFields}
            value={form.title}
            onChange={(event) => change('title', event.target.value, 'title')}
            error={message('title')}
          />
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={descriptionId} className="text-[15px] font-semibold">
                {t('quizzes.descriptionLabel')}
              </label>
              <span id={descriptionHintId} className="text-[13.5px] text-ink-muted">
                {t('quizzes.descriptionHint')}
              </span>
            </div>
            <textarea
              id={descriptionId}
              rows={3}
              disabled={openFields}
              aria-describedby={descriptionHintId}
              className={TEXTAREA}
              value={form.description}
              onChange={(event) => change('description', event.target.value)}
            />
          </div>
          <SwitchRow
            label={t('quizzes.showInModule')}
            hint={t('quizzes.showInModuleHint')}
            checked={form.inModule}
            disabled={lockedFields || (modules.length === 0 && !form.inModule)}
            onChange={() => change('inModule', !form.inModule, 'module')}
          >
            {form.inModule && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={moduleSelectId} className="text-[15px] font-semibold">
                  {t('quizzes.moduleLabel')}
                </label>
                <Select
                  id={moduleSelectId}
                  value={form.module}
                  disabled={lockedFields}
                  aria-invalid={!!errors.module}
                  aria-describedby={errors.module ? moduleErrorId : undefined}
                  onChange={(event) => change('module', event.target.value, 'module')}
                >
                  <option value="">{t('quizzes.modulePlaceholder')}</option>
                  {modules.map((item, index) => (
                    <option key={item.id} value={item.id}>
                      {t('quizzes.moduleOption', { number: index + 1, title: item.title })}
                    </option>
                  ))}
                </Select>
                {errors.module && (
                  <p id={moduleErrorId} className="m-0 text-[13.5px] leading-[1.55] text-danger">
                    {message('module')}
                  </p>
                )}
              </div>
            )}
          </SwitchRow>
        </Section>

        <Section title={t('quizzes.timingHeading')} body={t('quizzes.timingBody')}>
          <SwitchRow
            label={t('quizzes.timeLimitSwitch')}
            hint={t('quizzes.timeLimitSwitchHint')}
            checked={form.timed}
            disabled={lockedFields}
            onChange={() => change('timed', !form.timed, 'timeLimit')}
          >
            {form.timed && (
              <TextField
                label={t('quizzes.timeLimitLabel')}
                inputMode="numeric"
                autoComplete="off"
                className="w-[160px]"
                disabled={lockedFields}
                value={form.timeLimit}
                onChange={(event) => change('timeLimit', event.target.value, 'timeLimit')}
                error={message('timeLimit')}
              />
            )}
          </SwitchRow>
          <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
            <legend className="mb-1.5 p-0 text-[15px] font-semibold">{t('quizzes.attemptsLegend')}</legend>
            <div className="flex flex-wrap items-center gap-2">
              <AttemptOption
                name={attemptsName}
                value="once"
                current={form.attemptsMode}
                disabled={lockedFields}
                label={t('quizzes.attemptsOnceOption')}
                onChange={(value) => change('attemptsMode', value, 'attemptsCount')}
              />
              <AttemptOption
                name={attemptsName}
                value="count"
                current={form.attemptsMode}
                disabled={lockedFields}
                label={t('quizzes.attemptsCountOption')}
                onChange={(value) => change('attemptsMode', value, 'attemptsCount')}
              />
              {form.attemptsMode === 'count' && (
                <input
                  aria-label={t('quizzes.attemptsCountLabel')}
                  inputMode="numeric"
                  autoComplete="off"
                  disabled={lockedFields}
                  value={form.attemptsCount}
                  aria-invalid={!!errors.attemptsCount}
                  aria-describedby={errors.attemptsCount ? attemptsErrorId : undefined}
                  onChange={(event) => change('attemptsCount', event.target.value, 'attemptsCount')}
                  className={
                    'h-11 w-[90px] rounded-control border bg-surface px-3.5 text-[15px] text-ink ' +
                    'focus:outline-2 focus:outline-offset-1 focus:outline-brand ' +
                    'disabled:border-line disabled:bg-canvas disabled:text-ink-muted ' +
                    (errors.attemptsCount ? 'border-danger' : 'border-field')
                  }
                />
              )}
              <AttemptOption
                name={attemptsName}
                value="unlimited"
                current={form.attemptsMode}
                disabled={lockedFields}
                label={t('quizzes.attemptsUnlimitedOption')}
                onChange={(value) => change('attemptsMode', value, 'attemptsCount')}
              />
            </div>
            <p
              id={errors.attemptsCount ? attemptsErrorId : undefined}
              className={`m-0 mt-1 text-[13.5px] leading-[1.55] ${errors.attemptsCount ? 'text-danger' : 'text-ink-muted'}`}
            >
              {message('attemptsCount') ?? t('quizzes.attemptsHint')}
            </p>
          </fieldset>
          <DateTimeField
            key={`from-${dateKey}`}
            label={t('quizzes.availableFrom')}
            hint={t('quizzes.availableFromHint')}
            defaultValue={form.availableFrom.value}
            disabled={openFields}
            error={message('availableFrom')}
            onChange={dateChange('availableFrom')}
          />
          <DateTimeField
            key={`until-${dateKey}`}
            label={t('quizzes.availableUntil')}
            hint={t('quizzes.availableUntilHint')}
            defaultValue={form.availableUntil.value}
            disabled={openFields}
            error={message('availableUntil')}
            onChange={dateChange('availableUntil')}
          />
        </Section>

        <Section title={t('quizzes.displayHeading')} body={t('quizzes.displayBody')}>
          <SwitchRow
            label={t('quizzes.shuffleQuestions')}
            hint={t('quizzes.shuffleQuestionsHint')}
            checked={form.shuffleQuestions}
            disabled={lockedFields}
            onChange={() => change('shuffleQuestions', !form.shuffleQuestions)}
          />
          <SwitchRow
            label={t('quizzes.shuffleChoices')}
            hint={t('quizzes.shuffleChoicesHint')}
            checked={form.shuffleChoices}
            disabled={lockedFields}
            onChange={() => change('shuffleChoices', !form.shuffleChoices)}
          />
          <SwitchRow
            label={t('quizzes.showResults')}
            hint={t('quizzes.showResultsHint')}
            checked={form.showResults}
            disabled={lockedFields}
            onChange={() => change('showResults', !form.showResults)}
          />
        </Section>

        {!readOnly && (
          <div className="flex flex-col gap-3 rounded-card border border-line bg-surface px-4 py-[18px] lg:flex-row lg:items-center lg:justify-end lg:rounded-none lg:border-0 lg:px-7">
            {formError && (
              <p role="alert" className="m-0 text-[14.5px] leading-[1.55] text-danger lg:mr-auto">
                {formError}
              </p>
            )}
            {/* role=status: โปรแกรมอ่านหน้าจออ่านเมื่อป้ายปรากฏ ; แก้ช่องใดอีก → ป้ายหาย */}
            <div role="status">
              {saved && !dirty && (
                <StatusBadge tone="ok" icon={<CheckIcon />} className="w-fit">
                  {t('quizzes.saved')}
                </StatusBadge>
              )}
            </div>
            <Button type="submit" disabled={!dirty || saving} className="max-lg:w-full">
              {saving ? t('quizzes.saving') : t('quizzes.save')}
            </Button>
          </div>
        )}
      </div>

      {leave.asking && (
        <ConfirmDialog
          title={t('quizzes.leaveTitle')}
          description={[t('quizzes.leaveBody')]}
          confirmLabel={t('quizzes.leaveConfirm')}
          cancelLabel={t('quizzes.leaveStay')}
          onConfirm={leave.proceed}
          onCancel={leave.stay}
        />
      )}
    </form>
  )
}
