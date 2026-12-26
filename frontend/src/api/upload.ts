/**
 * ตัวส่งไฟล์ที่รายงานความคืบหน้าได้ (ขั้น 4.6 — ข้อตกลงก้อน 4 "ตัวช่วยอัปโหลดใช้ XHR")
 *
 * ทำไมไม่ใช้ apiFetch: fetch ของเบราว์เซอร์ยังบอกไม่ได้ว่าส่งไฟล์ไปแล้วกี่ไบต์
 * แต่ XMLHttpRequest (XHR) บอกได้ผ่าน xhr.upload.onprogress → ใช้ทำแถบความคืบหน้า
 *
 * ทำงานแบบเดียวกับ apiFetch ทุกอย่างที่เหลือ:
 *   - ต่อที่อยู่เป็น /api/v1/... ส่ง cookie ไปด้วย แนบ access token
 *   - บัตรใกล้หมดอายุ → แลกบัตรใหม่ก่อนเริ่มส่ง (ไม่ต้องส่งไฟล์ใหญ่ 2 รอบ และเวลาส่งงานไม่เลื่อนไปนับจากรอบหลัง)
 *   - ได้ 401 (บัตรหมดอายุ) → แลกบัตรใหม่ 1 ครั้งแล้วส่งไฟล์ซ้ำ (ความคืบหน้าเริ่มนับใหม่) ;
 *     แลกไม่ได้ → แจ้ง "ถูกให้ออกจากระบบกลางคัน"
 *   - error ทุกกรณีเป็น ApiError รูปแบบเดียวกัน (ใช้ readResponse ตัวเดียวกับ apiFetch)
 * เพิ่มเติม: ยกเลิกกลางทางได้ด้วย AbortSignal → โยน UploadAbortedError
 *          + onSent: บอกว่าส่งไฟล์ครบทุกไบต์แล้ว (แก้หลังตรวจขั้น 4.6 ก — กศ1)
 *   ⚠ หลัง onSent แล้ว การยกเลิกหยุดเซิร์ฟเวอร์ไม่ได้ (เซิร์ฟเวอร์ได้ไฟล์ครบและกำลังเก็บ / บันทึกอยู่)
 *     หน้าจอจึงต้องไม่ให้กดหยุดหลังจากนี้ — ถ้ายกเลิกไปแล้วผลจริงไม่แน่นอน ให้โหลดข้อมูลใหม่เสมอ
 *
 * ใช้ใน: เปลี่ยนไฟล์ในหน้าต่างแก้ไขเนื้อหา (ขั้น 4.6 ก) และอัปโหลดหลายไฟล์ (ขั้น 4.6 ข)
 */
import {
  accessTokenExpiresWithin,
  getAccessToken,
  notifySessionExpired,
  refreshSession,
} from '../auth/session'
import { API_BASE, ApiError, readResponse } from './client'

/** ความคืบหน้า: ส่งไปแล้วกี่ไบต์ จากทั้งหมดกี่ไบต์ */
export type UploadProgress = { loaded: number; total: number }

export type UploadOptions = {
  /** เรียกทุกครั้งที่เบราว์เซอร์ส่งข้อมูลไปได้อีกช่วงหนึ่ง */
  onProgress?: (progress: UploadProgress) => void
  /** สั่งยกเลิกการส่ง (เช่น ผู้ใช้กด "หยุดอัปโหลด") */
  signal?: AbortSignal
  /** ส่งไฟล์ครบทุกไบต์แล้ว — ต่อจากนี้รอเซิร์ฟเวอร์เก็บไฟล์และตอบกลับ (ยกเลิกไม่มีผลกับเซิร์ฟเวอร์แล้ว) */
  onSent?: () => void
}

/** ผู้ใช้สั่งยกเลิกการส่งเอง — ไม่ใช่ข้อผิดพลาด หน้าจอไม่ต้องขึ้นข้อความแดง */
export class UploadAbortedError extends Error {
  constructor() {
    super('Upload aborted')
    this.name = 'UploadAbortedError'
  }
}

/** ผลดิบของการส่ง 1 ครั้ง */
type RawResult = { status: number; text: string }

/** ส่ง FormData 1 ครั้งด้วย XHR (แนบ access token ล่าสุด) */
function sendOnce(
  path: string,
  form: FormData,
  { onProgress, signal, onSent }: UploadOptions,
): Promise<RawResult> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new UploadAbortedError())
      return
    }
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${API_BASE}${path}`)
    // ส่ง cookie ไปด้วยเสมอ (refresh token อยู่ใน httpOnly cookie) — เหมือน credentials: 'include'
    xhr.withCredentials = true
    xhr.setRequestHeader('Accept', 'application/json')
    const token = getAccessToken()
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    // ไม่ตั้ง Content-Type เอง — เบราว์เซอร์ใส่ multipart พร้อมเส้นคั่นให้

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.({ loaded: event.loaded, total: event.total })
    }
    // ส่งเนื้อคำขอครบแล้ว (ยังไม่ได้คำตอบ)
    xhr.upload.onload = () => onSent?.()
    const stop = () => xhr.abort()
    signal?.addEventListener('abort', stop, { once: true })
    const cleanup = () => signal?.removeEventListener('abort', stop)

    xhr.onload = () => {
      cleanup()
      resolve({ status: xhr.status, text: xhr.responseText })
    }
    // ไม่มีคำตอบกลับมาเลย (backend ปิดอยู่ / เน็ตหลุดกลางทาง)
    xhr.onerror = () => {
      cleanup()
      reject(new ApiError(0, 'network_error'))
    }
    xhr.onabort = () => {
      cleanup()
      reject(new UploadAbortedError())
    }
    xhr.send(form)
  })
}

/**
 * บัตรเหลืออายุไม่ถึงเท่านี้ → แลกใหม่ก่อนส่งไฟล์ (บัตรมีอายุ 15 นาที — ACCESS_TOKEN_LIFETIME ใน settings.py)
 * เผื่อไว้ 5 นาที เพราะ proxy ของ host บางเจ้ารับไฟล์ให้ครบก่อนค่อยส่งต่อ เซิร์ฟเวอร์จึงอาจตรวจบัตรช้ากว่าตอนเริ่มส่ง
 */
const RENEW_BEFORE_MS = 5 * 60_000

/**
 * ส่งไฟล์ (FormData) ไปที่ backend แบบ POST พร้อมรายงานความคืบหน้า
 * @param path ที่อยู่หลัง /api/v1 เช่น '/courses/204111-1-2569/contents/12/file/'
 * @returns ข้อมูล JSON ที่ backend ตอบ
 * @throws ApiError เมื่อไม่สำเร็จ ; UploadAbortedError เมื่อถูกยกเลิก
 */
export async function uploadWithProgress<T>(
  path: string,
  form: FormData,
  options: UploadOptions = {},
): Promise<T> {
  if (accessTokenExpiresWithin(RENEW_BEFORE_MS)) {
    // แลกไม่สำเร็จ (null / เน็ตหลุด) ไม่ต้องจัดการตรงนี้ — ส่งต่อไป แล้ว 401 / network_error ด้านล่างจัดการเหมือนเดิม
    await refreshSession().catch(() => null)
  }
  let result = await sendOnce(path, form, options)

  // บัตรรายวันหมดอายุ → แลกใหม่ 1 ครั้ง แล้วส่งไฟล์เดิมซ้ำ
  if (result.status === 401) {
    const refreshed = await refreshSession()
    if (refreshed) {
      result = await sendOnce(path, form, options)
    } else {
      notifySessionExpired()
    }
  }

  return readResponse<T>(result.status, result.text)
}
