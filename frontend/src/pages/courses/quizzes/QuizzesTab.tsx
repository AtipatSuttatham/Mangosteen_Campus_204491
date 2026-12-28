/**
 * แท็บแบบทดสอบของผู้สอน /courses/:courseId/quizzes (UC-10 — ขั้น 5.5 ก1)
 * หน้าตาตาม board "แท็บแบบทดสอบ (ผู้สอน)" จอใหญ่ + มือถือ แถวก้อน 5 ใน design canvas
 *
 *   แบบทดสอบ                                         [+ สร้างแบบทดสอบ]
 *   4 ชุด   เผยแพร่แล้ว 3 ชุด
 *   ┌ [▣] ชื่อ [ป้าย] / บท ข้อ เวลา ทำแล้ว …     แก้ไข  เผยแพร่ / ยกเลิกเผยแพร่  ลบ ┐  ← QuizRow
 *   ลบได้เฉพาะแบบทดสอบที่ยังไม่มีผู้เรียนเริ่มทำ …
 *
 * - ผู้สอนเจ้าของ: สร้าง (CreateQuizDialog — คด1) / เผยแพร่ / ยกเลิกเผยแพร่ / ลบชุดที่ can_delete
 * - ผู้ดูแลระบบ และวิชาที่ปิดแล้ว: ดูอย่างเดียว + ข้อความบอกเหตุผล (backend ตรวจซ้ำ: 403 quiz_read_only / 409 course_closed)
 * - เผยแพร่ชุดที่ยังไม่มีคำถาม → backend ตอบ quiz_has_no_questions → แถบแดงใต้หัวรายวิชาบอกเหตุผล
 * - รายการแบบทดสอบใช้ชุดข้อมูลเดียวกับเลขบนแท็บ (quizzesKey) ; รายการบทใช้ชุดเดียวกับแท็บเนื้อหา (modulesKey)
 * - ลบสำเร็จ → แถบเขียว + โฟกัสหัวข้อ "แบบทดสอบ" (ปุ่ม "ลบ" หายไปพร้อมแถวแล้ว — แบบแท็บเนื้อหา กภ1)
 */
import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../../api/client'
import { fetchModules } from '../../../api/content'
import { errorMessage } from '../../../api/errors'
import { deleteQuiz, fetchQuizzes, runQuizAction, type QuizSummary } from '../../../api/quizzes'
import { Button, Card, ConfirmDialog } from '../../../components/ui'
import { StateMessage } from '../courseBits'
import { modulesKey, quizzesKey } from '../courseCache'
import { InfoIcon, PlusIcon } from '../icons'
import { useConfirmStep } from '../settings/useSettingsActions'
import { useCoursePage } from '../useCoursePage'
import { CreateQuizDialog } from './CreateQuizDialog'
import { QuizRow } from './QuizRow'
import { useQuizActions } from './useQuizActions'

export default function QuizzesTab() {
  const { t } = useTranslation()
  const { course, isAdmin } = useCoursePage()
  const readOnly = isAdmin || course.is_closed
  const actions = useQuizActions()
  const confirm = useConfirmStep()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [creating, setCreating] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<QuizSummary | null>(null)

  const {
    data: quizzes,
    error,
    isPending,
    refetch,
  } = useQuery({ queryKey: quizzesKey(course.id), queryFn: () => fetchQuizzes(course.id) })
  // บทของวิชา: แปลงเป็น "บทที่ n" + ตัวเลือกในหน้าต่างสร้าง (โหลดไม่ได้ = แถวแสดงชื่อบทแทน ; หน้าต่างไม่มีสวิตช์)
  const { data: modules } = useQuery({
    queryKey: modulesKey(course.id),
    queryFn: () => fetchModules(course.id),
  })

  async function confirmDelete() {
    if (!deleteTarget) return
    const deleted = await actions.runInDialog(
      confirm,
      () => deleteQuiz(course.id, deleteTarget.id),
      t('quizzes.deleted', { name: deleteTarget.title }),
    )
    if (deleted) headingRef.current?.focus()
  }

  const publishedCount = quizzes?.filter((quiz) => quiz.is_published).length ?? 0
  const createButton = !readOnly && (
    <Button onClick={() => setCreating(true)} disabled={actions.running}>
      <PlusIcon />
      {t('quizzes.create')}
    </Button>
  )

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between lg:gap-4">
        <div>
          {/* tabIndex -1: โฟกัสด้วยโค้ดได้ (หลังลบ) แต่ไม่อยู่ในลำดับ Tab */}
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="m-0 font-display text-[21px] font-semibold outline-none lg:text-[22px]"
          >
            {t('quizzes.heading')}
          </h2>
          {quizzes && quizzes.length > 0 && (
            <div className="mt-0.5 flex flex-wrap gap-x-5 text-sm text-ink-muted">
              <span>{t('quizzes.quizCount', { count: quizzes.length })}</span>
              <span>{t('quizzes.publishedCount', { count: publishedCount })}</span>
            </div>
          )}
        </div>
        {quizzes && quizzes.length > 0 && createButton && (
          <div className="max-lg:[&>button]:w-full">{createButton}</div>
        )}
      </div>

      {readOnly && (
        <div className="flex items-start gap-2.5 rounded-[10px] bg-mute-soft px-3.5 py-3 text-sm leading-[1.55] text-mute">
          <span className="mt-0.5 shrink-0">
            <InfoIcon />
          </span>
          <p className="m-0">{isAdmin ? t('quizzes.readOnlyAdmin') : t('quizzes.readOnlyClosed')}</p>
        </div>
      )}

      {isPending ? (
        <Card>
          <StateMessage>
            <p className="m-0" role="status">
              {t('quizzes.loading')}
            </p>
          </StateMessage>
        </Card>
      ) : !quizzes ? (
        <Card>
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-semibold text-ink">{t('quizzes.loadFailed')}</p>
              <p className="m-0">{errorMessage(error instanceof ApiError ? error.code : 'unknown')}</p>
            </div>
            <Button variant="secondary" onClick={() => void refetch()}>
              {t('quizzes.retry')}
            </Button>
          </StateMessage>
        </Card>
      ) : quizzes.length === 0 ? (
        <Card>
          <StateMessage>
            <p className="m-0 font-display text-xl font-semibold text-ink">{t('quizzes.emptyTitle')}</p>
            <p className="m-0">{readOnly ? t('quizzes.emptyReadOnly') : t('quizzes.emptyBody')}</p>
            {createButton}
          </StateMessage>
        </Card>
      ) : (
        <>
          <ul aria-label={t('quizzes.heading')} className="m-0 flex list-none flex-col gap-2.5 p-0">
            {quizzes.map((quiz) => (
              <QuizRow
                key={quiz.id}
                quiz={quiz}
                modules={modules}
                enrolledCount={course.student_count}
                readOnly={readOnly}
                disabled={actions.running}
                onTogglePublish={() =>
                  void actions.runNow(() =>
                    runQuizAction(course.id, quiz.id, quiz.is_published ? 'unpublish' : 'publish'),
                  )
                }
                onDelete={() => {
                  setDeleteTarget(quiz)
                  confirm.show()
                }}
              />
            ))}
          </ul>
          {!readOnly && (
            <p className="m-0 text-[13.5px] leading-[1.6] text-ink-muted">{t('quizzes.deleteRule')}</p>
          )}
        </>
      )}

      {creating && <CreateQuizDialog modules={modules ?? []} onClose={() => setCreating(false)} />}

      {confirm.open && deleteTarget && (
        <ConfirmDialog
          title={t('quizzes.deleteTitle')}
          description={[
            deleteTarget.question_count > 0
              ? t('quizzes.deleteItems', { name: deleteTarget.title, count: deleteTarget.question_count })
              : t('quizzes.deleteNoItems', { name: deleteTarget.title }),
            t('quizzes.deleteHint'),
          ]}
          confirmLabel={t('quizzes.deleteConfirm')}
          pendingLabel={t('quizzes.deleting')}
          pending={actions.running}
          error={confirm.error}
          onConfirm={() => void confirmDelete()}
          onCancel={confirm.close}
        />
      )}
    </div>
  )
}
