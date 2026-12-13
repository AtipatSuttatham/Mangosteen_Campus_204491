/**
 * แถวแบบทดสอบ 1 ชุดของผู้เรียน (ขั้น 5.6 ก) — ใช้ในแท็บแบบทดสอบ และท้ายบทเรียนของบท
 * หน้าตาตาม board "แท็บแบบทดสอบ (ผู้เรียน)" จอใหญ่ + มือถือ และ "บทเรียน — แบบทดสอบท้ายบท"
 *
 *   จอใหญ่:  [▣] ชื่อแบบทดสอบ                                    [✓ คะแนนที่นับ 7.5 / 10]  ›
 *               บทที่ 3  จับเวลา 20 นาที  6 ข้อ 10 คะแนน  เปิดถึง …        ทำแล้ว 2 จาก 3 ครั้ง
 *   มือถือ:  [▣] ชื่อ / ข้อมูล (ขึ้นบรรทัดใหม่ได้) / ป้าย / ทำแล้ว … — ไม่มีลูกศร (ทั้งการ์ดกดได้อยู่แล้ว)
 *
 * - ทั้งการ์ดเป็นลิงก์ไปหน้าก่อนเริ่ม (การ์ดเล็ก กดตรงไหนก็ได้ — แบบ .qcard ใน board) ;
 *   ยังไม่เปิดให้ทำ = การ์ดธรรมดา กดไม่ได้ (board ไม่มีลูกศร — ยังไม่มีอะไรให้ดู)
 * - showModule = false เมื่ออยู่ท้ายบทเรียน (อยู่ในบทนั้นอยู่แล้ว ไม่ต้องบอกซ้ำ — ตาม board)
 * - from: หน้าที่กดมา (บทเรียน / แท็บแบบทดสอบ) — ส่งไปกับลิงก์ให้ปุ่มกลับของหน้าก่อนเริ่มพากลับที่เดิม
 */
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { StudentQuiz } from '../../../api/studentQuizzes'
import { StatusBadge } from '../../../components/ui'
import { ChevronIcon } from '../icons'
import { sizeLabel, timeLabel } from '../quizzes/quizLabels'
import { FlagIcon, StudentQuizTile } from './studentQuizIcons'
import { quizFlag, studentModuleLabel, usedLabel, windowLabel } from './studentQuizLabels'

/** หน้าที่ผู้เรียนกดเข้าหน้าก่อนเริ่มมา (เก็บใน state ของลิงก์ — ดู StudentQuizPage ปุ่มกลับ) */
export type QuizIntroFrom = 'lessons' | 'quizzes'

type StudentQuizRowProps = {
  courseId: number
  quiz: StudentQuiz
  /** บทที่ผู้เรียนเห็น (แปลงเป็น "บทที่ n") — ยังโหลดไม่เสร็จ / ไม่แสดงบท = ไม่ต้องส่ง */
  modules?: { id: number }[]
  showModule?: boolean
  from: QuizIntroFrom
}

const CARD =
  'flex items-start gap-3 rounded-card border border-line bg-surface p-3.5 text-ink no-underline ' +
  'lg:items-center lg:gap-4 lg:px-[18px] lg:py-4'

export function StudentQuizRow({ courseId, quiz, modules, showModule = true, from }: StudentQuizRowProps) {
  const { t } = useTranslation()
  const flag = quizFlag(t, quiz)
  const used = usedLabel(t, quiz)
  const locked = quiz.state === 'not_yet_open'
  const moduleText = showModule ? studentModuleLabel(t, quiz, modules) : ''

  const body = (
    <>
      <StudentQuizTile filled={quiz.attempt_count > 0} locked={locked} />
      <div className="flex min-w-0 grow flex-col gap-2 lg:flex-row lg:items-center lg:gap-4">
        <div className="min-w-0 grow">
          <span className="block text-[15px] leading-[1.45] font-semibold break-words lg:text-base">
            {quiz.title}
          </span>
          <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[13.5px] text-ink-muted">
            {moduleText && <span>{moduleText}</span>}
            <span>{timeLabel(t, quiz)}</span>
            <span>{sizeLabel(t, quiz)}</span>
            <span>{windowLabel(t, quiz)}</span>
          </span>
        </div>
        {(flag || used) && (
          <span className="flex flex-col items-start gap-1 lg:shrink-0 lg:items-end">
            {flag && (
              <StatusBadge tone={flag.tone} size="sm" icon={<FlagIcon icon={flag.icon} />}>
                {flag.text}
              </StatusBadge>
            )}
            {used && <span className="text-[13px] text-ink-muted">{used}</span>}
          </span>
        )}
      </div>
    </>
  )

  if (locked) {
    return (
      <li>
        {/* เว้นที่ลูกศรไว้บนจอใหญ่ ให้ป้ายตรงแนวเดียวกับแถวที่กดได้ */}
        <div className={CARD + ' lg:pr-[46px]'}>{body}</div>
      </li>
    )
  }
  return (
    <li>
      <Link
        to={`/courses/${courseId}/quizzes/${quiz.id}`}
        state={{ from }}
        className={
          CARD +
          ' hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
        }
      >
        {body}
        <span className="flex shrink-0 self-center text-brand max-lg:hidden">
          <ChevronIcon />
        </span>
      </Link>
    </li>
  )
}
