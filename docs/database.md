# เอกสารออกแบบฐานข้อมูล — LMS (Mangosteen Campus)

> สถานะ: **v2.3 — ปรับให้ตรงกับรายงานบทที่ 1–5** (`document_660510730.docx` — ใช้แทนฉบับเดิม `บทที่_1_2_3_4_5 - ปรับปรุง - หลัง feedback - หลังเพิ่มสารบัญ.docx` ตั้งแต่ 2026-11-29 ; บทที่ 4 เหมือนเดิมทุก field จึงไม่ต้องปรับสเปก)
> อัปเดตล่าสุด: 2026-10-10
>
> **v1.1–v1.3** (2026-09-09) = ออกแบบรอบแรก 25 ตาราง (ลบสำเนาแล้ว — สรุปสิ่งที่เปลี่ยนอยู่ใน §11)
> **v2.14** (2026-12-13) = สถานะการทำแบบทดสอบไม่มี `graded` — ตรวจเสร็จดูจาก `graded_at` (§11 v2.14)
> **v2.3** (2026-10-10) = กฎบัญชี/การเข้าสู่ระบบ/รูปประจำตัวสำหรับก้อน 1 (§11 v2.3) — อีเมลเก็บตัวพิมพ์เล็ก, กฎรหัสผ่าน, รูปประจำตัว JPG/PNG/WebP ≤ 2 MB — ไม่เปลี่ยนโครงสร้างตาราง
> **v2.2** (2026-10-10) = ตัดสินผู้ให้บริการเก็บไฟล์ (Backblaze B2 — เบื้องต้น) + ปิดการทำแบบทดสอบที่หมดเวลาแบบ lazy เท่านั้น (§11 v2.2) — ไม่เปลี่ยนโครงสร้างตาราง
> **v2.1** (2026-10-04) = ตัดสินประเด็นที่รายงานไม่ระบุ (§11 v2.1) — คะแนนรวมนับเฉพาะช่องที่มีคะแนน, รหัสวิชาไม่ซ้ำในภาคเดียวกัน, ผู้ให้บริการเก็บไฟล์ยังไม่กำหนด, ฯลฯ
> **v2.0** (2026-10-04) = ยึดรายงานบทที่ 3–4 เป็นหลัก → เหลือ **20 ตาราง**: ตัด `Term`, `CourseTeacher`, `EmailVerificationToken`, `CourseGrade`, `AnnouncementRead`, `Notification` ; ตัด soft delete ; Course มีผู้สอนคนเดียว + `is_closed` ; ไม่มีการสมัครเอง ; dropdown หลายช่องว่าง ; ส่งงาน 1 ระเบียนต่อคน (แทนที่ไฟล์) ; ไม่หักคะแนนส่งช้าอัตโนมัติ ; คะแนนรวมคำนวณสดไม่เก็บ ; ดูรายการเต็มที่ §11

เอกสารนี้คือ "แผนที่" ของ data model ทั้งระบบ — **ถ้าขัดกับรายงาน ให้ยึดรายงาน** (บทที่ 4 = โครงสร้างตาราง, บทที่ 3 = กฎการทำงานจากยูสเคส)
field ปลีกย่อยปรับได้ภายหลังด้วย migration แต่ความสัมพันธ์ระหว่างตาราง (cardinality) + ชนิด PK ถือว่า freeze

**บันทึกการตัดสินใจอยู่ที่ §11 · สิ่งที่ตั้งใจไม่ทำใน MVP อยู่ที่ §13**

เอกสารชุดนี้: ไฟล์นี้ (สเปก) · [`database-erd.md`](./database-erd.md) (ERD) · [`database-fields.md`](./database-fields.md) (quick ref ราย field) · [`database-guide.md`](./database-guide.md) (ใครเขียน/ใครอ่าน/lifecycle/workflow)

---

## 1. หลักการออกแบบร่วม (ใช้กับทุก model)

| หัวข้อ | การตัดสินใจ | เหตุผล |
|---|---|---|
| Primary key | `BigAutoField` (int) ทุกตาราง — ชื่อ `id` ; Django สร้างให้เองจึงไม่เขียนใน `models.py` (ตั้งชนิดไว้ที่ `default_auto_field` ใน `apps.py` ของแต่ละ app) ; ตาราง field ใน §3 เขียนแถว `id` ไว้บนสุดให้ตรงกับรายงานบทที่ 4 (v2.9) | เรียบง่าย พอสำหรับ MVP ; รายงานเขียนชนิดเป็น Integer — `BigAutoField` คือจำนวนเต็มแบบ `bigint` (เก็บเลขได้ยาวกว่า) |
| Timestamp | ทุกตาราง inherit `TimeStampedModel` (`created_at`, `updated_at`) **ยกเว้น `AuditLog` มีเฉพาะ `created_at`** (ตารางบันทึกเหตุการณ์) | ตามรายงาน §4.2 |
| Timezone | เก็บ `datetime` เป็น UTC ใน DB, แปลงเป็น `Asia/Bangkok` ตอนแสดง — การเทียบ "ส่งช้า" ทำในเวลาไทย | มาตรฐาน Django (`USE_TZ = True`) ; รายงานแสดงตัวอย่างเป็นเวลาไทยแบบ พ.ศ. แต่ค่าจริงเป็น UTC |
| Decimal | คะแนน (`max_score`, `points`, `raw_score`, `score` ฯลฯ) = `DecimalField(max_digits=7, decimal_places=2)` ; เปอร์เซ็นต์ (`weight_percent`) = `DecimalField(max_digits=5, decimal_places=2)` | กัน float error |
| **การลบ** | **ไม่มี soft delete** ; Quiz/Assignment **ลบจริงได้เฉพาะที่ไม่เคยเผยแพร่** (`is_published=False` + ไม่มี `GradeItem` + ไม่มี attempt/submission) — เคยเผยแพร่แล้ว (โดยเฉพาะที่มีผู้เรียนทำ/ส่งแล้ว) **ลบไม่ได้ → ยกเลิกการเผยแพร่แทน** ; FK ที่เชื่อมเข้าสู่คะแนนใช้ `PROTECT` (`QuizAttempt.quiz`, `Submission.assignment`, `GradeItem.quiz/assignment/category`, `Score.grade_item`, `*.student`) | ตามรายงานตาราง 4.7 / 4.13 — กันคะแนน/หลักฐานหายจาก cascade |
| **User ไม่ลบจริง** | ปิดบัญชีด้วย `is_active=False` ("ระงับ") เท่านั้น — เปิดใช้งานกลับได้ | ตามรายงาน UC-04 / หน้าจอ 5.11 |
| การจัดลำดับ | field `order` (int) — **ไม่**ใส่ unique ; reorder เขียนค่าใหม่ทั้ง list ใน transaction เดียว | สลับลำดับง่าย |
| ชื่อในหน้า `/admin/` | กลุ่ม = ชื่อ app (`verbose_name` ใน `apps.py`) ; ตาราง = `"ชื่อ model (ชื่อตารางจริง)"` เช่น `"Course (academics_course)"` (`Meta.verbose_name` + `verbose_name_plural`) ; คอลัมน์ = ชื่อ field เช่น `"is_published"` (ยกเว้น field ที่ได้จากคลาสของ Django เช่น `password`, `last_login`) — ตรวจโดย `common/tests/test_admin_names.py` ; model ใหม่ทุกตัวต้องตั้งตามนี้ | เปิด `/admin/` คู่กับเอกสารนี้ หรือคู่กับ psql / DBeaver แล้วเทียบกันได้ทันที (ผู้ใช้เลือก 2026-11-25 — §11 v2.8) ; เป็นแค่ชื่อที่แสดง ไม่เปลี่ยนโครงตาราง |
| ภาษาของข้อมูล | **field เดียวทั้งระบบ** (ไม่แยก `_th` / `_en`) — ผู้ใช้พิมพ์ภาษาใดก็ได้ ; i18n = UI chrome เท่านั้น | |
| ข้อความยาว | field ข้อความยาวที่ผู้ใช้เขียน (`Content.body`, `Assignment.description`, `Quiz.description`, `Announcement.body`, `Module.description`, `Course.description`) เก็บเป็น **Markdown** — render ฝั่ง frontend แบบ sanitize (ไม่อนุญาต HTML ดิบ) | เหมาะกับวิชาที่มีโค้ด + กัน XSS ง่าย |
| ไฟล์ | อัปโหลด**ผ่าน backend** ไป "บริการจัดเก็บไฟล์ภายนอก" (**Backblaze B2 — เบื้องต้น เปลี่ยนได้** ; ช่วงพัฒนาเก็บในเครื่อง) ผ่าน storage abstraction ของ Django (`STORAGES` + `FileField` ; ต่อ cloud ด้วย `django-storages` — ติดตั้งตอนต่อ cloud) ; ฟิลด์ไฟล์ (`file_url`, `avatar_url`) **เก็บตำแหน่งไฟล์** เช่น `submissions/8001/even_odd.py` **ไม่เก็บลิงก์เต็ม** — ระบบสร้างลิงก์ตามผู้ให้บริการที่ตั้งค่าไว้ตอนเรียกใช้ (ไฟล์ส่วนตัวเช่นงานที่ส่ง = ลิงก์ชั่วคราวหลังตรวจสิทธิ์) ; Content = 1 ไฟล์ inline / งานที่มีหลายไฟล์ (submission, assignment attachment) แยกตาราง `*File` | เปลี่ยน cloud ได้โดยแก้แค่ตั้งค่า ไม่ต้องแก้ข้อมูล ; ใช้ `FileField` มาตรฐานของ Django |

### Abstract models

- **`TimeStampedModel`** (abstract): `created_at`, `updated_at`
- ~~`Auditable`~~ (ยกเลิก v2.4) — การบันทึก `AuditLog` ใช้ฟังก์ชัน `audit.services.log_action()` เรียกเองในจุดที่ต้องบันทึก — ดูขอบเขตที่ §10

---

## 2. Django apps (แบ่งโดเมน)

```
backend/
  accounts/       User
  academics/      Course
  content/        Module, Content
  enrollment/     Enrollment
  assessments/    Quiz, Question, QuestionMedia, Choice, MatchingPair, QuizAttempt, Answer
  assignments/    Assignment, AssignmentAttachment, Submission, SubmissionFile
  grading/        GradingCategory, GradeItem, Score
  announcements/  Announcement
  audit/          AuditLog
  common/         TimeStampedModel, utilities
```

**21 ตาราง** — 20 ตารางตามรายงานตาราง 4.2 + `QuestionMedia` (v2.12) — + ตารางระบบที่ไม่นับ: `django_content_type` (ใช้โดย `AuditLog.content_type`) และตารางของ Simple JWT `token_blacklist` (เก็บ refresh token ที่ถูกยกเลิกตอนออกจากระบบ)

---

## 3. Accounts

### `User` (custom, extends `AbstractBaseUser` + `PermissionsMixin`) — รายงานตาราง 4.3

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสประจำตัวผู้ใช้ — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `email` | Email, **unique**, required | ใช้เข้าสู่ระบบได้ — **เก็บเป็นตัวพิมพ์เล็กเสมอ** + กันซ้ำแบบไม่สนตัวพิมพ์ใหญ่/เล็ก (§11 v2.3) |
| `student_or_staff_id` | Char, **unique**, `null=True` | รหัสนักศึกษา/รหัสพนักงาน — ใช้เข้าสู่ระบบได้ ; ไม่มีรหัส = `NULL` (ไม่ใช่ข้อความว่าง — หลายคนไม่มีรหัสได้โดยไม่ชนกัน) |
| `role` | Char choices: `admin` / `teacher` / `student` | บทบาทระดับระบบ — เก็บใน token claims ด้วย |
| `first_name`, `last_name` | Char | ชื่อ-นามสกุล (ภาษาใดก็ได้) |
| `is_active` | Bool, default `True` | `False` = ถูกผู้ดูแลระบบระงับบัญชี |
| `avatar_url` | Char (ตำแหน่งไฟล์), blank | รูปประจำตัว — เก็บ**ตำแหน่งไฟล์**บนบริการจัดเก็บไฟล์ภายนอก (ดู §1 แถว "ไฟล์") ; รับ **JPG / PNG / WebP ไม่เกิน 2 MB** → ระบบย่อให้ไม่เกิน 512×512 แล้วบันทึกเป็นไฟล์ใหม่ (ลบข้อมูลแฝง เช่น ตำแหน่ง GPS) ; ไม่มีรูป → แสดงตัวอักษรย่อชื่อ (§11 v2.3) |
| `created_by` | FK → `User`, `null=True`, `SET_NULL` | ผู้ดูแลระบบที่สร้างบัญชีนี้ (null = บัญชีผู้ดูแลระบบเริ่มต้น) |
| `last_login`, `date_joined` | Django default | |
| (`password`, `is_staff`, `is_superuser`) | Django internal | ไม่แสดงในรายงาน ; `is_staff`/`is_superuser` ใช้กับ Django admin เท่านั้น แยกจาก `role` |

**กฎบัญชี / role**
- **ไม่มีการสมัครใช้งานเอง** — ทุกบัญชีสร้างโดยผู้ดูแลระบบ (หน้าจอ 5.1) ; ผู้ดูแลระบบกำหนด `role` ตอนสร้าง/แก้ไข
- **รหัสผ่านแรก / ลืมรหัสผ่าน**: ผู้ดูแลระบบ**ตั้งรหัสผ่านชั่วคราว**ตอนสร้างบัญชีแล้วแจ้งผู้ใช้เอง ; ผู้ใช้เปลี่ยนเองที่หน้าข้อมูลส่วนตัว (UC-02) ; ลืมรหัส → **ผู้ดูแลระบบรีเซ็ตให้** (ไม่มีระบบอีเมล ไม่มีตาราง token)
- **สร้างบัญชีทีละหลายคนจากไฟล์ CSV** (ผู้ดูแลระบบ) — ไม่ต้องแก้ schema ; ตรวจซ้ำ/รูปแบบทีละแถวเหมือนสร้างทีละคน ; รายละเอียดคอลัมน์กำหนดตอนทำฟีเจอร์ (ควรเติมใน UC-04 ของรายงาน)
- เข้าสู่ระบบด้วย **อีเมล หรือ รหัสนักศึกษา/รหัสพนักงาน** + รหัสผ่าน → ออก Access Token + Refresh Token (JWT, มี `role`) ; ออกจากระบบ = blacklist Refresh Token + ลบ token ฝั่ง client (UC-01)
- บัญชีที่ `is_active=False` → เข้าสู่ระบบไม่ได้ และคำร้องขอที่ค้างอยู่ถูกปฏิเสธทันที (UC-04)
- ผู้ใช้แก้ข้อมูลส่วนตัวของตนเองได้: ชื่อ-นามสกุล อีเมล รูปประจำตัว รหัสผ่าน (UC-02) — ตรวจอีเมลซ้ำ/รูปแบบ ; แก้รหัสนักศึกษา/พนักงานและ `role` เองไม่ได้ ; แก้อีเมลไม่ต้องกรอกรหัสผ่าน ; **เปลี่ยนรหัสผ่านต้องกรอกรหัสเดิม** + ผ่านกฎมาตรฐานของ Django 4 ข้อ → อุปกรณ์อื่นที่ค้าง login อยู่ออกจากระบบทั้งหมด (§11 v2.3)
- 1 บัญชี = 1 role ; สิทธิ์ในรายวิชาดูจาก `Course.teacher` (ผู้สอน) และ `Enrollment` (ผู้เรียน)

---

## 4. Academics

### `Course` — รายงานตาราง 4.4

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | เลขประจำรายวิชา — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `academic_year` | int | ปีการศึกษาที่เปิดสอน (เช่น 2569) |
| `semester` | smallint choices: `1` / `2` / `3` | 3 = ภาคฤดูร้อน |
| `teacher` | FK → `User`, `PROTECT` | **ผู้สอนที่รับผิดชอบ — 1 รายวิชามีผู้สอนคนเดียว** (User 1 : N Course) |
| `code` | Char | รหัสรายวิชา เช่น `"204111"` |
| `name` | Char | ชื่อรายวิชา |
| `description` | Text, blank | |
| `join_code_enabled` | Bool, default `False` | เปิดให้ผู้เรียนเข้าร่วมด้วยรหัสเข้าร่วมหรือไม่ |
| `join_code` | Char, unique, `null=True` | รหัสเข้าร่วม — **ระบบสุ่มสร้าง แยกจากรหัสวิชา** ; ผู้สอนสร้างรหัสใหม่ได้ (เช่น `K7Q2XM9A`) |
| `is_published` | Bool, default `False` | ผู้เรียนเห็น/เข้าใช้งานได้เมื่อ `True` |
| `is_closed` | Bool, default `False` | ปิดรายวิชาแล้ว → ผู้เรียน**ดูข้อมูลย้อนหลังได้อย่างเดียว** |
| `created_by` | FK → `User`, `SET_NULL`, `null=True` | ผู้สร้าง (ผู้สอน หรือผู้ดูแลระบบที่สร้างแทน) |
| — | unique_together | **`(academic_year, semester, code)`** — รหัสวิชาไม่ซ้ำ**ภายในภาคการศึกษาเดียวกัน** ; ข้ามภาคใช้รหัสเดิมได้ (เตรียมวิชาภาคหน้าได้โดยไม่ต้องปิดภาคเก่า) |

> รายวิชาเดียวกันที่เปิดคนละภาคการศึกษา = คนละระเบียน ; ปีการศึกษา/ภาคเรียนเก็บใน Course โดยตรง (ไม่มีตาราง Term)
> **สิทธิ์**: `Course.teacher` จัดการรายวิชาได้เต็ม ; ผู้ดูแลระบบจัดการรายวิชาและการลงทะเบียน**แทนผู้สอน**ได้ในกรณีสนับสนุนระบบ (บันทึก `AuditLog` โดย `actor` = ผู้ดูแลระบบ)
> **กำหนดผู้สอน**: ผู้สอนสร้างวิชาเอง → `teacher` = ตัวเองอัตโนมัติ ; ผู้ดูแลระบบสร้างแทน → **ต้องเลือกผู้สอนจากบัญชีที่ `role=teacher` และ `is_active=True`** ; **เปลี่ยน `teacher` ได้เฉพาะผู้ดูแลระบบ** (เช่น ผู้สอนย้ายงาน) → `AuditLog(action=update)`
> **ปิดรายวิชา** (`is_closed=True`): ผู้เรียนอ่านได้อย่างเดียว (ทำแบบทดสอบ/ส่งงานไม่ได้), เข้าร่วมด้วยรหัสไม่ได้ → บันทึก `AuditLog(action=close_course)` ; ระหว่างปิด ผู้สอนแก้ข้อมูลวิชา/รายชื่อ/การเผยแพร่ไม่ได้ ; **เปิดคืนได้เฉพาะผู้ดูแลระบบ** → `AuditLog(action=update)` (v2.5)
> **ลบรายวิชา**: ได้เฉพาะ `is_published=False` และไม่เคยมี `Enrollment` (รวม `dropped`) → `AuditLog(action=delete)` ; อื่น ๆ ใช้ปิดรายวิชา (v2.5)
> **constraint เพิ่ม** (v2.5): `semester` อยู่ใน 1–3, `academic_year` อยู่ใน 2500–2700, `join_code_enabled=True` ต้องมี `join_code` ; `join_code` = 8 ตัว A–Z/2–9 (ตัด 0 O 1 I L) เก็บตัวพิมพ์ใหญ่

---

## 5. Content (`Course → Module → Content`)

### `Module` — รายงานตาราง 4.5

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสหน่วยการเรียน — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `course` | FK → `Course`, `CASCADE` | |
| `title` | Char(200) | ชื่อหน่วยการเรียน |
| `description` | Text, blank | **(Markdown)** |
| `order` | int (≥ 0), default 0 | ลำดับในรายวิชา — หน่วยใหม่ต่อท้าย |
| `is_published` | Bool, default `False` | หน่วยใหม่ยังไม่เผยแพร่ |
| — | index | `(course, order)` |

### `Content` — รายงานตาราง 4.6

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสเนื้อหา — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `module` | FK → `Module`, `CASCADE` | ย้ายหน่วยได้ (ไปต่อท้ายหน่วยใหม่ — v2.7) |
| `title` | Char(200) | ชื่อหัวข้อเนื้อหา — อัปโหลดไฟล์แล้วไม่กรอก → **ใช้ชื่อไฟล์ตัดนามสกุล** ; ลิงก์ไม่กรอก → "วิดีโอจาก YouTube" หรือชื่อเว็บไซต์ (v2.7) |
| `content_type` | Char choices: `text` / `file` / `image` / `video` / `audio` / `link` | discriminator — **ระบบตั้งเองจากไฟล์ / ลิงก์** (ผู้สอนไม่ต้องเลือก) และ**เปลี่ยนภายหลังไม่ได้** (v2.7) |
| `body` | Text, blank | **(Markdown)** — เนื้อความของ `text` ; ชนิดอื่นใช้เป็นคำอธิบายเหนือไฟล์ / ลิงก์ (ไม่บังคับ — v2.7) |
| `order` | int (≥ 0), default 0 | ลำดับในหน่วย |
| `is_published` | Bool, default `False` | เนื้อหาใหม่ยังไม่เผยแพร่ |
| `file_url` | `FileField` (ตำแหน่งไฟล์), blank | **ตำแหน่งไฟล์**บนบริการจัดเก็บไฟล์ภายนอก (ระบบสร้างลิงก์ให้เมื่อเรียกใช้) — ใช้เมื่อ `file` / `image` / `audio` / **`video` ที่อัปโหลด** ; **ชื่อไฟล์สุ่ม** `content/<id วิชา>/<uuid>.<นามสกุล>` (v2.7) |
| `file_name` | Char(255), blank | **ชื่อไฟล์เดิม** — ใช้ตั้งชื่อตอนดาวน์โหลด |
| `file_size` | bigint (ไบต์), `null=True` | |
| `mime_type` | Char(100), blank | ตั้งจากเนื้อไฟล์จริง |
| `external_url` | URL(500), blank | ลิงก์ภายนอก — ใช้เมื่อ `link` หรือ **`video` จาก YouTube** |
| `allow_download` | Bool, default `True` | 🆕 v2.7 — ให้ผู้เรียนดาวน์โหลดไฟล์ได้ไหม (ใช้กับเนื้อหาที่มีไฟล์) ; ปิด = backend ไม่ส่งลิงก์ดาวน์โหลดให้ผู้เรียน (ยังดู / เล่นในหน้าได้) ; ปิดได้เฉพาะไฟล์ที่เบราว์เซอร์เปิดดูได้ (PDF / รูป / เสียง / วิดีโอ / .txt) ; Word / PowerPoint / Excel / zip / .py เปิดแล้วดาวน์โหลดทันที → ดาวน์โหลดได้เสมอ (กพ1) — ค่า False ที่ค้างในชนิดอื่นถือว่าเปิด |
| `show_title` | Bool, default `True` | 🆕 v2.10 — แสดงหัวข้อ (`title`) ให้ผู้เรียนเห็นไหม ; ปิด = หน้าบทเรียนซ่อนหัวข้อจากสายตา แต่โปรแกรมอ่านหน้าจอยังอ่านได้ (API ยังส่ง `title`) ; หัวข้อยังบังคับกรอก |
| — | index | `(module, order)` |

> 1 Content = 1 ไฟล์หลัก ; ต้องการหลายไฟล์ → สร้างหลาย Content (หน้าจออัปโหลดหลายไฟล์ได้ในครั้งเดียว = 1 คำขอต่อไฟล์ — v2.7)
> ชนิด/ขนาดไฟล์ไม่ตรงที่กำหนด หรืออัปโหลดไปบริการภายนอกล้มเหลว → ปฏิเสธและไม่บันทึกเนื้อหา (UC-09) — ชนิด/ขนาดที่รับดู §11 v2.7
> **constraint** (v2.7): `content_type` อยู่ใน 6 ชนิด ; ข้อมูลตรงชนิด — `text` ไม่มีไฟล์/ลิงก์, `link` มีลิงก์ไม่มีไฟล์, `file`/`image`/`audio` มีไฟล์ไม่มีลิงก์, `video` มีไฟล์**หรือ**ลิงก์อย่างใดอย่างหนึ่ง ; มีไฟล์ ⇔ มี `file_name` + `file_size` + `mime_type` (ไม่มีไฟล์ = ข้อมูลไฟล์ว่างทั้งหมด)
> **ลบแถว = ลบไฟล์ตาม** (v2.7): ลบเนื้อหา / หน่วย / รายวิชา (cascade) → ไฟล์บนที่เก็บไฟล์ถูกลบหลังบันทึกเสร็จ (`on_commit`) ; ยกเลิกการลบ → ไฟล์ยังอยู่

---

## 6. Enrollment

### `Enrollment` (ตารางเชื่อม `Course` ↔ `User` ในบทบาทผู้เรียน) — รายงานตาราง 4.22 / หัวข้อ 4.3

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสการลงทะเบียนเรียน — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `course` | FK → `Course`, `CASCADE` | |
| `student` | FK → `User`, `PROTECT` | |
| `status` | Char choices: `active` / `dropped` | กำลังเรียน / ถูกถอนออกจากรายวิชา |
| `enrolled_by` | FK → `User`, `SET_NULL`, `null=True` | ผู้กำหนดผู้เรียนเข้ารายวิชา (null = เข้าร่วมด้วยรหัสเข้าร่วม) |
| `enrolled_at` | datetime | |
| `dropped_at` | datetime, `null=True` | |
| — | unique_together | `(course, student)` — 1 ระเบียนต่อรายวิชา |

> รองรับ 2 เส้นทาง (UC-08 / UC-15):
> - ผู้สอน/ผู้ดูแลระบบเพิ่มรายชื่อ → `Enrollment(status=active, enrolled_by=<ผู้เพิ่ม>)` ทันที
> - ผู้เรียนกรอก `Course.join_code` (ต้อง `join_code_enabled`, `is_published`, ไม่ `is_closed` และ**ไม่เคยถูกถอนจากวิชานี้** — v2.5) → `Enrollment(status=active, enrolled_by=NULL)`
>
> มีระเบียนอยู่แล้ว → ไม่เพิ่มซ้ำ (ถ้า `active` นำเข้าสู่รายวิชาเลย)
> **constraint เพิ่ม** (v2.5): `status=dropped` ⇔ มี `dropped_at` ; บทบาทผู้เรียน (`role=student`) ตรวจในชั้น API
> **ตรวจรายการก่อนเพิ่ม** (v2.6): หน้าจอส่งรายการไปตรวจก่อน (ไม่แตะตาราง) แล้วจึงเพิ่มจริง ; ไฟล์รายชื่ออ่านในเบราว์เซอร์ ไม่เก็บบน server
> **เพิ่มหลายคน** (v2.5): ผู้สอน/ผู้ดูแลระบบส่งรายการ 1–500 คนในคำขอเดียว — เพิ่มคนที่ถูกไปก่อนแล้วรายงานที่เหลือ
>
> **ถอน** → `status=dropped`, `dropped_at` — **คะแนนเดิมเก็บไว้** แต่เข้าถึงรายวิชาไม่ได้ ; เพิ่มกลับ (**ผู้สอน/ผู้ดูแลระบบเท่านั้น** — ใช้รหัสเข้าร่วมกลับเองไม่ได้ v2.5) = **เปลี่ยนระเบียนเดิมกลับเป็น `active`** โดยคงคะแนนเดิม

---

## 7. Assessments (Quiz / แบบทดสอบท้ายบท)

> ตารางรองรับคำถามครบ 5 ชนิดตั้งแต่ขั้น 5.2 (คฌ1) — API / หน้าจอของ**เติมคำ**และ**อัตนัยแบบสั้น**ทำใน "ก้อน 5 ส่วนที่ 2" หลังก้อน D (คซ1) ; การตัดสินใจทั้งหมด: [`decisions/block-5.md`](decisions/block-5.md) ; สิ่งที่ต่างจากรายงาน: §11 v2.12

### `Quiz` — รายงานตาราง 4.7

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสแบบทดสอบ — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `course` | FK → `Course`, `CASCADE` | บังคับ |
| `module` | FK → `Module`, `SET_NULL`, `null=True` | บทที่แสดงแบบทดสอบนี้ท้ายบทเรียน (หน้าจอเรียก Module ว่า "บท") ; **null = สวิตช์ "แสดงท้ายบท" ปิด** → อยู่ในแท็บแบบทดสอบอย่างเดียว (ขต2 + ขย2) |
| `grading_category` | FK → `GradingCategory`, `SET_NULL`, `null=True` | หมวดคะแนน — **เพิ่มในก้อน 7** (ขด1: ก้อน 5 เก็บคะแนนที่ `QuizAttempt` ก่อน) |
| `is_graded` | Bool, default `True` | นำคะแนนเข้าสมุดคะแนนหรือไม่ — **เพิ่มในก้อน 7** พร้อม `grading_category` |
| `title` | Char(200) | |
| `description` | Text, blank | Markdown |
| `time_limit_minutes` | int, `null=True`, > 0 | เวลาที่ให้ทำ (นาที) — **null = ไม่จับเวลา** |
| `max_attempts` | int, `null=True`, ≥ 1 | **1 = ทำได้ครั้งเดียว ; > 1 = ทำได้หลายครั้ง เก็บคะแนนครั้งที่สูงที่สุด ; null = ไม่จำกัด** (เก็บสูงสุดเช่นกัน) |
| `available_from`, `available_until` | datetime, `null=True` | ช่วงเวลาเปิด/ปิดรับการทำ ; มีทั้งคู่ → เปิดต้องก่อนปิด |
| `shuffle_questions` | Bool, default `False` | 🆕 v2.12 — สุ่มลำดับข้อ (ขผ4) |
| `shuffle_choices` | Bool, default `False` | 🆕 v2.12 — สุ่มลำดับตัวเลือกของปรนัย / เติมคำ (ขผ4) ; ถูก/ผิดเรียง "ถูก" ก่อนเสมอ ; ฝั่งขวาของจับคู่สุ่มเสมอ |
| `show_question_results` | Bool, default `False` | 🆕 v2.12 — หลังส่ง ผู้เรียนเห็นถูก/ผิดรายข้อ (ขถ1 + ขอ1) ; ปิด = เห็นแค่คะแนนรวม ไม่เห็นโจทย์ (ขป1 + ขฮ1) ; **ไม่ว่าแบบไหนผู้เรียนไม่เห็นคำตอบที่ถูก** |
| `is_published` | Bool, default `False` | ต้องมี `published_at` เมื่อเป็น `True` |
| `published_at` | datetime, `null=True` | 🆕 v2.12 — เวลาเผยแพร่**ครั้งแรก** ตั้งครั้งเดียว ไม่ล้างตอนยกเลิกเผยแพร่ → ใช้ตัดสินว่า "เคยเผยแพร่" (ลบได้เฉพาะที่ไม่เคยเผยแพร่) |
| `created_by` | FK → `User`, `SET_NULL`, `null=True` | |

> **คะแนนเต็มของแบบทดสอบ = ผลรวม `Question.points` ทุกข้อ** (คำนวณ ไม่เก็บเป็น field)
> **ลบ**: ลบจริงได้เฉพาะที่ไม่เคยเผยแพร่ (`published_at` ว่าง และยังไม่มีผู้เรียนทำ — `QuizAttempt.quiz` = `PROTECT`) ; เคยเผยแพร่แล้ว → ลบไม่ได้ ให้ยกเลิกการเผยแพร่แทน
> **แก้หลังมีคนทำ**: เมื่อมี `QuizAttempt` แล้ว แก้ได้เฉพาะชื่อ คำอธิบาย และช่วงเวลาเปิด-ปิด — คำถาม ตัวเลือก คำตอบที่ถูก คะแนน และไฟล์ประกอบแก้ไม่ได้ (UC-10)
> คำถามปรนัยที่ยังไม่กำหนดคำตอบที่ถูกต้อง → บันทึกไม่ได้ ; เผยแพร่ได้เมื่อมีคำถามอย่างน้อย 1 ข้อ (ตรวจในชั้น API)

### `Question` — รายงานตาราง 4.8

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสคำถาม — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `quiz` | FK → `Quiz`, `CASCADE` | |
| `question_type` | Char choices: `mcq` / `true_false` / `matching` / `dropdown` / `short_answer` | ปรนัย 2–6 ตัวเลือก (คฎ2 — v2.13) / ถูก-ผิด / จับคู่ / เติมคำจากตัวเลือก / อัตนัยแบบสั้น ; เปลี่ยนภายหลังไม่ได้ |
| `text` | Text | โจทย์ (Markdown) — **ชนิด `dropdown` เก็บตำแหน่งช่องว่างเป็น `{{1}}`, `{{2}}`** ส่วนคำตอบ / ตัวหลอกอยู่ใน `Choice` (คจ1 — เฉลยไม่ปนในโจทย์ ; หน้าจอผู้สอนประกอบกลับเป็น `{{ถูก \| หลอก}}` ตาม ขส3) |
| `order` | int | |
| `points` | Decimal(6,2), ≥ 0, default 1 | คะแนนของข้อนี้ — 0 = ข้อไม่คิดคะแนน (คฏ2) ; คะแนนเต็มทั้งชุดต้อง > 0 จึงเผยแพร่ได้ (ตรวจใน API) |

> **`short_answer` ผู้สอนตรวจเองเสมอ** (ไม่มีการตรวจอัตโนมัติ) ; คำตอบไม่เกิน 2,000 ตัวอักษร (ตรวจในชั้น API)

### `QuestionMedia` — 🆕 v2.12 (รายงานไม่มี)

ไฟล์ประกอบโจทย์ — **ข้อละไม่เกิน 3 ชิ้น** เรียงตาม `order` ผู้เรียนเห็นใต้โจทย์ (ขร3 + ขศ2 + ขล1)

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | |
| `question` | FK → `Question`, `CASCADE` | |
| `media_type` | Char choices: `image` / `video` / `youtube` | |
| `order` | int | |
| `file_url` | FileField, blank | ตำแหน่งไฟล์ (รูป / วิดีโอ) — ชื่อสุ่ม `quiz/<id วิชา>/<uuid>.<นามสกุล>` ; ชนิด / ขนาดตามก้อน 4 (รูป ≤ 20 MB, วิดีโอ MP4 / WebM ≤ 100 MB) |
| `file_name`, `file_size`, `mime_type` | Char / BigInt / Char | มีไฟล์ ⇔ มีครบทั้ง 3 (แบบเดียวกับ `Content`) |
| `external_url` | URL, blank | ลิงก์ YouTube (เฉพาะ `youtube`) |
| `alt_text` | Char(300), blank | คำอธิบายรูป (ไม่บังคับ) |

> รูป / วิดีโอ = มีไฟล์ ไม่มีลิงก์ ; YouTube = มีลิงก์ ไม่มีไฟล์ (ฐานข้อมูลบังคับ) ; ลบแถว → ลบไฟล์ตามหลังบันทึกเสร็จ ; ผู้เรียนได้ลิงก์ไฟล์หลังเริ่มทำเท่านั้น

### `Choice` (ใช้กับ `mcq`, `true_false`, `dropdown`) — รายงานตาราง 4.9

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสตัวเลือก — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `question` | FK → `Question`, `CASCADE` | |
| `blank_no` | int, `null=True`, ≥ 1 | เลขช่องว่าง (`{{1}}` ในโจทย์) ที่ตัวเลือกนี้สังกัด — **ใช้เฉพาะ `dropdown`** |
| `text` | Char(500), blank | ว่างได้ถ้ามีรูป |
| `image_url` | FileField, blank | 🆕 v2.12 — รูปของตัวเลือก (ปรนัยเท่านั้น ตัวละ 1 รูป — ขร3 + ขษ1) |
| `image_alt` | Char(300), blank | 🆕 v2.12 — คำอธิบายรูป **บังคับเมื่อมีรูปแต่ไม่มีข้อความ** |
| `is_correct` | Bool | `mcq` = ถูก 1 ตัว ; `true_false` = 2 ตัวเลือก ; `dropdown` = ถูก 1 ตัว**ต่อช่องว่าง** — **ห้ามส่งให้ผู้เรียน** |
| `order` | int | |

> ตัวเลือกต้องมีข้อความหรือรูปอย่างน้อยอย่างหนึ่ง (ฐานข้อมูลบังคับ) ; ทุกตัวเลือกมีรูป → ผู้เรียนเห็นเป็นตาราง 2 คอลัมน์

### `MatchingPair` (ใช้กับ `matching`) — รายงานตาราง 4.10

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสคู่คำตอบจับคู่ — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `question` | FK → `Question`, `CASCADE` | |
| `left_text` | Char(500), blank | ฝั่งซ้าย (โจทย์) — ว่างได้ถ้ามีรูป ; ตัวหลอกต้องว่าง |
| `left_image_url` | FileField, blank | 🆕 v2.12 — รูปฝั่งซ้าย |
| `left_image_alt` | Char(300), blank | 🆕 v2.12 — บังคับเมื่อฝั่งซ้ายมีแต่รูป |
| `right_text` | Char(500) | ฝั่งขวา (คำตอบที่คู่กัน หรือข้อความของตัวหลอก) — ข้อความเท่านั้น เพราะผู้เรียนเลือกจากช่องเลือก |
| `is_distractor` | Bool, default `False` | 🆕 v2.12 — ตัวหลอก (ฝั่งขวาที่ไม่มีคู่ ไม่มีคะแนน — ขว1) ; ใช้ช่องแยก ไม่ใช้ "ฝั่งซ้ายว่าง" เพราะคู่ที่ฝั่งซ้ายเป็นรูปอย่างเดียวก็มีข้อความฝั่งซ้ายว่าง |
| `order` | int | ลำดับฝั่งซ้ายที่ผู้เรียนเห็น |

> **ตัวเลือกของผู้เรียน = ข้อความฝั่งขวาที่ไม่ซ้ำ** (คู่ + ตัวหลอก) สุ่มลำดับเสมอ — ฝั่งขวาซ้ำกันได้ (เช่น `5` และ `10` เป็น `int` ทั้งคู่) เห็นเป็นตัวเลือกเดียว ; เทียบซ้ำด้วยข้อความหลังตัดช่องว่างหัวท้าย ตัวพิมพ์เล็ก/ใหญ่ต่างกัน ; ผู้เรียนเลือกตัวเดียวกันให้หลายคู่ได้
> ตรวจในชั้น API: มีคู่ปกติ ≥ 1 ; ตัวเลือกที่ไม่ซ้ำ ≥ 2 และ ≤ 10 ; ตัวหลอกห้ามซ้ำกับคำตอบของคู่ใด

### `QuizAttempt` — รายงานตาราง 4.11

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสการทำแบบทดสอบ — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `quiz` | FK → `Quiz`, `PROTECT` | |
| `student` | FK → `User`, `PROTECT` | |
| `attempt_number` | int, ≥ 1 | 1, 2, 3… |
| `status` | Char choices: `in_progress` / `submitted` / `auto_submitted` | `in_progress` ⇔ ไม่มี `submitted_at` ; บอกแค่ว่าจบแบบไหน — **ไม่มี `graded`** (คฒ1 — v2.14) |
| `started_at` | datetime | **บันทึกฝั่งเซิร์ฟเวอร์** — ใช้บังคับเวลา |
| `due_at` | datetime, `null=True` | เวลาที่ต้องส่ง **บันทึกไว้ตอนเริ่มทำ** = `min(started_at + time_limit, Quiz.available_until)` ; null = ไม่จับเวลาและไม่มีเวลาปิด |
| `submitted_at` | datetime, `null=True` | |
| `score` | Decimal(8,2), `null=True`, ≥ 0 | คะแนนรวมหลังตรวจ |
| `graded_at` | datetime, `null=True` | ตรวจครบเมื่อไหร่ (ตรวจอัตโนมัติทั้งหมด = เวลาส่ง) ; null = ยังไม่ตรวจ / รอตรวจอัตนัย (คฒ1) |
| `graded_by` | FK → `User`, `SET_NULL`, `null=True` | กรณีมีคำถามอัตนัยที่ผู้สอนตรวจเอง |
| `layout` | JSONB, default `{}` | 🆕 v2.12 — **ลำดับที่ผู้เรียนเห็นในครั้งนี้** สุ่มครั้งเดียวตอนเริ่มแล้วคงที่ (ขธ) เช่น `{"questions": [12, 10, 11], "choices": {"10": [41, 43, 42]}, "right": {"11": ["str", "int", "bool"]}}` — เก็บรายการรหัสตรง ๆ แทนเลขสุ่ม (seed) เพื่อเปิดดูได้และไม่พังถ้าวิธีสุ่มเปลี่ยน |
| — | unique | `(quiz, student, attempt_number)` ; 🆕 **`(quiz, student)` เมื่อ `status = in_progress`** — กำลังทำได้ครั้งละ 1 ครั้ง (กันเปิด 2 แท็บกดเริ่มพร้อมกัน) |

**การบังคับเวลาฝั่ง backend** (UC-16):
- ก่อนเริ่ม → เช็คช่วงเวลาเปิด + จำนวนครั้ง (`max_attempts`) ; ครบแล้ว → ไม่อนุญาต
- ระบบบันทึกคำตอบทุกครั้งที่ตอบ (ขท1) ; ทุกครั้งที่บันทึก/ส่ง → เช็ค `now() <= due_at` ; ถ้าเลย → ปฏิเสธคำตอบใหม่ แล้วส่งให้อัตโนมัติด้วยคำตอบที่มีอยู่ (`status=auto_submitted`)
- ผู้เรียนออกจากหน้าจอ/ปิดเบราว์เซอร์ → เวลายังนับต่อ ; attempt ที่ค้างเกินเวลา (`in_progress` และ `now() > due_at`) **finalize แบบ lazy ตอนมีการเข้าถึงเท่านั้น — ไม่ใช้ scheduled job** (เพื่อให้รันบน host ฟรีที่ไม่มี worker/cron ได้ — §11 v2.2)
  - **ทุกจุดที่อ่านผลแบบทดสอบต้อง finalize ก่อน** เช่น หน้าผล/หน้าตรวจของผู้สอน, หน้าคะแนนของผู้เรียน, สมุดคะแนน, ตอนผู้เรียนเปิดแบบทดสอบหรือเริ่มทำครั้งใหม่ — ใช้ฟังก์ชันเดียวร่วมกัน
  - finalize = `status=auto_submitted` ด้วยคำตอบที่บันทึกไว้แล้ว + **`submitted_at = due_at`** (ไม่ใช่เวลาที่ระบบตรวจเจอ) → ตรวจอัตโนมัติ + sync `Score` ตามปกติ
- ส่งแล้วแก้คำตอบไม่ได้ ; ผลออกทันทีหลังส่ง (ขฝ1)

### `Answer` (1 คำตอบต่อ 1 คำถาม ต่อ 1 attempt) — รายงานตาราง 4.12

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสคำตอบ — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `attempt` | FK → `QuizAttempt`, `CASCADE` | |
| `question` | FK → `Question`, `PROTECT` | |
| `response` | JSONB | คำตอบจริง — รูปแบบตามชนิดคำถาม (ตารางล่าง) |
| `is_correct` | Bool, `null=True` | null = ยังไม่ตรวจ ; **`dropdown` / `matching` = `True` เมื่อถูกครบทุกช่อง / คู่** |
| `points_awarded` | Decimal(6,2), `null=True`, ≥ 0 | **`dropdown` / `matching` คิดตามสัดส่วนที่ตอบถูก** |
| `feedback` | Text, blank | ความเห็นผู้สอน (คำถามอัตนัย) |
| — | unique | `(attempt, question)` |

**รูปแบบ `response` + การตรวจ:**

| question_type | `response` | การตรวจ |
|---|---|---|
| `mcq`, `true_false` | `{"choice_id": 501}` | อัตโนมัติ — ถูก = ได้ `points` เต็ม |
| `dropdown` | `{"blanks": {"1": 511, "2": 514}}` (ช่องที่ → รหัสตัวเลือก) | อัตโนมัติ — `points × (ช่องที่ถูก / ช่องทั้งหมด)` ปัด 2 ตำแหน่ง |
| `matching` | `{"pairs": {"<id คู่>": "<ข้อความฝั่งขวาที่เลือก>"}}` (v2.12 — เก็บข้อความ ไม่เก็บรหัสคู่ เพราะคำตอบซ้ำแสดงเป็นตัวเลือกเดียว) | อัตโนมัติ — คู่ถูกเมื่อข้อความ (ตัดช่องว่างหัวท้าย) ตรงกับ `right_text` ของคู่นั้น ; `points × (คู่ที่ถูก / คู่ปกติทั้งหมด)` ปัด 2 ตำแหน่ง |
| `short_answer` | `{"text": "คำตอบ"}` | **ผู้สอนตรวจเอง** — รอ `points_awarded` |

---

## 8. Assignments

### `Assignment` — รายงานตาราง 4.13

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสงานที่มอบหมาย — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `course` | FK → `Course`, `CASCADE` | |
| `module` | FK → `Module`, `SET_NULL`, `null=True` | ไม่บังคับ |
| `grading_category` | FK → `GradingCategory`, `SET_NULL`, `null=True` | ใช้เมื่อ `is_graded=True` |
| `is_graded` | Bool, default `True` | นำคะแนนเข้าสมุดคะแนนหรือไม่ |
| `title` | Char | |
| `description` | Text | โจทย์งาน **(Markdown)** |
| `max_score` | Decimal | คะแนนเต็ม |
| `due_at` | datetime, `null=True` | กำหนดส่ง — null = ไม่มีกำหนดส่ง (ไม่มีสถานะส่งช้า) |
| `late_policy` | Char choices: `closed_after_due` / `accept_late` | ปิดรับเมื่อเลยกำหนด / รับและทำเครื่องหมายว่าส่งช้า |
| `is_published` | Bool, default `False` | |
| `created_by` | FK → `User`, `SET_NULL`, `null=True` | |

> **ลบ**: ลบจริงได้เฉพาะที่ไม่เคยเผยแพร่ (ยังไม่มี `GradeItem` และยังไม่มีผู้เรียนส่ง) ; เคยเผยแพร่แล้ว → ลบไม่ได้ ให้ยกเลิกการเผยแพร่แทน
> กำหนดส่งอยู่ในอดีต → ระบบเตือนให้ยืนยันอีกครั้ง (UC-11)
> **ไม่มีการหักคะแนนส่งช้าอัตโนมัติ** — ระบบทำเครื่องหมาย `is_late` ให้ผู้สอนพิจารณาหักเองตามเกณฑ์ของรายวิชา

### `AssignmentAttachment` (ไฟล์ประกอบโจทย์จากผู้สอน) — รายงานตาราง 4.14

| field | type |
|---|---|
| `id` | `BigAutoField`, **PK** — รหัสไฟล์แนบ |
| `assignment` | FK → `Assignment`, `CASCADE` |
| `file_url`, `file_name`, `file_size` (ไบต์), `mime_type` | **ตำแหน่งไฟล์**บนบริการจัดเก็บไฟล์ภายนอก (ระบบสร้างลิงก์ให้) + metadata |

### `Submission` — รายงานตาราง 4.15

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสการส่งงาน — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `assignment` | FK → `Assignment`, `PROTECT` | |
| `student` | FK → `User`, `PROTECT` | |
| `status` | Char choices: `submitted` / `graded` | เมื่อ `graded` แล้วผู้เรียนส่งไฟล์ใหม่ไม่ได้ |
| `submitted_at` | datetime | เวลาที่ส่ง**ล่าสุด** |
| `is_late` | Bool, default `False` | ระบบทำเครื่องหมายอัตโนมัติ (`submitted_at > due_at` เทียบเวลาไทย) — `False` เสมอถ้า `due_at` null |
| `note` | Text, blank | หมายเหตุที่ผู้เรียนฝากถึงผู้สอน |
| `score` | Decimal, `null=True` | คะแนนที่ผู้สอนให้ (กรณีส่งช้า ผู้สอนหักเอง) — **คะแนนนี้เข้าสมุดคะแนน** |
| `feedback` | Text, blank | ข้อเสนอแนะของผู้สอน |
| `graded_by` | FK → `User`, `SET_NULL`, `null=True` | |
| `graded_at` | datetime, `null=True` | |
| — | unique_together | `(assignment, student)` — **1 ระเบียนต่อผู้เรียนต่องาน** |

**กติกาการส่ง** (UC-17):
- เลยกำหนดส่ง + `closed_after_due` → ไม่อนุญาตให้ส่ง ; เลยกำหนด + `accept_late` → รับ และ `is_late=True`
- **ส่งไฟล์ใหม่** ได้ก่อนถึงกำหนดส่ง **และ** ก่อนผู้สอนตรวจ → แทนที่ไฟล์เดิมในระเบียนเดิม (`SubmissionFile` เดิมถูกแทนที่) + อัปเดต `submitted_at`
- ผู้สอนให้คะแนนได้เฉพาะงานที่ส่งแล้ว — ยกเว้นกำหนดเป็นศูนย์ให้ผู้ที่ไม่ส่ง (บันทึกที่ `Score` โดยตรง) (UC-13)

### `SubmissionFile` — รายงานตาราง 4.16

| field | type |
|---|---|
| `id` | `BigAutoField`, **PK** — รหัสไฟล์ที่ส่ง |
| `submission` | FK → `Submission`, `CASCADE` |
| `file_url`, `file_name`, `file_size` (ไบต์), `mime_type` | **ตำแหน่งไฟล์**บนบริการจัดเก็บไฟล์ภายนอก (ระบบสร้างลิงก์ให้) + metadata |

---

## 9. Grading (ถ่วงน้ำหนักตามหมวด)

> **ผลลัพธ์ที่ระบบออก**: คะแนน % ต่อหมวด + **คะแนนรวมแบบถ่วงน้ำหนัก (%)** — ไม่มีเกรดตัวอักษร / GPA
> **คะแนนรวมคำนวณจาก `Score` ทุกครั้งที่แสดงผล — ไม่จัดเก็บคะแนนรวมไว้ในฐานข้อมูล** (รายงานตาราง 4.17)

```
Course
  └── GradingCategory (weight %)         เช่น แบบทดสอบ 30% / งาน 30% / สอบปลายภาค 40%
        └── GradeItem (max_score)        1 quiz / 1 assignment / ช่องกรอกเอง
              └── Score (per student)    คะแนนดิบ + คะแนนปรับแก้
```

### `GradingCategory` — รายงานตาราง 4.17

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสหมวดคะแนน — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `course` | FK → `Course`, `CASCADE` | |
| `name` | Char | ชื่อหมวด เช่น `"แบบทดสอบ"` |
| `weight_percent` | Decimal | เช่น `30.00` |
| `order` | int | |

> ผลรวม `weight_percent` ต่อรายวิชา ≠ 100 → **แจ้งเตือน** ไม่บล็อก (UC-12)
> ลบหมวดที่ยังมี `GradeItem` อยู่ไม่ได้ (`GradeItem.category` = `PROTECT`) ต้องย้ายช่องคะแนนออกก่อน

### `GradeItem` — รายงานตาราง 4.18

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสช่องคะแนน — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `course` | FK → `Course`, `CASCADE` | |
| `category` | FK → `GradingCategory`, `PROTECT`, `null=True` | null = ยังไม่จัดหมวด → **ไม่ถูกนับในคะแนนรวม** |
| `title` | Char | ชื่อคอลัมน์ |
| `max_score` | Decimal | |
| `quiz` | FK → `Quiz`, `PROTECT`, `null=True` | แบบทดสอบต้นทาง (null = ไม่ได้มาจากแบบทดสอบ) |
| `assignment` | FK → `Assignment`, `PROTECT`, `null=True` | งานต้นทาง (null = ไม่ได้มาจากงาน) |
| `order` | int | |

> ที่มาของช่องคะแนนดูจาก FK: มี `quiz` = จากแบบทดสอบ ; มี `assignment` = จากงาน ; ว่างทั้งคู่ = **ช่องที่ผู้สอนกรอกเอง** (เช่น สอบปลายภาค, การมีส่วนร่วม)
> **การสร้างอัตโนมัติ**: เมื่อ Quiz/Assignment ที่ `is_graded=True` ถูกเผยแพร่ครั้งแรก → สร้าง `GradeItem` 1 ช่อง (`max_score` copy มา, `category` = `grading_category` ของต้นทาง) ; ไม่คิดคะแนน = ไม่มีช่องคะแนน (ความสัมพันธ์ 1 : 0..1)
> **ผู้เรียนเห็นคะแนนทันทีเมื่อผู้สอนบันทึก** (ไม่มีขั้นเผยแพร่คะแนนแยก)
> ลบช่องคะแนนที่มี `Score` ไม่ได้ (`Score.grade_item` = `PROTECT`)

### `Score` — รายงานตาราง 4.19

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสคะแนน — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `grade_item` | FK → `GradeItem`, `PROTECT` | |
| `student` | FK → `User`, `PROTECT` | |
| `raw_score` | Decimal, `null=True` | คะแนนดิบ — จากการตรวจอัตโนมัติ/การตรวจงาน หรือผู้สอนกรอกเอง |
| `adjusted_score` | Decimal, `null=True` | คะแนนที่ผู้สอนปรับแก้ (ถ้ามี ใช้ค่านี้แทน) |
| `comment` | Text, blank | |
| `source_attempt` | FK → `QuizAttempt`, `SET_NULL`, `null=True` | ที่มาของคะแนน |
| `source_submission` | FK → `Submission`, `SET_NULL`, `null=True` | ที่มาของคะแนน |
| — | unique_together | `(grade_item, student)` — 1 ระเบียนต่อช่องคะแนน |

> กรอกคะแนนเกิน `GradeItem.max_score` → ไม่อนุญาต (UC-12)

**กลไก sync คะแนน → `Score`:**
- **Quiz**: `QuizAttempt` ตรวจเสร็จ (`graded_at` ไม่ว่าง — คฒ1) → เขียน/อัปเดต `Score.raw_score` ของ `GradeItem` ที่ผูกกับ quiz — `max_attempts=1` ใช้ attempt นั้น ; ทำได้หลายครั้ง → ใช้ **attempt ที่ `score` สูงสุด** (`source_attempt` ชี้ไป attempt นั้น)
- **Assignment**: `Submission.status` → `graded` → เขียน/อัปเดต `Score.raw_score = Submission.score` (`source_submission`)
- sync ไม่ทับ `adjusted_score`

**สูตรคะแนนรวมแบบถ่วงน้ำหนัก** (คำนวณสดทุกครั้ง):

1. **นับเฉพาะช่องที่มีคะแนนแล้ว** — ช่อง `GradeItem` ที่ผู้เรียนคนนั้นยังไม่มี `Score` (หรือ `raw_score` และ `adjusted_score` ว่างทั้งคู่) **ไม่นำมาคิด** ; ช่องที่นับ: `s(item)` = `adjusted_score` ถ้ามี ไม่งั้น `raw_score` ; `m(item)` = `GradeItem.max_score`
2. % ของหมวด `c` — **ถ่วงตามสัดส่วนคะแนนเต็มของช่องที่มีคะแนนแล้ว**: `category_pct(c) = Σ s_i / Σ m_i` ; ช่องที่ `category = NULL` → ไม่นับ
3. ให้ `C*` = หมวดที่มีช่องที่มีคะแนนแล้วอย่างน้อย 1 ช่อง (หมวดที่ยังไม่มีคะแนนเลยไม่อยู่ใน `C*`) → ระบบแสดง **2 ตัวเลขคู่กัน**:
   - **ผลการเรียนตอนนี้ (%)** `current_pct = Σ_{c∈C*} [ category_pct(c) × weight_percent(c) ] / Σ_{c∈C*} weight_percent(c)` — เทียบเป็น 100 เฉพาะหมวดที่มีคะแนนแล้ว (บอกว่า "ทำได้ดีแค่ไหนในส่วนที่ประเมินไปแล้ว")
   - **คะแนนสะสม** `accumulated = Σ_{c∈C*} [ category_pct(c) × weight_percent(c) / 100 ]` จาก `Σ weight_percent` ทุกหมวด (ปกติ = 100) — หมวดที่ยังไม่มีคะแนนบวก 0 (บอกว่า "เก็บได้แล้วกี่คะแนนจากเต็ม")
   - ยังไม่มีคะแนนเลยทุกหมวด → `current_pct` แสดง "ยังไม่มีคะแนน" ; `accumulated = 0`

ตัวอย่าง: แบบทดสอบ 30% / งาน 30% / สอบปลายภาค 40%
- หมวดแบบทดสอบมี 2 ช่อง (10 + 10) ทำช่องแรกได้ 8 ช่องสองยังไม่มีคะแนน → `category_pct = 8/10 = 80%` (ไม่ตกเป็น 40%)
- งาน `category_pct = 90%` ; สอบปลายภาคยังไม่มีคะแนน (ไม่อยู่ใน `C*`)
- **ผลการเรียนตอนนี้** = (80×30 + 90×30) / (30+30) = **85%** ; **คะแนนสะสม** = 24 + 27 = **51 จาก 100**

- ผู้เรียนที่ไม่ส่งงาน/ไม่ทำแบบทดสอบ → ผู้สอนกรอก 0 เอง (UC-13) ช่องนั้นจึงถูกนับ
- ผลรวม `weight_percent` ไม่ครบ 100 → แสดงพร้อมป้ายเตือน ; คะแนนสะสมแสดง "จาก Σweight" ตามจริง (ไม่ normalize) ส่วนผลการเรียนตอนนี้เทียบเป็น 100 เสมอ
- เมื่อทุกหมวดมีคะแนนครบ และน้ำหนักรวม = 100 → สองตัวเลขเท่ากัน
- หน้าคะแนนของผู้เรียน: ช่องที่ยังไม่มี `Score` แสดงสถานะ "ยังไม่มีคะแนน" (UC-18)

---

## 10. Announcements / Audit

### `Announcement` — รายงานตาราง 4.20

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสประกาศ — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `course` | FK → `Course`, `CASCADE` | |
| `author` | FK → `User`, `SET_NULL`, `null=True` | |
| `title` | Char | บังคับ |
| `body` | Text | บังคับ **(Markdown)** |
| `is_published` | Bool, default `False` | |
| `published_at` | datetime, `null=True` | |

> ผู้สอนสร้าง แก้ไข **ลบ** ประกาศได้ ; ผู้เรียนเห็นประกาศในรายวิชาและที่หน้าภาพรวม เรียงตาม `published_at` ล่าสุด (UC-14 / UC-19)
> ไม่มีระบบแจ้งเตือนรายบุคคล / สถานะอ่าน-ยังไม่อ่าน ใน MVP (ดู §13)

### `AuditLog` — รายงานตาราง 4.21

| field | type | หมายเหตุ |
|---|---|---|
| `id` | `BigAutoField`, **PK** | รหัสบันทึก — ระบบรันเลขให้เอง ; ช่อง FK ของตารางอื่นเก็บเลขนี้ (รายงานเขียนชนิดเป็น Integer — §1) |
| `actor` | FK → `User`, `SET_NULL`, `null=True` | ผู้กระทำ — null = ระบบ ; **กรณีดำเนินการแทนผู้สอน = ผู้ดูแลระบบ** |
| `action` | Char choices: `create` / `update` / `delete` / `close_course` / `enroll` / `unenroll` / `grade` / `impersonate_start` / `impersonate_end` | |
| `content_type` | FK → `ContentType`, `null=True` | ชนิดตารางเป้าหมาย (ตารางระบบ Django) |
| `object_id` | Char, `null=True` | รหัสระเบียนเป้าหมาย |
| `object_repr` | Char | ข้อความแสดงระเบียน ณ เวลาที่บันทึก |
| `changes` | JSONB, `null=True` | `{"field": [old, new]}` ; null = ไม่มีการเปลี่ยนข้อมูล (เช่น การจำลองมุมมอง) |
| `created_at` | datetime, **db_index** | **มีเฉพาะ `created_at`** |
| — | index | `(content_type, object_id)` |

**เหตุการณ์ที่บันทึก** (รายงานตาราง 4.21 / §3.2 ข้อ 11):
- การจัดการบัญชีผู้ใช้ (สร้าง / แก้ไข / ระงับ / เปิดใช้งาน / เปลี่ยนบทบาท) → `create` / `update`
- การสร้าง แก้ไข และปิดรายวิชา → `create` / `update` / `close_course`
- การลงทะเบียนและการถอนผู้เรียน → `enroll` / `unenroll`
- การบันทึกและแก้ไขคะแนน (`Score`, การตรวจ `Submission` / `QuizAttempt` ด้วยมือ) → `grade`
- **การลบข้อมูลจริง** (กู้คืนไม่ได้): Quiz, Assignment, Module, Content, Announcement, GradingCategory, GradeItem ที่กรอกเอง → `delete` (`object_repr` เก็บชื่อไว้เป็นหลักฐาน)
- การดำเนินการแทนผู้สอนของผู้ดูแลระบบ → action ตามเหตุการณ์ โดย `actor` = ผู้ดูแลระบบ (หน้าจอประวัติแสดงหมายเหตุใต้ชื่อผู้กระทำ)
- การเริ่ม/สิ้นสุดการจำลองมุมมอง → `impersonate_start` / `impersonate_end` (`changes` = null)

**การจำลองมุมมอง (Role Impersonation)**: **ดูได้อย่างเดียว** — ปุ่มทำรายการ (ทำแบบทดสอบ, ส่งงาน ฯลฯ) ถูกปิด ; จำลองได้เฉพาะผู้สอน/ผู้เรียนที่ยังใช้งานได้ (ไม่ได้กับผู้ดูแลระบบหรือบัญชีที่ถูกระงับ) (UC-05)
**ใครอ่าน**: ผู้ดูแลระบบเท่านั้น — กรองตามช่วงวันที่ ประเภทข้อมูล การกระทำ (UC-06)

---

## 11. บันทึกการตัดสินใจ

### v2.0 (2026-10-04) — ปรับตามรายงานบทที่ 1–5

| ประเด็น | v1.3 (เดิม) | ✅ v2.0 (ตามรายงาน) |
|---|---|---|
| จำนวนตาราง | 25 | **20** (ตาราง 4.2) |
| ภาคเรียน | ตาราง `Term` | `Course.academic_year` + `Course.semester` |
| ผู้สอน | `CourseTeacher` (owner/co_teacher/ta) M2M | **`Course.teacher` FK — 1 วิชา 1 ผู้สอน** ; ผู้ดูแลระบบทำแทนได้ |
| ปิดรายวิชา | ไม่มี archive | **`Course.is_closed`** (ผู้เรียนดูย้อนหลังอย่างเดียว) + action `close_course` |
| รหัสวิชาซ้ำ | unique `(term, code, section)` | **unique `(academic_year, semester, code)`** — ไม่ซ้ำภายในภาคเดียวกัน ; ไม่มี `section` (รายงานเดิมเขียน "ไม่ซ้ำกับวิชาที่ยังไม่ปิด" → ต้องแก้รายงาน) |
| รหัสเข้าร่วม | `self_enroll_enabled`, `invite_code` | **`join_code_enabled`, `join_code`** (สุ่ม แยกจากรหัสวิชา สร้างใหม่ได้) |
| สมัครใช้งาน | สมัครเอง + ยืนยันอีเมล (`EmailVerificationToken`, `is_email_verified`) | **ไม่มี** — ผู้ดูแลระบบสร้างทุกบัญชี |
| ชื่ออังกฤษ | `first_name_en`, `last_name_en` | ไม่มี |
| Enrollment | status 4 ค่า + `method` | **`active` / `dropped`** ; `enrolled_by` null = เข้าร่วมด้วยรหัส |
| Content | `available_from`, `video_source`, `video_url` | ไม่มี — วิดีโออัปโหลดใช้ `file_url`, YouTube ใช้ `external_url` |
| Quiz | `is_timed`, `attempt_policy`, `max_score`, `shuffle_questions`, `show_correct_answers` | **`time_limit_minutes` null = ไม่จับเวลา ; `max_attempts` 1 = ครั้งเดียว / >1 = เก็บสูงสุด** ; คะแนนเต็ม = Σ points |
| dropdown | เลือก 1 ตัว (เหมือน mcq) | **หลายช่องว่าง `[1]`, `[2]`** + `Choice.blank_no` ; คิดคะแนนตามสัดส่วนช่องที่ถูก |
| short_answer | auto (`accepted_answers`) หรือ manual | **ผู้สอนตรวจเองเสมอ** |
| Question | `explanation`, `shuffle_choices`, `accepted_answers`, `manual_grading` | ไม่มี |
| Answer | `selected_choice`, `graded_by`, `graded_at` | ไม่มี |
| QuizAttempt | `max_score` snapshot, soft delete | ไม่มี |
| ส่งช้า | `accept_with_penalty` + หัก % อัตโนมัติ + `accept_until` | **`accept_late` — ทำเครื่องหมายอย่างเดียว ผู้สอนหักเอง** |
| ส่งซ้ำ | แถวใหม่ต่อครั้ง (`attempt_number`, `is_latest`) | **1 ระเบียนต่อคน — แทนที่ไฟล์เดิม** ก่อนกำหนดส่งและก่อนตรวจ |
| Submission | `draft`/`returned`, `text_response`, `raw/penalty/final_score`, `days_late` | **`submitted`/`graded`, `note`, `score`** |
| ข้อจำกัดไฟล์งาน | `allowed_file_types`, `max_file_size_mb`, `max_files`, `allow_resubmission`, `available_from` | ไม่มีใน Assignment |
| GradeItem | `source_type`, `weight_within_category`, `is_published` | ไม่มี — ที่มาดูจาก FK ; ถ่วงตาม `max_score` ; ผู้เรียนเห็นคะแนนทันที |
| คะแนนรวม | `CourseGrade` cache บังคับมี | **คำนวณสดทุกครั้ง ไม่เก็บ** |
| ลบข้อมูล | soft delete `Submission`/`QuizAttempt`/`Score` | **ไม่มี soft delete** ; ลบ quiz/งานที่มีข้อมูลผู้เรียนไม่ได้ → ยกเลิกเผยแพร่ |
| ประกาศ | `is_pinned` + `AnnouncementRead` | ไม่มี |
| แจ้งเตือน | `Notification` (web) | ไม่มี |
| AuditLog | `impersonated_by`, `context` ; action รวม `login`/`logout`/`publish`/`regrade` | ไม่มี 2 field นั้น ; action = 9 ค่าตาม §10 ; จำลองมุมมองแบบดูอย่างเดียว |
| ออกจากระบบ | — | blacklist Refresh Token (Simple JWT `token_blacklist`) |

### v2.1 (2026-10-04) — ตัดสินประเด็นที่รายงานไม่ระบุชัด

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| ลบ Quiz/Assignment | ลบจริงได้เฉพาะที่ไม่เคยเผยแพร่ (ไม่มี `GradeItem` + ไม่มีข้อมูลผู้เรียน) ; เคยเผยแพร่ → ยกเลิกเผยแพร่ | ไม่จำเป็น (รายงานเข้มน้อยกว่า ไม่ขัด) |
| `matching` | คะแนนบางส่วนตามสัดส่วนคู่ที่ถูก (เหมือน dropdown) | **ควรเติม** ใน UC-16 ขั้นที่ 5 |
| ช่องที่ยังไม่มีคะแนน | **ไม่นับ** ในคะแนนรวม (นับเฉพาะช่องที่มีคะแนนแล้ว) | **ควรเติม** ในคำอธิบายตาราง 4.17/4.18 |
| หมวดที่ยังไม่มีคะแนนเลย | แสดง **2 ตัวเลข**: ผลการเรียนตอนนี้ (% เทียบเฉพาะหมวดที่มีคะแนน) + คะแนนสะสม (จาก 100) | **ควรเติม** ในตาราง 4.17, UC-18, หน้าจอ 5.2 / 5.9 |
| รหัสวิชาซ้ำ | unique `(academic_year, semester, code)` | **ต้องแก้** ตาราง 4.4 + UC-07 Alternate Flow |
| regrade | ไม่ทำใน MVP (§13) | ไม่ต้อง |
| ข้อจำกัดไฟล์ / ผู้ให้บริการเก็บไฟล์ | **ยังไม่กำหนด** (อาจเปลี่ยน cloud) — field เป็นกลาง (`file_url` + metadata) — *ผู้ให้บริการตัดสินแล้วใน v2.2* | ไม่ต้อง (รายงานเขียนกลางอยู่แล้ว) |
| ผู้สอนของวิชาที่ admin สร้าง | admin ต้องเลือกผู้สอน (`role=teacher`) ; เปลี่ยน `teacher` ได้เฉพาะ admin | **ควรเติม** ใน UC-07 |
| action `delete` | บันทึกเมื่อลบจริง: Quiz, Assignment, Module, Content, Announcement, GradingCategory, GradeItem กรอกเอง | **ควรเติม** "การลบข้อมูล" ในคำอธิบายตาราง 4.21 + §3.2 ข้อ 11 |
| รหัสผ่านแรก / ลืมรหัส | ผู้ดูแลระบบตั้งรหัสชั่วคราว + รีเซ็ตให้เมื่อลืม ; ผู้ใช้เปลี่ยนเองที่ UC-02 | ควรเติมใน UC-04 (ไม่บังคับ) |
| สร้างบัญชีจาก CSV | อยู่ใน MVP (ย้ายออกจาก §13) — ไม่แก้ schema | **ควรเติม** ใน UC-04 |
| ข้อความยาว | เก็บเป็น Markdown, render แบบ sanitize | ไม่ต้อง |
| ฟิลด์ไฟล์ (`file_url`, `avatar_url`) | **เก็บตำแหน่งไฟล์** ไม่เก็บลิงก์เต็ม — ระบบสร้างลิงก์ตอนเรียกใช้ (เปลี่ยน cloud ไม่ต้องแก้ข้อมูล) | **ควรแก้** คำอธิบาย + ตัวอย่างข้อมูลในตาราง 4.3 (`avatar_url`), 4.6, 4.14, 4.16 เป็น "ตำแหน่งไฟล์บนบริการจัดเก็บไฟล์ภายนอก (ระบบสร้างลิงก์ให้เมื่อเรียกใช้)" |

### v2.2 (2026-10-10) — ผู้ให้บริการเก็บไฟล์ + การปิดแบบทดสอบที่หมดเวลา

ที่มา: ผู้ใช้เลือกแผน deploy แบบฟรี (Render + Supabase + Backblaze B2 + UptimeRobot — รายละเอียดใน `docs/decisions/deploy.md`) ; **ไม่เปลี่ยนโครงสร้างตาราง**

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| ผู้ให้บริการเก็บไฟล์ | **Backblaze B2** (เบื้องต้น เปลี่ยนได้) ต่อผ่าน `django-storages` แบบ S3 ; bucket แบบ Private + ลิงก์ชั่วคราว ; ช่วงพัฒนาเก็บในเครื่อง — ข้อจำกัดชนิด/ขนาดไฟล์**ยังไม่กำหนด** (ตัดสินตอนก้อน 1 และ 4/6) — *รูปประจำตัวตัดสินแล้วใน v2.3* | ไม่ต้อง (รายงานเขียนกลางว่า "บริการจัดเก็บไฟล์ภายนอก") — ระบุชื่อผู้ให้บริการได้ในรายงานฉบับสมบูรณ์ |
| ปิด attempt ที่หมดเวลา | **lazy ตอนมีการเข้าถึงเท่านั้น** (ตัดทางเลือก scheduled job) ; บันทึก `submitted_at = due_at` ; ทุกจุดที่อ่านผลต้อง finalize ก่อน — เหตุผล: host ฟรีไม่มี worker/cron และผลลัพธ์ที่ผู้ใช้เห็นเหมือนส่งตรงเวลา | ไม่จำเป็น (รายงาน UC-16 บอกแค่ "ส่งอัตโนมัติเมื่อหมดเวลา" ไม่ระบุวิธี) |

### v2.3 (2026-10-10) — บัญชี / การเข้าสู่ระบบ / รูปประจำตัว (ก้อน 1)

ที่มา: ผู้ใช้ตอบคำถามก่อนเริ่มก้อน 1 (UC-01, UC-02) ; **ไม่เปลี่ยนโครงสร้างตาราง**

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| อีเมล | เก็บเป็น**ตัวพิมพ์เล็กเสมอ** + กันซ้ำแบบไม่สนตัวพิมพ์ใหญ่/เล็ก (`A@x.com` = `a@x.com`) | ไม่ต้อง |
| บอกว่าบัญชีถูกระงับ | บอก**เฉพาะเมื่อกรอกรหัสผ่านถูก** — รหัสผิดได้ข้อความรวมเหมือนกรณีอื่น (ไม่เปิดเผยว่าบัญชีมีอยู่/ถูกระงับ) | ไม่ต้อง (รายงาน W1 บอกแค่ "แจ้งว่าเข้าสู่ระบบไม่ได้") |
| จำกัดการลองรหัสผ่าน | **ไม่จำกัด**ใน MVP — ทบทวนอีกครั้งตอน deploy (`docs/decisions/deploy.md`) | ไม่ต้อง |
| บังคับเปลี่ยนรหัสชั่วคราว | **ไม่บังคับ** — ผู้ใช้เปลี่ยนเองที่หน้าข้อมูลส่วนตัว (ตามรายงาน ; ไม่เพิ่ม field) | ไม่ต้อง |
| กฎรหัสผ่าน | กฎมาตรฐานของ Django 4 ข้อ: ยาว ≥ 8 ตัว, ไม่ใช่รหัสยอดนิยม, ไม่เป็นตัวเลขล้วน, ไม่คล้ายชื่อ/อีเมล | ควรระบุใน UC-02 ของรายงานฉบับสมบูรณ์ |
| เปลี่ยนรหัสผ่าน | ต้องกรอกรหัสเดิม ; สำเร็จแล้ว**อุปกรณ์อื่นออกจากระบบทั้งหมด** (เหลือเครื่องที่ใช้อยู่) | ไม่ต้อง |
| แก้อีเมล | **ไม่ต้องกรอกรหัสผ่าน** (ไม่มีระบบรีเซ็ตรหัสทางอีเมล จึงไม่ใช้ยึดบัญชีได้) ; ตรวจซ้ำ/รูปแบบ | ไม่ต้อง |
| รูปประจำตัว | **JPG / PNG / WebP ไม่เกิน 2 MB** ; ตรวจว่าเป็นรูปจริง ; ย่อให้ไม่เกิน **512×512** แล้วบันทึกเป็นไฟล์ใหม่ (ลบข้อมูลแฝง เช่น GPS) ; ไม่มีครอป (แสดงวงกลม) ; ไม่มีรูป → ตัวอักษรย่อชื่อ | ควรระบุข้อจำกัดไฟล์ใน UC-02 ของรายงานฉบับสมบูรณ์ |

### v2.4 (2026-10-12) — จัดการบัญชีผู้ใช้ / นำเข้า CSV / AuditLog (ก้อน 2)

ที่มา: ผู้ใช้ตอบคำถามก่อนเริ่มก้อน 2 (UC-04) ; **ไม่เปลี่ยนโครงสร้างตาราง** (สร้างตาราง `AuditLog` ตามสเปก §10) ; รายละเอียดทั้งหมดอยู่ใน `docs/decisions/block-2.md`

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| ระงับ/เปลี่ยนบทบาทตัวเอง | ผู้ดูแลระบบทำกับบัญชีตัวเองไม่ได้ + ต้องเหลือผู้ดูแลระบบที่ใช้งานได้อย่างน้อย 1 คน | ควรระบุใน UC-04 ของรายงานฉบับสมบูรณ์ |
| รหัสผ่านชั่วคราว | ผู้ดูแลระบบพิมพ์เองหรือกด "สุ่มรหัส" ; ใช้กฎรหัสผ่านเดียวกับ UC-02 | ไม่ต้อง |
| นำเข้า CSV | ตรวจทั้งไฟล์ก่อน ; ผิดแม้แถวเดียว = ไม่นำเข้า ; ถูกทั้งไฟล์ = สร้างทุกแถวพร้อมกัน (transaction) ; สร้างได้เฉพาะผู้สอน/ผู้เรียน ; รับ UTF-8 และ TIS-620 ; ≤ 1 MB / ≤ 500 แถว | ควรระบุขั้นตอนตรวจก่อนนำเข้าใน UC-04 |
| ไฟล์รหัสผ่านหลังนำเข้า | server ไม่เก็บรหัส — ส่งกลับครั้งเดียว ดาวน์โหลดได้เฉพาะตอนอยู่หน้านั้น | ไม่ต้อง |
| ยืนยันก่อนระงับ | ต้องยืนยัน ; เปิดใช้งานไม่ต้องยืนยัน | ไม่ต้อง |
| วิธีบันทึก AuditLog | **ยกเลิก marker `Auditable`** → เรียก `log_action()` เองในจุดที่ต้องบันทึก (ต้องรู้ผู้กระทำจากคำขอ ; การแก้ข้อมูลตัวเอง UC-02 ไม่บันทึก) ; `changes` ของรหัสผ่านเก็บเป็น `"***"` เสมอ ; บันทึกแก้/ลบไม่ได้ | ไม่ต้อง (รายงานไม่ได้ระบุกลไก) |
| เปลี่ยนบทบาทผู้ใช้ (ขั้น 2.3) | ไม่บังคับออกจากระบบ — สิทธิ์ตรวจจากบทบาทในฐานข้อมูลทุกคำขอ จึงมีผลทันที | ไม่ต้อง |
| คอลัมน์ `role` ใน CSV (ขั้น 2.4) | รับ `teacher` / `student` / `ผู้สอน` / `ผู้เรียน` ไม่สนตัวพิมพ์ ; `admin` / `ผู้ดูแลระบบ` = ผิด | ควรระบุรูปแบบไฟล์ใน UC-04 |
| เข้ารหัสรหัสชั่วคราวจาก CSV (ขั้น 2.4) | ใช้ตัวเข้ารหัสแบบเบา (PBKDF2 2,000 รอบ) เพราะตัวหลักช้าเกินสำหรับ 500 คนบนเครื่องฟรี — รหัสสุ่ม 12 ตัวยังเดาไม่ได้ ; เปลี่ยนเป็นตัวหลักอัตโนมัติตอนเข้าสู่ระบบครั้งแรก ; ไม่เพิ่ม field | ไม่ต้อง |
| ตัวอย่างก่อนนำเข้า CSV (ขั้น 2.7) | ผลตรวจไฟล์ (`import/validate/`) มีช่อง `preview` = 5 แถวแรกที่จะนำเข้า (ค่าที่ตรวจแล้ว) เมื่อถูกทุกแถว ; มีแถวผิด = `[]` — หน้าเว็บไม่ต้องอ่านไฟล์เอง ; ไม่เปลี่ยนตาราง | ไม่ต้อง |
| ผู้ดูแลระบบแก้บัญชีตัวเอง (ขั้น 2.3) | ผ่านหน้าจัดการผู้ใช้แก้ชื่อ/อีเมล/รหัสได้และ**จด AuditLog** ; รีเซ็ตรหัสตัวเองไม่ได้ (ใช้ UC-02) ; แก้ที่หน้าข้อมูลส่วนตัว (UC-02) ไม่จด | ไม่ต้อง |

### v2.5 (2026-10-15) — รายวิชา / การลงทะเบียน / ปิดรายวิชา (ก้อน 3)

ที่มา: ผู้ใช้ตอบคำถามก่อนเริ่มก้อน 3 (UC-07, UC-08, UC-15) และอนุมัติ wireframe ; **ไม่เปลี่ยนโครงสร้างตาราง** (สร้าง `Course` / `Enrollment` ตามสเปก §4, §6 + constraint ตรวจค่า) ; รายละเอียดทั้งหมดอยู่ใน `docs/decisions/block-3.md`

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| ลบรายวิชา | ลบได้เฉพาะวิชาที่ยังไม่เผยแพร่และไม่เคยมี `Enrollment` (นับ `dropped` ด้วย) → `AuditLog(action=delete)` ; อื่น ๆ ใช้ปิดรายวิชา | ควรระบุใน UC-07 |
| ยกเลิกเผยแพร่ / เปิดรายวิชาคืน | ยกเลิกเผยแพร่ได้ (`is_published` → `False`) ; ปิดแล้วเปิดคืน (`is_closed` → `False`) ได้เฉพาะผู้ดูแลระบบ → `AuditLog(action=update)` ; ระหว่างปิด ผู้สอนแก้ข้อมูลวิชา / รายชื่อ / การเผยแพร่ไม่ได้ | ควรระบุใน UC-07 |
| เพิ่มผู้เรียนหลายคน | API เดียวรับ 1–500 คน (รหัสนักศึกษาหรืออีเมล) ; เพิ่มคนที่ถูกไปก่อน แล้วรายงานที่เหลือเป็นรายการ (ไม่ใช่ทั้งหมดหรือไม่เลยแบบ CSV) ; บัญชีที่ไม่ใช่ผู้เรียน / ถูกระงับ เพิ่มไม่ได้ | ควรระบุใน UC-08 |
| รหัสเข้าร่วม | 8 ตัว (A–Z, 2–9 ตัด 0 O 1 I L) ; เก็บตัวพิมพ์ใหญ่ ; `join_code_enabled=True` ต้องมี `join_code` ; กรอกไม่ผ่านทุกกรณีตอบรหัส error เดียวกัน ; จำกัดจำนวนครั้งที่ลอง | ไม่ต้อง |
| ปีการศึกษา | `academic_year` 2500–2700 (constraint) — กันพิมพ์ ค.ศ. หรือพิมพ์ขาด | ไม่ต้อง |
| ผู้เรียนที่บัญชีถูกระงับ | `Enrollment` ไม่เปลี่ยน ; ยังแสดงในรายชื่อพร้อมป้าย "บัญชีถูกระงับ" | ไม่ต้อง |
| ผู้เรียนที่ถูกถอนกับรหัสเข้าร่วม (ขั้น 3.4 — ผู้ใช้เลือกแบบ ข 2026-10-18) | ผู้เรียนที่ถูกถอนใช้รหัสเข้าร่วมกลับเองไม่ได้ (ตอบรหัส error เดียวกับรหัสผิด) ; เพิ่มกลับได้เฉพาะผู้สอน/ผู้ดูแลระบบ — เปลี่ยนจาก W5 เดิมที่ให้เปิดแถว `dropped` กลับด้วยรหัสได้ | ควรระบุใน UC-15 |

### คงไว้จาก v1.x (รายงานไม่ขัด)

| # | ประเด็น | ✅ สรุป |
|---|---|---|
| 1 | `_th` / `_en` | field เดียวทั้งระบบ ; i18n = UI chrome |
| 2 | Quiz ผูกกับอะไร | `course` บังคับ + `module` ไม่บังคับ |
| 3 | สร้าง `GradeItem` | อัตโนมัติตอน Quiz/Assignment เผยแพร่ + `is_graded=True` |
| 6 | PK | `BigAutoField` ทุกตาราง |
| — | `is_graded` | Quiz/Assignment (default `True`) |
| — | `matching` | ให้คะแนนบางส่วน `points × คู่ถูก/คู่ทั้งหมด` |
| — | timed quiz | `due_at = min(started_at + limit, available_until)` ; บังคับฝั่งเซิร์ฟเวอร์ |
| — | หมวดคะแนน | weight ≠ 100 เตือนไม่บล็อก ; ช่องที่ยังไม่จัดหมวดไม่นับ |
| — | FK hardening | `PROTECT` บนเส้นทางเข้าสู่คะแนน ; User ไม่ลบจริง |
| — | Decimal | `7,2` (คะแนน) / `5,2` (เปอร์เซ็นต์) |

**ปรับภายหลังได้** (migration ปกติ): field ใด ๆ, ตารางใหม่, choice เพิ่ม
**ปรับยาก / เลี่ยง**: เปลี่ยน cardinality ของ FK, เปลี่ยนชนิด PK

### v2.6 (2026-11-06) — เพิ่มผู้เรียนจากไฟล์ + ตรวจรายการก่อนเพิ่ม (ขั้น 3.6)

| เรื่อง | การตัดสินใจ | ต้องแก้รายงาน? |
|---|---|---|
| เพิ่มผู้เรียนจากไฟล์ | รับ `.xlsx` `.csv` `.txt` ≤ 1 MB อ่านในเบราว์เซอร์ ส่งเฉพาะรายการขึ้น server — ไม่เพิ่มตาราง | ใช่ — เพิ่มจากรายงาน |
| ตรวจรายการก่อนเพิ่ม | ไฟล์และการวางต้องผ่านตารางตรวจ (`POST …/enrollments/preview/` อ่านอย่างเดียว) แล้วจึงเพิ่มจริง ; backend ตรวจซ้ำตอนเพิ่ม | ใช่ — เพิ่มจากรายงาน |

### v2.7 (2026-11-15) — หน่วยการเรียน / เนื้อหา / อัปโหลดไฟล์ (ก้อน 4)

ที่มา: ผู้ใช้ตอบคำถามก่อนเริ่มก้อน 4 (UC-09, UC-15) และอนุมัติ wireframe 12 board ; **เพิ่ม 1 field** (`Content.allow_download`) + constraint ตรวจค่า ; รายละเอียดหน้าจออยู่ใน `docs/decisions/block-4.md`

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| ชนิด / ขนาดไฟล์เนื้อหา | เอกสาร PDF, .docx, .pptx, .xlsx, .txt, .py, .zip ≤ 20 MB ; รูป JPG, PNG, WebP, GIF ≤ 20 MB ; เสียง MP3, M4A ≤ 20 MB ; วิดีโอ MP4, WebM ≤ 100 MB (ยาวกว่านี้ใช้ลิงก์ YouTube) ; **ไม่รับ .html / .svg** (รันสคริปต์ในเบราว์เซอร์ได้) ; ตรวจเนื้อไฟล์จริง (magic bytes) ไม่ใช่แค่นามสกุล | ควรระบุใน UC-09 |
| ระบบตั้งชนิดเอง | ผู้สอนไม่ต้องเลือกชนิด — backend ตั้ง `content_type` จากไฟล์ (นามสกุล + เนื้อไฟล์) หรือจากลิงก์ (YouTube → `video` เล่นในหน้า, อื่น ๆ → `link`) ; ชนิดเปลี่ยนภายหลังไม่ได้ (เปลี่ยนไฟล์ได้เฉพาะชนิดเดิม) | ควรระบุใน UC-09 |
| หัวข้อไม่บังคับเมื่ออัปโหลด | ไม่กรอก → ชื่อไฟล์ตัดนามสกุล (ลิงก์ → "วิดีโอจาก YouTube" / ชื่อเว็บไซต์) ; ข้อความยังต้องมีหัวข้อ ; `body` ของชนิดอื่นเป็นคำอธิบายไม่บังคับ — **ไม่เปลี่ยน schema** (`title` ยังบังคับ) | ไม่ต้อง |
| อัปโหลดหลายไฟล์ | เลือก/ลากได้ครั้งละ ≤ 20 ไฟล์ ; 1 ไฟล์ = 1 Content = 1 คำขอ (ส่งทีละไฟล์) ; ไฟล์ที่ใช้ไม่ได้ข้ามไป แล้วรายงานเหตุผลรายไฟล์ ไฟล์อื่นยังอัปโหลด | ควรระบุใน UC-09 |
| ชื่อไฟล์ที่เก็บ | ชื่อสุ่ม `content/<id วิชา>/<uuid>.<นามสกุล>` ; ชื่อเดิมอยู่ใน `file_name` (ใช้ตอนดาวน์โหลด) | ไม่ต้อง |
| ลิงก์ไฟล์ | ลิงก์ชั่วคราว (ราว 1 ชั่วโมง) ผ่าน `FileField.url` — ตอนพัฒนาใช้ `/media/` ในเครื่อง ; ตอน deploy เป็น presigned URL ของ B2 (แก้แค่ตั้งค่า) | ไม่ต้อง |
| ดาวน์โหลดไฟล์ | ผู้เรียนดาวน์โหลดไฟล์ที่อัปโหลดได้ (ได้ชื่อเดิม) ; 🆕 **`allow_download`** ให้ผู้สอนปิดเป็นรายไฟล์ (ค่าเริ่มต้นเปิด) — ปิดแล้วยังดู / เล่นในหน้าได้ แต่ไม่มีลิงก์ดาวน์โหลด (ไม่ได้กันการคัดลอก 100%) ; ลิงก์ / YouTube ไม่มีดาวน์โหลด ; **หลังตรวจขั้น 4.4**: ปิดได้เฉพาะไฟล์ที่เบราว์เซอร์เปิดดูได้ (PDF / รูป / เสียง / วิดีโอ / .txt) ; Word / PowerPoint / Excel / zip / .py เปิดแล้วดาวน์โหลดทันที → ดาวน์โหลดได้เสมอ (กพ1) | ใช่ — เพิ่ม field |
| เผยแพร่ / ลบ | หน่วยและเนื้อหาใหม่ยังไม่เผยแพร่ ; ลบได้ (Content cascade) ต้องยืนยันก่อน → `AuditLog(action=delete)` เฉพาะการลบ ; ลบแถว → ลบไฟล์ตามหลังบันทึกเสร็จ (รวม cascade จากหน่วย / รายวิชา) | ไม่ต้อง |
| จัดลำดับ / ย้ายหน่วย | ปุ่ม ↑ ↓ (ไม่ใช้ลากวาง) ; ย้ายเนื้อหาไปหน่วยอื่น = ต่อท้ายหน่วยใหม่ | ไม่ต้อง |
| เปลี่ยนไฟล์ (ขั้น 4.3 — กธ1) | ไฟล์ใหม่ต้องเป็นชนิดเดิม ; **หัวข้อเดิมคงไว้** (ไม่ตั้งใหม่จากชื่อไฟล์) ; ไฟล์เก่าถูกลบหลังบันทึกเสร็จ | ไม่ต้อง |
| พื้นที่เก็บไฟล์ (ขั้น 4.3 — กน1) | **ไม่จำกัดในระบบ** (ไม่มีโควตาต่อวิชา) ; เก็บไฟล์ไม่สำเร็จ (เช่น B2 ฟรี 10 GB เต็ม — ตั้ง Caps = $0) → แจ้งผู้สอนให้ติดต่อผู้ดูแลระบบ ; วิดีโอยาวแนะนำลิงก์ YouTube | ไม่ต้อง |
| สิทธิ์ | ผู้สอนเจ้าของวิชาจัดการได้ ; **ผู้ดูแลระบบดูอย่างเดียว** (รายงานตาราง 3.1 — ผู้ดูแลระบบไม่จัดการเนื้อหา) ; วิชาที่ปิดแล้ว ผู้สอนแก้ไม่ได้ ผู้เรียนยังดูได้ ; ผู้เรียนเห็นเฉพาะหน่วย**และ**เนื้อหาที่เผยแพร่ในวิชาที่เผยแพร่แล้ว | ไม่ต้อง |

### v2.8 (2026-11-25) — ชื่อในหน้า `/admin/` ตรงกับเอกสารและฐานข้อมูลจริง

ที่มา: ผู้ใช้เปิดหน้า `/admin/` แล้วพบว่าชื่อเป็นภาษาไทย (เช่น "รายวิชา", "ชื่อหน่วยการเรียน") จึงเทียบกับชื่อในเอกสารนี้และชื่อตารางจริงไม่ได้ ; **ไม่เปลี่ยน schema** — migration ที่เพิ่ม (`*_admin_labels_match_docs.py`) เปลี่ยนแค่ชื่อที่แสดง ไม่มีคำสั่ง SQL

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| ชื่อตาราง / กลุ่ม | ผู้ใช้เลือกแบบผสม: ตาราง = `"ชื่อ model (ชื่อตารางจริง)"` เช่น `"Course (academics_course)"` ; กลุ่ม = ชื่อ app เช่น `academics` — เทียบได้ทั้งกับรายงานบทที่ 4 (ชื่อ model) และ psql (ชื่อตาราง) ; ทางเลือกที่ไม่เลือก: ชื่อ model อย่างเดียว (ไม่เห็นชื่อตารางจริง), ชื่อตารางจริงอย่างเดียว (อ่านยาก ไม่ตรงกับรายงาน) | ไม่ต้อง |
| ชื่อคอลัมน์ | ผู้ใช้เลือกให้เปลี่ยนด้วย: ชื่อ field ตรงตัว เช่น `is_published` (หน้าแก้ไขของ Django แสดงอักษรตัวแรกเป็นตัวใหญ่ เช่น "Is_published") ; field ที่ได้จากคลาสของ Django (`password`, `last_login`, `is_superuser`, `groups`, `user_permissions`) คงชื่อภาษาอังกฤษของ Django ไว้ ไม่ประกาศ field ซ้ำ ; คำอธิบายภาษาไทยของแต่ละ field ยังอยู่ใน comment เหนือ field ใน `models.py` | ไม่ต้อง |
| หน้าจอของผู้ใช้ไม่เปลี่ยน | ชื่อเหล่านี้ใช้เฉพาะหน้า `/admin/` (สำหรับนักพัฒนา) — หน้าเว็บจริงใช้ข้อความจาก `th.ts` และ API ส่ง error เป็นรหัส จึงไม่ได้รับผลกระทบ | ไม่ต้อง |

### v2.9 (2026-11-29) — แสดง `id` ให้เห็นในเอกสารและหน้า `/admin/`

ที่มา: ผู้ใช้เทียบตาราง User กับรายงานตาราง 4.3 (แถวแรกคือ `id`) แล้วไม่เห็น `id` ทั้งในเอกสารนี้และหน้า `/admin/` — ตรวจฐานข้อมูลจริงแล้ว **`id` มีอยู่ทุกตาราง** (Django สร้างให้เอง) แค่ไม่ได้แสดง ; **ไม่เปลี่ยน schema**

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| เอกสารนี้ | ผู้ใช้เลือกให้เพิ่มแถว `id` บนสุดของตาราง field ทั้ง 20 ตาราง (§3) ให้อ่านเทียบกับรายงานบทที่ 4 ได้ทีละแถว ; คำอธิบายใช้ตามรายงาน (เช่น "รหัสประจำตัวผู้ใช้") ; `database-fields.md` / `database-erd.md` มี `id` อยู่แล้ว ไม่ต้องแก้ | ไม่ต้อง |
| หน้า `/admin/` | ผู้ใช้เลือกให้ทุกตารางแสดงคอลัมน์ `id` เป็นคอลัมน์แรก — ช่อง FK (เช่น `teacher_id`, `student_id`) เก็บแค่เลข จึงเทียบได้ทันทีว่าชี้ไปแถวไหน ; กดเปิดรายละเอียดได้ทั้ง `id` และคอลัมน์ที่กดได้เดิม (`list_display_links`) ; หัวคอลัมน์แสดงเป็น "ID" ตามที่ Django ตั้งให้ field ที่สร้างเอง (ไม่ประกาศ `id` ซ้ำในทุก model เพื่อเปลี่ยนแค่ตัวพิมพ์) ; ตารางใหม่ที่ลืมใส่ → `common/tests/test_admin_names.py` แดง | ไม่ต้อง |
| หน้า `/admin/` ของ User | ผู้ใช้ขอให้หน้ารายชื่อแสดง `avatar_url`, `created_by`, `date_joined` ด้วย (เรียงตามรายงานตาราง 4.3) ; `created_by` แสดงเป็นอีเมลผู้สร้าง | ไม่ต้อง |
| ขนาดไฟล์ในหน้า `/admin/` | `file_size` เก็บเป็น**ไบต์**ตามรายงาน (ได้ค่าแม่นยำ ไม่มีทศนิยม) แต่ตัวเลขยาวอ่านยาก → ผู้ใช้เลือกให้แสดง `"ค่าดิบ (ขนาดอ่านง่าย)"` เช่น `1812577 (1.7 MB)` — ค่าดิบอยู่หน้าเพื่อเทียบกับฐานข้อมูลได้ ; หัวคอลัมน์ยังเป็น `file_size` ; ใช้ `common/admin_display.py` (คิด 1 KB = 1024 ไบต์ เหมือนหน้าเว็บ) — ตารางที่มี `file_size` ในก้อน 6 ใช้ตัวเดียวกัน | ไม่ต้อง |

### v2.10 (2026-12-01) — ผู้สอนซ่อนหัวข้อเนื้อหาจากผู้เรียนได้

ที่มา: ผู้ใช้ดูหน้ารายวิชาของผู้เรียนแล้วอยากให้อาจารย์เลือกได้ว่าจะซ่อนหัวข้อของเนื้อหาไหม (เช่น รูป / ไฟล์ที่ชื่อหัวข้อซ้ำกับชื่อไฟล์) ; **เพิ่ม 1 field** (`Content.show_title`) ; รายละเอียดหน้าจออยู่ใน `docs/decisions/block-4.md` แถว "ซ่อนหัวข้อ"

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| ระดับที่ตั้งได้ | ผู้ใช้เลือก**ทีละชิ้นเนื้อหา** (field ใน `Content`) — ไม่ใช่ทั้งหน่วย / ทั้งรายวิชา ; ค่าเริ่มต้นแสดง แถวเดิมได้ `True` (migration `content/0004`) | ใช่ — เพิ่ม field ในตาราง 4.6 |
| ซ่อนแบบไหน | ผู้ใช้เลือก**ซ่อนแค่จากสายตา** — หัวข้อยังอยู่ในหน้าสำหรับโปรแกรมอ่านหน้าจอ (ลำดับหัวข้อของหน้าไม่พัง) ; `title` ยังบังคับกรอกและ API ฉบับผู้เรียนยังส่งมา | ไม่ต้อง |
| ตั้งที่ไหน | ผู้ใช้เลือก: หน้าต่างแก้ไข + ตอนเพิ่มข้อความ / ลิงก์ — **ไม่มีในหน้าต่างอัปโหลดหลายไฟล์** (ไฟล์ส่งทันทีที่เลือก) | ใช่ — บทที่ 5 หน้าจอจัดการเนื้อหา (สวิตช์ใหม่) |

### v2.11 (2026-12-12) — หน้าจอเรียก `Module` ว่า "บท"

ที่มา: ผู้ใช้เลือก (คก2) ให้หน้าจอใช้คำว่า **"บท"** แทน "หน่วย / หน่วยการเรียน" ทั้งฝั่งผู้สอนและผู้เรียน ให้เข้ากับหัวข้อ "บทเรียน" ที่ผู้เรียนเห็น ; **ไม่เปลี่ยนตาราง / field** — `Module`, ตาราง `module`, FK `module` คงชื่อเดิม (เปลี่ยนชื่อในฐานข้อมูลเสี่ยงและไม่ได้ช่วยผู้ใช้)

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| คำบนหน้าจอ | 1 หน่วย = **"บท"** ("บทที่ 3", "4 บท") ; ปุ่ม / หน้าต่าง = "เพิ่มบทเรียน", "แก้ไขบทเรียน", "ลบบทเรียน" ; ส่วนรวมของเนื้อหาทั้งวิชา = "บทเรียน" | ใช่ — บทที่ 5 ข้อความบนหน้าจอจัดการเนื้อหา / บทเรียน (รายงานใช้ "หน่วยการเรียน") |
| ชื่อในโค้ด / ฐานข้อมูล / comment | คงเดิม (`Module` = "บท" บนหน้าจอ) ; เอกสารฐานข้อมูลยังเรียกตาราง `module` ว่า "หน่วยการเรียน" ได้ | ไม่ต้อง |

### v2.12 (2026-12-12) — ตารางแบบทดสอบ (ขั้น 5.2)

ที่มา: wireframe ก้อน 5 ที่ผู้ใช้อนุมัติ 2026-11-23 + การตัดสินใจใน `decisions/block-5.md` ; ตาราง app `assessments` สร้างจริงใน migration `assessments/0001`

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| ตารางใหม่ `QuestionMedia` | ไฟล์ประกอบโจทย์ ข้อละ ≤ 3 (รูป / วิดีโอ / YouTube) — ขร3 + ขศ2 + ขล1 → **21 ตาราง** | ใช่ — เพิ่มตารางในบทที่ 4 (ตาราง 4.2 + ตารางรายละเอียด) |
| รูปของตัวเลือก / ฝั่งซ้ายจับคู่ | `Choice.image_url` + `image_alt` ; `MatchingPair.left_image_url` + `left_image_alt` ; รูปที่ไม่มีข้อความต้องมีคำอธิบายรูป | ใช่ — ตาราง 4.9 / 4.10 |
| ตัวหลอกของข้อจับคู่ | `MatchingPair.is_distractor` ; คำตอบฝั่งขวาซ้ำได้ (แสดงตัวเดียว) ; `Answer.response` ของจับคู่เก็บ**ข้อความ**ที่เลือก | ใช่ — ตาราง 4.10 / 4.12 |
| ข้อเติมคำ | โจทย์เก็บ `{{1}}` `{{2}}` (เดิมรายงาน / v2.x ใช้ `[1]`) ; คำตอบ + ตัวหลอกอยู่ใน `Choice` (คจ1 — เฉลยไม่ปนในโจทย์) | ใช่ — ตาราง 4.8 |
| การตั้งค่าใหม่ของ Quiz | `shuffle_questions`, `shuffle_choices`, `show_question_results` (ย้ายจาก §13), `published_at` (เคยเผยแพร่ไหม) | ใช่ — ตาราง 4.7 |
| ลำดับที่สุ่มต่อการทำ | `QuizAttempt.layout` (JSONB) + กำลังทำได้ครั้งละ 1 ครั้ง (unique แบบมีเงื่อนไข) | ใช่ — ตาราง 4.11 |
| หมวดคะแนน | `Quiz.grading_category` / `is_graded` ยังไม่สร้าง — เพิ่มในก้อน 7 (ขด1) | ไม่ต้อง |
| ลำดับการทำงาน | ตารางรองรับครบ 5 ชนิด (คฌ1) แต่ API / หน้าจอของเติมคำ + อัตนัยแบบสั้นทำหลังก้อน D (คซ1) | ไม่ต้อง |

### v2.13 (2026-12-12) — คะแนน 0 ได้ + ปรนัย 2–6 ตัวเลือก (ขั้น 5.3)

ที่มา: ผู้ใช้เลือก คฏ2 และ คฎ2 ระหว่างวางแผนขั้น 5.3 (`decisions/block-5.md`)

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| คะแนนต่อข้อ | `Question.points` ≥ 0 (เดิม v2.12 > 0 — migration `0002`) ; 0 = ข้อฝึกหัดไม่คิดคะแนน ; **เผยแพร่ได้เมื่อคะแนนเต็มทั้งชุด > 0** (ตรวจใน API — กันสมุดคะแนนหารด้วยศูนย์) (คฏ2) | ใช่ (รายงานไม่ได้ระบุ — เพิ่มคำอธิบาย) |
| จำนวนตัวเลือกของข้อปรนัย | **2–6 ตัวเลือก** ค่าเริ่มต้น 4 (เดิมรายงาน "ปรนัย 4 ตัวเลือก") ; ถูก 1 ตัว ; ตรวจใน API — ตารางไม่เปลี่ยน (`Choice` เก็บกี่แถวก็ได้) (คฎ2) | ใช่ |

### v2.14 (2026-12-13) — สถานะการทำแบบทดสอบไม่มี "ตรวจแล้ว" (ขั้น 5.4)

ที่มา: ผู้ใช้เลือก คฒ1 ระหว่างวางแผนขั้น 5.4 (`decisions/block-5.md`)

| ประเด็น | ✅ สรุป | ต้องแก้รายงาน? |
|---|---|---|
| `QuizAttempt.status` | เหลือ `in_progress` / `submitted` / `auto_submitted` (เอา `graded` ออก — migration `0003`) ; ตรวจเสร็จหรือยังดูจาก `score` + `graded_at` (ว่าง = รอตรวจ) — เดิมเปลี่ยนเป็น `graded` แล้วข้อมูลว่า "ส่งเอง / หมดเวลาส่งให้" หาย ซึ่งหน้าผลต้องแสดงป้าย "ส่งอัตโนมัติเมื่อหมดเวลา" (คฒ1) | ใช่ — ตาราง 4.11 |

### Index ที่ต้องเพิ่มตอน implement

`Course(academic_year, semester, code)` (unique) · `Enrollment(student, status)` · `Enrollment(course, status)` · `Content(module, order)` · `Module(course, order)` · `QuizAttempt(quiz, student)` + unique `(quiz, student)` เมื่อ `in_progress` · `Question(quiz, order)` · `AuditLog(content_type, object_id)` · `Score(grade_item)`

---

## 12. ERD

ดูไฟล์ [`database-erd.md`](./database-erd.md) (diagram Mermaid แยกตามกลุ่มเดียวกับรายงานภาพที่ 4.1–4.6)

---

## 13. สิ่งที่ตั้งใจ "ไม่ทำ" ใน MVP (retrofit ได้)

| ฟีเจอร์ | วิธีเพิ่มทีหลัง | ต้นทุน |
|---|---|---|
| **ผู้สอนหลายคน / TA ต่อรายวิชา** | ตารางเชื่อม `CourseTeacher(course, user, course_role)` แทน `Course.teacher` | 🟡 กลาง (เปลี่ยน cardinality + permission) |
| **ตารางภาคเรียนแยก (`Term`)** | ตาราง `Term` + FK จาก Course ; migrate จาก `academic_year`/`semester` | 🟢 ต่ำ |
| **สมัครใช้งานเอง + ยืนยันอีเมล / ลืมรหัสผ่าน** | `User.is_email_verified` + ตาราง `EmailVerificationToken` | 🟢 ต่ำ |
| **แจ้งเตือนรายบุคคล / สถานะอ่านประกาศ / ปักหมุด** | ตาราง `Notification`, `AnnouncementRead` ; `Announcement.is_pinned` | 🟢 ต่ำ |
| **หักคะแนนส่งช้าอัตโนมัติ / เส้นตายเด็ดขาด** | `Assignment.penalty_percent_per_day`, `penalty_max_percent`, `accept_until` ; `Submission.raw_score` / `final_score` | 🟢 ต่ำ |
| **เก็บประวัติการส่งงานทุกครั้ง** | `Submission.attempt_number` + `is_latest` (เลิก unique `(assignment, student)`) | 🟡 กลาง |
| **ข้อจำกัดไฟล์ต่องาน** | `Assignment.allowed_file_types`, `max_file_size_mb`, `max_files` | 🟢 ต่ำ |
| **ตั้งเวลาปล่อยเนื้อหา** | `Content.available_from` | 🟢 ต่ำ |
| **แสดงเฉลย / ตั้งเวลาแสดงเฉลย, คำอธิบายเฉลย** (สลับข้อ / ตัวเลือก และแสดงถูก-ผิดรายข้อ ย้ายเข้าสเปกหลักแล้ว — v2.12) | `Quiz.show_correct_answers` ; `Question.explanation` | 🟢 ต่ำ |
| **ตรวจอัตนัยแบบสั้นอัตโนมัติ** | `Question.accepted_answers` + normalize แบบ Thai-aware | 🟢 ต่ำ |
| **น้ำหนักรายช่องในหมวด / เผยแพร่คะแนนเป็นรายช่อง** | `GradeItem.weight_within_category`, `is_published` | 🟢 ต่ำ |
| **cache คะแนนรวม** | ตาราง `CourseGrade` ที่ refresh จากสูตร §9 | 🟢 ต่ำ |
| **ลบงานที่ส่ง/การทำแบบทดสอบแบบกู้คืนได้** | `SoftDeleteModel` (`deleted_at`, `deleted_by`) + conditional unique | 🟡 กลาง |
| **แก้เฉลยหลังมีคนทำ (regrade)** | action `regrade` ปลดล็อก + recompute + `AuditLog` | 🟢 ต่ำ |
| **Content progress tracking** | ตาราง `ContentProgress(content, student, first_viewed_at, completed_at)` | 🟢 ต่ำ |
| **การผ่อนผันรายคน** | ตาราง `QuizException(quiz, student, extra_time_minutes, extra_attempts, available_until_override)` | 🟢 ต่ำ |
| **งานกลุ่ม** | `AssignmentGroup` + `AssignmentGroupMember` ; `Submission.group` | 🟡 กลาง |
| **เกรดตัวอักษร / GPA** | ตาราง `GradeScale` + mapping `%` → เกรด | 🟡 กลาง |

