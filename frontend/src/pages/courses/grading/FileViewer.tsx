/**
 * ตัวดูไฟล์ที่ผู้เรียนส่งในหน้าตรวจ (ขั้น 6.6 ข) — ตาม .view / .ftabs / .vbar / .codev ใน board C6Grading
 *
 *   ┌[▣ calculate_gpa.py][ผลการรัน.png][รายงาน.pdf]────────────┐  ← แถบเลือกไฟล์ (ปุ่ม aria-pressed)
 *   │ ไฟล์ 1 จาก 3   4 KB                        ⤓ ดาวน์โหลด │
 *   │  1  def calculate_gpa(scores):                           │  ← โค้ด / ข้อความ + เลขบรรทัด
 *   └──────────────────────────────────────────────────────────┘
 *
 * แสดงตามชนิด (งน1 — previewKind ใน gradingLabels.ts):
 * - โค้ด / ข้อความ: ขอเนื้อไฟล์จาก backend (งร1 — ไม่ดึงตรงจากที่เก็บไฟล์ จึงไม่ต้องตั้ง CORS) ; ใหญ่เกิน 200 KB /
 *   ไม่ใช่ UTF-8 → backend ตอบ 409 → กล่องบอกเหตุผลให้ดาวน์โหลดแทน
 * - รูป: แสดงในหน้า ; PDF: ปุ่มเปิดในแท็บใหม่ ; อื่น ๆ (.docx / .zip / .ipynb): ดาวน์โหลดอย่างเดียว
 * ตัวอักษรสีเดียว ไม่ลงสีโค้ด (board ไม่มีสี — ไม่เพิ่มไลบรารี ; block-6.md)
 * สลับไฟล์แล้วหน้าไม่เลื่อนเอง: กล่องเนื้อไฟล์ไม่หดลงกว่าที่เคยสูง (ดู showFile — ขั้น 6.15)
 * เลขบรรทัดซ่อนจากโปรแกรมอ่านหน้าจอ (aria-hidden) — อ่านแค่เนื้อโค้ด
 */
import { useQuery } from '@tanstack/react-query'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../../api/client'
import { errorMessage } from '../../../api/errors'
import { fetchFileText } from '../../../api/grading'
import type { SubmissionFile } from '../../../api/studentAssignments'
import { Button, buttonClassName } from '../../../components/ui'
import { submissionKind } from '../assignments/assignmentFileRules'
import { ContentKindIcon } from '../content/contentIcons'
import { formatFileSize } from '../content/contentLabels'
import { gradingFileTextKey } from '../courseCache'
import { DownloadIcon, OpenIcon } from '../lesson/lessonIcons'
import { previewKind } from './gradingLabels'

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

/** รหัสที่ backend ใช้บอกว่า "แสดงในหน้าไม่ได้ ให้ดาวน์โหลดแทน" (ไม่ใช่ความผิดพลาด จึงไม่มีปุ่มลองใหม่) */
const PREVIEW_CODES: readonly string[] = ['file_preview_unavailable', 'file_preview_too_large']

export function FileViewer({ courseId, files }: { courseId: string; files: SubmissionFile[] }) {
  const { t } = useTranslation()
  const [index, setIndex] = useState(0)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [minHeight, setMinHeight] = useState(0)
  const file = files[Math.min(index, files.length - 1)]
  if (!file) return null

  /**
   * สลับไฟล์ โดยจำความสูงของกล่องเนื้อไฟล์ตอนนี้ไว้เป็นความสูงขั้นต่ำ
   * ทำไม: ไฟล์ใหม่สั้นกว่า (หรือยังขึ้น "กำลังโหลด") → หน้าสั้นลงกว่าตำแหน่งที่เลื่อนอยู่ → เบราว์เซอร์ดึงหน้าขึ้นเอง
   * ผู้สอนจึงหลุดจากจุดที่กำลังดู ; ความสูงที่วัดได้รวมขั้นต่ำเดิมแล้ว จึงมีแต่เท่าเดิมหรือสูงขึ้น
   * เริ่มนับใหม่เมื่อเปลี่ยนงานที่ส่ง (key ของ FileViewer ใน GradingPanel)
   */
  function showFile(position: number) {
    setMinHeight(bodyRef.current?.offsetHeight ?? 0)
    setIndex(position)
  }

  return (
    <div className="overflow-hidden rounded-[12px] border border-line bg-surface">
      <div
        role="group"
        aria-label={t('grading.filesLabel', { count: files.length })}
        className="flex gap-1 overflow-x-auto bg-track px-2 pt-2"
      >
        {files.map((item, position) => {
          const on = item.id === file.id
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={on}
              onClick={() => showFile(position)}
              className={
                'inline-flex h-11 shrink-0 cursor-pointer items-center gap-[7px] rounded-t-[8px] border-0 px-2 ' +
                `text-[13px] whitespace-nowrap lg:px-[13px] lg:text-[13.5px] ${FOCUS} ` +
                (on ? 'bg-surface font-semibold text-ink' : 'bg-transparent font-medium text-ink-muted')
              }
            >
              <ContentKindIcon kind={submissionKind(item.file_name)} size={16} />
              {item.file_name}
            </button>
          )
        })}
      </div>
      <div className="flex items-center gap-2.5 border-b border-line-soft py-1 pr-1.5 pl-4 text-[13.5px] text-ink-muted">
        <span>{t('grading.fileOf', { index: files.indexOf(file) + 1, total: files.length })}</span>
        <span>{formatFileSize(file.file_size, t)}</span>
        <a
          href={file.download_link}
          // ตอนพัฒนา (ลิงก์ในเครื่อง) ใช้ download ให้ได้ชื่อเดิม ; ตอน deploy B2 ใส่ชื่อเดิมให้เอง (กค1)
          download={file.file_name}
          aria-label={t('grading.downloadLabel', { name: file.file_name })}
          className={
            'ml-auto inline-flex h-11 items-center gap-1.5 rounded-control px-2 font-semibold text-brand ' +
            `no-underline hover:bg-canvas ${FOCUS}`
          }
        >
          <DownloadIcon />
          {t('grading.download')}
        </a>
      </div>
      {/* key = ไฟล์: สลับไฟล์แล้วตัวแสดงเริ่มใหม่ (ตำแหน่งเลื่อน / สถานะโหลดไม่ติดจากไฟล์ก่อน) */}
      <div ref={bodyRef} style={{ minHeight }}>
        <FileBody key={file.id} courseId={courseId} file={file} />
      </div>
    </div>
  )
}

function FileBody({ courseId, file }: { courseId: string; file: SubmissionFile }) {
  const { t } = useTranslation()
  const kind = previewKind(file)
  if (kind === 'text') return <TextBody courseId={courseId} file={file} />
  if (kind === 'image') {
    return (
      <div className="flex justify-center bg-canvas p-3">
        <img
          src={file.file_link}
          alt={file.file_name}
          className="block h-auto max-h-[560px] w-auto max-w-full rounded-[8px] bg-surface"
        />
      </div>
    )
  }
  if (kind === 'pdf') {
    return (
      <Explain text={t('grading.pdfHint')}>
        <a
          href={file.file_link}
          target="_blank"
          rel="noopener noreferrer"
          className={`${buttonClassName('secondary')} gap-2`}
        >
          <OpenIcon />
          {t('grading.openPdf')}
        </a>
      </Explain>
    )
  }
  const notebook = file.file_name.toLowerCase().endsWith('.ipynb')
  return <Explain text={notebook ? t('grading.notebookHint') : t('grading.otherHint')} />
}

/** กล่องอธิบายแทนเนื้อไฟล์ (ไฟล์ที่แสดงในหน้าไม่ได้) */
function Explain({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <p className="m-0 max-w-[420px] text-[15px] leading-[1.6] text-ink-muted">{text}</p>
      {children}
    </div>
  )
}

function TextBody({ courseId, file }: { courseId: string; file: SubmissionFile }) {
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: gradingFileTextKey(courseId, file.id),
    queryFn: () => fetchFileText(courseId, file.id),
    // ไฟล์ที่ส่งแล้วไม่เปลี่ยน (ส่งใหม่ = ไฟล์ใหม่ รหัสใหม่) — โหลดครั้งเดียวพอ
    staleTime: Infinity,
    // 409 "แสดงในหน้าไม่ได้" เป็นคำตอบถาวร ลองซ้ำไม่มีประโยชน์
    retry: (count, error) => !(error instanceof ApiError && PREVIEW_CODES.includes(error.code)) && count < 1,
  })

  if (query.isPending) {
    return (
      <p role="status" className="m-0 px-4 py-6 text-[14.5px] text-ink-muted">
        {t('grading.fileLoading')}
      </p>
    )
  }
  if (query.isError) {
    const code = query.error instanceof ApiError ? query.error.code : 'unknown'
    if (PREVIEW_CODES.includes(code)) return <Explain text={errorMessage(code)} />
    return (
      <Explain text={`${t('grading.fileLoadFailed')} — ${errorMessage(code)}`}>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('grading.retry')}
        </Button>
      </Explain>
    )
  }
  return <CodeView name={file.file_name} text={query.data.text} />
}

/** เนื้อไฟล์ข้อความพร้อมเลขบรรทัด — เลื่อนได้ทั้ง 2 แกน (โฟกัสได้ เพื่อเลื่อนด้วยแป้นพิมพ์) */
export function CodeView({ name, text }: { name: string; text: string }) {
  const { t } = useTranslation()
  // บรรทัดว่างท้ายไฟล์ (ขึ้นบรรทัดใหม่ตัวสุดท้าย) ไม่นับเป็นบรรทัด — แบบเดียวกับโปรแกรมแก้โค้ดทั่วไป
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/)
  if (text === '') return <Explain text={t('grading.emptyFile')} />
  return (
    <div
      role="group"
      aria-label={t('grading.fileContentLabel', { name })}
      // กล่องที่เลื่อนได้ต้องโฟกัสได้ ให้คนใช้แป้นพิมพ์เลื่อนดูบรรทัดยาว / ไฟล์ยาวได้ (WCAG 2.1.1)
      tabIndex={0}
      className={`max-h-[560px] overflow-auto py-3 font-mono text-[12.5px] leading-[1.7] lg:text-sm ${FOCUS}`}
    >
      {lines.map((line, number) => (
        // ลำดับบรรทัดไม่เปลี่ยน — ใช้เลขบรรทัดเป็น key ได้
        <div key={number} className="flex w-max min-w-full whitespace-pre">
          <i
            aria-hidden="true"
            className="w-[34px] shrink-0 pr-2.5 text-right text-ink-muted not-italic select-none lg:w-11 lg:pr-4"
          >
            {number + 1}
          </i>
          <span className="pr-4">{line === '' ? ' ' : line}</span>
        </div>
      ))}
    </div>
  )
}
