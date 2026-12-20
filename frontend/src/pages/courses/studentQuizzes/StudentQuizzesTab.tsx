/**
 * แท็บแบบทดสอบของผู้เรียน /courses/:courseId/quizzes (ขั้น 5.6 ก — UC-16)
 * หน้าตาตาม board "แท็บแบบทดสอบ (ผู้เรียน)" จอใหญ่ + มือถือ แถวก้อน 5 ใน design canvas
 *
 *   แบบทดสอบทั้งหมดของรายวิชา รวมชุดที่อยู่ท้ายบทเรียนของแต่ละบท
 *   ทำได้ตอนนี้ (2)                ← กลุ่มตามสถานะ (ขภ2) ; กลุ่มที่ไม่มีชุดใดไม่แสดง
 *   [แถว] [แถว]
 *   ยังไม่เปิดให้ทำ (1)
 *   ทำครบแล้วหรือปิดแล้ว (1)
 *
 * - รวมทุกชุด รวมชุดที่ไม่อยู่ท้ายบทใด — ผู้เรียนหาได้จากที่นี่ที่เดียว (ขภ2)
 * - รายการมาจากแคชชุดเดียวกับเลขบนแท็บ (studentQuizzesKey) — เปิดแท็บนี้แล้วไม่โหลดซ้ำ
 * - เลขบท ("บทที่ 3") ใช้ลำดับบทของหน้าบทเรียน (studentModulesKey ชุดเดียวกับแท็บบทเรียน)
 */
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../../api/client'
import { fetchStudentModules } from '../../../api/content'
import { errorMessage } from '../../../api/errors'
import { fetchStudentQuizzes } from '../../../api/studentQuizzes'
import { CalyxPattern } from '../../../components/brand/CalyxPattern'
import { Button, Card } from '../../../components/ui'
import { CountPill, StateMessage } from '../courseBits'
import { studentModulesKey, studentQuizzesKey } from '../courseCache'
import { StudentQuizRow } from './StudentQuizRow'
import { groupQuizzes, QUIZ_GROUPS, type QuizGroup } from './studentQuizLabels'

const GROUP_TITLE = {
  now: 'studentQuizzes.groupNow',
  soon: 'studentQuizzes.groupSoon',
  finished: 'studentQuizzes.groupFinished',
} as const satisfies Record<QuizGroup, string>

export function StudentQuizzesTab({ courseId }: { courseId: string }) {
  const { t } = useTranslation()
  const { data, error, isPending, refetch } = useQuery({
    queryKey: studentQuizzesKey(courseId),
    queryFn: () => fetchStudentQuizzes(courseId),
  })
  const { data: modules } = useQuery({
    queryKey: studentModulesKey(courseId),
    queryFn: () => fetchStudentModules(courseId),
  })

  if (isPending) {
    return (
      <Card>
        <StateMessage>
          <p className="m-0" role="status">
            {t('quizzes.loading')}
          </p>
        </StateMessage>
      </Card>
    )
  }
  if (!data) {
    return (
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
    )
  }
  if (data.length === 0) {
    return (
      <section className="flex flex-col items-center gap-2 rounded-card border border-line bg-surface px-6 py-12 text-center">
        <CalyxPattern size={72} strokeWidth={1.2} className="text-brand opacity-45" />
        <h2 className="m-0 mt-1.5 font-display text-xl font-semibold lg:text-[21px]">
          {t('quizzes.emptyTitle')}
        </h2>
        <p className="m-0 text-[15px] leading-[1.6] text-ink-muted">{t('studentQuizzes.emptyBody')}</p>
      </section>
    )
  }

  const groups = groupQuizzes(data)
  return (
    <div className="flex flex-col gap-6">
      <p className="m-0 text-sm text-ink-muted max-lg:hidden">{t('studentQuizzes.intro')}</p>
      {QUIZ_GROUPS.filter((group) => groups[group].length > 0).map((group) => (
        <section key={group} className="flex flex-col gap-2.5">
          <h2 className="m-0 flex items-center gap-2.5 font-display text-lg font-semibold lg:text-xl">
            {t(GROUP_TITLE[group])}
            <CountPill>{groups[group].length.toLocaleString('th-TH')}</CountPill>
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {groups[group].map((quiz) => (
              <StudentQuizRow
                key={quiz.id}
                courseId={courseId}
                quiz={quiz}
                modules={modules}
                from="quizzes"
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
