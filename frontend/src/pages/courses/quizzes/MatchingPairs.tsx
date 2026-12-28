/**
 * ส่วนคู่ + ตัวเลือกหลอกของข้อจับคู่ในตัวแก้คำถาม (ขั้น 5.5 ข)
 * หน้าตาตาม board "แก้คำถาม — จับคู่" (จอใหญ่) / "แก้คำถามจับคู่ (มือถือ)" (คน1) / "ข้อความเตือนเมื่อบันทึกไม่ได้"
 *
 *   จอใหญ่ (≥ 1024px) — แถวเดียวต่อคู่            มือถือ — การ์ดต่อคู่
 *   [ซ้าย        ][🖼] → [ขวา          ] 🗑      ┌ คู่ที่ 1          🗑 ┐
 *   ไม่มีคู่            [ตัวหลอก       ] 🗑      │ [ซ้าย        ][🖼] │
 *                                              │ ↳ [ขวา            ] │
 *   ┌ ผู้เรียนจะเห็นตัวเลือก 4 แบบ ┐            └────────────────────┘
 *   │ [int ใช้กับ 2 คู่] [str คู่ที่ 2] …│
 *
 * - กติกา (questionForm.ts validateMatching — ตรงกับ backend): คู่ปกติ 1–10 ; ตัวเลือกไม่ซ้ำรวมตัวหลอก 2–10 ;
 *   คำตอบฝั่งขวาซ้ำกันได้ (ผู้เรียนเห็นตัวเดียว) ; ตัวหลอกห้ามซ้ำกับคำตอบ
 * - รูปฝั่งซ้าย: เลือกแล้วรอส่งพร้อม "บันทึกข้อนี้" (คธ1 — แบบเดียวกับรูปของตัวเลือกปรนัย) ;
 *   หน้าต่างเลือกไฟล์อยู่ที่ QuestionEditor (onPickImage) ใช้ร่วมกับปรนัย
 * - การ์ดมือถือ: ปุ่มลบวางที่หัวการ์ดด้วย grid แต่อยู่ท้ายสุดใน DOM — ลำดับกด Tab = กรอกซ้าย → รูป → ขวา → ลบ
 *   (ลำดับการทำงานจริง ; จอใหญ่ปุ่มลบอยู่ท้ายแถวตรงกับ DOM อยู่แล้ว)
 * - ปุ่มที่กดไม่ได้ชั่วคราว (ลบเมื่อเหลือคู่เดียว / เพิ่มเมื่อครบ) ใช้ aria-disabled ไม่ใช่ disabled —
 *   Chrome ทิ้งโฟกัสไปต้นหน้าเมื่อปุ่มที่โฟกัสอยู่ถูก disabled (กติกาโฟกัส กภ1)
 */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, StatusBadge, withoutCodeMarks } from '../../../components/ui'
import { ContentKindIcon } from '../content/contentIcons'
import { LOCKED } from '../content/RowControls'
import { PlusIcon } from '../icons'
import { FieldError, ICON_REMOVE_BUTTON, IMAGE_BUTTON, INPUT, ImageThumb } from './editorParts'
import {
  IMAGE_ALT_MAX,
  MATCHING_MAX_OPTIONS,
  MATCHING_MAX_PAIRS,
  MATCHING_MIN_OPTIONS,
  MATCHING_MIN_PAIRS,
  PAIR_TEXT_MAX,
  emptyDistractor,
  emptyPair,
  matchingOptions,
  pairHasImage,
  type DistractorDraft,
  type PairDraft,
  type QuestionErrors,
  type QuestionForm,
} from './questionForm'
import { PairArrowIcon, PairTurnIcon, TrashIcon } from './quizIcons'

type MatchingForm = QuestionForm & { kind: 'matching' }

/** คอลัมน์ของแถวบนจอใหญ่ [ซ้าย][ปุ่มรูป][→][ขวา][ลบ] — หัวคอลัมน์ / แถวคู่ / แถวตัวหลอกใช้ชุดเดียวกันให้ตรงแนว */
const DESKTOP_COLUMNS = 'lg:grid-cols-[minmax(0,1fr)_46px_24px_minmax(0,1.4fr)_40px]'

export type MatchingPairsProps = {
  form: MatchingForm
  errors: QuestionErrors
  /** กดไม่ได้ (ถูกล็อก / กำลังบันทึก) */
  disabled: boolean
  /** ถูกล็อก — ซ่อนปุ่มเพิ่ม / ลบ / รูป */
  locked: boolean
  /** รหัส error → ข้อความ (ตัวแก้เป็นคนแปล — รหัสกลาง / ข้อความของหน้านี้ / รหัสไฟล์) */
  message: (code: string | undefined) => string | undefined
  onChange: (next: QuestionForm, clear: (current: QuestionErrors) => QuestionErrors) => void
  /** เปิดหน้าต่างเลือกรูปให้ฝั่งซ้ายของคู่นี้ */
  onPickImage: (key: string) => void
  /** ขอให้ตัวแก้โฟกัสช่อง / ปุ่มที่มี data-focus นี้หลังวาดใหม่ */
  requestFocus: (target: string) => void
}

export function MatchingPairs({
  form,
  errors,
  disabled,
  locked,
  message,
  onChange,
  onPickImage,
  requestFocus,
}: MatchingPairsProps) {
  const { t } = useTranslation()
  const baseId = useId()
  const pairCount = form.pairs.length
  const options = matchingOptions(form)
  const canRemovePair = pairCount > MATCHING_MIN_PAIRS
  const canAddPair = pairCount < MATCHING_MAX_PAIRS
  // ตัวเลือกที่ผู้เรียนเห็นครบ 10 แล้ว → เพิ่มตัวหลอกไม่ได้ (ตัวหลอกใหม่จะทำให้เกิน)
  const canAddDistractor = options.length < MATCHING_MAX_OPTIONS

  /** ล้าง error ของแถวหนึ่ง (+ error ของทั้งข้อ — จำนวนตัวเลือกอาจเปลี่ยนแล้ว) */
  const clearRow = (key: string) => (current: QuestionErrors) => {
    const without = (record: Record<string, string> | undefined) => {
      const next = { ...record }
      delete next[key]
      return next
    }
    return {
      ...current,
      pairs: undefined,
      pairLeft: without(current.pairLeft),
      pairAlt: without(current.pairAlt),
      pairRight: without(current.pairRight),
      distractor: without(current.distractor),
    }
  }

  function patchPair(key: string, patch: Partial<PairDraft>) {
    const pairs = form.pairs.map((pair) => (pair.key === key ? { ...pair, ...patch } : pair))
    onChange({ ...form, pairs }, clearRow(key))
  }

  function patchDistractor(key: string, patch: Partial<DistractorDraft>) {
    const distractors = form.distractors.map((item) => (item.key === key ? { ...item, ...patch } : item))
    onChange({ ...form, distractors }, clearRow(key))
  }

  function addPair() {
    if (disabled || !canAddPair) return
    const pair = emptyPair()
    requestFocus(`left:${pair.key}`)
    onChange({ ...form, pairs: [...form.pairs, pair] }, (current) => ({ ...current, pairs: undefined }))
  }

  function removePair(index: number) {
    if (disabled || !canRemovePair) return
    const removed = form.pairs[index]
    if (!removed) return
    const pairs = form.pairs.filter((_, i) => i !== index)
    // ช่องที่โฟกัสอยู่หายไป → โฟกัสฝั่งซ้ายของคู่ที่ขึ้นมาแทน (หรือคู่สุดท้าย)
    const next = pairs[Math.min(index, pairs.length - 1)]
    if (next) requestFocus(`left:${next.key}`)
    onChange({ ...form, pairs }, clearRow(removed.key))
  }

  function addDistractor() {
    if (disabled || !canAddDistractor) return
    const item = emptyDistractor()
    requestFocus(`dist:${item.key}`)
    onChange({ ...form, distractors: [...form.distractors, item] }, (current) => ({
      ...current,
      pairs: undefined,
    }))
  }

  function removeDistractor(index: number) {
    if (disabled) return
    const removed = form.distractors[index]
    if (!removed) return
    const distractors = form.distractors.filter((_, i) => i !== index)
    // ไม่มีตัวหลอกเหลือ → โฟกัสปุ่มเพิ่มตัวหลอก (สิ่งที่อยู่ถัดไปในส่วนนี้)
    const next = distractors[Math.min(index, distractors.length - 1)]
    requestFocus(next ? `dist:${next.key}` : 'add-distractor')
    onChange({ ...form, distractors }, clearRow(removed.key))
  }

  /** เอารูปออก: รูปที่เพิ่งเลือก = ทิ้ง ; รูปที่บันทึกไว้ = สั่งลบตอนบันทึก (remove_image) */
  function removeImage(pair: PairDraft) {
    if (disabled) return
    // ปุ่มที่กดหายไปพร้อมรูป → โฟกัสปุ่มใส่รูปที่กลับมาในคู่เดิม
    requestFocus(`image:${pair.key}`)
    patchPair(pair.key, { newImage: null, removeImage: pair.imageLink !== null })
  }

  /** ข้อความ error ของตัวหลอกที่ซ้ำคำตอบ: บอกว่าซ้ำกับคู่ไหน (board "ข้อความเตือนเมื่อบันทึกไม่ได้") */
  function distractorMessage(item: DistractorDraft, code: string | undefined): string | undefined {
    if (code !== 'distractor_matches_answer') return message(code)
    const text = item.text.trim()
    const numbers = form.pairs.flatMap((pair, index) => (pair.rightText.trim() === text ? [index + 1] : []))
    if (numbers.length === 0) return message(code)
    // รวมเลขคู่เป็นรายการ "1 และ 3" / "1, 2 และ 4" ผ่านข้อความใน th.ts (ภาษาอื่นเรียงต่างได้ — กฎ i18n ข้อ 2)
    // ทำไมไม่ใช้ Intl.ListFormat('th'): ภาษาไทยได้ "1และ3" ไม่มีช่องว่าง อ่านยาก
    const last = numbers[numbers.length - 1]
    const pairs =
      numbers.length === 1
        ? String(last)
        : t('quizzes.numberList', { items: numbers.slice(0, -1).join(', '), last })
    return t('quizzes.distractorMatchesAnswer', { text, pairs })
  }

  /** ปัญหาของทั้งข้อ (แสดงในกล่องตัวเลือกที่ผู้เรียนเห็น) — จำนวนตัวเลือกน้อย / มากเกินบอกวิธีแก้ต่างกัน */
  function groupMessage(): string | undefined {
    if (errors.pairs !== 'option_count_invalid') return message(errors.pairs)
    return options.length < MATCHING_MIN_OPTIONS ? t('quizzes.optionsTooFew') : t('quizzes.optionsTooMany')
  }
  const groupError = groupMessage()
  const groupErrorId = `${baseId}-group-error`

  return (
    <div className="flex flex-col gap-6">
      {/* ── คู่ที่ถูกต้อง ── */}
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-1 p-0 text-[15px] font-semibold">
          {t('quizzes.matchingPairsLegend', { count: pairCount })}
        </legend>
        <p className="m-0 text-[13.5px] leading-[1.55] text-ink-muted lg:hidden">
          {t('quizzes.matchingMobileHint')}
        </p>
        <div
          className={`grid gap-2 text-[13px] text-ink-muted max-lg:hidden ${DESKTOP_COLUMNS}`}
          aria-hidden="true"
        >
          <span className="col-span-3">{t('quizzes.matchingLeftHeader')}</span>
          <span>{t('quizzes.matchingRightHeader')}</span>
        </div>

        <div className="flex flex-col gap-2.5 lg:gap-2">
          {form.pairs.map((pair, index) => (
            <PairRow
              key={pair.key}
              pair={pair}
              number={index + 1}
              baseId={baseId}
              disabled={disabled}
              locked={locked}
              canRemove={canRemovePair}
              leftError={message(errors.pairLeft?.[pair.key])}
              altError={message(errors.pairAlt?.[pair.key])}
              rightError={message(errors.pairRight?.[pair.key])}
              onPatch={(patch) => patchPair(pair.key, patch)}
              onPickImage={() => {
                if (!disabled) onPickImage(pair.key)
              }}
              onRemoveImage={() => removeImage(pair)}
              onRemove={() => removePair(index)}
            />
          ))}
        </div>

        {!locked && (
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              data-focus="add-pair"
              className={`h-10 text-[13.5px] ${LOCKED}`}
              aria-disabled={disabled || !canAddPair || undefined}
              onClick={addPair}
            >
              <PlusIcon />
              {t('quizzes.addPair')}
            </Button>
            <span className="text-[13.5px] text-ink-muted">
              {canAddPair
                ? t('quizzes.pairsLeft', { count: MATCHING_MAX_PAIRS - pairCount })
                : t('quizzes.pairsFull')}
            </span>
          </div>
        )}
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-[13.5px] leading-[1.55] text-ink-muted">
          <li>{t('quizzes.matchingHintSingle')}</li>
          <li>{t('quizzes.matchingHintDuplicate')}</li>
          <li>{t('quizzes.matchingHintRightText')}</li>
        </ul>
      </fieldset>

      {/* ── ตัวเลือกหลอก ── */}
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-1 p-0 text-[15px] font-semibold">
          {t('quizzes.distractorsLegend')}{' '}
          <span className="font-normal text-ink-muted">{t('quizzes.distractorsOptional')}</span>
        </legend>
        <p className="m-0 text-[13.5px] leading-[1.55] text-ink-muted">{t('quizzes.distractorsHint')}</p>
        {form.distractors.map((item, index) => {
          const number = index + 1
          const error = distractorMessage(item, errors.distractor?.[item.key])
          const errorId = `${baseId}-${item.key}-error`
          return (
            <div key={item.key} className="flex flex-col gap-1">
              <div className={`flex items-center gap-2 lg:grid ${DESKTOP_COLUMNS}`}>
                {/* มือถือ = ป้ายเม็ดยา ; จอใหญ่ = ข้อความชิดขวาในช่องฝั่งซ้าย ให้ช่องกรอกตรงกับคอลัมน์ฝั่งขวา */}
                <span
                  aria-hidden="true"
                  className={
                    'inline-flex h-7 shrink-0 items-center rounded-full bg-track px-2.5 text-[12.5px] font-semibold ' +
                    'whitespace-nowrap text-ink-muted lg:col-span-3 lg:h-auto lg:justify-self-end lg:bg-transparent ' +
                    'lg:px-1 lg:text-[13.5px] lg:font-normal'
                  }
                >
                  {t('quizzes.noPair')}
                </span>
                <input
                  data-focus={`dist:${item.key}`}
                  aria-label={t('quizzes.distractorLabel', { number })}
                  maxLength={PAIR_TEXT_MAX}
                  autoComplete="off"
                  disabled={disabled}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                  className={`${INPUT} grow ${error ? 'border-danger' : 'border-field'}`}
                  value={item.text}
                  onChange={(event) => patchDistractor(item.key, { text: event.target.value })}
                />
                {!locked && (
                  <button
                    type="button"
                    className={ICON_REMOVE_BUTTON}
                    aria-label={t('quizzes.removeDistractor', { number })}
                    aria-disabled={disabled || undefined}
                    onClick={() => removeDistractor(index)}
                  >
                    <TrashIcon />
                  </button>
                )}
              </div>
              {error && <FieldError id={errorId}>{error}</FieldError>}
            </div>
          )
        })}
        {!locked && (
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              data-focus="add-distractor"
              className={`h-10 text-[13.5px] ${LOCKED}`}
              aria-disabled={disabled || !canAddDistractor || undefined}
              onClick={addDistractor}
            >
              <PlusIcon />
              {t('quizzes.addDistractor')}
            </Button>
            {!canAddDistractor && (
              <span className="text-[13.5px] text-ink-muted">{t('quizzes.distractorsFull')}</span>
            )}
          </div>
        )}
        <p className="m-0 text-[13.5px] leading-[1.55] text-ink-muted">{t('quizzes.distractorsLimitHint')}</p>
      </fieldset>

      {/* ── ตัวเลือกที่ผู้เรียนจะเห็น (คำนวณสดจากฟอร์ม) — กล่องแดงเมื่อจำนวนไม่ผ่านตอนบันทึก ── */}
      <section
        aria-labelledby={`${baseId}-options`}
        aria-describedby={groupError ? groupErrorId : undefined}
        className={
          'flex flex-col gap-3 rounded-[12px] border px-4 py-3.5 ' +
          (groupError ? 'border-bad-line bg-bad-soft' : 'border-line bg-canvas-soft')
        }
      >
        <h3
          id={`${baseId}-options`}
          className={`m-0 flex flex-wrap items-baseline gap-x-2 text-[15px] font-semibold ${groupError ? 'text-bad' : ''}`}
        >
          {t('quizzes.optionsTitle', { count: options.length })}
          <span className="text-[13.5px] font-normal text-ink-muted">{t('quizzes.optionsHint')}</span>
        </h3>
        {options.length > 0 ? (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {options.map((option) => (
              <li
                key={option.text}
                className="inline-flex h-[34px] max-w-full items-center gap-2 rounded-control border border-line-strong bg-surface px-[11px]"
              >
                {/* ค่าในข้อจับคู่มักเป็นโค้ด (int, "5") — ตัวอักษรแบบโค้ดให้เห็นเครื่องหมายชัด (ตาม board) */}
                <span className="truncate font-mono text-sm font-semibold text-ink">
                  {withoutCodeMarks(option.text)}
                </span>
                <span className="shrink-0 text-[12.5px] text-ink-muted">
                  {option.pairNumbers.length > 1
                    ? t('quizzes.optionUsedBy', { count: option.pairNumbers.length })
                    : option.pairNumbers.length === 1
                      ? t('quizzes.optionPair', { number: option.pairNumbers[0] })
                      : t('quizzes.optionDistractor')}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-[13.5px] text-ink-muted">{t('quizzes.optionsEmpty')}</p>
        )}
        {groupError && (
          <p id={groupErrorId} role="alert" className="m-0 text-[14px] leading-[1.55] text-bad">
            {groupError}
          </p>
        )}
      </section>
    </div>
  )
}

/** คู่ 1 คู่ — มือถือเป็นการ์ด / จอใหญ่เป็นแถวเดียว (ดูภาพหัวไฟล์) */
function PairRow({
  pair,
  number,
  baseId,
  disabled,
  locked,
  canRemove,
  leftError,
  altError,
  rightError,
  onPatch,
  onPickImage,
  onRemoveImage,
  onRemove,
}: {
  pair: PairDraft
  number: number
  baseId: string
  disabled: boolean
  locked: boolean
  canRemove: boolean
  leftError: string | undefined
  altError: string | undefined
  rightError: string | undefined
  onPatch: (patch: Partial<PairDraft>) => void
  onPickImage: () => void
  onRemoveImage: () => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const hasImage = pairHasImage(pair)
  const ids = {
    left: `${baseId}-${pair.key}-left-error`,
    right: `${baseId}-${pair.key}-right-error`,
    alt: `${baseId}-${pair.key}-alt`,
    altError: `${baseId}-${pair.key}-alt-error`,
    // คำอธิบายใต้ช่อง (ขั้น 5.9 ง) — เฉพาะเมื่อฝั่งซ้ายมีรูป
    leftHint: `${baseId}-${pair.key}-left-hint`,
    altHint: `${baseId}-${pair.key}-alt-hint`,
  }

  const leftInput = (
    <input
      data-focus={`left:${pair.key}`}
      aria-label={t('quizzes.pairLeftLabel', { number })}
      placeholder={hasImage ? t('quizzes.choiceTextOptional') : undefined}
      maxLength={PAIR_TEXT_MAX}
      autoComplete="off"
      disabled={disabled}
      aria-invalid={leftError ? true : undefined}
      aria-describedby={
        [leftError && ids.left, hasImage && ids.leftHint].filter(Boolean).join(' ') || undefined
      }
      className={`${INPUT} ${hasImage ? 'h-10 text-sm' : ''} ${leftError ? 'border-danger' : 'border-field'}`}
      value={pair.leftText}
      onChange={(event) => onPatch({ leftText: event.target.value })}
    />
  )

  return (
    <div
      role="group"
      aria-label={t('quizzes.pairNumber', { number })}
      className={
        'grid grid-cols-[28px_minmax(0,1fr)_46px] gap-2 rounded-[12px] border border-line bg-surface p-3 ' +
        `lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 ${DESKTOP_COLUMNS} ` +
        (hasImage ? 'items-start' : 'items-center')
      }
    >
      {/* หัวการ์ด "คู่ที่ N" — มือถือเท่านั้น (จอใหญ่ลำดับแถวบอกอยู่แล้ว ; กลุ่มมีชื่อให้โปรแกรมอ่านหน้าจอ) */}
      <span
        aria-hidden="true"
        className="col-span-2 row-start-1 text-[13.5px] font-semibold text-ink-muted lg:hidden"
      >
        {t('quizzes.pairNumber', { number })}
      </span>

      {hasImage ? (
        // ฝั่งซ้ายเป็นรูป: รูป → ป้ายรอบันทึก → ข้อความ → คำอธิบายรูป → เปลี่ยน / เอาออก (เรียงแบบการ์ดรูปของปรนัย)
        <div className="col-span-3 row-start-2 flex min-w-0 flex-col gap-2 lg:col-span-2 lg:row-start-1">
          <ImageThumb file={pair.newImage} link={pair.removeImage ? null : pair.imageLink} />
          {pair.newImage && (
            <StatusBadge tone="mute" size="sm" className="self-start">
              {t('quizzes.choiceImagePending')}
            </StatusBadge>
          )}
          <div className="flex flex-col gap-1">
            {leftInput}
            <p id={ids.leftHint} className="m-0 text-[12.5px] leading-[1.5] text-ink-muted">
              {t('quizzes.pairLeftTextHint')}
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={ids.alt} className="text-[13.5px] font-semibold">
              {t('quizzes.choiceAltLabel')}{' '}
              <span className="font-normal text-ink-muted">{t('quizzes.choiceAltOptional')}</span>
            </label>
            <input
              id={ids.alt}
              data-focus={`alt:${pair.key}`}
              aria-label={t('quizzes.pairAltLabelFull', { number })}
              maxLength={IMAGE_ALT_MAX}
              autoComplete="off"
              disabled={disabled}
              aria-invalid={altError ? true : undefined}
              aria-describedby={
                [altError && ids.altError, ids.altHint].filter(Boolean).join(' ') || undefined
              }
              className={`${INPUT} h-10 text-sm ${altError ? 'border-danger' : 'border-field'}`}
              value={pair.imageAlt}
              onChange={(event) => onPatch({ imageAlt: event.target.value })}
            />
            {altError && <FieldError id={ids.altError}>{altError}</FieldError>}
            <p id={ids.altHint} className="m-0 text-[12.5px] leading-[1.5] text-ink-muted">
              {t('quizzes.imageAltHint')}
            </p>
          </div>
          {!locked && (
            <div className="-ml-2 flex flex-wrap gap-x-3">
              <Button
                variant="text"
                className={`h-10 ${LOCKED}`}
                aria-label={t('quizzes.pairChangeImageLabel', { number })}
                aria-disabled={disabled || undefined}
                onClick={onPickImage}
              >
                {t('quizzes.choiceChangeImage')}
              </Button>
              <Button
                variant="danger-text"
                className={`h-10 ${LOCKED}`}
                aria-label={t('quizzes.pairRemoveImageLabel', { number })}
                aria-disabled={disabled || undefined}
                onClick={onRemoveImage}
              >
                {t('quizzes.choiceRemoveImage')}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div
            className={`row-start-2 lg:row-start-1 ${locked ? 'col-span-3 lg:col-span-2' : 'col-span-2 lg:col-span-1'}`}
          >
            {leftInput}
          </div>
          {!locked && (
            <button
              type="button"
              data-focus={`image:${pair.key}`}
              className={`${IMAGE_BUTTON} row-start-2 lg:row-start-1`}
              aria-label={t('quizzes.pairAddImage', { number })}
              aria-disabled={disabled || undefined}
              onClick={onPickImage}
            >
              <ContentKindIcon kind="image" size={18} />
            </button>
          )}
        </>
      )}

      {/* ลูกศรบอกว่าฝั่งขวาคือคำตอบของฝั่งซ้าย: มือถือ ↳ / จอใหญ่ →
          คู่ที่มีรูป (แถวสูง เรียงชิดบน): ลูกศรชิดบนระดับเดียวกับช่องฝั่งขวา — ถ้าจัดกึ่งกลางแถว ลูกศรลอยห่างจาก
          ช่องฝั่งขวาที่อยู่บนสุด (พบตอนทดสอบใน Chrome ขั้น 5.5 ข) ; 14px = (ช่อง 46 − ไอคอน 18) / 2 */}
      <span
        aria-hidden="true"
        className={
          'row-start-3 flex justify-center text-brand lg:col-start-3 lg:row-start-1 ' +
          (hasImage ? 'self-center lg:mt-[14px] lg:self-start' : '')
        }
      >
        <span className="lg:hidden">
          <PairTurnIcon />
        </span>
        <span className="max-lg:hidden">
          <PairArrowIcon />
        </span>
      </span>
      <input
        aria-label={t('quizzes.pairRightLabel', { number })}
        maxLength={PAIR_TEXT_MAX}
        autoComplete="off"
        disabled={disabled}
        aria-invalid={rightError ? true : undefined}
        aria-describedby={rightError ? ids.right : undefined}
        className={`${INPUT} col-span-2 row-start-3 lg:col-span-1 lg:col-start-4 lg:row-start-1 ${rightError ? 'border-danger' : 'border-field'}`}
        value={pair.rightText}
        onChange={(event) => onPatch({ rightText: event.target.value })}
      />
      {!locked && (
        <button
          type="button"
          className={`${ICON_REMOVE_BUTTON} col-start-3 row-start-1 -my-2 justify-self-end lg:col-start-5 lg:my-0 lg:justify-self-auto`}
          aria-label={t('quizzes.removePair', { number })}
          aria-disabled={disabled || !canRemove || undefined}
          onClick={onRemove}
        >
          <TrashIcon />
        </button>
      )}

      {(leftError || rightError) && (
        <div className="col-span-full flex flex-col gap-1">
          {leftError && <FieldError id={ids.left}>{leftError}</FieldError>}
          {rightError && <FieldError id={ids.right}>{rightError}</FieldError>}
        </div>
      )}
    </div>
  )
}
