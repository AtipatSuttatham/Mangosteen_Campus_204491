/**
 * ส่วนของคำถามที่หน้าทำแบบทดสอบ (TakeQuestion — ขั้น 5.6 ข) และหน้าผลการทำ (ResultQuestion — ขั้น 5.7 ก) ใช้ร่วมกัน
 * แยกไว้ที่เดียวให้โจทย์ในหน้าผล "หน้าตาเหมือนตอนทำ" เสมอ (ขอ1 — ผลรายข้อแบบหน้าทำ + ไฮไลต์)
 *
 *   QuestionText       โจทย์ (Markdown — บล็อกโค้ดพื้นม่วงเข้ม)
 *   QuestionMediaList  รูป / วิดีโอ / YouTube ประกอบโจทย์
 *   ImageZoomDialog    ดูรูปตัวเลือกขนาดใหญ่
 */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuizMedia } from '../../../api/quizzes'
import { Dialog, DialogBody, DialogHeader, Markdown } from '../../../components/ui'
import { ExpandBox, FileImage, FileVideo } from '../lesson/MediaBox'

/** โจทย์ของข้อ — headingLevel 3: หัวข้อในโจทย์อยู่ใต้ "ข้อ N" (h2) ลำดับหัวข้อไม่กระโดด */
export function QuestionText({ text }: { text: string }) {
  return (
    <Markdown
      text={text}
      headingLevel={3}
      // บล็อกโค้ดในโจทย์เป็นพื้นม่วงเข้มตาม board (โจทย์วิชาเขียนโปรแกรมมีโค้ดบ่อย — อ่านง่ายกว่าพื้นอ่อน)
      // code-on-dark (index.css) = สลับสีโค้ดเป็นชุดสว่าง ; พื้นเข้มต้องใช้คู่กันเสมอ ไม่งั้นสีจมหายไปกับพื้น
      className={
        'code-on-dark mt-2.5 text-base font-medium lg:text-[17px] lg:leading-[1.65] ' +
        '[&_pre]:bg-brand-hover [&_pre]:px-5 [&_pre]:py-4 [&_pre]:text-[15px] [&_pre]:leading-[1.75] [&_pre]:font-normal [&_pre]:text-white'
      }
    />
  )
}

/** รูป / วิดีโอประกอบโจทย์ (ข้อละไม่เกิน 3 ชิ้น) — ใช้ตัวแสดงผลเดียวกับหน้าบทเรียน (กว้าง 320px + ปุ่มขยาย — กณ1) */
export function QuestionMediaList({ media, number }: { media: QuizMedia[]; number: number }) {
  const { t } = useTranslation()
  return (
    <div className="mt-3.5 flex flex-col gap-3">
      {media.map((item, index) => {
        const title = item.alt_text || t('take.mediaTitle', { number, index: index + 1 })
        if (item.media_type === 'youtube' && item.youtube_id) {
          return (
            <ExpandBox key={item.id} title={title}>
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${item.youtube_id}`}
                title={t('lesson.youtubeTitle', { title })}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                loading="lazy"
                className="block aspect-video w-full rounded-[12px] border-0 bg-ink"
              />
            </ExpandBox>
          )
        }
        if (!item.file_link) return null
        return (
          <ExpandBox key={item.id} title={title}>
            {item.media_type === 'video' ? (
              // ไม่ให้ดาวน์โหลด: สื่อในโจทย์ไม่ใช่เนื้อหาให้เก็บไว้ (ลดการส่งต่อข้อสอบ)
              <FileVideo contentId={item.id} title={title} src={item.file_link} allowDownload={false} />
            ) : (
              <FileImage contentId={item.id} title={title} src={item.file_link} />
            )}
          </ExpandBox>
        )
      })}
    </div>
  )
}

/** ดูรูปตัวเลือกขนาดใหญ่ (หน้าต่างกว้าง 880px ; มือถือเต็มจอ) */
export function ImageZoomDialog({
  src,
  alt,
  title,
  onClose,
}: {
  src: string
  alt: string
  title: string
  onClose: () => void
}) {
  const titleId = useId()
  return (
    <Dialog labelledBy={titleId} onClose={onClose} size="xl">
      <DialogHeader titleId={titleId} title={title} onClose={onClose} />
      <DialogBody>
        <img
          src={src}
          alt={alt}
          className="block h-auto max-h-[70vh] w-full rounded-[12px] bg-surface object-contain"
        />
      </DialogBody>
    </Dialog>
  )
}
