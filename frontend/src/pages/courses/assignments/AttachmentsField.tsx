/**
 * ช่องไฟล์ประกอบโจทย์ในหน้าสร้าง / แก้งาน (ขั้น 6.4 — board "สร้างงาน" ส่วนที่ 2)
 *
 *   [📄] โจทย์.pdf                        180 KB  ✕
 *   [📄] scores.csv  ▓▓▓▓░░  กำลังส่ง 62%              ← ระหว่างบันทึก
 *   ┌ ─ ─ ลากไฟล์มาวาง หรือคลิกเพื่อเลือกไฟล์ ─ ─ ┐
 *
 * - ยังไม่ส่งไฟล์ตอนเลือก (งพ1: มีผลเมื่อกดบันทึก) ; ไฟล์เดิมที่กด ✕ ยังอยู่ในรายการแบบขีดฆ่า + "นำกลับ"
 *   เพื่อให้เปลี่ยนใจได้ก่อนบันทึก
 * - ปุ่ม ✕ / นำกลับ ใช้ปุ่มตัวเดิม (โฟกัสไม่หลุด) ; ไฟล์ใหม่ที่เอาออกแล้วแถวหาย → โฟกัสปุ่มเลือกไฟล์ (กภ1)
 */
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Attachment } from '../../../api/assignments'
import { errorMessage } from '../../../api/errors'
import { ContentKindIcon } from '../content/contentIcons'
import { formatFileSize } from '../content/contentLabels'
import { UploadIcon } from '../icons'
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX, attachmentKind } from './assignmentFileRules'
import { CrossIcon } from './assignmentIcons'
import { addFiles, type FileItem } from './attachmentItems'

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

type AttachmentsFieldProps = {
  items: FileItem[]
  /** ข้อมูลล่าสุดของไฟล์ที่บันทึกแล้ว — ใช้ลิงก์จากที่นี่ (ลิงก์ในรายการอาจหมดอายุแล้ว) */
  attachments: Attachment[]
  /** กำลังบันทึก → แก้รายการไม่ได้ */
  busy: boolean
  readOnly: boolean
  onChange: (items: FileItem[]) => void
}

export function AttachmentsField({ items, attachments, busy, readOnly, onChange }: AttachmentsFieldProps) {
  const { t } = useTranslation()
  const hintId = useId()
  const errorId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const chooseRef = useRef<HTMLButtonElement>(null)
  const [tooMany, setTooMany] = useState(false)
  const [dragging, setDragging] = useState(false)

  // วางไฟล์พลาดนอกกล่อง → กันเบราว์เซอร์เปิดไฟล์แทนหน้าเว็บ (ข้อมูลที่กรอกจะหาย)
  useEffect(() => {
    if (readOnly) return
    const block = (event: globalThis.DragEvent) => event.preventDefault()
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => {
      window.removeEventListener('dragover', block)
      window.removeEventListener('drop', block)
    }
  }, [readOnly])

  function take(files: File[]) {
    if (busy || files.length === 0) return
    const next = addFiles(items, files)
    setTooMany(next === null)
    if (next) onChange(next)
  }

  function toggle(item: FileItem) {
    if (busy) return
    setTooMany(false)
    if (item.type === 'saved') {
      onChange(items.map((other) => (other.key === item.key ? { ...item, removed: !item.removed } : other)))
    } else {
      onChange(items.filter((other) => other.key !== item.key))
      chooseRef.current?.focus()
    }
  }

  if (readOnly && items.length === 0) {
    return <p className="m-0 text-[15px] text-ink-muted">{t('assignments.noFiles')}</p>
  }

  return (
    <div className="flex flex-col gap-3">
      {items.length > 0 && (
        <ul aria-label={t('assignments.filesHeading')} className="m-0 flex list-none flex-col gap-2 p-0">
          {items.map((item) => (
            <FileRow
              key={item.key}
              item={item}
              link={
                item.type === 'saved'
                  ? (attachments.find((file) => file.id === item.attachment.id) ?? item.attachment).file_link
                  : null
              }
              busy={busy}
              onToggle={readOnly ? undefined : () => toggle(item)}
            />
          ))}
        </ul>
      )}
      {!readOnly && (
        <div className="flex flex-col gap-1.5">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ATTACHMENT_ACCEPT}
            aria-label={t('assignments.chooseFiles')}
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              const files = Array.from(event.target.files ?? [])
              // ล้างค่า → เลือกไฟล์เดิมซ้ำได้หลังเอาออก
              event.target.value = ''
              take(files)
            }}
          />
          <button
            ref={chooseRef}
            type="button"
            aria-disabled={busy || undefined}
            aria-describedby={tooMany ? `${hintId} ${errorId}` : hintId}
            onClick={() => {
              if (!busy) inputRef.current?.click()
            }}
            onDragOver={(event) => {
              event.preventDefault()
              if (!busy) setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              take(Array.from(event.dataTransfer.files))
            }}
            className={
              'flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-[12px] border-[1.5px] border-dashed ' +
              'p-[18px] text-center aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ' +
              `${FOCUS} ${dragging ? 'border-brand bg-canvas' : tooMany ? 'border-danger bg-surface' : 'border-field bg-surface'}`
            }
          >
            <span className="flex text-brand">
              <UploadIcon />
            </span>
            <span className="text-[15px] font-semibold text-brand">
              <span className="max-lg:hidden">{t('assignments.drop')}</span>
              <span className="lg:hidden">{t('assignments.chooseFiles')}</span>
            </span>
          </button>
          <p id={hintId} className="m-0 text-[13.5px] leading-[1.55] text-ink-muted">
            {t('assignments.fileRules', { max: ATTACHMENT_MAX })}
          </p>
          {tooMany && (
            <p id={errorId} role="alert" className="m-0 text-[13.5px] leading-[1.55] text-danger">
              {t('assignments.tooManyFiles', { max: ATTACHMENT_MAX })}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/** ไฟล์ 1 แถว: ไอคอน │ ชื่อ + เหตุผล / ความคืบหน้า │ ขนาด + ปุ่ม */
function FileRow({
  item,
  link,
  busy,
  onToggle,
}: {
  item: FileItem
  link: string | null
  busy: boolean
  /** ไม่ส่ง = ดูอย่างเดียว */
  onToggle?: () => void
}) {
  const { t } = useTranslation()
  const name = item.type === 'saved' ? item.attachment.file_name : item.file.name
  const size = item.type === 'saved' ? item.attachment.file_size : item.file.size
  const removed = item.type === 'saved' && item.removed
  const problem = item.type === 'new' ? (item.problem ?? item.error) : null
  const uploading = item.type === 'new' && item.status === 'uploading'

  return (
    <li
      // AssignmentForm ใช้พาโฟกัสมาที่ปุ่ม ✕ ของไฟล์แรกที่มีปัญหา
      data-invalid={problem !== null}
      className={
        'flex min-h-[54px] items-center gap-3 rounded-[10px] border py-1 pr-1.5 pl-3.5 ' +
        (problem ? 'border-bad bg-bad-soft' : 'border-line bg-surface')
      }
    >
      <span className={`flex shrink-0 ${problem ? 'text-bad' : 'text-brand'}`}>
        <ContentKindIcon kind={attachmentKind(name) ?? 'file'} />
      </span>
      <div className="min-w-0 grow py-1.5">
        {link && !removed ? (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className={`rounded-[4px] text-[15px] font-medium wrap-anywhere text-ink no-underline hover:underline ${FOCUS}`}
          >
            {name}
            <span className="sr-only"> {t('assignments.opensNewTab')}</span>
          </a>
        ) : (
          <span
            className={`text-[15px] font-medium wrap-anywhere ${removed ? 'text-ink-muted line-through' : ''}`}
          >
            {name}
          </span>
        )}
        {removed && <p className="m-0 text-[13.5px] text-ink-muted">{t('assignments.willRemove')}</p>}
        {problem && <p className="m-0 text-[13.5px] leading-[1.55] text-bad">{errorMessage(problem)}</p>}
        {uploading && (
          <>
            <p className="m-0 text-[13.5px] text-ink-muted">
              {item.sent
                ? t('assignments.fileSent')
                : t('assignments.fileUploading', { percent: item.percent })}
            </p>
            <div
              role="progressbar"
              aria-label={t('assignments.progressLabel', { name })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={item.percent}
              className="mt-1 h-2 overflow-hidden rounded-full bg-track"
            >
              <div className="h-full rounded-full bg-brand" style={{ width: `${item.percent}%` }} />
            </div>
          </>
        )}
      </div>
      <span className="shrink-0 text-[13.5px] whitespace-nowrap text-ink-muted">
        {formatFileSize(size, t)}
      </span>
      {onToggle && (
        <button
          type="button"
          aria-disabled={busy || undefined}
          onClick={onToggle}
          aria-label={t(removed ? 'assignments.restoreFileLabel' : 'assignments.removeFileLabel', { name })}
          className={
            'flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 ' +
            'bg-transparent px-2 text-[14.5px] font-semibold hover:bg-canvas ' +
            'aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ' +
            `${removed ? 'text-brand' : 'text-ink-muted hover:text-ink'} ${FOCUS}`
          }
        >
          {removed ? t('assignments.restoreFile') : <CrossIcon />}
        </button>
      )}
    </li>
  )
}
