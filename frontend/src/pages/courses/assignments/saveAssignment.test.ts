/** test ของลำดับการบันทึกงาน + ไฟล์โจทย์ (ขั้น 6.4 — งพ1) ; API เป็นตัวปลอมที่จดลำดับการเรียก */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as assignmentsApi from '../../../api/assignments'
import { ApiError } from '../../../api/client'
import { UploadAbortedError } from '../../../api/upload'
import { ATTACHMENT_MAX } from './assignmentFileRules'
import { addFiles, savedItem, type FileItem } from './attachmentItems'
import { saveAssignment, type SaveRequest } from './saveAssignment'
import { makeAssignment, makeAttachment } from './testData'

vi.mock('../../../api/assignments', () => ({
  createAssignment: vi.fn(),
  updateAssignment: vi.fn(),
  uploadAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
  runAssignmentAction: vi.fn(),
}))
const api = vi.mocked(assignmentsApi)
let calls: string[]

const newFiles = (...names: string[]) =>
  addFiles(
    [],
    names.map((name) => new File(['x'], name)),
  )!
const events = () => ({
  onAssignment: vi.fn(),
  onFile: vi.fn(),
  onUploaded: vi.fn(),
  onRemoved: vi.fn(),
})
const request = (overrides: Partial<SaveRequest> = {}): SaveRequest => ({
  courseId: '204111-1-2569',
  base: null,
  input: {
    title: 'งาน',
    description: '',
    module: null,
    max_score: '10',
    due_at: null,
    late_policy: 'accept_late',
  },
  changes: {},
  items: [],
  publish: false,
  signal: new AbortController().signal,
  ...overrides,
})

beforeEach(() => {
  vi.resetAllMocks()
  calls = []
  const log =
    <T>(name: string, value: T) =>
    () => {
      calls.push(name)
      return Promise.resolve(value)
    }
  api.createAssignment.mockImplementation(log('create', makeAssignment(1)))
  api.updateAssignment.mockImplementation(log('update', makeAssignment(1)))
  api.runAssignmentAction.mockImplementation(log('publish', makeAssignment(1, { is_published: true })))
  api.uploadAttachment.mockImplementation((_course, _id, file) => {
    calls.push(`upload ${file.name}`)
    return Promise.resolve(makeAttachment(90, file.name))
  })
  api.deleteAttachment.mockImplementation((_course, id) => {
    calls.push(`delete ${id}`)
    return Promise.resolve()
  })
})

describe('งานใหม่', () => {
  it('สร้างร่าง → ส่งไฟล์ → เผยแพร่เป็นขั้นสุดท้าย', async () => {
    const saved = await saveAssignment(
      request({ items: newFiles('a.pdf', 'b.csv'), publish: true }),
      events(),
    )
    expect(calls).toEqual(['create', 'upload a.pdf', 'upload b.csv', 'publish'])
    expect(saved).toMatchObject({ outcome: 'done', assignment: { is_published: true } })
  })

  it('ไฟล์ส่งไม่สำเร็จ → ส่งไฟล์ที่เหลือต่อ แต่ไม่เผยแพร่ (ผู้เรียนไม่เห็นงานที่ไฟล์ไม่ครบ)', async () => {
    api.uploadAttachment.mockRejectedValueOnce(new ApiError(400, 'content_file_mismatch'))
    const listener = events()
    const items = newFiles('a.pdf', 'b.csv')
    const saved = await saveAssignment(request({ items, publish: true }), listener)
    expect(saved.outcome).toBe('uploadFailed')
    expect(calls).toEqual(['create', 'upload b.csv'])
    expect(listener.onFile).toHaveBeenCalledWith(
      items[0]!.key,
      expect.objectContaining({ status: 'failed', error: 'content_file_mismatch' }),
    )
  })

  it('กดหยุด → ไม่ส่งไฟล์ถัดไปและไม่เผยแพร่', async () => {
    api.uploadAttachment.mockRejectedValueOnce(new UploadAbortedError())
    const saved = await saveAssignment(
      request({ items: newFiles('a.pdf', 'b.csv'), publish: true }),
      events(),
    )
    expect(saved.outcome).toBe('stopped')
    expect(calls).toEqual(['create'])
  })
})

describe('งานเดิม', () => {
  const removed = (id: number): FileItem => ({ ...savedItem(makeAttachment(id)), removed: true })

  it('ส่งไฟล์ใหม่ก่อน ลบไฟล์เก่าทีหลัง — งานที่เผยแพร่อยู่ไม่เป็นงานเปล่าแม้ชั่วขณะ (งผ1)', async () => {
    await saveAssignment(
      request({
        base: makeAssignment(1),
        changes: { description: '' },
        items: [removed(5), ...newFiles('a.pdf')],
      }),
      events(),
    )
    expect(calls).toEqual(['upload a.pdf', 'update', 'delete 5'])
  })

  it('ไม่ได้แก้ช่องใด → ไม่เรียกบันทึกช่อง', async () => {
    await saveAssignment(request({ base: makeAssignment(1), items: [removed(5)] }), events())
    expect(calls).toEqual(['delete 5'])
  })

  it('ครบ 10 ไฟล์แล้ว → ลบไฟล์ที่เอาออก 1 ไฟล์ก่อน จึงส่งไฟล์ใหม่ได้ (งป1)', async () => {
    const kept = Array.from({ length: ATTACHMENT_MAX - 1 }, (_, i) => savedItem(makeAttachment(i + 10)))
    await saveAssignment(
      request({ base: makeAssignment(1), items: [removed(5), ...kept, ...newFiles('a.pdf')] }),
      events(),
    )
    expect(calls).toEqual(['delete 5', 'upload a.pdf'])
  })

  it('ไฟล์ถูกลบไปแล้วจากแท็บอื่น (404) → ถือว่าสำเร็จ', async () => {
    api.deleteAttachment.mockRejectedValueOnce(new ApiError(404, 'not_found'))
    const listener = events()
    const saved = await saveAssignment(request({ base: makeAssignment(1), items: [removed(5)] }), listener)
    expect(saved.outcome).toBe('done')
    expect(listener.onRemoved).toHaveBeenCalledWith('saved-5')
  })
})
