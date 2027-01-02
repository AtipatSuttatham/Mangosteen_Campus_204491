/**
 * ส่วน "บทเรียน" ในหน้ารายวิชาของผู้เรียน (ขั้น 4.7 ก — board "บทเรียนของผู้เรียน" จอใหญ่ + มือถือ)
 *
 *   บทเรียน
 *   4 หน่วย
 *   ┌ › ① ก้าวแรกกับ Python            ┐  ← หัวหน่วยเป็นปุ่มจริง (aria-expanded) อยู่ใน h3
 *   │     3 รายการ                     │
 *   ├ ˅ ③ โครงสร้างควบคุมทิศทาง          ┤  ← เปิดอยู่
 *   │     คำอธิบายหน่วย                  │
 *   │     [เนื้อหาเรียงต่อกันแบบหน้าบทเรียน] │  ← ContentView (ส่วนแสดงผลกลาง) ; หัวข้อเนื้อหาเป็น h4
 *   └──────────────────────────────────┘
 *
 * - ทุกหน่วยพับตอนเข้าหน้า เปิดได้หลายหน่วยพร้อมกัน ไม่จำค่า (ผู้ใช้เลือกแบบ ขข2)
 * - หน่วยที่ยังไม่มีเนื้อหาเผยแพร่ยังแสดง (กฝ1) — หัวบอก "ยังไม่มีเนื้อหา"
 * - พับแล้วไม่วาดเนื้อหา (วิดีโอที่กำลังเล่นหยุดไปด้วย)
 * - แบบทดสอบท้ายบท (ขั้น 5.6 ก — ขย2 ; board "บทเรียน — แบบทดสอบท้ายบท"): ชุดที่ผู้สอนเปิดสวิตช์
 *   "แสดงท้ายบทเรียน" ของบทนี้ ต่อท้ายเนื้อหาใต้เส้นคั่น "แบบทดสอบของบทนี้" ; หัวบทบอก "8 รายการ และแบบทดสอบ 2 ชุด"
 * - งานท้ายบท (ขั้น 6.19 — แบบเดียวกับแบบทดสอบ): งานที่ผูกกับบทนี้ ต่อจากแบบทดสอบใต้ "งานของบทนี้" ;
 *   งานทุกชิ้น (ผูกบทหรือไม่) ยังอยู่ในแท็บงาน
 */
import type { TFunction } from 'i18next'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { StudentModule } from '../../../api/content'
import type { StudentAssignment } from '../../../api/studentAssignments'
import type { StudentQuiz } from '../../../api/studentQuizzes'
import { Markdown } from '../../../components/ui'
import { ToggleIcon } from '../content/contentIcons'
import { StudentAssignmentRow } from '../studentAssignments/StudentAssignmentRow'
import { sortByDue } from '../studentAssignments/studentAssignmentLabels'
import { useNow } from '../studentAssignments/useNow'
import { StudentQuizRow } from '../studentQuizzes/StudentQuizRow'
import { ContentView } from './ContentView'

type LessonModulesProps = {
  courseId: string
  /** บทที่เผยแพร่ (มีอย่างน้อย 1 บท — ไม่มีเลยหน้าใช้กล่อง "ยังไม่มีเนื้อหา" เดิม) */
  modules: StudentModule[]
  /** แบบทดสอบทุกชุดที่ผู้เรียนเห็น — ที่นี่แสดงเฉพาะชุดที่ผูกกับบท (ยังโหลดไม่เสร็จ = []) */
  quizzes: StudentQuiz[]
  /** งานทุกชิ้นที่ผู้เรียนเห็น — ที่นี่แสดงเฉพาะงานที่ผูกกับบท (ยังโหลดไม่เสร็จ = []) */
  assignments: StudentAssignment[]
}

/** รายการบททั้งหมด + แบบทดสอบและงานท้ายบท */
export function LessonModules({ courseId, modules, quizzes, assignments }: LessonModulesProps) {
  const { t } = useTranslation()
  const [openIds, setOpenIds] = useState<ReadonlySet<number>>(() => new Set())

  const toggle = (moduleId: number) =>
    setOpenIds((current) => {
      const next = new Set(current)
      if (next.has(moduleId)) next.delete(moduleId)
      else next.add(moduleId)
      return next
    })

  return (
    <section className="flex flex-col">
      <h2 className="m-0 font-display text-xl font-semibold lg:text-[22px]">{t('lesson.heading')}</h2>
      <p className="m-0 mt-0.5 text-sm text-ink-muted">
        {t('lesson.moduleCount', { count: modules.length })}
      </p>
      <ol className="m-0 mt-3.5 flex list-none flex-col gap-2.5 p-0">
        {modules.map((module, index) => (
          <LessonModule
            key={module.id}
            courseId={courseId}
            module={module}
            quizzes={quizzes.filter((quiz) => quiz.module === module.id)}
            assignments={assignments.filter((assignment) => assignment.module === module.id)}
            number={index + 1}
            open={openIds.has(module.id)}
            onToggle={() => toggle(module.id)}
          />
        ))}
      </ol>
    </section>
  )
}

type LessonModuleProps = {
  courseId: string
  module: StudentModule
  /** แบบทดสอบท้ายบทนี้ */
  quizzes: StudentQuiz[]
  /** งานท้ายบทนี้ */
  assignments: StudentAssignment[]
  number: number
  open: boolean
  onToggle: () => void
}

/** หัวบทบอกจำนวนเฉพาะสิ่งที่มี เช่น "3 รายการ แบบทดสอบ 1 ชุด และงาน 2 ชิ้น" / "งาน 1 ชิ้น" / "ยังไม่มีเนื้อหา" */
function moduleSummary(
  t: TFunction,
  contentCount: number,
  quizCount: number,
  assignmentCount: number,
): string {
  if (assignmentCount > 0) {
    const assignments = assignmentCount
    if (contentCount > 0 && quizCount > 0)
      return t('lesson.itemQuizAndAssignmentCount', { count: contentCount, quizzes: quizCount, assignments })
    if (contentCount > 0) return t('lesson.itemAndAssignmentCount', { count: contentCount, assignments })
    if (quizCount > 0) return t('lesson.quizAndAssignmentCount', { count: quizCount, assignments })
    return t('lesson.assignmentCount', { count: assignmentCount })
  }
  if (quizCount === 0)
    return contentCount > 0 ? t('lesson.itemCount', { count: contentCount }) : t('lesson.noItems')
  if (contentCount === 0) return t('lesson.quizCount', { count: quizCount })
  return t('lesson.itemAndQuizCount', { count: contentCount, quizzes: quizCount })
}

/** บท 1 บท: หัว (พับ / เปิด) + คำอธิบาย + เนื้อหาเรียงต่อกัน + แบบทดสอบและงานท้ายบท */
function LessonModule({ courseId, module, quizzes, assignments, number, open, onToggle }: LessonModuleProps) {
  const { t } = useTranslation()
  const bodyId = useId()
  const count = module.contents.length

  return (
    <li className="overflow-hidden rounded-card border border-line bg-surface">
      <h3 className="m-0 px-2 py-2 text-base font-normal lg:py-2.5 lg:pr-4 lg:pl-2.5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          className={
            'flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-control border-0 bg-transparent ' +
            'px-1.5 text-left text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 ' +
            'focus-visible:outline-accent'
          }
        >
          <span className="flex shrink-0 text-brand">
            <ToggleIcon open={open} />
          </span>
          <span
            aria-hidden="true"
            className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-canvas font-display text-base font-semibold text-brand"
          >
            {number}
          </span>
          <span className="min-w-0">
            <span className="block font-display text-[17px] leading-[1.35] font-semibold break-words lg:text-lg">
              {module.title}
            </span>
            <span className="block text-[13.5px] font-normal text-ink-muted">
              {moduleSummary(t, count, quizzes.length, assignments.length)}
            </span>
          </span>
        </button>
      </h3>

      {open && (
        <div
          id={bodyId}
          className="border-t border-line-soft px-3.5 pt-1.5 pb-5 lg:pr-7 lg:pb-6 lg:pl-[66px]"
        >
          {module.description && (
            // หัวข้อในคำอธิบายเริ่มที่ h4 (อยู่ใต้ชื่อหน่วย h3)
            <Markdown
              text={module.description}
              headingLevel={4}
              className="mt-2 mb-1.5 text-sm! text-ink-muted"
            />
          )}
          {count > 0 ? (
            <div className="flex flex-col gap-[22px] pt-1.5 pb-1">
              {module.contents.map((content) => (
                <ContentView key={content.id} content={content} />
              ))}
            </div>
          ) : (
            quizzes.length === 0 &&
            assignments.length === 0 && (
              <p className="m-0 py-3 text-sm text-ink-muted">{t('lesson.moduleEmpty')}</p>
            )
          )}
          {quizzes.length > 0 && (
            <ModuleWork title={t('lesson.moduleQuizzes')} first={count === 0}>
              {quizzes.map((quiz) => (
                <StudentQuizRow
                  key={quiz.id}
                  courseId={courseId}
                  quiz={quiz}
                  showModule={false}
                  from="lessons"
                />
              ))}
            </ModuleWork>
          )}
          {assignments.length > 0 && (
            <ModuleWork title={t('lesson.moduleAssignments')} first={count === 0 && quizzes.length === 0}>
              <ModuleAssignments courseId={courseId} assignments={assignments} />
            </ModuleWork>
          )}
        </div>
      )}
    </li>
  )
}

/**
 * ส่วนท้ายบท (แบบทดสอบ / งาน): เส้นคั่นพร้อมชื่อส่วน (.qsep ใน board) + รายการ
 * ชื่อส่วนเป็นหัวข้อจริง (h4 ใต้ชื่อบท h3) ให้โปรแกรมอ่านหน้าจอข้ามไปได้ ; first = ไม่มีอะไรอยู่ข้างบน จึงเว้นน้อยกว่า
 */
function ModuleWork({ title, first, children }: { title: string; first: boolean; children: ReactNode }) {
  return (
    <section className={first ? 'mt-3' : 'mt-[26px]'}>
      <h4 className="m-0 mb-3 flex items-center gap-3 text-sm font-semibold text-brand after:h-px after:grow after:bg-line">
        {title}
      </h4>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">{children}</ul>
    </section>
  )
}

/**
 * แถวงานของบท เรียงตามกำหนดส่งแบบแท็บงาน (ใกล้ครบกำหนดก่อน)
 * แยกเป็นชิ้นของตัวเอง เพราะ useNow วาดใหม่ทุก 1 นาทีให้ป้าย "เหลืออีก 2 วัน" ถูกต้อง — เนื้อหาบทเรียนไม่ต้องวาดตาม
 */
function ModuleAssignments({
  courseId,
  assignments,
}: {
  courseId: string
  assignments: StudentAssignment[]
}) {
  const now = useNow()
  return sortByDue(assignments).map((assignment) => (
    <StudentAssignmentRow
      key={assignment.id}
      courseId={courseId}
      assignment={assignment}
      showModule={false}
      now={now}
      from="lessons"
    />
  ))
}
