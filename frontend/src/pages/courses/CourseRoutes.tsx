/**
 * เลือกหน้ารายวิชาตามบทบาท (ขั้น 3.7 ; ผู้ดูแลระบบขั้น 3.8 แบบ ร1) — ทุกบทบาทใช้ที่อยู่เดียวกัน แต่เห็นคนละหน้า
 *
 *   /courses             ผู้สอน → TeacherCoursesPage   ผู้เรียน → StudentCoursesPage
 *                        ผู้ดูแลระบบ → AdminCoursesPage (จัดการรายวิชาทั้งระบบ)
 *   /courses/:courseId   ผู้สอน / ผู้ดูแลระบบ → CoursePage (+ แท็บ)  ผู้เรียน → StudentCoursePage
 *                        (ผู้ดูแลระบบเห็นแถบส้ม "กำลังจัดการแทนผู้สอน" + ส่วนที่มีเฉพาะผู้ดูแลระบบ)
 *   /courses/:courseId/quizzes/:quizId
 *                        ผู้สอน / ผู้ดูแลระบบ → QuizPage (แก้แบบทดสอบ + แท็บย่อย)
 *                        ผู้เรียน → StudentQuizPage (หน้าก่อนเริ่มทำ — ขั้น 5.6 ก ; ที่อยู่เดียวกับ API backend
 *                        ซึ่งก็สลับคำตอบตามบทบาทแบบเดียวกัน)
 *
 * ยามหน้าประตู (RequireAuth roles) อยู่ใน router.tsx — ที่นี่แค่สลับหน้าจอ
 * สิทธิ์จริงตรวจที่ backend ทุกคำขอ (เช่น ผู้เรียนเรียก API ของแท็บตั้งค่า → 403 / 404)
 */
import { useAuth } from '../../auth/AuthContext'
import { lazyPage } from '../../lib/lazyPage'

// แต่ละหน้าโหลดแยกไฟล์ (ขั้น D.2 ช — lib/lazyPage.ts) → ผู้เรียนไม่ต้องโหลดหน้าของผู้สอน และกลับกัน
// ระหว่างรอ <Suspense> ใน AppShell แสดงตัวโหลด (งญ1)
const AdminCoursesPage = lazyPage(() => import('./AdminCoursesPage'))
const AssignmentPage = lazyPage(() => import('./assignments/AssignmentPage'))
const CoursePage = lazyPage(() => import('./CoursePage'))
const QuizPage = lazyPage(() => import('./quizzes/QuizPage'))
const StudentCoursePage = lazyPage(() => import('./StudentCoursePage'))
const StudentAssignmentPage = lazyPage(() => import('./studentAssignments/StudentAssignmentPage'))
const StudentCoursesPage = lazyPage(() => import('./StudentCoursesPage'))
const StudentQuizPage = lazyPage(() => import('./studentQuizzes/StudentQuizPage'))
const TeacherCoursesPage = lazyPage(() => import('./TeacherCoursesPage'))

/** /courses */
export function MyCoursesRoute() {
  const { user } = useAuth()
  if (user?.role === 'admin') return <AdminCoursesPage />
  return user?.role === 'student' ? <StudentCoursesPage /> : <TeacherCoursesPage />
}

/** /courses/:courseId (ผู้สอนมีแท็บลูกใน <Outlet /> ; ผู้เรียนไม่มี) */
export function CourseRoute() {
  const { user } = useAuth()
  return user?.role === 'student' ? <StudentCoursePage /> : <CoursePage isAdmin={user?.role === 'admin'} />
}

/** /courses/:courseId/quizzes/:quizId (ผู้สอนมีแท็บย่อยใน <Outlet /> ; ผู้เรียนไม่มี) */
export function QuizRoute() {
  const { user } = useAuth()
  return user?.role === 'student' ? <StudentQuizPage /> : <QuizPage />
}

/**
 * /courses/:courseId/assignments/:assignmentId — ผู้เรียน = หน้าส่งงาน (ขั้น 6.5 ข) ;
 * ผู้สอน / ผู้ดูแลระบบ = หน้างานที่มีแท็บย่อย โจทย์และการตั้งค่า (ขั้น 6.4) / งานที่ส่ง (ขั้น 6.6) ใน <Outlet />
 */
export function AssignmentRoute() {
  const { user } = useAuth()
  return user?.role === 'student' ? <StudentAssignmentPage /> : <AssignmentPage />
}
