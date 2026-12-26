/**
 * ส่วนทำงานของฟอร์มส่งงาน (ขั้น 6.5 ข — UC-17) แยกจากหน้าตา (SubmissionForm.tsx) แบบ useUploadQueue ของก้อน 4
 *
 *   เลือกไฟล์ + หมายเหตุ → กด "ส่งงาน"
 *     → เลยกำหนด (would_be_late) → ถามยืนยันส่งช้าก่อน (board C6LateConfirm)
 *     → ส่งทุกไฟล์ในคำขอเดียว (งภ1) พร้อมความคืบหน้า ; ส่งครบทุกไบต์แล้ว (saving) ซ่อนปุ่มหยุด (กศ1)
 *     → สำเร็จ: ใส่ข้อมูลล่าสุดลงแคช + ล้างแคชรายการ → ฟอร์มปิด เห็น "งานที่ส่งแล้ว"
 *
 * เวลาเป็นของเซิร์ฟเวอร์: ถามยืนยันส่งช้าตาม would_be_late ที่เซิร์ฟเวอร์บอก ; เปิดหน้าไว้ก่อนกำหนดแล้วกดส่งหลังกำหนด
 * เซิร์ฟเวอร์ตอบ 409 submission_late_confirm_required → ถามยืนยันแล้วส่งชุดเดิมซ้ำพร้อม confirm_late
 *
 * เน็ตหลุดก่อนได้คำตอบ → ถามเซิร์ฟเวอร์ก่อนว่างานเข้าหรือยัง (findSentWork.ts) ; เข้าแล้ว = ส่งสำเร็จตามปกติ ;
 * ยังไม่รู้ผล → จำรอบนั้นไว้ (unconfirmed) กดส่งอีกครั้งจะเช็กก่อนส่งซ้ำ — กันงานที่ส่งทันแล้วกลายเป็นส่งช้า
 *
 * ส่งไม่ได้เพราะสถานะเปลี่ยนระหว่างนั้น (ผู้สอนตรวจแล้ว / ปิดรับ / ยกเลิกเผยแพร่ / วิชาปิด) → ปิดฟอร์ม
 * แจ้งเหตุผล + โหลดงานใหม่ ; ไฟล์ใดไม่ผ่าน (error มี file_name) → แถวนั้นขึ้นเหตุผลสีแดง ไม่มีอะไรถูกบันทึก (งภ1)
 */
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { ApiError } from '../../../api/client'
import { submitAssignment, type StudentAssignment, type SubmitBlock } from '../../../api/studentAssignments'
import { UploadAbortedError } from '../../../api/upload'
import { refreshStudentAssignment, studentAssignmentKey } from '../courseCache'
import { CHECK_ONCE, DELAYS_AFTER_SENT, findSentWork, isSentWork, type SentWork } from './findSentWork'
import { addPicked, markServerError, removePicked, sendable, type PickedFile } from './pickedFiles'

/**
 * idle = ยังไม่ส่ง ; sending = กำลังส่งไฟล์ (หยุดได้) ; saving = ส่งครบแล้ว รอเซิร์ฟเวอร์บันทึก (หยุดไม่ได้แล้ว) ;
 * checking = เน็ตหลุด กำลังถามเซิร์ฟเวอร์ว่างานเข้าหรือยัง
 */
export type SubmitPhase = 'idle' | 'sending' | 'saving' | 'checking'

/** ผลล่าสุดที่แสดงในส่วนส่งงาน */
export type SubmitFeedback =
  /** ส่งสำเร็จ (ครั้งแรก / ส่งใหม่) */
  | { kind: 'done'; again: boolean }
  /** ผู้เรียนกดหยุดก่อนไฟล์ไปครบ — ไม่มีอะไรถูกบันทึก */
  | { kind: 'stopped'; again: boolean }
  /** ไฟล์ไปครบแล้วแต่เน็ตหลุด และยังถามเซิร์ฟเวอร์ไม่ได้ว่างานเข้าหรือยัง */
  | { kind: 'unconfirmed' }
  /** ส่งไม่สำเร็จ: code = รหัส error ; fileName = ไฟล์ที่ไม่ผ่าน (ถ้าเซิร์ฟเวอร์บอก) */
  | { kind: 'error'; code: string; fileName: string | null }

const BLOCKS: readonly string[] = [
  'course_closed',
  'assignment_not_published',
  'submission_already_graded',
  'submission_closed',
] satisfies readonly SubmitBlock[]

/** ชื่อไฟล์ที่ไม่ผ่านจาก error (backend ใส่ file_name ให้ error ของไฟล์ 1 ไฟล์ — docs/api.md §14.3) */
function failedFileName(error: ApiError): string | null {
  const body = error.body as { file_name?: unknown } | undefined
  return typeof body?.file_name === 'string' ? body.file_name : null
}

export function useSubmission(courseId: string, assignment: StudentAssignment) {
  const queryClient = useQueryClient()
  const submission = assignment.my_submission
  const canSubmit = assignment.submit_block === null

  /** ผู้เรียนกด "เปลี่ยนไฟล์ที่ส่ง" (มีงานที่ส่งแล้ว) */
  const [editing, setEditing] = useState(false)
  const [picked, setPicked] = useState<PickedFile[]>([])
  const [note, setNote] = useState(submission?.note ?? '')
  /** เลือกไฟล์เพิ่มแล้วเกิน 5 ไฟล์ — ชุดที่เพิ่งเลือกไม่ถูกเพิ่ม */
  const [tooMany, setTooMany] = useState(false)
  const [phase, setPhase] = useState<SubmitPhase>('idle')
  const [percent, setPercent] = useState(0)
  const [feedback, setFeedback] = useState<SubmitFeedback | null>(null)
  /** หน้าต่างยืนยันส่งช้าเปิดอยู่ */
  const [askingLate, setAskingLate] = useState(false)
  const controllerRef = useRef<AbortController | null>(null)
  /** รอบที่ส่งแล้วเน็ตหลุดและยังไม่พบในระบบ — ล้างเมื่อผู้เรียนแก้ไฟล์ / หมายเหตุ (กลายเป็นงานชุดใหม่) */
  const [unconfirmed, setUnconfirmed] = useState<SentWork | null>(null)

  // ฟอร์มเปิดเมื่อยังส่งได้ และ (ยังไม่เคยส่ง หรือกดเปลี่ยนไฟล์) — สถานะเปลี่ยนเป็นส่งไม่ได้ (ผู้สอนตรวจแล้ว ฯลฯ)
  // ฟอร์มปิดเองตามข้อมูลล่าสุด
  const formOpen = canSubmit && (submission === null || editing)
  const again = submission !== null
  const noteChanged = note.trim() !== (submission?.note ?? '').trim()
  const busy = phase !== 'idle'

  function resetForm(nextNote: string) {
    setUnconfirmed(null)
    setEditing(false)
    setPicked([])
    setNote(nextNote)
    setTooMany(false)
  }

  // เน็ตกลับมาแล้ว useQuery โหลดงานใหม่เอง — ถ้าพบงานรอบที่ยังไม่รู้ผล ให้ขึ้นว่าส่งสำเร็จ แทนข้อความผิดพลาดที่ค้างอยู่
  // (ปรับ state ระหว่าง render ตามที่เอกสาร React แนะนำ — ใช้ effect จะเห็นข้อความเก่าแวบหนึ่ง)
  if (unconfirmed !== null && !busy && isSentWork(submission, unconfirmed)) {
    resetForm(submission?.note ?? '')
    setAskingLate(false)
    setFeedback({ kind: 'done', again: unconfirmed.again })
  }

  /** ผู้เรียนแก้ไฟล์ / หมายเหตุหลังเน็ตหลุด = งานชุดใหม่ → ไม่ต้องเช็กรอบเก่า และไม่ปิดฟอร์มถ้างานรอบเก่าโผล่มา */
  function dropUnconfirmed() {
    if (unconfirmed === null) return
    setUnconfirmed(null)
    setEditing(true)
  }

  function changeNote(value: string) {
    dropUnconfirmed()
    setNote(value)
  }

  /** ส่งสำเร็จ: ข้อมูลล่าสุดลงแคช + ปิดฟอร์ม */
  function finish(result: StudentAssignment, wasAgain: boolean) {
    queryClient.setQueryData(studentAssignmentKey(courseId, assignment.id), result)
    resetForm(result.my_submission?.note ?? '')
    setFeedback({ kind: 'done', again: wasAgain })
    void refreshStudentAssignment(queryClient, courseId, assignment.id)
  }

  function startEditing() {
    setFeedback(null)
    setEditing(true)
  }

  /** "เก็บงานเดิมไว้" — ทิ้งไฟล์ที่เลือก กลับไปดูงานที่ส่งแล้ว */
  function keepOld() {
    if (busy) return
    setAskingLate(false)
    setFeedback(null)
    resetForm(submission?.note ?? '')
  }

  function add(files: File[]) {
    if (busy || files.length === 0) return
    const next = addPicked(picked, files)
    setTooMany(next === null)
    if (next) {
      dropUnconfirmed()
      setPicked(next)
    }
  }

  function remove(key: string) {
    if (busy) return
    setTooMany(false)
    dropUnconfirmed()
    const next = removePicked(picked, key)
    setPicked(next)
    // เอาไฟล์ที่เซิร์ฟเวอร์ไม่รับออกครบแล้ว → ล้างข้อความ "ไฟล์ … ส่งไม่ได้" ด้วย
    // (ไม่งั้นข้อความแดงค้างอ้างถึงไฟล์ที่ไม่อยู่ในรายการแล้ว — พบตอนทดสอบขั้น 6.7)
    if (
      feedback?.kind === 'error' &&
      feedback.fileName !== null &&
      !next.some((item) => item.serverError !== null && item.file.name === feedback.fileName)
    ) {
      setFeedback(null)
    }
  }

  async function send(confirmLate: boolean) {
    const files = sendable(picked).map((item) => item.file)
    const controller = new AbortController()
    controllerRef.current = controller
    const sent: SentWork = { before: submission?.submitted_at ?? null, files, again }
    let allSent = false
    setUnconfirmed(null)
    setAskingLate(false)
    setFeedback(null)
    setPercent(0)
    setPhase('sending')
    try {
      const result = await submitAssignment(
        courseId,
        assignment.id,
        { files, note: note.trim(), confirmLate },
        {
          signal: controller.signal,
          onProgress: ({ loaded, total }) => setPercent(total > 0 ? Math.round((loaded / total) * 100) : 0),
          onSent: () => {
            allSent = true
            setPercent(100)
            setPhase('saving')
          },
        },
      )
      finish(result, again)
    } catch (caught) {
      if (caught instanceof UploadAbortedError) {
        setFeedback({ kind: 'stopped', again })
        return
      }
      const code = caught instanceof ApiError ? caught.code : 'unknown'
      // network_error = ไม่ได้คำตอบ ; server_error = proxy ของ host ตอบแทน (เช่น 502) — งานอาจเข้าแล้วทั้งคู่
      if (code === 'network_error' || code === 'server_error') {
        setPhase('checking')
        const found = await findSentWork(
          courseId,
          assignment.id,
          sent,
          allSent ? DELAYS_AFTER_SENT : CHECK_ONCE,
        )
        if (found.kind === 'saved') {
          finish(found.assignment, again)
          return
        }
        setUnconfirmed(sent)
        if (allSent && found.kind === 'unreachable') {
          setFeedback({ kind: 'unconfirmed' })
          return
        }
      }
      if (code === 'submission_late_confirm_required') {
        // กำหนดส่งผ่านไประหว่างเปิดหน้าไว้ → ถามยืนยัน แล้วส่งชุดเดิมซ้ำ (ข้อมูลใหม่บอกว่าเลยกำหนดแล้ว)
        setAskingLate(true)
        void refreshStudentAssignment(queryClient, courseId, assignment.id)
        return
      }
      if (BLOCKS.includes(code)) {
        // ส่งไม่ได้แล้ว — ฟอร์มปิดตามข้อมูลล่าสุด ; งานชุดเดิม (ถ้ามี) ยังอยู่
        resetForm(submission?.note ?? '')
        void refreshStudentAssignment(queryClient, courseId, assignment.id)
      }
      const fileName = caught instanceof ApiError ? failedFileName(caught) : null
      if (fileName !== null) setPicked((items) => markServerError(items, fileName, code))
      setFeedback({ kind: 'error', code, fileName })
    } finally {
      controllerRef.current = null
      setPhase('idle')
    }
  }

  /** กด "ส่งงาน" ซ้ำหลังเน็ตหลุด: เช็กรอบก่อนให้รู้ผลก่อน แล้วค่อยส่งซ้ำเฉพาะเมื่องานยังไม่เข้า */
  async function checkThenSend(sent: SentWork) {
    setFeedback(null)
    setPhase('checking')
    const found = await findSentWork(courseId, assignment.id, sent, CHECK_ONCE)
    setPhase('idle')
    if (found.kind === 'saved') {
      finish(found.assignment, sent.again)
    } else if (found.kind === 'unreachable') {
      setFeedback({ kind: 'unconfirmed' })
    } else if (found.assignment.would_be_late) {
      // เพิ่งเลยกำหนดระหว่างเน็ตหลุด → ถามยืนยันส่งช้าตามปกติ (โหลดใหม่ให้หน้าจอบอกว่าเลยกำหนดแล้วด้วย)
      setAskingLate(true)
      void refreshStudentAssignment(queryClient, courseId, assignment.id)
    } else {
      await send(false)
    }
  }

  /** กด "ส่งงาน" */
  function submit() {
    if (busy) return
    if (sendable(picked).length === 0) {
      setFeedback({ kind: 'error', code: 'submission_files_required', fileName: null })
      return
    }
    if (unconfirmed !== null) {
      void checkThenSend(unconfirmed)
      return
    }
    if (assignment.would_be_late) {
      setAskingLate(true)
      return
    }
    void send(false)
  }

  /** ยืนยันในหน้าต่างส่งช้า */
  function confirmLate() {
    void send(true)
  }

  /** ปิดหน้าต่างส่งช้า: ส่งใหม่ = "เก็บงานเดิมไว้" (ทิ้งไฟล์ที่เลือก) ; ส่งครั้งแรก = แค่ปิด (ไฟล์ที่เลือกยังอยู่) */
  function cancelLate() {
    if (again) keepOld()
    else setAskingLate(false)
  }

  /** "หยุดส่ง" — ใช้ได้เฉพาะก่อนไฟล์ไปครบ (หลังจากนั้นปุ่มซ่อน — กศ1) */
  function stop() {
    if (phase === 'sending') controllerRef.current?.abort()
  }

  return {
    formOpen,
    again,
    picked,
    note,
    setNote: changeNote,
    tooMany,
    phase,
    percent,
    feedback,
    askingLate,
    /** มีสิ่งที่จะหายถ้าออกจากหน้า (กำลังส่ง / เลือกไฟล์แล้ว / แก้หมายเหตุแล้ว) */
    unsafeToLeave: busy || (formOpen && (picked.length > 0 || noteChanged)),
    startEditing,
    keepOld,
    add,
    remove,
    submit,
    confirmLate,
    cancelLate,
    stop,
  }
}

export type SubmissionState = ReturnType<typeof useSubmission>
