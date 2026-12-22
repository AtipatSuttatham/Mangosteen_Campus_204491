/**
 * หัวรายวิชาของผู้เรียน (ย้ายออกจาก StudentCoursePage ในขั้น 5.6 ก ตอนเพิ่มแท็บ)
 * หน้าตาตาม board "บทเรียน (ผู้เรียน) — แท็บบทเรียน + แบบทดสอบท้ายบท" และ "แท็บแบบทดสอบ (ผู้เรียน)" แถวก้อน 5
 *
 *   จอใหญ่:  ┌ [204111] Python พื้นฐาน [ปิดรายวิชาแล้ว]                      ┐
 *            │          ปีการศึกษา 2569 ภาคเรียนที่ 1   ผู้สอน …             │
 *            │ ─────────────────────────────────────────────── │
 *            │ บทเรียน │ แบบทดสอบ 4 │ งาน 3                                │  ← แท็บ (ขภ2 ; งานเพิ่มในขั้น 6.5 ข)
 *            └──────────────────────────────────────────────────┘
 *   มือถือ:  ป้าย + ชื่อ / แท็บ เรียงลงมา ไม่มีการ์ดครอบ (แบบหัวรายวิชาของผู้สอน)
 *
 * เลขบนแท็บแบบทดสอบ / งานมาจากรายการชุดเดียวกับที่แท็บใช้ (studentQuizzesKey / studentAssignmentsKey) — แบบเดียวกับฝั่งผู้สอน (CourseHeader)
 * ยังโหลดไม่เสร็จ / โหลดไม่สำเร็จ = ไม่แสดงเลข แท็บยังกดได้ตามปกติ
 */
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import type { StudentCourse } from '../../api/courses'
import { fetchStudentAssignments } from '../../api/studentAssignments'
import { fetchStudentQuizzes } from '../../api/studentQuizzes'
import { CourseBadge, StatusBadge } from '../../components/ui'
import { CountPill } from './courseBits'
import { tabClass } from './tabClass'
import { studentAssignmentsKey, studentQuizzesKey } from './courseCache'
import { LockIcon } from './icons'

export function StudentCourseHeader({ course }: { course: StudentCourse }) {
  const { t } = useTranslation()
  const state = course.is_closed ? 'closed' : 'published'
  const teacher = `${course.teacher.first_name} ${course.teacher.last_name}`
  const { data: quizzes } = useQuery({
    queryKey: studentQuizzesKey(course.id),
    queryFn: () => fetchStudentQuizzes(course.id),
  })
  const { data: assignments } = useQuery({
    queryKey: studentAssignmentsKey(course.id),
    queryFn: () => fetchStudentAssignments(course.id),
  })

  return (
    <section className="flex flex-col gap-3.5 lg:gap-0 lg:overflow-hidden lg:rounded-card lg:border lg:border-line lg:bg-surface">
      <div className="flex items-center gap-3.5 lg:gap-[22px] lg:px-7 lg:pt-6">
        <CourseBadge code={course.code} state={state} size="lg" className="max-lg:hidden" />
        <CourseBadge code={course.code} state={state} size="md" className="lg:hidden" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="m-0 font-display text-2xl leading-[1.3] font-semibold lg:text-[32px]">
              {course.name}
            </h1>
            {course.is_closed && (
              <StatusBadge tone="mute" icon={<LockIcon />}>
                {t('courses.closed')}
              </StatusBadge>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-5 gap-y-0.5 text-sm text-ink-muted lg:text-[14.5px]">
            <span>
              {t('courses.term', {
                year: course.academic_year,
                semester: t(`courses.semester${course.semester}`),
              })}
            </span>
            <span>{t('coursePage.teacher', { name: teacher })}</span>
          </div>
          {course.is_closed && (
            <p className="m-0 mt-1.5 text-[13.5px] leading-[1.55] text-ink-muted">
              {t('studentCourses.closedBody')}
            </p>
          )}
        </div>
      </div>
      <nav
        aria-label={t('coursePage.tabsLabel')}
        className="flex gap-5 overflow-x-auto border-b border-line lg:mt-[18px] lg:gap-7 lg:border-t lg:border-b-0 lg:border-line-soft lg:px-7"
      >
        <NavLink to={`/courses/${course.id}`} end className={tabClass}>
          {t('studentCourses.tabLessons')}
        </NavLink>
        <NavLink to={`/courses/${course.id}/quizzes`} className={tabClass}>
          {t('coursePage.tabQuizzes')}
          {quizzes && <CountPill>{quizzes.length.toLocaleString('th-TH')}</CountPill>}
        </NavLink>
        <NavLink to={`/courses/${course.id}/assignments`} className={tabClass}>
          {t('coursePage.tabAssignments')}
          {assignments && <CountPill>{assignments.length.toLocaleString('th-TH')}</CountPill>}
        </NavLink>
      </nav>
    </section>
  )
}
