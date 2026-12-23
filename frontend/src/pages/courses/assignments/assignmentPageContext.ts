/**
 * ข้อมูลที่หน้างาน 1 ชิ้นของผู้สอน (AssignmentPage) ส่งให้แท็บย่อยผ่าน <Outlet context> (ขั้น 6.6 ข)
 * แท็บย่อย: โจทย์และการตั้งค่า (AssignmentSettingsTab — ขั้น 6.4) / งานที่ส่ง (grading/SubmissionsTab — ขั้น 6.6)
 * แบบเดียวกับ quizzes/useQuizPage.ts ของหน้าแบบทดสอบ
 */
import type { UseQueryResult } from '@tanstack/react-query'
import { useOutletContext } from 'react-router'
import type { Assignment } from '../../../api/assignments'
import type { Module } from '../../../api/content'
import type { Course } from '../../../api/courses'
import type { Roster } from '../../../api/grading'

export type AssignmentPageContext = {
  courseId: string
  course: Course
  assignment: Assignment
  modules: Module[]
  /** ผู้ดูแลระบบ / วิชาที่ปิดแล้ว — ดูอย่างเดียว */
  readOnly: boolean
  isAdmin: boolean
  /** รายชื่อ + สถานะการส่ง — หน้างานโหลดไว้ เพราะใช้ทั้งเลขบนแท็บ "งานที่ส่ง" และในแท็บนั้น */
  rosterQuery: UseQueryResult<Roster>
}

export function useAssignmentPage(): AssignmentPageContext {
  return useOutletContext<AssignmentPageContext>()
}
