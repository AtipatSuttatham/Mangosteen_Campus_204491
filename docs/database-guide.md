# คู่มือการใช้งานฐานข้อมูล — LMS (v2.3)

> เอกสารนี้ตอบว่า **แต่ละตารางใช้ทำอะไร ใครเขียน ใครอ่าน เชื่อมกับอะไร และ workflow ครบวงจรเป็นยังไง**
> ยึดตามรายงานบทที่ 1–5 (บทที่ 3 = ยูสเคส UC-01–UC-19, บทที่ 4 = ตาราง, บทที่ 5 = หน้าจอ) — ถ้าขัดกัน ให้ยึดรายงาน
> ใช้คู่กับ:
> - [`database.md`](./database.md) — สเปกเต็ม (field, type, constraint, ความสัมพันธ์)
> - [`database-erd.md`](./database-erd.md) — ERD (Mermaid)
> - [`database-fields.md`](./database-fields.md) — คำอธิบายสั้นราย field
>
>
> สำหรับ session/คนที่เพิ่งเข้ามา: **อ่าน `CLAUDE.md` ก่อน** (บริบทโปรเจกต์ + tech stack) แล้วค่อยอ่านไฟล์นี้

---

## 0. สถาปัตยกรรมโดยรวม (ต้องเข้าใจก่อน)

- **Backend**: Django 5.2 + DRF + Simple JWT, PostgreSQL. **Frontend**: React + Vite + TypeScript + Tailwind CSS (SPA — origin เดียวกับ backend). ชื่อระบบ: **Mangosteen Campus**
- **ทิศทางข้อมูล**: frontend เรียก REST API → DRF serializer/viewset → service layer → model. **ไม่มี** business logic ใน frontend
- **กลไกอัตโนมัติที่ต้องรู้**:
  1. **`log_action()`** (`audit/services.py`) — โค้ดของเหตุการณ์สำคัญเรียกฟังก์ชันนี้เพื่อเขียน `AuditLog` ใน transaction เดียวกับการแก้ข้อมูล (ขอบเขตตาม `database.md` §10 ; ไม่มี marker `Auditable` แล้ว — v2.4)
  2. **สร้าง `GradeItem` อัตโนมัติ** — Quiz/Assignment ที่ `is_graded=True` เผยแพร่ครั้งแรก
  3. **signal sync คะแนน** — `QuizAttempt` ที่ตรวจเสร็จ (`graded_at` — คฒ1) / `Submission` ที่ `graded` → เขียน `Score`
  4. **คะแนนรวมคำนวณสด** จาก `Score` ทุกครั้งที่แสดงผล (ไม่มีตาราง cache)
  5. **ปิด `QuizAttempt` ที่หมดเวลาแบบ lazy** — ไม่มี scheduled job ; ทุกจุดที่อ่านผลแบบทดสอบต้องเรียกฟังก์ชัน finalize ก่อน (`submitted_at = due_at`)
- **ไม่มี soft delete** — ของที่มีข้อมูลผู้เรียนลบไม่ได้ ใช้ยกเลิกเผยแพร่ / ระงับ / ปิดรายวิชาแทน
- **Timezone**: เก็บ UTC, แสดง/เทียบ "ส่งช้า" ใน `Asia/Bangkok`
- **ภาษา**: field เดียว (ไม่แยก `_th/_en`) ; i18n = UI chrome ฝั่ง frontend

### role ระดับระบบ vs ระดับรายวิชา

| | เก็บที่ | ตอบคำถาม |
|---|---|---|
| **ระดับระบบ** | `User.role` (`admin`/`teacher`/`student`) | เข้าเมนูผู้ดูแลระบบได้ไหม, สร้างรายวิชาได้ไหม, เห็น AuditLog ไหม |
| **ระดับรายวิชา** | `Course.teacher` (ผู้สอนคนเดียว) + `Enrollment` (ผู้เรียน) | จัดการวิชา X ได้ไหม, เห็นคะแนนวิชา X ไหม, ส่งงานวิชา X ได้ไหม |

→ permission check ทำ**ต่อวิชา** ; ผู้ดูแลระบบจัดการรายวิชา/การลงทะเบียน**แทนผู้สอน**ได้ (UC-07, UC-08) แต่จัดการเนื้อหา/แบบทดสอบ/คะแนนไม่ได้ (ตาราง 3.1)

### สิทธิ์ตามบทบาท (รายงานตาราง 3.1)

| ฟังก์ชัน | admin | teacher | student |
|---|---|---|---|
| เข้า/ออกจากระบบ, ข้อมูลส่วนตัว, หน้าภาพรวม | ✓ | ✓ | ✓ |
| จัดการบัญชีผู้ใช้, จำลองมุมมอง, ประวัติการใช้งาน | ✓ | - | - |
| จัดการรายวิชา, จัดการการลงทะเบียน | ✓ | ✓ | - |
| เนื้อหา, แบบทดสอบ, ชิ้นงาน, ตรวจ/คะแนน, ประกาศ | - | ✓ | - |
| เข้าร่วมด้วยรหัส/ดูเนื้อหา, ทำแบบทดสอบ, ส่งงาน, ดูคะแนนตนเอง | - | - | ✓ |
| ดูประกาศ | - | ✓ | ✓ |

### gradebook pipeline

```
Quiz/Assignment --เผยแพร่ (is_graded)--> GradeItem --(ผู้เรียนทำ + ตรวจ)--> Score --คำนวณสด--> คะแนนรวม % (ไม่เก็บ)
   (ผู้สอนสร้าง)        สร้างอัตโนมัติ        (1 คอลัมน์)      sync เขียน          ต่อหมวด + ถ่วงน้ำหนัก
```

---

## 1. คำอธิบายราย table

รูปแบบ: **หน้าที่ · ใครเขียน · ใครอ่าน · lifecycle/invariant · เชื่อมกับ**

---

### 📁 accounts

#### `User`
- **หน้าที่**: บัญชีผู้ใช้ทุกคน (admin/teacher/student) — 1 ตารางรวมทุก role
- **เขียนโดย**:
  - ผู้ดูแลระบบ (UC-04) → สร้างบัญชี (กำหนด `role`, `student_or_staff_id`, `created_by=<admin>`), แก้ไข, ระงับ (`is_active=False`) / เปิดใช้งาน
  - ตัวผู้ใช้เอง (UC-02) → แก้ชื่อ-นามสกุล อีเมล รูปประจำตัว รหัสผ่าน
- **อ่านโดย**: login, JWT serializer (`role` ใน token), ทุก serializer ที่แสดงชื่อคน, permission layer
- **lifecycle**: ผู้ดูแลระบบสร้าง → ใช้งาน → ระงับ ↔ เปิดใช้งาน. **ปกติไม่ลบ** — ลบถาวรได้เฉพาะบัญชีที่ยังไม่มีข้อมูลผูก (สร้างผิด / ซ้ำ — `database.md` §11 v2.15) ; อีเมล / รหัสล็อกหลังเจ้าของบัญชีเข้าสู่ระบบครั้งแรก
- **invariant**: **ไม่มีการสมัครเอง** ; email และ `student_or_staff_id` (PK — ทุกคนต้องมี) ห้ามซ้ำ ; ฐานข้อมูลบังคับรูปแบบรหัส (A–Z / 0–9 ไม่เกิน 20 ตัว) และ `role` 3 ค่า (`database.md` §11 v2.21) ; บัญชีที่ถูกระงับ login ไม่ได้และคำร้องขอค้างถูกปฏิเสธทันที
- **เชื่อมกับ**: `Course.teacher`, `Enrollment.student`, `QuizAttempt`/`Submission`/`Score.student`, `Announcement.author`, `AuditLog.actor`, `created_by`/`graded_by`/`enrolled_by`

---

### 📁 academics

#### `Course`
- **หน้าที่**: รายวิชา 1 ตัวใน 1 ภาคการศึกษา (ปีการศึกษา + ภาคเรียนเก็บในแถวนี้) — วิชาเดิมเปิดใหม่คนละภาค = คนละแถว
- **เขียนโดย**: ผู้สอน หรือผู้ดูแลระบบที่ทำแทน (UC-07) — สร้าง, แก้ข้อมูล, เผยแพร่, เปิด/ปิดรหัสเข้าร่วม + สร้างรหัสใหม่ (UC-08), **ปิดรายวิชา**
- **อ่านโดย**: หน้า "รายวิชาของฉัน" (จัดกลุ่มตามปีการศึกษา/ภาคเรียน, ป้ายยังไม่เผยแพร่/ปิดแล้ว), ทุกหน้าในวิชา, permission layer
- **lifecycle**: draft (`is_published=False`) ⇄ เผยแพร่ → **ปิด (`is_closed=True`)** = ผู้เรียนดูย้อนหลังอย่างเดียว ; เปิดคืนได้เฉพาะ admin ; draft ที่ไม่เคยมีผู้เรียนลบได้ (v2.5)
- **invariant**: PK `course_id` = `รหัสวิชา-ภาค-ปี` — รหัสวิชาจึงไม่ซ้ำภายในภาคเดียวกัน ; แก้รหัส / ภาค / ปีได้เฉพาะวิชาที่ไม่เผยแพร่ ไม่ปิด และไม่เคยมีผู้เรียน ; `join_code` ไม่ซ้ำ สุ่มแยกจากรหัสวิชา ; 1 วิชามีผู้สอนคนเดียว (`teacher`) — ผู้สอนสร้างเอง = ตัวเอง, admin สร้างแทน = ต้องเลือกผู้สอน (`role=teacher`), **เปลี่ยน `teacher` ได้เฉพาะ admin**
- **เชื่อมกับ**: `User` (teacher), `Enrollment`/`Module`/`Quiz`/`Assignment`/`GradingCategory`/`GradeItem`/`Announcement` (ลูก)

---

### 📁 content

#### `Module`
- **หน้าที่**: หน่วยการเรียน — กล่องจัดกลุ่ม `Content` ในวิชา
- **เขียนโดย**: ผู้สอน (สร้าง, แก้ชื่อ, จัดลำดับ `order`, เผยแพร่) (UC-09)
- **อ่านโดย**: แท็บ "เนื้อหา" (accordion — ผู้เรียนเห็นเฉพาะ `is_published=True`)
- **เชื่อมกับ**: `Course` (CASCADE), `Content` (ลูก), `Quiz`/`Assignment` (ผูกได้ ไม่บังคับ)

#### `Content`
- **หน้าที่**: เนื้อหา 1 ชิ้น — ข้อความ / ไฟล์ / รูป / วิดีโอ / เสียง / ลิงก์ (`content_type`)
- **เขียนโดย**: ผู้สอน — อัปโหลดไฟล์ผ่าน backend ไปบริการจัดเก็บไฟล์ภายนอก แล้วเก็บตำแหน่งไฟล์ (ชื่อสุ่ม) ; ระบบตั้งชนิดเองจากไฟล์ / ลิงก์ ; ชนิด/ขนาดไม่ผ่าน หรืออัปโหลดล้มเหลว → ไม่บันทึก (v2.7) ; ผู้ดูแลระบบดูอย่างเดียว
- **อ่านโดย**: หน้าเรียนของผู้เรียน (กรอง `is_published` ของทั้งหน่วยและเนื้อหา ; `allow_download=False` → ไม่ส่งลิงก์ดาวน์โหลด ; `show_title=False` → หน้าเว็บซ่อนหัวข้อจากสายตา แต่ยังส่ง `title` ให้โปรแกรมอ่านหน้าจอ — v2.10) + ตัวอย่างในแท็บเนื้อหาของผู้สอน
- **field ตามชนิด**: `text` → `body` ; `file`/`image`/`audio`/`video` (อัปโหลด) → `file_url` + metadata ; `link` / `video` จาก YouTube → `external_url` (ฐานข้อมูลบังคับให้ตรงชนิด — v2.7)
- **invariant**: 1 Content = 1 ไฟล์หลัก ; ลบแถว → ลบไฟล์ตามหลังบันทึกเสร็จ (รวม cascade)

---

### 📁 enrollment

#### `Enrollment` (ตารางเชื่อม Course ↔ User ผู้เรียน)
- **หน้าที่**: ผู้เรียน 1 คน ลงทะเบียนวิชา 1 ตัว + สถานะ
- **เขียนโดย**:
  - ผู้สอน/ผู้ดูแลระบบ เพิ่มรายชื่อ (UC-08) → `status=active`, `enrolled_by=<คนเพิ่ม>`
  - ผู้เรียน กรอก `join_code` (UC-15) → `status=active`, `enrolled_by=NULL`
  - ผู้สอน/ผู้ดูแลระบบ ถอน → `status=dropped`, `dropped_at`
- **อ่านโดย**: permission layer, รายชื่อผู้เรียน (แท็บ "ผู้เรียน"), สมุดคะแนน (แถว), หน้าภาพรวมผู้เรียน
- **lifecycle**: `active` ↔ `dropped` (เพิ่มกลับ = อัปเดตแถวเดิม คงคะแนน — ผู้สอน/ผู้ดูแลระบบเท่านั้น ; ผู้เรียนที่ถูกถอนใช้รหัสเข้าร่วมกลับเองไม่ได้ v2.5)
- **invariant**: `(course, student)` unique ; ผู้เรียนที่ `dropped` เข้าถึงรายวิชาไม่ได้ แต่คะแนนยังอยู่

---

### 📁 assessments (Quiz)

#### `Quiz`
- **หน้าที่**: แบบทดสอบ 1 ชุด + เงื่อนไขการทำ (จับเวลา, จำนวนครั้ง, ช่วงเวลา)
- **เขียนโดย**: ผู้สอน (UC-10)
- **อ่านโดย**: หน้าทำแบบทดสอบ, หน้าจัดการ, ตัวสร้าง GradeItem
- **lifecycle**: draft → **เผยแพร่** (`is_graded` → สร้าง `GradeItem`) → มีคนทำ → **จำกัดการแก้ไข** → ผู้สอนตรวจอัตนัย → ปิด (`available_until` ผ่าน)
- **field สำคัญ**: `time_limit_minutes` null = ไม่จับเวลา ; `max_attempts` 1 = ครั้งเดียว, > 1 / null = หลายครั้งเก็บสูงสุด ; `module` null = ไม่แสดงท้ายบท ; `shuffle_questions` / `shuffle_choices` / `show_question_results` (v2.12) ; `published_at` = เคยเผยแพร่ไหม
- **invariant**: คะแนนเต็ม = Σ `Question.points` ต้อง ≥ 1 ตลอดที่เผยแพร่ (v2.23) ; ลบได้เมื่อไม่ได้เผยแพร่อยู่และไม่มีใครเริ่มทำ แม้เคยเผยแพร่ (v2.26) — มีคนเริ่มทำแล้ว → ลบไม่ได้ (ยกเลิกเผยแพร่แทน) ; มีคนทำแล้ว → แก้ได้เฉพาะส่วนที่ไม่กระทบผลเดิม

#### `Question`
- **หน้าที่**: คำถาม 1 ข้อ — 5 ชนิด
- **field ตามชนิด**:
  - `mcq` (2–6 ตัวเลือก ถูก 1 — คฎ2) / `true_false` → `Choice`
  - `dropdown` → `text` มีช่องว่าง `{{1}}`, `{{2}}`… + `Choice` แยกตาม `blank_no` (ถูก 1 ตัวต่อช่อง) — เฉลยไม่ปนในโจทย์ (คจ1)
  - `matching` → `MatchingPair` (+ ตัวหลอก `is_distractor`)
  - ทุกชนิดมีไฟล์ประกอบโจทย์ได้ข้อละ ≤ 3 → `QuestionMedia` (v2.12)
  - `short_answer` → ผู้สอนตรวจเองเสมอ
- **เชื่อมกับ**: `Answer.question` = PROTECT

#### `Choice` / `MatchingPair`
- `Choice` — ตัวเลือก + `is_correct` ; หน้าทำแบบทดสอบซ่อน `is_correct` ; คำถามปรนัยต้องมีคำตอบที่ถูกก่อนบันทึก
- `Choice` ปรนัยมีรูปได้ตัวละ 1 รูป (`image_url` + `image_alt` ไม่บังคับ — ว่างแล้วหน้าเว็บใช้ "รูปที่ N" ; v2.16)
- `MatchingPair` — คู่ที่ถูก + ตัวหลอก ; ตัวเลือกของผู้เรียน = ข้อความฝั่งขวาที่ไม่ซ้ำ สุ่มเสมอ ; คะแนน = `points × คู่ถูก/คู่ปกติทั้งหมด`

#### `QuizAttempt`
- **หน้าที่**: การเข้าทำ 1 ครั้งของผู้เรียน 1 คน + สถานะ + คะแนนรวม
- **เขียนโดย**:
  - ผู้เรียน "เริ่มทำ" → `in_progress`, `started_at`=server now, `due_at`=snapshot
  - ผู้เรียนส่ง → `submitted`, `submitted_at`=now
  - หมดเวลา → `auto_submitted`, `submitted_at`=`due_at` — ทำแบบ **lazy** ตอนมีการเข้าถึง (ไม่มี scheduled job ; ดู `database.md` UC-16 การบังคับเวลา)
  - ตัวตรวจอัตโนมัติ → ถ้าไม่มีอัตนัย → `score`, `graded_at` = เวลาส่ง (`status` คงเดิม — คฒ1)
  - ผู้สอน (ตรวจอัตนัยครบ) → `score`, `graded_by`, `graded_at`
- **อ่านโดย**: หน้าผลของผู้เรียน, signal sync → `Score`
- **lifecycle**: `in_progress → submitted|auto_submitted` ; ตรวจเสร็จ = `graded_at` ไม่ว่าง (คฒ1 — ไม่มีสถานะ `graded` เพื่อไม่ให้ข้อมูล "ส่งเอง / หมดเวลาส่งให้" หาย)
- **invariant**: `(quiz, student, attempt_number)` unique ; **กำลังทำได้ครั้งละ 1 ครั้ง** (unique `(quiz, student)` เมื่อ `in_progress`) ; ลำดับที่สุ่มเก็บใน `layout` ตอนเริ่ม ; ทุกการบันทึกคำตอบเช็ค `now() <= due_at` ; ทุกจุดที่อ่านผล finalize attempt ที่ค้างเกินเวลาก่อน

#### `Answer`
- **หน้าที่**: คำตอบ 1 ข้อ ต่อ 1 attempt — `response` (JSONB)
- **เขียนโดย**: ผู้เรียน (บันทึกเป็นระยะ) ; ตัวตรวจอัตโนมัติ (`is_correct`, `points_awarded`) ; ผู้สอน (อัตนัย: `points_awarded`, `feedback`)
- **รูปแบบ `response`**: `{"choice": N}` / `{"blanks": {"1": N, "2": M}}` / `{"pairs": {"<id คู่>": "<ข้อความฝั่งขวา>"}}` / `{"text": "…"}`
- **invariant**: `(attempt, question)` unique ; dropdown `is_correct=True` เมื่อถูกครบทุกช่อง

---

### 📁 assignments

#### `Assignment`
- **หน้าที่**: งานที่มอบหมาย + กำหนดส่ง + การรับงานส่งช้า
- **เขียนโดย**: ผู้สอน (UC-11) — ชื่อ, โจทย์, ไฟล์แนบ, กำหนดส่ง, คะแนนเต็ม, หมวดคะแนน, `late_policy`
- **อ่านโดย**: หน้าส่งงาน (ผู้เรียน), หน้าตรวจงาน (ผู้สอน), ตัวสร้าง GradeItem
- **field สำคัญ**: `due_at` null = ไม่มีกำหนดส่ง ; `late_policy` = `closed_after_due` / `accept_late`
- **`module`**: เลือกบท = ผู้เรียนเห็นงานท้ายบทนั้นในหน้าบทเรียนด้วย ; null = แท็บงานอย่างเดียว (ขั้น 6.19)
- **การเผยแพร่**: ต้องมี `description` หรือ `AssignmentAttachment` อย่างน้อย 1 อย่าง ตลอดเวลาที่เผยแพร่อยู่ (งผ1 — v2.20)
- **การลบ**: ลบได้เมื่อไม่ได้เผยแพร่อยู่และไม่มีคนส่ง แม้เคยเผยแพร่ (v2.25) — มีคนส่งแล้ว → ลบไม่ได้ ยกเลิกเผยแพร่แทน ; หมวดคะแนน / `is_graded` เพิ่มในก้อน 7 (งท1)

#### `AssignmentAttachment`
- ไฟล์โจทย์ที่ผู้สอนแนบ (หลายไฟล์ได้) — ผู้เรียนดาวน์โหลดในหน้าส่งงาน

#### `Submission`
- **หน้าที่**: งานของผู้เรียน 1 คนต่องาน 1 ชิ้น (**1 ระเบียน**) + คะแนน
- **เขียนโดย**:
  - ผู้เรียน ส่ง (UC-17) → สร้างแถว `status=submitted`, `submitted_at`, `is_late`, `note`
  - ผู้เรียน ส่งไฟล์ใหม่ (ก่อนตรวจ ; เลยกำหนดแล้วได้เฉพาะ `accept_late`) → แทนที่ `SubmissionFile` เดิม + อัปเดต `submitted_at` + คิด `is_late` ใหม่ (งถ2)
  - ผู้สอน ตรวจ (UC-13) → `score` (หักส่งช้าเอง), `feedback`, `status=graded`, `graded_by`, `graded_at`
- **อ่านโดย**: หน้าสถานะงานของผู้เรียน, หน้าตรวจงาน (กรอง: ทั้งหมด / รอตรวจ / ส่งช้า / ยังไม่ส่ง), signal sync → `Score`
- **lifecycle**: `submitted → graded` (ตรวจแล้วส่งใหม่ไม่ได้)
- **invariant**: `(assignment, student)` unique ; `graded` ⇔ มี `score` + `graded_at` ; `is_late` เทียบ `due_at` ในเวลาไทย
- **เชื่อมกับ**: `assignment`/`student` = PROTECT

#### `SubmissionFile`
- ไฟล์ที่ผู้เรียนอัปโหลด (หลายไฟล์ได้) — ส่งใหม่ = แทนที่ทั้งชุด

---

### 📁 grading

#### `GradingCategory`
- **หน้าที่**: หมวดคะแนน + น้ำหนัก % (เช่น แบบทดสอบ 30 / งาน 30 / สอบปลายภาค 40)
- **เขียนโดย**: ผู้สอน (UC-12)
- **invariant**: ผลรวม `weight_percent` ≠ 100 → เตือน ไม่บล็อก ; ลบหมวดที่มีช่องคะแนนไม่ได้ (PROTECT)

#### `GradeItem`
- **หน้าที่**: 1 คอลัมน์ในสมุดคะแนน — จาก quiz / assignment / กรอกเอง
- **เขียนโดย**: ระบบ (เผยแพร่ quiz/assignment ที่ `is_graded`) ; ผู้สอน → ปุ่ม "เพิ่มช่องคะแนน" (กรอกเอง เช่น การมีส่วนร่วม, สอบปลายภาค), ย้ายหมวด, จัดลำดับ
- **อ่านโดย**: สมุดคะแนน, สูตรคะแนนรวม
- **field**: ที่มาดูจาก `quiz`/`assignment` (ว่างทั้งคู่ = กรอกเอง) ; `category=NULL` → ไม่นับ
- **เชื่อมกับ**: `quiz`/`assignment`/`category` = PROTECT

#### `Score`
- **หน้าที่**: คะแนนผู้เรียน 1 คน ต่อ 1 `GradeItem`
- **เขียนโดย**: signal sync (attempt/submission ที่ graded) ; ผู้สอนกรอกช่องกรอกเอง (`raw_score`) ; ผู้สอนปรับแก้ (`adjusted_score` — sync ไม่ทับ)
- **อ่านโดย**: สมุดคะแนน, หน้าคะแนนผู้เรียน (เห็นทันทีที่บันทึก), สูตรคะแนนรวม
- **invariant**: `(grade_item, student)` unique ; ห้ามเกิน `max_score` ; คะแนนที่ใช้ = `adjusted_score` ?? `raw_score` ; ไม่มีทั้งคู่ = "ยังไม่มีคะแนน" → **ไม่นับในคะแนนรวม**

---

### 📁 announcements

#### `Announcement`
- **หน้าที่**: ประกาศในวิชา
- **เขียนโดย**: ผู้สอน — สร้าง (หัวข้อ + เนื้อหาบังคับ), เผยแพร่ (`published_at`), แก้ไข, **ลบ** (UC-14)
- **อ่านโดย**: แท็บ "ประกาศ" (เรียงล่าสุดก่อน) + หน้าภาพรวมผู้เรียน (ประกาศล่าสุด) (UC-19)
- **หมายเหตุ**: ไม่มีสถานะอ่าน/ยังไม่อ่าน และไม่มีแจ้งเตือนรายบุคคลใน MVP

---

### 📁 audit

#### `AuditLog`
- **หน้าที่**: บันทึกเหตุการณ์สำคัญ — generic log (`content_type` + `object_id`)
- **เขียนโดย** (อัตโนมัติ / `log_action()` ใน service layer):
  - จัดการบัญชีผู้ใช้ → `create` / `update`
  - สร้าง/แก้ไข/ปิดรายวิชา → `create` / `update` / `close_course`
  - ลงทะเบียน/ถอนผู้เรียน → `enroll` / `unenroll`
  - บันทึก/แก้ไขคะแนน → `grade`
  - เริ่ม/สิ้นสุดจำลองมุมมอง → `impersonate_start` / `impersonate_end` (`changes=null`)
  - ลบข้อมูลจริง (Quiz, Assignment, Module, Content, Announcement, GradingCategory, GradeItem กรอกเอง) → `delete`
  - ผู้ดูแลระบบทำแทนผู้สอน → `actor` = ผู้ดูแลระบบ
- **อ่านโดย**: ผู้ดูแลระบบเท่านั้น (UC-06) — กรองช่วงวันที่ / ข้อมูลที่เกี่ยวข้อง / การกระทำ ; แสดงค่าเดิม-ค่าใหม่
- **field**: มีเฉพาะ `created_at` (ไม่มี `updated_at`)

---

## 2. State machines

### `Enrollment.status`
```
   ผู้สอน/admin เพิ่ม  หรือ  ผู้เรียนใส่รหัสเข้าร่วม
                    │
                    ▼
                 active ──── ผู้สอน/admin ถอน ───► dropped
                    ▲                                 │
                    └── ผู้สอน/admin เพิ่มกลับ (แถวเดิม) ─┘
   (ผู้เรียนที่ถูกถอนใช้รหัสเข้าร่วมกลับเองไม่ได้ — v2.5)
```

### `QuizAttempt.status`
```
in_progress ──► submitted
     │
     └──► auto_submitted (หมดเวลา)
```
- **ตรวจเสร็จไม่ใช่สถานะ** (คฒ1 — v2.14): `graded_at` ถูกตั้งเมื่อไม่มีอัตนัย (ตรวจอัตโนมัติจบตอนส่ง) **หรือ** ผู้สอนตรวจอัตนัยครบ — `status` คงเดิมเพื่อให้รู้ว่าส่งเองหรือหมดเวลา
- → `auto_submitted` **ไม่ได้เกิดตรงเวลาหมด** แต่เกิดตอนมีคำขอแรกที่เข้าถึง attempt หลังหมดเวลา (lazy) โดยบันทึก `submitted_at = due_at` → ผลที่ผู้ใช้เห็นเหมือนส่งตรงเวลา

### `Submission.status`
```
(ยังไม่มีแถว) ──ส่ง──► submitted ──ผู้สอนตรวจ──► graded
                          │  ▲
                          └──┘ ส่งไฟล์ใหม่ (ก่อนตรวจ ; เลยกำหนดได้เฉพาะ accept_late → ส่งช้า) แทนที่ไฟล์เดิม
```

### Course
```
                 ผู้สอน/admin                    ผู้สอน/admin (ยืนยัน)
 is_published=False ⇄ is_published=True ──────────────────► is_closed=True (ดูย้อนหลังอย่างเดียว)
   (ยังไม่เผยแพร่)        (ผู้เรียนเห็น)   ◄── เปิดคืน (admin เท่านั้น) ──┘
        │
        └── ลบได้ ถ้าไม่เคยมี Enrollment (รวม dropped) → AuditLog(delete)
```
- ระหว่าง `is_closed=True` ผู้สอนแก้ข้อมูลวิชา / รายชื่อผู้เรียน / การเผยแพร่ไม่ได้ (v2.5)

### publish lifecycle (Module / Content / Quiz / Assignment / Announcement)
```
is_published = False (draft)  ──► True (ผู้เรียนเห็น)  ──► False (ซ่อนกลับ ไม่ลบข้อมูล)
```
- Quiz/Assignment เผยแพร่ครั้งแรก + `is_graded=True` → สร้าง `GradeItem` (ยกเลิกเผยแพร่ไม่ลบ GradeItem)

---

## 3. Workflow ครบวงจร

### W1 — เข้าสู่ระบบ / ออกจากระบบ (UC-01)
1. ผู้ใช้กรอก **อีเมล หรือ รหัสนักศึกษา/รหัสพนักงาน** + รหัสผ่าน → `POST /auth/login`
2. ตรวจกับ `User` ; ผิด → ข้อความรวม "รหัสหรืออีเมล หรือรหัสผ่านไม่ถูกต้อง" (ไม่บอกว่าช่องไหนผิด) ; `is_active=False` → แจ้งว่าเข้าสู่ระบบไม่ได้
3. ออก Access + Refresh Token (มี `role`) → เข้าหน้าภาพรวมตามบทบาท
4. ออกจากระบบ → blacklist Refresh Token (`token_blacklist`) + ลบ token ฝั่ง client
> ไม่มีหน้าสมัครใช้งาน

### W2 — ผู้ดูแลระบบจัดการบัญชี (UC-04)
1. `POST /api/v1/admin/users/` → `User(role=…, student_or_staff_id=…, created_by=<admin>)` + **รหัสผ่านชั่วคราวที่ผู้ดูแลระบบตั้ง** (แจ้งผู้ใช้เอง) ; อีเมล/รหัสซ้ำ → ไม่บันทึก
   - **นำเข้าจาก CSV** (ขั้น 2.4) → `POST …/import/validate/` ตรวจทุกแถวด้วยกติกาเดียวกัน (ยังไม่บันทึก) ; แถวที่ผิด/ซ้ำ (ในระบบหรือในไฟล์) → รายงานกลับเป็นรายแถว "แถว / คอลัมน์ / ปัญหา / ค่าในไฟล์" ; ถูกทั้งไฟล์ → `POST …/import/` ตรวจซ้ำแล้วสร้างทุกแถวใน transaction เดียว + สุ่มรหัสชั่วคราวส่งกลับครั้งเดียว ; สร้างได้เฉพาะผู้สอน/ผู้เรียน (รายละเอียด [`api.md`](./api.md) §7.4) ; หน้าเว็บ `/users/import` (ขั้น 2.7) แสดงตัวอย่าง 5 แถว (`preview`) แล้วสร้างไฟล์รหัสผ่านให้ดาวน์โหลด — server ไม่เก็บรหัส
2. แก้ไข (`PATCH …/{id}/`) / ระงับ (`…/suspend/` → `is_active=False`) / เปิดใช้งาน (`…/activate/`) / **รีเซ็ตรหัสผ่าน** (`…/password/` — กรณีผู้ใช้ลืม ; ทุกอุปกรณ์ของผู้ใช้หลุดทันที)
   - ผู้ดูแลระบบระงับ / เปลี่ยนบทบาท / รีเซ็ตรหัสของตัวเองไม่ได้ (`cannot_modify_self`) ; ต้องเหลือผู้ดูแลระบบที่ใช้งานได้ ≥ 1 คน (`last_active_admin` — ล็อกแถวกันกดพร้อมกัน)
   - บัญชีที่เคยลงทะเบียน / สอน / (ผู้สอน) เคยสร้างวิชา เปลี่ยนบทบาทไม่ได้ (`role_locked` — `database.md` §11 v2.24)
3. → `AuditLog(action=create|update, actor=<admin>)` ใน transaction เดียวกัน — นำเข้า CSV = `create` 1 รายการต่อบัญชี (รายละเอียด `changes` ใน [`api.md`](./api.md) §7.3)

### W3 — สร้างรายวิชา (UC-07)
1. ผู้สอน (หรือ admin ทำแทน) → `POST /courses` (academic_year, semester, code, name, description) → ระบบประกอบเป็น `course_id` → `Course(teacher=<ผู้สอน>, is_published=False, created_by=<ผู้สร้าง>)` — ผู้สอนสร้างเอง: `teacher` = ตัวเอง ; admin สร้างแทน: ต้องเลือกผู้สอนจากบัญชี `role=teacher` ; `code` ซ้ำกับวิชาอื่นในภาคเดียวกัน → แจ้งให้กำหนดใหม่
   - เปลี่ยนผู้สอนภายหลัง → admin เท่านั้น → `AuditLog(action=update)`
2. → `AuditLog(action=create)`
3. เปิดรหัสเข้าร่วม → `join_code_enabled=True` + สุ่ม `join_code` (สร้างใหม่ได้)
4. เผยแพร่ → `is_published=True` (ยกเลิกเผยแพร่ได้ → `False`)
5. ปิดรายวิชา → `is_closed=True` → `AuditLog(action=close_course)` ; เปิดคืน (admin เท่านั้น) → `is_closed=False` → `AuditLog(action=update)`
6. ลบ (เฉพาะวิชาที่ยังไม่เผยแพร่และไม่เคยมีผู้เรียน) → `AuditLog(action=delete)`

### W4 — ผู้สอนเพิ่มผู้เรียน (UC-08)
1. แท็บ "ผู้เรียน" → เพิ่มรายชื่อ (ค้นหาทีละคน หรือวางรายการรหัส/อีเมล / เลือกไฟล์ `.xlsx` `.csv` `.txt` ≤ 500 รายการ — แบบรายการตรวจก่อนด้วย `POST /courses/{id}/enrollments/preview` อ่านอย่างเดียว) → `POST /courses/{id}/enrollments` — เพิ่มคนที่ถูกไปก่อน แล้วรายงานคนที่เพิ่มไม่ได้ (ไม่พบ / ไม่ใช่ผู้เรียน / ถูกระงับ)
2. ต่อคน: ไม่มีแถว → `Enrollment(active, enrolled_by=<ผู้สอน>)` ; มีแถว `dropped` → กลับเป็น `active` ; `active` อยู่แล้ว → ข้าม
3. → `AuditLog(action=enroll)` ; ถอน → `dropped` + `AuditLog(action=unenroll)`

### W5 — ผู้เรียนเข้าร่วมด้วยรหัส (UC-15)
1. `POST /enroll` (join_code ไม่สนตัวพิมพ์) → หา `Course` → เช็ค `join_code_enabled`, `is_published`, ไม่ `is_closed` ; ไม่ผ่าน**ทุกกรณี** → รหัส error เดียวกัน (ไม่บอกว่าเพราะอะไร) ; จำกัดจำนวนครั้งที่ลอง
2. → `Enrollment(active, enrolled_by=NULL)` → `AuditLog(action=enroll)` ; มีแถว `active` อยู่แล้ว → สำเร็จแต่ไม่จด ; **มีแถว `dropped` → ไม่ผ่าน** (รหัส error เดียวกับรหัสผิด ; ต้องให้ผู้สอนเพิ่มกลับ — v2.5)

### W6 — สร้างเนื้อหา (UC-09)
1. `POST /courses/{id}/modules` → `Module(order=next, is_published=False)`
2. `POST /modules/{id}/contents` → อัปโหลดไฟล์ผ่าน backend → บริการจัดเก็บไฟล์ภายนอก → เก็บ `file_url` (หรือใส่ `external_url` สำหรับลิงก์/YouTube) ; ระบบตั้ง `content_type` เอง + หัวข้อจากชื่อไฟล์ถ้าไม่กรอก ; หลายไฟล์ = 1 คำขอต่อไฟล์ (v2.7)
3. อัปโหลดล้มเหลว → ไม่บันทึก ให้อัปโหลดใหม่ ; เผยแพร่ → ผู้เรียนเห็น
4. ลบหน่วย / เนื้อหา → `AuditLog(action=delete)` + ลบไฟล์ตามหลังบันทึกเสร็จ (v2.7)

### W7 — สร้าง + เผยแพร่แบบทดสอบ → GradeItem (UC-10)
1. `POST /courses/{id}/quizzes` → `Quiz(is_published=False)` (`is_graded` + หมวดคะแนนเพิ่มในก้อน 7 — ขด1)
2. เพิ่ม `Question` + `Choice` (dropdown: ตาม `blank_no`) / `MatchingPair` ; ตั้ง `time_limit_minutes`, `max_attempts`, ช่วงเวลา
3. เผยแพร่ → `is_published=True` + `published_at` (ครั้งแรก) → (ก้อน 7) ถ้า `is_graded` → สร้าง `GradeItem(quiz=<quiz>, max_score=Σpoints, category=<quiz.grading_category>)`

### W8 — ผู้เรียนทำแบบทดสอบจับเวลา → ตรวจ → Score (UC-16)
1. "เริ่มทำ" → เช็คช่วงเวลา + จำนวนครั้ง → `QuizAttempt(in_progress, started_at=now, due_at=min(now+limit, available_until))`
2. ตอบ → บันทึก `Answer.response` เป็นระยะ — ทุกครั้งเช็ค `now() <= due_at`
3. กด "ส่งคำตอบทั้งหมด" **หรือ** หมดเวลา → `submitted` / `auto_submitted` (แก้คำตอบไม่ได้อีก)
   - หมดเวลาระหว่างทำ: หน้าจอนับถอยหลังถึง 0 แล้วส่งให้ ; ถ้าปิดเบราว์เซอร์ไป → ระบบ finalize แบบ lazy ตอนมีคนเข้าถึง (ผู้สอนเปิดดูผล / ผู้เรียนเปิดหน้าคะแนน ฯลฯ) ด้วยคำตอบที่บันทึกไว้ + `submitted_at = due_at`
4. ตรวจอัตโนมัติ: mcq/true_false เทียบ `is_correct` ; dropdown/matching คิดตามสัดส่วน ; short_answer รอผู้สอน (`is_correct=NULL`)
5. ไม่มีอัตนัย → `score = Σ points_awarded`, `graded_at` = เวลาส่ง (คฒ1)
6. **sync** → `Score(raw_score=<score>, source_attempt=<attempt>)` (หลายครั้ง → เอาสูงสุด)

### W9 — ผู้สอนตรวจอัตนัย (UC-13)
1. หน้าตรวจ → `Answer` ที่ `is_correct=NULL` → ให้ `points_awarded`, `feedback`
2. ครบทุกข้อ → `QuizAttempt.score` รวมใหม่, `graded_by`, `graded_at` → sync `Score` → `AuditLog(action=grade)`

### W10 — ผู้เรียนส่งงาน (UC-17)
1. หน้าส่งงาน → ลากวางไฟล์ + หมายเหตุ → "ส่งงาน"
2. `now` = เวลาที่เซิร์ฟเวอร์เริ่มรับคำขอ ไม่ใช่ตอนอัปโหลดเสร็จ (`database.md` §11 v2.22) ; `due_at` ไม่ null และ `now > due_at`: `closed_after_due` → ปฏิเสธ ; `accept_late` → รับ, `is_late=True`
3. → `Submission(submitted, submitted_at=now, note)` + `SubmissionFile` (ไฟล์ไปบริการภายนอก)
4. ส่งใหม่ก่อนตรวจ → ตรวจกำหนดส่งตามข้อ 2 อีกครั้ง → แทนที่ไฟล์เดิมในแถวเดิม + อัปเดต `submitted_at`, `is_late` (งถ2)

### W11 — ผู้สอนตรวจงาน → Score (UC-13)
1. แท็บ "งาน" → เลือกงาน → กรองรอตรวจ / ส่งช้า / ยังไม่ส่ง → เลือกผู้เรียน (เห็นไฟล์ + หมายเหตุ + ป้าย "ส่งช้า")
2. กรอก `score` (พิจารณาหักส่งช้าเอง) + `feedback` → `graded`, `graded_by`, `graded_at`
3. **sync** (ก้อน 7 — งท1) → `Score(raw_score=submission.score, source_submission=…)` → `AuditLog(action=grade)` → "ไปคนถัดไป"
4. ผู้เรียนที่ยังไม่ส่ง → กรอกคะแนนไม่ได้ (เว้นแต่กำหนดเป็นศูนย์ที่ `Score` โดยตรง)

### W12 — ตั้งหมวดคะแนน + คะแนนรวม (UC-12)
1. "จัดการหมวดคะแนน" → `GradingCategory` × N → เตือนถ้ารวม ≠ 100
2. "เพิ่มช่องคะแนน" → `GradeItem` กรอกเอง → กรอก `Score.raw_score` (ห้ามเกินคะแนนเต็ม) → `AuditLog(action=grade)`
3. คะแนนรวม **คำนวณสด** ตามสูตร `database.md` §9 ทุกครั้งที่เปิดสมุดคะแนน/หน้าคะแนน — **นับเฉพาะช่องที่มีคะแนนแล้ว** (เผยแพร่แบบทดสอบใหม่ คะแนนรวมไม่ตก) และแสดง **2 ตัวเลข**: ผลการเรียนตอนนี้ (%) + คะแนนสะสม (จาก 100)

### W13 — ประกาศ (UC-14 / UC-19)
1. แท็บ "ประกาศ" → กรอกหัวข้อ + รายละเอียด (ว่าง → ไม่บันทึก) → "เผยแพร่ประกาศ" → `Announcement(is_published=True, published_at=now)`
2. ผู้เรียนเห็นในแท็บประกาศ + หน้าภาพรวม ; ผู้สอนแก้ไข/ลบได้

### W14 — ผู้ดูแลระบบจำลองมุมมอง (UC-05)
1. หน้าจัดการบัญชี → ปุ่ม "จำลองมุมมอง" (เฉพาะผู้สอน/ผู้เรียนที่ใช้งานได้) → `log_action(impersonate_start, actor=<admin>, object=<target>)`
2. แสดงหน้าจอเสมือนผู้ใช้นั้น **ดูได้อย่างเดียว** (ปุ่มทำรายการถูกปิด) — ไม่มีการเขียนข้อมูลระหว่างนี้
3. "ออกจากการจำลองมุมมอง" → `log_action(impersonate_end)` → กลับหน้าจัดการบัญชี

### W15 — การลบ / ซ่อนของ
| สิ่งที่จะลบ | เงื่อนไข | ผล |
|---|---|---|
| Module / Content | — | ลบได้ (Content cascade ; Quiz/Assignment ที่ผูกอยู่ → `module=NULL` ; ไฟล์บนที่เก็บไฟล์ถูกลบตาม — v2.7) → `AuditLog(delete)` |
| Quiz / Assignment **ที่ไม่มีข้อมูลผู้เรียน** (แม้เคยเผยแพร่ — v2.25 / v2.26) | `is_published=False` + ไม่มี attempt/submission (`GradeItem` ที่ไม่มี `Score` ลบตาม — ก้อน 7) | ลบจริงได้ (+ cascade Question/Choice/MatchingPair/Attachment) |
| Quiz / Assignment **ที่เผยแพร่อยู่ หรือมีข้อมูลผู้เรียน** | — | ลบไม่ได้ → ยกเลิกเผยแพร่ |
| GradeItem ที่มี Score | — | ลบไม่ได้ (PROTECT) |
| GradingCategory ที่มี GradeItem | — | ลบไม่ได้ → ย้ายช่องคะแนนออกก่อน |
| Announcement | — | ลบได้ |
| User | — | ลบไม่ได้ → ระงับ (`is_active=False`) |
| Course **ที่ยังไม่เผยแพร่และไม่เคยมีผู้เรียน** | `is_published=False` + ไม่มี `Enrollment` (รวม `dropped`) | ลบจริงได้ → `AuditLog(delete)` |
| Course อื่น ๆ | — | ลบไม่ได้ → ปิดรายวิชา (`is_closed=True`) |
| QuizAttempt / Submission / Score | — | ไม่มีการลบผ่านระบบใน MVP |

---

## 4. Access pattern ตามหน้าจอหลัก (รายงานบทที่ 5)

### หน้าภาพรวมผู้เรียน (5.2)
- วิชาที่เรียน: `Enrollment(student=me, status=active)` → `Course`
- งานที่ต้องทำ (เรียงตามกำหนดส่ง, ป้ายส้มเมื่อใกล้ครบ, ✓ + คะแนนเมื่อเสร็จ): `Assignment` / `Quiz` ที่เผยแพร่ในวิชาที่เรียน เทียบกับ `Submission` / `QuizAttempt` ของตนเอง
- คะแนนรวมต่อวิชา: **ผลการเรียนตอนนี้ (%) + คะแนนสะสม (จาก 100)** + แถบความคืบหน้าต่อหมวด — คำนวณสดจาก `Score`
- ประกาศล่าสุด: `Announcement(course__in=…, is_published=True)` order by `-published_at`

### รายวิชาของฉัน (5.3 / 5.4)
- ผู้สอน: `Course(teacher=me)` จัดกลุ่มตามปี / ภาค (แยกจาก `course_id`) + จำนวนผู้เรียน/หน่วยการเรียน + `join_code` + ป้ายยังไม่เผยแพร่/ปิดแล้ว
- ผู้เรียน: ช่องกรอกรหัสเข้าร่วม + `Enrollment(student=me)`

### สมุดคะแนน (5.9)
- แถว = `Enrollment(course=X, status=active)`
- **คอลัมน์ = `GradingCategory`** (หัวคอลัมน์แสดงน้ำหนัก + คะแนนเต็มของหมวด) ; ค่า = คะแนนรวมของหมวดจาก `GradeItem` ย่อย ; ไอคอนนาฬิกา = มีงานส่งช้าในหมวด (`Submission.is_late`)
- คอลัมน์ขวาสุด = **ผลการเรียนตอนนี้ (%) และคะแนนสะสม** (คำนวณสด)

### ประวัติการใช้งาน (5.13)
- `AuditLog` กรองช่วงวันที่ / `content_type` / `action` ; ทำแทนผู้สอน = `actor.role=admin` บนวิชาที่ `teacher ≠ actor` → แสดงหมายเหตุใต้ชื่อ ; จำลองมุมมอง → "ไม่มีการเปลี่ยนข้อมูล"

---

## 5. Invariant ที่บังคับใน application layer

1. ไม่มีการสมัครเอง — สร้างบัญชีได้เฉพาะผู้ดูแลระบบ
2. บัญชี `is_active=False` → ปฏิเสธทุกคำร้องขอทันที
3. รหัสวิชาไม่ซ้ำภายในภาคการศึกษาเดียวกัน (PK `course_id`) ; เปลี่ยน `Course.teacher` ได้เฉพาะ admin และต้องเป็นบัญชี `role=teacher`
4. วิชาที่ `is_closed` → ผู้เรียนอ่านอย่างเดียว ; เข้าร่วมด้วยรหัสไม่ได้
5. `GradingCategory.weight_percent` รวม ≠ 100 → เตือน (ไม่บล็อก)
6. Quiz ที่มี `QuizAttempt` → แก้ได้เฉพาะส่วนที่ไม่กระทบผลเดิม ; และลบไม่ได้ (v2.26)
7. Assignment ที่เผยแพร่อยู่ หรือมีคนส่งแล้ว → ลบไม่ได้ (v2.25)
8. `QuizAttempt` — ปฏิเสธการบันทึกคำตอบเมื่อ `now() > due_at`
9. `Submission` — ส่งใหม่ได้เฉพาะก่อน `graded` ; เลย `due_at`: `closed_after_due` ปฏิเสธ, `accept_late` รับและ `is_late=True` (งถ2) ; มี `graded` แล้ว → แก้ `Assignment.max_score` ไม่ได้ (งธ1)
10. `Score` ห้ามเกิน `max_score` ; sync ไม่ทับ `adjusted_score`
11. คำถามปรนัยต้องมีคำตอบที่ถูกก่อนบันทึก
12. จำลองมุมมอง = อ่านอย่างเดียว ; ห้ามจำลองผู้ดูแลระบบ/บัญชีที่ถูกระงับ

---

## 6. สิ่งที่ยังไม่ตัดสิน / ตัดสินตอน implement

- **ข้อจำกัดชนิด/ขนาดไฟล์ระดับระบบ** — รูปประจำตัวตัดสินแล้ว = JPG / PNG / WebP ≤ 2 MB (`database.md` §11 v2.3) ; ไฟล์เนื้อหา/งานที่ส่ง ตัดสินตอนก้อน 4/6 (รายงานระบุว่ามีการตรวจ แต่ไม่ระบุค่า) ; ผู้ให้บริการเก็บไฟล์ตัดสินแล้ว = Backblaze B2 เบื้องต้น (`database.md` §11 v2.2)
- ~~finalize attempt ที่ค้างเกินเวลา: lazy vs scheduled job~~ → ตัดสินแล้ว = **lazy เท่านั้น** (`database.md` §11 v2.2)
- retention ของ `AuditLog` และ `token_blacklist`
- composite index จริง (ดู `database.md` §11 ท้าย)

---

## 7. เช็กลิสต์ก่อนตอบคำถามเกี่ยวกับ schema นี้

- [ ] อ่าน `CLAUDE.md` (บริบท + tech stack)
- [ ] อ่านไฟล์นี้ (§0–§3 อย่างน้อย)
- [ ] เปิด `database.md` เมื่อต้องการ field/type/constraint ที่แน่นอน
- [ ] ถ้าสงสัยว่าขัดกับรายงาน → **ยึดรายงานบทที่ 3–4**
- [ ] จำ: 21 ตาราง (20 ตามรายงาน + `QuestionMedia`), ไม่มี soft delete, 1 วิชา 1 ผู้สอน, ไม่มีสมัครเอง, คะแนนรวมคำนวณสด
- [ ] permission = ต่อวิชา (`Course.teacher` + `Enrollment`) ไม่ใช่แค่ `User.role`
