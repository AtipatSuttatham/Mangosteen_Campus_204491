# มาตรฐาน API — Mangosteen Campus

> กติกากลางที่ API ทุกตัวต้องใช้ (วางในขั้น 0.5) — อ่านก่อนสร้าง/เรียก API ของทุกฟีเจอร์
> ใช้คู่กับ [`database.md`](./database.md) (โครงสร้างข้อมูล) และ [`database-guide.md`](./database-guide.md) (workflow)

---

## 1. ที่อยู่ (URL)

| ที่อยู่ | ใช้ทำอะไร |
|---|---|
| `/api/health/` | ตรวจสุขภาพระบบ (ของระบบ ไม่ขึ้นกับเวอร์ชัน) |
| `/api/v1/...` | **API ของฟีเจอร์ทั้งหมด** เช่น `/api/v1/courses/` |
| `/api/...` อื่น ๆ ที่ไม่มีอยู่จริง | ตอบ **404 แบบ JSON** (`{"code": "not_found"}`) ไม่ใช่หน้า HTML |
| `/admin/` | หน้า Django admin (นักพัฒนา) |

- เพิ่มเส้นทางของแต่ละ app ใน `api_v1_patterns` ที่ `backend/config/urls.py`
  ```python
  api_v1_patterns = [
      path("auth/", include("accounts.urls")),
  ]
  ```
- **`id` ของผู้ใช้เป็นข้อความ** = `student_or_staff_id` (ขั้น PK.2) เช่น `/api/v1/admin/users/T00001/` ; รับเฉพาะ A–Z และ 0–9 ไม่เกิน 20 ตัว รูปแบบอื่น (รวมตัวพิมพ์เล็ก) ได้ 404 ; **ห้ามแปลงเป็นตัวเลข** เพราะเลข 0 ข้างหน้าจะหาย
- **`id` ของรายวิชาเป็นข้อความ** = `course_id` รูปแบบ `รหัสวิชา-ภาค-ปี` (ขั้น PK.3) เช่น `/api/v1/courses/204111-1-2569/` ; รูปแบบอื่นได้ 404 ; ไม่ต้องแยกข้อความเอง — คำตอบมี `code`, `semester`, `academic_year` ให้แล้ว ; กติกาอยู่ใน [`decisions/primary-key.md`](./decisions/primary-key.md)
- ลงท้ายที่อยู่ด้วย `/` เสมอ (ตามธรรมเนียม Django) เช่น `/api/v1/courses/204111-1-2569/`
- ฝั่ง frontend เรียกผ่าน `apiFetch('/courses/')` — ต่อ `/api/v1` ให้อัตโนมัติ

## 2. รูปแบบข้อมูล

- ส่งและรับเป็น **JSON** เท่านั้น
- เวลา: ข้อความรูปแบบ ISO 8601 เป็น **UTC** เช่น `"2026-07-25T16:59:00Z"` — frontend แสดงเป็นเวลาไทยผ่าน `formatDateTime()`
- ชื่อช่องข้อมูล: **snake_case ทั้งระบบ** (ผู้ใช้ตัดสินในขั้น 0.5) — ใช้ชื่อเดียวกับ field ใน [`database.md`](./database.md) ทุกตัว เช่น `is_published`, `file_url`, `max_attempts`
  - **ไม่มีตัวแปลงชื่อ** ระหว่าง backend กับ frontend — ชนิดข้อมูลใน TypeScript ใช้ชื่อ snake_case ตรงตาม JSON
  - ตัวอย่าง: `{ "id": "204111-1-2569", "code": "204111", "is_published": true, "join_code_enabled": false }`
- **รายการที่แบ่งหน้า** (ขั้น 2.3 — `common/pagination.py`, ตั้งเป็นค่าเริ่มต้นของทั้งระบบ): หน้าละ **20** รายการ ขอหน้าด้วย `?page=N` (เริ่มที่ 1) ; ขอหน้าที่ไม่มีอยู่ → 404 `not_found`
  - รูปแบบ: `{ "count": 134, "next": "…?page=3", "previous": "…?page=1", "results": [ … ] }` — `count` = จำนวนทั้งหมดทุกหน้า ; หน้าแรก `previous` = `null`, หน้าสุดท้าย `next` = `null`

## 3. รูปแบบ error กลาง

**ทุก error** จาก API ออกมาหน้าตาเดียวกัน:

```json
{
  "code": "validation_error",
  "detail": "Invalid input.",
  "fields": { "name": ["required"], "address.city": ["required"] }
}
```

| ช่อง | มีเมื่อไร | ความหมาย |
|---|---|---|
| `code` | ทุกครั้ง | **รหัส error** (ภาษาอังกฤษตัวเล็ก คั่นด้วย `_`) — frontend ใช้แปลเป็นข้อความไทย |
| `detail` | ทุกครั้ง | คำอธิบายภาษาอังกฤษ **สำหรับนักพัฒนาเท่านั้น — frontend ห้ามแสดงให้ผู้ใช้** |
| `fields` | `validation_error` และ `csv_missing_columns` | รหัส error รายช่อง `{ชื่อช่อง: [รหัส, ...]}` ; ช่องซ้อนชั้นใช้จุด (`address.city`), รายการหลายแถวใช้ลำดับ (`items.1.qty`), error ที่ไม่ผูกกับช่องใดอยู่ใต้ `non_field_errors` |
| `report` | เฉพาะ `csv_invalid` | รายงานแถวที่ผิดของไฟล์ CSV (§7.4) |

### 3.1 รหัส error รวม (ช่อง `code`)

| HTTP | `code` | เกิดเมื่อ | ข้อความไทย (`th.ts` → `errors`) |
|---|---|---|---|
| 400 | `validation_error` | กรอกข้อมูลผิด (ดูรายช่องใน `fields`) | ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง |
| 401 | `not_authenticated` | ยังไม่เข้าสู่ระบบ | กรุณาเข้าสู่ระบบ |
| 401 | `authentication_failed` | token ผิด/หมดอายุ | การยืนยันตัวตนไม่สำเร็จ กรุณาเข้าสู่ระบบอีกครั้ง |
| 403 | `permission_denied` | ไม่มีสิทธิ์ | คุณไม่มีสิทธิ์ทำรายการนี้ |
| 404 | `not_found` | ไม่พบข้อมูล / ที่อยู่ไม่มีจริง | ไม่พบข้อมูลที่ต้องการ |
| 405 | `method_not_allowed` | ใช้ method ผิด | ไม่สามารถทำรายการนี้ได้ |
| 413 | `request_too_large` | คำขอใหญ่เกินไฟล์ใดที่ระบบรับ (ไฟล์ใหญ่สุด 100 MB + ส่วนหัว) — ปฏิเสธก่อนรับไฟล์ (`common/request_size.py` — กผ3 ขั้น D.2 ฉ) ; เพดานรายชนิดยังใช้รหัสของแต่ละเรื่อง (เช่น `avatar_too_large`) | ไฟล์มีขนาดใหญ่เกินกว่าที่ระบบรับได้ |
| 415 | `unsupported_media_type` | ส่งข้อมูลรูปแบบที่ที่อยู่นั้นไม่รับ (เช่น ส่งแบบฟอร์มไปที่อยู่ที่รับเฉพาะ JSON — ขั้น 4.3) ; หน้าเว็บของระบบไม่ส่งแบบนี้ เจอได้จากโปรแกรมอื่นหรือบั๊ก | รูปแบบข้อมูลที่ส่งไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง |
| 429 | `throttled` | ส่งคำขอถี่เกินไป | ส่งคำขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่ |
| 500 | `server_error` | บั๊กที่ไม่คาดคิด (รายละเอียดอยู่ใน log ของเซิร์ฟเวอร์เท่านั้น) | ระบบขัดข้อง กรุณาลองใหม่อีกครั้ง |
| — | `network_error` | (ฝั่ง frontend) ติดต่อ backend ไม่ได้เลย | ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบการเชื่อมต่อ |
| — | รหัสที่ยังไม่มีข้อความ | — | ข้อความสำรอง: เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง |

> "ยังไม่เข้าสู่ระบบ" ตอบ **401 เสมอ** (บังคับใน `api_exception_handler`) — frontend ใช้ 401 เป็นสัญญาณว่าต้องเข้าสู่ระบบ / ขอ token ใหม่

### 3.2 รหัส error รายช่อง (ช่อง `fields`)

ใช้รหัสมาตรฐานของ Django REST Framework — ข้อความไทยอยู่ใน `th.ts` → `fieldErrors`:
`required`, `blank`, `null`, `invalid`, `max_length`, `min_length`, `max_value`, `min_value`, `unique`, `invalid_choice` (รหัสอื่น → ข้อความสำรอง "ข้อมูลช่องนี้ไม่ถูกต้อง")

รหัสรายช่องเฉพาะของระบบ (เพิ่มข้อความใน `fieldErrors` ของ `th.ts` ด้วยทุกครั้ง):

| รหัส | ช่อง | เกิดเมื่อ | เพิ่มในขั้น |
|---|---|---|---|
| `password_incorrect` | `current_password` | เปลี่ยนรหัสผ่าน: รหัสผ่านปัจจุบันไม่ถูกต้อง | 1.7 |
| `password_too_short` | `new_password` | รหัสผ่านใหม่สั้นกว่า 8 ตัว (กฎมาตรฐานของ Django) | 1.7 |
| `password_too_common` | `new_password` | รหัสผ่านใหม่อยู่ในรายการรหัสยอดนิยม | 1.7 |
| `password_entirely_numeric` | `new_password` | รหัสผ่านใหม่เป็นตัวเลขล้วน | 1.7 |
| `password_too_similar` | `new_password` | รหัสผ่านใหม่คล้ายชื่อ/อีเมลของผู้ใช้ | 1.7 |
| `duplicate_in_file` | คอลัมน์ `email` / `student_or_staff_id` ในรายงาน CSV | ค่าซ้ำกับแถวก่อนหน้าในไฟล์เดียวกัน (แถวที่ซ้ำอยู่ใน `duplicate_of`) | 2.4 |
| `csv_admin_not_allowed` | คอลัมน์ `role` ในรายงาน CSV | แถวที่บทบาทเป็นผู้ดูแลระบบ — สร้างจาก CSV ไม่ได้ | 2.4 |
| `excel_number` | `student_or_staff_id` (เพิ่ม / แก้ผู้ใช้ + คอลัมน์ในรายงาน CSV) | รหัสหน้าตาเหมือนเลขที่ Excel ย่อ เช่น `6.9E+08` (เลขจริงหายแล้ว — คอ1) ; ส่งรหัสเดิมของบัญชีมาได้ | 5.9 ค |
| `id_characters` | `student_or_staff_id` (เพิ่ม / แก้ผู้ใช้ + คอลัมน์ในรายงาน CSV) | รหัสมีอักขระอื่นนอกจาก A–Z และ 0–9 (ตัวพิมพ์เล็กไม่ผิด — ระบบแปลงเป็นตัวใหญ่) ; ส่งรหัสเดิมของบัญชีมาได้ | PK.1 |
| `does_not_exist` | ช่องที่เลือกจากรายการ เช่น `teacher` | รหัสที่ส่งมาไม่มีอยู่ในระบบ (รหัสมาตรฐานของ DRF) | 3.3 |
| `course_code_duplicate` | `code` | รหัสวิชาซ้ำกับวิชาอื่นในปีการศึกษา + ภาคเรียนเดียวกัน | 3.3 |
| `course_code_characters` | `code` (สร้าง / แก้รายวิชา) | รหัสวิชามีอักขระอื่นนอกจาก A–Z และ 0–9 (ตัวพิมพ์เล็กได้ ระบบแปลงให้) — รหัสอยู่ใน `course_id` ซึ่งใช้ `-` คั่น | PK.3 |
| `course_identity_locked` | `code` / `semester` / `academic_year` (แก้รายวิชา) | เปลี่ยนไม่ได้ เพราะวิชาเผยแพร่แล้วหรือเคยมีผู้เรียน — 3 ช่องนี้รวมเป็น `id` ซึ่งอยู่ในลิงก์ของวิชา | PK.3 |
| `teacher_not_assignable` | `teacher` | ผู้สอนที่เลือกไม่ใช่บัญชีผู้สอน หรือถูกระงับ | 3.3 |
| `quiz_range_invalid` | `available_until` | แบบทดสอบ: เวลาปิดไม่อยู่หลังเวลาเปิด (§11) | 5.3 |
| `choice_count_invalid` / `correct_choice_required` | `choices` | ปรนัย: ไม่ใช่ 2–6 ตัวเลือก (คฎ2) / ตัวที่ถูกไม่ใช่ 1 ตัว (§11.4) | 5.3 |
| `choice_text_or_image_required` / `choice_duplicate` | `choices.N.text` | ตัวเลือกไม่มีทั้งข้อความและรูป / ข้อความซ้ำตัวอื่น (§11.4) | 5.3 |
| `pair_count_invalid` / `option_count_invalid` | `pairs` | จับคู่: คู่ปกติไม่ใช่ 1–10 / ตัวเลือกฝั่งขวาไม่ซ้ำไม่ใช่ 2–10 (§11.4) | 5.3 |
| `pair_left_required` | `pairs.N.left_text` | คู่ปกติไม่มีข้อความหรือรูปฝั่งซ้าย (§11.4) | 5.3 |
| `distractor_matches_answer` | `pairs.N.right_text` | ตัวหลอกซ้ำกับคำตอบของคู่ (§11.4) | 5.3 |
| `distractor_has_image` | `pair_image_N` | แนบรูปให้ตัวหลอก (§11.5) | 5.3 |
| `youtube_url_required` | `url` | สื่อใต้โจทย์: ลิงก์ไม่ใช่ YouTube (§11.6) | 5.3 |

ไม่ผ่านหลายกฎพร้อมกัน → ได้หลายรหัสในช่องเดียว เช่น `{"new_password": ["password_too_common", "password_entirely_numeric"]}`

### 3.3 รหัสเฉพาะเรื่องของระบบ (business rule)

ใช้ `ApiError` จาก `backend/common/exceptions.py`:

```python
from common.exceptions import ApiError

raise ApiError("course_code_duplicate", "Course code already exists in this term.")
raise ApiError("quiz_time_over", status_code=409)
```

- ค่าเริ่มต้น HTTP **400** ; ระบุ `status_code` ได้
- แนบข้อมูลประกอบที่หน้าเว็บต้องใช้ได้ด้วย `extra` เช่น `ApiError("csv_missing_columns", extra={"fields": {...}})` → รวมเข้าไปในคำตอบ (ทับ `code` / `detail` ไม่ได้ — ขั้น 2.4)
- **เพิ่มรหัสใหม่ทุกครั้งต้องทำ 3 อย่าง:**
  1. โยน `ApiError("รหัสใหม่")` ฝั่ง backend
  2. เพิ่มข้อความไทยใน `frontend/src/i18n/locales/th.ts` → กลุ่ม `errors`
  3. เพิ่มแถวในตารางด้านล่าง

| `code` | HTTP | เกิดเมื่อ | เพิ่มในก้อน |
|---|---|---|---|
| `invalid_credentials` | 400 | เข้าสู่ระบบ: ไม่พบบัญชี หรือรหัสผ่านผิด (ข้อความรวม — ไม่บอกว่าผิดช่องไหน) | 1 |
| `account_disabled` | 403 | เข้าสู่ระบบ: รหัสผ่านถูก แต่บัญชีถูกระงับ (`is_active=False`) — บอกเฉพาะเมื่อรหัสผ่านถูก | 1 |
| `login_locked` | 429 | เข้าสู่ระบบ: พิมพ์รหัสผ่านผิด 5 ครั้ง (นับต่อรหัสที่พิมพ์ + IP) ; เปลี่ยนรหัสผ่าน: รหัสเดิมผิด 5 ครั้ง (นับแยก ต่อรหัสผู้ใช้ + IP) → ล็อก 15 นาที — ตอบแม้รหัสผ่านถูก ; แนบ `retry_after_minutes` (ปัดขึ้น) + header `Retry-After` (วินาที) ; ปลดด้วย `manage.py unlock_login` | D.2 จ |
| `avatar_too_large` | 400 | รูปประจำตัว: ไฟล์เกิน 2 MB หรือภาพเกิน 25 ล้านพิกเซล | 1 |
| `avatar_invalid_type` | 400 | รูปประจำตัว: ไม่ใช่รูป / ไฟล์เสีย / ไม่ใช่ JPG-PNG-WebP (ตรวจจากเนื้อไฟล์) | 1 |
| `cannot_modify_self` | 403 | จัดการบัญชี: ผู้ดูแลระบบระงับ / เปิดใช้งาน / เปลี่ยนบทบาท / รีเซ็ตรหัส / ลบบัญชีตัวเอง (§7.2) | 2 (ลบ — 5.9 ก) |
| `user_has_data` | 409 | จัดการบัญชี: ลบถาวรบัญชีที่มีข้อมูลผูกแล้ว — ให้ระงับแทน (§7.1) | 5.9 ก |
| `last_active_admin` | 409 | จัดการบัญชี: ระงับหรือลดบทบาทแล้วจะไม่เหลือผู้ดูแลระบบที่ใช้งานได้ (§7.2) | 2 |
| `role_locked` | 409 | จัดการบัญชี: เปลี่ยนบทบาทของบัญชีที่เคยลงทะเบียนเรียน หรือมีรายวิชาที่สอน / สร้างไว้ (§7.2) | 5.12 |
| `csv_unreadable` | 400 | นำเข้า CSV: อ่านไม่ออก — ไม่ใช่ UTF-8 / TIS-620, เป็นไฟล์ชนิดอื่น (เช่น `.xlsx`, UTF-16) หรือรูปแบบ CSV เสีย (§7.4) | 2 |
| `csv_too_large` | 400 | นำเข้า CSV: ไฟล์ใหญ่เกิน 1 MB | 2 |
| `csv_too_many_rows` | 400 | นำเข้า CSV: แถวข้อมูลเกิน 500 แถว (ไม่นับหัวตารางและแถวว่าง) | 2 |
| `csv_empty` | 400 | นำเข้า CSV: ไฟล์ว่าง หรือมีแต่หัวตาราง | 2 |
| `csv_missing_columns` | 400 | นำเข้า CSV: ขาดคอลัมน์ที่บังคับ — แนบ `fields` เช่น `{"role": ["required"]}` | 2 |
| `csv_invalid` | 400 | นำเข้า CSV: กดนำเข้าแต่ยังมีแถวผิด — แนบ `report` (ไม่สร้างบัญชีใดเลย) | 2 |
| `course_closed` | 409 | รายวิชา: แก้ข้อมูล / เผยแพร่ / รหัสเข้าร่วม / ลบ วิชาที่ปิดแล้ว (§8) | 3 |
| `course_not_deletable` | 409 | รายวิชา: ลบวิชาที่เผยแพร่แล้ว หรือเคยมีผู้เรียน (รวมที่ถูกถอน) (§8) | 3 |
| `join_code_invalid` | 400 | เข้าร่วมด้วยรหัส: ใช้รหัสนี้ไม่ได้ — ข้อความเดียวทุกกรณี (ไม่มีรหัส / ปิดรหัส / ยังไม่เผยแพร่ / ปิดวิชา / เคยถูกถอน) (§9) | 3 |
| `content_read_only` | 403 | เนื้อหารายวิชา: ผู้ดูแลระบบสั่งแก้ / เพิ่ม / ลบ / เลื่อน / เผยแพร่ — ดูได้อย่างเดียว (§10) | 4 |
| `content_kind_mismatch` | 409 | เนื้อหารายวิชา: แก้ลิงก์แล้วชนิดเปลี่ยน (YouTube ↔ ลิงก์อื่น) / ส่งลิงก์ให้เนื้อหาที่ไม่ใช่ลิงก์ / เปลี่ยนไฟล์เป็นคนละชนิด หรือเปลี่ยนไฟล์ของเนื้อหาที่ไม่มีไฟล์ (§10) | 4 |
| `content_file_type_not_allowed` | 400 | อัปโหลดไฟล์เนื้อหา: นามสกุลไม่อยู่ในรายการที่รับ (§10.4) | 4 |
| `content_file_mismatch` | 400 | อัปโหลดไฟล์เนื้อหา: เนื้อไฟล์จริง (ไบต์ต้นไฟล์) ไม่ตรงกับนามสกุล (§10.4) | 4 |
| `content_file_too_large` | 400 | อัปโหลดไฟล์เนื้อหา: เกิน 20 MB (วิดีโอ 100 MB) — แนบ `max_bytes` (§10.4) | 4 |
| `content_file_empty` | 400 | อัปโหลดไฟล์เนื้อหา: ไฟล์ 0 ไบต์ (§10.4) | 4 |
| `file_upload_failed` | 503 | อัปโหลดไฟล์: เก็บไฟล์ลงที่เก็บไฟล์ไม่ได้ (เช่น B2 เต็ม — กน1) (§10.4) | 4 |
| `quiz_read_only` | 403 | แบบทดสอบ: ผู้ดูแลระบบสั่งสร้าง / แก้ / เผยแพร่ / ลบ — ดูได้อย่างเดียว (§11) | 5 |
| `quiz_locked` | 409 | แบบทดสอบ: มีผู้เรียนทำแล้ว แต่สั่งเปลี่ยนตั้งค่าที่ล็อก (นอกจากชื่อ / คำอธิบาย / ช่วงเวลา) (§11) | 5 |
| `quiz_is_published` | 409 | แบบทดสอบ: ลบชุดที่เผยแพร่อยู่ — ต้องยกเลิกเผยแพร่ก่อน (§11) | 5 |
| `quiz_has_attempts` | 409 | แบบทดสอบ: ลบชุดที่มีผู้เรียนเริ่มทำแล้ว รวมที่ยังไม่ส่งและคนที่ถอนไปแล้ว (§11) | 5 |
| `quiz_has_no_questions` | 409 | แบบทดสอบ: เผยแพร่ตอนยังไม่มีคำถาม (§11) | 5 |
| `quiz_no_points` | 409 | แบบทดสอบ: เผยแพร่ตอนคะแนนเต็มทั้งชุดไม่ถึง 1 (คฏ2) (§11) | 5 |
| `quiz_total_points_min` | 409 | แบบทดสอบ: แก้ / ลบข้อของชุดที่เผยแพร่อยู่จนคะแนนเต็มไม่ถึง 1 — ต้องยกเลิกการเผยแพร่ก่อน (§11.4) | 5.10 |
| `quiz_image_type_not_allowed` | 400 | แบบทดสอบ: รูปตัวเลือก / ฝั่งซ้ายไม่ใช่รูป JPG / PNG / WebP / GIF (§11.5) | 5 |
| `quiz_media_type_not_allowed` | 400 | แบบทดสอบ: สื่อใต้โจทย์ไม่ใช่รูปหรือวิดีโอ MP4 / WebM (§11.6) | 5 |
| `quiz_media_limit` | 409 | แบบทดสอบ: สื่อใต้โจทย์เกิน 3 ชิ้นต่อข้อ (§11.6) | 5 |
| `quiz_not_open` | 409 | ผู้เรียน: เริ่มทำก่อนเวลาเปิด (§12.2) | 5 |
| `quiz_closed` | 409 | ผู้เรียน: เริ่มทำหลังเวลาปิด / วิชาปิดแล้ว (§12.2) | 5 |
| `quiz_no_attempts_left` | 409 | ผู้เรียน: ทำครบจำนวนครั้งแล้ว (§12.2) | 5 |
| `quiz_empty` | 409 | ผู้เรียน: แบบทดสอบไม่มีคำถาม (ตั้งแต่ขั้น 5.10 ผู้สอนลบจนหมดตอนเผยแพร่อยู่ไม่ได้แล้ว — เก็บไว้กันข้อมูลที่แก้นอก API) (§12.2) | 5 |
| `quiz_time_over` | 409 | ผู้เรียน: บันทึกคำตอบหลังหมดเวลา — การทำถูกปิดเป็น `auto_submitted` แล้ว (§12.3) | 5 |
| `quiz_attempt_submitted` | 409 | ผู้เรียน: บันทึกคำตอบในการทำที่ส่งเองไปแล้ว (§12.3) | 5 |
| `attempt_in_progress` | 409 | ผู้สอน: เปิดดูการทำที่ผู้เรียนยังทำอยู่ — ดูได้หลังส่งเท่านั้น (§11.7 — คฟ1) | 5 |
| `assignment_read_only` | 403 | งาน: ผู้ดูแลระบบสั่งสร้าง / แก้ / เผยแพร่ / ลบ / แนบไฟล์ — ดูได้อย่างเดียว (§13) | 6 |
| `assignment_max_score_locked` | 409 | งาน: เปลี่ยนคะแนนเต็มหลังตรวจแล้วอย่างน้อย 1 คน (งธ1) (§13) | 6 |
| `assignment_empty` | 409 | งาน: เผยแพร่ หรือแก้งานที่เผยแพร่อยู่ จนไม่มีทั้งโจทย์และไฟล์แนบ (งผ1) (§13) | 6 |
| `assignment_is_published` | 409 | งาน: ลบงานที่เผยแพร่อยู่ — ต้องยกเลิกเผยแพร่ก่อน (§13) | 6 |
| `assignment_has_submissions` | 409 | งาน: ลบงานที่มีผู้เรียนส่งแล้ว รวมคนที่ถอนไปแล้ว (§13) | 6 |
| `assignment_attachment_limit` | 409 | งาน: ไฟล์ประกอบโจทย์เกิน 10 ไฟล์ (งป1) (§13.3) | 6 |
| `assignment_file_type_not_allowed` | 400 | งาน: นามสกุลที่แนบเป็นโจทย์ไม่ได้ (งฝ1) (§13.3) | 6 |
| `assignment_not_published` | 409 | ผู้เรียน: ส่งงานที่ผู้สอนยกเลิกเผยแพร่แล้ว (§14) | 6 |
| `submission_already_graded` | 409 | ผู้เรียน: ส่งใหม่หลังผู้สอนตรวจแล้ว (งถ2) (§14) | 6 |
| `submission_closed` | 409 | ผู้เรียน: ส่งหลังกำหนดในงานที่ปิดรับเมื่อเลยกำหนด (งถ2) (§14) | 6 |
| `submission_late_confirm_required` | 409 | ผู้เรียน: ส่งหลังกำหนด (รับส่งช้า) โดยไม่ส่ง `confirm_late` (§14) | 6 |
| `submission_files_required` | 400 | ผู้เรียน: ส่งโดยไม่มีไฟล์ (§14.3) | 6 |
| `submission_file_limit` | 400 | ผู้เรียน: เกิน 5 ไฟล์ต่อครั้ง (งต1) + `max_files` (§14.3) | 6 |
| `submission_file_type_not_allowed` | 400 | ผู้เรียน: นามสกุลที่ส่งไม่ได้ (งต1) + `file_name` (§14.3) | 6 |
| `submission_changed` | 409 | ผู้สอน: บันทึกคะแนนหลังผู้เรียนส่งงานใหม่ (`submitted_at` ไม่ตรงกับที่หน้าเว็บเห็น) (§15) | 6 |
| `file_preview_unavailable` | 409 | ผู้สอน: ไฟล์ที่ส่งแสดงเป็นข้อความไม่ได้ (ไม่ใช่ `text/` หรือไม่ใช่ UTF-8) (§15) | 6 |
| `file_preview_too_large` | 409 | ผู้สอน: ไฟล์ข้อความใหญ่เกิน 200 KB + `max_bytes` (§15) | 6 |

รหัสรายช่อง (ใน `fields`) ของขั้น 6.6: `submission_score_over_max` (คะแนนเกินคะแนนเต็ม) ; `max_decimal_places` (รหัสของ DRF — ทศนิยมเกิน 2 ตำแหน่ง)

> token ใช้ไม่ได้ทุกแบบ (หมดอายุ / ลายเซ็นผิด / ถูกยกเลิก / บัญชีถูกระงับระหว่างใช้งาน / ออกก่อนเปลี่ยนรหัสผ่าน) ตอบ `authentication_failed` (401) รหัสเดียว — รหัสย่อยของ Simple JWT (`token_not_valid`, `user_inactive` ฯลฯ) ถูกรวมใน `api_exception_handler`

## 4. ฝั่ง frontend: เรียก API และแสดง error

```tsx
import { ApiError, apiFetch } from '../api/client'
import { errorMessage, fieldErrorMessage } from '../api/errors'

try {
  const course = await apiFetch<Course>('/courses/', { method: 'POST', body: form })
} catch (error) {
  if (error instanceof ApiError) {
    setMessage(errorMessage(error.code))                       // ข้อความรวม (ภาษาไทย)
    setNameError(fieldErrorMessage(error.fields.name?.[0]))    // ข้อความใต้ช่อง "name"
  }
}
```

- `apiFetch` โยน `ApiError` **ทุกกรณี**ที่ไม่สำเร็จ: backend ตอบ error / ติดต่อไม่ได้ (`network_error`, status 0) / ได้คำตอบที่ไม่ใช่ JSON (เดารหัสจาก HTTP status)
- `apiFetch` ส่ง cookie ไปด้วยเสมอ (`credentials: 'include'`) — สำหรับ refresh token ในก้อน 1
- **ห้ามแสดง `error.detail` ให้ผู้ใช้** — ใช้ `errorMessage(error.code)` เสมอ

## 5. CORS (frontend คนละโดเมนกับ backend)

- **ตอนพัฒนาไม่ใช้** — frontend เรียก `/api` ผ่าน proxy ของ Vite
- ตอน deploy ถ้าแยกโดเมน: ตั้ง `CORS_ALLOWED_ORIGINS` ใน `.env` (คั่นด้วยจุลภาค) เช่น `https://campus.example.com`
- ค่าเริ่มต้น = ไม่อนุญาตโดเมนใดเลย ; อนุญาตส่ง cookie (`CORS_ALLOW_CREDENTIALS`) ; ใช้กับที่อยู่ใต้ `/api/` เท่านั้น
- แนะนำให้ deploy frontend และ backend **โดเมนเดียวกัน** ถ้าทำได้ (cookie ของ refresh token ทำงานง่ายกว่า)
- **แผน deploy ที่เลือก (เบื้องต้น) ใช้โดเมนเดียวกัน** — Render service เดียว ที่ Django ส่งหน้าเว็บเอง (หรือ VM ที่มี Caddy ถ้าเปลี่ยนไปใช้ Azure) → **ไม่ต้องตั้ง `CORS_ALLOWED_ORIGINS`** ; การตั้งค่า CORS ข้างบนเก็บไว้เผื่อเปลี่ยนไปแบบแยกโดเมน (ดู [`docs/decisions/deploy.md`](decisions/deploy.md))

## 6. การเข้าสู่ระบบ + ข้อมูลส่วนตัว (ก้อน 1 — UC-01, UC-02)

### 6.1 token 2 ชนิด

| | access token | refresh token |
|---|---|---|
| อายุ | **15 นาที** | **7 วัน** |
| อยู่ที่ไหน | JSON ของคำตอบ → หน้าเว็บถือไว้**ในหน่วยความจำ** (หายเมื่อปิดแท็บ) | **httpOnly cookie** ชื่อ `refresh_token` (JavaScript อ่านไม่ได้) |
| ใช้ทำอะไร | แนบทุกคำขอ: header `Authorization: Bearer <access>` | แลก access token ใบใหม่ที่ `refresh/` |
| ข้อมูลข้างใน | `user_id`, `role`, `pwd` | `user_id`, `role`, `pwd` |

`pwd` = "ลายนิ้วมือของรหัสผ่าน" (16 ตัวแรกของ `get_session_auth_hash()` ของ Django — อ่านย้อนเป็นรหัสผ่านไม่ได้) ; ทุกคำขอและทุกการแลกบัตรเทียบกับรหัสผ่านปัจจุบัน → **รหัสผ่านเปลี่ยน (เปลี่ยนเอง / ผู้ดูแลระบบรีเซ็ต) บัตรเดิมทุกใบใช้ไม่ได้ทันที** (ตัวตรวจ `accounts/authentication.py` — ขั้น 1.7) ; บัตรที่ไม่มี `pwd` (ออกก่อนขั้น 1.7) ใช้ไม่ได้

cookie ตั้งค่า: `HttpOnly` ; `Path=/api/v1/auth/` (ส่งเฉพาะที่อยู่ของการยืนยันตัวตน) ; `SameSite=Strict` (เว็บอื่นส่งมาไม่ได้ — ใช้ได้เพราะ frontend/backend โดเมนเดียวกัน) ; `Secure` เมื่อ `DEBUG=False` ; อายุ 7 วัน

**ทุก API ต้องเข้าสู่ระบบเป็นค่าเริ่มต้น** (`IsAuthenticated`) — ที่อยู่ที่เปิดให้ทุกคนต้องระบุ `AllowAny` เอง (ตอนนี้: `health/`, `auth/login/`, `auth/refresh/`, `auth/logout/`)

### 6.2 ที่อยู่

| ที่อยู่ | ส่ง | สำเร็จ | ไม่สำเร็จ |
|---|---|---|---|
| `POST /api/v1/auth/login/` | `{"identifier": "...", "password": "..."}` — `identifier` มี `@` = อีเมล ; ไม่มี = รหัสนักศึกษา/พนักงาน ; ไม่สนตัวพิมพ์ทั้งคู่ | 200 `{access, user}` + ตั้ง cookie | 400 `validation_error` (ไม่กรอก) / 400 `invalid_credentials` / 403 `account_disabled` / 429 `login_locked` `{retry_after_minutes}` (ขั้น D.2 จ) |
| `POST /api/v1/auth/refresh/` | (ไม่มี body — ใช้ cookie) | 200 `{access, user}` + cookie **ใบใหม่** (ใบเก่าขึ้นบัญชีดำ — ใช้ได้ครั้งเดียว **แม้ยื่นพร้อมกันหลายคำขอ: ผ่านแค่คำขอแรก** — ขั้น 1.4.1) | 401 `authentication_failed` + ลบ cookie (ไม่มี cookie / หมดอายุ / ถูกยกเลิก / บัญชีถูกระงับ) |
| `POST /api/v1/auth/logout/` | (ไม่มี body — ใช้ cookie) | 204 + ลบ cookie + refresh token ขึ้นบัญชีดำ | — (สำเร็จเสมอ) |
| `GET /api/v1/auth/me/` | header `Authorization: Bearer <access>` | 200 `user` | 401 `not_authenticated` / `authentication_failed` |
| `PATCH /api/v1/auth/me/` | `{first_name?, last_name?, email?}` — ส่งเฉพาะช่องที่แก้ ; ตัดช่องว่างหัวท้าย ; อีเมลเก็บตัวพิมพ์เล็ก ไม่ต้องกรอกรหัสผ่าน ; ช่องอื่น (`role`, `student_or_staff_id` ฯลฯ) ไม่มีผล | 200 `user` | 400 `validation_error` เช่น `{"email": ["unique"]}` (ซ้ำแบบไม่สนตัวพิมพ์), `["invalid"]`, `{"first_name": ["blank"]}` |
| `POST /api/v1/auth/me/password/` | `{"current_password": "...", "new_password": "..."}` (ไม่ตัดช่องว่าง) | 200 `{access, user}` + cookie ใบใหม่ (เครื่องนี้อยู่ต่อ) ; refresh token ทุกใบของผู้ใช้ขึ้นบัญชีดำ + บัตรเดิมทุกใบใช้ไม่ได้ (`pwd` ไม่ตรง) → **อุปกรณ์อื่นออกทันที** | 400 `validation_error`: `current_password` → `password_incorrect` ; `new_password` → รหัสกฎ (§3.2) / 429 `login_locked` `{retry_after_minutes}` (รหัสเดิมผิด 5 ครั้ง — ยังอยู่ในระบบ) |
| `POST /api/v1/auth/me/avatar/` | multipart ช่อง `avatar` — JPG / PNG / WebP ≤ 2 MB | 200 `user` (`avatar_url` ใหม่) — ระบบย่อให้ไม่เกิน 512×512, บันทึกเป็น WebP ชื่อสุ่ม, ไม่มีข้อมูลแฝง (GPS ฯลฯ) ; ลบไฟล์เดิม | 400 `avatar_too_large` / `avatar_invalid_type` / `validation_error` (`{"avatar": ["required"]}`) |
| `DELETE /api/v1/auth/me/avatar/` | – | 200 `user` (`avatar_url: null`) + ลบไฟล์ ; ไม่มีรูปอยู่แล้วก็ 200 | – |

`user` = `{id, email, student_or_staff_id, role, first_name, last_name, avatar_url}` (`avatar_url` = ลิงก์รูปที่ระบบ storage สร้าง เช่น `/media/avatars/3f9c….webp` ช่วงพัฒนา หรือ `null`)

### 6.3 ลำดับการทำงานฝั่ง frontend

1. เปิดหน้าเว็บ → เรียก `refresh/` ทันที → สำเร็จ = ยังอยู่ในระบบ ; 401 = ไปหน้าเข้าสู่ระบบ
2. เรียก API ได้ 401 → เรียก `refresh/` **ครั้งเดียว** (คำขอที่ค้างพร้อมกันรอผลเดียวกัน) แล้วลองคำขอเดิมซ้ำ ; ยัง 401 = ไปหน้าเข้าสู่ระบบ ; **ส่งไฟล์** (`api/upload.ts`): บัตรเหลือไม่ถึง 5 นาที → แลกก่อนเริ่มส่ง ไม่ต้องส่งไฟล์ใหญ่ 2 รอบ
3. บัญชีถูกระงับระหว่างใช้งาน → คำขอถัดไปได้ 401 (ระบบตรวจ `is_active` ทุกคำขอ) → `refresh/` ก็ 401 → ไปหน้าเข้าสู่ระบบ
4. หลายแท็บ: การแลกบัตรทำทีละแท็บด้วย Web Locks API (refresh token ใช้ได้ครั้งเดียว) ; ออกจากระบบแท็บหนึ่ง → แท็บอื่นออกทันทีผ่าน BroadcastChannel
5. `refresh/` ได้ 5xx หรือติดต่อไม่ได้ ≠ บัตรหมดอายุ → **ไม่**ล้างการเข้าสู่ระบบ (แสดง error ตามปกติ)
6. แก้ชื่อ/อีเมล/รูป สำเร็จ → `updateUser(user)` ใช้ข้อมูลชุดใหม่ทั่วหน้าจอ + ส่ง `user-updated` ให้แท็บอื่นผ่าน BroadcastChannel (ขั้น 1.8)
7. เปลี่ยนรหัสผ่านสำเร็จ → `acceptSession({access, user})` ใช้บัตรชุดใหม่ ; แท็บอื่นของเบราว์เซอร์เดียวกันได้ 401 ในคำขอถัดไป → แลกบัตรด้วย cookie ใบใหม่ได้เอง (ไม่หลุด) ; อุปกรณ์อื่นหลุดทันที
8. อัปโหลดรูป: `apiFetch()` รับ `FormData` (ไม่ตั้ง `Content-Type` เอง — เบราว์เซอร์ใส่เส้นคั่น multipart ให้)

ทำแล้วในขั้น 1.4: `frontend/src/auth/` (session.ts, AuthProvider.tsx, guards.tsx) + `apiFetch()` ใน `frontend/src/api/client.ts`

### 6.4 งานดูแลระบบ

ตาราง token ที่หมดอายุ (`token_blacklist`) สะสมเรื่อย ๆ → ล้างด้วย `uv run python manage.py flushexpiredtokens` **ตอน deploy / ตอนเปิดเครื่อง** (ไม่ใช้งานตั้งเวลา — ข้อควรระวังข้อ 1 ใน `CLAUDE.md`)

## 7. จัดการบัญชีผู้ใช้ — ผู้ดูแลระบบ (ก้อน 2 — UC-04)

ทุกที่อยู่ในหัวข้อนี้ใช้ได้**เฉพาะผู้ดูแลระบบ** (`accounts/permissions.py` → `IsAdminRole`) — บทบาทอ่านจากฐานข้อมูลทุกคำขอ ไม่เชื่อค่า `role` ในบัตร → ลดบทบาทใครแล้ว คำขอถัดไปของคนนั้นได้ 403 ทันที (ไม่บังคับออกจากระบบ — ผู้ใช้เลือกแบบ ก ขั้น 2.3) ; ไม่ได้เข้าสู่ระบบ → 401 ; ไม่ใช่ผู้ดูแลระบบ → 403 `permission_denied`

### 7.1 ที่อยู่

| Method + ที่อยู่ | ส่งอะไร | สำเร็จ | ไม่สำเร็จ |
|---|---|---|---|
| `GET /api/v1/admin/users/` | query (ไม่บังคับ): `search` (ชื่อ / นามสกุล / ชื่อเต็ม / อีเมล / รหัส — ไม่สนตัวพิมพ์), `role` (`admin`/`teacher`/`student`), `is_active` (`true`/`false`), `page` | 200 รายการแบ่งหน้า (§2) ของ `admin_user` เรียงบัญชีใหม่สุดก่อน | 400 `validation_error` (ค่ากรองผิด → `invalid_choice`) / 404 `not_found` (หน้าที่ไม่มี) |
| `GET /api/v1/admin/users/{id}/` | – | 200 `admin_user` | 404 `not_found` |
| `POST /api/v1/admin/users/` | `{email, student_or_staff_id, first_name, last_name, role, password}` — `student_or_staff_id` บังคับ ใช้ A–Z และ 0–9 เก็บตัวพิมพ์ใหญ่ (ขั้น PK.1) ; ตัดช่องว่างหัวท้าย (ยกเว้นรหัสผ่าน) ; อีเมลเก็บตัวพิมพ์เล็ก | 201 `admin_user` ; `created_by` = ผู้ดูแลระบบที่กด ; `is_staff` = false เสมอ (ไม่เข้าหน้า Django admin) | 400 `validation_error`: `unique` (อีเมลซ้ำแบบไม่สนตัวพิมพ์ / รหัสซ้ำ), `invalid`, `blank`, `required`, `invalid_choice` ; `password` → รหัสกฎ §3.2 (ความคล้ายเทียบกับบัญชีใหม่) |
| `PATCH /api/v1/admin/users/{id}/` | `{email?, student_or_staff_id?, first_name?, last_name?, role?}` — ส่งเฉพาะช่องที่แก้ ; `is_active` / `is_staff` / `password` ส่งมาไม่มีผล | 200 `admin_user` | 400 `validation_error` (เหมือนเพิ่มบัญชี ; แก้อีเมล / รหัสของบัญชีที่ `identity_locked` → รหัส `locked` ที่ช่องนั้น — ขั้น 5.9 ก) / 403 `cannot_modify_self` (เปลี่ยนบทบาทตัวเอง) / 404 / 409 `last_active_admin` / 409 `role_locked` (เปลี่ยนบทบาทของบัญชีที่มีรายวิชาผูกอยู่) |
| `DELETE /api/v1/admin/users/{id}/` | – | 204 — ลบบัญชีถาวร + บัตรเข้าสู่ระบบ + รูปประจำตัว ; จด AuditLog `delete` พร้อมอีเมล / รหัส / ชื่อ (ไม่มีรหัสผ่าน) (ขั้น 5.9 ก) | 403 `cannot_modify_self` / 404 / 409 `user_has_data` (มีข้อมูลผูก — `has_linked_data: true`) |
| `POST /api/v1/admin/users/{id}/suspend/` | (ไม่มี body) | 200 `admin_user` (`is_active: false`) — ระงับอยู่แล้วก็ 200 | 403 `cannot_modify_self` / 404 / 409 `last_active_admin` |
| `POST /api/v1/admin/users/{id}/activate/` | (ไม่มี body) | 200 `admin_user` (`is_active: true`) — ใช้งานได้อยู่แล้วก็ 200 | 403 `cannot_modify_self` / 404 |
| `POST /api/v1/admin/users/import/validate/` | multipart ช่อง `file` (CSV) | 200 รายงาน (§7.4) — **ยังไม่บันทึก** ; ตอบ 200 ทั้งไฟล์ถูกและผิด | 400 `csv_*` ระดับไฟล์ (§3.3) / `validation_error` (`{"file": ["required"]}`) |
| `POST /api/v1/admin/users/import/` | multipart ช่อง `file` (ไฟล์เดิมที่ตรวจแล้ว — ส่งซ้ำ) | 201 `{created, by_role, users}` พร้อม**รหัสผ่านชั่วคราวครั้งเดียว** + `Cache-Control: no-store` (§7.4) | 400 `csv_invalid` + `report` / `csv_*` ระดับไฟล์ |
| `POST /api/v1/admin/users/{id}/password/` | `{"new_password": "..."}` (ไม่ตัดช่องว่าง) | 204 (ไม่ส่งรหัสกลับ) — refresh token ทุกใบของผู้ใช้ขึ้นบัญชีดำ + บัตรเดิมใช้ไม่ได้ (`pwd`) → **ทุกอุปกรณ์ของผู้ใช้ออกทันที** ; บัญชีที่ถูกระงับรีเซ็ตได้ | 400 `validation_error` (`new_password` → รหัสกฎ §3.2 เทียบกับเจ้าของบัญชี) / 403 `cannot_modify_self` / 404 |

เปลี่ยน `student_or_staff_id` = เปลี่ยน `id` → คำตอบมี `id` ใหม่ ที่อยู่เดิมได้ 404 ; ข้อมูลทุกตารางที่อ้างถึงย้ายตามให้

`admin_user` = `{id, email, student_or_staff_id, role, first_name, last_name, is_active, avatar_url, date_joined, last_login, identity_locked, has_linked_data, role_locked}` (`last_login` ยังไม่เคยเข้า = `null` ; `identity_locked` = เจ้าของบัญชีเคยเข้าสู่ระบบแล้ว อีเมล / รหัสแก้ไม่ได้ ; `has_linked_data` = มีข้อมูลผูก ลบถาวรไม่ได้ ; `role_locked` = มีรายวิชาผูกอยู่ เปลี่ยนบทบาทไม่ได้ (§7.2) ; ไม่มีรหัสผ่านหรือข้อมูลภายในเช่น `is_staff`)

ลบบัญชี (ขั้น 5.9 ก — `docs/database.md` §11 v2.15): **ได้เฉพาะบัญชีที่ยังไม่มีข้อมูลผูก** — ตารางที่นับหาอัตโนมัติจาก FK ที่ชี้มาที่ `User` (`accounts/user_deletion.py`) ; บัญชีที่ใช้งานแล้วใช้การระงับแทน

### 7.2 กันล็อกตัวเอง

- **บัญชีของตัวเอง:** ระงับ / เปิดใช้งาน / เปลี่ยนบทบาท / รีเซ็ตรหัส / ลบ → 403 `cannot_modify_self` ; แก้ชื่อ / อีเมล / รหัสของตัวเองผ่าน `PATCH` **ได้** (ส่ง `role` เดิมมาด้วยก็ได้) — รีเซ็ตรหัสตัวเองไม่ได้เพราะจะเป็นทางลัดเปลี่ยนรหัสโดยไม่ต้องกรอกรหัสเดิม (ใช้ `me/password/` แทน)
- **ผู้ดูแลระบบคนสุดท้าย:** ระงับ หรือลดบทบาทผู้ดูแลระบบที่ใช้งานได้ แล้วจะไม่เหลือคนอื่น → 409 `last_active_admin` ; เพราะแก้ตัวเองไม่ได้ กรณีนี้เกิดได้จริงเฉพาะ admin 2 คนกดใส่กันพร้อมกัน → backend ล็อกแถวผู้ดูแลระบบที่ใช้งานได้ทั้งหมด (`SELECT … FOR UPDATE` เรียงตามรหัส ก่อนล็อกแถวเป้าหมาย) ให้คำขอที่สองรอคิวแล้วนับใหม่ (`lock_active_admins()` + `ensure_not_last_active_admin()` ใน `accounts/manage_views.py`)
- **บัญชีที่มีรายวิชาผูกอยู่** (ขั้น 5.12 — `accounts/role_lock.py`): เปลี่ยนบทบาท → 409 `role_locked` เมื่อเคยลงทะเบียนเรียน (รวมที่ถูกถอน) / เป็นผู้สอนของวิชา / เป็นผู้สอนที่เคยสร้างวิชา ; ผู้ดูแลระบบที่สร้างวิชาแทนไม่ถูกล็อก ; ช่องอื่นแก้ได้ และส่งบทบาทเดิมมาได้ ; การเพิ่มผู้เรียน / เข้าร่วมด้วยรหัส / ตั้งผู้สอน ล็อกแถวบัญชีแล้วตรวจบทบาทซ้ำ จึงไม่ชนกับการเปลี่ยนบทบาทที่เกิดพร้อมกัน

### 7.3 สิ่งที่จดลง AuditLog

ทุกรายการจดใน transaction เดียวกับการแก้ข้อมูล (จดไม่สำเร็จ = การแก้ถูกยกเลิก) ; `actor` = ผู้ดูแลระบบที่กด ; ไม่มีอะไรเปลี่ยน = ไม่จด

| การกระทำ | `action` | `changes` |
|---|---|---|
| เพิ่มบัญชี | `create` | ค่าที่ตั้ง `{"email": [null, "..."], ..., "is_active": [null, true], "password": ["***", "***"]}` |
| แก้ไข (รวมผู้ดูแลระบบแก้บัญชีตัวเองผ่านหน้านี้ — ผู้ใช้เลือกแบบ ก ขั้น 2.3) | `update` | เฉพาะช่องที่เปลี่ยน เช่น `{"role": ["student", "teacher"]}` |
| ระงับ / เปิดใช้งาน | `update` | `{"is_active": [true, false]}` / `{"is_active": [false, true]}` |
| รีเซ็ตรหัสผ่าน | `update` | `{"password": ["***", "***"]}` |
| นำเข้า CSV (ขั้น 2.4) | `create` **1 รายการต่อบัญชี** | แบบเดียวกับเพิ่มบัญชี (ทุกรายการอยู่ใน transaction เดียวกับการสร้างทั้งไฟล์) |

> การแก้ข้อมูลตัวเองที่หน้าข้อมูลส่วนตัว (`/api/v1/auth/me/…` — UC-02) **ไม่จด**

### 7.4 นำเข้าบัญชีจาก CSV (ขั้น 2.4)

**ลำดับ:** เลือกไฟล์ → `import/validate/` (ตรวจ ยังไม่บันทึก) → ถูกทุกแถว = แสดงสรุป → กด "นำเข้า" → ส่ง**ไฟล์เดิมซ้ำ**ไปที่ `import/` → server ตรวจใหม่ทั้งหมดแล้วสร้าง**ทุกแถวใน transaction เดียว** (พลาดแถวไหน = ไม่สร้างเลย) — server ไม่เก็บไฟล์ระหว่างสองรอบ (ไม่ต้องมีงานล้างไฟล์ค้าง ; จับข้อมูลซ้ำที่เพิ่งเกิดระหว่างสองรอบได้)

**ไฟล์:**
- คอลัมน์ที่ต้องมี: `email, student_or_staff_id, first_name, last_name, role` — ไม่สนตัวพิมพ์/ช่องว่าง เรียงลำดับไหนก็ได้ ; คอลัมน์เกินไม่สนใจ ; ตัวคั่น = จุลภาค
- การเข้ารหัส: UTF-8 (มี/ไม่มี BOM) หรือ TIS-620/cp874 — ตรวจอัตโนมัติ
- ≤ 1 MB และ ≤ 500 แถวข้อมูล ; แถวว่างทั้งแถวถูกข้าม (เลขแถวยังนับตาม Excel)
- `role`: `teacher` / `student` / `ผู้สอน` / `ผู้เรียน` (ไม่สนตัวพิมพ์ — ผู้ใช้เลือกแบบ ก) ; `admin` / `ผู้ดูแลระบบ` → `csv_admin_not_allowed`
- ทุกช่องห้ามว่าง รวม `student_or_staff_id` (ขั้น PK.1) ; ตรวจด้วยกติกาเดียวกับเพิ่มบัญชีทีละคน (§7.1)
- ช่องที่เขียนแบบ `="…"` (สูตรข้อความของ Excel — ไฟล์ตัวอย่างเขียนรหัสแบบนี้ ให้ Excel แสดงเลขเต็ม ; คอ2) ถูกลอกเหลือค่าข้างใน ; รหัสรูป `6.9E+08` → `excel_number` (คอ1)

**รายงาน** (คำตอบของ `import/validate/` และ `report` ของ `csv_invalid`):

```json
{
  "valid": false,
  "total": 120,
  "by_role": {"teacher": 2, "student": 118},
  "errors": [
    {"row": 7, "column": "email", "code": "unique", "value": "a@example.com"},
    {"row": 9, "column": "email", "code": "duplicate_in_file", "value": "b@example.com", "duplicate_of": 4}
  ],
  "preview": []
}
```

- `row` = เลขแถวแบบ Excel (หัวตาราง = 1) ; `value` = ค่าในไฟล์ (ตัดไม่เกิน 200 ตัว) ; `code` = รหัสรายช่อง §3.2 (ข้อความไทยใน `fieldErrors`) ; แต่ละช่องรายงานปัญหาแรก
- `by_role` นับจากแถวที่ระบุบทบาทถูก ; `duplicate_of` มีเฉพาะ `duplicate_in_file`
- `preview` (ขั้น 2.7 — ผู้ใช้เลือกแบบ ก 2026-10-13): **5 แถวแรกที่จะนำเข้า** สำหรับตารางตัวอย่างในหน้า "พร้อมนำเข้า" — ใช้ค่าที่ตรวจแล้ว (อีเมลตัวพิมพ์เล็ก, `role` = `student`/`teacher`, ไม่มีรหัส = `null`) เช่น `{"row": 2, "email": "a@example.com", "student_or_staff_id": "690000001", "first_name": "สมชาย", "last_name": "ใจดี", "role": "student"}` ; **มีแถวผิด = `[]`** (ยังไม่มีอะไรจะนำเข้า) ; หน้าเว็บไม่ต้องอ่านไฟล์เอง (backend อ่านที่เดียว)

**ผลการนำเข้า** (201):

```json
{
  "created": 120,
  "by_role": {"teacher": 2, "student": 118},
  "users": [
    {"row": 2, "id": "690000001", "email": "a@example.com", "student_or_staff_id": "690000001",
     "first_name": "สมชาย", "last_name": "ใจดี", "role": "student", "password": "<รหัสชั่วคราว>"}
  ]
}
```

- **รหัสผ่านอยู่ในคำตอบนี้ครั้งเดียว** — server เก็บแค่ค่าที่เข้ารหัสแล้ว ; หน้าเว็บ (ขั้น 2.7) สร้างไฟล์ให้ดาวน์โหลด — **ต้องกันสูตร Excel** ในไฟล์ผลลัพธ์ (ชื่อที่ขึ้นต้นด้วย `=` `+` `-` `@`)
- รหัสชั่วคราว: สุ่ม 12 ตัวด้วย `secrets` จากอักขระ 56 แบบ (ตัด `l I 1 o O 0` ; ไม่มีสัญลักษณ์) และผ่านกฎรหัสผ่าน 4 ข้อ (`accounts/passwords.py`)
- **เข้ารหัสแบบเบา** (`accounts/hashers.py` — PBKDF2 2,000 รอบ แทน 1,000,000 ; ผู้ใช้เลือกแบบ ก): ตัวหลักใช้ ~0.4 วินาทีต่อรหัส → 500 คนช้าเกินจนคำขอถูกตัดบนเครื่องฟรี ; วัดจริงแบบเบา 500 แถว ~1.2 วินาที ; รหัสสุ่ม ≈ 2^69 แบบจึงยังเดาไม่ได้ ; **ผู้ใช้เข้าสู่ระบบครั้งแรก Django เปลี่ยนเป็นตัวหลักให้อัตโนมัติ** (บัตรที่ได้จากการเข้าสู่ระบบครั้งนั้นใช้ได้ปกติ)
- บัญชีที่สร้าง: `is_staff = false`, `created_by` = ผู้ดูแลระบบที่นำเข้า ; จด AuditLog `create` ทีละบัญชี (§7.3)

## 8. รายวิชา (ก้อน 3 — UC-07)

สิทธิ์ตรวจ**ต่อรายวิชา** (`academics/access.py`): ผู้ดูแลระบบจัดการได้ทุกวิชา (ทำแทนผู้สอน — AuditLog จดชื่อผู้ดูแลระบบ) ; ผู้สอนจัดการได้เฉพาะวิชาที่ตัวเองเป็น `teacher` และยังมีบทบาทผู้สอน ; ผู้เรียนดูหัวรายวิชาได้เฉพาะวิชาที่กำลังเรียน (`Enrollment` active) และเผยแพร่แล้ว ; **ไม่มีสิทธิ์ = 404 `not_found`** (ไม่บอกว่ามีวิชานี้อยู่) ; ยังไม่เข้าสู่ระบบ = 401

### 8.1 ที่อยู่

| Method + ที่อยู่ | ใคร | ส่งอะไร | สำเร็จ | ไม่สำเร็จ |
|---|---|---|---|---|
| `GET /api/v1/courses/` | ผู้สอน / ผู้เรียน | – | 200 รายการ**ไม่แบ่งหน้า** เรียงภาคล่าสุดก่อนแล้วตามรหัส — ผู้สอน: วิชาที่สอนทุกสถานะ (`course`) ; ผู้เรียน: วิชาที่กำลังเรียนและเผยแพร่แล้ว รวมที่ปิดแล้ว (`student_course`) | 403 (ผู้ดูแลระบบ — ใช้ `admin/courses/`) |
| `POST /api/v1/courses/` | ผู้สอน / ผู้ดูแลระบบ | `{academic_year, semester, code, name, description?, teacher?}` — ผู้สอน: ห้ามส่ง `teacher` (ผู้สอน = ตัวเอง) ; ผู้ดูแลระบบ: **ต้องส่ง** `teacher` | 201 `course` (ยังไม่เผยแพร่ ไม่เปิดรหัสเข้าร่วม) ; `created_by` = ผู้กด | 400 `validation_error`: `min_value`/`max_value` (ปี 2500–2700), `invalid_choice` (ภาค), `blank`, `max_length`, `course_code_characters`, `course_code_duplicate`, `teacher_not_assignable`, `does_not_exist`, `required` / 403 (ผู้เรียน, ผู้สอนส่ง `teacher`) |
| `GET /api/v1/courses/{id}/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ / ผู้เรียนที่กำลังเรียน | – | 200 `course` (ผู้เรียนได้ `student_course`) | 404 |
| `PATCH /api/v1/courses/{id}/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | ช่องเดียวกับสร้าง (ส่งเฉพาะที่แก้) ; `teacher` = ผู้ดูแลระบบเท่านั้น | 200 `course` — แก้ `code` / `semester` / `academic_year` แล้ว **`id` เปลี่ยน** ใช้ `id` ในคำตอบต่อ (ที่อยู่เดิมได้ 404) | 400 (เหมือนสร้าง + `course_identity_locked`) / 403 (ผู้สอนส่ง `teacher`) / 404 / 409 `course_closed` (วิชาปิดแล้ว — ยกเว้นผู้ดูแลระบบส่ง `teacher` อย่างเดียว) |
| `DELETE /api/v1/courses/{id}/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | – | 204 | 404 / 409 `course_closed` / 409 `course_not_deletable` (เผยแพร่แล้ว หรือมี `Enrollment` แม้ถูกถอนแล้ว) |
| `POST /api/v1/courses/{id}/publish/` · `unpublish/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | – | 200 `course` | 404 / 409 `course_closed` |
| `POST /api/v1/courses/{id}/close/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | – | 200 `course` (ปิดวิชาที่ยังไม่เผยแพร่ได้ — หน้าจอแสดงปุ่มเฉพาะวิชาที่เผยแพร่แล้ว) | 404 |
| `POST /api/v1/courses/{id}/reopen/` | **ผู้ดูแลระบบ** | – | 200 `course` | 403 (ผู้สอน) / 404 |
| `POST /api/v1/courses/{id}/join-code/enable/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | – | 200 `course` — ยังไม่มีรหัส → สุ่มให้ ; มีอยู่แล้ว → **ใช้รหัสเดิม** | 404 / 409 `course_closed` |
| `POST /api/v1/courses/{id}/join-code/disable/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | – | 200 `course` (เก็บรหัสไว้) | 404 / 409 `course_closed` |
| `POST /api/v1/courses/{id}/join-code/regenerate/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | – | 200 `course` — รหัสใหม่ รหัสเดิมใช้ไม่ได้ทันที (สุ่มชนกับคำขออื่นพอดี → ลองใหม่สูงสุด 3 ครั้ง) | 404 / 409 `course_closed` |
| `GET /api/v1/admin/courses/` | ผู้ดูแลระบบ | query (ไม่บังคับ): `search` (รหัส/ชื่อ), `term` (`2569-1`), `teacher` (รหัสผู้ใช้), `status` (`draft` / `published` / `closed`), `page` | 200 รายการแบ่งหน้า (§2) ของ `course` เรียงภาคล่าสุดก่อน | 400 (ตัวกรองผิดรูปแบบ) / 403 / 404 (หน้าที่ไม่มี) |
| `GET /api/v1/admin/courses/terms/` | ผู้ดูแลระบบ | – | 200 `[{academic_year, semester}, ...]` ภาคที่มีรายวิชา ไม่ซ้ำ เรียงล่าสุดก่อน (ตัวเลือกของตัวกรอง) | 403 |
| `GET /api/v1/admin/courses/teachers/` | ผู้ดูแลระบบ | – | 200 `[{id, first_name, last_name, student_or_staff_id, is_active, assignable, course_count}, ...]` **ไม่แบ่งหน้า** เรียงตามชื่อ–นามสกุล — บัญชีผู้สอนทุกคน (รวมที่ถูกระงับ) + ผู้ที่ยังเป็นผู้สอนของวิชาใดอยู่แม้บทบาทเปลี่ยนไปแล้ว ; `assignable` = เลือกเป็นผู้สอนได้ (บัญชีผู้สอนที่ใช้งานได้) ; `course_count` = จำนวนวิชาที่สอน — หน้าจอใช้ทำช่องเลือกผู้สอน (`assignable`) และตัวกรอง "ผู้สอน" (`course_count > 0`) (ขั้น 3.8 — ผู้ใช้เลือกแบบ ล1) | 403 |

ปุ่มเปลี่ยนสถานะทุกปุ่ม: สถานะเป็นแบบนั้นอยู่แล้ว → 200 เหมือนกันแต่ไม่จด AuditLog

### 8.2 รูปแบบข้อมูล

- `student_course` = `{id, academic_year, semester, code, name, description, teacher: {first_name, last_name, is_active}, is_closed}` — ผู้เรียนไม่เห็น**รหัสผู้สอน** (ใช้เข้าสู่ระบบได้ — ขั้น PK.2) / รหัสเข้าร่วม / จำนวนผู้เรียน
- `course` = `student_course` (แต่ `teacher` มี `id` ด้วย) + `{is_published, join_code_enabled, join_code, student_count, can_delete, closed_at, closed_by, created_at}`
  - `student_count` = ผู้เรียนที่กำลังเรียน ; `can_delete` = ยังไม่เผยแพร่ + ไม่ปิด + ไม่เคยมี `Enrollment` (หน้าจอแสดงปุ่ม "ลบ" และเปิดให้แก้รหัสวิชา / ปี / ภาคตามค่านี้ — backend ตรวจซ้ำทั้ง 2 เรื่อง)
  - `closed_at` / `closed_by` (ชื่อ–นามสกุล) = การปิดครั้งล่าสุด อ่านจาก AuditLog `close_course` (ไม่มี field ในตาราง — ข้อตกลงก้อน 3) ; ไม่ได้ปิดอยู่ = `null`
  - `semester`: 1 / 2 / 3 (ภาคฤดูร้อน) ; `join_code`: 8 ตัว A–Z / 2–9 ไม่มี 0 O 1 I L ; ยังไม่เคยเปิด = `null`

### 8.3 สิ่งที่จดลง AuditLog

| การกระทำ | `action` | `changes` |
|---|---|---|
| สร้างวิชา | `create` | ค่าที่ตั้ง (`teacher` เป็นรหัสผู้ใช้) |
| แก้ข้อมูล / เปลี่ยนผู้สอน | `update` | เฉพาะช่องที่เปลี่ยน |
| เผยแพร่ / ยกเลิก | `update` | `{"is_published": [false, true]}` / กลับกัน |
| ปิดรายวิชา | `close_course` | `{"is_closed": [false, true]}` |
| เปิดรายวิชาคืน | `update` | `{"is_closed": [true, false]}` |
| เปิด / ปิด / สุ่มรหัสเข้าร่วม | `update` | `{"join_code_enabled": [...], "join_code": [...]}` เฉพาะที่เปลี่ยน — **เก็บรหัสค่าจริง** (แสดงบนจอให้ทั้งห้องเห็นอยู่แล้ว ; ไม่ใช่รหัสผ่าน) |
| ลบ | `delete` | ค่าทั้งหมดก่อนลบ `{"code": ["204111", null], ...}` (`object_repr` เช่น `204111 Python พื้นฐาน (2569/1)`) |

## 9. การลงทะเบียน (ก้อน 3 — UC-08, UC-15)

สิทธิ์ของที่อยู่ใต้ `/courses/{id}/enrollments/` ใช้ตัวตรวจเดียวกับ §8 (ผู้สอนเจ้าของ / ผู้ดูแลระบบ ; ไม่มีสิทธิ์ = 404) ; ทุกการเพิ่ม / ถอน / เข้าร่วมล็อกแถววิชาก่อน → คำขอของวิชาเดียวกันต่อคิว ไม่เกิดระเบียนซ้ำ ; งานหลักอยู่ใน `enrollment/services.py`

### 9.1 ที่อยู่

| Method + ที่อยู่ | ใคร | ส่งอะไร | สำเร็จ | ไม่สำเร็จ |
|---|---|---|---|---|
| `GET /api/v1/courses/{id}/enrollments/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | query: `status` (`active` ค่าเริ่มต้น / `dropped`), `search` (ชื่อ / ชื่อเต็ม / อีเมล / รหัสนักศึกษา), `page` | 200 รายการแบ่งหน้า (§2) ของ `enrollment` เรียงตามรหัสนักศึกษา + `counts: {active, dropped}` (ไม่ขึ้นกับคำค้น) ; วิชาที่ปิดแล้วยังดูได้ | 400 (`status` ผิด) / 404 |
| `GET /api/v1/courses/{id}/enrollments/candidates/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | query: `search` **อย่างน้อย 2 ตัวอักษร** | 200 `[{id, first_name, last_name, email, student_or_staff_id, enrollment_status}]` ไม่เกิน 10 คน — เฉพาะบัญชีผู้เรียนที่ใช้งานได้ ; `enrollment_status` = `null` (ยังไม่อยู่) / `active` / `dropped` | 400 (`min_length` / `required`) / 404 |
| `POST /api/v1/courses/{id}/enrollments/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | `{"identifiers": ["670510118", "a@example.com", ...]}` 1–500 บรรทัด (รหัสนักศึกษาหรืออีเมล ; อีเมลไม่สนตัวพิมพ์ ; บรรทัดว่างข้าม ; ซ้ำนับครั้งเดียว) | 200 `{added, reactivated, already, failed}` — **เพิ่มคนที่ถูกไปก่อน แล้วรายงานที่เหลือ** ; วิชาที่ยังไม่เผยแพร่เพิ่มได้ | 400 (`max_length` เกิน 500 — ไม่เพิ่มใครเลย / `min_length` / `blank`) / 404 / 409 `course_closed` |
| `POST /api/v1/courses/{id}/enrollments/preview/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | เหมือนการเพิ่ม: `{"identifiers": [...]}` 1–500 บรรทัด | 200 `{rows, duplicates}` — **ตรวจรายการก่อนเพิ่ม อ่านอย่างเดียว** ไม่บันทึกข้อมูลและไม่จด AuditLog (§9.2) | 400 (เหมือนการเพิ่ม) / 404 / 409 `course_closed` |
| `POST /api/v1/courses/{id}/enrollments/{enrollment_id}/drop/` | ผู้สอนเจ้าของ / ผู้ดูแลระบบ | – | 200 `enrollment` (`status: dropped`) — ไม่ลบระเบียน คะแนนเดิมอยู่ครบ ; ถูกถอนอยู่แล้ว = 200 ไม่จด | 404 (รวมระเบียนของวิชาอื่น) / 409 `course_closed` |
| `POST /api/v1/enroll/` | **ผู้เรียน** | `{"join_code": "k7q2xm9a"}` (ไม่สนตัวพิมพ์) | 201 `student_course` (§8.2) — เข้าร่วมใหม่ ; 200 — อยู่ในวิชาอยู่แล้ว | 400 `join_code_invalid` / 403 (ผู้สอน / ผู้ดูแลระบบ) / 429 `throttled` |

### 9.2 รูปแบบข้อมูล

- `enrollment` = `{id, student: {id, first_name, last_name, email, student_or_staff_id, is_active}, status, method, enrolled_at, dropped_at}`
  - `student.is_active = false` → หน้าจอแสดงป้าย "บัญชีถูกระงับ" (ยังอยู่ในรายชื่อ — ข้อตกลงก้อน 3)
  - `method` = วิธีเข้าร่วม ดูจากผู้เพิ่ม (ไม่มี field แยก): ไม่มีผู้เพิ่ม → `join_code`, ผู้เพิ่มเป็นผู้ดูแลระบบ → `admin`, อื่น ๆ → `teacher`
- ผลการเพิ่ม: `added` / `reactivated` / `already` = `[{identifier, student}]` (`identifier` = บรรทัดที่วางหลังจัดรูป — อีเมลตัวพิมพ์เล็ก, รหัสตัวพิมพ์ใหญ่) ; `failed` = `[{identifier, reason}]` **เรียงตามลำดับที่วาง** — `reason`: `not_found` (ไม่พบ), `not_student` (บัญชีผู้สอน / ผู้ดูแลระบบ), `suspended` (บัญชีถูกระงับ)
- ผลตรวจรายการ: `rows` = `[{identifier, result, student}]` เรียงตามลำดับที่วาง — `result`: `add` (จะเพิ่ม), `reactivate` (เพิ่มกลับ), `already` (อยู่แล้ว), `not_found` / `not_student` / `suspended` (เพิ่มไม่ได้) ; `student` = ข้อมูลผู้เรียน, เพิ่มไม่ได้ = `null` แม้บัญชีมีจริง (ไม่แสดงข้อมูลเกินจำเป็น) ; `duplicates` = บรรทัดที่นับครั้งเดียว (ซ้ำกันเอง หรือคนเดียวกันมาทั้งรหัสและอีเมล — ไม่มีแถวใน `rows`) ; ตอนกดเพิ่มจริง backend ตรวจซ้ำ ผลอาจต่างจากตารางถ้าข้อมูลเปลี่ยนระหว่างนั้น
- **เพิ่มกลับ** (`reactivated`): ระเบียนเดิมกลับเป็น `active` — เวลาเข้าร่วมใหม่, ล้างเวลาถอน, ผู้เพิ่ม = คนที่กด ; คะแนนเดิมอยู่ครบ ; คนเดียวกันมาทั้งทางรหัสและอีเมลนับครั้งเดียว

### 9.3 เข้าร่วมด้วยรหัส

- ผ่านได้เมื่อ: วิชาเปิดใช้รหัส + เผยแพร่แล้ว + ยังไม่ปิด + **ผู้เรียนไม่เคยถูกถอนจากวิชานี้** (ผู้ใช้เลือกแบบ ข 2026-10-18 — เพิ่มกลับได้เฉพาะผู้สอน / ผู้ดูแลระบบ)
- ไม่ผ่านทุกกรณีตอบ `join_code_invalid` รหัสเดียว (ไม่บอกเหตุผล — กันการเดารหัสแล้วรู้ข้อมูลวิชา)
- **จำกัด 10 ครั้ง/นาทีต่อบัญชี** (`ScopedRateThrottle` ของ DRF, scope `join_code` ใน `settings.REST_FRAMEWORK`) นับทุกครั้งที่กด ; ตัวนับเก็บในหน่วยความจำของแต่ละ process (restart แล้วเริ่มใหม่ ; หลาย process นับแยกกัน) — ยังกันการเดารหัส 8 ตัว (≈ 8.5 × 10¹¹ แบบ) ได้ ; **ทบทวนตอน deploy**

### 9.4 สิ่งที่จดลง AuditLog

| การกระทำ | `action` | `actor` | `changes` |
|---|---|---|---|
| ผู้สอน / ผู้ดูแลระบบเพิ่ม (1 รายการต่อคน) | `enroll` | คนที่กด | `{"status": [null, "active"]}` |
| เพิ่มกลับ | `enroll` | คนที่กด | `{"status": ["dropped", "active"]}` |
| ผู้เรียนเข้าร่วมด้วยรหัส | `enroll` | ผู้เรียนเอง | `{"status": [null, "active"]}` |
| ถอน | `unenroll` | คนที่กด | `{"status": ["active", "dropped"]}` |

`object_repr` ของการลงทะเบียน เช่น `s670510118@example.com → 204111 (กำลังเรียน)` ; อยู่ในวิชาอยู่แล้ว / ถอนซ้ำ → ไม่จด

## 10. เนื้อหารายวิชา — ผู้สอน (ก้อน 4 — UC-09)

สิทธิ์ (`content/access.py`): **ดู** = ผู้สอนเจ้าของ + ผู้ดูแลระบบ ; **แก้** = ผู้สอนเจ้าของเท่านั้น — ผู้ดูแลระบบได้ 403 `content_read_only` (กง1 — รายงานตาราง 3.1) ; คนอื่น (ผู้สอนวิชาอื่น / ผู้เรียน) = 404 ; วิชาที่ปิดแล้วแก้ไม่ได้ = 409 `course_closed` (ยังดูได้) ; หน่วย / เนื้อหาหาเฉพาะในวิชาที่ระบุ → รหัสของวิชาอื่น = 404 ; ทุกการแก้ล็อกแถววิชา → คำขอของวิชาเดียวกันต่อคิว (ลำดับไม่พังเมื่อกด ↑ ↓ พร้อมกัน) — **ยกเว้นช่วงส่งไฟล์ขึ้นที่เก็บ** (อัปโหลด / เปลี่ยนไฟล์: ตรวจสิทธิ์ก่อนรับไฟล์แบบไม่ล็อก → เก็บไฟล์ → ล็อกสั้น ๆ ตรวจซ้ำแล้วบันทึกแถว ; ล็อกวิชาเดียวกันนี้ใช้ตอนผู้เรียนเข้าร่วมด้วยรหัส จึงไม่ควรรอไฟล์ใหญ่) ; ที่อยู่ที่ไม่ใช่ไฟล์**รับเฉพาะ JSON** (แบบฟอร์ม = 415) ; งานหลักอยู่ใน `content/services.py`

### 10.1 ที่อยู่ (ทั้งหมดขึ้นต้นด้วย `/api/v1/courses/{id}/`)

| Method + ที่อยู่ | ส่งอะไร | สำเร็จ | ไม่สำเร็จ |
|---|---|---|---|
| `GET modules/` | – | 200 `[module]` เรียงตามลำดับ (เนื้อหาเรียงตามลำดับ ทุกสถานะ) | 404 |
| `POST modules/` | `{title, description?}` | 201 `module` — ต่อท้าย ยังไม่เผยแพร่ | 400 (`title`: `required` / `blank` / `max_length` 200) / 403 / 404 / 409 |
| `PATCH modules/{module_id}/` | `{title?, description?}` | 200 `module` | 400 / 403 / 404 / 409 |
| `DELETE modules/{module_id}/` | – | 204 — เนื้อหาในหน่วย + ไฟล์หายตาม | 403 / 404 / 409 |
| `POST modules/{module_id}/publish/` · `unpublish/` | – | 200 `module` (เป็นอยู่แล้ว = 200 เหมือนกัน) | 403 / 404 / 409 |
| `POST modules/{module_id}/move/` | `{direction: "up" \| "down"}` | 200 `module` — สลับกับตัวข้างเคียงแล้วจัดลำดับใหม่ 0, 1, 2, … ; ตัวแรก ↑ / ตัวสุดท้าย ↓ = ไม่เปลี่ยน | 400 (`invalid_choice`) / 403 / 404 / 409 |
| `POST modules/{module_id}/contents/text/` | `{title, body?, show_title?}` — หัวข้อบังคับ ; `show_title` ไม่ส่ง = `true` | 201 `content` ชนิด `text` ต่อท้ายหน่วย ยังไม่เผยแพร่ | 400 / 403 / 404 / 409 |
| `POST modules/{module_id}/contents/link/` | `{url, title?, body?, show_title?}` — `url` http / https ≤ 500 ตัว | 201 `content` — **YouTube → ชนิด `video`** (ลิงก์เก็บเป็น `https://www.youtube.com/watch?v=<รหัส>`) ; อื่น ๆ → `link` ; ไม่กรอกหัวข้อ → "วิดีโอจาก YouTube" / ชื่อเว็บไซต์ (เช่น `docs.python.org`) | 400 (`url`: `invalid` / `blank`) / 403 / 404 / 409 |
| `POST modules/{module_id}/contents/file/` | **multipart**: `file` (บังคับ), `title?`, `body?` — 1 ไฟล์ต่อคำขอ (หน้าเว็บอัปโหลดหลายไฟล์ = ส่งทีละไฟล์ — กญ1) | 201 `content` — **ระบบตั้งชนิดจากไฟล์** ; ไม่กรอกหัวข้อ → ชื่อไฟล์ตัดนามสกุล ; ยังไม่เผยแพร่ ; ดาวน์โหลดได้ | 400 (`file`: `required` / รหัสไฟล์ §10.4) / 403 / 404 / 409 / 503 `file_upload_failed` |
| `POST contents/{content_id}/file/` | **multipart**: `file` | 200 `content` — เปลี่ยนไฟล์ **ชนิดเดิมเท่านั้น** ; **หัวข้อเดิมคงไว้** (กธ1) ; ไฟล์เก่าถูกลบหลังบันทึกเสร็จ | 400 / 403 / 404 / 409 `content_kind_mismatch` / 503 |
| `PATCH contents/{content_id}/` | `{title?, body?, allow_download?, show_title?, url?, module?}` — `show_title` = สวิตช์ "แสดงหัวข้อให้ผู้เรียนเห็น" (ทุกชนิด) ; `module` = ย้ายไปต่อท้ายหน่วยนั้น ; `url` = แก้ลิงก์ (ชนิดต้องเดิม) | 200 `content` | 400 (`title` ว่าง ฯลฯ) / 403 / 404 (รวมหน่วยของวิชาอื่น) / 409 `course_closed` / 409 `content_kind_mismatch` |
| `DELETE contents/{content_id}/` | – | 204 — ไฟล์หายตามหลังบันทึกเสร็จ | 403 / 404 / 409 |
| `POST contents/{content_id}/publish/` · `unpublish/` · `move/` | `move`: `{direction}` | 200 `content` | 400 / 403 / 404 / 409 |


### 10.2 รูปแบบข้อมูล

- `module` = `{id, title, description, order, is_published, contents: [content]}`
- `content` = `{id, module, title, content_type, body, order, is_published, file_name, file_size, mime_type, file_link, download_link, external_url, youtube_id, allow_download, can_disable_download, show_title, created_at, updated_at}`
  - `allow_download` = **ค่าที่มีผลจริง** ; `can_disable_download` = หน้าต่างแก้ไขแสดงสวิตช์ดาวน์โหลดไหม — `true` เฉพาะไฟล์ที่เบราว์เซอร์เปิดดูได้ (PDF / รูป / เสียง / วิดีโอ / .txt) ; Word / PowerPoint / Excel / zip / .py / ข้อความ / ลิงก์ = `false` → ส่ง `allow_download: false` มา ระบบไม่สนใจ (200 ค่าคงเปิด — กพ1) ; เปลี่ยนไฟล์เป็นชนิดที่ปิดไม่ได้ → กลับเป็นเปิด
  - `content_type`: `text` / `file` / `image` / `video` / `audio` / `link` — **ระบบตั้งเอง เปลี่ยนภายหลังไม่ได้**
  - `body`: ชนิด `text` = เนื้อความ ; ชนิดอื่น = คำอธิบายเหนือไฟล์ / ลิงก์ (Markdown, ว่างได้)
  - `file_link`: ลิงก์ดูไฟล์ (ตอนพัฒนา `/media/…` ; ตอน deploy ลิงก์ชั่วคราว) ; ไม่มีไฟล์ = `null` ; ไฟล์ข้อความ (.txt / .py) บน S3 / B2 ใส่ `ResponseContentType: text/plain; charset=utf-8` ในลิงก์ (ตอนพัฒนา `common/dev_media.py` ใส่ charset ให้) — ไม่งั้นภาษาไทยอ่านไม่ออกเมื่อเปิดในเบราว์เซอร์ (แก้หลังตรวจขั้น 4.7 ก — ขจ1)
  - `download_link`: ลิงก์ดาวน์โหลดที่ได้ชื่อไฟล์เดิม — ที่เก็บไฟล์แบบ S3 / B2 ใส่ `ResponseContentDisposition: attachment; filename*=UTF-8''…` ในลิงก์ชั่วคราว ; ที่เก็บในเครื่องตอนพัฒนาได้ลิงก์เดียวกับ `file_link` (หน้าเว็บใช้ `<a download>` เพราะโดเมนเดียวกัน) ; ผู้สอนได้เสมอ (`allow_download` มีผลกับผู้เรียน — ขั้น 4.4)
  - `youtube_id`: รหัสวิดีโอ 11 ตัว (หน้าเว็บฝังผ่าน `youtube-nocookie.com`) ; ไม่ใช่ YouTube = `null`

### 10.3 สิ่งที่จดลง AuditLog

จด**เฉพาะการลบ** (ข้อตกลงก้อน 4) — `object_repr` ใส่รหัสวิชาด้วย เพราะหลังลบแล้วสืบกลับไม่ได้ว่าเป็นของวิชาไหน

| การกระทำ | `action` | `object_repr` | `changes` |
|---|---|---|---|
| ลบหน่วย | `delete` | `ฟังก์ชัน (204111)` | `{"title": ["ฟังก์ชัน", null], "content_count": [3, null]}` |
| ลบเนื้อหา | `delete` | `สรุป (204111)` | `{"title": [...], "content_type": ["text", null], "module": [12, null]}` |

### 10.4 ตรวจไฟล์ที่อัปโหลด (`content/file_types.py` — กถ1)

ตรวจ 3 ชั้นตามลำดับ (อ่านแค่ 8 KB แรก ไม่อ่านทั้งไฟล์เข้าหน่วยความจำ ; zip อ่านสารบัญโดยไม่แตกไฟล์):

| ชั้น | ตรวจอะไร | ไม่ผ่าน |
|---|---|---|
| 1 | นามสกุล (ไม่สนตัวพิมพ์) อยู่ในรายการ: `.pdf .docx .pptx .xlsx .txt .py .zip` (เอกสาร `file`) · `.jpg .jpeg .png .gif .webp` (`image`) · `.mp3 .m4a` (`audio`) · `.mp4 .webm` (`video`) — **ไม่รับ .html / .svg** | `content_file_type_not_allowed` |
| 2 | ไม่ว่าง และไม่เกิน `CONTENT_MAX_BYTES` 20 MB (วิดีโอ `CONTENT_VIDEO_MAX_BYTES` 100 MB — `settings.py`) | `content_file_empty` / `content_file_too_large` (+ `max_bytes`) |
| 3 | **เนื้อไฟล์ตรงนามสกุล**: PDF `%PDF-` · JPEG `FF D8 FF` · PNG ลายเซ็น 8 ไบต์ · GIF `GIF87a/89a` · WebP `RIFF…WEBP` · MP3 `ID3` หรือรหัสเริ่มเฟรม · MP4 / M4A กล่อง `ftyp` · WebM `1A 45 DF A3` · .docx / .pptx / .xlsx = zip ที่มี `[Content_Types].xml` + โฟลเดอร์ `word/` / `ppt/` / `xl/` · .zip = zip ที่อ่านได้ · .txt / .py = ไม่มีไบต์ศูนย์ (ข้อความ UTF-16 จึงไม่รับ) | `content_file_mismatch` |

- `mime_type` ที่บันทึกมาจากตารางนี้ (ไม่เชื่อค่าที่เบราว์เซอร์ส่งมา) ; ชื่อไฟล์เดิมตัดโฟลเดอร์ทิ้ง ยาวไม่เกิน 255 ตัว
- เก็บไฟล์ก่อนบันทึกแถว (นอกล็อกวิชา) → **บันทึกไม่สำเร็จด้วยเหตุใดก็ตาม ไฟล์ที่เพิ่งเก็บถูกลบทิ้ง** จากที่เก็บของมันเอง (`services.remove_files_on_failure`) รวมกรณีวิชาถูกปิด / หน่วยถูกลบระหว่างกำลังเก็บไฟล์ (ตรวจซ้ำตอนล็อก → 409 / 404) ; เก็บไฟล์ไม่ได้ → 503 `file_upload_failed`
- ขนาดไฟล์ตรวจหลังรับไฟล์ครบแล้ว (Django เขียนไฟล์ใหญ่กว่า 2.5 MB ลงไฟล์ชั่วคราว ไม่ค้างในหน่วยความจำ) — หน้าเว็บควรตรวจขนาดก่อนส่ง ; **ตอน deploy วัดการอัปโหลด 100 MB บน Render จริง**

### 10.5 ผู้เรียนดูเนื้อหา (ขั้น 4.4)

`GET /api/v1/courses/{id}/modules/` ที่อยู่เดียวกับผู้สอน — **ผู้เรียนได้คำตอบฉบับของผู้เรียน** (สลับตามบทบาท แบบเดียวกับ `/courses/{id}/`)

- **ใครดูได้**: ผู้เรียนที่**กำลังเรียน** (`Enrollment` active) ในวิชาที่**เผยแพร่แล้ว** (`academics.access.get_enrolled_course`) — วิชาที่ปิดแล้วดูย้อนหลังได้ ; ไม่ได้เรียน / ถูกถอน / วิชายังไม่เผยแพร่ = 404
- **เห็นอะไร**: เฉพาะหน่วยที่เผยแพร่ + เนื้อหาที่เผยแพร่ในหน่วยนั้น เรียงตามลำดับ — เนื้อหาที่เผยแพร่แต่อยู่ในหน่วยที่ยังไม่เผยแพร่ **ไม่เห็น** ; หน่วยที่เผยแพร่แต่ยังไม่มีเนื้อหาเผยแพร่ **ยังแสดง** (`contents: []` — กฝ1)
- `student_module` = `{id, title, description, contents: [student_content]}`
- `student_content` = `{id, title, content_type, body, file_name, file_size, mime_type, file_link, download_link, external_url, youtube_id, allow_download, show_title}` — `show_title = false` → หน้าเว็บซ่อนหัวข้อจากสายตา (ยังส่ง `title` ให้โปรแกรมอ่านหน้าจอ — v2.10) ; **ไม่มี** สถานะเผยแพร่ / ลำดับ / หน่วย / เวลา
- **ดาวน์โหลด (กฑ2)**: `allow_download = false` → `download_link = null` เสมอ (backend ไม่ส่งลิงก์ ไม่ใช่แค่ซ่อนปุ่ม) แต่ `file_link` ยังมีให้เปิดดู / เล่นในหน้า (บันทึกไฟล์ที่เปิดดูได้ยังทำได้ — ไม่ได้กันการคัดลอก 100%) ; ลิงก์ / YouTube = `null` ; ปิดได้เฉพาะไฟล์ที่เบราว์เซอร์เปิดดูได้ — ชนิดอื่น (Word / zip / .py ฯลฯ) ได้ลิงก์ดาวน์โหลดเสมอ เพราะเปิดดูก็คือดาวน์โหลด (กพ1)
- คำสั่งฐานข้อมูลคงที่ไม่ว่ามีกี่หน่วย (ดึงเนื้อหาทุกหน่วยในคำสั่งเดียว)

## 11. แบบทดสอบ — ผู้สอน (ก้อน 5 — UC-10)

ตั้งค่าแบบทดสอบ (ขั้น 5.3 ก — §11.1–11.3) ; คำถาม + สื่อ (ขั้น 5.3 ข — §11.4–11.6) ; ฉบับผู้เรียนในขั้น 5.4 — การตัดสินใจอยู่ใน `docs/decisions/block-5.md`

- **สิทธิ์** (`assessments/access.py`): ดู = ผู้สอนเจ้าของวิชา + ผู้ดูแลระบบ ; แก้ = ผู้สอนเจ้าของเท่านั้น — ผู้ดูแลระบบได้ 403 `quiz_read_only` ; ผู้สอนวิชาอื่น / ผู้เรียน = 404 ; วิชาที่ปิดแล้วแก้ไม่ได้ (409 `course_closed`) ; รหัสแบบทดสอบของวิชาอื่น = 404
- **ล็อกหลังมีผู้เรียนทำ** (มี `QuizAttempt` ≥ 1 แถว): แก้ได้เฉพาะ `title` / `description` / `available_from` / `available_until` — เปลี่ยนช่องอื่นได้ 409 `quiz_locked` (ส่งค่าเดิมของช่องที่ล็อกมาด้วยได้ เพราะฟอร์มส่งทุกช่อง) ; เหตุผล: กันคะแนนที่ได้ไปแล้วไม่ตรงกับแบบทดสอบที่เปลี่ยน
- การแก้ทุกอย่างล็อกแถววิชา + แถวแบบทดสอบ (ขั้น 5.4 ตอนเริ่มทำล็อกแถวแบบทดสอบเดียวกัน — การตรวจล็อกกับการเริ่มทำจึงไม่สวนกัน)

### 11.1 ที่อยู่ (ทั้งหมดขึ้นต้นด้วย `/api/v1/courses/{id}/`)

| ที่อยู่ | ส่ง | ได้ | error |
|---|---|---|---|
| `GET quizzes/` | – | 200 `[quiz_summary]` ทุกสถานะ ตามลำดับที่สร้าง | 404 |
| `POST quizzes/` | `{title, description?, module?, time_limit_minutes?, max_attempts?, available_from?, available_until?, shuffle_questions?, shuffle_choices?, show_question_results?}` | 201 `quiz_detail` ยังไม่เผยแพร่ | 400 / 403 / 404 / 409 |
| `GET quizzes/{quiz_id}/` | – | 200 `quiz_detail` (มีคำตอบที่ถูก) | 404 |
| `PATCH quizzes/{quiz_id}/` | ช่องเดียวกับ POST (ส่งเฉพาะที่แก้) | 200 `quiz_detail` | 400 / 403 / 404 / 409 `quiz_locked` / `course_closed` |
| `POST quizzes/{quiz_id}/publish/` | – | 200 — ครั้งแรกตั้ง `published_at` ; เป็นอยู่แล้ว = 200 | 409 `quiz_has_no_questions` / `quiz_no_points` |
| `POST quizzes/{quiz_id}/unpublish/` | – | 200 — `published_at` คงไว้ (ยังนับว่าเคยเผยแพร่) | 403 / 404 / 409 |
| `DELETE quizzes/{quiz_id}/` | – | 204 — คำถาม / สื่อ + ไฟล์หายตาม | 409 `quiz_is_published` / `quiz_has_attempts` |

ตรวจช่อง: `title` บังคับ ≤ 200 ตัว ; `time_limit_minutes` 1–1440 หรือ null (ไม่จับเวลา) ; `max_attempts` 1–100 หรือ null (ไม่จำกัด) ; `module` = บทของวิชานี้หรือ null (บทของวิชาอื่น → `does_not_exist`) ; เวลาปิดต้องหลังเวลาเปิด (เทียบกับค่าที่บันทึกไว้ด้วย) → `{"available_until": ["quiz_range_invalid"]}`

### 11.2 รูปแบบข้อมูล

- `quiz_summary` = `{id, title, description, module, module_title, time_limit_minutes, max_attempts, available_from, available_until, shuffle_questions, shuffle_choices, show_question_results, is_published, published_at, question_count, total_points, student_count, is_locked, can_delete, created_at, updated_at}` — `total_points` = ผลรวมคะแนนทุกข้อเป็นข้อความทศนิยม 2 ตำแหน่ง ; `student_count` = ผู้เรียนที่เริ่มทำแล้ว (นับคน) ; `is_locked` = `student_count > 0` ; `can_delete` = ไม่เคยเผยแพร่
- `quiz_detail` = `quiz_summary` + `questions: [question]`
- `question` = `{id, question_type, text, order, points, media: [{id, media_type, order, file_link, file_name, file_size, mime_type, external_url, youtube_id, alt_text}], choices: [{id, blank_no, text, image_link, image_alt, is_correct, order}], pairs: [{id, left_text, left_image_link, left_image_alt, right_text, is_distractor, order}]}`
- คะแนนต่อข้อ 0 ได้ (ข้อไม่คิดคะแนน — คฏ2) แต่ `total_points` ต้อง ≥ 1 ทั้งตอนเผยแพร่และตลอดที่เผยแพร่อยู่

### 11.3 สิ่งที่จดลง AuditLog

| การกระทำ | `action` | `object_repr` | `changes` |
|---|---|---|---|
| ลบแบบทดสอบ | `delete` | `แบบทดสอบท้ายบทที่ 3 (204111)` | `{"title": [..., null], "question_count": [5, null]}` |

### 11.4 คำถาม (ขั้น 5.3 ข)

| ที่อยู่ | ส่ง | ได้ | error |
|---|---|---|---|
| `POST quizzes/{quiz_id}/questions/` | `question` (ด้านล่าง) — JSON หรือ multipart | 201 `question` ต่อท้าย | 400 / 403 / 404 / 409 `quiz_locked` / `quiz_total_points_min` / 503 |
| `PUT questions/{question_id}/` | `question` (ไม่ต้องส่ง `question_type` — ชนิดเปลี่ยนไม่ได้ ; `points` ไม่ส่ง = คงเดิม) | 200 `question` | เหมือนข้างบน |
| `DELETE questions/{question_id}/` | – | 204 — ลำดับข้อที่เหลือเรียงใหม่ | 403 / 404 / 409 |
| `POST questions/{question_id}/move/` | `{direction: "up" \| "down"}` | 200 `question` | 400 / 403 / 404 / 409 |

ข้อมูลข้อ (`question` ขาเข้า):
- `{question_type: "mcq" | "true_false" | "matching", text (≤ 5,000), points? (≥ 0 ทศนิยม 2 ตำแหน่ง ; ไม่ส่งตอนเพิ่ม = 1)}` + ตามชนิด:
  - `mcq`: `choices: [{id?, text, image_alt, is_correct, remove_image}]` — **2–6 ตัว** (`choice_count_invalid` — คฎ2), ถูก 1 ตัวพอดี (`correct_choice_required`), ข้อความหรือรูป (`choices.N.text: choice_text_or_image_required`), คำอธิบายรูป `image_alt` ไม่บังคับ (คฮ2 — ขั้น 5.9 ค ; ว่างแล้วหน้าเว็บใช้ข้อความหรือ "รูปที่ N" แทน), ข้อความห้ามซ้ำ (`choice_duplicate`)
  - `true_false`: `answer: true | false` — ระบบสร้างตัวเลือก "ถูก" / "ผิด" ("ถูก" ก่อนเสมอ)
  - `matching`: `pairs: [{id?, left_text, left_image_alt, right_text, is_distractor, remove_image}]` — คู่ปกติ 1–10 (`pair_count_invalid`), ตัวเลือกฝั่งขวาไม่ซ้ำรวมตัวหลอก 2–10 (`option_count_invalid`), ฝั่งซ้ายมีข้อความหรือรูป (`pair_left_required` ; `left_image_alt` ไม่บังคับ — คฮ2), ตัวหลอกห้ามซ้ำคำตอบ (`pairs.N.right_text: distractor_matches_answer`), ตัวหลอกไม่มีฝั่งซ้าย (ระบบล้างให้) และแนบรูปไม่ได้ (`distractor_has_image`)
- ฝั่งขวา / ตัวเลือกเทียบซ้ำแบบตัดช่องว่างหัวท้าย — **ตัวพิมพ์เล็ก / ใหญ่นับว่าต่างกัน** (`block-5.md` "จับคู่ — คำตอบซ้ำ" ; ขั้น 5.3 ข เคยเขียนว่าไม่สนตัวพิมพ์ — แก้ในขั้น 5.4 ข)
- **บันทึกทั้งข้อ**: แถวที่มี `id` = แก้ (รูปเดิมคงไว้) ; ไม่มี `id` = สร้าง ; แถวเดิมที่ไม่ได้ส่ง = ลบ (รูปถูกลบตาม) ; `id` ของข้ออื่น → `choices.N.id: does_not_exist`
- ชนิด `dropdown` / `short_answer` ยังสร้างไม่ได้ (`invalid_choice`) — ทำใน "ก้อน 5 ส่วนที่ 2" (คซ1)
- error รายแถวใช้ชื่อช่อง `choices.2.text` (ลำดับนับจาก 0)

### 11.5 รูปของตัวเลือก / ฝั่งซ้าย (คฐ1)

มีรูปแนบ → ส่ง **multipart** แทน JSON: ช่อง `data` = ข้อมูลข้อเป็นข้อความ JSON + ไฟล์ `choice_image_<ลำดับแถว>` (ปรนัย) / `pair_image_<ลำดับแถว>` (จับคู่) — ตัวอย่าง `choice_image_1` = รูปของตัวเลือกแถวที่ 2

| อยากทำ | ส่ง |
|---|---|
| คงรูปเดิม | `id` เดิม ไม่แนบไฟล์ |
| ใส่ / เปลี่ยนรูป | แนบไฟล์ของแถวนั้น (รูปเดิมลบหลังบันทึกเสร็จ) |
| เอารูปออก | `remove_image: true` (ต้องเหลือข้อความ) — คำอธิบายรูปถูกล้างตาม |

- รับแค่รูป JPG / PNG / WebP / GIF ≤ 20 MB (ไม่ใช่รูป → `quiz_image_type_not_allowed`) ; ตัวตรวจเนื้อไฟล์ / ขนาดของ §10.4 (`content_file_*`)
- ชื่อไฟล์ไม่ตรงรูปแบบ / แถวที่ไม่มี / ผิดชนิดข้อ → `{"<ชื่อไฟล์>": ["invalid"]}` ; `data` ไม่ใช่ JSON → `{"data": ["invalid"]}`
- ลำดับ: ตรวจสิทธิ์ + ล็อกการแก้ (ไม่ล็อกแถว) → ตรวจข้อมูล → เก็บรูป (ไม่ถือล็อก — กป1) → ล็อกวิชา + แบบทดสอบ ตรวจซ้ำแล้วบันทึก ; ไม่สำเร็จที่ขั้นใด → รูปที่เพิ่งเก็บถูกลบ

### 11.6 สื่อประกอบโจทย์ (ขร3 / ขศ2 / ขล1)

| ที่อยู่ | ส่ง | ได้ | error |
|---|---|---|---|
| `POST questions/{question_id}/media/` | multipart `{file, alt_text?}` (รูป ≤ 20 MB / วิดีโอ MP4 · WebM ≤ 100 MB) **หรือ** JSON `{url, alt_text?}` (ลิงก์ YouTube) | 201 `media` ต่อท้าย | 400 (`quiz_media_type_not_allowed` / `content_file_*` / `url: youtube_url_required` / `file: required`) / 409 `quiz_media_limit` (ข้อละ ≤ 3) / `quiz_locked` / 503 |
| `PATCH media/{media_id}/` | `{alt_text}` | 200 `media` | 400 / 403 / 404 / 409 |
| `DELETE media/{media_id}/` | – | 204 — ไฟล์ลบหลังบันทึกเสร็จ ; ลำดับที่เหลือเรียงใหม่ | 403 / 404 / 409 |
| `POST media/{media_id}/move/` | `{direction}` | 200 `media` | 400 / 403 / 404 / 409 |

- ลิงก์ YouTube เก็บเป็นลิงก์มาตรฐาน `https://www.youtube.com/watch?v=<รหัส>` (แบบเนื้อหา §10) ; เปลี่ยนไฟล์ / ลิงก์ = ลบแล้วเพิ่มใหม่
- `media` = `{id, media_type, order, file_link, file_name, file_size, mime_type, external_url, youtube_id, alt_text}`
- ทุกที่อยู่ใน §11.4–11.6: ผู้ดูแลระบบ 403 `quiz_read_only` ; มีผู้เรียนทำแล้ว 409 `quiz_locked`

### 11.7 ผลการทำ (ขั้น 5.7 ข — UC-11)

แท็บ "ผลการทำ" + หน้า "ดู" ของผู้สอน — **ดูอย่างเดียว** ; สิทธิ์ = ดูแบบทดสอบ (ผู้สอนเจ้าของ + ผู้ดูแลระบบ ; วิชาที่ปิดแล้วดูได้) ; ผู้สอนวิชาอื่น / ผู้เรียน = 404
โค้ด: `assessments/result_views.py` → `result_services.py` ; ตัวแปลงข้อมูล `result_serializers.py` ; การตัดสินใจ: `docs/decisions/block-5.md` (คผ2 / คฝ1 / คพ1 / คฟ1 / คบ1 ขั้น 5.7 ข)

| ที่อยู่ | ส่ง | ได้ | error |
|---|---|---|---|
| `GET quizzes/{quiz_id}/results/?filter=&search=&page=` | `filter` = `all` (ค่าเริ่มต้น) / `not_started` ; `search` ชื่อ / นามสกุล / รหัสนักศึกษา ≤ 100 ตัว | 200 แบ่งหน้าละ 20 `{count, next, previous, results: [result_row], summary, total_points, server_now}` | 400 `filter` / `search` ผิด / 404 (รวมหน้าที่ไม่มี) |
| `GET quizzes/{quiz_id}/results/{student_id}/` | – | 200 `{student, total_points, best_score, attempts: [attempt_summary] (ครั้งล่าสุดก่อน), server_now}` | 404 (ไม่ใช่ผู้เรียนของวิชา / ยังไม่เคยทำ) |
| `GET attempts/{attempt_id}/` | – | **ที่อยู่เดียวกับผู้เรียน** (§12.2) — ผู้สอน / ผู้ดูแลระบบได้ `teacher_attempt` | 404 / 409 `attempt_in_progress` |

- **รายชื่อ = ผู้เรียนที่กำลังเรียนอยู่เท่านั้น** (ถูกถอนแล้วไม่แสดง) เรียงตามรหัสนักศึกษา ; ก่อนนับ ปิดการทำที่หมดเวลาของแบบทดสอบนี้ก่อน (lazy — §12.1)
- `result_row` = `{student: {id, first_name, last_name, student_or_staff_id}, status, attempt_count, best_score, in_progress_due_at}` — ไม่มีอีเมล
  - `status`: `in_progress` (มีครั้งที่กำลังทำ — มาก่อนเสมอ) / `submitted` (ส่งแล้วอย่างน้อย 1 ครั้ง — หน้าจอแสดง "ส่งแล้ว" คบ1) / `not_started`
  - `best_score` = คะแนนสูงสุดของครั้งที่ตรวจแล้ว (คะแนนที่นับ) ; ยังไม่มี = `null` ; `in_progress_due_at` = กำหนดส่งของครั้งที่กำลังทำ (หน้าเว็บคิด "เหลือ x นาที" เทียบกับ `server_now`)
- `summary` = `{enrolled, done, in_progress, not_started, average_score}` — **ไม่ขึ้นกับตัวกรอง / คำค้น** ; `done` = คนที่มีคะแนนที่นับแล้ว ; `average_score` = ค่าเฉลี่ยของคะแนนที่นับ (เฉพาะคนที่มี) ทศนิยม 2 ตำแหน่ง หรือ `null` ; ไม่มีตัวเลข "รอตรวจ" จนถึงก้อน 5 ส่วนที่ 2 (คฝ1)
- `teacher_attempt` = `attempt` (§12.3) + `{student, answer_key}` — **มี `questions` เสมอ** แม้แบบทดสอบตั้ง "แสดงเฉพาะคะแนนรวม" (สวิตช์นั้นใช้กับผู้เรียน) ; ก่อนตอบปิดการทำที่หมดเวลาก่อน (ครั้งที่เพิ่งหมดเวลาจึงดูได้ทันที)
  - `answer_key` = `{"<question_id>": {"choices": [id ตัวเลือกที่ถูก]}}` (ปรนัย / ถูก-ผิด) หรือ `{"pairs": {"<id คู่ปกติ>": "<ฝั่งขวาที่ถูก>"}}` (จับคู่)
  - ยังกำลังทำ → 409 `attempt_in_progress` (คฟ1: กันผู้สอนเห็นคำตอบครึ่งทาง — ดูได้หลังผู้เรียนส่งหรือหมดเวลา)

## 12. แบบทดสอบ — ผู้เรียน (ก้อน 5 — UC-16)

อ้างอิง: `docs/decisions/block-5.md` (การทำแบบทดสอบ / เวลา / คฒ1) ; โค้ด: `assessments/student_views.py` → `access.py` → `attempt_services.py` ; ตัวแปลงข้อมูล `student_serializers.py`

**ขั้น 5.4 ก** = รายการ / ก่อนเริ่ม / เริ่มทำ / ดูการทำ / บันทึกคำตอบ / ปิดเมื่อหมดเวลา ; **ขั้น 5.4 ข** = ส่ง + ตรวจคะแนนอัตโนมัติ (`grading.py`) + ผล (§12.4)

### 12.1 สิทธิ์และกติการ่วม

- ผู้เรียนต้อง **กำลังเรียน** ในวิชาที่ **เผยแพร่แล้ว** (ตัวเดียวกับหน้าบทเรียน §10) — ไม่ผ่าน / การทำของคนอื่น → 404
- เห็นแบบทดสอบที่ **เผยแพร่อยู่** หรือ **เคยทำแล้ว** (ผู้สอนยกเลิกเผยแพร่ภายหลัง → คนที่ทำค้างอยู่ทำต่อ / ส่งได้, คนใหม่เริ่มไม่ได้ — ไม่ให้เสียงานกลางคัน)
- วิชาที่ปิดแล้ว: ดูได้ เริ่มทำใหม่ไม่ได้ (`quiz_closed`)
- **เวลามาจากเซิร์ฟเวอร์เท่านั้น** ; การทำที่เลย `due_at` ถูกปิดเป็น `auto_submitted` (เวลาส่ง = `due_at`) **ตอนมีคำขอที่แตะการทำนั้น** (รายการ / ก่อนเริ่ม / เริ่มทำ / ดูการทำ / บันทึกคำตอบ) — ไม่มีงานเบื้องหลัง (CLAUDE.md "ข้อควรระวัง" ข้อ 1)
- **ข้อมูลฉบับผู้เรียนไม่มีเฉลยเด็ดขาด** — ไม่มี `is_correct`, `right_text`, `is_distractor` ; ลิงก์ไฟล์สื่อมีเฉพาะในการทำที่เริ่มแล้ว

### 12.2 ที่อยู่ (ขึ้นต้นด้วย `/api/v1/courses/{id}/`)

| ที่อยู่ | ส่ง | ได้ | error |
|---|---|---|---|
| `GET quizzes/` | – | 200 `[student_quiz]` เรียงตามที่สร้าง — **ที่อยู่เดียวกับผู้สอน** (§11) ผู้เรียนได้ฉบับนี้ | 404 |
| `GET quizzes/{quiz_id}/` | – | 200 `student_quiz` + `attempts: [attempt_summary]` (ครั้งล่าสุดก่อน) — ไม่มีโจทย์ | 404 |
| `POST quizzes/{quiz_id}/attempts/` | – | **201** `attempt` ใหม่ / **200** การทำที่ค้างอยู่ (กันเปิด 2 แท็บ — ล็อกแถวแบบทดสอบ) | 404 / 409 `quiz_not_open` / `quiz_closed` / `quiz_no_attempts_left` / `quiz_empty` |
| `GET attempts/{attempt_id}/` | – | 200 `attempt` | 404 |
| `PUT attempts/{attempt_id}/answers/{question_id}/` | `{response}` | 200 `{question, response}` — เขียนทับ ; `response` ว่าง (`null` / `{}`) = ลบคำตอบ | 400 `response: invalid` / 404 / 409 `quiz_time_over` / `quiz_attempt_submitted` |
| `POST attempts/{attempt_id}/submit/` | – | 200 `attempt` (ผล — §12.4) — ตรวจทันที (ขฝ1) ; เลยเวลาแล้ว = `auto_submitted` (เวลาส่ง = `due_at`) ; **ส่งซ้ำ = 200 ผลเดิม** (ไม่ตรวจใหม่) ; ข้อที่ยังไม่ตอบได้ 0 | 404 |

### 12.3 รูปแบบข้อมูล

- `student_quiz` = `{id, title, description, module, module_title, time_limit_minutes, max_attempts, available_from, available_until, show_question_results, question_count, total_points, state, attempt_count, attempts_left, best_score, in_progress_attempt}`
  - `state` (กลุ่มในแท็บแบบทดสอบ — ขภ2): `in_progress` (มีการทำค้าง — มาก่อนเสมอ) / `available` / `not_yet_open` / `done` (ครบจำนวนครั้ง) / `closed` (เลยเวลาปิด / วิชาปิด / ยกเลิกเผยแพร่)
  - `attempts_left` = `null` เมื่อไม่จำกัด ; `best_score` = คะแนนสูงสุดของครั้งที่ตรวจแล้ว (ครั้งที่นับ) ; `in_progress_attempt` = id การทำที่ค้าง (ปุ่ม "ทำต่อ")
- `attempt_summary` = `{id, attempt_number, status, started_at, due_at, submitted_at, score, graded_at}` — `status` = `in_progress` / `submitted` / `auto_submitted` ; ตรวจเสร็จดูจาก `graded_at` (คฒ1)
- `attempt` = `attempt_summary` + `{quiz: {id, title, time_limit_minutes, show_question_results}, server_now, total_points, questions, answers, results}`
  - `due_at` + `server_now` → หน้าเว็บนับถอยหลังด้วยผลต่าง (นาฬิกาเครื่องผู้เรียนอาจเพี้ยน) ; `due_at = null` = ไม่มีกำหนด
  - `due_at` = เร็วกว่าระหว่าง `started_at + time_limit_minutes` กับ `available_until` — **ล็อกตอนเริ่ม** (ผู้สอนเลื่อนเวลาปิดภายหลังไม่กระทบคนที่เริ่มแล้ว)
  - `questions` (เฉพาะตอน `in_progress`) เรียงตามลำดับที่สุ่มไว้ตอนเริ่ม (`QuizAttempt.layout` — คงที่ตลอดการทำ) : `{id, question_type, text, points, media, choices: [{id, text, image_link, image_alt}], pairs: [{id, left_text, left_image_link, left_image_alt}], options: [ข้อความฝั่งขวา]}`
    - ปรนัยสุ่มตัวเลือกเมื่อเปิด `shuffle_choices` ; ถูก/ผิด "ถูก" ก่อนเสมอ ; จับคู่ `pairs` = เฉพาะคู่ปกติ, `options` = ฝั่งขวาไม่ซ้ำ (คำตอบซ้ำรวมเป็นตัวเดียว + ตัวหลอก) สุ่มเสมอ (ขผ4)
  - `answers` = `{"<question_id>": response}`
- `response`: ปรนัย / ถูก-ผิด `{"choice": <id ตัวเลือกของข้อนี้>}` ; จับคู่ `{"pairs": {"<id คู่ปกติ>": "<ข้อความใน options>"}}` (ตอบบางคู่ได้)

### 12.4 ตรวจคะแนน + ผล (ขั้น 5.4 ข)

**ตรวจ** (`assessments/grading.py` — เรียกตอนส่งเอง และตอนปิดการทำที่หมดเวลาแบบ lazy):

| ชนิด | คะแนน |
|---|---|
| ปรนัย / ถูก-ผิด | ตัวเลือกที่ตอบถูก = คะแนนเต็มของข้อ ; ผิด = 0 |
| จับคู่ | คะแนนข้อ × คู่ที่ถูก ÷ คู่ปกติทั้งหมด — เทียบข้อความแบบตัดช่องว่างหัวท้าย **ตัวพิมพ์เล็ก / ใหญ่นับว่าต่างกัน** ; คำตอบซ้ำถูกทุกคู่ที่ตรง ; เลือกตัวหลอก = ผิดคู่นั้น (ไม่ติดลบ) |
| ไม่ตอบ | 0 — **ไม่สร้างแถว `Answer` เปล่า** |

- ปัดทศนิยม 2 ตำแหน่ง ปัดครึ่งขึ้น **รายข้อ** แล้วค่อยรวม (คะแนนรายข้อที่เห็นรวมกันเท่าคะแนนรวมพอดี)
- บันทึก `Answer.is_correct` (= ถูกครบ) + `points_awarded` ; `QuizAttempt.score` = ผลรวม, `graded_at` = เวลาส่ง (คฒ1 — `status` คงเดิม)
- ข้อ 0 คะแนน (คฏ2) บอกถูก / ผิดได้ แต่ได้ 0 ; คะแนนที่นับในรายการ (`best_score`) = ครั้งที่ได้สูงสุด
- ไม่จดลง AuditLog (การส่ง / ตรวจอัตโนมัติไม่ใช่การกระทำของผู้สอน / ผู้ดูแลระบบ)

**ผล** (`attempt` หลังส่ง — ตอบจาก `submit/` และ `GET attempts/{id}/`):

| สวิตช์ `show_question_results` | ได้ |
|---|---|
| ปิด (ขป1 + ขฮ1) | `score`, `total_points`, เวลา — `questions: []`, `answers: {}`, `results: {}` (ไม่มีโจทย์) |
| เปิด (ขอ1) | + `questions` (ลำดับเดิมที่ผู้เรียนเห็น รูปแบบเดียวกับระหว่างทำ) + `answers` (คำตอบของฉัน) + `results` |

- `results` = `{"<question_id>": {result, points_awarded, pair_results}}`
  - `result`: `correct` / `wrong` / `partial` (จับคู่ถูกบางคู่) / `unanswered` → ป้าย ถูก / ผิด / ถูกบางส่วน / ไม่ได้ตอบ
  - `pair_results` (จับคู่เท่านั้น) = `{"<id คู่>": true/false}` — บอกแค่ว่าที่ฉันเลือกถูกไหม
- **ไม่บอกคำตอบที่ถูกในทุกกรณี** (ขถ1) — ไม่มี `is_correct` ของตัวเลือก, ไม่บอกว่าคู่ที่ผิดควรตอบอะไร, ไม่บอกว่าตัวไหนเป็นตัวหลอก

## 13. งานที่มอบหมาย — ผู้สอน (ก้อน 6 — UC-11)

ขั้น 6.3 ; ฉบับผู้เรียน (ส่งงาน) อยู่ใน §14 (ขั้น 6.5) และตรวจให้คะแนนในขั้น 6.6 — การตัดสินใจอยู่ใน `docs/decisions/block-6.md`

- **สิทธิ์** (`assignments/access.py`): ดู = ผู้สอนเจ้าของวิชา + ผู้ดูแลระบบ ; แก้ = ผู้สอนเจ้าของเท่านั้น — ผู้ดูแลระบบได้ 403 `assignment_read_only` ; ผู้สอนวิชาอื่น = 404 ; ผู้เรียนที่ `GET` 2 ที่อยู่แรกได้ฉบับผู้เรียน (§14) ส่วนที่อยู่อื่นได้ 404 ; วิชาที่ปิดแล้วแก้ไม่ได้ (409 `course_closed`) ; รหัสงานของวิชาอื่น = 404
- **ล็อกคะแนนเต็ม** (งธ1): ตรวจแล้วอย่างน้อย 1 คน → เปลี่ยน `max_score` ได้ 409 `assignment_max_score_locked` ; ช่องอื่นแก้ได้เสมอ (ส่งค่าเดิมมาด้วยได้ เพราะฟอร์มส่งทุกช่อง)
- **ห้ามเป็นงานเปล่าขณะเผยแพร่** (งผ1): ต้องมี `description` หรือไฟล์แนบอย่างน้อย 1 อย่าง — ตรวจตอนเผยแพร่, ตอนล้างโจทย์ และตอนลบไฟล์แนบ ; ร่างเป็นงานเปล่าได้
- แก้ `due_at` / `late_policy` ภายหลังได้ แต่ `is_late` ของคนที่ส่งแล้วไม่เปลี่ยน ; ตั้งกำหนดส่งเป็นเวลาที่ผ่านไปแล้วได้ (บันทึกงานย้อนหลัง — หน้าจอเป็นคนเตือน)
- การแก้ทุกอย่างล็อกแถววิชา + แถวงาน — **การส่ง (6.5 — `get_student_assignment(lock=True)`) และการตรวจ (6.6) ล็อกแถวงานเดียวกัน** ไม่งั้นตรวจคนแรกสวนกับการแก้คะแนนเต็ม หรือการส่งสวนกับการแก้กำหนดส่งได้

### 13.1 ที่อยู่ (ทั้งหมดขึ้นต้นด้วย `/api/v1/courses/{id}/`)

| ที่อยู่ | ส่ง | ได้ | error |
|---|---|---|---|
| `GET assignments/` | – | 200 `[assignment]` ทุกสถานะ ตามลำดับที่สร้าง | 404 |
| `POST assignments/` | `{title, max_score, late_policy, description?, module?, due_at?}` | 201 `assignment` เป็นร่าง | 400 / 403 / 404 / 409 |
| `GET assignments/{assignment_id}/` | – | 200 `assignment` | 404 |
| `PATCH assignments/{assignment_id}/` | ช่องเดียวกับ POST (ส่งเฉพาะที่แก้) | 200 `assignment` | 409 `assignment_max_score_locked` / `assignment_empty` |
| `POST assignments/{assignment_id}/publish/` | – | 200 — ครั้งแรกตั้ง `published_at` ; เป็นอยู่แล้ว = 200 | 409 `assignment_empty` |
| `POST assignments/{assignment_id}/unpublish/` | – | 200 — `published_at` และงานที่ส่งแล้วคงไว้ | 403 / 404 / 409 |
| `DELETE assignments/{assignment_id}/` | – | 204 — ไฟล์แนบหายตาม | 409 `assignment_is_published` / `assignment_has_submissions` |
| `POST assignments/{assignment_id}/attachments/` | multipart `{file}` — 1 ไฟล์ต่อคำขอ | 201 `attachment` ต่อท้าย | §13.3 |
| `DELETE assignment-attachments/{attachment_id}/` | – | 204 — ไฟล์จริงลบหลังบันทึกเสร็จ | 409 `assignment_empty` |

ตรวจช่อง: `title` บังคับ ≤ 200 ตัว ; `max_score` บังคับ 0.01–99999.99 ; `late_policy` บังคับ `accept_late` / `closed_after_due` (ไม่มีค่าเริ่มต้น เพราะมีผลว่าผู้เรียนส่งได้หรือไม่ได้) ; `module` = บทของวิชานี้หรือ null (ของวิชาอื่น → `does_not_exist`) ; `due_at` null = ไม่มีกำหนดส่ง

### 13.2 รูปแบบข้อมูล

- `assignment` = `{id, title, description, module, module_title, max_score, due_at, late_policy, is_published, published_at, attachments: [attachment], student_count, submitted_count, pending_count, graded_count, max_score_locked, can_delete, created_at, updated_at}` — รายการและรายละเอียดใช้รูปแบบเดียวกัน
  - `student_count` / `submitted_count` / `pending_count` (รอตรวจ) นับเฉพาะผู้เรียนที่ยังเรียนอยู่ — ไม่งั้นได้ "ส่งแล้ว 43 / 42 คน"
  - `graded_count` นับทุกคนที่ตรวจแล้ว **รวมคนที่ถอนแล้ว** เพราะใช้ตัดสิน `max_score_locked` — จึงอาจไม่เท่ากับ `submitted_count - pending_count`
  - `can_delete` = ไม่ได้เผยแพร่อยู่ + ไม่มีคนส่ง (นับคนที่ถอนแล้วด้วย จึงอาจเป็น `false` ทั้งที่ `submitted_count` = 0)
- `attachment` = `{id, file_name, file_size, mime_type, file_link, download_link}` — ความหมายเดียวกับเนื้อหา (§10.2)

### 13.3 ไฟล์ประกอบโจทย์ (`assignments/file_types.py`)

- รับไฟล์เนื้อหาทุกชนิด (§10.4) + `.ipynb` `.c` `.java` `.csv` (งฝ1) ; ขนาดเท่าเนื้อหา (20 MB / วิดีโอ 100 MB) ; ไม่เกิน 10 ไฟล์ต่องาน (งป1)
- ตรวจ 3 ชั้นด้วยตัวตรวจเดียวกับเนื้อหา: นามสกุล → `assignment_file_type_not_allowed` ; ว่าง / ใหญ่เกิน / เนื้อไฟล์ไม่ตรง → `content_file_empty` / `content_file_too_large` / `content_file_mismatch` (รหัสเดิม) ; 4 ชนิดที่เพิ่มเป็นข้อความ ตรวจว่าไม่มีไบต์ศูนย์ และ `.ipynb` ต้องขึ้นต้นด้วย `{`
- เก็บไฟล์ก่อนล็อก → ล็อกแล้วตรวจสิทธิ์และจำนวนซ้ำ → ไม่ผ่านลบไฟล์ที่เพิ่งเก็บ (กป1) ; เก็บไม่ได้ → 503 `file_upload_failed`

### 13.4 สิ่งที่จดลง AuditLog

จดการลบงาน (แบบเดียวกับแบบทดสอบ) ; การให้คะแนน (`grade`) อยู่ใน §15

| การกระทำ | `action` | `object_repr` | `changes` |
|---|---|---|---|
| ลบงาน | `delete` | `ฝึกเขียนลูป while (204111)` | `{"title": [..., null], "attachment_count": [2, null]}` |

## 14. งานที่มอบหมาย — ผู้เรียน (ก้อน 6 — UC-17)

ขั้น 6.5 — การตัดสินใจอยู่ใน `docs/decisions/block-6.md` (กติกาการส่ง งถ2, ไฟล์ งต1, หัวข้อขั้น 6.5: งภ1 / งม1)

- **สิทธิ์** (`assignments/access.py` ส่วนผู้เรียน): กำลังเรียน + วิชาเผยแพร่แล้ว (เงื่อนไขเดียวกับหน้าบทเรียน / แบบทดสอบ) ; เห็นงานที่**เผยแพร่อยู่ หรือเคยส่งแล้ว** (ผู้สอนยกเลิกเผยแพร่ภายหลัง ยังดูงาน / คะแนนของตัวเองได้) ; ไม่ผ่าน → 404
- `GET assignments/` และ `GET assignments/{id}/` เป็น**ที่อยู่เดียวกับผู้สอน** — ผู้เรียนได้ฉบับของตัวเอง (แบบเดียวกับแบบทดสอบ §12)
- **เวลาใช้ของเซิร์ฟเวอร์เท่านั้น** — เซิร์ฟเวอร์บอกว่าส่งได้ไหม / จะเป็นส่งช้าไหม หน้าเว็บแค่แสดง

### 14.1 ที่อยู่ (ทั้งหมดขึ้นต้นด้วย `/api/v1/courses/{id}/`)

| ที่อยู่ | ส่ง | ได้ | error |
|---|---|---|---|
| `GET assignments/` | – | 200 `[student_assignment]` ตามลำดับที่สร้าง | 404 |
| `GET assignments/{assignment_id}/` | – | 200 `student_assignment` | 404 |
| `POST assignments/{assignment_id}/submission/` | multipart `{files (1–5 ไฟล์ ชื่อช่องเดียวกัน), note?, confirm_late?}` | 201 ส่งครั้งแรก / 200 ส่งใหม่ — `student_assignment` | §14.3 + ด้านล่าง |

ส่งไม่ได้ (409): `course_closed` (วิชาปิด) → `assignment_not_published` (ผู้สอนยกเลิกเผยแพร่) → `submission_already_graded` (ตรวจแล้ว) → `submission_closed` (เลยกำหนด + ปิดรับ) — ตรวจตามลำดับนี้ ; เลยกำหนด + รับส่งช้า แต่ไม่ส่ง `confirm_late=true` → 409 `submission_late_confirm_required` (หน้าเว็บถามยืนยันแล้วส่งใหม่ — กรณีเปิดหน้าไว้ก่อนกำหนดแล้วกดส่งหลังกำหนด)

`note` ≤ 2000 ตัว (ตัดช่องว่างหัวท้าย ; ส่งใหม่ = แทนที่หมายเหตุเดิมด้วย) ; **ไม่มีการยกเลิกการส่ง** (งม1 — `DELETE` ได้ 405) แก้ได้ด้วยการส่งใหม่เท่านั้น

### 14.2 รูปแบบข้อมูล

- `student_assignment` = `{id, title, description, module, module_title, max_score, due_at, late_policy, is_published, attachments: [attachment], my_submission, is_past_due, submit_block, would_be_late}` — ไม่มีตัวเลขสรุปของผู้สอน
  - `my_submission` = `null` (ยังไม่ส่ง) หรือ `{id, status, submitted_at, is_late, note, files: [submission_file], score, feedback, graded_at}` — `score` / `feedback` เป็น `null` / `""` จนกว่า `status = graded`
  - `is_past_due` = เลยกำหนดส่งแล้ว (ไม่มีกำหนดส่ง = `false` เสมอ)
  - `submit_block` = เหตุผลที่ส่งไม่ได้ตอนนี้ (รหัส error 4 ตัวข้างบน) หรือ `null` = ส่งได้
  - `would_be_late` = ส่งตอนนี้จะเป็นส่งช้า → หน้าเว็บเตือนก่อนเลือกไฟล์ และถามยืนยันตอนกดส่ง
- `submission_file` = `{id, file_name, file_size, mime_type, file_link, download_link}` — ลิงก์ชั่วคราว (ไฟล์ส่วนตัว) ความหมายเดียวกับ `attachment`

### 14.3 ไฟล์ที่ส่ง (`assignments/file_types.py` — `SUBMISSION_RULES`)

- รับ `.pdf .docx .pptx .xlsx .txt .py .ipynb .c .java .csv .jpg .jpeg .png .gif .webp .zip` ; ไฟล์ละ ≤ 20 MB ; 1–5 ไฟล์ต่อครั้ง (งต1) ; ไม่รับเสียง / วิดีโอ
- **ส่งทั้งชุดในคำขอเดียว** (งภ1): ไฟล์ใดไม่ผ่าน → ไม่บันทึกทั้งชุด (งานชุดเดิมยังอยู่) ; error ของไฟล์ 1 ไฟล์ (`submission_file_type_not_allowed` / `content_file_empty` / `content_file_too_large` / `content_file_mismatch`) มี `file_name` บอกว่าไฟล์ไหน
- เพดานขนาดคำขอ (`settings.MAX_REQUEST_BYTES`) รับ 5 × 20 MB ได้ ; เก็บไฟล์ก่อนล็อก → ล็อกวิชา + งาน + การส่ง แล้วตรวจกติกาซ้ำ (กป1 — ผู้สอนอาจตรวจเสร็จ / ปิดวิชา / เลื่อนกำหนดระหว่างที่ไฟล์กำลังส่ง) → ไม่ผ่านลบไฟล์ที่เพิ่งเก็บ ; ส่งใหม่สำเร็จ → ไฟล์ชุดเดิมลบหลังบันทึกเสร็จ ; เก็บไม่ได้ → 503 `file_upload_failed`
- **เวลาส่ง** (`submitted_at`, ใช้ตัดสินกำหนดส่ง) = ตอนเซิร์ฟเวอร์เริ่มรับคำขอ ไม่ใช่ตอนอัปโหลดเสร็จ ; อัปโหลดนานเกิน 15 นาที → ใช้เวลาที่เสร็จ
- ไม่จด AuditLog (การส่งงานไม่อยู่ในรายการ `action` ของ AuditLog)

## 15. ตรวจงาน — ผู้สอน (ก้อน 6 — UC-13)

ขั้น 6.6 — การตัดสินใจอยู่ใน `docs/decisions/block-6.md` หัวข้อ "หน้าตรวจ (ขั้น 6.6)" (งร1 / งล1 / งศ1) ; โค้ดใน `assignments/grading_*.py`

- **สิทธิ์** (`assignments/access.py`): ดู = ผู้สอนเจ้าของ + ผู้ดูแลระบบ (วิชาที่ปิดแล้วยังดูได้) ; ให้คะแนน = ผู้สอนเจ้าของเท่านั้น (ผู้ดูแลระบบ → 403 `assignment_read_only` ; วิชาปิด → 409 `course_closed`) ; คนอื่น → 404
- **รายชื่อ = ผู้เรียนที่กำลังเรียน** เรียงตามรหัสนักศึกษา — คนที่ถอนแล้วไม่อยู่ในรายชื่อ (เปิด / ให้คะแนนไม่ได้ → 404) แต่การส่งและคะแนนเดิมยังเก็บไว้

### 15.1 ที่อยู่ (ทั้งหมดขึ้นต้นด้วย `/api/v1/courses/{id}/`)

| ที่อยู่ | ส่ง | ได้ | error |
|---|---|---|---|
| `GET assignments/{assignment_id}/submissions/` | – | 200 `{summary, results: [roster_row], server_now}` — **ไม่แบ่งหน้า** | 404 |
| `GET assignments/{assignment_id}/submissions/{student_id}/` | – | 200 `grading_detail` | 404 (ไม่อยู่ในรายชื่อ) |
| `PUT assignments/{assignment_id}/submissions/{student_id}/grade/` | `{score, feedback?, submitted_at}` | 200 `grading_detail` (ค่าล่าสุด) | 400 / 403 / 404 (ยังไม่ส่ง) / 409 — ด้านล่าง |
| `GET submission-files/{file_id}/text/` | – | 200 `{id, file_name, text}` | 404 ; 409 `file_preview_unavailable` / `file_preview_too_large` |

**บันทึกคะแนน**
- `score` 0 ถึง `max_score` ทศนิยมไม่เกิน 2 ตำแหน่ง → 400 `fields.score`: `submission_score_over_max` / `min_value` / `max_decimal_places` ; `feedback` ≤ 5,000 ตัว ข้อความธรรมดา (ไม่ใช่ Markdown)
- `submitted_at` = ค่าที่ได้จาก `grading_detail` ตอนเปิดงาน — ผู้เรียนส่งใหม่ระหว่างนั้น (ค่าไม่ตรง) → 409 `submission_changed` ไม่บันทึก
- ครั้งแรก: `status` เป็น `graded` → ผู้เรียนเห็นคะแนนทันที, ส่งใหม่ไม่ได้ (งถ2), คะแนนเต็มของงานล็อก (งธ1) ; แก้ภายหลังได้เสมอ ; ไม่มีการคืนงานให้ส่งใหม่ (งล1)
- จด AuditLog `grade` ทุกครั้งที่ค่าเปลี่ยน — `changes` เฉพาะช่องที่เปลี่ยน (`score` เป็นข้อความ "9.50", `feedback`) + `status` ตอนตรวจครั้งแรก ; `object_repr` = `"รหัสนักศึกษา — ชื่องาน (รหัสวิชา)"` ; บันทึกค่าเดิมซ้ำ = 200 ไม่จด
- ล็อก วิชา → งาน → การส่ง (ลำดับเดียวกับการส่งงาน §14.3) ; งานที่ยกเลิกเผยแพร่แล้วยังตรวจได้ ; คนที่ยังไม่ส่งให้คะแนนไม่ได้ (งท1 — ให้ 0 ในก้อน 7)

**ดูไฟล์ในหน้า** (งร1 — เซิร์ฟเวอร์อ่านไฟล์ให้ เพื่อไม่ต้องตั้ง CORS ที่ที่เก็บไฟล์) : เฉพาะชนิด `text/` (`.py .txt .c .java .csv`) ≤ 200 KB ที่เป็น UTF-8 (ตัด BOM) ; `.ipynb` ดาวน์โหลดอย่างเดียว ; รูปเปิดด้วย `file_link` ; ไฟล์อื่นเปิดแท็บใหม่ / ดาวน์โหลด

### 15.2 รูปแบบข้อมูล

- `summary` = `{all, pending, graded, late, not_submitted}` — `late` นับซ้อนกับ `pending` / `graded` (ทั้งหมด = รอตรวจ + ตรวจแล้ว + ยังไม่ส่ง)
- `roster_row` = `{student, status, submission}` — `status` = `pending` / `graded` / `not_submitted` ; `submission` = `null` หรือ `{id, status, submitted_at, is_late, score, graded_at}` (แบบย่อ ไม่มีไฟล์)
- `student` = `{id, first_name, last_name, student_or_staff_id}` (`id` = รหัสนักศึกษา — PK)
- `grading_detail` = `{student, submission, server_now}` — `submission` = `null` (ยังไม่ส่ง) หรือ `{id, status, submitted_at, is_late, note, files: [submission_file], score, feedback, graded_at, graded_by_name}`
- `server_now` = เวลาเซิร์ฟเวอร์ — หน้าเว็บคิด "เลยกำหนดส่งแล้ว x วัน" จากค่านี้
