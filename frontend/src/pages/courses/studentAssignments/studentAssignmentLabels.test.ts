/**
 * test ของกติกาฝั่งผู้เรียน (ขั้น 6.5 ข): ไฟล์ที่ส่งได้ (คู่กับ backend), รายการไฟล์ที่เลือก,
 * กลุ่มในแท็บงาน, เวลาที่เหลือ และป้ายสถานะ
 */
import i18n from 'i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import '../../../i18n'
import {
  ATTACHMENT_ACCEPT,
  checkSubmissionFile,
  SUBMISSION_ACCEPT,
  SUBMISSION_MAX,
  submissionKind,
} from '../assignments/assignmentFileRules'
import { addPicked, markServerError, removePicked, sendable } from './pickedFiles'
import {
  dueDistanceText,
  groupAssignments,
  problemText,
  rowStatus,
  sideFlag,
  statusText,
  studentModuleText,
} from './studentAssignmentLabels'
import { makeFile, makeStudentAssignment, makeSubmission } from './testData'

const t = i18n.t.bind(i18n)
const MB = 1024 * 1024
// เวลาอ้างอิงของ test: 25 พ.ย. 2569 12:00 เวลาไทย
const NOW = Date.parse('2026-11-25T05:00:00Z')
const hoursFromNow = (hours: number) => new Date(NOW + hours * 3600 * 1000).toISOString()

beforeAll(async () => {
  await i18n.changeLanguage('th')
})

describe('กติกาไฟล์งานที่ผู้เรียนส่ง (สำเนาของ SUBMISSION_RULES ใน backend/assignments/file_types.py)', () => {
  it('นามสกุลที่รับตรงกับ backend ทุกตัว — แก้ฝั่งเดียวแล้ว test นี้แดง', () => {
    expect(SUBMISSION_ACCEPT.split(',').sort()).toEqual(
      [
        ...['.pdf', '.docx', '.pptx', '.xlsx', '.txt', '.py', '.zip'],
        ...['.jpg', '.jpeg', '.png', '.gif', '.webp'],
        ...['.ipynb', '.c', '.java', '.csv'],
      ].sort(),
    )
    expect(SUBMISSION_MAX).toBe(5)
  })

  it('ไม่รับเสียง / วิดีโอ (งต1) และเป็นส่วนหนึ่งของไฟล์ที่ผู้สอนแนบได้', () => {
    for (const extension of ['.mp3', '.m4a', '.mp4', '.webm']) {
      expect(checkSubmissionFile({ name: `คลิป${extension}`, size: 10 })?.code).toBe('type_not_allowed')
    }
    const attachment = ATTACHMENT_ACCEPT.split(',')
    expect(SUBMISSION_ACCEPT.split(',').every((extension) => attachment.includes(extension))).toBe(true)
  })

  it('ตรวจตามลำดับเดียวกับ backend: นามสกุล → ว่าง → ขนาด (≤ 20 MB) ; ตัวพิมพ์ใหญ่ในนามสกุลใช้ได้', () => {
    expect(checkSubmissionFile({ name: 'งาน.rar', size: 0 })).toEqual({
      code: 'type_not_allowed',
      extension: '.rar',
    })
    expect(checkSubmissionFile({ name: 'ว่าง.py', size: 0 })).toEqual({ code: 'empty' })
    expect(checkSubmissionFile({ name: 'ใหญ่.pdf', size: 20 * MB + 1 })).toEqual({ code: 'too_large' })
    expect(checkSubmissionFile({ name: 'พอดี.PDF', size: 20 * MB })).toBeNull()
    expect(submissionKind('ผล.PNG')).toBe('image')
    expect(submissionKind('main.c')).toBe('file')
  })

  it('เหตุผลบอกวิธีแก้ตาม board "ไฟล์ที่รับไม่ได้"', () => {
    expect(problemText(t, { code: 'type_not_allowed', extension: '.rar' })).toBe(
      'ไม่รับไฟล์ .rar ให้รวมเป็น .zip แล้วเลือกใหม่',
    )
    expect(problemText(t, { code: 'too_large' })).toBe('ไฟล์ใหญ่เกิน 20 MB ให้ลดขนาดแล้วเลือกใหม่')
  })
})

describe('รายการไฟล์ที่เลือก', () => {
  it('ไฟล์ที่ส่งไม่ได้อยู่ในรายการพร้อมเหตุผล แต่ไม่ถูกส่ง', () => {
    const items = addPicked([], [makeFile('a.py'), makeFile('b.rar'), makeFile('c.pdf', 34 * MB)])!
    expect(items.map((item) => item.problem?.code ?? null)).toEqual([null, 'type_not_allowed', 'too_large'])
    expect(sendable(items).map((item) => item.file.name)).toEqual(['a.py'])
  })

  it('ไฟล์ที่ส่งได้รวมเกิน 5 ไฟล์ → ไม่รับทั้งชุดที่เพิ่งเลือก ; ไฟล์ที่ส่งไม่ได้ไม่นับ', () => {
    const four = addPicked(
      [],
      ['1', '2', '3', '4'].map((name) => makeFile(`${name}.py`)),
    )!
    expect(addPicked(four, [makeFile('5.py'), makeFile('6.py')])).toBeNull()
    expect(addPicked(four, [makeFile('5.py'), makeFile('x.rar')])).toHaveLength(6)
  })

  it('เอาออก / จดไฟล์ที่เซิร์ฟเวอร์ไม่รับ (ชื่อซ้ำจดทุกไฟล์) แล้วไม่ส่งไฟล์นั้นซ้ำ', () => {
    const items = addPicked([], [makeFile('a.pdf'), makeFile('a.pdf'), makeFile('b.py')])!
    const marked = markServerError(items, 'a.pdf', 'content_file_mismatch')
    expect(marked.map((item) => item.serverError)).toEqual([
      'content_file_mismatch',
      'content_file_mismatch',
      null,
    ])
    expect(sendable(marked).map((item) => item.file.name)).toEqual(['b.py'])
    // ส่งครั้งถัดไปเจอไฟล์อื่นไม่ผ่าน → เหตุผลของไฟล์ก่อนหน้ายังอยู่
    const again = markServerError(marked, 'b.py', 'content_file_too_large')
    expect(again.map((item) => item.serverError)).toEqual([
      'content_file_mismatch',
      'content_file_mismatch',
      'content_file_too_large',
    ])
    expect(removePicked(items, items[2]!.key)).toHaveLength(2)
  })
})

describe('groupAssignments — 3 กลุ่มตาม board', () => {
  it('ต้องส่ง = ยังไม่ส่งและส่งได้ (เรียงตามกำหนดส่ง ไม่มีกำหนดไว้ท้าย) ; รอตรวจ ; ตรวจแล้วหรือปิดรับแล้ว', () => {
    const groups = groupAssignments([
      makeStudentAssignment(1),
      makeStudentAssignment(2, { due_at: hoursFromNow(48) }),
      makeStudentAssignment(3, { due_at: hoursFromNow(5) }),
      makeStudentAssignment(4, { my_submission: makeSubmission() }),
      makeStudentAssignment(5, { my_submission: makeSubmission({ status: 'graded', score: '9.00' }) }),
      makeStudentAssignment(6, { submit_block: 'submission_closed', is_past_due: true }),
      // ปิดรับแล้วแต่ส่งไว้ → ยังรอคะแนนอยู่
      makeStudentAssignment(7, { submit_block: 'submission_closed', my_submission: makeSubmission() }),
    ])
    expect(groups.todo.map((item) => item.id)).toEqual([3, 2, 1])
    expect(groups.submitted.map((item) => item.id)).toEqual([4, 7])
    expect(groups.finished.map((item) => item.id)).toEqual([5, 6])
  })
})

describe('studentModuleText', () => {
  it('เลขบทตามหน้าบทเรียนของผู้เรียน ; บทที่มองไม่เห็น = ไม่อยู่ในบทใด ; ยังโหลดไม่เสร็จ = ว่าง', () => {
    const modules = [{ id: 11 }, { id: 12 }]
    const assignment = { module: 12, module_title: 'ฟังก์ชัน' }
    expect(studentModuleText(t, assignment, modules)).toBe('บทที่ 2')
    expect(studentModuleText(t, assignment, modules, true)).toBe('บทที่ 2 ฟังก์ชัน')
    expect(studentModuleText(t, { module: 99, module_title: 'ร่าง' }, modules)).toBe('ไม่อยู่ในบทใด')
    expect(studentModuleText(t, assignment, undefined)).toBe('')
    expect(studentModuleText(t, { module: null, module_title: null }, undefined)).toBe('ไม่อยู่ในบทใด')
  })
})

describe('dueDistanceText — เวลาที่เหลือ / เลยมาแล้ว', () => {
  it.each([
    [50, 'เหลืออีก 2 วัน'],
    [24, 'เหลืออีก 1 วัน'],
    [5.5, 'เหลืออีก 5 ชั่วโมง'],
    [0.67, 'เหลืออีก 40 นาที'],
    [0.001, 'เหลืออีก 1 นาที'],
    [-9.2, 'เลยกำหนดแล้ว 9 ชั่วโมง'],
    [-30, 'เลยกำหนดแล้ว 1 วัน'],
    [0, 'เลยกำหนดแล้ว 1 นาที'],
  ])('อีก %s ชั่วโมง → %s', (hours, text) => {
    expect(dueDistanceText(t, hoursFromNow(hours), NOW)).toBe(text)
  })
})

describe('ป้ายสถานะ', () => {
  it('ท้ายแถว: ต้องส่ง / รอตรวจ (ส่งช้าบอกด้วย) / ได้คะแนน + มีข้อเสนอแนะ / ไม่ได้ส่ง', () => {
    expect(rowStatus(t, makeStudentAssignment(1, { due_at: hoursFromNow(50) }), NOW).flag).toMatchObject({
      tone: 'warn',
      text: 'เหลืออีก 2 วัน',
    })
    expect(rowStatus(t, makeStudentAssignment(1), NOW).flag).toMatchObject({
      tone: 'mute',
      text: 'ไม่มีกำหนดส่ง',
    })
    const late = rowStatus(
      t,
      makeStudentAssignment(1, { my_submission: makeSubmission({ is_late: true }) }),
      NOW,
    )
    expect(late.flag.text).toBe('รอตรวจ')
    expect(late.detail).toBe('ส่งช้า เมื่อ 26 พ.ย. 2569 21:30')
    const graded = rowStatus(
      t,
      makeStudentAssignment(1, {
        max_score: '5.00',
        my_submission: makeSubmission({ status: 'graded', score: '4.50', feedback: 'ดีมาก' }),
      }),
      NOW,
    )
    expect(graded).toEqual({
      flag: { tone: 'ok', icon: 'check', text: 'ได้ 4.5 / 5' },
      detail: 'มีข้อเสนอแนะจากผู้สอน',
    })
    expect(rowStatus(t, makeStudentAssignment(1, { submit_block: 'course_closed' }), NOW).flag).toMatchObject(
      {
        tone: 'bad',
        text: 'ไม่ได้ส่ง',
      },
    )
  })

  it('กล่องข้าง: สถานะใหญ่ + ป้ายใต้กำหนดส่ง', () => {
    const due = '2026-11-27T16:59:00Z'
    const graded = makeStudentAssignment(1, {
      due_at: due,
      submit_block: 'submission_already_graded',
      my_submission: makeSubmission({ status: 'graded', score: '9.00', graded_at: '2026-11-30T03:20:00Z' }),
    })
    expect(statusText(t, graded)).toEqual({
      title: 'ตรวจแล้ว',
      detail: 'ตรวจเมื่อ 30 พ.ย. 2569 10:20 เปลี่ยนไฟล์ไม่ได้แล้ว',
    })
    expect(sideFlag(t, graded, NOW)).toMatchObject({ tone: 'ok', text: 'ส่งตรงเวลา' })

    const missed = makeStudentAssignment(2, { due_at: due, submit_block: 'submission_closed' })
    expect(statusText(t, missed).title).toBe('ไม่ได้ส่ง')
    expect(sideFlag(t, missed, NOW)).toMatchObject({ tone: 'bad', text: 'ปิดรับเมื่อ 27 พ.ย. 2569 23:59' })

    const waiting = makeStudentAssignment(3, { due_at: hoursFromNow(30), my_submission: makeSubmission() })
    expect(statusText(t, waiting)).toEqual({ title: 'รอผู้สอนตรวจ', detail: 'ส่งเมื่อ 26 พ.ย. 2569 21:30' })
    expect(sideFlag(t, waiting, NOW)?.text).toBe('เหลืออีก 1 วัน')

    expect(sideFlag(t, makeStudentAssignment(4), NOW)).toBeNull()
  })
})
