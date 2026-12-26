# การ deploy เว็บจริง — Mangosteen Campus

> เอกสารนี้คือ **ขั้นตอนทำจริง** ; เหตุผลของแต่ละการตัดสินใจ (ทำไมเลือก Render / Supabase / B2 / UptimeRobot, ภูมิภาค,
> ค่าแต่ละตัว) อยู่ใน [`decisions/deploy.md`](decisions/deploy.md) — อ่านคู่กัน
>
> - **ส่วนที่ 1 (เขียนในขั้น D.2 ช)** — สมัครบริการและเตรียมค่าลับ สำหรับขั้น **D.3** (ผู้ใช้ทำเอง)
> - **ส่วนที่ 2 (ขั้น D.4)** — สร้างผู้ดูแลระบบคนแรก (เขียนแล้วใน PK.4) ; ตรวจเว็บจริง, สำรองข้อมูล — *ยังไม่เขียน*
>
> **ห้ามใส่ค่าลับลงในไฟล์นี้หรือไฟล์ใดใน repo** (repo เป็น public) — เก็บในตัวจัดการรหัสผ่านของตัวเอง
> และ**ไม่ส่งค่าลับให้ Claude / ไม่วางในแชต** (ข้อตกลง "ค่าลับผู้ใช้ใส่เอง" — `CLAUDE.md`)

---

## ส่วนที่ 1 — สมัครบริการ (ขั้น D.3)

### ภาพรวม

| บริการ | ใช้ทำอะไร | แผน | สิ่งที่ได้มาใส่ใน Render |
|---|---|---|---|
| **Supabase** | ฐานข้อมูล PostgreSQL | Free (500 MB) | `DATABASE_URL` |
| **Backblaze B2** | เก็บไฟล์ (รูปประจำตัว, เนื้อหา, สื่อในโจทย์) | 10 GB แรกฟรี | `B2_BUCKET_NAME`, `B2_KEY_ID`, `B2_APPLICATION_KEY`, `B2_ENDPOINT_URL`, `B2_REGION` |
| **Render** | ตัวเว็บ (Django + หน้าเว็บที่ build แล้ว ใน service เดียว) | Free | — (ใส่ค่าข้างบนตอนสร้าง) |
| **UptimeRobot** | เรียกเว็บทุก 5 นาทีกันหลับ | Free | — (ใช้ที่อยู่เว็บจาก Render) |

**ทำตามลำดับนี้** — Supabase → B2 → Render → UptimeRobot เพราะ Render รับค่าที่ `render.yaml` ตั้งเป็น `sync: false`
**เฉพาะตอนสร้าง service ครั้งแรก** (หลังจากนั้นต้องไปแก้ทีละค่าในหน้า Environment) จึงต้องมีค่าของ Supabase + B2 ครบก่อน

> **ทำ D.3 หลังก้อน 7** (งฐ1 — ผู้ใช้เปลี่ยน 2026-12-20) ; ก่อนเริ่ม ทดสอบ image ของเว็บจริงซ้ำตาม `WORKFLOW_GUIDE.md` ข้อ 3.8 เพราะมีตารางใหม่จากก้อน 6–7

**ก่อนเริ่ม — เช็กเงื่อนไขแผนฟรีอีกครั้ง** (เปลี่ยนบ่อย ; ตรวจล่าสุด 2026-12-15 ตามตาราง "ตรวจเงื่อนไข" ใน
[`decisions/deploy.md`](decisions/deploy.md)): ถ้าหน้าสมัครของเจ้าไหน**ขอบัตรเครดิต** หรือแผนฟรีหายไป → หยุดแล้วแจ้งก่อน
(เงื่อนไขของโปรเจกต์คือ ฟรี + ไม่ใช้บัตร)

เตรียมที่จดค่าลับไว้ 1 ที่ (เช่น ตัวจัดการรหัสผ่าน) — จะได้ค่าทั้งหมด 6 ค่า + รหัสผ่านฐานข้อมูล

---

### 1.1 Supabase — ฐานข้อมูล

1. สมัครที่ https://supabase.com (ใช้บัญชี GitHub ได้) → สร้าง Organization แผน **Free**
2. **New project**
   - ชื่อ: เช่น `mangosteen-campus`
   - **Database password**: กด Generate แล้ว**จดไว้** (ใช้ใน `DATABASE_URL` ; Supabase ไม่แสดงซ้ำ — ลืมต้องตั้งใหม่)
   - **Region: Southeast Asia (Singapore)** — ต้องตรงกับ Render (ใกล้กัน = เร็ว) ; **เปลี่ยนภายหลังไม่ได้**
3. รอสร้างเสร็จ (~2 นาที) → กดปุ่ม **Connect** ด้านบนของโปรเจกต์
4. เลือกแบบ **Session pooler** (ไม่ใช่ Direct connection) → คัดลอก URI
   - **ทำไมไม่ใช้ Direct**: การเชื่อมตรงของ Supabase เป็น IPv6 อย่างเดียว แต่ Render ใช้ IPv4 → ต้องผ่าน pooler
     แบบ session (พอร์ต **5432**) ตามที่ Supabase แนะนำ
   - รูปแบบที่ได้: `postgresql://postgres.<รหัสโปรเจกต์>:[YOUR-PASSWORD]@<host ของ pooler>:5432/postgres`
5. แทน `[YOUR-PASSWORD]` ด้วยรหัสผ่านจากข้อ 2 แล้ว**ต่อท้ายด้วย `?sslmode=require`** (บังคับเข้ารหัสการเชื่อมต่อ)
   → นี่คือค่า **`DATABASE_URL`**
   - รหัสผ่านมีอักขระพิเศษ (`@ : / ? #` ฯลฯ) จะทำให้ที่อยู่ผิด → กด Generate ใหม่จนได้แบบตัวอักษร + ตัวเลข หรือแปลงอักขระพิเศษเป็น `%xx`
6. **ปิด Data API** — ทำ**ก่อน deploy ครั้งแรก** (ก่อนมีตาราง)
   - **ทำไม**: Supabase มี API ที่อ่าน / เขียนตารางได้โดยไม่ผ่าน Django ถ้าตารางเปิดอยู่ คนที่มี key สาธารณะ (anon / publishable)
     ของโปรเจกต์จะข้ามการตรวจสิทธิ์ของเราได้ทั้งหมด ; ระบบเราไม่ได้ใช้ API นี้ ปิดแล้วเว็บทำงานปกติ
   - ในโปรเจกต์ไปที่ **Integrations → Data API**
     1. หน้า **Settings**: ปิด **Automatically expose new tables** (ชั้นที่ 2 — เผื่อมีคนเปิด Data API กลับมาภายหลัง ตารางของเราก็ยังไม่ถูกเปิด)
     2. หน้า **Overview**: ปิด **Enable Data API**
   - ถ้าหน้าสร้างโปรเจกต์ (ข้อ 2) มีตัวเลือกเรื่อง Data API / expose new tables ให้ไม่เลือกตั้งแต่ตอนนั้นได้เลย แล้วเข้ามาตรวจซ้ำที่นี่
   - ชื่อเมนูอ้างอิงเอกสาร Supabase ณ 2026-12-26 — ถ้าหน้าจอต่างไป ดู
     [Securing your API → Disable the Data API](https://supabase.com/docs/guides/api/securing-your-api#disable-the-data-api)
7. **ไม่ต้องสร้างตารางเอง** — ตอน deploy `backend/start.sh` สั่ง `migrate` ให้

> แผนฟรีของ Supabase **หยุดโปรเจกต์ถ้าไม่มีการใช้ฐานข้อมูล 1 สัปดาห์** — UptimeRobot (ข้อ 1.4) เรียก `/api/health/`
> ซึ่งส่ง `SELECT 1` ไปที่ฐานข้อมูลทุก 5 นาที ; ยืนยันใน D.4 ว่าพอ ถ้าโปรเจกต์ถูกหยุด กด Restore ในหน้า Supabase ได้ (ภายใน 1 ปี)
> แผนฟรี**ไม่มีสำรองข้อมูลอัตโนมัติ** → ใช้สคริปต์สำรองที่จะเขียนในขั้น D.4 (งง1)

---

### 1.2 Backblaze B2 — เก็บไฟล์

1. สมัครที่ https://www.backblaze.com → เลือก **B2 Cloud Storage**
   - ตอนสมัครให้เลือกภูมิภาค **US West** (ตามที่ตัดสินไว้ — ภูมิภาคผูกกับบัญชี เปลี่ยนภายหลังต้องสมัครใหม่)
   - ยืนยันอีเมลตามที่ระบบขอ
2. **Buckets → Create a Bucket**
   - ชื่อ: ต้องไม่ซ้ำทั่วโลก เช่น `mangosteen-campus-<คำสุ่ม>` → นี่คือ **`B2_BUCKET_NAME`**
   - **Files in Bucket are: Private** (สำคัญ — ไฟล์งานของผู้เรียนต้องไม่เปิดให้ใครก็โหลดได้ ; ระบบสร้างลิงก์ชั่วคราว 1 ชั่วโมงให้เอง)
   - ตัวเลือกอื่นปล่อยตามค่าเริ่มต้น (ไม่ต้องเปิด Object Lock / Encryption)
3. ดูหน้ารายละเอียด bucket → ช่อง **Endpoint** เช่น `s3.us-west-004.backblazeb2.com`
   - **`B2_ENDPOINT_URL`** = `https://` + ค่านั้น เช่น `https://s3.us-west-004.backblazeb2.com`
   - **`B2_REGION`** = ส่วนกลาง เช่น `us-west-004`
4. **Application Keys → Add a New Application Key**
   - ชื่อ: เช่น `mangosteen-render`
   - **Allow access to Bucket(s): เลือกเฉพาะ bucket จากข้อ 2** (ไม่เลือก All — กุญแจหลุดก็เสียหายแค่ bucket เดียว)
   - Type of Access: **Read and Write**
   - ช่องอื่นเว้นว่าง
5. B2 แสดง **keyID** และ **applicationKey** — **applicationKey แสดงครั้งเดียว** จดทันที
   - **`B2_KEY_ID`** = keyID
   - **`B2_APPLICATION_KEY`** = applicationKey
   - **ไม่ใช้ Master Application Key** ของบัญชี

> ไม่ต้องตั้ง CORS ของ bucket — หน้าเว็บอัปโหลดผ่าน backend เสมอ และเปิดไฟล์ด้วยลิงก์ชั่วคราวธรรมดา

---

### 1.3 Render — ตัวเว็บ

ต้องมีค่า 6 ค่าจากข้อ 1.1–1.2 พร้อมแล้ว ; ทุกอย่างอื่น (Docker, ภูมิภาค, health check, deploy เมื่อ CI ผ่าน)
ตั้งไว้ใน [`render.yaml`](../render.yaml) แล้ว — **ไม่ต้องตั้งในหน้าเว็บ Render เอง**

1. สมัครที่ https://render.com ด้วย **บัญชี GitHub** ของเจ้าของ repo (ไม่ต้องใช้บัตร)
2. **New → Blueprint** → อนุญาตให้ Render อ่าน repo `Mangosteen_Campus_204491` (เลือกเฉพาะ repo นี้ได้)
3. เลือก repo → branch **`main`** → Render อ่าน `render.yaml` แล้วแสดง service `mangosteen-campus` (Free, Singapore)
4. หน้าเดียวกันจะถามค่าที่เป็น `sync: false` — ใส่ให้ครบทั้ง 6 ช่อง:

   | ช่อง | ค่า |
   |---|---|
   | `DATABASE_URL` | จากข้อ 1.1 ข้อ 5 (มี `?sslmode=require` ท้าย) |
   | `B2_BUCKET_NAME` | จากข้อ 1.2 ข้อ 2 |
   | `B2_KEY_ID` | จากข้อ 1.2 ข้อ 5 |
   | `B2_APPLICATION_KEY` | จากข้อ 1.2 ข้อ 5 |
   | `B2_ENDPOINT_URL` | จากข้อ 1.2 ข้อ 3 (มี `https://`) |
   | `B2_REGION` | จากข้อ 1.2 ข้อ 3 |

   - `DJANGO_SECRET_KEY` Render สุ่มให้เอง (`generateValue`) ; `DJANGO_DEBUG` / `DJANGO_NUM_PROXIES` อยู่ในไฟล์แล้ว
   - ใส่ B2 ไม่ครบ 5 ค่า → Django ไม่ยอมเริ่ม (ตั้งใจ — กันเว็บจริงเก็บไฟล์ลงดิสก์ที่ถูกล้าง)
5. กด **Deploy Blueprint** → Render build image (~5–10 นาทีครั้งแรก) แล้วเริ่มเว็บ:
   `migrate` (สร้างตารางใน Supabase) → ล้าง token หมดอายุ → `gunicorn`
6. เมื่อสถานะเป็น **Live** — ที่อยู่เว็บคือ `https://mangosteen-campus.onrender.com`
   (ถ้าชื่อถูกใช้ไปแล้ว Render จะเติมคำต่อท้าย — ใช้ที่อยู่ที่ Render แสดง และ**แจ้ง Claude** เพื่ออัปเดตเอกสาร)
7. ตรวจเร็ว ๆ: เปิด `https://<ที่อยู่เว็บ>/api/health/` → ต้องเห็น `{"status":"ok","database":"ok"}`
   - ได้ `"database":"unavailable"` → `DATABASE_URL` ผิด (ส่วนใหญ่: รหัสผ่าน / ลืมเลือก Session pooler)
   - หน้าไม่ขึ้นเลย → ดูแท็บ **Logs** ของ service ; ข้อความ error ส่งให้ Claude ได้ **หลังลบค่าลับออก**

> **ยังไม่ต้องสร้างผู้ดูแลระบบ** — ทำในขั้น D.4 จากเครื่องตัวเองด้วย `createsuperuser` (ข้อ 2.1 ; งก1ก — Render ฟรีไม่มีหน้า Shell)
> หลังจากนี้ทุกครั้งที่ merge เข้า `main` และ CI ผ่าน Render deploy ใหม่เอง (งค1)

---

### 1.4 UptimeRobot — กันเว็บหลับ

เว็บฟรีของ Render หลับเมื่อไม่มีคนเข้า 15 นาที (ตื่นช้า ~1 นาที) → ให้ UptimeRobot เรียกทุก 5 นาที

1. สมัครที่ https://uptimerobot.com แผน **Free**
2. **New monitor**
   - Monitor type: **HTTP(s)**
   - URL: `https://<ที่อยู่เว็บ>/api/health/` (**ต้องมี `/api/health/`** — หน้านี้ตรวจฐานข้อมูลด้วย จึงกัน Supabase หยุดโปรเจกต์ไปพร้อมกัน)
   - Monitoring interval: **5 minutes**
   - การแจ้งเตือน: อีเมลของตัวเอง (เว็บล่ม → ได้อีเมล)
3. รอ 10 นาที → สถานะต้องเป็น **Up**

---

### 1.5 เสร็จ D.3 แล้ว — ตรวจ Data API แล้วแจ้ง Claude

**ตรวจซ้ำหลังมีตารางแล้ว** (`/api/health/` ขึ้น `ok`) — ข้อ 1.1 ทำก่อนมีตาราง จึงต้องยืนยันว่าตารางจริงไม่ถูกเปิด:

1. Supabase → **Integrations → Data API** ต้องยังปิดอยู่
2. Supabase → **SQL Editor** รันคำสั่งนี้ (อ่านอย่างเดียว) — ต้องได้ **0 แถว**:

   ```sql
   select grantee, table_name, privilege_type
   from information_schema.role_table_grants
   where table_schema = 'public'
     and grantee in ('anon', 'authenticated')
     and privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
   ```

   ได้แถวกลับมา = ตารางนั้นจะถูกอ่าน / เขียนได้ทันทีถ้ามีคนเปิด Data API → ถอนสิทธิ์แล้วรันคำสั่งตรวจอีกครั้ง
   (ไม่กระทบเว็บ เพราะ Django ต่อด้วยบัญชี `postgres` ไม่ใช่ 2 บัญชีนี้):

   ```sql
   revoke all on all tables in schema public from anon, authenticated;
   ```

แจ้งแค่ (ไม่ต้องส่งค่าลับ):
- ที่อยู่เว็บที่ได้จาก Render
- `/api/health/` ขึ้น `ok` หรือไม่ ; UptimeRobot ขึ้น Up หรือไม่
- คำสั่งตรวจ Data API ได้ 0 แถวหรือไม่
- ขั้นไหนที่หน้าจอของบริการต่างจากเอกสารนี้ (จะแก้เอกสารให้ตรง)

ขั้นถัดไป **D.4**: สร้างผู้ดูแลระบบคนแรก → ผู้ใช้เข้าสู่ระบบในแท็บ Chrome แล้ว Claude ทดสอบต่อ (งข1 — Claude ไม่พิมพ์รหัสผ่านบนเว็บจริง)
→ ทดสอบเรื่องที่ทดสอบในเครื่องไม่ได้ (รายการ "ตรวจใน D.4" ใน [`decisions/deploy.md`](decisions/deploy.md)) → สคริปต์สำรองข้อมูล

---

## ส่วนที่ 2 — deploy ครั้งแรกและดูแลระบบ (ขั้น D.4)

### 2.1 สร้างผู้ดูแลระบบคนแรก (จากเครื่องตัวเอง)

ทำหลัง D.3 (`/api/health/` ขึ้น `ok` = ตารางถูกสร้างแล้ว) ; ต้องเตรียมเครื่องตาม `WORKFLOW_GUIDE.md` แล้ว
สั่งทีละบรรทัดใน PowerShell **หน้าต่างเดียวกัน** เริ่มจากโฟลเดอร์ `backend`:

```powershell
# 1) วาง DATABASE_URL ของ Supabase (ข้อ 1.1) ตอนที่ถาม
#    ใช้ Read-Host เพราะค่าที่พิมพ์ตรง ๆ ในคำสั่งจะถูกเก็บในประวัติคำสั่งของ PowerShell
$env:DATABASE_URL = Read-Host "DATABASE_URL"

# 2) สร้างบัญชี — มีผลเหนือค่าใน .env เฉพาะหน้าต่างนี้
uv run python manage.py createsuperuser

# 3) เลิกต่อฐานข้อมูลจริงทันที — ไม่งั้นคำสั่งถัดไปในหน้าต่างนี้ (เช่น seed / flush) จะทำกับข้อมูลจริง
Remove-Item Env:DATABASE_URL
```

ระบบถามตามลำดับ:

| ช่อง | ใส่อะไร |
|---|---|
| `email` | อีเมลที่ใช้เข้าสู่ระบบ |
| `student_or_staff_id` | รหัส เช่น **`A00001`** — เฉพาะ A–Z และ 0–9 ไม่เกิน 20 ตัว (`A-0001` ไม่รับ) ; พิมพ์ตัวเล็กได้ ระบบเก็บเป็นตัวใหญ่ |
| `first_name` / `last_name` | ชื่อ / นามสกุล |
| `Password` | พิมพ์เอง 2 ครั้ง (หน้าจอไม่แสดงตัวอักษร) |

- **ตรวจรหัสให้ดีก่อนกด Enter** — รหัสเป็น Primary Key และล็อกหลังเจ้าของบัญชีเข้าสู่ระบบครั้งแรก (คร2)
- รหัสซ้ำกับบัญชีที่มีอยู่ → ขึ้น `IntegrityError` ยาว ๆ บัญชีเดิมไม่ถูกเขียนทับ ให้สั่งใหม่ด้วยรหัสอื่น
- บัญชีอื่น (ผู้สอน / ผู้เรียน) สร้างในหน้า "จัดการบัญชีผู้ใช้" ของเว็บ ไม่ต้องใช้คำสั่งนี้

### 2.2 เรื่องที่ยังไม่เขียน

จะเพิ่มใน D.4: ตรวจเว็บจริง, สำรอง / กู้คืนข้อมูล, ปลดล็อกการเข้าสู่ระบบ (`unlock_login`),
ย้อนกลับรุ่นก่อนใน Render, ต่ออายุ / เปลี่ยนกุญแจ B2
