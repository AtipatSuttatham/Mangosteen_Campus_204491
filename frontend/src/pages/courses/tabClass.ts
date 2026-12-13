/**
 * หน้าตาแท็บ (ใส่ใน className ของ NavLink): ขีดม่วงใต้แท็บที่เปิดอยู่
 * ใช้ร่วมกัน 3 ที่ — หัวรายวิชาของผู้สอน (CourseHeader), หัวรายวิชาของผู้เรียน (StudentCourseHeader)
 * และแท็บย่อยของหน้าแบบทดสอบ (quizzes/QuizPage) — รวมไว้ที่เดียวในขั้น 5.6 ก (เดิมเขียนซ้ำ 2 ที่)
 * แยกเป็นไฟล์ .ts เพราะไฟล์คอมโพเนนต์ (.tsx) ส่งออกได้เฉพาะคอมโพเนนต์ (กติกา react-refresh ของ ESLint)
 */
export const tabClass = ({ isActive }: { isActive: boolean }) =>
  'inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-0.5 py-3 text-[15px] no-underline ' +
  'focus-visible:outline-2 focus-visible:outline-accent ' +
  (isActive ? 'border-brand font-semibold text-ink' : 'border-transparent text-ink-muted')
