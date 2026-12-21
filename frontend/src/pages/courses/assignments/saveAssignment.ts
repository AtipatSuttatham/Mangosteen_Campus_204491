/**
 * ลำดับการบันทึกงาน + ไฟล์โจทย์ (ขั้น 6.4 — งพ1: ไฟล์ที่แนบเพิ่ม / ลบมีผลเมื่อกดบันทึก) — ไม่มี React ให้ทดสอบได้ตรง ๆ
 *
 *   งานใหม่:  สร้างเป็นร่าง → ส่งไฟล์ทีละไฟล์ → เผยแพร่ (ถ้าเลือก)
 *   งานเดิม:  ส่งไฟล์ใหม่ → บันทึกช่องที่แก้ → ลบไฟล์ที่เอาออก → เผยแพร่ (ถ้าเลือก)
 *
 * ทำไมเรียงแบบนี้:
 * - เผยแพร่เป็นขั้นสุดท้ายเสมอ — ไฟล์ส่งไม่สำเร็จ งานยังเป็นร่าง ผู้เรียนไม่เห็นงานที่ไฟล์ไม่ครบ
 * - งานเดิมส่งไฟล์ใหม่ก่อน ลบไฟล์เก่าทีหลัง — งานที่เผยแพร่อยู่ห้ามเป็นงานเปล่าแม้ชั่วขณะ (งผ1)
 *   เช่น เปลี่ยนโจทย์จากข้อความเป็นไฟล์ ถ้าล้างข้อความก่อน backend จะตอบ assignment_empty
 * - ข้อยกเว้น: ครบ 10 ไฟล์แล้ว (งป1) ต้องลบไฟล์ที่เอาออก 1 ไฟล์ก่อนส่งไฟล์ใหม่ — ยังเหลืออีก 9 ไฟล์ จึงไม่เป็นงานเปล่า
 *
 * มีไฟล์ส่งไม่สำเร็จ / ผู้ใช้กดหยุด → หยุดก่อนถึงขั้นบันทึกช่อง ; สิ่งที่สำเร็จแล้วแจ้งผ่าน callback
 * ให้หน้าจอจำไว้ กดบันทึกอีกครั้งจึงทำต่อจากจุดเดิม ไม่สร้างงานซ้ำ ไม่ส่งไฟล์ซ้ำ
 */
import {
  createAssignment,
  deleteAttachment,
  runAssignmentAction,
  updateAssignment,
  uploadAttachment,
  type Assignment,
  type AssignmentInput,
  type Attachment,
} from '../../../api/assignments'
import { ApiError } from '../../../api/client'
import { UploadAbortedError } from '../../../api/upload'
import { ATTACHMENT_MAX } from './assignmentFileRules'
import type { FileItem, NewItem } from './attachmentItems'

export type SaveRequest = {
  courseId: string
  /** งานที่บันทึกไว้แล้ว ; null = ยังไม่เคยสร้าง */
  base: Assignment | null
  input: AssignmentInput
  /** ช่องที่ต่างจาก base (ใช้เมื่อมี base) */
  changes: Partial<AssignmentInput>
  items: FileItem[]
  publish: boolean
  signal: AbortSignal
}

export type SaveEvents = {
  /** สร้าง / บันทึกช่อง / เผยแพร่สำเร็จ → ค่าล่าสุดของงาน */
  onAssignment: (assignment: Assignment) => void
  /** สถานะของไฟล์ที่กำลังส่งเปลี่ยน */
  onFile: (key: string, patch: Partial<Pick<NewItem, 'status' | 'percent' | 'sent' | 'error'>>) => void
  /** ส่งไฟล์สำเร็จ */
  onUploaded: (key: string, attachment: Attachment) => void
  /** ลบไฟล์สำเร็จ */
  onRemoved: (key: string) => void
}

/** done = ครบทุกขั้น ; uploadFailed = มีไฟล์ส่งไม่สำเร็จ ; stopped = ผู้ใช้กดหยุด */
export type SaveOutcome = 'done' | 'uploadFailed' | 'stopped'

/** @throws ApiError เมื่อสร้าง / บันทึกช่อง / ลบไฟล์ / เผยแพร่ไม่สำเร็จ */
export async function saveAssignment(
  request: SaveRequest,
  events: SaveEvents,
): Promise<{ outcome: SaveOutcome; assignment: Assignment }> {
  const { courseId, base, input, changes, items, publish, signal } = request

  let assignment = base
  if (!assignment) {
    assignment = await createAssignment(courseId, input)
    events.onAssignment(assignment)
  }
  const id = assignment.id
  const result = (outcome: SaveOutcome) => ({ outcome, assignment: assignment as Assignment })

  const toRemove = items.filter((item) => item.type === 'saved' && item.removed)
  const removeNext = async () => {
    const item = toRemove.shift()
    if (item?.type !== 'saved') return
    try {
      await deleteAttachment(courseId, item.attachment.id)
    } catch (caught) {
      // ถูกลบไปแล้วจากแท็บอื่น = ได้ผลตามที่ต้องการแล้ว
      if (!(caught instanceof ApiError && caught.status === 404)) throw caught
    }
    events.onRemoved(item.key)
  }

  let count = items.filter((item) => item.type === 'saved').length
  let failed = false
  for (const item of items) {
    if (item.type !== 'new' || item.problem !== null) continue
    if (signal.aborted) return result('stopped')
    if (count >= ATTACHMENT_MAX && toRemove.length > 0) {
      await removeNext()
      count -= 1
    }
    events.onFile(item.key, { status: 'uploading', percent: 0, sent: false, error: null })
    try {
      const attachment = await uploadAttachment(courseId, id, item.file, {
        signal,
        onProgress: ({ loaded, total }) =>
          events.onFile(item.key, { percent: Math.min(100, Math.round((loaded / total) * 100)) }),
        onSent: () => events.onFile(item.key, { sent: true }),
      })
      count += 1
      events.onUploaded(item.key, attachment)
    } catch (caught) {
      if (caught instanceof UploadAbortedError) {
        events.onFile(item.key, { status: 'waiting', percent: 0, sent: false })
        return result('stopped')
      }
      // ส่งไฟล์ที่เหลือต่อ — ผู้สอนเห็นครบทีเดียวว่าไฟล์ไหนมีปัญหา
      failed = true
      events.onFile(item.key, {
        status: 'failed',
        sent: false,
        error: caught instanceof ApiError ? caught.code : 'unknown',
      })
    }
  }
  if (failed) return result('uploadFailed')
  if (signal.aborted) return result('stopped')

  if (base && Object.keys(changes).length > 0) {
    assignment = await updateAssignment(courseId, id, changes)
    events.onAssignment(assignment)
  }
  while (toRemove.length > 0) await removeNext()
  if (publish) {
    assignment = await runAssignmentAction(courseId, id, 'publish')
    events.onAssignment(assignment)
  }
  return result('done')
}
