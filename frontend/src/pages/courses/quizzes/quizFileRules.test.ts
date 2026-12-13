/**
 * test กติกาไฟล์ของแบบทดสอบ (quizFileRules.ts — ขั้น 5.5 ก3)
 * ตรงกับ backend assessments/question_services.py store_quiz_file() — แดงหลังแก้ชนิด / เพดาน ให้ดูฝั่งนั้นด้วย
 */
import { describe, expect, it } from 'vitest'
import { checkQuizFile, quizAccept } from './quizFileRules'

const MB = 1024 * 1024

describe('ไฟล์ประกอบโจทย์', () => {
  it('รับรูป ≤ 20 MB และวิดีโอ MP4 / WebM ≤ 100 MB', () => {
    expect(checkQuizFile({ name: 'a.PNG', size: 20 * MB }, 'media')).toBeNull()
    expect(checkQuizFile({ name: 'clip.mp4', size: 100 * MB }, 'media')).toBeNull()
  })

  it('เอกสาร / .mov = ชนิดไม่รับ ; ว่าง ; ใหญ่เกิน → รหัสที่หน้าจอแปลได้', () => {
    expect(checkQuizFile({ name: 'notes.pdf', size: 10 }, 'media')).toBe('quiz_media_type_not_allowed')
    expect(checkQuizFile({ name: 'lecture.mov', size: 10 }, 'media')).toBe('quiz_media_type_not_allowed')
    expect(checkQuizFile({ name: 'a.png', size: 0 }, 'media')).toBe('content_file_empty')
    expect(checkQuizFile({ name: 'a.png', size: 20 * MB + 1 }, 'media')).toBe('quizzes.imageTooLarge')
    expect(checkQuizFile({ name: 'a.webm', size: 100 * MB + 1 }, 'media')).toBe('quizzes.videoTooLarge')
  })

  it('รูปของตัวเลือกรับแค่รูป (วิดีโอไม่ได้)', () => {
    expect(checkQuizFile({ name: 'a.webp', size: 10 }, 'choice')).toBeNull()
    expect(checkQuizFile({ name: 'a.mp4', size: 10 }, 'choice')).toBe('quiz_image_type_not_allowed')
    expect(quizAccept('choice')).not.toContain('.mp4')
    expect(quizAccept('media')).toContain('.mp4')
  })
})
