"""
นำเข้าบัญชีผู้ใช้จากไฟล์ CSV (UC-04 — ขั้น 2.4) — อ้างอิง docs/api.md §7.4, การตัดสินใจก้อน 2 ใน CLAUDE.md

ขั้นตอนของไฟล์ 1 ไฟล์:
    read_csv_upload()   อ่านไฟล์: จำกัดขนาด → ถอดรหัสภาษา (UTF-8 / TIS-620) → แยกแถว → ตรวจหัวตาราง
                        ปัญหาระดับไฟล์ → ApiError (csv_unreadable, csv_too_large, ...) ทันที
    validate_rows()     ตรวจทุกแถว (ยังไม่บันทึก) → รายงาน {valid, total, by_role, errors, preview}
                        ปัญหารายแถวไม่หยุดกลางทาง — รวบรวมทุกแถวให้ผู้ดูแลระบบแก้ได้ในรอบเดียว
    import_rows()       สร้างบัญชีทุกแถวใน transaction เดียว + สุ่มรหัสชั่วคราว + จด AuditLog
                        (เรียกเฉพาะเมื่อ validate_rows() บอกว่าถูกทั้งไฟล์)
"""

import codecs
import csv
import io
import re
from dataclasses import dataclass, field

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.files.uploadedfile import UploadedFile
from django.db import transaction

from accounts.hashers import TemporaryPasswordHasher
from accounts.manage_serializers import CsvRowSerializer, csv_role
from accounts.models import User, normalize_email, normalize_student_or_staff_id
from accounts.passwords import generate_temporary_password
from audit.models import AuditAction
from audit.services import created_changes, field_values, log_action
from common.exceptions import ApiError

# คอลัมน์ที่ไฟล์ต้องมี (ตามข้อตกลง "รหัสผ่านตอนนำเข้า CSV" ใน CLAUDE.md) — ลำดับในไฟล์เรียงแบบไหนก็ได้
COLUMNS = ["email", "student_or_staff_id", "first_name", "last_name", "role"]
# ความยาวสูงสุดของ "ค่าในไฟล์" ที่ส่งกลับในรายงาน (กันคำตอบใหญ่เกินเมื่อมีช่องยาวผิดปกติ)
REPORT_VALUE_MAX = 200
# จำนวนแถวตัวอย่างที่ส่งกลับเมื่อไฟล์ถูกทุกแถว (ตารางในหน้า "พร้อมนำเข้า" — ขั้น 2.7)
PREVIEW_ROWS = 5
# ช่องที่เขียนแบบสูตรข้อความของ Excel ="690000001" (คอ2 — ขั้น 5.9 ค)
# ไฟล์ตัวอย่าง (sampleCsv ใน frontend/src/lib/csvFiles.ts) เขียนรหัสแบบนี้ ให้ Excel แสดงรหัสเต็ม
# ไม่ย่อเป็น 6.9E+08 ; ตัวอ่านจึงลอกออกให้เหลือค่าข้างใน — แก้รูปแบบต้องแก้ excelText ใน csvFiles.ts ด้วย
EXCEL_TEXT_FORMULA = re.compile(r'^="(.*)"$', re.DOTALL)


@dataclass
class CsvRow:
    """แถวข้อมูล 1 แถวจากไฟล์"""

    # เลขแถวแบบ Excel: แถวหัวตาราง = 1 → แถวข้อมูลแรก = 2 (แถวว่างที่ข้ามไปยังนับเลขด้วย)
    number: int
    # ค่าตามชื่อคอลัมน์ (ตัดช่องว่างหัว-ท้ายแล้ว ; ช่องที่แถวนี้ไม่มี = "")
    values: dict[str, str]


def _unreadable(detail: str) -> ApiError:
    """ไฟล์อ่านไม่ออก (ไม่ใช่ข้อความ UTF-8 / TIS-620 หรือรูปแบบ CSV เสีย)"""
    return ApiError("csv_unreadable", detail)


def decode_csv_bytes(raw: bytes) -> str:
    """
    แปลงไฟล์เป็นข้อความ ตรวจการเข้ารหัสอัตโนมัติ (การตัดสินใจ "การเข้ารหัสไฟล์ CSV"):
    1. มี BOM ของ UTF-8 (Excel "CSV UTF-8") → UTF-8
    2. ลองอ่านเป็น UTF-8 → ผ่าน = UTF-8 (ไฟล์ภาษาไทยแบบ TIS-620 แทบไม่มีทางผ่านโดยบังเอิญ)
    3. ไม่ผ่าน → อ่านเป็น cp874 (TIS-620 ฉบับ Windows ที่ Excel ไทยใช้ — มีอักขระเพิ่มเช่น “ ” …)
    อ่านไม่ได้ทั้งหมด หรือมีอักขระ NUL (เช่น ไฟล์ .xlsx / UTF-16) → csv_unreadable
    """
    if raw.startswith(codecs.BOM_UTF8):
        raw = raw[len(codecs.BOM_UTF8) :]
        encodings = ["utf-8"]
    else:
        encodings = ["utf-8", "cp874"]

    for encoding in encodings:
        try:
            text = raw.decode(encoding)
        except UnicodeDecodeError:
            continue
        # ไฟล์ข้อความจริงไม่มี NUL — มีแปลว่าเป็นไฟล์ชนิดอื่น (ไฟล์ Excel, UTF-16 ฯลฯ)
        if "\x00" in text:
            break
        return text
    raise _unreadable("The file is not a UTF-8 or TIS-620 CSV file.")


def unwrap_excel_text(value: str) -> str:
    """="690000001" → 690000001 ; ค่าอื่นคืนตามเดิม (" ข้างในที่เขียนซ้ำ "" คืนเป็น " ตัวเดียว)"""
    match = EXCEL_TEXT_FORMULA.match(value)
    return match.group(1).replace('""', '"') if match else value


def _normalize_header(name: str) -> str:
    """ชื่อคอลัมน์: ตัดช่องว่าง + ตัวพิมพ์เล็ก (พิมพ์ "Email " ก็ใช้ได้)"""
    return name.strip().lstrip("﻿").strip().lower()


def read_csv_upload(upload: UploadedFile) -> list[CsvRow]:
    """
    อ่านไฟล์ที่อัปโหลดเป็นรายการแถวข้อมูล — ปัญหาระดับไฟล์โยน ApiError (400) ทันที:
    - csv_too_large        ไฟล์ใหญ่เกิน CSV_IMPORT_MAX_BYTES (1 MB)
    - csv_unreadable       ถอดรหัสภาษาไม่ได้ / รูปแบบ CSV เสีย
    - csv_empty            ไม่มีหัวตาราง หรือไม่มีแถวข้อมูลเลย
    - csv_missing_columns  ขาดคอลัมน์ที่บังคับ → แนบ {"fields": {"ชื่อคอลัมน์": ["required"]}}
    - csv_too_many_rows    แถวข้อมูลเกิน CSV_IMPORT_MAX_ROWS (500)
    แถวว่างทั้งแถวถูกข้าม (Excel มักทิ้งไว้ท้ายไฟล์) แต่เลขแถวของแถวถัดไปยังตรงกับ Excel ; คอลัมน์เกินไม่สนใจ
    """
    max_bytes = settings.CSV_IMPORT_MAX_BYTES
    # อ่านไม่เกินเพดาน + 1 ไบต์ — พอรู้ว่าเกินหรือไม่ โดยไม่อ่านไฟล์ใหญ่ทั้งไฟล์เข้าหน่วยความจำ
    raw = upload.read(max_bytes + 1)
    if len(raw) > max_bytes:
        raise ApiError("csv_too_large", f"The file is larger than {max_bytes} bytes.")

    text = decode_csv_bytes(raw)
    # newline="" ตามคู่มือของโมดูล csv — ให้ช่องที่มีขึ้นบรรทัดใหม่ในเครื่องหมายคำพูดอ่านถูก
    reader = csv.reader(io.StringIO(text, newline=""))
    try:
        records = list(reader)
    except csv.Error as error:
        raise _unreadable(f"Malformed CSV: {error}") from error

    if not records:
        raise ApiError("csv_empty", "The file is empty.")

    # แถวแรก = หัวตาราง ; ชื่อซ้ำ → ใช้คอลัมน์แรกที่เจอ
    positions: dict[str, int] = {}
    for index, name in enumerate(records[0]):
        positions.setdefault(_normalize_header(name), index)
    missing = [column for column in COLUMNS if column not in positions]
    if missing:
        raise ApiError(
            "csv_missing_columns",
            "Missing columns: " + ", ".join(missing),
            extra={"fields": {column: ["required"] for column in missing}},
        )

    max_rows = settings.CSV_IMPORT_MAX_ROWS
    rows: list[CsvRow] = []
    # เลขแถวแบบ Excel: นับ "ระเบียน" ไม่ใช่บรรทัด (ช่องที่มีขึ้นบรรทัดใหม่ยังเป็นแถวเดียวใน Excel)
    for number, record in enumerate(records[1:], start=2):
        values = {
            column: unwrap_excel_text(record[index].strip()) if index < len(record) else ""
            for column, index in positions.items()
            if column in COLUMNS
        }
        # แถวว่างทั้งแถว (ไม่สนคอลัมน์เกิน) → ข้าม
        if not any(values.values()):
            continue
        rows.append(CsvRow(number=number, values=values))
        if len(rows) > max_rows:
            raise ApiError("csv_too_many_rows", f"The file has more than {max_rows} data rows.")

    if not rows:
        raise ApiError("csv_empty", "The file has no data rows.")
    return rows


@dataclass
class ValidationResult:
    """ผลการตรวจทั้งไฟล์"""

    # รายงานที่ส่งกลับให้หน้าเว็บ: {valid, total, by_role, errors, preview}
    report: dict
    # ข้อมูลที่ตรวจแล้วของทุกแถว (ใช้ตอนนำเข้า) — มีครบเฉพาะเมื่อ report["valid"] เป็นจริง
    # แต่ละรายการ = (เลขแถว, {email, student_or_staff_id, first_name, last_name, role})
    rows: list[tuple[int, dict]] = field(default_factory=list)


def _report_value(value: str) -> str:
    """ค่าในไฟล์ที่แสดงในรายงาน (ตัดให้ไม่ยาวเกิน)"""
    return value[:REPORT_VALUE_MAX]


def validate_rows(rows: list[CsvRow]) -> ValidationResult:
    """
    ตรวจทุกแถวด้วย CsvRowSerializer (กติกาเดียวกับเพิ่มบัญชีทีละคน) — ยังไม่บันทึกอะไร

    รายงาน:
        {
          "valid": false,                              ← ถูกทุกแถวหรือไม่
          "total": 120,                                ← จำนวนแถวข้อมูล
          "by_role": {"teacher": 2, "student": 118},  ← นับจากแถวที่ระบุบทบาทถูก
          "errors": [                                  ← เรียงตามแถว แล้วตามลำดับคอลัมน์
            {"row": 7, "column": "email", "code": "unique", "value": "a@example.com"},
            {"row": 9, "column": "email", "code": "duplicate_in_file", "value": "b@example.com",
             "duplicate_of": 4}                        ← มีเฉพาะ duplicate_in_file: แถวก่อนหน้าที่ใช้ค่านี้
          ],
          "preview": [                                 ← (ขั้น 2.7) 5 แถวแรกที่จะนำเข้า เฉพาะเมื่อถูกทุกแถว
            {"row": 2, "email": "a@example.com", "student_or_staff_id": "690000001",
             "first_name": "สมชาย", "last_name": "ใจดี", "role": "student"}
          ]                                            ← มีแถวผิด = [] (ยังไม่มีอะไรจะนำเข้า)
        }
    """
    # โหลดอีเมล/รหัสที่ชนกับบัญชีในระบบด้วย query เดียวต่อชนิด (แทนการถามทีละแถว)
    emails = {normalize_email(row.values["email"]) for row in rows}
    ids = {normalize_student_or_staff_id(row.values["student_or_staff_id"]) for row in rows}
    ids.discard(None)
    context = {
        "existing_emails": set(
            User.objects.filter(email__in=emails).values_list("email", flat=True)
        ),
        "existing_ids": set(
            User.objects.filter(student_or_staff_id__in=ids).values_list(
                "student_or_staff_id", flat=True
            )
        ),
        "seen_emails": {},
        "seen_ids": {},
    }

    errors: list[dict] = []
    valid_rows: list[tuple[int, dict]] = []
    by_role = {User.Role.TEACHER.value: 0, User.Role.STUDENT.value: 0}

    for row in rows:
        serializer = CsvRowSerializer(data=row.values, context={**context, "row": row.number})
        if serializer.is_valid():
            valid_rows.append((row.number, dict(serializer.validated_data)))
        else:
            for column in COLUMNS:
                if column not in serializer.errors:
                    continue
                # แต่ละช่องรายงานปัญหาแรก (พอให้แก้ ; แก้แล้วตรวจใหม่จะเห็นข้อถัดไปถ้ามี)
                item = {
                    "row": row.number,
                    "column": column,
                    "code": serializer.errors[column][0].code,
                    "value": _report_value(row.values[column]),
                }
                if column in serializer.duplicate_of:
                    item["duplicate_of"] = serializer.duplicate_of[column]
                errors.append(item)

        role = csv_role(row.values["role"])
        if role is not None:
            by_role[role] += 1

    report = {
        "valid": not errors,
        "total": len(rows),
        "by_role": by_role,
        "errors": errors,
        # ตัวอย่างใช้ค่าที่ตรวจแล้ว (อีเมลตัวพิมพ์เล็ก, บทบาท student/teacher) = สิ่งที่จะถูกสร้างจริง
        "preview": (
            [
                {
                    "row": number,
                    "email": data["email"],
                    "student_or_staff_id": data.get("student_or_staff_id"),
                    "first_name": data["first_name"],
                    "last_name": data["last_name"],
                    "role": data["role"],
                }
                for number, data in valid_rows[:PREVIEW_ROWS]
            ]
            if not errors
            else []
        ),
    }
    return ValidationResult(report=report, rows=valid_rows if not errors else [])


def import_rows(rows: list[tuple[int, dict]], actor: User) -> list[dict]:
    """
    สร้างบัญชีจากแถวที่ตรวจผ่านแล้ว (ValidationResult.rows) — **ทั้งหมดหรือไม่เลย**
    ทุกแถว + บันทึก AuditLog อยู่ใน transaction เดียว → พลาดแถวไหน (เช่น ข้อมูลซ้ำที่เพิ่งถูกสร้าง
    จากคำขออื่นระหว่างตรวจกับนำเข้า → IntegrityError) ทุกอย่างถูกยกเลิก ไม่มีบัญชีค้างครึ่งไฟล์

    แต่ละบัญชี:
    - รหัสผ่านชั่วคราว: สุ่ม 12 ตัว (accounts/passwords.py) แล้วเข้ารหัสแบบเบา (accounts/hashers.py)
      → เปลี่ยนเป็นตัวเข้ารหัสหลักอัตโนมัติตอนผู้ใช้เข้าสู่ระบบครั้งแรก
    - is_staff = False (ไม่เข้าหน้า Django admin) ; created_by = ผู้ดูแลระบบที่นำเข้า
    - AuditLog action=create แบบเดียวกับเพิ่มทีละคน (ค่าที่ตั้ง + password เป็น "***")

    คืนรายการบัญชีที่สร้าง **พร้อมรหัสผ่านตัวจริง** — ส่งกลับให้ผู้ดูแลระบบครั้งเดียว ระบบไม่เก็บไว้
    """
    created: list[dict] = []
    with transaction.atomic():
        for number, data in rows:
            user = User(**data, created_by=actor, is_staff=False, is_superuser=False)
            password = generate_temporary_password(user)
            user.password = make_password(password, hasher=TemporaryPasswordHasher.algorithm)
            user.save()

            changes = created_changes(field_values(user, [*COLUMNS, "is_active"]))
            changes["password"] = None
            log_action(actor=actor, action=AuditAction.CREATE, target=user, changes=changes)

            created.append(
                {
                    "row": number,
                    "id": user.pk,
                    **{column: getattr(user, column) for column in COLUMNS},
                    "password": password,
                }
            )
    return created
