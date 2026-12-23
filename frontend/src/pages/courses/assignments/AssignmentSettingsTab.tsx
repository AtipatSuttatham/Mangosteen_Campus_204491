/**
 * แท็บ "โจทย์และการตั้งค่า" ของหน้างาน (ที่อยู่ /courses/:courseId/assignments/:assignmentId — แท็บเริ่มต้น)
 * เดิมเป็นเนื้อหาหลักของ AssignmentPage (ขั้น 6.4) — แยกเป็นแท็บเมื่อมีแท็บ "งานที่ส่ง" ในขั้น 6.6 ข
 * ที่อยู่เดิมยังเปิดหน้านี้เหมือนเดิม (ลิงก์ "แก้ไข" ในแท็บงานไม่ต้องเปลี่ยน)
 */
import { AssignmentForm } from './AssignmentForm'
import { useAssignmentPage } from './assignmentPageContext'

export default function AssignmentSettingsTab() {
  const { courseId, assignment, modules, readOnly } = useAssignmentPage()
  return (
    // key = รหัสงาน: เปลี่ยนงานโดยตรง (ย้อนกลับ / พิมพ์ที่อยู่) → ฟอร์มสร้างใหม่ ค่าที่แก้ค้างไม่ติดไปงานอื่น
    <AssignmentForm
      key={assignment.id}
      courseId={courseId}
      assignment={assignment}
      modules={modules}
      readOnly={readOnly}
    />
  )
}
