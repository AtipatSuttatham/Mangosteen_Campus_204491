/**
 * test ส่วนทำงานของฟอร์มส่งงาน (ขั้น 6.5 ข)
 * - ส่งเฉพาะไฟล์ที่ผ่าน ทุกไฟล์ในคำขอเดียว (งภ1) ; ไม่มีไฟล์ = ไม่ส่ง
 * - เลยกำหนด → ถามยืนยันก่อน ; เซิร์ฟเวอร์บอกว่าเพิ่งเลยกำหนด (409) → ถามแล้วส่งซ้ำพร้อม confirm_late
 * - ไฟล์ที่เซิร์ฟเวอร์ไม่รับขึ้นที่แถวนั้น ; สถานะเปลี่ยนจนส่งไม่ได้ → ปิดฟอร์ม ; กดหยุด → ไม่บันทึก
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../api/client'
import * as studentAssignmentsApi from '../../../api/studentAssignments'
import type { StudentAssignment } from '../../../api/studentAssignments'
import { UploadAbortedError } from '../../../api/upload'
import { studentAssignmentKey } from '../courseCache'
import { makeFile, makeStudentAssignment, makeSubmission } from './testData'
import { useSubmission } from './useSubmission'

vi.mock('../../../api/studentAssignments', async (importOriginal) => ({
  ...(await importOriginal<typeof studentAssignmentsApi>()),
  submitAssignment: vi.fn(),
}))
const submitAssignment = vi.mocked(studentAssignmentsApi.submitAssignment)
const COURSE = '204111-1-2569'

beforeEach(() => {
  submitAssignment.mockReset()
})

function setup(assignment: StudentAssignment) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  const hook = renderHook(() => useSubmission(COURSE, assignment), { wrapper })
  return { ...hook, queryClient }
}

describe('useSubmission', () => {
  it('ยังไม่มีไฟล์ที่ส่งได้ → ไม่ส่ง บอกให้เลือกไฟล์', () => {
    const { result } = setup(makeStudentAssignment(7))
    act(() => result.current.add([makeFile('งาน.rar')]))
    act(() => result.current.submit())
    expect(submitAssignment).not.toHaveBeenCalled()
    expect(result.current.feedback).toEqual({
      kind: 'error',
      code: 'submission_files_required',
      fileName: null,
    })
  })

  it('ส่งเฉพาะไฟล์ที่ผ่านพร้อมหมายเหตุ → สำเร็จ: ใส่ข้อมูลลงแคช ล้างฟอร์ม', async () => {
    const saved = makeStudentAssignment(7, { my_submission: makeSubmission({ note: 'ลิสต์ว่าง' }) })
    submitAssignment.mockResolvedValue(saved)
    const { result, queryClient } = setup(makeStudentAssignment(7))
    act(() => result.current.add([makeFile('a.py'), makeFile('b.rar'), makeFile('c.png')]))
    act(() => result.current.setNote('  ลิสต์ว่าง  '))
    expect(result.current.unsafeToLeave).toBe(true)

    await act(async () => result.current.submit())
    const [, id, input] = submitAssignment.mock.calls[0]!
    expect(id).toBe(7)
    expect(input.files.map((file) => file.name)).toEqual(['a.py', 'c.png'])
    expect(input).toMatchObject({ note: 'ลิสต์ว่าง', confirmLate: false })
    expect(queryClient.getQueryData(studentAssignmentKey(COURSE, 7))).toBe(saved)
    expect(result.current.picked).toEqual([])
    expect(result.current.feedback).toEqual({ kind: 'done', again: false })
    expect(result.current.phase).toBe('idle')
  })

  it('ส่งครบทุกไบต์แล้ว → saving (หยุดไม่ได้แล้ว)', async () => {
    let finish!: (value: StudentAssignment) => void
    submitAssignment.mockImplementation((_course, _id, _input, options) => {
      options?.onProgress?.({ loaded: 50, total: 100 })
      return new Promise((resolve) => {
        finish = (value) => {
          options?.onSent?.()
          resolve(value)
        }
      })
    })
    const { result } = setup(makeStudentAssignment(7))
    act(() => result.current.add([makeFile('a.py')]))
    act(() => result.current.submit())
    expect(result.current.phase).toBe('sending')
    expect(result.current.percent).toBe(50)
    await act(async () => finish(makeStudentAssignment(7, { my_submission: makeSubmission() })))
    expect(result.current.phase).toBe('idle')
  })

  it('เลยกำหนด (would_be_late) → ถามก่อน ; ยืนยันแล้วส่งพร้อม confirm_late', async () => {
    submitAssignment.mockResolvedValue(makeStudentAssignment(7, { my_submission: makeSubmission() }))
    const { result } = setup(makeStudentAssignment(7, { would_be_late: true, is_past_due: true }))
    act(() => result.current.add([makeFile('a.py')]))
    act(() => result.current.submit())
    expect(result.current.askingLate).toBe(true)
    expect(submitAssignment).not.toHaveBeenCalled()

    await act(async () => result.current.confirmLate())
    expect(submitAssignment.mock.calls[0]![2].confirmLate).toBe(true)
    expect(result.current.askingLate).toBe(false)
  })

  it('ส่งครั้งแรกแล้วปิดหน้าต่างส่งช้า → ไฟล์ที่เลือกยังอยู่ ; ส่งใหม่ = เก็บงานเดิมไว้ (ทิ้งไฟล์ที่เลือก)', () => {
    const first = setup(makeStudentAssignment(7, { would_be_late: true }))
    act(() => first.result.current.add([makeFile('a.py')]))
    act(() => first.result.current.submit())
    act(() => first.result.current.cancelLate())
    expect(first.result.current.askingLate).toBe(false)
    expect(first.result.current.picked).toHaveLength(1)

    const again = setup(makeStudentAssignment(8, { would_be_late: true, my_submission: makeSubmission() }))
    act(() => again.result.current.startEditing())
    act(() => again.result.current.add([makeFile('a.py')]))
    act(() => again.result.current.submit())
    act(() => again.result.current.cancelLate())
    expect(again.result.current.formOpen).toBe(false)
    expect(again.result.current.picked).toEqual([])
  })

  it('เซิร์ฟเวอร์บอกว่าเพิ่งเลยกำหนด (409) → ถามยืนยัน แล้วส่งชุดเดิมซ้ำพร้อม confirm_late', async () => {
    submitAssignment
      .mockRejectedValueOnce(new ApiError(409, 'submission_late_confirm_required'))
      .mockResolvedValueOnce(makeStudentAssignment(7, { my_submission: makeSubmission() }))
    const { result } = setup(makeStudentAssignment(7))
    act(() => result.current.add([makeFile('a.py')]))
    await act(async () => result.current.submit())
    expect(result.current.askingLate).toBe(true)
    expect(result.current.picked).toHaveLength(1)

    await act(async () => result.current.confirmLate())
    expect(submitAssignment).toHaveBeenCalledTimes(2)
    expect(submitAssignment.mock.calls[1]![2]).toMatchObject({ confirmLate: true })
  })

  it('ไฟล์ที่เซิร์ฟเวอร์ไม่รับ (มี file_name) → แถวนั้นขึ้นเหตุผล ไฟล์ยังอยู่ ; กดส่งอีกครั้งส่งเฉพาะไฟล์ที่เหลือ', async () => {
    submitAssignment.mockRejectedValue(
      new ApiError(400, 'content_file_mismatch', {}, '', {
        code: 'content_file_mismatch',
        file_name: 'รายงาน.pdf',
      }),
    )
    const { result } = setup(makeStudentAssignment(7))
    act(() => result.current.add([makeFile('a.py'), makeFile('รายงาน.pdf')]))
    await act(async () => result.current.submit())
    expect(result.current.picked.map((item) => item.serverError)).toEqual([null, 'content_file_mismatch'])
    expect(result.current.feedback).toEqual({
      kind: 'error',
      code: 'content_file_mismatch',
      fileName: 'รายงาน.pdf',
    })
    // ไฟล์สีแดงไม่ถูกส่ง (กติกาบน board) — ส่งซ้ำก็ล้มเหลวซ้ำ
    submitAssignment.mockResolvedValue(makeStudentAssignment(7, { my_submission: makeSubmission() }))
    await act(async () => result.current.submit())
    expect(submitAssignment.mock.calls[1]![2].files.map((file) => file.name)).toEqual(['a.py'])
  })

  it('เอาไฟล์ที่เซิร์ฟเวอร์ไม่รับออกแล้ว → ข้อความ "ไฟล์ … ส่งไม่ได้" หายด้วย ; เอาไฟล์อื่นออก ข้อความยังอยู่', async () => {
    submitAssignment.mockRejectedValue(
      new ApiError(400, 'content_file_mismatch', {}, '', {
        code: 'content_file_mismatch',
        file_name: 'รายงาน.pdf',
      }),
    )
    const { result } = setup(makeStudentAssignment(7))
    act(() => result.current.add([makeFile('a.py'), makeFile('b.py'), makeFile('รายงาน.pdf')]))
    await act(async () => result.current.submit())
    expect(result.current.feedback).toMatchObject({ kind: 'error', fileName: 'รายงาน.pdf' })

    act(() => result.current.remove(result.current.picked[0]!.key))
    expect(result.current.feedback).toMatchObject({ kind: 'error', fileName: 'รายงาน.pdf' })

    const rejected = result.current.picked.find((item) => item.serverError !== null)!
    act(() => result.current.remove(rejected.key))
    expect(result.current.feedback).toBeNull()
  })

  it('ผู้สอนตรวจไปแล้วระหว่างส่ง → ปิดฟอร์ม แจ้งเหตุผล', async () => {
    submitAssignment.mockRejectedValue(new ApiError(409, 'submission_already_graded'))
    const { result } = setup(makeStudentAssignment(7, { my_submission: makeSubmission() }))
    act(() => result.current.startEditing())
    act(() => result.current.add([makeFile('a.py')]))
    await act(async () => result.current.submit())
    expect(result.current.formOpen).toBe(false)
    expect(result.current.picked).toEqual([])
    expect(result.current.feedback).toMatchObject({ kind: 'error', code: 'submission_already_graded' })
  })

  it('กดหยุดก่อนไฟล์ไปครบ → ไม่บันทึก ไฟล์ที่เลือกยังอยู่', async () => {
    submitAssignment.mockImplementation(
      (_course, _id, _input, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => reject(new UploadAbortedError()))
        }),
    )
    const { result } = setup(makeStudentAssignment(7))
    act(() => result.current.add([makeFile('a.py')]))
    act(() => result.current.submit())
    await act(async () => result.current.stop())
    expect(result.current.feedback).toEqual({ kind: 'stopped', again: false })
    expect(result.current.picked).toHaveLength(1)
    expect(result.current.phase).toBe('idle')
  })

  it('มีงานที่ส่งแล้ว: ฟอร์มปิดจนกด "เปลี่ยนไฟล์ที่ส่ง" ; หมายเหตุเริ่มจากของเดิม ; ส่งไม่ได้แล้ว = ไม่มีฟอร์ม', () => {
    const { result } = setup(makeStudentAssignment(7, { my_submission: makeSubmission({ note: 'เดิม' }) }))
    expect(result.current.formOpen).toBe(false)
    act(() => result.current.startEditing())
    expect(result.current.formOpen).toBe(true)
    expect(result.current.note).toBe('เดิม')
    expect(result.current.unsafeToLeave).toBe(false)

    const closed = setup(makeStudentAssignment(8, { submit_block: 'submission_closed' }))
    expect(closed.result.current.formOpen).toBe(false)
  })
})
