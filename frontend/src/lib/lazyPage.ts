/**
 * โหลดหน้าแยกไฟล์ (code splitting — ขั้น D.2 ช แบบ ห1) + รับมือไฟล์หน้าเก่าหลัง deploy (งฎ1)
 *
 * ทำไมแบ่งไฟล์: เดิมทุกหน้ารวมอยู่ใน JS ไฟล์เดียว 1.1 MB — เปิดหน้าเข้าสู่ระบบก็ต้องโหลดหน้าแก้คำถามด้วย
 * ใช้ React.lazy (วิธีมาตรฐานของ React) → Vite แยกแต่ละหน้าเป็นไฟล์ของตัวเอง โหลดเมื่อเปิดหน้านั้นครั้งแรก
 * ระหว่างรอโหลด <Suspense> แสดง PageLoading (งญ1 — components/layout/PageLoading.tsx)
 *
 * ปัญหาที่เกิดจากการแบ่งไฟล์: ชื่อไฟล์มีรหัสเนื้อหา (เช่น ContentTab-a1b2.js) — deploy รุ่นใหม่แล้วไฟล์รุ่นก่อน
 * หายจากเซิร์ฟเวอร์ (backend ตอบ 404 จริง — common/frontend.py) คนที่เปิดแท็บค้างไว้แล้วกดไปหน้าที่ยังไม่เคยเปิด
 * จะโหลดไฟล์ไม่ได้ → งฎ1 (ผู้ใช้เลือก): **โหลดหน้าใหม่อัตโนมัติ 1 ครั้ง** (ได้ index.html รุ่นใหม่ที่ชี้ไฟล์ชุดใหม่) ;
 * ถ้ายังไม่ได้อีก (เช่น เน็ตหลุดจริง) → โยน NewVersionError ให้ RouteError แสดงกล่อง "กดโหลดหน้าใหม่"
 * "1 ครั้ง" นับด้วยเวลาใน sessionStorage — โหลดใหม่ซ้ำภายใน 60 วินาทีไม่ทำ (กันรีเฟรชวนไม่จบ)
 */
import { lazy, type ComponentType } from 'react'

/** error ที่บอกว่าโหลดไฟล์ของหน้าไม่ได้หลังลองโหลดหน้าใหม่แล้ว — RouteError แสดงกล่องเว็บมีรุ่นใหม่ */
export class NewVersionError extends Error {
  constructor(cause: unknown) {
    super('A page file could not be loaded (the site may have a new version).', { cause })
    this.name = 'NewVersionError'
  }
}

/** ชื่อใน sessionStorage (คำนำหน้า mangosteen: เหมือน useStoredState) — เก็บเวลาที่โหลดหน้าใหม่ครั้งล่าสุด */
export const RELOAD_KEY = 'mangosteen:new-version-reload'
/** ภายในกี่มิลลิวินาทีหลังโหลดใหม่ จึงถือว่า "โหลดใหม่ไปแล้ว ไม่ทำซ้ำ" */
const RELOAD_WINDOW_MS = 60_000

/**
 * โหลดหน้าใหม่ถ้ายังไม่ได้ทำเมื่อไม่นานนี้ — คืน true ถ้าสั่งโหลดใหม่แล้ว
 * (sessionStorage ใช้ไม่ได้ เช่น โหมดส่วนตัวบางแบบ → ไม่โหลดใหม่ แสดงกล่องให้กดเองแทน กันวนไม่จบ)
 */
export function reloadOnce(now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0)
    if (now - last < RELOAD_WINDOW_MS) return false
    sessionStorage.setItem(RELOAD_KEY, String(now))
  } catch {
    return false
  }
  window.location.reload()
  return true
}

/**
 * React.lazy ที่รับมือไฟล์หน้าเก่าหลัง deploy (งฎ1)
 * ใช้: const ProfilePage = lazyPage(() => import('../pages/profile/ProfilePage'))
 * หน้าที่ export แบบมีชื่อ: lazyPage(() => import('./CourseRoutes').then((m) => ({ default: m.CourseRoute })))
 */
export function lazyPage<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  return lazy(() =>
    load().catch((error: unknown) => {
      // สั่งโหลดหน้าใหม่แล้ว → รอเฉย ๆ (หน้ากำลังจะถูกแทนที่) ไม่แสดง error ให้กระพริบ
      if (reloadOnce()) return new Promise<never>(() => {})
      throw new NewVersionError(error)
    }),
  )
}
