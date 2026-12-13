/**
 * แท็บ "ผลการทำ" ของหน้าแบบทดสอบฝั่งผู้สอน /courses/:courseId/quizzes/:quizId/results (UC-11 — ขั้น 5.7 ข)
 * หน้าตาตาม board C5QuizAttempts (จอใหญ่) / C5QuizAttemptsMobile
 *
 *   [ทำแล้ว 38 จาก 42 คน | กำลังทำอยู่ 2 คน | คะแนนที่นับ เฉลี่ย 7.2 จาก 10]
 *   ┌ [ทั้งหมด 42 | ยังไม่ทำ 4]  [ค้นหา ชื่อหรือรหัสนักศึกษา]               ┐
 *   │ ผู้เรียน / ทำไปแล้ว / คะแนนที่นับ / สถานะ / [ดู]          ← มือถือเป็นการ์ด │
 *   │ คะแนนที่นับ = ครั้งที่ได้คะแนนสูงสุด      [‹ ก่อนหน้า] หน้า 1 จาก 3 [ถัดไป ›] │
 *   └──────────────────────────────────────────────────────┘
 *
 * - ตัวกรอง / คำค้น / หน้า เก็บในที่อยู่ของหน้า (คพ1 — useResultFilters) ; ค้นหาหลังหยุดพิมพ์ 0.3 วินาที
 * - ไม่มีตัวกรอง / ช่อง "รอตรวจ" จนถึงก้อน 5 ส่วนที่ 2 (คฝ1)
 * - ผู้ดูแลระบบและวิชาที่ปิดแล้วดูได้เหมือนผู้สอน (หน้านี้ดูอย่างเดียวอยู่แล้ว)
 * - แบบทดสอบที่ยังเป็นร่างก็เปิดแท็บนี้ได้ — ยังไม่มีใครทำ ตารางแสดง "ยังไม่ทำ" ทุกคน
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../../api/client'
import { errorMessage } from '../../../api/errors'
import { fetchQuizResults, type ResultFilter, type ResultRow } from '../../../api/quizResults'
import { Button, Pagination, SearchInput } from '../../../components/ui'
import { Segmented, StateMessage } from '../courseBits'
import { quizResultsKey } from '../courseCache'
import { useQuizPage } from '../quizzes/useQuizPage'
import { ResultsStats } from './ResultsStats'
import { ResultsTable } from './ResultsTable'
import { useResultFilters } from './useResultFilters'

/** เวลารอหลังหยุดพิมพ์ก่อนค้นหา (มิลลิวินาที) — เท่ากับรายการอื่นในระบบ */
const SEARCH_DELAY_MS = 300
/** คำค้นยาวสุด (ตรงกับ backend ResultFilterSerializer) */
const MAX_SEARCH = 100
/** ผู้เรียนต่อหน้า (ตรงกับ StandardPagination ของ backend) */
const PAGE_SIZE = 20

const formatCount = (value: number) => value.toLocaleString('th-TH')

export default function ResultsTab() {
  const { t } = useTranslation()
  const { course, quiz } = useQuizPage()
  const { filters, change } = useResultFilters()
  const searchId = useId()
  const topRef = useRef<HTMLElement>(null)

  // ข้อความในช่องค้นหา — ส่งไปเป็นตัวกรองหลังหยุดพิมพ์ (แบบเดียวกับแท็บผู้เรียน)
  const [searchText, setSearchText] = useState(filters.search)
  const [lastUrlSearch, setLastUrlSearch] = useState(filters.search)
  if (filters.search !== lastUrlSearch) {
    setLastUrlSearch(filters.search)
    setSearchText(filters.search)
  }
  useEffect(() => {
    if (searchText === filters.search) return
    const timer = window.setTimeout(() => change({ search: searchText, page: '' }, true), SEARCH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [searchText, filters.search, change])

  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: [...quizResultsKey(course.id, quiz.id), filters],
    queryFn: () => fetchQuizResults(course.id, quiz.id, filters),
    placeholderData: keepPreviousData,
  })

  // หน้าที่ขอไม่มีแล้ว (เช่น พิมพ์ page=9 เอง) → กลับไปหน้า 1
  const pageNotFound = error instanceof ApiError && error.status === 404 && filters.page > 1
  useEffect(() => {
    if (pageNotFound) change({ page: '' }, true)
  }, [pageNotFound, change])

  const pageCount = data ? Math.max(1, Math.ceil(data.count / PAGE_SIZE)) : 1
  const firstIndex = (filters.page - 1) * PAGE_SIZE + 1
  const viewHref = (row: ResultRow) => `/courses/${course.id}/quizzes/${quiz.id}/results/${row.student.id}`

  return (
    <div className="flex flex-col gap-3.5 lg:gap-[18px]">
      {data && <ResultsStats summary={data.summary} totalPoints={data.total_points} />}

      <section
        ref={topRef}
        aria-label={t('quizResults.listLabel')}
        className="flex scroll-mt-20 flex-col gap-3.5 lg:gap-0 lg:overflow-hidden lg:rounded-card lg:border lg:border-line lg:bg-surface"
      >
        <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center lg:gap-3 lg:border-b lg:border-line lg:px-6 lg:py-3.5">
          <Segmented<ResultFilter>
            label={t('quizResults.filterLabel')}
            value={filters.filter}
            onChange={(filter) => change({ filter: filter === 'all' ? '' : filter, page: '' })}
            options={[
              { value: 'all', label: t('quizResults.filterAll'), count: data?.summary.enrolled },
              {
                value: 'not_started',
                label: t('quizResults.filterNotStarted'),
                count: data?.summary.not_started,
              },
            ]}
            className="grid grid-cols-2 lg:inline-flex"
          />
          <label htmlFor={searchId} className="sr-only">
            {t('quizResults.searchLabel')}
          </label>
          <SearchInput
            id={searchId}
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder={t('quizResults.searchPlaceholder')}
            maxLength={MAX_SEARCH}
            className="w-full lg:h-[42px] lg:w-[280px]"
          />
        </div>

        {isPending ? (
          <StateMessage>
            <p className="m-0" role="status">
              {t('quizResults.loading')}
            </p>
          </StateMessage>
        ) : !data ? (
          <StateMessage>
            <div role="alert">
              <p className="m-0 font-semibold text-ink">{t('quizResults.loadFailed')}</p>
              <p className="m-0">{errorMessage(error instanceof ApiError ? error.code : 'unknown')}</p>
            </div>
            <Button variant="secondary" onClick={() => void refetch()}>
              {t('quizResults.retry')}
            </Button>
          </StateMessage>
        ) : data.results.length === 0 ? (
          <StateMessage>
            <p className="m-0 font-semibold text-ink">
              {filters.search.trim()
                ? t('quizResults.emptySearch')
                : filters.filter === 'not_started'
                  ? t('quizResults.emptyNotStarted')
                  : t('quizResults.emptyRoster')}
            </p>
          </StateMessage>
        ) : (
          <div
            aria-busy={isFetching || undefined}
            className={isFetching ? 'opacity-60 motion-safe:transition-opacity' : ''}
          >
            <ResultsTable rows={data.results} serverNow={data.server_now} viewHref={viewHref} />
          </div>
        )}

        {data && data.results.length > 0 && (
          <Pagination
            page={filters.page}
            pageCount={pageCount}
            onPageChange={(page) => {
              change({ page: page > 1 ? String(page) : '' })
              topRef.current?.scrollIntoView?.({ block: 'start' })
            }}
            // จอใหญ่: ช่วงที่แสดง + คำอธิบาย "คะแนนที่นับ" ด้านซ้าย (มือถือแสดงคำอธิบายใต้รายการแทน — Pagination ซ่อน summary)
            summary={
              <>
                {t('quizResults.range', {
                  from: formatCount(firstIndex),
                  to: formatCount(firstIndex + data.results.length - 1),
                  total: formatCount(data.count),
                })}
                <span className="block text-[13px]">{t('quizResults.footnote')}</span>
              </>
            }
            className="lg:border-t lg:border-line lg:py-3 lg:pr-4 lg:pl-6"
          />
        )}
        {data && data.results.length > 0 && (
          <p className="m-0 text-center text-[13px] text-ink-muted lg:hidden">{t('quizResults.footnote')}</p>
        )}
      </section>
    </div>
  )
}
