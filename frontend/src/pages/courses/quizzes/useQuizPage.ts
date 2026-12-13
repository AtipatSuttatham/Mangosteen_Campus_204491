/**
 * ข้อมูลที่หน้าแบบทดสอบ (QuizPage) ส่งให้แท็บย่อย (ตั้งค่า — ขั้น 5.5 ก1 ; คำถาม — ก2 ; ผลการทำ — 5.7 ข)
 * แบบเดียวกับ useCoursePage ของหน้ารายวิชา
 */
import { useOutletContext } from 'react-router'
import type { Module } from '../../../api/content'
import type { Course } from '../../../api/courses'
import type { QuizDetail } from '../../../api/quizzes'

export type QuizPageContext = {
  course: Course
  quiz: QuizDetail
  /** บทของวิชา (ช่อง "บท" ในแท็บตั้งค่า) — โหลดไม่สำเร็จ = [] */
  modules: Module[]
  /** ผู้ดูแลระบบ (ดูอย่างเดียว) / วิชาที่ปิดแล้ว → ไม่มีปุ่มบันทึก / เผยแพร่ */
  readOnly: boolean
  isAdmin: boolean
}

/** ข้อมูลของหน้าแบบทดสอบ (ใช้ในแท็บย่อย) */
export function useQuizPage(): QuizPageContext {
  return useOutletContext<QuizPageContext>()
}
