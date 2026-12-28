"""
ตัวแปลง / ตรวจข้อมูล (serializer) ของ API แบบทดสอบฝั่งผู้สอน (ขั้น 5.3) — อ้างอิง docs/api.md §11

ขาออก (ผู้สอน / ผู้ดูแลระบบเท่านั้น — มีคำตอบที่ถูก ; ฉบับผู้เรียนที่ไม่มีเฉลยทำในขั้น 5.4):
- QuizSummarySerializer: แบบทดสอบ 1 ชุด + สรุป (จำนวนข้อ, คะแนนเต็ม, ผู้เรียนที่ทำแล้ว, ล็อก, ลบได้ไหม)
- QuizDetailSerializer: สรุป + คำถามทุกข้อ พร้อมสื่อ / ตัวเลือก / คู่
ขาเข้า:
- QuizWriteSerializer: สร้าง / แก้ตั้งค่า (แก้ส่งเฉพาะช่องที่แก้ได้)
"""

from decimal import Decimal

from django.db.models.fields.files import FieldFile
from rest_framework import serializers

from academics.models import Course
from assessments.models import Choice, MatchingPair, Question, QuestionMedia, Quiz
from content.models import Module
from content.youtube import youtube_video_id

# เพดานของตั้งค่า (Claude เลือก — แจ้งผู้ใช้แล้ว ; block-5.md): เวลาทำไม่เกิน 1 วัน, ทำได้ไม่เกิน 100 ครั้ง
# (เลือกไม่จำกัดใช้ null) — กันพิมพ์ศูนย์เกินโดยไม่ตั้งใจ
TIME_LIMIT_MAX_MINUTES = 1440
MAX_ATTEMPTS_MAX = 100


def file_link(field: FieldFile) -> str | None:
    """ลิงก์ของไฟล์ (ตอนพัฒนา /media/… ; ตอน deploy ลิงก์ชั่วคราวของ B2) ; ไม่มีไฟล์ = null"""
    return field.url if field else None


class QuestionMediaSerializer(serializers.ModelSerializer):
    """สื่อประกอบโจทย์ 1 ชิ้น"""

    file_link = serializers.SerializerMethodField()
    # รหัสวิดีโอ YouTube (หน้าเว็บฝังผ่าน youtube-nocookie.com แบบเนื้อหาก้อน 4) ; ไม่ใช่ YouTube = null
    youtube_id = serializers.SerializerMethodField()

    class Meta:
        model = QuestionMedia
        fields = [
            "id",
            "media_type",
            "order",
            "file_link",
            "file_name",
            "file_size",
            "mime_type",
            "external_url",
            "youtube_id",
            "alt_text",
        ]

    def get_file_link(self, media: QuestionMedia) -> str | None:
        return file_link(media.file_url)

    def get_youtube_id(self, media: QuestionMedia) -> str | None:
        return youtube_video_id(media.external_url) if media.external_url else None


class ChoiceSerializer(serializers.ModelSerializer):
    """ตัวเลือก 1 ตัว (มี is_correct — ฉบับผู้สอนเท่านั้น)"""

    image_link = serializers.SerializerMethodField()

    class Meta:
        model = Choice
        fields = ["id", "blank_no", "text", "image_link", "image_alt", "is_correct", "order"]

    def get_image_link(self, choice: Choice) -> str | None:
        return file_link(choice.image_url)


class MatchingPairSerializer(serializers.ModelSerializer):
    """คู่ของข้อจับคู่ 1 คู่ (หรือตัวหลอก — is_distractor)"""

    left_image_link = serializers.SerializerMethodField()

    class Meta:
        model = MatchingPair
        fields = [
            "id",
            "left_text",
            "left_image_link",
            "left_image_alt",
            "right_text",
            "is_distractor",
            "order",
        ]

    def get_left_image_link(self, pair: MatchingPair) -> str | None:
        return file_link(pair.left_image_url)


class QuestionSerializer(serializers.ModelSerializer):
    """คำถาม 1 ข้อ + สื่อ / ตัวเลือก / คู่ (เรียงตามลำดับ — Meta.ordering ของแต่ละตาราง)"""

    media = QuestionMediaSerializer(many=True, read_only=True)
    choices = ChoiceSerializer(many=True, read_only=True)
    pairs = MatchingPairSerializer(many=True, read_only=True)

    class Meta:
        model = Question
        fields = ["id", "question_type", "text", "order", "points", "media", "choices", "pairs"]


class QuizSummarySerializer(serializers.ModelSerializer):
    """
    แบบทดสอบ 1 ชุด + สรุปสำหรับแท็บแบบทดสอบ — ต้องได้ queryset จาก services.with_summary()
    (question_count / total_points / student_count คำนวณในคำสั่ง SQL เดียว)
    """

    # บทที่แสดงท้ายบทเรียน ; null = ไม่แสดงท้ายบท (สวิตช์ปิด)
    module = serializers.IntegerField(source="module_id", read_only=True)
    module_title = serializers.CharField(source="module.title", read_only=True, default=None)
    question_count = serializers.IntegerField(read_only=True)
    # คะแนนเต็ม = ผลรวมคะแนนทุกข้อ (คำนวณ ไม่เก็บ) ; ยังไม่มีข้อ = "0.00"
    total_points = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    # จำนวนผู้เรียนที่เริ่มทำแล้ว (นับคน ไม่นับครั้ง)
    student_count = serializers.IntegerField(read_only=True)
    # มีผู้เรียนทำแล้ว → แก้ได้เฉพาะชื่อ / คำอธิบาย / ช่วงเวลา ; คำถามถูกล็อก
    is_locked = serializers.SerializerMethodField()
    # ไม่ได้เผยแพร่อยู่และไม่มีใครเริ่มทำ (นับคนที่ถอนแล้วด้วย) → ลบได้ ; ตรงกับ services.delete_quiz
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = Quiz
        fields = [
            "id",
            "title",
            "description",
            "module",
            "module_title",
            "time_limit_minutes",
            "max_attempts",
            "available_from",
            "available_until",
            "shuffle_questions",
            "shuffle_choices",
            "show_question_results",
            "is_published",
            "published_at",
            "question_count",
            "total_points",
            "student_count",
            "is_locked",
            "can_delete",
            "created_at",
            "updated_at",
        ]

    def get_is_locked(self, quiz: Quiz) -> bool:
        return quiz.student_count > 0

    def get_can_delete(self, quiz: Quiz) -> bool:
        return not quiz.is_published and quiz.student_count == 0


class QuizDetailSerializer(QuizSummarySerializer):
    """สรุป + คำถามทุกข้อ (หน้าแก้แบบทดสอบของผู้สอน)"""

    questions = QuestionSerializer(many=True, read_only=True)

    class Meta(QuizSummarySerializer.Meta):
        fields = [*QuizSummarySerializer.Meta.fields, "questions"]


class QuizWriteSerializer(serializers.ModelSerializer):
    """
    สร้าง / แก้ตั้งค่าแบบทดสอบ — ต้องส่ง context={"course": วิชา}
    - module: รหัสบทในวิชานี้ ; บทของวิชาอื่น / ไม่มีอยู่ → {"module": ["does_not_exist"]} ; null = ไม่แสดงท้ายบท
    - time_limit_minutes 1–1440 / max_attempts 1–100 ; null = ไม่จับเวลา / ไม่จำกัด
    - ช่วงเปิด-ปิดตรวจใน services (ต้องเทียบกับค่าเดิมตอนแก้)
    """

    module = serializers.PrimaryKeyRelatedField(
        queryset=Module.objects.none(), allow_null=True, required=False
    )
    time_limit_minutes = serializers.IntegerField(
        min_value=1, max_value=TIME_LIMIT_MAX_MINUTES, allow_null=True, required=False
    )
    max_attempts = serializers.IntegerField(
        min_value=1, max_value=MAX_ATTEMPTS_MAX, allow_null=True, required=False
    )

    class Meta:
        model = Quiz
        fields = [
            "title",
            "description",
            "module",
            "time_limit_minutes",
            "max_attempts",
            "available_from",
            "available_until",
            "shuffle_questions",
            "shuffle_choices",
            "show_question_results",
        ]

    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        course: Course = self.context["course"]
        # เลือกได้เฉพาะบทของวิชานี้ (กันผูกแบบทดสอบกับบทของวิชาอื่น)
        self.fields["module"].queryset = Module.objects.filter(course=course)


# ---------- ขาเข้า: คำถาม + สื่อ (ขั้น 5.3 ข) ----------

# ชนิดคำถามที่สร้างผ่าน API ได้ตอนนี้ — เติมคำ / อัตนัยแบบสั้นเพิ่มใน "ก้อน 5 ส่วนที่ 2" (คซ1)
CREATABLE_QUESTION_TYPES = [
    Question.Type.MCQ,
    Question.Type.TRUE_FALSE,
    Question.Type.MATCHING,
]
# โจทย์ยาวไม่เกิน 5,000 ตัว (Claude เลือก — กันข้อความยาวผิดปกติ ; ตารางเป็น TextField)
QUESTION_TEXT_MAX = 5000
# เพดานจำนวนแถวที่รับในคำขอ (กันคำขอใหญ่ผิดปกติ) — กติกาจำนวนจริงตรวจใน question_services
ROWS_MAX = 50


class ChoiceRowSerializer(serializers.Serializer):
    """ตัวเลือกปรนัย 1 แถว — id = แถวเดิม (ไม่ส่ง = สร้างใหม่) ; รูปแนบเป็นไฟล์ choice_image_<ลำดับ>"""

    id = serializers.IntegerField(required=False)
    text = serializers.CharField(max_length=500, allow_blank=True, default="")
    image_alt = serializers.CharField(max_length=300, allow_blank=True, default="")
    is_correct = serializers.BooleanField(default=False)
    # True = เอารูปเดิมออก
    remove_image = serializers.BooleanField(default=False)


class PairRowSerializer(serializers.Serializer):
    """คู่ 1 แถวของข้อจับคู่ (หรือตัวหลอก) — รูปฝั่งซ้ายแนบเป็นไฟล์ pair_image_<ลำดับ>"""

    id = serializers.IntegerField(required=False)
    left_text = serializers.CharField(max_length=500, allow_blank=True, default="")
    left_image_alt = serializers.CharField(max_length=300, allow_blank=True, default="")
    right_text = serializers.CharField(max_length=500)
    is_distractor = serializers.BooleanField(default=False)
    remove_image = serializers.BooleanField(default=False)


class QuestionWriteSerializer(serializers.Serializer):
    """
    เพิ่มคำถาม / บันทึกทั้งข้อ — ต้องส่ง context={"question_type": ...} ตอนบันทึกข้อเดิม
    (ชนิดเปลี่ยนไม่ได้ — ช่อง question_type ที่ส่งมาตอนบันทึกข้อเดิมถูกข้าม)
    - mcq: choices (บังคับ) ; true_false: answer (บังคับ — true = ข้อความเป็นจริง) ; matching: pairs (บังคับ)
    - points ≥ 0 ทศนิยม 2 ตำแหน่ง (0 = ไม่คิดคะแนน — คฏ2) ; ไม่ส่งตอนเพิ่ม = 1 ; ไม่ส่งตอนบันทึก = คงเดิม
    """

    question_type = serializers.ChoiceField(choices=CREATABLE_QUESTION_TYPES, required=False)
    text = serializers.CharField(max_length=QUESTION_TEXT_MAX)
    points = serializers.DecimalField(
        max_digits=6, decimal_places=2, min_value=Decimal("0"), required=False
    )
    choices = ChoiceRowSerializer(many=True, required=False, max_length=ROWS_MAX)
    pairs = PairRowSerializer(many=True, required=False, max_length=ROWS_MAX)
    answer = serializers.BooleanField(required=False)

    def validate(self, attrs: dict) -> dict:
        question_type = self.context.get("question_type") or attrs.get("question_type")
        if question_type is None:
            raise serializers.ValidationError(
                {"question_type": [serializers.ErrorDetail("Required.", code="required")]}
            )
        attrs["question_type"] = question_type
        needed = {
            Question.Type.MCQ: "choices",
            Question.Type.TRUE_FALSE: "answer",
            Question.Type.MATCHING: "pairs",
        }[question_type]
        if needed not in attrs:
            raise serializers.ValidationError(
                {needed: [serializers.ErrorDetail("Required.", code="required")]}
            )
        return attrs


class MediaWriteSerializer(serializers.Serializer):
    """
    เพิ่มสื่อใต้โจทย์: file (multipart — รูป / วิดีโอ) หรือ url (ลิงก์ YouTube) อย่างใดอย่างหนึ่ง
    alt_text = คำอธิบายสำหรับโปรแกรมอ่านหน้าจอ (ไม่บังคับ)
    """

    file = serializers.FileField(required=False)
    url = serializers.CharField(max_length=500, required=False)
    alt_text = serializers.CharField(max_length=300, allow_blank=True, default="")

    def validate(self, attrs: dict) -> dict:
        if ("file" in attrs) == ("url" in attrs):
            raise serializers.ValidationError(
                {"file": [serializers.ErrorDetail("Send a file or a url.", code="required")]}
            )
        return attrs


class MediaUpdateSerializer(serializers.Serializer):
    """แก้คำอธิบายสื่อ"""

    alt_text = serializers.CharField(max_length=300, allow_blank=True)


class MoveSerializer(serializers.Serializer):
    """ทิศทางการเลื่อน ↑ ↓"""

    direction = serializers.ChoiceField(choices=["up", "down"])
