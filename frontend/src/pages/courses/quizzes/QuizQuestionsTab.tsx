/**
 * แท็บคำถามของหน้าแบบทดสอบ /courses/:courseId/quizzes/:quizId/questions (UC-10 — ขั้น 5.5 ก2)
 * หน้าตาตาม board แถวก้อน 5: "แก้คำถาม — ปรนัย 2–6 ตัวเลือก", "ถูก/ผิด", "ยังไม่มีคำถาม", "คำถามถูกล็อก",
 * "แก้คำถาม (มือถือ)"
 *
 *   จอใหญ่ (≥ 1024px)                              มือถือ
 *   ┌ รายการ 340px ─┐ ┌ ตัวแก้ข้อที่เลือก ──────┐     [ข้อ 1 ปรนัย (1 คะแนน) ⌄] [+]
 *   │ QuestionList  │ │ QuestionEditor         │     ┌ ตัวแก้ ─────────────┐
 *   └───────────────┘ └────────────────────────┘     └─────────────────────┘
 *
 * - เลือกทีละข้อ ; ข้อที่แก้ค้างไว้ยังไม่บันทึก → ถามก่อนเปลี่ยนข้อ (ConfirmDialog) และก่อนออกจากหน้า (useLeaveGuard)
 * - เพิ่มคำถาม = เปิดฟอร์มข้อใหม่ (ยังไม่สร้างในระบบจนกด "บันทึกข้อนี้") — มีข้อใหม่ค้างได้ทีละ 1 ข้อ
 * - ลบ: ถามยืนยัน → ลบ → แถบเขียว "ลบข้อ N แล้ว" + โฟกัสหัวข้อรายการ (สิ่งที่โฟกัสอยู่หายไป — กติกาโฟกัส)
 * - เลื่อน ↑ ↓: backend เรียงเลขใหม่ ; หน้าจอสลับในแคชทันทีแล้วโหลดใหม่ยืนยัน
 * - มีผู้เรียนทำแล้ว (is_locked): แถบส้มบอกเหตุผล + ทุกอย่างดูอย่างเดียว (backend ตอบ 409 quiz_locked ถ้าส่งมา)
 * - ผู้ดูแลระบบ / วิชาที่ปิดแล้ว: ดูอย่างเดียว ไม่มีแถบส้ม (หัวหน้ามีแถบ "กำลังจัดการแทนผู้สอน" อยู่แล้ว)
 * - หลังบันทึก / ลบ / เลื่อน: อัปเดตแคชของชุดนี้ทันที + refreshQuizzes ให้จำนวนข้อ / คะแนนรวมในหัวหน้า
 *   และแท็บแบบทดสอบของวิชาตรงกับระบบ
 * - ขั้น 5.5 ก3: ไฟล์ประกอบโจทย์เปลี่ยน → แก้แคชของข้อนั้น (ไม่ต้องโหลดใหม่ — ไม่กระทบจำนวนข้อ / คะแนน) ;
 *   กำลังส่งไฟล์ → ถามก่อนเปลี่ยนข้อ / ออกจากหน้า (ไปต่อ = หยุดส่ง)
 *   ข้อใหม่ที่ระบบบันทึกให้ตอนแนบไฟล์ (คท3) ใช้ตัวแก้ตัวเดิมต่อ (key ไม่เปลี่ยน) — ถ้าสร้างตัวแก้ใหม่
 *   ไฟล์ที่กำลังส่งจะถูกยกเลิกกลางทาง
 */
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  deleteQuestion,
  moveQuestion,
  type QuizDetail,
  type QuizMedia,
  type QuizQuestion,
} from '../../../api/quizzes'
import { Button, ConfirmDialog, Markdown, Select } from '../../../components/ui'
import { useLeaveGuard } from '../../../lib/useLeaveGuard'
import { Notice, type NoticeValue } from '../courseBits'
import { quizKey, refreshQuizzes } from '../courseCache'
import { LockIcon, PlusIcon } from '../icons'
import { apiMessage } from '../settings/useSettingsActions'
import { QuestionEditor } from './QuestionEditor'
import { AddQuestionButtons, QuestionList } from './QuestionList'
import { ADDABLE_TYPES, isEditableType, type EditableType } from './questionForm'
import { QuizTile } from './quizIcons'
import { questionPointsLabel, questionTypeName } from './quizLabels'
import { useQuizPage, useReportUnsaved } from './useQuizPage'

/** ข้อที่เลือก: ข้อที่บันทึกแล้ว / ข้อใหม่ชนิดหนึ่ง */
type Selection = { kind: 'question'; id: number } | { kind: 'new'; type: EditableType }

export default function QuizQuestionsTab() {
  const { t } = useTranslation()
  const { course, quiz, readOnly } = useQuizPage()
  const queryClient = useQueryClient()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const mobileSelectRef = useRef<HTMLSelectElement>(null)
  /**
   * ขอย้ายโฟกัสไปหัวรายการหลังหน้าจอวาดใหม่เสร็จ (ลบข้อ / ทิ้งข้อใหม่ — ปุ่มที่โฟกัสอยู่หายไป)
   * ต้องรอใน useEffect ไม่สั่งทันที: หน้าต่างยืนยันลบปิดตัวในรอบวาดถัดไปแล้วคืนโฟกัสให้ปุ่ม "ลบข้อนี้"
   * ที่ถูกถอดไปแล้ว → โฟกัสตกไปที่ body (พบตอนทดสอบใน Chrome ขั้น 5.5 ก2)
   */
  const focusListNext = useRef(false)
  const mobileSelectId = useId()
  const addPanelId = useId()

  const locked = readOnly || quiz.is_locked

  const [selection, setSelection] = useState<Selection | null>(null)
  // เลขรอบของข้อใหม่ — ใช้เป็น key ให้ตัวแก้เริ่มฟอร์มว่างใหม่ทุกครั้งที่กดเพิ่ม
  const [newRound, setNewRound] = useState(0)
  /**
   * ข้อที่เพิ่งสร้าง (ทั้งก้อน) — ตัวแก้ตัวเดิมทำงานต่อ (key เดิม) และใส่ไว้ในรายการจนแคชมีข้อนี้แล้ว
   * ทำไมต้องเก็บทั้งก้อน: แคชของ React Query แจ้งหน้าจอช้ากว่า state ของหน้านี้ 1 รอบวาด — ถ้าใช้แค่รหัส
   * รอบนั้นหาข้อไม่เจอ → หน้าจอกระพริบไปข้อ 1 แล้วตัวแก้ถูกสร้างใหม่ (ไฟล์ที่ระบบบันทึกข้อให้ก่อนส่ง
   * ถูกยกเลิกกลางทาง — พบตอนเขียน test ขั้น 5.5 ก3)
   */
  const [justCreated, setJustCreatedQuestion] = useState<QuizQuestion | null>(null)
  const questions = [
    ...quiz.questions,
    ...(justCreated && !quiz.questions.some((question) => question.id === justCreated.id)
      ? [justCreated]
      : []),
  ].sort((a, b) => a.order - b.order)
  const [dirty, setDirty] = useState(false)
  /** ตัวแก้กำลังส่งไฟล์ประกอบโจทย์ */
  const [uploading, setUploading] = useState(false)
  const [pending, setPending] = useState<Selection | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<QuizQuestion | null>(null)
  const [deleteError, setDeleteError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<NoticeValue | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const leave = useLeaveGuard((dirty || uploading) && !locked)
  useReportUnsaved(locked ? null : uploading ? 'upload' : dirty ? 'question' : null)

  // ข้อที่แสดงจริง: ยังไม่ได้เลือก / ข้อที่เลือกถูกลบไปแล้ว (เช่น อีกแท็บลบ) → ข้อแรก
  const firstQuestion = questions[0]
  const lastQuestion = questions[questions.length - 1]
  const current: Selection | null =
    selection?.kind === 'new'
      ? selection
      : selection && questions.some((question) => question.id === selection.id)
        ? selection
        : firstQuestion
          ? { kind: 'question', id: firstQuestion.id }
          : null
  const currentIndex =
    current?.kind === 'question' ? questions.findIndex((question) => question.id === current.id) : -1
  const currentQuestion = questions[currentIndex] ?? null
  const newType = current?.kind === 'new' ? current.type : null

  // effect ของหน้านี้ทำงานหลังหน้าต่างที่ถูกถอดคืนโฟกัสเสร็จแล้ว (React ล้างของเก่าก่อนเริ่ม effect ใหม่)
  useEffect(() => {
    if (!focusListNext.current) return
    focusListNext.current = false
    // มือถือซ่อนรายการ (display: none โฟกัสไม่ได้) → ช่องเลือกข้อแทน
    const heading = headingRef.current
    if (heading && heading.offsetParent !== null) heading.focus()
    else mobileSelectRef.current?.focus()
  })

  const handleDirtyChange = useCallback((value: boolean) => setDirty(value), [])
  const handleUploadingChange = useCallback((value: boolean) => setUploading(value), [])

  /** แก้ข้อมูลชุดนี้ในแคชทันที (หน้าจอเปลี่ยนเลย) — refreshQuizzes ตามหลังเพื่อยืนยันกับระบบ */
  function patchQuiz(update: (questions: QuizQuestion[]) => QuizQuestion[]) {
    queryClient.setQueryData<QuizDetail>(quizKey(course.id, quiz.id), (old) =>
      old ? { ...old, questions: update(old.questions) } : old,
    )
  }

  /** สื่อของข้อหนึ่งเปลี่ยน (ส่วนไฟล์ประกอบโจทย์ของตัวแก้) → แก้แคชทันที */
  function patchMedia(questionId: number, update: (media: QuizMedia[]) => QuizMedia[]) {
    patchQuiz((list) =>
      list.map((question) =>
        question.id === questionId ? { ...question, media: update(question.media) } : question,
      ),
    )
  }

  /** เปลี่ยนข้อ: ข้อเดิมแก้ค้าง / กำลังส่งไฟล์ → ถามก่อน */
  function requestSelect(next: Selection) {
    if ((dirty || uploading) && !locked) {
      setPending(next)
      return
    }
    applySelect(next)
  }

  function applySelect(next: Selection) {
    setDirty(false)
    setUploading(false)
    setJustCreatedQuestion(null)
    setNotice(null)
    if (next.kind === 'new') setNewRound((value) => value + 1)
    setSelection(next)
  }

  function add(type: EditableType) {
    setAddOpen(false)
    requestSelect({ kind: 'new', type })
  }

  function handleSaved(saved: QuizQuestion, created: boolean) {
    patchQuiz((list) =>
      created ? [...list, saved] : list.map((question) => (question.id === saved.id ? saved : question)),
    )
    if (created) {
      setDirty(false)
      setJustCreatedQuestion(saved)
      setSelection({ kind: 'question', id: saved.id })
    }
    void refreshQuizzes(queryClient, course.id, quiz.id)
  }

  /** ทิ้งข้อใหม่ที่ยังไม่บันทึก → กลับไปข้อสุดท้าย (หรือหน้าว่าง) */
  function discardNew() {
    setDirty(false)
    setSelection(lastQuestion ? { kind: 'question', id: lastQuestion.id } : null)
    focusListNext.current = true
  }

  async function runDelete(question: QuizQuestion) {
    if (busy) return
    setBusy(true)
    setNotice(null)
    setDeleteError(undefined)
    const index = questions.findIndex((item) => item.id === question.id)
    try {
      await deleteQuestion(course.id, question.id)
      setConfirmDelete(null)
      patchQuiz((list) => list.filter((item) => item.id !== question.id))
      setJustCreatedQuestion(null)
      // เลือกข้อที่มาแทนที่ (ข้อถัดไปเลื่อนขึ้นมา) หรือข้อก่อนหน้าถ้าลบข้อสุดท้าย
      const rest = questions.filter((item) => item.id !== question.id)
      const next = rest[Math.min(index, rest.length - 1)]
      setDirty(false)
      setSelection(next ? { kind: 'question', id: next.id } : null)
      setNotice({ tone: 'ok', text: t('quizzes.questionDeleted', { number: index + 1 }) })
      focusListNext.current = true
    } catch (caught) {
      // ลบไม่สำเร็จ: หน้าต่างยืนยันยังเปิดอยู่ + ข้อความแดงในหน้าต่าง (ผลขึ้นในส่วนที่กด)
      setDeleteError(apiMessage(caught))
    } finally {
      await refreshQuizzes(queryClient, course.id, quiz.id)
      setBusy(false)
    }
  }

  async function runMove(question: QuizQuestion, direction: 'up' | 'down') {
    if (busy) return
    setBusy(true)
    setNotice(null)
    const index = questions.findIndex((item) => item.id === question.id)
    const other = questions[direction === 'up' ? index - 1 : index + 1]
    try {
      await moveQuestion(course.id, question.id, direction)
      // สลับลำดับในแคชทันที (backend สลับ order กับข้อข้างเคียงแบบเดียวกัน)
      if (other) {
        patchQuiz((list) =>
          list.map((item) =>
            item.id === question.id
              ? { ...item, order: other.order }
              : item.id === other.id
                ? { ...item, order: question.order }
                : item,
          ),
        )
      }
    } catch (caught) {
      setNotice({ tone: 'bad', text: t('quizzes.actionFailed', { reason: apiMessage(caught) }) })
    } finally {
      await refreshQuizzes(queryClient, course.id, quiz.id)
      setBusy(false)
    }
  }

  const number = newType ? questions.length + 1 : currentIndex + 1
  const selectedKey: number | 'new' | null = newType ? 'new' : (currentQuestion?.id ?? null)

  // ── ยังไม่มีคำถาม และไม่ได้กำลังเพิ่ม: board "ยังไม่มีคำถาม" ──
  if (!current) {
    return (
      <div className="flex flex-col gap-3.5">
        {notice && <Notice notice={notice} />}
        <section className="flex flex-col items-center gap-4 rounded-card border border-line bg-surface px-5 py-10 text-center lg:py-14">
          <QuizTile published={false} large />
          <div>
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="m-0 font-display text-xl font-semibold focus-visible:outline-2 focus-visible:outline-accent"
            >
              {t('quizzes.noQuestionsTitle')}
            </h2>
            <p className="m-0 mt-1 max-w-[46ch] text-[15px] leading-[1.6] text-balance text-ink-muted">
              {locked ? t('quizzes.noQuestionsReadOnly') : t('quizzes.noQuestionsBody')}
            </p>
          </div>
          {!locked && (
            <div className="grid w-full max-w-[460px] grid-cols-1 gap-2.5 sm:grid-cols-2">
              {ADDABLE_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-label={t('quizzes.addQuestionLabel', { type: questionTypeName(t, type) })}
                  onClick={() => add(type)}
                  className={
                    'flex cursor-pointer items-center gap-3 rounded-card border border-line-strong bg-surface ' +
                    'px-4 py-3.5 text-left hover:border-brand hover:bg-canvas ' +
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
                  }
                >
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-control bg-track text-brand">
                    <PlusIcon />
                  </span>
                  <span className="flex flex-col">
                    <span className="text-[15px] font-semibold text-ink">{questionTypeName(t, type)}</span>
                    <span className="text-[13px] text-ink-muted">
                      {type === 'mcq'
                        ? t('quizzes.noQuestionsMcqHint')
                        : type === 'true_false'
                          ? t('quizzes.noQuestionsTrueFalseHint')
                          : t('quizzes.noQuestionsMatchingHint')}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3.5">
      {quiz.is_locked && (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-[10px] bg-warn-soft px-3.5 py-3 text-sm leading-[1.55] text-warn"
        >
          <span className="mt-0.5 shrink-0">
            <LockIcon />
          </span>
          <div>
            <p className="m-0 font-semibold">
              {t('quizzes.questionsLockedTitle', { count: quiz.student_count })}
            </p>
            <p className="m-0">{t('quizzes.questionsLockedBody')}</p>
          </div>
        </div>
      )}
      {notice && <Notice notice={notice} />}

      {/* มือถือ: เลือกข้อจากรายการ + ปุ่ม "+" เปิดส่วนเพิ่มคำถาม (board "แก้คำถาม (มือถือ)") */}
      <div className="flex flex-col gap-2 lg:hidden">
        <div className="flex gap-2">
          <label htmlFor={mobileSelectId} className="sr-only">
            {t('quizzes.selectQuestionLabel')}
          </label>
          <Select
            ref={mobileSelectRef}
            id={mobileSelectId}
            className="min-w-0 grow"
            value={selectedKey === null ? '' : String(selectedKey)}
            onChange={(event) =>
              requestSelect(
                event.target.value === 'new' && newType
                  ? { kind: 'new', type: newType }
                  : { kind: 'question', id: Number(event.target.value) },
              )
            }
          >
            {questions.map((question, index) => (
              <option key={question.id} value={String(question.id)}>
                {t('quizzes.selectOption', {
                  number: index + 1,
                  type: questionTypeName(t, question.question_type),
                  points: questionPointsLabel(t, question.points),
                })}
              </option>
            ))}
            {newType && (
              <option value="new">
                {t('quizzes.selectNewOption', { type: questionTypeName(t, newType) })}
              </option>
            )}
          </Select>
          {!locked && (
            <Button
              variant="secondary"
              className="w-[46px] shrink-0 px-0"
              aria-label={t('quizzes.addQuestion')}
              aria-expanded={addOpen}
              aria-controls={addPanelId}
              onClick={() => setAddOpen((open) => !open)}
            >
              <PlusIcon />
            </Button>
          )}
        </div>
        {!locked && addOpen && (
          <div id={addPanelId} className="rounded-card border border-line bg-surface p-3">
            <AddQuestionButtons disabled={busy || newType !== null} onAdd={add} />
          </div>
        )}
      </div>

      <div className="grid items-start gap-3.5 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-[18px]">
        <div className="max-lg:hidden">
          <QuestionList
            questions={questions}
            totalPoints={quiz.total_points}
            selected={selectedKey}
            newType={newType}
            locked={locked}
            busy={busy}
            headingRef={headingRef}
            onSelect={(id) =>
              requestSelect(
                id === 'new' && newType
                  ? { kind: 'new', type: newType }
                  : { kind: 'question', id: id as number },
              )
            }
            onMove={(question, direction) => void runMove(question, direction)}
            onAdd={add}
          />
        </div>

        {currentQuestion && !isEditableType(currentQuestion.question_type) ? (
          <UnsupportedQuestion
            question={currentQuestion}
            number={number}
            locked={locked}
            onDelete={() => setConfirmDelete(currentQuestion)}
          />
        ) : (
          <QuestionEditor
            // ข้อที่เพิ่งสร้างใช้ key เดิมของข้อใหม่ — ตัวแก้ตัวเดิมทำงานต่อ (ไฟล์ที่ระบบบันทึกข้อให้ก่อนส่ง
            // ยังส่งต่อได้ — คท3) ; เลือกข้ออื่นแล้วกลับมา = ตัวแก้ใหม่ตามปกติ
            key={
              newType || (currentQuestion !== null && currentQuestion.id === justCreated?.id)
                ? `new-${newRound}`
                : `q${currentQuestion?.id}`
            }
            courseId={course.id}
            quizId={quiz.id}
            question={currentQuestion}
            newKind={newType ?? 'mcq'}
            number={number}
            locked={locked}
            initiallySaved={currentQuestion !== null && currentQuestion.id === justCreated?.id}
            onSaved={handleSaved}
            onDelete={() => (currentQuestion ? setConfirmDelete(currentQuestion) : discardNew())}
            onDirtyChange={handleDirtyChange}
            onMediaChange={patchMedia}
            onUploadingChange={handleUploadingChange}
          />
        )}
      </div>

      {pending && (
        <ConfirmDialog
          title={t('quizzes.switchTitle')}
          description={[uploading ? t('quizzes.switchUploadBody') : t('quizzes.switchBody')]}
          confirmLabel={t('quizzes.switchConfirm')}
          cancelLabel={t('quizzes.switchStay')}
          onConfirm={() => {
            const next = pending
            setPending(null)
            applySelect(next)
          }}
          onCancel={() => setPending(null)}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={t('quizzes.deleteQuestionTitle', {
            number: questions.findIndex((item) => item.id === confirmDelete.id) + 1,
          })}
          description={[t('quizzes.deleteQuestionBody')]}
          confirmLabel={t('quizzes.deleteQuestion')}
          pendingLabel={t('quizzes.deletingQuestion')}
          pending={busy}
          error={deleteError}
          onConfirm={() => void runDelete(confirmDelete)}
          onCancel={() => {
            setConfirmDelete(null)
            setDeleteError(undefined)
          }}
        />
      )}
      {leave.asking && (
        <ConfirmDialog
          title={t('quizzes.leaveTitle')}
          description={[uploading ? t('quizzes.leaveUploadBody') : t('quizzes.leaveQuestionBody')]}
          confirmLabel={t('quizzes.leaveConfirm')}
          cancelLabel={t('quizzes.leaveStay')}
          onConfirm={leave.proceed}
          onCancel={leave.stay}
        />
      )}
    </div>
  )
}

/** ข้อชนิดที่หน้านี้ยังแก้ไม่ได้ (เช่น จับคู่ที่สร้างผ่าน API) — แสดงโจทย์ + บอกเหตุผล + ลบได้ */
function UnsupportedQuestion({
  question,
  number,
  locked,
  onDelete,
}: {
  question: QuizQuestion
  number: number
  locked: boolean
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const typeName = questionTypeName(t, question.question_type)
  return (
    <section className="flex flex-col gap-4 rounded-card border border-line bg-surface px-4 py-[18px] lg:px-6 lg:py-6">
      <div className="flex items-center gap-2.5">
        <h2 className="m-0 font-display text-[22px] leading-tight font-semibold">
          {t('quizzes.questionNumber', { number })}
        </h2>
        <span className="text-sm text-ink-muted">{typeName}</span>
        {!locked && (
          <Button variant="danger-text" className="ml-auto" onClick={onDelete}>
            {t('quizzes.deleteQuestion')}
          </Button>
        )}
      </div>
      <Markdown text={question.text} headingLevel={3} />
      <p className="m-0 rounded-[10px] bg-mute-soft px-3.5 py-3 text-sm text-mute">
        {t('quizzes.unsupportedType', { type: typeName })}
      </p>
    </section>
  )
}
