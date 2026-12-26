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
 *   /courses/:id/assignments      หน้ารายวิชา แท็บงาน (ผู้สอน / ผู้ดูแลระบบ — ขั้น 6.4)
 *   /courses/:id/assignments/new  หน้าสร้างงาน (เฉพาะผู้สอน — ขั้น 6.4)
 *   /courses/:id/assignments/:assignmentId  หน้าแก้ไขงาน (ผู้สอน ; ผู้ดูแลระบบดูอย่างเดียว — ขั้น 6.4)
 *   /courses/:id/assignments/:assignmentId/submissions[/:studentId]  หน้าตรวจงาน (ผู้สอน ; ผู้ดูแลระบบดูอย่างเดียว — ขั้น 6.6)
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
 *
 * แบ่งไฟล์ตามหน้า (ขั้น D.2 ช — ห1): หน้าส่วนใหญ่โหลดแยกไฟล์ด้วย lazyPage() (lib/lazyPage.ts) เมื่อเปิดครั้งแรก
 * - โหลดทันที (ไม่แยก): โครงหน้าจอ AppShell, หน้าเข้าสู่ระบบ, หน้าแรก — หน้าแรกที่ทุกคนเห็น ไม่ควรรอโหลดเพิ่ม
 * - ระหว่างรอ: <Suspense> ใน AppShell / CoursePage / QuizPage แสดง PageLoading (งญ1) — หัวรายวิชา / แท็บยังอยู่
 * - โหลดไฟล์ไม่ได้หลัง deploy รุ่นใหม่: โหลดหน้าใหม่ 1 ครั้ง แล้วจึงแสดงกล่อง "เว็บมีรุ่นใหม่" ผ่าน
 *   errorElement={<RouteError />} (งฎ1) — ครอบหน้าทั้งหมดใน AppShell ด้วย route ไม่มีที่อยู่ (pathless)
 * เพิ่มหน้าใหม่: ใช้ lazyPage() แบบหน้าอื่น
 */
import { lazy, Suspense } from 'react'
import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Outlet,
  Route,
  type RouteObject,
} from 'react-router'
import { RedirectIfAuthed, RequireAuth } from './auth/guards'
import AppShell from './components/layout/AppShell'
import { PageLoading } from './components/layout/PageLoading'
import { RouteError } from './components/layout/RouteError'
import { ScrollToTop } from './components/layout/ScrollToTop'
import { lazyPage } from './lib/lazyPage'
import { AssignmentRoute, CourseRoute, MyCoursesRoute, QuizRoute } from './pages/courses/CourseRoutes'
import HomePage from './pages/HomePage'
import LoginPage from './pages/LoginPage'

// หน้าที่โหลดแยกไฟล์ (ขั้น D.2 ช) — หน้าของรายวิชาที่สลับตามบทบาทแยกไฟล์ใน CourseRoutes.tsx
const ProfilePage = lazyPage(() => import('./pages/profile/ProfilePage'))
const UsersPage = lazyPage(() => import('./pages/admin/users/UsersPage'))
const CsvImportPage = lazyPage(() => import('./pages/admin/users/import/CsvImportPage'))
const ContentTab = lazyPage(() => import('./pages/courses/content/ContentTab'))
const QuizzesTab = lazyPage(() => import('./pages/courses/quizzes/QuizzesTab'))
const AssignmentsTab = lazyPage(() => import('./pages/courses/assignments/AssignmentsTab'))
const NewAssignmentPage = lazyPage(() => import('./pages/courses/assignments/NewAssignmentPage'))
const AssignmentSettingsTab = lazyPage(() => import('./pages/courses/assignments/AssignmentSettingsTab'))
const SubmissionsTab = lazyPage(() => import('./pages/courses/grading/SubmissionsTab'))
const StudentsTab = lazyPage(() => import('./pages/courses/StudentsTab'))
const SettingsTab = lazyPage(() => import('./pages/courses/SettingsTab'))
const QuizQuestionsTab = lazyPage(() => import('./pages/courses/quizzes/QuizQuestionsTab'))
const QuizSettingsTab = lazyPage(() => import('./pages/courses/quizzes/QuizSettingsTab'))
const ResultsTab = lazyPage(() => import('./pages/courses/quizResults/ResultsTab'))
const AttemptViewPage = lazyPage(() => import('./pages/courses/quizResults/AttemptViewPage'))
const QuizTakePage = lazyPage(() => import('./pages/courses/studentQuizzes/QuizTakePage'))

// หน้าสำหรับนักพัฒนา: โหลดแยกไฟล์เมื่อเปิดหน้านั้นเท่านั้น
// import.meta.env.DEV เป็น false ตอน build → Vite ตัดโค้ดส่วนนี้ทิ้ง ไม่อยู่ในไฟล์ที่ deploy
const ComponentGallery = import.meta.env.DEV ? lazy(() => import('./dev/ComponentGallery')) : null
const HealthPage = import.meta.env.DEV ? lazy(() => import('./dev/HealthPage')) : null

/** แผนที่ของหน้าทั้งหมด (ใช้ทั้งในแอปจริงและใน test — test สร้าง router ในหน่วยความจำจากแผนที่เดียวกัน) */
export const appRoutes: RouteObject[] = createRoutesFromElements(
  // route นอกสุด ไม่มีที่อยู่: ครอบทุกหน้าให้เปิดหน้าใหม่แล้วเริ่มที่บนสุด (ขั้น 5.11)
  <Route
    element={
      <>
        <ScrollToTop />
        <Outlet />
      </>
    }
  >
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
      {/* route ไม่มีที่อยู่: ครอบทุกหน้าใน AppShell ด้วยตัวรับ error ของไฟล์หน้าเก่า (งฎ1) — กล่องแจ้งขึ้นใน
          พื้นที่เนื้อหา เมนูด้านข้างยังอยู่ */}
      <Route errorElement={<RouteError />}>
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
          <Route path="assignments" element={<AssignmentsTab />} />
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
        {/* หน้างาน (ขั้น 6.4) — ไม่อยู่ใต้หัวรายวิชา ตาม board ; ผู้ดูแลระบบสร้างงานไม่ได้ (ดูอย่างเดียว) */}
        <Route
          path="/courses/:courseId/assignments/new"
          element={
            <RequireAuth roles={['teacher']}>
              <NewAssignmentPage />
            </RequireAuth>
          }
        />
        {/* หน้างาน 1 ชิ้น — สลับตามบทบาทใน CourseRoutes: ผู้สอน / ผู้ดูแลระบบ = หน้างานที่มีแท็บย่อย (ขั้น 6.4 / 6.6) ;
          ผู้เรียน = หน้าส่งงาน (ขั้น 6.5 ข — ไม่มีแท็บย่อย จึงไม่แสดงหน้าลูก) */}
        <Route
          path="/courses/:courseId/assignments/:assignmentId"
          element={
            <RequireAuth roles={['admin', 'teacher', 'student']}>
              <AssignmentRoute />
            </RequireAuth>
          }
        >
          {/* แท็บเริ่มต้น = โจทย์และการตั้งค่า (ที่อยู่เดิมของหน้าแก้งาน — ลิงก์ "แก้ไข" ไม่ต้องเปลี่ยน) */}
          <Route index element={<AssignmentSettingsTab />} />
          {/* งานที่ส่ง (ขั้น 6.6 ข) — :studentId ไม่บังคับ: ไม่มี = รายชื่อ ; มี = งานของคนนั้น
            เส้นทางเดียว (ไม่แยก 2 เส้นทาง) ให้เปลี่ยนคนแล้วแท็บไม่ถูกสร้างใหม่ ; ผู้เรียนเปิดไม่ได้ (มีคะแนนของทุกคน) */}
          <Route
            path="submissions/:studentId?"
            element={
              <RequireAuth roles={['admin', 'teacher']}>
                <SubmissionsTab />
              </RequireAuth>
            }
          />
        </Route>
      </Route>
    </Route>
    {/* หน้าทำแบบทดสอบ: นอก AppShell (ไม่มี sidebar) ; เฉพาะผู้เรียน — บทบาทอื่นกลับหน้าแรก */}
    <Route
      path="/courses/:courseId/quizzes/:quizId/attempts/:attemptId"
      errorElement={<RouteError />}
      element={
        <RequireAuth roles={['student']}>
          {/* อยู่นอก AppShell จึงต้องมี Suspense ของตัวเอง */}
          <Suspense fallback={<PageLoading />}>
            <QuizTakePage />
          </Suspense>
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
  </Route>,
)

/** router ของแอปจริง (ใช้ที่อยู่ในแถบที่อยู่ของเบราว์เซอร์) — Root.tsx สร้างครั้งเดียว */
export function createAppRouter() {
  return createBrowserRouter(appRoutes)
}
