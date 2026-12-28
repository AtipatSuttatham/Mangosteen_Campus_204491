/**
 * แถวแบบทดสอบ 1 ชุดในแท็บแบบทดสอบของผู้สอน (ตาม board "แท็บแบบทดสอบ (ผู้สอน)" จอใหญ่ + มือถือ — ขั้น 5.5 ก1)
 *
 *   จอใหญ่:  [▣] ชื่อแบบทดสอบ [เผยแพร่แล้ว]                          แก้ไข  ยกเลิกเผยแพร่
 *               ชื่อบท   6 ข้อ 10 คะแนน   จับเวลา 20 นาที   ทำแล้ว 38 / 42 คน
 *   มือถือ:  [▣] ชื่อ / บท ข้อ เวลา
 *            [เผยแพร่แล้ว] ทำแล้ว 38 / 42 คน
 *            แก้ไข  ยกเลิกเผยแพร่
 *
 * - ชื่อ + ปุ่ม "แก้ไข" พาไปหน้าแบบทดสอบ ; ผู้ดูแลระบบ / วิชาที่ปิดแล้ว (readOnly) ไม่มีปุ่มเลย แต่กดชื่อเปิดดูได้
 * - ข้อมูลท้ายแถว: เคยมีผู้เรียนทำ หรือเผยแพร่อยู่ → "ทำแล้ว x / y คน" (y = ผู้เรียนที่กำลังเรียน) ;
 *   ร่างที่ตั้งวันเปิดไว้ → "เปิดให้ทำ <วันเวลา>" ; นอกนั้นไม่แสดง
 * - "ลบ" แสดงเฉพาะชุดที่ไม่เคยเผยแพร่ (can_delete) — ชุดที่เคยเผยแพร่ใช้ "ยกเลิกเผยแพร่" แทน (ข้อความใต้รายการบอกเหตุผล)
 * - ป้าย "รอตรวจ n" ใน board เป็นของข้ออัตนัย (ก้อน 5 ส่วนที่ 2) — ยังไม่แสดง
 * - ระหว่างรอผลของปุ่มใด ปุ่มใช้ aria-disabled (ไม่ใช่ disabled — Chrome ทิ้งโฟกัสไปต้นหน้า ; กติกาโฟกัส กภ1)
 */
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { Module } from '../../../api/content'
import type { QuizSummary } from '../../../api/quizzes'
import { Button, StatusBadge, buttonClassName } from '../../../components/ui'
import { formatDateTime } from '../../../lib/datetime'
import { LOCKED } from '../content/RowControls'
import { DraftIcon, PublishedIcon, QuizTile } from './quizIcons'
import { moduleLabel, sizeLabel, timeLabel } from './quizLabels'

type QuizRowProps = {
  quiz: QuizSummary
  /** บทของวิชา (ใช้แปลงเป็น "บทที่ n") — ยังโหลดไม่เสร็จ = undefined */
  modules: Module[] | undefined
  /** ผู้เรียนที่กำลังเรียนในวิชา (ตัวหารของ "ทำแล้ว x / y คน") */
  enrolledCount: number
  /** ผู้ดูแลระบบ / วิชาที่ปิดแล้ว → ไม่มีปุ่มจัดการ */
  readOnly: boolean
  /** ระหว่างรอผลของปุ่มอื่น → ปุ่มกดไม่ได้ (แต่ยังรับโฟกัส) */
  disabled: boolean
  onTogglePublish: () => void
  onDelete: () => void
}

export function QuizRow({
  quiz,
  modules,
  enrolledCount,
  readOnly,
  disabled,
  onTogglePublish,
  onDelete,
}: QuizRowProps) {
  const { t } = useTranslation()
  const link = `${quiz.id}`
  const locked = disabled || undefined
  const guard = (action: () => void) => () => {
    if (!disabled) action()
  }

  const badge = quiz.is_published ? (
    <StatusBadge tone="ok" size="sm" icon={<PublishedIcon />}>
      {t('quizzes.published')}
    </StatusBadge>
  ) : (
    <StatusBadge tone="mute" size="sm" icon={<DraftIcon />}>
      {t('quizzes.draft')}
    </StatusBadge>
  )
  const progress =
    quiz.is_published || quiz.student_count > 0
      ? t('quizzes.taken', {
          count: quiz.student_count.toLocaleString('th-TH'),
          total: enrolledCount.toLocaleString('th-TH'),
        })
      : quiz.available_from
        ? t('quizzes.opensAt', { date: formatDateTime(quiz.available_from) })
        : null

  return (
    <li className="flex flex-col gap-2.5 rounded-card border border-line bg-surface p-3.5 lg:flex-row lg:items-center lg:gap-4 lg:px-[18px] lg:py-4">
      <div className="flex min-w-0 grow items-start gap-3 lg:items-center lg:gap-4">
        <QuizTile published={quiz.is_published} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <Link
              to={link}
              className={
                'rounded-[4px] text-[15px] leading-[1.45] font-semibold text-ink no-underline hover:underline ' +
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:text-base'
              }
            >
              {quiz.title}
            </Link>
            {/* จอใหญ่: ป้ายอยู่ข้างชื่อ ; มือถือ: อยู่แถวถัดไปคู่กับความคืบหน้า (ตาม board มือถือ) */}
            <span className="max-lg:hidden">{badge}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[13.5px] text-ink-muted">
            <span className="wrap-anywhere">{moduleLabel(t, quiz, modules)}</span>
            <span>{sizeLabel(t, quiz)}</span>
            <span>{timeLabel(t, quiz)}</span>
            {progress && <span className="max-lg:hidden">{progress}</span>}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 lg:hidden">
        {badge}
        {progress && <span className="text-[13px] text-ink-muted">{progress}</span>}
      </div>
      {!readOnly && (
        <div className="-ml-2 flex flex-wrap items-center gap-0.5 lg:ml-0 lg:shrink-0">
          <Link
            to={link}
            className={buttonClassName('text')}
            aria-label={t('quizzes.editLabel', { name: quiz.title })}
          >
            {t('quizzes.edit')}
          </Link>
          <Button
            variant="text"
            className={LOCKED}
            aria-disabled={locked}
            onClick={guard(onTogglePublish)}
            aria-label={t(quiz.is_published ? 'quizzes.unpublishLabel' : 'quizzes.publishLabel', {
              name: quiz.title,
            })}
          >
            {quiz.is_published ? t('quizzes.unpublish') : t('quizzes.publish')}
          </Button>
          {quiz.can_delete && (
            <Button
              variant="danger-text"
              className={LOCKED}
              aria-disabled={locked}
              onClick={guard(onDelete)}
              aria-label={t('quizzes.deleteLabel', { name: quiz.title })}
            >
              {t('quizzes.delete')}
            </Button>
          )}
        </div>
      )}
    </li>
  )
}
