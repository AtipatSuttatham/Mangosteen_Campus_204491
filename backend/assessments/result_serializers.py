"""
ตัวแปลงข้อมูลแท็บ "ผลการทำ" ฝั่งผู้สอน (ขั้น 5.7 ข) — อ้างอิง docs/api.md §11 (ผลการทำ)

**ฉบับนี้มีเฉลย** (answer_key) — ส่งให้ผู้สอนเจ้าของวิชา / ผู้ดูแลระบบเท่านั้น (ตรวจใน result_views.py)
ห้ามนำไปใช้ใน API ฝั่งผู้เรียน (student_serializers.py ไม่มีเฉลยเด็ดขาด — ขถ1)

- ResultFilterSerializer: ตัวกรองของรายการ (?filter=&search=)
- ResultRowSerializer: ผู้เรียน 1 แถวในตาราง (ต้องได้แถวจาก result_services.roster_with_results)
- ResultStudentSerializer: ข้อมูลผู้เรียนที่แสดง (ชื่อ / รหัส) — ไม่ส่งอีเมล (หน้านี้ไม่ใช้)
- teacher_attempt_payload(): การทำ 1 ครั้งที่ส่งแล้ว + โจทย์ + คำตอบของผู้เรียน + ผลรายข้อ + เฉลย
"""

from typing import Any

from rest_framework import serializers

from accounts.models import User
from assessments.models import Question, QuizAttempt
from assessments.result_services import FILTER_ALL, FILTER_NOT_STARTED, row_status
from assessments.student_serializers import attempt_payload


class ResultFilterSerializer(serializers.Serializer):
    """?filter= all (ค่าเริ่มต้น) / not_started ; ?search= ชื่อ / อีเมล / รหัสนักศึกษา (ไม่สนตัวพิมพ์)"""

    filter = serializers.ChoiceField(choices=[FILTER_ALL, FILTER_NOT_STARTED], default=FILTER_ALL)
    search = serializers.CharField(required=False, allow_blank=True, max_length=100)


class ResultStudentSerializer(serializers.ModelSerializer):
    # JSON ยังใช้ชื่อ id (docs/api.md) ; ค่า = รหัสนักศึกษา/พนักงาน ซึ่งเป็น PK (ขั้น PK.2)
    id = serializers.CharField(source="pk", read_only=True)

    class Meta:
        model = User
        fields = ["id", "first_name", "last_name", "student_or_staff_id"]
        read_only_fields = fields


class ResultRowSerializer(serializers.Serializer):
    """
    ผู้เรียน 1 แถว: status = in_progress / submitted / not_started (คบ1 — ป้าย "ส่งแล้ว" ไม่ใช่ "ตรวจครบ")
    best_score = คะแนนที่นับ (null = ยังไม่มี) ; in_progress_due_at = กำหนดส่งของครั้งที่กำลังทำ
    (null = ไม่ได้กำลังทำ หรือไม่จับเวลา — หน้าเว็บคิด "เหลือ x นาที" จาก server_now ของคำตอบ)
    """

    student = ResultStudentSerializer()
    status = serializers.SerializerMethodField()
    attempt_count = serializers.IntegerField()
    best_score = serializers.DecimalField(max_digits=8, decimal_places=2, allow_null=True)
    in_progress_due_at = serializers.DateTimeField(source="open_due_at", allow_null=True)

    def get_status(self, row) -> str:
        return row_status(row)


def answer_key(question: Question) -> dict[str, Any]:
    """
    เฉลยของข้อ 1 ข้อ (ต้อง prefetch choices / pairs มาแล้ว)
    - ปรนัย / ถูก-ผิด: {"choices": [รหัสตัวเลือกที่ถูก]}
    - จับคู่: {"pairs": {"<รหัสคู่ปกติ>": "<ฝั่งขวาที่ถูก>"}} (ตัวหลอกไม่มีฝั่งซ้ายจึงไม่อยู่ในเฉลย)
    """
    if question.question_type == Question.Type.MATCHING:
        return {
            "pairs": {
                str(pair.pk): pair.right_text.strip()
                for pair in question.pairs.all()
                if not pair.is_distractor
            }
        }
    return {"choices": [choice.pk for choice in question.choices.all() if choice.is_correct]}


def teacher_attempt_payload(attempt: QuizAttempt) -> dict[str, Any]:
    """
    การทำ 1 ครั้งฉบับผู้สอน (คผ2 — หน้า "ดู"): รูปแบบเดียวกับผลของผู้เรียน (attempt_payload) แต่
    - **มีโจทย์เสมอ** ไม่ขึ้นกับสวิตช์ "แสดงผลรายข้อ" (สวิตช์นั้นกำหนดสิ่งที่ผู้เรียนเห็น ไม่ใช่ผู้สอน)
    - เพิ่ม student (ชื่อ / รหัส) และ answer_key {รหัสข้อ: เฉลย}
    ต้องเป็นการทำที่ส่งแล้วเท่านั้น (คฟ1 — result_views ตอบ 409 attempt_in_progress ถ้ายังทำอยู่)
    """
    data = attempt_payload(attempt, force_questions=True)
    order = attempt.layout.get("questions", [])
    questions = Question.objects.filter(pk__in=order).prefetch_related("choices", "pairs")
    data["student"] = ResultStudentSerializer(attempt.student).data
    data["answer_key"] = {str(question.pk): answer_key(question) for question in questions}
    return data
