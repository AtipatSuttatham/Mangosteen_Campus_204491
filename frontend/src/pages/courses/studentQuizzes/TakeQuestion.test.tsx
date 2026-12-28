/** test โค้ดในตัวเลือกของหน้าทำแบบทดสอบ (ขั้น 6.17) — พฤติกรรมอื่นของหน้าอยู่ใน QuizTakePage.test.tsx */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { AttemptQuestion } from '../../../api/studentQuizzes'
import { TakeQuestion } from './TakeQuestion'
import { makeAttemptQuestion, makeMatchingQuestion } from './testData'

function renderQuestion(question: AttemptQuestion) {
  const onAnswer = vi.fn()
  render(
    <TakeQuestion
      question={question}
      number={1}
      response={null}
      saveState={undefined}
      onAnswer={onAnswer}
      onRetry={vi.fn()}
    />,
  )
  return { onAnswer, user: userEvent.setup() }
}

it('ปรนัย: `...` ในตัวเลือกแสดงเป็นโค้ด ไม่มี ` ให้เห็น', () => {
  const question = makeAttemptQuestion(1)
  question.choices[0]!.text = '`ขนมปัง 25 บาท`'
  renderQuestion(question)
  expect(screen.getByRole('radio', { name: 'ขนมปัง 25 บาท' })).toBeInTheDocument()
  expect(screen.getByText('ขนมปัง 25 บาท').tagName).toBe('CODE')
})

it('จับคู่: ช่องเลือกไม่แสดง ` แต่คำตอบที่ส่งยังเป็นข้อความเดิม (backend เทียบกับที่ผู้สอนบันทึก)', async () => {
  const question = makeMatchingQuestion(3)
  question.pairs[0]!.left_text = '`len("abc")`'
  question.options = ['`3`', 'float']
  const { onAnswer, user } = renderQuestion(question)
  const select = screen.getAllByRole('combobox')[0]!
  expect(select).toHaveAccessibleName(expect.not.stringContaining('`'))
  await user.selectOptions(select, screen.getAllByRole('option', { name: '3' })[0]!)
  expect(onAnswer).toHaveBeenCalledWith({ pairs: { '31': '`3`' } })
})
