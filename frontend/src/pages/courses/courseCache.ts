/**
 * ชื่อที่เก็บข้อมูล (query key ของ TanStack Query) ของหน้ารายวิชาทั้งหมด + "หลังแก้อะไร ต้องล้างแคชไหนบ้าง"
 * รวมไว้ที่เดียว (รอบปรับโครงสร้างหลังขั้น 3.8) — เดิมพิมพ์ชื่อตรง ๆ กระจายหลายไฟล์ พิมพ์ผิดแล้วข้อมูลไม่โหลดใหม่โดยไม่มีใครเตือน
 *
 * หลักการ: ล้างแคช (invalidate) = บอกว่าข้อมูลชุดนั้นเก่าแล้ว → หน้าที่ใช้อยู่โหลดใหม่ทันที หน้าที่ไม่ได้เปิดโหลดใหม่ตอนเปิด
 * ล้างชุดที่ไม่มีในแคช (เช่น ผู้สอนไม่เคยโหลดรายการของผู้ดูแลระบบ) ไม่มีผลอะไร
 */
import type { QueryClient, QueryKey } from '@tanstack/react-query'

// ---- ชื่อที่เก็บข้อมูล ----

/** รายวิชาของฉัน (ผู้สอน) */
export const MY_COURSES_KEY = ['my-courses'] as const
/** รายวิชาของฉัน (ผู้เรียน) */
export const STUDENT_COURSES_KEY = ['my-student-courses'] as const
/** รายการรายวิชาทั้งระบบของผู้ดูแลระบบ (คำต่อท้ายคือตัวกรอง) */
export const ADMIN_COURSES_KEY = ['admin-courses'] as const
/** รายชื่อผู้สอนทั้งหมด (ช่องเลือกผู้สอน + ตัวกรอง) */
export const ADMIN_TEACHERS_KEY = ['admin-teachers'] as const
/** ภาคเรียนที่มีรายวิชา (ตัวกรอง) */
export const ADMIN_TERMS_KEY = ['admin-terms'] as const

/** ข้อมูลวิชา 1 วิชาของหน้ารายวิชา (ผู้สอน / ผู้ดูแลระบบ) */
export const courseKey = (courseId: string) => ['course', courseId] as const
/** หน้ารายวิชาของผู้เรียน */
export const studentCourseKey = (courseId: string) => ['student-course', courseId] as const
/** รายชื่อผู้เรียนในวิชา (คำต่อท้ายคือตัวกรอง) */
export const rosterKey = (courseId: string) => ['roster', courseId] as const
/** ผลค้นหาผู้เรียนเพื่อเพิ่มเข้าวิชา (คำต่อท้ายคือคำค้น) */
export const candidatesKey = (courseId: string) => ['enrollment-candidates', courseId] as const
/** หน่วยการเรียน + เนื้อหาของวิชา (แท็บเนื้อหา — ขั้น 4.5) */
export const modulesKey = (courseId: string) => ['modules', courseId] as const
/** หน่วย + เนื้อหาที่เผยแพร่ของวิชา ฉบับผู้เรียน (หน้าบทเรียน — ขั้น 4.7 ก) — แยกจาก modulesKey เพราะคำตอบคนละรูปแบบ */
export const studentModulesKey = (courseId: string) => ['student-modules', courseId] as const
/** แบบทดสอบทุกชุดของวิชา ฉบับผู้สอน (แท็บแบบทดสอบ + เลขในแท็บ — ขั้น 5.5 ก1) */
export const quizzesKey = (courseId: string) => ['quizzes', courseId] as const
/** แบบทดสอบ 1 ชุด + คำถาม ฉบับผู้สอน (หน้าแบบทดสอบ — ขั้น 5.5 ก1) */
export const quizKey = (courseId: string, quizId: number) => ['quiz', courseId, quizId] as const
/**
 * แบบทดสอบของวิชา ฉบับผู้เรียน (แท็บแบบทดสอบ + ท้ายบทเรียน + เลขในแท็บ — ขั้น 5.6 ก)
 * แยกจาก quizzesKey เพราะคำตอบคนละรูปแบบ (ที่อยู่เดียวกัน backend สลับตามบทบาท — แบบ studentModulesKey)
 */
export const studentQuizzesKey = (courseId: string) => ['student-quizzes', courseId] as const
/** แบบทดสอบ 1 ชุด + การทำที่ผ่านมา ฉบับผู้เรียน (หน้าก่อนเริ่ม — ขั้น 5.6 ก) */
export const studentQuizKey = (courseId: string, quizId: number) =>
  ['student-quiz', courseId, quizId] as const
/** การทำ 1 ครั้งของผู้เรียน (หน้าทำแบบทดสอบ — ขั้น 5.6 ข) */
export const studentAttemptKey = (courseId: string, attemptId: number) =>
  ['student-attempt', courseId, attemptId] as const
/**
 * แท็บผลการทำของผู้สอน (ขั้น 5.7 ข) — ตัวกรอง / คำค้น / หน้า ต่อท้ายตอนใช้ ; ล้างด้วย
 * ['quiz-results', courseId, quizId] ได้ทุกหน้าพร้อมกัน
 */
export const quizResultsKey = (courseId: string, quizId: number) =>
  ['quiz-results', courseId, quizId] as const
/** การทำทุกครั้งของผู้เรียน 1 คน (แถบเลือกครั้งในหน้า "ดู" — ขั้น 5.7 ข) */
export const studentResultKey = (courseId: string, quizId: number, studentId: string) =>
  ['student-result', courseId, quizId, studentId] as const
/** การทำ 1 ครั้งฉบับผู้สอน (มีเฉลย) — แยกจาก studentAttemptKey เพราะคำตอบคนละรูปแบบ (ที่อยู่เดียวกัน) */
export const teacherAttemptKey = (courseId: string, attemptId: number) =>
  ['teacher-attempt', courseId, attemptId] as const

/** งานทุกสถานะของวิชา (แท็บงานของผู้สอน + เลขบนแท็บ — ขั้น 6.4) */
export const assignmentsKey = (courseId: string) => ['assignments', courseId] as const
/** งาน 1 ชิ้น (หน้าแก้ไขงาน) */
export const assignmentKey = (courseId: string, assignmentId: number) =>
  ['assignment', courseId, assignmentId] as const
/**
 * งานของวิชา ฉบับผู้เรียน (แท็บงาน + เลขในแท็บ — ขั้น 6.5 ข)
 * แยกจาก assignmentsKey เพราะคำตอบคนละรูปแบบ (ที่อยู่เดียวกัน backend สลับตามบทบาท — แบบ studentQuizzesKey)
 */
export const studentAssignmentsKey = (courseId: string) => ['student-assignments', courseId] as const
/** งาน 1 ชิ้น + การส่งของฉัน ฉบับผู้เรียน (หน้าส่งงาน — ขั้น 6.5 ข) */
export const studentAssignmentKey = (courseId: string, assignmentId: number) =>
  ['student-assignment', courseId, assignmentId] as const
/** รายชื่อผู้เรียน + สถานะการส่งของงาน 1 ชิ้น (หน้าตรวจ — ขั้น 6.6 ข) */
export const gradingRosterKey = (courseId: string, assignmentId: number) =>
  ['grading-roster', courseId, assignmentId] as const
/** งานที่ผู้เรียน 1 คนส่ง (หน้าตรวจ — ขั้น 6.6 ข) */
export const gradingDetailKey = (courseId: string, assignmentId: number, studentId: string) =>
  ['grading-detail', courseId, assignmentId, studentId] as const
/** เนื้อไฟล์โค้ด / ข้อความที่ส่ง (แสดงในหน้าตรวจ — งร1) ; ไฟล์ที่ส่งแล้วไม่เปลี่ยน (ส่งใหม่ = ไฟล์ใหม่ id ใหม่) */
export const gradingFileTextKey = (courseId: string, fileId: number) =>
  ['grading-file-text', courseId, fileId] as const

// ---- หลังแก้ข้อมูล ต้องล้างอะไรบ้าง ----

/** ล้างหลายชุดพร้อมกัน แล้วรอจนครบ */
async function invalidate(queryClient: QueryClient, keys: readonly QueryKey[]): Promise<void> {
  await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}

/** รายการที่แสดงวิชา (ชื่อ / สถานะ / จำนวนผู้เรียน) — ใช้หลังเปลี่ยนอะไรก็ตามของวิชา */
const COURSE_LISTS = [MY_COURSES_KEY, ADMIN_COURSES_KEY]

/** เผยแพร่ / รหัสเข้าร่วม / ปิด / เปิดคืน : เปลี่ยนแค่สถานะที่เห็นในรายการ */
export function afterCourseAction(queryClient: QueryClient): Promise<void> {
  return invalidate(queryClient, COURSE_LISTS)
}

/** บันทึกข้อมูลรายวิชา: ปี / ภาคที่แก้ อาจทำให้รายการภาคในตัวกรองของผู้ดูแลระบบเปลี่ยน */
export function afterCourseSaved(queryClient: QueryClient): Promise<void> {
  return invalidate(queryClient, [...COURSE_LISTS, ADMIN_TERMS_KEY])
}

/**
 * เปลี่ยนรหัสวิชา / ปี / ภาค = id ของวิชาเปลี่ยน : รายการเปลี่ยนเหมือนบันทึกปกติ + ทิ้งแคชทุกชุดของ id เดิม
 * (ทุกชื่อแคชของวิชาในไฟล์นี้มี id ของวิชาอยู่ตำแหน่งที่ 2 ; id เดิมอาจถูกใช้กับวิชาใหม่ได้ภายหลัง)
 * เรียกหลังพาไปที่อยู่ใหม่แล้ว — ไม่งั้นหน้าที่เปิดอยู่จะขอข้อมูลของ id เดิมซ้ำแล้วขึ้น "ไม่พบรายวิชา"
 */
export async function afterCourseIdChanged(queryClient: QueryClient, oldId: string): Promise<void> {
  await afterCourseSaved(queryClient)
  queryClient.removeQueries({ predicate: (query) => query.queryKey[1] === oldId })
}

/** เปลี่ยนผู้สอน: จำนวนวิชาของผู้สอนเดิม / ใหม่เปลี่ยน (ตัวกรอง "ผู้สอน" แสดงเฉพาะคนที่มีวิชา) */
export function afterTeacherChanged(queryClient: QueryClient): Promise<void> {
  return invalidate(queryClient, [...COURSE_LISTS, ADMIN_TEACHERS_KEY])
}

/** สร้างรายวิชา: มีวิชาใหม่ในรายการ + อาจมีภาคใหม่ + จำนวนวิชาของผู้สอนเปลี่ยน */
export function afterCourseCreated(queryClient: QueryClient): Promise<void> {
  return invalidate(queryClient, [...COURSE_LISTS, ADMIN_TERMS_KEY, ADMIN_TEACHERS_KEY])
}

/** ลบรายวิชา: เหมือนสร้าง + ทิ้งข้อมูลของวิชานั้น (ไม่มีวิชานี้แล้ว ไม่ต้องโหลดใหม่) */
export async function afterCourseDeleted(queryClient: QueryClient, courseId: string): Promise<void> {
  await afterCourseCreated(queryClient)
  queryClient.removeQueries({ queryKey: courseKey(courseId) })
}

/** ข้อมูลของวิชานี้ทั้งหมด (หัวรายวิชา, รายชื่อ, ผลค้นหา) + รายการวิชา — ใช้เมื่อไม่แน่ใจว่าวิชาเปลี่ยนไปแค่ไหน */
export function refreshCourse(queryClient: QueryClient, courseId: string): Promise<void> {
  return invalidate(queryClient, [
    courseKey(courseId),
    rosterKey(courseId),
    candidatesKey(courseId),
    ...COURSE_LISTS,
  ])
}

/** หลังแก้หน่วย / เนื้อหา (เพิ่ม แก้ ลบ เลื่อน เผยแพร่): โหลดรายการหน่วยของวิชานี้ใหม่ */
export function refreshModules(queryClient: QueryClient, courseId: string): Promise<void> {
  return invalidate(queryClient, [modulesKey(courseId)])
}

/**
 * หลังสร้าง / แก้ / เผยแพร่ / ลบแบบทดสอบ: รายการแบบทดสอบของวิชา (แท็บ + เลขในแท็บ) + แบบทดสอบชุดนั้น
 * quizId ไม่ส่ง = ทุกชุดของวิชานี้ (เช่น หลังลบ — ชุดที่ลบไม่มีแล้ว ล้างทิ้งให้หมด)
 */
export function refreshQuizzes(queryClient: QueryClient, courseId: string, quizId?: number): Promise<void> {
  return invalidate(queryClient, [
    quizzesKey(courseId),
    quizId === undefined ? ['quiz', courseId] : quizKey(courseId, quizId),
  ])
}

/** หลังสร้าง / แก้ / เผยแพร่ / ลบงาน หรือแนบ / ลบไฟล์โจทย์: รายการงาน (แท็บ + เลขในแท็บ) + งานที่เปิดอยู่ */
export function refreshAssignments(queryClient: QueryClient, courseId: string): Promise<void> {
  return invalidate(queryClient, [assignmentsKey(courseId), ['assignment', courseId]])
}

/**
 * หลังผู้เรียนเริ่มทำ / ส่ง / หมดเวลา (ขั้น 5.6 ข): รายการแบบทดสอบของวิชา (กลุ่ม + ป้ายท้ายแถว)
 * + หน้าก่อนเริ่มของชุดนั้น (ปุ่มทำต่อ / การทำที่ผ่านมา)
 */
export function refreshStudentQuiz(
  queryClient: QueryClient,
  courseId: string,
  quizId: number,
): Promise<void> {
  return invalidate(queryClient, [studentQuizzesKey(courseId), studentQuizKey(courseId, quizId)])
}

/**
 * หลังผู้เรียนส่ง / ส่งใหม่ หรือส่งไม่ได้เพราะสถานะเปลี่ยน (ขั้น 6.5 ข): รายการงานของวิชา (กลุ่ม + ป้ายท้ายแถว)
 * + หน้าส่งงานของชิ้นนั้น
 */
export function refreshStudentAssignment(
  queryClient: QueryClient,
  courseId: string,
  assignmentId: number,
): Promise<void> {
  return invalidate(queryClient, [
    studentAssignmentsKey(courseId),
    studentAssignmentKey(courseId, assignmentId),
  ])
}

/**
 * หลังบันทึกคะแนน (ขั้น 6.6 ข): รายชื่อหน้าตรวจ (ป้าย / ตัวเลขบนปุ่มกรอง) + งานของทุกคนในงานนั้น
 * + รายการงาน (ป้าย "รอตรวจ" ในแท็บงาน) + งานที่เปิดอยู่ (คะแนนเต็มล็อกหลังตรวจคนแรก — งธ1)
 */
export function refreshGrading(
  queryClient: QueryClient,
  courseId: string,
  assignmentId: number,
): Promise<void> {
  return invalidate(queryClient, [
    gradingRosterKey(courseId, assignmentId),
    ['grading-detail', courseId, assignmentId],
    assignmentsKey(courseId),
    assignmentKey(courseId, assignmentId),
  ])
}
