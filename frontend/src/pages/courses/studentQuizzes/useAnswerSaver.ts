/**
 * บันทึกคำตอบทีละข้อ ทุกครั้งที่ตอบ (ขั้น 5.6 ข — ขท1)
 *
 * แต่ละข้อมีสถานะ "บันทึกแล้ว / กำลังบันทึก… / ยังบันทึกไม่ได้ + ลองอีกครั้ง" (board "ทำแบบทดสอบ")
 *
 * กติกาที่ต้องระวัง (อย่า "แก้ให้ง่าย" โดยส่งทุกครั้งพร้อมกัน):
 * - **ข้อเดียวกันส่งทีละคำขอ** — ผู้เรียนเปลี่ยนคำตอบเร็ว ๆ แล้วคำขอถึง backend สลับลำดับ คำตอบเก่าจะทับคำตอบใหม่
 *   จึงจำคำตอบล่าสุดไว้ ระหว่างที่คำขอเดิมยังไม่กลับ แล้วค่อยส่งคำตอบล่าสุดต่อทันทีที่คำขอเดิมเสร็จ
 * - คนละข้อส่งพร้อมกันได้ (แต่ละข้อเป็นแถวแยกกันใน backend)
 * - ส่งไม่สำเร็จ (เน็ตหลุด / เซิร์ฟเวอร์มีปัญหา) → "ยังบันทึกไม่ได้" + ปุ่มลองอีกครั้ง (ไม่วนส่งเอง — ผู้เรียนเห็นปัญหา)
 * - 409 quiz_time_over / quiz_attempt_submitted = การทำนี้ปิดไปแล้ว → แจ้งหน้า (onClosed) ให้พาออก
 * - saveAll() รอคำขอที่ค้าง แล้วลองส่งข้อที่พลาดซ้ำ 1 ครั้ง — ใช้ก่อนส่งแบบทดสอบ (ขั้น 5.13)
 *   (เน็ตกลับมาแล้วแต่ไม่มีใครส่งคำตอบที่พลาดซ้ำ ข้อนั้นจะกลายเป็น "ไม่ได้ตอบ" ได้ 0 ทั้งที่ผู้เรียนตอบไว้)
 * - flush() รอคำขอที่ค้างอยู่ทุกข้อ — ใช้ก่อนส่งคำตอบ (คำตอบสุดท้ายต้องถึงก่อนตรวจ)
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ApiError } from '../../../api/client'
import { saveAnswer, type AnswerResponse } from '../../../api/studentQuizzes'

export type SaveState = 'saving' | 'saved' | 'error'

/** รหัสที่แปลว่าการทำนี้ปิดแล้ว (ตอบต่อไม่ได้อีก) */
export type ClosedCode = 'quiz_time_over' | 'quiz_attempt_submitted'

type Options = {
  courseId: string
  attemptId: number
  /** คำตอบที่บันทึกไว้แล้ว (จาก backend) — ใช้ค่าตอนเปิดหน้าครั้งแรกเท่านั้น */
  initial: Record<string, AnswerResponse>
  onClosed: (code: ClosedCode) => void
}

export function useAnswerSaver({ courseId, attemptId, initial, onClosed }: Options) {
  const [answers, setAnswers] = useState<Record<string, AnswerResponse | null>>(() => ({ ...initial }))
  const [states, setStates] = useState<Record<string, SaveState>>({})

  // ค่าล่าสุด (อ่านได้ทันทีใน callback โดยไม่ต้องรอ React วาดใหม่)
  const answersRef = useRef(answers)
  const inflightRef = useRef(new Map<string, Promise<void>>())
  const queuedRef = useRef(new Set<string>())
  /** ข้อที่คำตอบล่าสุดยังบันทึกไม่ได้ (อ่านได้ทันทีหลังรอเสร็จ — states ต้องรอ React วาดใหม่) */
  const failedRef = useRef(new Set<string>())
  const onClosedRef = useRef(onClosed)
  useLayoutEffect(() => {
    onClosedRef.current = onClosed
  })

  const setState = (key: string, state: SaveState) => setStates((current) => ({ ...current, [key]: state }))

  const send = useCallback(
    (first: string) => {
      // run เรียกตัวเองได้ (ส่งคำตอบล่าสุดต่อเมื่อคำขอเดิมกลับ) — ประกาศไว้ข้างในเพราะ useCallback อ้างตัวเองไม่ได้
      const run = (key: string) => {
        // คำขอเดิมของข้อนี้ยังไม่กลับ → รอส่งคำตอบล่าสุดต่อทีหลัง
        if (inflightRef.current.has(key)) {
          queuedRef.current.add(key)
          return
        }
        setState(key, 'saving')
        failedRef.current.delete(key)
        const finish = (caught: unknown) => {
          inflightRef.current.delete(key)
          // ระหว่างรอ ผู้เรียนเปลี่ยนคำตอบอีก → ส่งคำตอบล่าสุด (ผลของคำขอเก่าไม่สำคัญแล้ว)
          if (queuedRef.current.delete(key)) {
            run(key)
            return
          }
          if (caught === null) {
            setState(key, 'saved')
            return
          }
          setState(key, 'error')
          failedRef.current.add(key)
          if (
            caught instanceof ApiError &&
            (caught.code === 'quiz_time_over' || caught.code === 'quiz_attempt_submitted')
          ) {
            onClosedRef.current(caught.code)
          }
        }
        const job = saveAnswer(courseId, attemptId, Number(key), answersRef.current[key] ?? null).then(
          () => finish(null),
          (caught: unknown) => finish(caught),
        )
        inflightRef.current.set(key, job)
      }
      run(first)
    },
    [courseId, attemptId],
  )

  /** ตอบ / เปลี่ยนคำตอบ / ล้างคำตอบ (null) ข้อ questionId → บันทึกทันที */
  const setAnswer = useCallback(
    (questionId: number, response: AnswerResponse | null) => {
      const key = String(questionId)
      answersRef.current = { ...answersRef.current, [key]: response }
      setAnswers(answersRef.current)
      send(key)
    },
    [send],
  )

  /** ลองบันทึกคำตอบล่าสุดของข้อนี้อีกครั้ง (ปุ่ม "ลองอีกครั้ง") */
  const retry = useCallback((questionId: number) => send(String(questionId)), [send])

  /** รอจนทุกข้อบันทึกเสร็จ (สำเร็จหรือไม่ก็ตาม) — รวมคำตอบที่รอส่งต่อ */
  const flush = useCallback(async () => {
    while (inflightRef.current.size > 0) {
      await Promise.all(inflightRef.current.values())
    }
  }, [])

  /**
   * ทำให้คำตอบทุกข้อถึง backend ก่อนส่ง: รอที่ค้างอยู่ → ข้อที่พลาดลองอีก 1 ครั้ง
   * คืน true = ครบทุกข้อ ; false = ยังมีข้อที่บันทึกไม่ได้ (ห้ามส่งต่อ — ส่งแล้วแก้ไม่ได้)
   */
  const saveAll = useCallback(async (): Promise<boolean> => {
    await flush()
    if (failedRef.current.size === 0) return true
    for (const key of [...failedRef.current]) send(key)
    await flush()
    return failedRef.current.size === 0
  }, [flush, send])

  const pending = useMemo(() => Object.values(states).some((state) => state !== 'saved'), [states])

  return { answers, states, setAnswer, retry, flush, saveAll, pending }
}
