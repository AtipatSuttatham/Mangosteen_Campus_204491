/**
 * test ของ courseCache: หลังแก้ข้อมูลแต่ละแบบ ต้องล้างแคชชุดที่ถูกต้อง — ไม่ขาด (หน้าอื่นแสดงข้อมูลเก่า)
 * และไม่เกิน (รายชื่อผู้สอน / ภาคเรียนเก็บไว้ 5 นาที ล้างโดยไม่จำเป็นก็ขอใหม่โดยเปล่าประโยชน์)
 * (รอบปรับโครงสร้างหลังขั้น 3.8)
 */
import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import {
  ADMIN_COURSES_KEY,
  ADMIN_TEACHERS_KEY,
  ADMIN_TERMS_KEY,
  afterCourseAction,
  afterCourseCreated,
  afterCourseDeleted,
  afterCourseIdChanged,
  afterCourseSaved,
  afterTeacherChanged,
  candidatesKey,
  courseKey,
  MY_COURSES_KEY,
  refreshCourse,
  refreshStudentAssignment,
  rosterKey,
  studentAssignmentKey,
  studentAssignmentsKey,
} from './courseCache'

/** แคชตัวอย่าง: มีข้อมูลทุกชุด (วิชา 5 + วิชาอื่น 6) */
function filledClient() {
  const queryClient = new QueryClient()
  for (const key of [
    MY_COURSES_KEY,
    [...ADMIN_COURSES_KEY, { page: 1 }],
    ADMIN_TEACHERS_KEY,
    ADMIN_TERMS_KEY,
    courseKey('204111-1-2569'),
    [...rosterKey('204111-1-2569'), { status: 'active' }],
    [...candidatesKey('204111-1-2569'), 'กม'],
    courseKey('204212-1-2569'),
  ]) {
    queryClient.setQueryData(key, [])
  }
  return queryClient
}

/** ชื่อชุดที่ถูกล้าง (เรียงตามที่ใส่ในแคช) */
function invalidatedKeys(queryClient: QueryClient) {
  return queryClient
    .getQueryCache()
    .getAll()
    .filter((query) => query.state.isInvalidated)
    .map((query) => query.queryKey[0])
}

describe('courseCache — หลังแก้อะไร ล้างอะไร', () => {
  it('เผยแพร่ / รหัสเข้าร่วม / ปิด / เปิดคืน → รายการวิชาเท่านั้น', async () => {
    const queryClient = filledClient()
    await afterCourseAction(queryClient)
    expect(invalidatedKeys(queryClient)).toEqual(['my-courses', 'admin-courses'])
  })

  it('บันทึกข้อมูลรายวิชา → รายการวิชา + ภาคเรียน', async () => {
    const queryClient = filledClient()
    await afterCourseSaved(queryClient)
    expect(invalidatedKeys(queryClient)).toEqual(['my-courses', 'admin-courses', 'admin-terms'])
  })

  it('เปลี่ยนผู้สอน → รายการวิชา + รายชื่อผู้สอน', async () => {
    const queryClient = filledClient()
    await afterTeacherChanged(queryClient)
    expect(invalidatedKeys(queryClient)).toEqual(['my-courses', 'admin-courses', 'admin-teachers'])
  })

  it('สร้างรายวิชา → รายการวิชา + รายชื่อผู้สอน + ภาคเรียน', async () => {
    const queryClient = filledClient()
    await afterCourseCreated(queryClient)
    expect(invalidatedKeys(queryClient)).toEqual([
      'my-courses',
      'admin-courses',
      'admin-teachers',
      'admin-terms',
    ])
  })

  it('ลบรายวิชา → เหมือนสร้าง + ข้อมูลของวิชานั้นถูกทิ้ง (วิชาอื่นยังอยู่)', async () => {
    const queryClient = filledClient()
    await afterCourseDeleted(queryClient, '204111-1-2569')
    expect(invalidatedKeys(queryClient)).toEqual([
      'my-courses',
      'admin-courses',
      'admin-teachers',
      'admin-terms',
    ])
    expect(queryClient.getQueryData(courseKey('204111-1-2569'))).toBeUndefined()
    expect(queryClient.getQueryData(courseKey('204212-1-2569'))).toEqual([])
  })

  it('เปลี่ยนรหัส / ปี / ภาค → ทิ้งแคชทุกชุดของ id เดิม ไม่แตะวิชาอื่น', async () => {
    const queryClient = filledClient()
    await afterCourseIdChanged(queryClient, '204111-1-2569')
    expect(invalidatedKeys(queryClient)).toEqual(['my-courses', 'admin-courses', 'admin-terms'])
    expect(
      queryClient.getQueryCache().findAll({ predicate: (q) => q.queryKey[1] === '204111-1-2569' }),
    ).toEqual([])
    expect(queryClient.getQueryData(courseKey('204212-1-2569'))).toEqual([])
  })

  it('โหลดวิชาใหม่ทั้งหมด → ข้อมูลของวิชานั้นทุกชุด + รายการวิชา ; ไม่แตะวิชาอื่นและรายชื่อผู้สอน / ภาคเรียน', async () => {
    const queryClient = filledClient()
    await refreshCourse(queryClient, '204111-1-2569')
    expect(invalidatedKeys(queryClient)).toEqual([
      'my-courses',
      'admin-courses',
      'course',
      'roster',
      'enrollment-candidates',
    ])
    expect(queryClient.getQueryState(courseKey('204212-1-2569'))?.isInvalidated).toBe(false)
  })

  it('ผู้เรียนส่งงาน → รายการงานของวิชา + หน้างานชิ้นนั้น ; ไม่แตะงานชิ้นอื่น / วิชาอื่น', async () => {
    const queryClient = new QueryClient()
    for (const key of [
      studentAssignmentsKey('204111-1-2569'),
      studentAssignmentKey('204111-1-2569', 7),
      studentAssignmentKey('204111-1-2569', 8),
      studentAssignmentsKey('204212-1-2569'),
    ]) {
      queryClient.setQueryData(key, [])
    }
    await refreshStudentAssignment(queryClient, '204111-1-2569', 7)
    const stale = queryClient
      .getQueryCache()
      .getAll()
      .filter((query) => query.state.isInvalidated)
      .map((query) => query.queryKey)
    expect(stale).toEqual([studentAssignmentsKey('204111-1-2569'), studentAssignmentKey('204111-1-2569', 7)])
  })
})
