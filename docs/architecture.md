# สถาปัตยกรรมของระบบ — โค้ดแต่ละส่วนทำงานร่วมกันอย่างไร

> เขียนให้ **ผู้พัฒนาอ่านเพื่อเข้าใจภาพรวม** (และใช้ประกอบรายงานบทการพัฒนาระบบ) — อธิบาย "ใครเรียกใคร" ไม่ได้ลงรายละเอียดทุกไฟล์
> รายละเอียดรายไฟล์อยู่ใน [`PROJECT_STRUCTURE.md`](../PROJECT_STRUCTURE.md) ; รูปแบบ API อยู่ใน [`api.md`](api.md) ; ตารางฐานข้อมูลอยู่ใน [`database.md`](database.md)
> สถานะ ณ 2026-11-22 (หลังก้อน 4) — **ก้อนใหม่ที่เพิ่ม app / ชั้นใหม่ ให้อัปเดตไฟล์นี้ใน PR เดียวกัน**
> แผนภาพเขียนด้วย Mermaid — เปิดบน GitHub หรือ VS Code (ส่วนขยาย Markdown Preview Mermaid) จะเห็นเป็นรูป

---

## 1. ภาพใหญ่ — 3 ชิ้นที่คุยกัน

ระบบแบ่งเป็น **หน้าเว็บ (frontend)** ที่ทำงานในเบราว์เซอร์ กับ **หลังบ้าน (backend)** ที่ทำงานบนเซิร์ฟเวอร์ คุยกันด้วย **REST API** (ส่ง JSON ไป-กลับ) ; ข้อมูลอยู่ใน **PostgreSQL** และไฟล์อยู่ใน **ที่เก็บไฟล์**

```mermaid
flowchart LR
    U([ผู้ใช้<br/>เบราว์เซอร์]) --> FE["Frontend<br/>React + TypeScript<br/>(frontend/src)"]
    FE -- "fetch /api/v1/...<br/>JSON + access token" --> BE["Backend<br/>Django + DRF<br/>(backend/)"]
    BE -- "SQL ผ่าน Django ORM" --> DB[(PostgreSQL)]
    BE -- "เก็บ / สร้างลิงก์ไฟล์<br/>(Django storage)" --> ST[(ที่เก็บไฟล์<br/>ตอนนี้: backend/media<br/>ตอน deploy: Backblaze B2)]
    FE -. "เปิด / ดาวน์โหลดไฟล์<br/>ด้วยลิงก์ชั่วคราว" .-> ST
```

**ทำไมเบราว์เซอร์เห็นเป็นเว็บเดียวกัน (origin เดียว)**
- ตอนพัฒนา: เปิด `http://localhost:5180` (Vite) → คำขอที่ขึ้นต้น `/api` และ `/media` ถูก **proxy ของ Vite** (`frontend/vite.config.ts`) ส่งต่อไป Django ที่พอร์ต 8008
- ตอน deploy: Django ส่งหน้าเว็บที่ build แล้วเอง (service เดียวบน Render — ขั้น D.2 ข):
  - ไฟล์ที่ build แล้ว (`/assets/…`, `/favicon.svg`) → **whitenoise** ส่งก่อนถึง Django (`settings.WHITENOISE_ROOT`) ; ไฟล์ใน `/assets/` ชื่อมีรหัสเนื้อหา → ให้เบราว์เซอร์เก็บได้นาน
  - ที่อยู่ของหน้าเว็บ (`/`, `/courses/204111-1-2569` …) → `common/frontend.py` ตอบ `index.html` (no-cache) แล้ว React เลือกหน้าเอง — เส้นทางนี้อยู่ท้ายสุดใน `config/urls.py` และไม่รับ `api/`, `admin/`, `static/`, `media/`, `assets/` หรือที่อยู่ที่มีจุด (ชื่อไฟล์ที่ไม่มีต้องได้ 404 จริง ไม่ใช่ HTML)
- ผลคือ cookie ของ refresh token ทำงานปกติ และไม่ต้องตั้ง CORS

**ที่เก็บไฟล์เลือกจากการตั้งค่าอย่างเดียว (ขั้น D.2 ค)** — `settings.py` ตั้ง `B2_BUCKET_NAME` = เก็บบน Backblaze B2 (bucket Private, ลิงก์ชั่วคราวมีลายเซ็นอายุ 1 ชั่วโมง ผ่าน `django-storages` แบบ S3) ; ไม่ตั้ง = เก็บใน `backend/media/` ; โค้ดทุกจุดเก็บ / อ่าน / ลบไฟล์ผ่าน `FileField` + `storage` ของ Django จึงไม่ต้องแก้ ; เว็บจริงที่ลืมตั้ง B2 → `manage.py check --deploy` เตือน (`common/checks.py`)

---

## 2. Backend — ชั้นต่าง ๆ ของ 1 คำขอ

ทุก app ใน backend เขียนแบบเดียวกัน: คำขอเข้ามา → หาเส้นทาง → ตรวจตัวตน → ตรวจสิทธิ์ต่อรายวิชา → ทำงาน → ตอบ JSON

```mermaid
flowchart TB
    R["คำขอ HTTP<br/>เช่น POST /api/v1/courses/7/modules/"] --> URL["config/urls.py<br/>→ urls.py ของ app"]
    URL --> AUTH["accounts/authentication.py<br/>ตรวจ access token + ลายนิ้วมือรหัสผ่าน (pwd)"]
    AUTH --> V["views.py ของ app<br/>รับคำขอ / เปิด transaction / ตอบกลับ"]
    V --> ACC["access.py<br/>ตรวจสิทธิ์ต่อรายวิชา<br/>(ไม่มีสิทธิ์ = 404)"]
    V --> SER["serializers.py<br/>ตรวจรูปแบบข้อมูลเข้า / จัดรูปข้อมูลออก"]
    V --> SVC["services.py<br/>business logic (กติกาของระบบ)"]
    SVC --> M["models.py<br/>ตาราง + constraint ในฐานข้อมูล"]
    SVC --> AUD["audit/services.py<br/>log_action() — จดประวัติ"]
    V -. "error ทุกชนิด" .-> EXC["common/exceptions.py<br/>→ {code, detail, fields}"]
```

| ชั้น | ไฟล์ | หน้าที่ | ตัวอย่าง |
|---|---|---|---|
| เส้นทาง | `config/urls.py` + `<app>/urls.py` | จับคู่ที่อยู่ → view | `/api/v1/courses/<id>/modules/` → `content.views.ModuleListView` |
| ตรวจตัวตน | `accounts/authentication.py` | อ่าน access token, ปฏิเสธบัตรที่ออกก่อนเปลี่ยนรหัสผ่าน | ตั้งเป็นค่าเริ่มต้นใน `settings.REST_FRAMEWORK` ใช้กับทุก API |
| view | `<app>/views.py` | รับคำขอ, เรียกชั้นอื่น, เปิด `transaction.atomic()`, ตอบ | `ContentFileUploadView.post()` |
| สิทธิ์ | `academics/access.py`, `content/access.py`, `accounts/permissions.py` | ตรวจว่าผู้ใช้ทำกับรายวิชานี้ได้ไหม | `get_managed_course()`, `get_course_for_content(write=True)`, `IsAdminRole` |
| ตรวจข้อมูล | `<app>/serializers.py` | ตรวจช่องที่ส่งมา + แปลงข้อมูลเป็น JSON | `ModuleWriteSerializer`, `StudentModuleSerializer` |
| กติกา | `<app>/services.py` | งานจริงของระบบ (เพิ่ม / ถอน / เลื่อน / เก็บไฟล์) | `enrollment.services.add_students()`, `content.services.move()` |
| ข้อมูล | `<app>/models.py` | ตาราง + constraint ที่ฐานข้อมูลบังคับเอง | `Course`, `Enrollment`, `Content` |
| ประวัติ | `audit/services.py` | `log_action()` จุดเดียว — ปิดรหัสผ่านเป็น `***` เสมอ | ลบเนื้อหา → จด `delete` |
| ของกลาง | `common/` | error กลาง (`ApiError`), แบ่งหน้า 20, `/api/health/`, เวลาสร้าง/แก้ (`TimeStampedModel`) | `raise ApiError("course_closed")` |

### app ใน backend และหน้าที่

| app | ตาราง | งาน | ก้อน |
|---|---|---|---|
| `accounts` | `User` | login / token / ข้อมูลส่วนตัว / รูปประจำตัว / จัดการบัญชี / นำเข้า CSV / ลบบัญชีที่ยังไม่มีข้อมูลผูก (`user_deletion.py`) / เปลี่ยนรหัสซึ่งเป็น PK (`user_ids.py`) / ล็อกบทบาท (`role_lock.py`) | 1–2, 5.9 ก, 5.12 |
| `audit` | `AuditLog` | จดประวัติการเปลี่ยนแปลง (หน้าดูประวัติทำในก้อน 9) | 2 |
| `academics` | `Course` | รายวิชา / สถานะ / รหัสเข้าร่วม / หน้าของผู้ดูแลระบบ + **ตัวตรวจสิทธิ์ต่อรายวิชา** (`access.py`) + รูปแบบและการเปลี่ยน `course_id` ซึ่งเป็น PK (`course_ids.py`) | 3 |
| `enrollment` | `Enrollment` | รายชื่อผู้เรียน / เพิ่ม / ถอน / เข้าร่วมด้วยรหัส | 3 |
| `content` | `Module`, `Content` | หน่วยการเรียน (บท) / เนื้อหา 6 ชนิด / ตรวจและเก็บไฟล์ / ลิงก์ชั่วคราว | 4 |
| `assessments` | `Quiz`, `Question`, `QuestionMedia`, `Choice`, `MatchingPair`, `QuizAttempt`, `Answer` | แบบทดสอบ 5 ชนิดคำถาม / สื่อในโจทย์ / การทำแบบจับเวลา / คำตอบ (ขั้น 5.2 = ตาราง ; 5.3 = API ผู้สอน `access` → `services` / `question_services` → `serializers` → `views` / `question_views` แบบเดียวกับ `content` ; 5.4 = API ผู้เรียน `student_views` → `access` → `attempt_services` (+ `grading` ตรวจคะแนนตอนส่ง / หมดเวลา) → `student_serializers` (ฉบับไม่มีเฉลย) — `GET quizzes/` สลับฉบับตามบทบาทแบบหน้าบทเรียน ; 5.5 = หน้าจอผู้สอน `pages/courses/quizzes/` ; 5.7 ข = ผลการทำของผู้สอน `result_views` → `access` → `result_services` → `result_serializers` (ฉบับมีเฉลย) — `GET attempts/{id}/` สลับฉบับตามบทบาท ; หน้าจอ `pages/courses/quizResults/`) — ใช้ตัวตรวจไฟล์และตัวตั้งชื่อไฟล์ของ `content` | 5 |
| `assignments` | `Assignment`, `AssignmentAttachment`, `Submission`, `SubmissionFile` | งานที่มอบหมาย / ไฟล์โจทย์ / การส่งงาน / ไฟล์ที่ส่ง (ตาราง 6.2 + API ผู้สอน 6.3 + หน้าจอผู้สอน 6.4 + API ผู้เรียนส่งงาน 6.5 ก — `student_*.py` + หน้าจอผู้เรียน 6.5 ข `pages/courses/studentAssignments/` — `GET assignments/` สลับฉบับตามบทบาท + API ตรวจงาน 6.6 ก — `grading_*.py` + หน้าตรวจ 6.6 ข `pages/courses/grading/` — แท็บย่อยของหน้างาน) — ใช้ตัวตรวจ / เก็บไฟล์ของ `content` | 6 |
| `common` | (ไม่มี model) — migration สร้างตาราง `django_cache` | ของที่ทุก app ใช้ร่วม ; เปลี่ยน PK ที่เป็นรหัสจริง (`primary_keys.py`) ; ตาราง cache เก็บตัวนับจำกัดความถี่ (รหัสเข้าร่วม / รหัสผ่าน) ให้ไม่หายตอน Render restart (งช1 — ขั้น D.2 ก) | 0, D |
| `config` | (ไม่มี) | ตั้งค่า Django + รวมเส้นทาง ; ค่าเว็บจริง (บังคับ HTTPS เมื่อ `DJANGO_HTTPS` — ค่าเริ่มต้นเปิดเมื่อ DEBUG ปิด) | 0, D |

**app ต่อกันอย่างไร:** `content` และ `enrollment` เรียก `academics.access` เพื่อหารายวิชาและตรวจสิทธิ์ ; ทุก app เรียก `audit.services.log_action()` และใช้ `common.exceptions.ApiError` ; ไม่มี app ไหนเรียก view ของ app อื่น

### ตารางที่ทำแล้ว (17 จาก 21)

```mermaid
erDiagram
    User ||--o{ Course : "สอน (teacher)"
    User ||--o{ Enrollment : "เรียน (student)"
    Course ||--o{ Enrollment : "มีผู้เรียน"
    Course ||--o{ Module : "มีหน่วย"
    Module ||--o{ Content : "มีเนื้อหา"
    Course ||--o{ Quiz : "มีแบบทดสอบ"
    Module |o--o{ Quiz : "แสดงท้ายบท"
    Quiz ||--o{ Question : "มีคำถาม"
    Question ||--o{ QuestionMedia : "สื่อในโจทย์"
    Question ||--o{ Choice : "ตัวเลือก"
    Question ||--o{ MatchingPair : "คู่"
    Quiz ||--o{ QuizAttempt : "การทำ"
    User ||--o{ QuizAttempt : "ผู้เรียน (student)"
    QuizAttempt ||--o{ Answer : "คำตอบ"
    Question ||--o{ Answer : "ของข้อ"
    Course ||--o{ Assignment : "มีงาน"
    Module |o--o{ Assignment : "เกี่ยวกับบท"
    Assignment ||--o{ AssignmentAttachment : "ไฟล์โจทย์"
    Assignment ||--o{ Submission : "การส่ง"
    User ||--o{ Submission : "ผู้เรียน (student)"
    Submission ||--o{ SubmissionFile : "ไฟล์ที่ส่ง"
    User ||--o{ AuditLog : "ผู้กระทำ (actor)"
```

`AuditLog` ชี้ไปสิ่งที่ถูกกระทำได้ทุกตาราง (Django `content_type` + `object_id`) ; ตารางที่เหลือ (คะแนน / ประกาศ) ดู [`database-erd.md`](database-erd.md)

---

## 3. Frontend — ชั้นต่าง ๆ ของหน้าเว็บ

```mermaid
flowchart TB
    MAIN["main.tsx<br/>จุดเริ่ม วาดแอปลง #root"] --> ROOT["Root.tsx"]
    ROOT --> QC["QueryClientProvider<br/>(TanStack Query — แคชข้อมูลจาก API)"]
    QC --> AP["auth/AuthProvider.tsx<br/>'สมอง' การเข้าสู่ระบบ"]
    AP --> RT["router.tsx<br/>ที่อยู่ → หน้า"]
    RT --> G["auth/guards.tsx<br/>RequireAuth (ยามหน้าประตู)"]
    G --> SHELL["components/layout/AppShell.tsx<br/>sidebar + เมนูมือถือ (navigation.ts)"]
    SHELL --> PG["pages/...<br/>หน้าจอแต่ละหน้า"]
    PG --> UI["components/ui<br/>Button, Dialog, TextField, ..."]
    PG --> T["i18n/locales/th.ts<br/>ข้อความทุกตัว ผ่าน t('รหัส')"]
    PG --> API["api/*.ts<br/>ฟังก์ชันเรียก API แยกตามเรื่อง"]
    API --> CL["api/client.ts — apiFetch()<br/>api/upload.ts — ส่งไฟล์ (XHR)"]
    CL --> SS["auth/session.ts<br/>เก็บ access token + แลกบัตรใหม่"]
    CL -- "/api/v1/..." --> BE[(Backend)]
```

| ชั้น | ไฟล์ / โฟลเดอร์ | หน้าที่ |
|---|---|---|
| โครงนอก | `main.tsx`, `Root.tsx` | ครอบทั้งแอปด้วยแคชข้อมูล + ระบบ login + router |
| ที่อยู่ | `router.tsx`, `pages/courses/CourseRoutes.tsx` | ที่อยู่ → หน้า ; `/courses` สลับหน้าตามบทบาท (ผู้สอน / ผู้เรียน / ผู้ดูแลระบบ) ; หน้าส่วนใหญ่**โหลดแยกไฟล์**ด้วย `lazyPage()` (`lib/lazyPage.ts` — ขั้น D.2 ช): ระหว่างโหลด `Suspense` แสดง `PageLoading` ; ไฟล์หน้าเก่าหายหลัง deploy → โหลดหน้าใหม่ 1 ครั้ง แล้วจึง `RouteError` กล่อง "เว็บมีรุ่นใหม่" |
| ยาม | `auth/guards.tsx` | ยังไม่ login → หน้าเข้าสู่ระบบ ; บทบาทไม่ตรง → หน้าแรก (**แค่ซ่อนหน้า สิทธิ์จริงตรวจที่ backend**) |
| โครงหน้าจอ | `components/layout/` | sidebar (จอใหญ่) / เมนูลิ้นชัก (มือถือ) ; รายการเมนูใน `navigation.ts` |
| หน้าจอ | `pages/` | `LoginPage`, `HomePage`, `profile/`, `admin/users/`, `courses/` (+ `content/`, `lesson/`, `settings/`, `quizzes/` — หน้าแบบทดสอบอยู่นอกหน้ารายวิชา `/courses/:id/quizzes/:quizId` มีแท็บย่อยของตัวเอง (คำถาม / ตั้งค่า) ส่งข้อมูลผ่าน `useQuizPage()` แบบ `useCoursePage()` ; ตัวแก้คำถามแยกส่วนคำนวณไว้ใน `questionForm.ts` แบบ `quizSettingsForm.ts`) |
| ชิ้นส่วนกลาง | `components/ui/`, `components/brand/` | ปุ่ม / ช่องกรอก / หน้าต่าง / ป้าย / Markdown — หน้าจอใหม่ต้องใช้ของในนี้ก่อน |
| เรียก API | `api/*.ts` | 1 ไฟล์ต่อเรื่อง (`courses.ts`, `enrollments.ts`, `content.ts`, `adminUsers.ts`, `auth.ts`) — ชนิดข้อมูล TypeScript ใช้ชื่อ snake_case ตรงกับ JSON |
| ตัวส่งคำขอ | `api/client.ts`, `api/upload.ts` | ต่อ `/api/v1`, แนบ token, ได้ 401 → แลกบัตรแล้วส่งซ้ำ, แปลง error เป็น `ApiError` |
| token | `auth/session.ts` | access token อยู่ในหน่วยความจำ ; แลกบัตรครั้งเดียวต่อรอบ (ล็อกข้ามแท็บด้วย Web Locks) |
| ข้อความ | `i18n/locales/th.ts`, `api/errors.ts` | ข้อความไทยทั้งหมด ; `errorMessage(code)` แปลงรหัส error เป็นข้อความ |
| ตัวช่วย | `lib/` | วันที่ พ.ศ. (`datetime.ts`), ภาคเรียน (`terms.ts`), กันออกจากหน้า (`useLeaveGuard.ts`), ค่าที่จำ (`useStoredState.ts`), อ่านไฟล์รายชื่อ (`rosterFile.ts`) |

**การแคชข้อมูล (TanStack Query):** หน้าจอดึงข้อมูลด้วย `useQuery({ queryKey, queryFn })` — ข้อมูลถูกจำไว้ตามชื่อ (`queryKey`) ; หลังแก้ข้อมูล หน้าจอสั่ง "ล้างแคช" ให้ดึงใหม่ ชื่อและฟังก์ชันล้างแคชของหน้ารายวิชาอยู่ใน `pages/courses/courseCache.ts` ที่เดียว (เช่น `modulesKey()`, `refreshModules()`)

---

## 4. ตัวอย่างเดินทางครบวง — ผู้สอนอัปโหลดไฟล์เข้าหน่วยการเรียน

ตัวอย่างนี้ผ่านเกือบทุกชั้นของระบบ:

```mermaid
sequenceDiagram
    actor T as ผู้สอน
    participant D as UploadFilesDialog.tsx<br/>+ useUploadQueue.ts
    participant R as fileRules.ts
    participant UP as api/upload.ts
    participant V as content/views.py<br/>ContentFileUploadView
    participant A as content/access.py
    participant S as content/services.py
    participant FT as content/file_types.py
    participant ST as ที่เก็บไฟล์
    participant DB as PostgreSQL

    T->>D: ลากไฟล์มาวาง
    D->>R: ตรวจนามสกุล / ขนาดในหน้าเว็บก่อน
    R-->>D: ผ่าน → เข้าคิว
    D->>UP: uploadContentFile() → uploadWithProgress()<br/>POST …/modules/{id}/contents/file/
    UP->>V: ส่งไฟล์ + access token (แถบความคืบหน้า)
    V->>A: get_course_for_content(write=True, lock=False)<br/>เจ้าของวิชา? วิชาปิดไหม?
    V->>S: store_upload()
    S->>FT: ตรวจเนื้อไฟล์จริง (magic bytes) + ขนาด
    S->>ST: เก็บไฟล์ชื่อสุ่ม content/<วิชา>/<uuid>.<นามสกุล>
    V->>DB: transaction + ล็อกแถววิชา → ตรวจสิทธิ์ซ้ำ → create_file()
    alt บันทึกแถวไม่สำเร็จ
        S->>ST: remove_files_on_failure() ลบไฟล์ทิ้ง
    end
    V-->>UP: 201 + ข้อมูลเนื้อหาใหม่ (JSON)
    UP-->>D: สำเร็จ → ไฟล์ถัดไปในคิว
    D->>D: refreshModules() → ContentTab ดึงรายการใหม่
```

จุดที่ควรสังเกต:
1. **ตรวจ 2 ฝั่ง** — หน้าเว็บตรวจก่อนเพื่อให้ผู้ใช้รู้เร็ว (`fileRules.ts`) แต่ backend ตรวจซ้ำเสมอและเข้มกว่า (ดูเนื้อไฟล์จริง) เพราะห้ามเชื่อ client
2. **ไม่ถือล็อกระหว่างเก็บไฟล์** — ไฟล์ใหญ่ใช้เวลานาน ถ้าล็อกวิชาไว้ คนอื่นในวิชาเดียวกันจะรอ ; จึงตรวจสิทธิ์แบบไม่ล็อก → เก็บไฟล์ → ล็อกสั้น ๆ ตรวจซ้ำแล้วบันทึก
   - **ล็อกเฉพาะแถวที่ต้องใช้** — query ที่มี join ต้องเขียน `select_for_update(of=("self",))` ; join มาโดยไม่รู้ตัวได้ถ้า `Meta.ordering` เรียงด้วย FK (เช่น `QuizAttempt`, `Submission`) แล้วคำขอจะล็อกแถวแม่ที่คนอื่นใช้ร่วมกันไปด้วย จนรอกันเป็นวง (deadlock) และบางคำขอได้ 500 — ตรวจด้วย `common/tests/test_row_locks.py`
   - **บทบาทของผู้ใช้** — จุดที่ผูกคนเข้ากับวิชา (เพิ่มผู้เรียน / เข้าร่วมด้วยรหัส / ตั้งผู้สอน) ล็อกแถว `User` แล้วตรวจบทบาทซ้ำ เพราะผู้ดูแลระบบอาจกำลังเปลี่ยนบทบาทคนนั้นพร้อมกัน (`accounts/role_lock.py`)
3. **ไฟล์กับแถวต้องไปด้วยกัน** — เก็บไฟล์ได้แต่บันทึกแถวไม่ได้ → ลบไฟล์ ; ลบแถว → ลบไฟล์ตาม (`content/signals.py`)

ผู้เรียนเปิดดูเนื้อหาเดียวกัน: `StudentCoursePage` → `lesson/LessonModules.tsx` → `GET …/modules/` (ที่อยู่เดียวกับผู้สอน แต่ backend ตอบด้วย `StudentModuleSerializer` เฉพาะที่เผยแพร่) → `lesson/ContentView.tsx` แสดงตามชนิด → ลิงก์ไฟล์หมดอายุ (~1 ชั่วโมง) → `useFreshLinks.ts` ขอรายการใหม่

---

## 5. การเข้าสู่ระบบและบัตรผ่าน (token)

```mermaid
sequenceDiagram
    participant P as หน้าเว็บ
    participant S as auth/session.ts
    participant B as backend /api/v1/auth/

    P->>B: POST login/ (อีเมลหรือรหัส + รหัสผ่าน)
    B-->>P: access token (15 นาที) ใน JSON<br/>+ refresh token (7 วัน) ใน httpOnly cookie
    P->>S: เก็บ access token ในหน่วยความจำ
    P->>B: คำขออื่น ๆ + Authorization: Bearer <access>
    B-->>P: 401 (access หมดอายุ)
    P->>S: refreshSession() (ทีละแท็บ — Web Locks)
    S->>B: POST refresh/ (ส่ง cookie อัตโนมัติ)
    B-->>S: access ใหม่ + refresh ใบใหม่ (ใบเดิมขึ้นบัญชีดำ — ใช้ได้ครั้งเดียว)
    S-->>P: ส่งคำขอเดิมซ้ำ
    Note over P,B: แลกไม่ได้ → AuthProvider พาไปหน้าเข้าสู่ระบบ "หมดเวลาการใช้งาน"
```

- **ทำไม access อยู่ในหน่วยความจำ ไม่อยู่ใน localStorage:** สคริปต์แปลกปลอมอ่าน localStorage ได้ ; refresh อยู่ใน httpOnly cookie ซึ่ง JavaScript อ่านไม่ได้
- **เปลี่ยนรหัสผ่าน / ถูกรีเซ็ตรหัส** → บัตรมีลายนิ้วมือรหัสผ่าน (`pwd`) ที่ไม่ตรงแล้ว → อุปกรณ์อื่นหลุดทันที (`accounts/authentication.py`, `accounts/tokens.py`)
- **ออกจากระบบแท็บหนึ่ง** → `BroadcastChannel` บอกแท็บอื่นให้ออกด้วย + ล้างแคชข้อมูล

---

## 6. error เดินทางอย่างไร

```mermaid
flowchart LR
    A["backend<br/>raise ApiError('course_closed')"] --> B["common/exceptions.py<br/>→ 409 {code: 'course_closed', detail: '...'}"]
    B --> C["api/client.ts<br/>โยน ApiError(code, fields)"]
    C --> D["หน้าจอ<br/>errorMessage(error.code)"]
    D --> E["th.ts กลุ่ม errors<br/>'รายวิชานี้ปิดแล้ว แก้ไขไม่ได้'"]
```

- `detail` เป็นภาษาอังกฤษสำหรับนักพัฒนา **ห้ามแสดงให้ผู้ใช้**
- ช่องกรอกผิดได้ `fields: {name: ['required']}` → `fieldErrorMessage()` แสดงใต้ช่อง
- **รหัสใหม่ต้องเพิ่ม 3 ที่**: backend (`ApiError`) + `th.ts` + ตารางใน `docs/api.md`

---

## 7. ถ้าจะแก้เรื่องนี้ ต้องไปที่ไหน

| อยากแก้ | backend | frontend |
|---|---|---|
| เพิ่ม API ใหม่ | `<app>/urls.py` → `views.py` → `serializers.py` / `services.py` + test ใน `<app>/tests/` | ฟังก์ชันใน `api/<เรื่อง>.ts` + ชนิดข้อมูล |
| เพิ่ม / แก้ตาราง | `<app>/models.py` → `uv run python manage.py makemigrations` + `admin.py` (ดูอย่างเดียว) | ชนิดข้อมูลใน `api/*.ts` |
| สิทธิ์ใครทำอะไรได้ | `academics/access.py`, `content/access.py` | ซ่อนปุ่ม/เมนูให้ตรง (`navigation.ts`, `guards.tsx`) — แต่ backend ต้องตรวจเสมอ |
| เพิ่มหน้าใหม่ | — | `pages/...` + `router.tsx` (ใช้ `lazyPage(() => import(...))` แบบหน้าอื่น ; สลับตามบทบาทใน `pages/courses/CourseRoutes.tsx`) + เมนูใน `navigation.ts` + ข้อความ `th.ts` + **แถวใน [`page-map.md`](page-map.md)** (`pageMap.test.ts` แดงถ้าลืม) |
| แก้หน้าที่มีอยู่ | ดู [`page-map.md`](page-map.md) — แต่ละหน้าใช้โฟลเดอร์ / API / app ไหน | 〃 |
| ข้อความบนจอ | — | `i18n/locales/th.ts` เท่านั้น |
| สี / ฟอนต์ / มุมโค้ง | — | `index.css` (`@theme`) — ห้ามใส่ hex ในหน้าจอ |
| ชิ้นส่วนหน้าจอกลาง | — | `components/ui/` + ตัวอย่างใน `/dev/components` |
| เมนูด้านข้าง / เมนูมือถือ | — | `components/layout/navigation.ts` (รายการเมนู + บทบาทที่เห็น), `AppShell.tsx`, `NavMenu.tsx`, `MobileDrawer.tsx` |
| ตัวโหลดระหว่างเปิดหน้า / กล่อง "เว็บมีรุ่นใหม่" | — | `components/layout/PageLoading.tsx`, `RouteError.tsx`, `lib/lazyPage.ts` |
| เรียก API / แลกบัตร / ส่งไฟล์ | — | `api/client.ts` (`apiFetch`), `api/upload.ts` (XHR — ความคืบหน้า / ยกเลิก) |
| รหัส error ใหม่ | `ApiError` ที่จุดที่ส่ง + ตารางใน [`api.md`](api.md) | หมวด `errors` ใน `th.ts` (แปลผ่าน `api/errors.ts`) — **แก้ครบ 3 ที่** |
| วันที่ / เวลา (พ.ศ.) | เก็บ UTC | `lib/datetime.ts` (`formatDateTime`) ; ช่องกรอก `components/ui/DateTimeField.tsx` |
| แคช / ถามก่อนออกจากหน้า | — | `pages/courses/courseCache.ts` (ชื่อแคชที่เดียว) ; `lib/useLeaveGuard.ts` |
| ชนิด / ขนาดไฟล์เนื้อหา | `content/file_types.py` + เพดานใน `config/settings.py` | **`pages/courses/content/fileRules.ts` ต้องแก้คู่กัน** |
| ชนิด / จำนวนไฟล์โจทย์ของงาน | `assignments/file_types.py` (ต่อยอดจากตารางของเนื้อหา) | `pages/courses/assignments/assignmentFileRules.ts` + ข้อความใน `th.ts` (`assignments.fileRules`, `assignment_file_type_not_allowed`, `assignment_attachment_limit`) |
| ชนิดไฟล์ประกอบโจทย์แบบทดสอบ | ใช้ตารางของเนื้อหา `content/file_types.py` (ผ่าน `assessments/question_services.py`) | **`pages/courses/quizzes/quizFileRules.ts` ต้องตรงกัน** |
| รูปแบบรหัสรายวิชา `รหัสวิชา-ภาค-ปี` | `academics/course_ids.py` | **`lib/courseId.ts` (`parseCourseId`) ต้องแก้คู่กัน** |
| กติกาลิงก์ YouTube | `content/youtube.py` | **`youtubeVideoId()` ใน `content/contentLabels.ts` ต้องแก้คู่กัน** |
| จดประวัติ | เรียก `log_action()` ใน `services.py` / `views.py` ภายใน transaction | — |
| ตั้งค่าระบบ / ที่เก็บไฟล์ | `config/settings.py` + `.env` | `vite.config.ts` (พอร์ต / proxy) |

---

## 8. ระบบทดสอบ

| ฝั่ง | เครื่องมือ | อยู่ที่ | รันด้วย |
|---|---|---|---|
| backend | pytest (บน PostgreSQL จริง) | `backend/<app>/tests/test_*.py` | `uv run pytest` |
| frontend | vitest + Testing Library | ไฟล์ `*.test.ts(x)` ข้างไฟล์ที่ทดสอบ | `pnpm test` |
| ทั้งระบบ | ทดสอบใน Chrome (สคริปต์เก็บนอก repo) | — | ทำท้ายทุกขั้นที่มีหน้าจอ |

CI รัน backend + frontend ทุก PR ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)) — วิธีรันในเครื่องดู [`WORKFLOW_GUIDE.md`](../WORKFLOW_GUIDE.md)
