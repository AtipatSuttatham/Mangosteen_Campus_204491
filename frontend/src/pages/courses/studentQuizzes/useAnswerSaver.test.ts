/**
 * test การบันทึกคำตอบทีละข้อ (ขั้น 5.6 ข — ขท1)
 * - ข้อเดียวกันส่งทีละคำขอ แล้วส่งคำตอบล่าสุดต่อ (คำตอบเก่าห้ามทับคำตอบใหม่)
 * - บันทึกไม่ได้ → error + ลองอีกครั้ง ; 409 การทำปิดแล้ว → onClosed
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../api/client'
import * as studentQuizzesApi from '../../../api/studentQuizzes'
import { useAnswerSaver } from './useAnswerSaver'

vi.mock('../../../api/studentQuizzes', async (importOriginal) => ({
  ...(await importOriginal<typeof studentQuizzesApi>()),
  saveAnswer: vi.fn(),
}))
const saveAnswer = vi.mocked(studentQuizzesApi.saveAnswer)

/** คำขอที่ test กดให้สำเร็จ / ล้มเหลวเองได้ */
function deferred() {
  let resolve!: () => void
  let reject!: (error: unknown) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  saveAnswer.mockReset()
})

function setup(initial = {}) {
  const onClosed = vi.fn()
  const hook = renderHook(() =>
    useAnswerSaver({ courseId: '204111-1-2569', attemptId: 9, initial, onClosed }),
  )
  return { ...hook, onClosed }
}

describe('useAnswerSaver', () => {
  it('เปลี่ยนคำตอบระหว่างคำขอเดิมยังไม่กลับ → รอ แล้วส่งเฉพาะคำตอบล่าสุดต่อ', async () => {
    const first = deferred()
    const second = deferred()
    saveAnswer.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const { result } = setup()

    act(() => result.current.setAnswer(1, { choice: 11 }))
    act(() => result.current.setAnswer(1, { choice: 12 }))
    act(() => result.current.setAnswer(1, { choice: 13 }))
    expect(saveAnswer).toHaveBeenCalledTimes(1)
    expect(result.current.states['1']).toBe('saving')
    expect(result.current.pending).toBe(true)

    await act(async () => first.resolve())
    expect(saveAnswer).toHaveBeenCalledTimes(2)
    expect(saveAnswer).toHaveBeenLastCalledWith('204111-1-2569', 9, 1, { choice: 13 })
    expect(result.current.states['1']).toBe('saving')

    await act(async () => second.resolve())
    expect(result.current.states['1']).toBe('saved')
    expect(result.current.pending).toBe(false)
  })

  it('คนละข้อส่งพร้อมกันได้', () => {
    saveAnswer.mockReturnValue(new Promise(() => {}))
    const { result } = setup()
    act(() => result.current.setAnswer(1, { choice: 11 }))
    act(() => result.current.setAnswer(2, { choice: 21 }))
    expect(saveAnswer).toHaveBeenCalledTimes(2)
  })

  it('บันทึกไม่ได้ → error ; ลองอีกครั้งส่งคำตอบเดิมซ้ำ', async () => {
    saveAnswer.mockRejectedValueOnce(new ApiError(500, 'server_error')).mockResolvedValueOnce(undefined)
    const { result, onClosed } = setup()
    act(() => result.current.setAnswer(1, { choice: 12 }))
    await waitFor(() => expect(result.current.states['1']).toBe('error'))
    expect(onClosed).not.toHaveBeenCalled()

    act(() => result.current.retry(1))
    await waitFor(() => expect(result.current.states['1']).toBe('saved'))
    expect(saveAnswer).toHaveBeenLastCalledWith('204111-1-2569', 9, 1, { choice: 12 })
  })

  it('409 หมดเวลา / ส่งไปแล้ว → แจ้งหน้า (onClosed)', async () => {
    saveAnswer.mockRejectedValueOnce(new ApiError(409, 'quiz_time_over'))
    const { result, onClosed } = setup()
    act(() => result.current.setAnswer(1, { choice: 11 }))
    await waitFor(() => expect(onClosed).toHaveBeenCalledWith('quiz_time_over'))
  })

  it('saveAll: ข้อที่เคยพลาดถูกส่งซ้ำ 1 ครั้ง สำเร็จ = true ; ข้อที่บันทึกแล้วไม่ส่งซ้ำ (ขั้น 5.13)', async () => {
    saveAnswer.mockRejectedValueOnce(new ApiError(0, 'network_error')).mockResolvedValue(undefined)
    const { result } = setup()
    act(() => result.current.setAnswer(1, { choice: 12 }))
    await waitFor(() => expect(result.current.states['1']).toBe('error'))
    act(() => result.current.setAnswer(2, { choice: 21 }))
    await waitFor(() => expect(result.current.states['2']).toBe('saved'))

    let done: boolean | undefined
    await act(async () => {
      done = await result.current.saveAll()
    })
    expect(done).toBe(true)
    expect(saveAnswer).toHaveBeenCalledTimes(3)
    expect(saveAnswer).toHaveBeenLastCalledWith('204111-1-2569', 9, 1, { choice: 12 })
    expect(result.current.states['1']).toBe('saved')
  })

  it('saveAll: ส่งซ้ำแล้วยังไม่ได้ = false ไม่วนส่งต่อเอง', async () => {
    saveAnswer.mockRejectedValue(new ApiError(0, 'network_error'))
    const { result } = setup()
    act(() => result.current.setAnswer(1, { choice: 12 }))
    let done: boolean | undefined
    await act(async () => {
      done = await result.current.saveAll()
    })
    expect(done).toBe(false)
    expect(saveAnswer).toHaveBeenCalledTimes(2)
    expect(result.current.states['1']).toBe('error')
  })

  it('ล้างคำตอบส่ง null ; flush รอจนคำขอที่ค้าง (รวมที่รอส่งต่อ) เสร็จหมด', async () => {
    const first = deferred()
    saveAnswer.mockReturnValueOnce(first.promise).mockResolvedValueOnce(undefined)
    const { result } = setup({ '1': { choice: 11 } })
    expect(result.current.answers['1']).toEqual({ choice: 11 })

    act(() => result.current.setAnswer(1, { choice: 12 }))
    act(() => result.current.setAnswer(1, null))
    let flushed = false
    let flushing!: Promise<void>
    act(() => {
      flushing = result.current.flush().then(() => {
        flushed = true
      })
    })
    expect(flushed).toBe(false)
    await act(async () => {
      first.resolve()
      await flushing
    })
    expect(flushed).toBe(true)
    expect(saveAnswer).toHaveBeenLastCalledWith('204111-1-2569', 9, 1, null)
  })
})
