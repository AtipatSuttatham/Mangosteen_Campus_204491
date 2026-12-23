/**
 * ส่วนทำงานของแถบคะแนนในหน้าตรวจ (ขั้น 6.6 ข — UC-13) แยกจากหน้าตา (ScoreDock.tsx) แบบ useSubmission ของขั้น 6.5
 *
 *   พิมพ์คะแนน + ข้อเสนอแนะ → "บันทึก" / "บันทึกและไปคนถัดไป"
 *     → ตรวจคะแนนในหน้าก่อน (0 ถึงคะแนนเต็ม ทศนิยม ≤ 2 ตำแหน่ง) ไม่ผ่าน = บอกใต้ช่อง ไม่ส่ง
 *     → ส่งพร้อม submitted_at ที่เห็น → สำเร็จ: ใส่ข้อมูลล่าสุดลงแคช + ล้างแคชรายชื่อ / แท็บงาน
 *     → ผู้เรียนส่งใหม่ระหว่างนั้น (409 submission_changed): โหลดงานชุดใหม่ คะแนนที่พิมพ์ยังอยู่ในช่อง
 *
 * ค่าในช่องเริ่มจากคะแนนที่บันทึกไว้ (ตรวจแล้ว = แก้ได้) ; หน้าเรียกใช้ใส่ key = รหัสผู้เรียน ให้เปลี่ยนคนแล้วเริ่มใหม่
 * dirtyRef ให้ตัวกันออกจากหน้าอ่านค่าล่าสุดได้ทันทีหลังบันทึก (ก่อน React วาดหน้าใหม่) — ไม่งั้น
 * "บันทึกและไปคนถัดไป" จะถูกถาม "ออกโดยไม่บันทึก?" ทั้งที่เพิ่งบันทึก
 */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { ApiError, type FieldErrors } from '../../../api/client'
import { saveGrade, type GradingDetail, type GradingSubmission } from '../../../api/grading'
import { gradingDetailKey, refreshGrading } from '../courseCache'
import { sameScore, scoreInputValue, scoreProblem } from './gradingLabels'

export type GradeOutcome =
  /** บันทึกสำเร็จ */
  | { kind: 'saved'; detail: GradingDetail }
  /** ไม่ได้ส่ง (คะแนนในช่องไม่ผ่าน / กำลังบันทึกอยู่) หรือเซิร์ฟเวอร์ไม่รับ */
  | { kind: 'failed' }

export function useGradeForm({
  courseId,
  assignmentId,
  studentId,
  maxScore,
  submission,
}: {
  courseId: string
  assignmentId: number
  studentId: string
  maxScore: string
  submission: GradingSubmission
}) {
  const queryClient = useQueryClient()
  const [score, setScore] = useState(() => scoreInputValue(submission.score))
  const [feedback, setFeedback] = useState(submission.feedback)
  const [saving, setSaving] = useState(false)
  /** กดบันทึกแล้วอย่างน้อย 1 ครั้ง — เริ่มบอกปัญหาของช่องคะแนน (ไม่ขึ้นแดงตั้งแต่ยังไม่ได้พิมพ์) */
  const [tried, setTried] = useState(false)
  /** error รายช่องจากเซิร์ฟเวอร์ (เช่น คะแนนเต็มเพิ่งถูกแก้ให้น้อยลง) */
  const [serverFields, setServerFields] = useState<FieldErrors>({})
  /** error ทั้งฟอร์ม (รหัส) ; null = ไม่มี */
  const [errorCode, setErrorCode] = useState<string | null>(null)
  /** ป้าย "บันทึกแล้ว" ข้างปุ่ม — หายเมื่อแก้ค่าอีก */
  const [justSaved, setJustSaved] = useState(false)

  const dirty = !sameScore(score, submission.score) || feedback.trim() !== submission.feedback
  const dirtyRef = useRef(dirty)
  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty])

  const localProblem = scoreProblem(score, maxScore)
  const scoreError = tried ? (localProblem ?? serverFields.score?.[0] ?? null) : null
  const feedbackError = serverFields.feedback?.[0] ?? null

  function changeScore(value: string) {
    setScore(value)
    setJustSaved(false)
    setServerFields({})
  }

  function changeFeedback(value: string) {
    setFeedback(value)
    setJustSaved(false)
    setServerFields({})
  }

  async function save(): Promise<GradeOutcome> {
    if (saving) return { kind: 'failed' }
    setTried(true)
    setErrorCode(null)
    if (localProblem !== null) return { kind: 'failed' }
    setSaving(true)
    try {
      const detail = await saveGrade(courseId, assignmentId, studentId, {
        score: score.trim(),
        feedback: feedback.trim(),
        submitted_at: submission.submitted_at,
      })
      queryClient.setQueryData(gradingDetailKey(courseId, assignmentId, studentId), detail)
      // ค่าในช่องตรงกับที่บันทึกแล้ว — ปล่อยให้เปลี่ยนหน้าได้ทันที
      dirtyRef.current = false
      setScore(scoreInputValue(detail.submission?.score ?? null))
      setFeedback(detail.submission?.feedback ?? '')
      setJustSaved(true)
      void refreshGrading(queryClient, courseId, assignmentId)
      return { kind: 'saved', detail }
    } catch (caught) {
      const error = caught instanceof ApiError ? caught : null
      if (error && Object.keys(error.fields).length > 0) setServerFields(error.fields)
      else setErrorCode(error?.code ?? 'unknown')
      // ผู้เรียนส่งใหม่ / สถานะเปลี่ยน → ดึงงานชุดล่าสุดมาให้ดูก่อน (ค่าที่พิมพ์ยังอยู่)
      if (error?.code === 'submission_changed' || error?.status === 404) {
        void refreshGrading(queryClient, courseId, assignmentId)
      }
      return { kind: 'failed' }
    } finally {
      setSaving(false)
    }
  }

  return {
    score,
    feedback,
    changeScore,
    changeFeedback,
    saving,
    dirty,
    dirtyRef,
    scoreError,
    feedbackError,
    errorCode,
    justSaved,
    save,
  }
}

export type GradeForm = ReturnType<typeof useGradeForm>
