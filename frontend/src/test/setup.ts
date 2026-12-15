/**
 * ไฟล์เตรียมความพร้อมที่ Vitest รันก่อน test ทุกไฟล์
 */
import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'
// เปิดระบบข้อความให้ test ทุกไฟล์ (เหมือนตอนแอปจริงเริ่มทำงานใน main.tsx)
import '../i18n'

// หน้าส่วนใหญ่โหลดแยกไฟล์ (React.lazy — ขั้น D.2 ช lib/lazyPage.ts) : ครั้งแรกที่ test เปิดหน้า Vitest ต้องแปลงไฟล์
// ของหน้านั้นก่อน ซึ่งช้ากว่า 1 วินาที (ค่าเริ่มต้นของ findBy / waitFor) ได้เมื่อรัน test หลายไฟล์พร้อมกัน
// → รอได้นานสุด 5 วินาที (สำเร็จเร็วก็จบเร็วเหมือนเดิม — แค่ไม่ล้มเพราะเครื่องช้า)
configure({ asyncUtilTimeout: 5000 })

// เพิ่มตัวตรวจผลสำหรับหน้าเว็บ (เช่น toBeInTheDocument) ผ่านบรรทัด import แรก
// และหลัง test แต่ละข้อ ให้ลบหน้าจอที่ render ไว้ออก เพื่อไม่ให้ test ข้อถัดไปเห็นของเก่า
afterEach(() => {
  cleanup()
})
