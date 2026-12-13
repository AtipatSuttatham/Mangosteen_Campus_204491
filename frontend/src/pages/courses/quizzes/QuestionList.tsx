/**
 * รายการคำถามด้านซ้ายของแท็บคำถาม (จอใหญ่) + ปุ่มเพิ่มคำถาม (ขั้น 5.5 ก2)
 * หน้าตาตาม board "แก้คำถาม — ปรนัย 2–6 ตัวเลือก" แถวก้อน 5
 *
 *   คำถาม 6 ข้อ · รวม 9 คะแนน
 *   ▌1  ข้อใดคือผลลัพธ์ของ print(2 ** 3)        [↑][↓]   ← ข้อที่เลือกอยู่: ขีดม่วงด้านซ้าย พื้นจาง
 *       ปรนัย · 1 คะแนน
 *    2  …
 *   เพิ่มคำถาม
 *   [+ ปรนัย] [+ ถูก/ผิด]
 *
 * - กดที่ข้อ = เลือกข้อนั้นมาแก้ (แท็บถามก่อนถ้าข้อเดิมแก้ค้างไว้) ; ข้อที่เลือกมี aria-current
 * - ลูกศร ↑ ↓ อยู่นอกปุ่มเลือก (ปุ่มซ้อนในปุ่มไม่ได้ตามมาตรฐาน HTML)
 * - ระหว่างรอผลการเลื่อน ปุ่มใช้ aria-disabled (กติกาโฟกัส กภ1) ; เลื่อนเสร็จคืนโฟกัสให้ลูกศรที่กด —
 *   ถึงบนสุด / ล่างสุดแล้ว → ลูกศรอีกตัวของข้อเดียวกัน (แบบ RowControls ของแท็บเนื้อหา)
 * - ล็อก (มีผู้เรียนทำแล้ว / ดูอย่างเดียว): ไม่มีลูกศรและไม่มีส่วนเพิ่มคำถาม (board "คำถามถูกล็อก")
 * - เมนูเพิ่มคำถามมีเฉพาะชนิดที่ตัวแก้ทำได้แล้ว (ปรนัย / ถูก-ผิด) — จับคู่เพิ่มในขั้น 5.5 ข
 */
import { useEffect, useRef, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuizQuestion } from '../../../api/quizzes'
import { Button } from '../../../components/ui'
import { ArrowDownIcon, ArrowUpIcon } from '../content/contentIcons'
import { LOCKED } from '../content/RowControls'
import { PlusIcon } from '../icons'
import { ADDABLE_TYPES, questionPreview, type EditableType } from './questionForm'
import { formatPoints, questionPointsLabel, questionTypeName } from './quizLabels'

/** ปุ่มไอคอน ↑ ↓ 36px (เล็กกว่าแถวเนื้อหาเล็กน้อย — รายการแคบ 340px) */
const ARROW =
  'inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 ' +
  'bg-transparent p-0 text-brand not-disabled:not-aria-disabled:hover:bg-track disabled:cursor-not-allowed ' +
  'disabled:text-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
  LOCKED

/** ปุ่มเพิ่มคำถามแต่ละชนิด (ใช้ทั้งท้ายรายการ และในส่วน "+" บนมือถือ) */
export function AddQuestionButtons({
  disabled,
  onAdd,
}: {
  disabled: boolean
  onAdd: (type: EditableType) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="grid grid-cols-2 gap-2">
      {ADDABLE_TYPES.map((type) => (
        <Button
          key={type}
          variant="secondary"
          className={`h-10 justify-start px-3 text-[13.5px] ${LOCKED}`}
          aria-disabled={disabled || undefined}
          aria-label={t('quizzes.addQuestionLabel', { type: questionTypeName(t, type) })}
          onClick={() => {
            if (!disabled) onAdd(type)
          }}
        >
          <PlusIcon />
          {questionTypeName(t, type)}
        </Button>
      ))}
    </div>
  )
}

export type QuestionListProps = {
  questions: QuizQuestion[]
  totalPoints: string
  /** รหัสข้อที่เลือก ; 'new' = ข้อใหม่ที่ยังไม่บันทึก ; null = ไม่ได้เลือก */
  selected: number | 'new' | null
  newType: EditableType | null
  locked: boolean
  /** ระหว่างรอผล (เลื่อน / ลบ) → ปุ่มกดไม่ได้แต่ยังรับโฟกัส */
  busy: boolean
  headingRef: Ref<HTMLHeadingElement>
  onSelect: (id: number | 'new') => void
  onMove: (question: QuizQuestion, direction: 'up' | 'down') => void
  onAdd: (type: EditableType) => void
}

export function QuestionList({
  questions,
  totalPoints,
  selected,
  newType,
  locked,
  busy,
  headingRef,
  onSelect,
  onMove,
  onAdd,
}: QuestionListProps) {
  const { t } = useTranslation()
  const arrows = useRef(new Map<string, HTMLButtonElement>())
  /** ลูกศรที่เพิ่งกด — คืนโฟกัสหลังเลื่อนเสร็จ */
  const moved = useRef<{ id: number; direction: 'up' | 'down' } | null>(null)

  useEffect(() => {
    if (busy || moved.current === null) return
    const { id, direction } = moved.current
    moved.current = null
    const index = questions.findIndex((question) => question.id === id)
    if (index < 0) return
    const atEdge = direction === 'up' ? index === 0 : index === questions.length - 1
    const target = atEdge ? (direction === 'up' ? 'down' : 'up') : direction
    arrows.current.get(`${id}-${target}`)?.focus()
  }, [busy, questions])

  function move(question: QuizQuestion, direction: 'up' | 'down') {
    if (busy) return
    moved.current = { id: question.id, direction }
    onMove(question, direction)
  }

  const arrowRef = (key: string) => (element: HTMLButtonElement | null) => {
    if (element) arrows.current.set(key, element)
    else arrows.current.delete(key)
  }

  const itemClass = (active: boolean) =>
    'flex items-start gap-1 border-l-[3px] py-2.5 pr-2 pl-3 ' +
    (active ? 'border-brand bg-canvas' : 'border-transparent')

  return (
    <section className="flex flex-col overflow-hidden rounded-card border border-line bg-surface">
      <div className="border-b border-line-soft px-4 py-3.5">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="m-0 font-display text-lg font-semibold focus-visible:outline-2 focus-visible:outline-accent"
        >
          {t('quizzes.questionsHeading', { count: questions.length })}
        </h2>
        <p className="m-0 text-[13.5px] text-ink-muted">
          {t('quizzes.questionsTotal', { points: formatPoints(totalPoints) })}
        </p>
      </div>
      <ol className="m-0 flex list-none flex-col divide-y divide-line-soft p-0">
        {questions.map((question, index) => {
          const active = selected === question.id
          const number = index + 1
          return (
            <li key={question.id} className={itemClass(active)}>
              <button
                type="button"
                aria-current={active || undefined}
                onClick={() => onSelect(question.id)}
                className={
                  'flex min-w-0 grow cursor-pointer gap-2.5 rounded-control border-0 bg-transparent p-1 text-left ' +
                  'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent'
                }
              >
                <span
                  className={
                    'w-5 shrink-0 font-display text-[17px] leading-[1.4] font-semibold ' +
                    (active ? 'text-brand' : 'text-ink-muted')
                  }
                >
                  {number}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="line-clamp-2 text-[14.5px] leading-[1.45] text-ink">
                    {questionPreview(question.text) || '—'}
                  </span>
                  <span className="text-[12.5px] text-ink-muted">
                    {questionTypeName(t, question.question_type)} · {questionPointsLabel(t, question.points)}
                  </span>
                </span>
              </button>
              {!locked && (
                <span className="flex shrink-0 flex-col">
                  <button
                    ref={arrowRef(`${question.id}-up`)}
                    type="button"
                    className={ARROW}
                    aria-label={t('quizzes.moveQuestionUp', { number })}
                    disabled={index === 0}
                    aria-disabled={busy || undefined}
                    onClick={() => move(question, 'up')}
                  >
                    <ArrowUpIcon />
                  </button>
                  <button
                    ref={arrowRef(`${question.id}-down`)}
                    type="button"
                    className={ARROW}
                    aria-label={t('quizzes.moveQuestionDown', { number })}
                    disabled={index === questions.length - 1}
                    aria-disabled={busy || undefined}
                    onClick={() => move(question, 'down')}
                  >
                    <ArrowDownIcon />
                  </button>
                </span>
              )}
            </li>
          )
        })}
        {newType && (
          <li className={itemClass(selected === 'new')}>
            <button
              type="button"
              aria-current={selected === 'new' || undefined}
              onClick={() => onSelect('new')}
              className={
                'flex min-w-0 grow cursor-pointer gap-2.5 rounded-control border-0 bg-transparent p-1 text-left ' +
                'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent'
              }
            >
              <span className="w-5 shrink-0 font-display text-[17px] leading-[1.4] font-semibold text-brand">
                {questions.length + 1}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[14.5px] leading-[1.45] font-semibold text-ink">
                  {t('quizzes.newQuestion')}
                </span>
                <span className="text-[12.5px] text-ink-muted">
                  {questionTypeName(t, newType)} · {t('quizzes.newQuestionUnsaved')}
                </span>
              </span>
            </button>
          </li>
        )}
      </ol>
      {!locked && (
        <div className="flex flex-col gap-2 border-t border-line-soft px-4 py-3.5">
          <h3 className="m-0 text-[13.5px] font-semibold text-ink-muted">{t('quizzes.addQuestion')}</h3>
          <AddQuestionButtons disabled={busy || newType !== null} onAdd={onAdd} />
        </div>
      )}
    </section>
  )
}
