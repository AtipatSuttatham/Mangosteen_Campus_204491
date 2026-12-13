/**
 * แผนที่ของหน้าทั้งหมด (React Router) — ที่อยู่ → หน้า + ยามหน้าประตู
 *
 *   /login            หน้าเข้าสู่ระบบ (เข้าสู่ระบบอยู่แล้ว → พาไปหน้าที่ตั้งใจจะไป)
 *   ── หน้าที่ต้องเข้าสู่ระบบ: อยู่ในโครงหน้าจอ AppShell (sidebar / เมนูมือถือ) ตรวจการเข้าสู่ระบบที่โครงจุดเดียว
 *   /                 หน้าแรก (ทุกบทบาท)
 *   /profile          ข้อมูลส่วนตัว (ทุกบทบาท ตาม UC-02)
 *   /users            จัดการบัญชีผู้ใช้ (เฉพาะผู้ดูแลระบบ — UC-04 ขั้น 2.5) ; บทบาทอื่น → กลับหน้าแรก
 *   /users/import     นำเข้าผู้ใช้จาก CSV 3 ขั้น (เฉพาะผู้ดูแลระบบ — ขั้น 2.7)
 *   /courses          รายวิชาของฉัน (ผู้สอน — ขั้น 3.5 ; ผู้เรียน + เข้าร่วมด้วยรหัส — ขั้น 3.7)
 *   /courses/:id      หน้ารายวิชา: ผู้สอน / ผู้ดูแลระบบ = แท็บเนื้อหา (แท็บแรก — ขั้น 4.5 แบบ กช1) ;
 *                     ผู้เรียน = หัวรายวิชา + บทเรียน (ขั้น 3.7 / 4.7)
 *   /courses/:id/quizzes   หน้ารายวิชา แท็บแบบทดสอบ (ผู้สอน / ผู้ดูแลระบบ — ขั้น 5.5 ก1)
 *   /courses/:id/quizzes/:quizId/settings  หน้าแบบทดสอบ 1 ชุด แท็บตั้งค่า (ผู้สอน / ผู้ดูแลระบบ — ขั้น 5.5 ก1)
 *   /courses/:id/quizzes/:quizId/results   แท็บผลการทำ (ผู้สอน / ผู้ดูแลระบบ — ขั้น 5.7 ข)
 *   /courses/:id/quizzes/:quizId/results/:studentId?attempt=<id>  หน้า "ดู" การทำของผู้เรียน 1 คน + เฉลย
 *                     (ผู้สอน / ผู้ดูแลระบบ — ขั้น 5.7 ข ; ผู้เรียนเปิด → กลับหน้าแรก กันเห็นเฉลย)
 *   /courses/:id/quizzes/:quizId/attempts/:attemptId  หน้าทำแบบทดสอบ (ผู้เรียน — ขั้น 5.6 ข) — **อยู่นอกโครง
 *                     AppShell** (ไม่มี sidebar / เมนู — ขฟ1: ทั้งจอเป็นของข้อสอบ) แต่ยังตรวจการเข้าสู่ระบบ
 *   /courses/:id/students  หน้ารายวิชา แท็บผู้เรียน (ขั้น 3.6 ; ย้ายจาก /courses/:id ในขั้น 4.5)
 *   /courses/:id/settings  หน้ารายวิชา แท็บตั้งค่า (ผู้สอน — ขั้น 3.6 ; ผู้เรียนเปิดแล้วได้ "ไม่พบรายวิชา")
 *                     (ไม่ใช้ /admin/... เพราะตอน deploy Django ใช้ /admin/ เป็นหน้า Django admin
 *                      บนโดเมนเดียวกัน — รีเฟรชหน้า /admin/users จะไปโผล่หน้า Django แทน)
 *   /dev/components   ตัวอย่างคอมโพเนนต์ (เฉพาะโหมดพัฒนา)
 *   /dev/health       ทดสอบสุขภาพระบบ (เฉพาะโหมดพัฒนา)
 *   อื่น ๆ             ไม่มีหน้านี้ → พากลับหน้าแรก (หน้า "ไม่พบหน้านี้" ยังไม่มี wireframe)
 *
 * รูปแบบ router (ขั้น 2.7 — ผู้ใช้เลือกข้อ 2.ก): ใช้ "data router" (createBrowserRouter + RouterProvider)
 * แทน <BrowserRouter> เดิม เพราะมีตัวกันออกจากหน้า (useBlocker) ที่กันได้ทุกทาง — เมนู, ปุ่มย้อนกลับ,
 * ลิงก์ — ใช้ในหน้านำเข้า CSV (กันรหัสผ่านหายก่อนดาวน์โหลด) และหน้าอื่นในก้อนหลังได้
 * ที่อยู่และหน้าทุกหน้าเหมือนเดิม — เปลี่ยนแค่วิธีประกอบ router
 */
import { lazy, Suspense } from 'react'
import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Route,
  type RouteObject,
} from 'react-router'
import { RedirectIfAuthed, RequireAuth } from './auth/guards'
import AppShell from './components/layout/AppShell'
import QuizTakePage from './pages/courses/studentQuizzes/QuizTakePage'
import HomePage from './pages/HomePage'
import LoginPage from './pages/LoginPage'
import ProfilePage from './pages/profile/ProfilePage'
import CsvImportPage from './pages/admin/users/import/CsvImportPage'
import { CourseRoute, MyCoursesRoute, QuizRoute } from './pages/courses/CourseRoutes'
import ContentTab from './pages/courses/content/ContentTab'
import QuizQuestionsTab from './pages/courses/quizzes/QuizQuestionsTab'
import QuizSettingsTab from './pages/courses/quizzes/QuizSettingsTab'
import QuizzesTab from './pages/courses/quizzes/QuizzesTab'
import AttemptViewPage from './pages/courses/quizResults/AttemptViewPage'
import ResultsTab from './pages/courses/quizResults/ResultsTab'
import SettingsTab from './pages/courses/SettingsTab'
import StudentsTab from './pages/courses/StudentsTab'
import UsersPage from './pages/admin/users/UsersPage'

// หน้าสำหรับนักพัฒนา: โหลดแยกไฟล์เมื่อเปิดหน้านั้นเท่านั้น
// import.meta.env.DEV เป็น false ตอน build → Vite ตัดโค้ดส่วนนี้ทิ้ง ไม่อยู่ในไฟล์ที่ deploy
const ComponentGallery = import.meta.env.DEV ? lazy(() => import('./dev/ComponentGallery')) : null
const HealthPage = import.meta.env.DEV ? lazy(() => import('./dev/HealthPage')) : null

/** แผนที่ของหน้าทั้งหมด (ใช้ทั้งในแอปจริงและใน test — test สร้าง router ในหน่วยความจำจากแผนที่เดียวกัน) */
export const appRoutes: RouteObject[] = createRoutesFromElements(
  <>
    <Route
      path="/login"
      element={
        <RedirectIfAuthed>
          <LoginPage />
        </RedirectIfAuthed>
      }
    />
    {/* โครงหน้าจอหลัก: หน้าลูกแสดงตรง <Outlet /> ของ AppShell — เพิ่มหน้าใหม่ของก้อนถัดไปที่นี่ */}
    <Route
      element={
        <RequireAuth>
          <AppShell />
        </RequireAuth>
      }
    >
      <Route path="/" element={<HomePage />} />
      <Route path="/profile" element={<ProfilePage />} />
      {/* หน้าของผู้ดูแลระบบ: ยามชั้นที่สองตรวจบทบาท (ซ่อนหน้าจอเท่านั้น — backend ตรวจสิทธิ์ทุกคำขอ) */}
      <Route
        path="/users"
        element={
          <RequireAuth roles={['admin']}>
            <UsersPage />
          </RequireAuth>
        }
      />
      <Route
        path="/users/import"
        element={
          <RequireAuth roles={['admin']}>
            <CsvImportPage />
          </RequireAuth>
        }
      />
      {/* รายวิชาของฉัน: ผู้สอน (ขั้น 3.5) + ผู้เรียน (ขั้น 3.7) + จัดการรายวิชาของผู้ดูแลระบบ (ขั้น 3.8)
          — สลับหน้าตามบทบาทใน CourseRoutes */}
      <Route
        path="/courses"
        element={
          <RequireAuth roles={['admin', 'teacher', 'student']}>
            <MyCoursesRoute />
          </RequireAuth>
        }
      />
      {/* หน้ารายวิชา: ผู้สอน / ผู้ดูแลระบบ = CoursePage + แท็บตรง <Outlet /> ;
          ผู้เรียน = StudentCoursePage (ไม่มีแท็บ) */}
      <Route
        path="/courses/:courseId"
        element={
          <RequireAuth roles={['admin', 'teacher', 'student']}>
            <CourseRoute />
          </RequireAuth>
        }
      >
        {/* แท็บเนื้อหาเป็นแท็บแรก (กช1) ; แท็บผู้เรียนย้ายไป /students (ขั้น 4.5) */}
        <Route index element={<ContentTab />} />
        <Route path="quizzes" element={<QuizzesTab />} />
        <Route path="students" element={<StudentsTab />} />
        <Route path="settings" element={<SettingsTab />} />
      </Route>
      {/* หน้าแบบทดสอบ 1 ชุด — ไม่อยู่ใต้หน้ารายวิชา (ไม่มีหัวรายวิชา ตาม board) ; สลับหน้าตามบทบาทใน CourseRoutes:
          ผู้สอน / ผู้ดูแลระบบ = QuizPage (ขั้น 5.5 ก1) แท็บย่อย: คำถาม (ก2 — หน้าเริ่มต้น เพราะงานหลักหลังสร้างชุด
          คือใส่คำถาม) / ตั้งค่า (ก1) ; ผู้เรียน = หน้าก่อนเริ่มทำ (ขั้น 5.6 ก — ไม่ใช้แท็บย่อย) */}
      <Route
        path="/courses/:courseId/quizzes/:quizId"
        element={
          <RequireAuth roles={['admin', 'teacher', 'student']}>
            <QuizRoute />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="questions" replace />} />
        <Route path="questions" element={<QuizQuestionsTab />} />
        <Route path="settings" element={<QuizSettingsTab />} />
        <Route path="results" element={<ResultsTab />} />
      </Route>
      {/* หน้า "ดู" การทำของผู้เรียน (ขั้น 5.7 ข) — หน้าแยก ไม่อยู่ใต้แท็บของ QuizPage (board C5QuizAttemptView
          ไม่มีหัวแบบทดสอบ + แท็บ ; มีปุ่มกลับแท็บผลการทำแทน) ; มีเฉลย จึงไม่ให้ผู้เรียนเปิด */}
      <Route
        path="/courses/:courseId/quizzes/:quizId/results/:studentId"
        element={
          <RequireAuth roles={['admin', 'teacher']}>
            <AttemptViewPage />
          </RequireAuth>
        }
      />
    </Route>
    {/* หน้าทำแบบทดสอบ: นอก AppShell (ไม่มี sidebar) ; เฉพาะผู้เรียน — บทบาทอื่นกลับหน้าแรก */}
    <Route
      path="/courses/:courseId/quizzes/:quizId/attempts/:attemptId"
      element={
        <RequireAuth roles={['student']}>
          <QuizTakePage />
        </RequireAuth>
      }
    />
    {ComponentGallery && (
      <Route
        path="/dev/components"
        element={
          <Suspense fallback={null}>
            <ComponentGallery />
          </Suspense>
        }
      />
    )}
    {HealthPage && (
      <Route
        path="/dev/health"
        element={
          <Suspense fallback={null}>
            <HealthPage />
          </Suspense>
        }
      />
    )}
    <Route path="*" element={<Navigate to="/" replace />} />
  </>,
)

/** router ของแอปจริง (ใช้ที่อยู่ในแถบที่อยู่ของเบราว์เซอร์) — Root.tsx สร้างครั้งเดียว */
export function createAppRouter() {
  return createBrowserRouter(appRoutes)
}
