/**
 * หน้ารายวิชาของผู้เรียน /courses/:courseId (ขั้น 3.7 — ผู้ใช้เลือกแบบ ก ในขั้น 3.1)
 * หน้าตาตาม board "หน้ารายวิชา (ผู้เรียน)" แถวก้อน 3 + "บทเรียน — แบบทดสอบท้ายบท" / "แท็บแบบทดสอบ (ผู้เรียน)" แถวก้อน 5
 *
 *   ‹ รายวิชาของฉัน
 *   ┌ หัวรายวิชา + แท็บ บทเรียน │ แบบทดสอบ 4 (StudentCourseHeader — แท็บเพิ่มในขั้น 5.6 ก แบบ ขภ2) ┐
 *   แท็บบทเรียน   /courses/:courseId
 *     ┌ เกี่ยวกับรายวิชา  (คำอธิบายแบบ Markdown — ซ่อนถ้าไม่มี)        ┐
 *     บทเรียน · บทที่เผยแพร่ + แบบทดสอบและงานท้ายบท (lesson/LessonModules)
 *     ┌            ✿  ยังไม่มีเนื้อหาในรายวิชานี้                        ┐  ← ยังไม่มีบทที่เผยแพร่
 *   แท็บแบบทดสอบ /courses/:courseId/quizzes (studentQuizzes/StudentQuizzesTab)
 *   แท็บงาน      /courses/:courseId/assignments (studentAssignments/StudentAssignmentsTab — ขั้น 6.5 ข)
 *
 * - backend ตรวจทุกครั้งว่ากำลังเรียนอยู่และวิชาเผยแพร่แล้ว ; ไม่ผ่าน = 404 → "ไม่พบรายวิชา"
 *   (เหมือนไม่มีวิชา — ไม่บอกว่าวิชามีอยู่จริงไหม)
 * - แท็บเลือกจากที่อยู่ของหน้าเอง (ไม่ใช้ <Outlet /> — แท็บลูกใน router.tsx เป็นของผู้สอน) ;
 *   ที่อยู่ย่อยอื่น (/students, /settings ของผู้สอน) → ผู้เรียนเปิดแล้วได้ "ไม่พบรายวิชา"
 */
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, useMatch, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { fetchStudentCourse, type StudentCourse } from '../../api/courses'
import { errorMessage } from '../../api/errors'
import { Button, Card, Markdown } from '../../components/ui'
import { parseCourseId } from '../../lib/courseId'
import { fetchStudentModules, type StudentModule } from '../../api/content'
import { fetchStudentAssignments } from '../../api/studentAssignments'
import { fetchStudentQuizzes } from '../../api/studentQuizzes'
import { CalyxPattern } from '../../components/brand/CalyxPattern'
import { StateMessage } from './courseBits'
import { studentAssignmentsKey, studentCourseKey, studentModulesKey, studentQuizzesKey } from './courseCache'
import { BackIcon } from './icons'
import { LessonModules } from './lesson/LessonModules'
import { FreshLinksContext, useFreshLinks } from './lesson/useFreshLinks'
import { StudentCourseHeader } from './StudentCourseHeader'
import { StudentAssignmentsTab } from './studentAssignments/StudentAssignmentsTab'
import { StudentQuizzesTab } from './studentQuizzes/StudentQuizzesTab'

/** แท็บของผู้เรียน: บทเรียน = /courses/:id (แท็บแรก) ; แบบทดสอบ = /courses/:id/quizzes ; งาน = /courses/:id/assignments */
type StudentTab = 'lessons' | 'quizzes' | 'assignments'
const OTHER_TABS: readonly string[] = ['quizzes', 'assignments'] satisfies StudentTab[]

export default function StudentCoursePage() {
  const { t } = useTranslation()
  const id = parseCourseId(useParams().courseId) ?? ''
  // แท็บจากที่อยู่ย่อย — ที่อยู่ของผู้สอน (แท็บผู้เรียน / ตั้งค่า) ไม่มีสำหรับผู้เรียน → ไม่พบ
  const rest = (useMatch('/courses/:courseId/*')?.params['*'] ?? '').replace(/\/$/, '')
  const tab: StudentTab | undefined =
    rest === '' ? 'lessons' : OTHER_TABS.includes(rest) ? (rest as StudentTab) : undefined
  const validId = id !== '' && tab !== undefined

  const { data, error, isPending, refetch } = useQuery({
    queryKey: studentCourseKey(id),
    queryFn: () => fetchStudentCourse(id),
    enabled: validId,
  })

  const notFound = !validId || (error instanceof ApiError && error.status === 404)

  return (
    <div className="flex flex-col gap-3.5 lg:gap-[18px]">
      <Link
        to="/courses"
        className={
          '-ml-1.5 inline-flex h-9 w-fit items-center gap-1 rounded-control px-1.5 text-[14.5px] font-semibold ' +
          'text-brand no-underline hover:bg-track focus-visible:outline-2 focus-visible:outline-accent'
        }
      >
        <BackIcon />
        {t('coursePage.back')}
      </Link>

      {notFound ? (
        <Card>
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-display text-xl font-semibold text-ink">
                {t('coursePage.notFoundTitle')}
              </p>
              <p className="m-0 mt-1">{t('coursePage.notFoundBody')}</p>
            </div>
          </StateMessage>
        </Card>
      ) : isPending ? (
        <Card>
          <StateMessage>
            <p className="m-0" role="status">
              {t('coursePage.loading')}
            </p>
          </StateMessage>
        </Card>
      ) : !data ? (
        <Card>
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-semibold text-ink">{t('coursePage.loadFailed')}</p>
              <p className="m-0">{errorMessage(error instanceof ApiError ? error.code : 'unknown')}</p>
            </div>
            <Button variant="secondary" onClick={() => void refetch()}>
              {t('coursePage.retry')}
            </Button>
          </StateMessage>
        </Card>
      ) : (
        <CourseContent course={data} tab={tab ?? 'lessons'} />
      )}
    </div>
  )
}

/** หัวรายวิชา + แท็บที่เปิดอยู่ (บทเรียน = เกี่ยวกับรายวิชา + บทเรียน ; แบบทดสอบ = รายการแบบทดสอบ) */
function CourseContent({ course, tab }: { course: StudentCourse; tab: StudentTab }) {
  const { t } = useTranslation()
  const description = course.description.trim()

  return (
    <>
      <StudentCourseHeader course={course} />
      {tab === 'quizzes' ? (
        <StudentQuizzesTab courseId={course.id} />
      ) : tab === 'assignments' ? (
        <StudentAssignmentsTab courseId={course.id} />
      ) : (
        <>
          {/* เกี่ยวกับรายวิชา — ผู้สอนไม่ได้เขียนคำอธิบายก็ไม่แสดงส่วนนี้ */}
          {description && (
            <section className="rounded-card border border-line bg-surface px-[18px] py-[18px] lg:px-7 lg:py-[22px]">
              <h2 className="m-0 mb-2 font-display text-lg font-semibold lg:text-[19px]">
                {t('studentCourses.about')}
              </h2>
              <Markdown text={description} className="max-w-[720px] lg:text-[15.5px] lg:leading-[1.75]" />
            </section>
          )}
          <Lessons courseId={course.id} />
        </>
      )}
    </>
  )
}

/** ดึงเนื้อหาทุกชิ้นออกจากรายการหน่วย (ให้ตัวขอลิงก์ใหม่หาเนื้อหาจากรหัส) */
const contentsOf = (modules: StudentModule[]) => modules.flatMap((module) => module.contents)

/**
 * ส่วนบทเรียน (ขั้น 4.7 ก): หน่วยที่เผยแพร่ + เนื้อหา ; ไม่มีหน่วยเลย = กล่อง "ยังไม่มีเนื้อหา" เดิม
 * ครอบด้วย FreshLinksContext — ปุ่มเปิด / ดาวน์โหลด / ตัวเล่น ขอลิงก์ใหม่ได้เมื่อลิงก์หมดอายุ (ขง1)
 * + แบบทดสอบท้ายบท (ขั้น 5.6 ก — ขย2) และงานท้ายบท (ขั้น 6.19): รายการชุดเดียวกับแท็บนั้น ๆ (แคชเดียวกัน ไม่โหลดซ้ำ) ;
 *   ยังโหลดไม่เสร็จ / โหลดไม่สำเร็จ = แสดงบทเรียนไปก่อนโดยไม่มีส่วนนั้น (บทเรียนไม่ต้องรอ —
 *   แท็บแบบทดสอบ / แท็บงานบอกปัญหาและมีปุ่มลองใหม่อยู่แล้ว)
 */
function Lessons({ courseId }: { courseId: string }) {
  const { t } = useTranslation()
  const { data, error, isPending, refetch, dataUpdatedAt } = useQuery({
    queryKey: studentModulesKey(courseId),
    queryFn: () => fetchStudentModules(courseId),
  })
  const { data: quizzes } = useQuery({
    queryKey: studentQuizzesKey(courseId),
    queryFn: () => fetchStudentQuizzes(courseId),
  })
  const { data: assignments } = useQuery({
    queryKey: studentAssignmentsKey(courseId),
    queryFn: () => fetchStudentAssignments(courseId),
  })
  const links = useFreshLinks({ updatedAt: dataUpdatedAt, refetch, contentsOf })

  if (isPending) {
    return (
      <Card>
        <StateMessage>
          <p className="m-0" role="status">
            {t('lesson.loading')}
          </p>
        </StateMessage>
      </Card>
    )
  }
  if (!data) {
    return (
      <Card>
        <StateMessage>
          {/* บอกเหตุผลแบบเดียวกับหน้าโหลดวิชาไม่สำเร็จ (แก้หลังตรวจขั้น 4.7 ก) */}
          <div role="alert">
            <p className="m-0 font-semibold text-ink">{t('lesson.loadFailed')}</p>
            <p className="m-0">{errorMessage(error instanceof ApiError ? error.code : 'unknown')}</p>
          </div>
          <Button variant="secondary" onClick={() => void refetch()}>
            {t('lesson.retry')}
          </Button>
        </StateMessage>
      </Card>
    )
  }
  if (data.length === 0) {
    // ยังไม่มีบทที่เผยแพร่ — แบบทดสอบและงานยังหาได้ที่แท็บของตัวเอง
    return (
      <section className="flex flex-col items-center gap-2 rounded-card border border-line bg-surface px-6 py-12 text-center">
        <CalyxPattern size={72} strokeWidth={1.2} className="text-brand opacity-45" />
        <h2 className="m-0 mt-1.5 font-display text-xl font-semibold lg:text-[21px]">
          {t('studentCourses.noContentTitle')}
        </h2>
        <p className="m-0 text-[15px] leading-[1.6] text-ink-muted">{t('studentCourses.noContentBody')}</p>
      </section>
    )
  }
  return (
    <FreshLinksContext value={links}>
      <LessonModules
        courseId={courseId}
        modules={data}
        quizzes={quizzes ?? []}
        assignments={assignments ?? []}
      />
    </FreshLinksContext>
  )
}
