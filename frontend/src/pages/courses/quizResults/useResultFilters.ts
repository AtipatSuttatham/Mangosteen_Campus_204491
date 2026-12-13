/**
 * ตัวกรองของแท็บ "ผลการทำ" (ขั้น 5.7 ข — คพ1) เก็บในที่อยู่ของหน้า
 * เช่น /courses/7/quizzes/3/results?filter=not_started&search=สมใจ&page=2
 *
 * แบบเดียวกับแท็บผู้เรียน (StudentsTab — useRosterFilters):
 * - รีเฟรช / กดย้อนกลับ / คัดลอกลิงก์ ยังเห็นผลเดิม
 * - ค่าแปลก ๆ ในที่อยู่ (filter=pending, page=0) = ทั้งหมด / หน้า 1 — ไม่ส่งต่อไป backend
 *   (filter=pending คือ "รอตรวจ" ที่ยังไม่มีจนถึงก้อน 5 ส่วนที่ 2 — คฝ1)
 */
import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import type { ResultFilters } from '../../../api/quizResults'

export function useResultFilters() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo<ResultFilters>(() => {
    const page = Number.parseInt(params.get('page') ?? '', 10)
    return {
      filter: params.get('filter') === 'not_started' ? 'not_started' : 'all',
      search: params.get('search') ?? '',
      page: Number.isInteger(page) && page > 1 ? page : 1,
    }
  }, [params])

  /** เปลี่ยนค่า (ข้อความว่าง = ลบออกจากที่อยู่) ; replace = ไม่เพิ่มประวัติ (พิมพ์ค้นหา) */
  const change = useCallback(
    (values: Record<string, string>, replace = false) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          for (const [key, value] of Object.entries(values)) {
            if (value) next.set(key, value)
            else next.delete(key)
          }
          return next
        },
        { replace },
      )
    },
    [setParams],
  )
  return { filters, change }
}
