/**
 * ข้อมูลที่หน้าแบบทดสอบ (QuizPage) ส่งให้แท็บย่อย (ตั้งค่า — ขั้น 5.5 ก1 ; คำถาม — ก2 ; ผลการทำ — 5.7 ข)
 * แบบเดียวกับ useCoursePage ของหน้ารายวิชา
 */
import { useEffect } from 'react'
import { useOutletContext } from 'react-router'
import type { Module } from '../../../api/content'
import type { Course } from '../../../api/courses'
import type { QuizDetail } from '../../../api/quizzes'

/** สิ่งที่ค้างอยู่ในแท็บย่อย: ตั้งค่า / คำถามแก้แล้วยังไม่บันทึก หรือกำลังส่งไฟล์ประกอบโจทย์ ; null = ไม่มี */
export type UnsavedWork = 'settings' | 'question' | 'upload' | null

export type QuizPageContext = {
  course: Course
  quiz: QuizDetail
  /** บทของวิชา (ช่อง "บท" ในแท็บตั้งค่า) — โหลดไม่สำเร็จ = [] */
  modules: Module[]
  /** ผู้ดูแลระบบ (ดูอย่างเดียว) / วิชาที่ปิดแล้ว → ไม่มีปุ่มบันทึก / เผยแพร่ */
  readOnly: boolean
  isAdmin: boolean
  /** แท็บย่อยแจ้งว่ามีอะไรค้างอยู่ (เรียกผ่าน useReportUnsaved) */
  reportUnsaved: (work: UnsavedWork) => void
}

/** ข้อมูลของหน้าแบบทดสอบ (ใช้ในแท็บย่อย) */
export function useQuizPage(): QuizPageContext {
  return useOutletContext<QuizPageContext>()
}

/**
 * แจ้งหน้าแบบทดสอบว่าแท็บนี้มีงานค้าง → ปุ่ม "เผยแพร่" ที่หัวหน้าถามก่อน
 * ทำไมต้องแจ้ง: ปุ่มอยู่คนละชิ้นกับฟอร์ม จึงไม่รู้เองว่าฟอร์มยังไม่บันทึก แล้วจะเผยแพร่ฉบับเก่าออกไปเงียบ ๆ
 */
export function useReportUnsaved(work: UnsavedWork): void {
  const { reportUnsaved } = useQuizPage()
  useEffect(() => {
    reportUnsaved(work)
    // ออกจากแท็บ → ไม่มีงานค้างแล้ว
    return () => reportUnsaved(null)
  }, [work, reportUnsaved])
}
