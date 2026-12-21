/**
 * ตัวช่วยของ test หน้ารายวิชา (ขั้น 3.6) — ข้อมูลสมมติ + วาดหน้า /courses/:courseId
 * ใช้เฉพาะใน test (ไฟล์ *.test.tsx) — ไม่ถูกรวมในหน้าเว็บจริง
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import type { Assignment } from '../../api/assignments'
import type { Course } from '../../api/courses'
import type { AddStudentsResult, EnrolledStudent, Enrollment, Roster } from '../../api/enrollments'
import type { QuizSummary } from '../../api/quizzes'
import { assignmentsKey, quizzesKey } from './courseCache'
import CoursePage from './CoursePage'
import StudentsTab from './StudentsTab'

export function makeCourse(overrides: Partial<Course> = {}): Course {
  return {
    id: '204111-1-2569',
    academic_year: 2569,
    semester: 1,
    code: '204111',
    name: 'Python พื้นฐาน',
    description: 'คำอธิบาย',
    teacher: { id: 'T7', first_name: 'กมล', last_name: 'ศรีวงศ์', is_active: true },
    is_closed: false,
    is_published: true,
    join_code_enabled: true,
    join_code: 'K7Q2XM9A',
    student_count: 2,
    can_delete: false,
    closed_at: null,
    closed_by: null,
    created_at: '2026-06-01T03:00:00Z',
    ...overrides,
  }
}

export function makeStudent(id: number, overrides: Partial<EnrolledStudent> = {}): EnrolledStudent {
  return {
    // id = รหัส เหมือนข้อมูลจริง
    id: `67051${id}`,
    first_name: `ชื่อ${id}`,
    last_name: `สกุล${id}`,
    email: `s${id}@example.com`,
    student_or_staff_id: `67051${id}`,
    is_active: true,
    ...overrides,
  }
}

export function makeEnrollment(id: number, overrides: Partial<Enrollment> = {}): Enrollment {
  return {
    id,
    student: makeStudent(id),
    status: 'active',
    method: 'join_code',
    enrolled_at: '2026-06-03T03:12:00Z',
    dropped_at: null,
    ...overrides,
  }
}

export function roster(results: Enrollment[], counts = { active: results.length, dropped: 0 }): Roster {
  return { count: results.length, next: null, previous: null, results, counts }
}

export const emptyResult: AddStudentsResult = { added: [], reactivated: [], already: [], failed: [] }

/**
 * วาดหน้ารายวิชาในแผนที่หน้าเหมือนของจริง — ค่าเริ่มต้นเปิดแท็บผู้เรียน (/students — ขั้น 4.5)
 * ส่งเนื้อหาแท็บตั้งค่า / แท็บเนื้อหาเข้ามาเมื่อต้องทดสอบแท็บนั้น (ไม่ส่ง = แท็บว่าง) ;
 * isAdmin = ผู้ดูแลระบบจัดการแทนผู้สอน (แถบส้ม + แท็บเนื้อหาดูอย่างเดียว)
 *
 * แท็บงาน (ขั้น 6.4) ใช้กติกาเดียวกันผ่าน prefillAssignments / assignments
 * แท็บแบบทดสอบ (ขั้น 5.5 ก1): หัวรายวิชาโหลดรายการแบบทดสอบเพื่อแสดงเลขบนแท็บ —
 * ค่าเริ่มต้นใส่รายการไว้ในแคชก่อน (prefillQuizzes = [] → แท็บแสดง "แบบทดสอบ 0") และไม่โหลดซ้ำ
 * (test ของแท็บอื่นจึงไม่ต้องปลอม API แบบทดสอบ และไม่ยิงคำขอจริง) ;
 * ส่ง null + ปลอม api/quizzes เองเมื่อทดสอบแท็บแบบทดสอบ
 */
export function renderCoursePage(
  path = '/courses/204111-1-2569/students',
  settings: ReactNode = null,
  content: ReactNode = null,
  isAdmin = false,
  {
    prefillQuizzes = [],
    quizzes = null,
    prefillAssignments = [],
    assignments = null,
  }: {
    prefillQuizzes?: QuizSummary[] | null
    quizzes?: ReactNode
    prefillAssignments?: Assignment[] | null
    assignments?: ReactNode
  } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (prefillQuizzes !== null) {
    queryClient.setQueryData(quizzesKey('204111-1-2569'), prefillQuizzes)
    queryClient.setQueryDefaults(['quizzes'], { staleTime: Infinity })
  }
  if (prefillAssignments !== null) {
    queryClient.setQueryData(assignmentsKey('204111-1-2569'), prefillAssignments)
    queryClient.setQueryDefaults(['assignments'], { staleTime: Infinity })
  }
  const router = createMemoryRouter(
    [
      { path: '/courses', element: <p>หน้ารายวิชาของฉัน</p> },
      // ปลายทางหลังสร้างแบบทดสอบ (หน้าแบบทดสอบจริงทดสอบแยกใน QuizPage.test.tsx)
      { path: '/courses/:courseId/quizzes/:quizId', element: <p>หน้าแบบทดสอบ</p> },
      {
        path: '/courses/:courseId',
        element: <CoursePage isAdmin={isAdmin} />,
        children: [
          { index: true, element: content },
          { path: 'quizzes', element: quizzes },
          { path: 'assignments', element: assignments },
          { path: 'students', element: <StudentsTab /> },
          { path: 'settings', element: settings },
        ],
      },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), router }
}
