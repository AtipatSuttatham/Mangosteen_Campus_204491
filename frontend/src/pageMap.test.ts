/**
 * กันแผนที่หน้าเว็บ (docs/page-map.md) เก่า — งห1 (ผู้ใช้เลือก 2026-12-25)
 *
 * แผนที่หน้าเว็บบอกว่า "หน้านี้แก้ที่ไฟล์ไหน" สำหรับคนที่ดูแลโค้ดต่อ ; ถ้าเพิ่ม / ลบ / เปลี่ยนที่อยู่หน้าใน router.tsx
 * แล้วลืมแก้แผนที่ test นี้จะแดงพร้อมบอกว่าต้องเพิ่มหรือลบแถวไหน (แผนที่ผิดแย่กว่าไม่มีแผนที่)
 *
 * วิธีตรวจ: ไล่ appRoutes (แผนที่เดียวกับที่แอปจริงใช้) ประกอบที่อยู่เต็มของทุกหน้า แล้วเทียบกับคอลัมน์แรกของตาราง
 * ในแผนที่ (แถวที่ขึ้นต้นด้วย | `/...`) — ต้องตรงกันทั้ง 2 ทาง
 * - หน้า /dev/... มีเฉพาะโหมดพัฒนา (test รันในโหมดพัฒนา จึงนับด้วย) ; ที่อยู่ "*" (ไม่มีหน้านี้) ไม่นับ
 * - ไฟล์ .md อ่านด้วย ?raw ของ Vite (ได้เป็นข้อความ) — ไม่ใช้ node:fs เพราะ tsconfig ของแอปไม่มีชนิดข้อมูลของ Node
 */
import type { RouteObject } from 'react-router'
import { describe, expect, it } from 'vitest'
import pageMap from '../../docs/page-map.md?raw'
import { appRoutes } from './router'

/** ประกอบที่อยู่เต็มของทุกหน้าจากต้นไม้ route (route ลูกต่อท้ายที่อยู่ของแม่ ; route ไม่มีที่อยู่ใช้ที่อยู่ของแม่) */
function collectPaths(routes: RouteObject[], parent = ''): string[] {
  const paths: string[] = []
  for (const route of routes) {
    let full = parent
    if (route.path) {
      full = route.path.startsWith('/') ? route.path : `${parent.replace(/\/$/, '')}/${route.path}`
      if (route.path !== '*') paths.push(full)
    } else if (route.index) {
      paths.push(parent)
    }
    if (route.children) paths.push(...collectPaths(route.children, full))
  }
  return paths
}

/** ที่อยู่ในคอลัมน์แรกของตารางในแผนที่ เช่น | `/courses/:courseId` | … */
function documentedPaths(markdown: string): string[] {
  return [...markdown.matchAll(/^\| `(\/[^`]*)`/gm)].map((m) => m[1] ?? '')
}

describe('แผนที่หน้าเว็บ docs/page-map.md', () => {
  const routerPaths = new Set(collectPaths(appRoutes))
  const docPaths = documentedPaths(pageMap)

  it('อ่านแผนที่ได้และพบหน้าใน router', () => {
    expect(docPaths.length).toBeGreaterThan(0)
    expect(routerPaths.size).toBeGreaterThan(0)
  })

  it('ทุกหน้าใน router.tsx มีแถวในแผนที่ (เพิ่มหน้าใหม่ → เพิ่มแถวใน docs/page-map.md)', () => {
    const missing = [...routerPaths].filter((p) => !docPaths.includes(p))
    expect(missing).toEqual([])
  })

  it('ทุกแถวในแผนที่ยังมีหน้าอยู่จริง (ลบ / เปลี่ยนที่อยู่หน้า → แก้แถวใน docs/page-map.md)', () => {
    const stale = docPaths.filter((p) => !routerPaths.has(p))
    expect(stale).toEqual([])
  })

  it('ไม่มีแถวซ้ำ', () => {
    const duplicates = docPaths.filter((p, i) => docPaths.indexOf(p) !== i)
    expect(duplicates).toEqual([])
  })
})
