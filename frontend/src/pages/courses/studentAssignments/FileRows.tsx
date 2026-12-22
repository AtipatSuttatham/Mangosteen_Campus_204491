/**
 * แถวไฟล์ของหน้าส่งงาน (ขั้น 6.5 ข) — ตาม .ff ใน board แถวก้อน 6
 *
 *   DownloadRow  ไฟล์โจทย์ / งานที่ส่งแล้ว:  [📄] ชื่อไฟล์ (เปิดในแท็บใหม่)        180 KB  ดาวน์โหลด
 *   (มือถือ: ขนาดไฟล์ย้ายไปใต้ชื่อ)
 *   PickedRow    ไฟล์ที่เพิ่งเลือก:         [📄] ชื่อไฟล์ / เหตุผลสีแดง (ถ้าส่งไม่ได้)  4 KB  ✕
 *
 * ลิงก์เป็นลิงก์ชั่วคราว (~1 ชั่วโมงตอน deploy) — หน้าส่งงานขอข้อมูลใหม่ก่อนหมดอายุ (LINK_FRESH_MS)
 */
import { useTranslation } from 'react-i18next'
import { errorMessage } from '../../../api/errors'
import type { SubmissionFile } from '../../../api/studentAssignments'
import { submissionKind } from '../assignments/assignmentFileRules'
import { CrossIcon } from '../assignments/assignmentIcons'
import { ContentKindIcon } from '../content/contentIcons'
import { formatFileSize } from '../content/contentLabels'
import type { PickedFile } from './pickedFiles'
import { problemText } from './studentAssignmentLabels'

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const ROW = 'flex min-h-[54px] items-center gap-3 rounded-[10px] border py-1 pr-1.5 pl-3.5'
// ขนาดไฟล์: จอใหญ่อยู่ขวาของชื่อ ; มือถืออยู่ใต้ชื่อ (ชื่อไฟล์ได้ความกว้างเต็ม ไม่ถูกตัดกลางคำ)
const SIZE = 'shrink-0 text-[13.5px] whitespace-nowrap text-ink-muted max-lg:hidden'

/** ไฟล์ที่บันทึกแล้ว: ชื่อเปิดดูในแท็บใหม่ + ปุ่มดาวน์โหลด */
export function DownloadRow({ file }: { file: SubmissionFile }) {
  const { t } = useTranslation()
  return (
    <li className={`${ROW} border-line bg-surface`}>
      <span className="flex shrink-0 text-brand">
        <ContentKindIcon kind={submissionKind(file.file_name)} />
      </span>
      <div className="min-w-0 grow py-1.5">
        <a
          href={file.file_link}
          target="_blank"
          rel="noopener noreferrer"
          className={`rounded-[4px] text-[15px] font-medium wrap-anywhere text-ink no-underline hover:underline ${FOCUS}`}
        >
          {file.file_name}
          <span className="sr-only"> {t('studentAssignments.opensNewTab')}</span>
        </a>
        <span className="block text-[13px] text-ink-muted lg:hidden">
          {formatFileSize(file.file_size, t)}
        </span>
      </div>
      <span className={SIZE}>{formatFileSize(file.file_size, t)}</span>
      <a
        href={file.download_link}
        // ตอนพัฒนา (ลิงก์ในเครื่อง) ใช้ download ให้ได้ชื่อเดิม ; ตอน deploy B2 ใส่ชื่อเดิมให้เอง (กค1)
        download={file.file_name}
        aria-label={t('studentAssignments.downloadLabel', { name: file.file_name })}
        className={
          'flex h-11 shrink-0 items-center rounded-control px-3 text-[14.5px] font-semibold text-brand ' +
          `no-underline hover:bg-canvas ${FOCUS}`
        }
      >
        {t('studentAssignments.download')}
      </a>
    </li>
  )
}

/** ไฟล์ที่เพิ่งเลือก — ส่งไม่ได้ = กรอบแดง + เหตุผลบอกวิธีแก้ ; ระหว่างส่งไม่มีปุ่ม ✕ (board "กำลังส่งไฟล์") */
export function PickedRow({
  item,
  onRemove,
}: {
  item: PickedFile
  /** ไม่ส่ง = กำลังส่ง (เอาออกไม่ได้) */
  onRemove?: () => void
}) {
  const { t } = useTranslation()
  const name = item.file.name
  const reason = item.problem
    ? problemText(t, item.problem)
    : item.serverError
      ? errorMessage(item.serverError)
      : null

  return (
    <li
      // SubmissionForm ใช้พาโฟกัสมาที่ปุ่ม ✕ ของไฟล์ที่เซิร์ฟเวอร์ไม่รับ
      data-invalid={reason !== null}
      className={`${ROW} ${reason ? 'border-bad bg-bad-soft' : 'border-line bg-surface'}`}
    >
      <span className={`flex shrink-0 ${reason ? 'text-bad' : 'text-brand'}`}>
        <ContentKindIcon kind={submissionKind(name)} />
      </span>
      <div className="min-w-0 grow py-1.5">
        <span className="block text-[15px] font-medium wrap-anywhere">{name}</span>
        <span className="block text-[13px] text-ink-muted lg:hidden">
          {formatFileSize(item.file.size, t)}
        </span>
        {reason && <span className="block text-[13.5px] leading-[1.5] text-bad">{reason}</span>}
      </div>
      <span className={SIZE}>{formatFileSize(item.file.size, t)}</span>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={t('studentAssignments.removeFileLabel', { name })}
          className={
            'flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 ' +
            `bg-transparent text-ink-muted hover:bg-canvas hover:text-ink ${FOCUS}`
          }
        >
          <CrossIcon />
        </button>
      ) : (
        <span className="w-2 shrink-0" />
      )}
    </li>
  )
}
