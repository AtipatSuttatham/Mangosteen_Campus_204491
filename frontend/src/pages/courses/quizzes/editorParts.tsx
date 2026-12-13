/**
 * ชิ้นส่วนที่ตัวแก้คำถามใช้ร่วมกัน — ตัวเลือกปรนัย (QuestionEditor.tsx) และคู่ของข้อจับคู่ (MatchingPairs.tsx)
 * แยกออกมาในขั้น 5.5 ข เพื่อให้ 2 ชนิดหน้าตาเหมือนกัน (ช่องกรอก / ปุ่มรูป / รูปย่อ / ข้อความ error)
 * และไม่ต้องพิมพ์คลาสซ้ำ — แก้หน้าตาที่นี่ = เปลี่ยนทั้ง 2 ชนิด
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { ContentKindIcon } from '../content/contentIcons'
import { LOCKED } from '../content/RowControls'
import { InfoIcon } from '../icons'

/** ช่องกรอกบรรทัดเดียว (ตัวเลือก / คู่ / คะแนน) — หน้าตาเดียวกับ TextField */
export const INPUT =
  'h-[46px] w-full min-w-0 rounded-control border bg-surface px-3.5 text-[15px] text-ink ' +
  'focus:outline-2 focus:outline-offset-1 focus:outline-brand ' +
  'disabled:border-line disabled:bg-canvas disabled:text-ink-muted'

/** ปุ่มใส่รูป: กรอบเหมือนช่องกรอก ไอคอนรูปภาพ (ตาม board ปรนัย / จับคู่) */
export const IMAGE_BUTTON =
  'inline-flex size-[46px] shrink-0 cursor-pointer items-center justify-center rounded-control border ' +
  'border-line-strong bg-surface p-0 text-brand not-aria-disabled:hover:border-brand ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
  LOCKED

/** ปุ่มไอคอนลบแถว: ไม่มีกรอบ สีรอง (การลบเป็นเรื่องรอง ไม่แข่งกับช่องกรอก — .xbtn ใน board) */
export const ICON_REMOVE_BUTTON =
  'inline-flex h-[46px] w-10 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 ' +
  'bg-transparent p-0 text-ink-muted not-aria-disabled:hover:bg-track not-aria-disabled:hover:text-brand ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
  LOCKED

/**
 * รูปย่อในตัวแก้: รูปที่เพิ่งเลือก (ยังไม่ส่ง) แสดงจากไฟล์ในเครื่อง ; ไม่งั้นแสดงรูปที่บันทึกไว้
 * รูปเป็นของตกแต่ง (alt ว่าง) — คำอธิบายรูปอยู่ในช่องข้าง ๆ แล้ว
 * มือถือเต็มความกว้างสูง 120px / จอใหญ่ 150×96 (board "ปรนัยที่ตัวเลือกเป็นรูป" + จับคู่มือถือ)
 */
export function ImageThumb({ file, link }: { file: File | null; link: string | null }) {
  const localRef = useRef<HTMLImageElement>(null)
  // ลิงก์ชั่วคราวของไฟล์ในเครื่อง สร้าง + คืนใน effect เดียวกัน แล้วใส่ให้ <img> ตรง ๆ
  // ทำไมไม่ใช้ useMemo สร้างลิงก์: StrictMode (โหมดพัฒนา) เรียก cleanup ของ effect 1 รอบ → ลิงก์ถูกคืน
  // แต่ useMemo ยังใช้ลิงก์เดิม รูปจึงแตก (พบตอนทดสอบใน Chrome ขั้น 5.5 ก3)
  // jsdom (test) ไม่มี URL.createObjectURL → ไม่แสดงตัวอย่าง (ไม่กระทบการทำงาน)
  useEffect(() => {
    const image = localRef.current
    if (!file || !image || typeof URL.createObjectURL !== 'function') return
    const url = URL.createObjectURL(file)
    image.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return (
    <span className="flex h-[120px] w-full items-center justify-center overflow-hidden rounded-[7px] border border-line-soft bg-canvas-soft text-brand lg:h-24 lg:w-[150px]">
      {file ? (
        <img ref={localRef} alt="" className="size-full object-contain" />
      ) : link ? (
        <img src={link} alt="" className="size-full object-contain" />
      ) : (
        <ContentKindIcon kind="image" />
      )}
    </span>
  )
}

/** ข้อความ error ใต้ช่อง (หน้าตาเดียวกับ TextField) */
export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="m-0 flex items-start gap-2 text-[14.5px] leading-[1.55] text-danger">
      <span className="mt-0.5 shrink-0">
        <InfoIcon />
      </span>
      {children}
    </p>
  )
}
