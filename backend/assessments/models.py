"""
ตารางของแบบทดสอบ (ก้อน 5):
  Quiz → Question → (QuestionMedia, Choice, MatchingPair) และ QuizAttempt → Answer
อ้างอิง: docs/database.md §7 (รายงานตาราง 4.7–4.12), §11 v2.12 และ docs/decisions/block-5.md

คำถาม 5 ชนิด — ตารางรองรับครบทุกชนิดตั้งแต่ขั้น 5.2 (ผู้ใช้เลือก คฌ1) แต่ API / หน้าจอของ "เติมคำ" และ
"อัตนัยแบบสั้น" ทำใน "ก้อน 5 ส่วนที่ 2" หลังก้อน D (คซ1) — ช่องที่ใช้กับ 2 ชนิดนี้จึงยังไม่มีใครเขียนช่วงหนึ่ง

กฎที่ฐานข้อมูลบังคับเอง (ไม่ว่าข้อมูลจะเข้ามาทางไหน): ค่าตัวเลขไม่ติดลบ / ไม่เป็นศูนย์, ช่วงเวลาเปิด-ปิด,
ชนิดต้องอยู่ในรายการ, ข้อมูลไฟล์ตรงกับชนิดสื่อ, ตัวเลือก / คู่ต้องมีข้อความหรือรูป, รูปที่ไม่มีข้อความต้องมี
คำอธิบายรูป, ผู้เรียน 1 คนมีการทำที่ "กำลังทำ" ได้ครั้งละ 1 ครั้งต่อแบบทดสอบ (กันเปิด 2 แท็บแล้วได้ 2 ครั้ง)

กฎที่ตรวจในชั้น API (ขั้น 5.3–5.4) เพราะต้องดูหลายแถว / หลายตาราง: ไฟล์ประกอบโจทย์ข้อละ ≤ 3 ไฟล์,
ปรนัยมีคำตอบที่ถูก 1 ตัว, ตัวหลอกของข้อจับคู่ห้ามซ้ำกับคำตอบ, ตัวเลือกที่ไม่ซ้ำ ≥ 2 และ ≤ 10, ล็อกการแก้
หลังมีผู้เรียนทำ, เวลาทำ / จำนวนครั้ง, สิทธิ์ต่อรายวิชา
ไฟล์สื่อบนที่เก็บไฟล์ถูกลบตามเมื่อแถวถูกลบ (signals.py)
"""

from django.conf import settings
from django.db import models
from django.db.models import Q

from academics.models import Course
from assessments.uploads import quiz_upload_path
from common.models import TimeStampedModel
from content.models import Module

# ชนิดคำถาม — เขียนค่าซ้ำใน CheckConstraint ด้านล่าง (ใน Meta เรียกคลาสด้านนอกไม่ได้) ต้องแก้คู่กัน
QUESTION_TYPES = ["mcq", "true_false", "matching", "dropdown", "short_answer"]


class Quiz(TimeStampedModel):
    """แบบทดสอบ 1 ชุด (แบบทดสอบท้ายบท / สอบย่อยจับเวลา ใช้ตารางเดียวกัน ต่างกันที่การตั้งค่า)"""

    # รายวิชาที่แบบทดสอบนี้อยู่ — ลบรายวิชา → ลบแบบทดสอบตาม
    # (แต่ลบไม่ได้ถ้ามีการทำแล้ว: QuizAttempt.quiz = PROTECT)
    course = models.ForeignKey(
        Course, verbose_name="course", on_delete=models.CASCADE, related_name="quizzes"
    )
    # บทที่แสดงแบบทดสอบนี้ไว้ท้ายบทเรียน (หน้าจอเรียก Module ว่า "บท") ; NULL = สวิตช์ "แสดงท้ายบท" ปิด
    # → อยู่ในแท็บแบบทดสอบอย่างเดียว (ขต2 + ขย2) ; ลบบท → แบบทดสอบยังอยู่ แค่หลุดจากบท (SET_NULL)
    module = models.ForeignKey(
        Module,
        verbose_name="module",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="quizzes",
    )
    # ชื่อแบบทดสอบ
    title = models.CharField("title", max_length=200)
    # คำอธิบาย (Markdown) — ไม่บังคับ
    description = models.TextField("description", blank=True)
    # เวลาทำ (นาที) ; NULL = ไม่จับเวลา
    time_limit_minutes = models.PositiveIntegerField("time_limit_minutes", null=True, blank=True)
    # จำนวนครั้งที่ทำได้: 1 = ครั้งเดียว ; > 1 = หลายครั้ง ; NULL = ไม่จำกัด — ทำหลายครั้งนับครั้งที่ได้คะแนนสูงสุด
    max_attempts = models.PositiveIntegerField("max_attempts", null=True, blank=True)
    # ช่วงเปิดรับการทำ ; NULL = ไม่กำหนด (เปิดทันทีที่เผยแพร่ / ไม่มีเวลาปิด)
    available_from = models.DateTimeField("available_from", null=True, blank=True)
    available_until = models.DateTimeField("available_until", null=True, blank=True)
    # สุ่มลำดับข้อ / สุ่มลำดับตัวเลือก — 2 สวิตช์แยกกัน (ขผ4) ; ลำดับที่สุ่มคงที่ตลอดการทำครั้งนั้น (QuizAttempt.layout)
    # ข้อถูก/ผิดไม่สุ่ม ("ถูก" ก่อนเสมอ) และฝั่งขวาของข้อจับคู่สุ่มเสมอ — จัดการในชั้น API
    shuffle_questions = models.BooleanField("shuffle_questions", default=False)
    shuffle_choices = models.BooleanField("shuffle_choices", default=False)
    # หลังส่ง ผู้เรียนเห็นถูก/ผิดรายข้อไหม (ขถ1) ; ปิด = เห็นแค่คะแนนรวม ไม่เห็นโจทย์ (ขป1 + ขฮ1)
    # ไม่ว่าแบบไหน ผู้เรียนไม่เห็นคำตอบที่ถูก
    show_question_results = models.BooleanField("show_question_results", default=False)
    # True = ผู้เรียนเห็น ; แบบทดสอบใหม่เริ่มที่ยังไม่เผยแพร่
    is_published = models.BooleanField("is_published", default=False)
    # เวลาที่เผยแพร่ครั้งแรก — ตั้งครั้งเดียวและไม่ล้างตอนยกเลิกเผยแพร่ ; ใช้ตัดสินว่า "เคยเผยแพร่" ไหม
    # (ลบแบบทดสอบได้เฉพาะที่ไม่เคยเผยแพร่ — ตรวจในชั้น API) ; NULL = ไม่เคยเผยแพร่
    published_at = models.DateTimeField("published_at", null=True, blank=True)
    # ผู้สร้าง (ผู้สอน หรือผู้ดูแลระบบที่ทำแทน) ; บัญชีถูกลบจริง → NULL (ปกติไม่ลบ ใช้ระงับ)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="created_by",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    # หมายเหตุ: ช่องหมวดคะแนน (grading_category) และ is_graded ของสเปกเดิมยังไม่ใส่ — เพิ่มในก้อน 7 (ขด1)

    class Meta:
        # ชื่อในหน้า /admin/ = "ชื่อ model (ชื่อตารางจริง)" (กติกา docs/database.md §1)
        verbose_name = "Quiz (assessments_quiz)"
        verbose_name_plural = "Quiz (assessments_quiz)"
        ordering = ("id",)
        constraints = [
            # ใส่เวลาทำ = ต้องมากกว่า 0 นาที (ไม่จับเวลาใช้ NULL ไม่ใช่ 0)
            models.CheckConstraint(
                condition=Q(time_limit_minutes__isnull=True) | Q(time_limit_minutes__gt=0),
                name="assessments_quiz_time_limit_positive",
            ),
            # จำนวนครั้ง ≥ 1 (ไม่จำกัดใช้ NULL)
            models.CheckConstraint(
                condition=Q(max_attempts__isnull=True) | Q(max_attempts__gte=1),
                name="assessments_quiz_max_attempts_positive",
            ),
            # มีทั้งเวลาเปิดและปิด → เปิดต้องก่อนปิด
            models.CheckConstraint(
                condition=Q(available_from__isnull=True)
                | Q(available_until__isnull=True)
                | Q(available_from__lt=models.F("available_until")),
                name="assessments_quiz_available_range",
            ),
            # กำลังเผยแพร่ → ต้องมีเวลาเผยแพร่ครั้งแรก
            models.CheckConstraint(
                condition=Q(is_published=False) | Q(published_at__isnull=False),
                name="assessments_quiz_published_has_time",
            ),
        ]

    def __str__(self) -> str:
        # ใช้ใน /admin/ และ AuditLog.object_repr
        return self.title


class Question(TimeStampedModel):
    """คำถาม 1 ข้อในแบบทดสอบ — คะแนนเต็มของแบบทดสอบ = ผลรวม points ทุกข้อ (คำนวณ ไม่เก็บ)"""

    class Type(models.TextChoices):
        """ชนิดคำถาม (ต้องตรงกับ QUESTION_TYPES ด้านบน)"""

        MCQ = "mcq", "ปรนัย"
        TRUE_FALSE = "true_false", "ถูก/ผิด"
        MATCHING = "matching", "จับคู่"
        DROPDOWN = "dropdown", "เติมคำ"
        SHORT_ANSWER = "short_answer", "อัตนัยแบบสั้น"

    # แบบทดสอบที่ข้อนี้อยู่ — ลบแบบทดสอบ → ลบคำถามตาม
    quiz = models.ForeignKey(
        Quiz, verbose_name="quiz", on_delete=models.CASCADE, related_name="questions"
    )
    # ชนิดคำถาม — เปลี่ยนภายหลังไม่ได้ (ตรวจในชั้น API)
    question_type = models.CharField("question_type", max_length=20, choices=Type.choices)
    # โจทย์ (Markdown) — ข้อเติมคำเก็บตำแหน่งช่องว่างเป็น {{1}} {{2}} … ส่วนคำตอบ / ตัวหลอกอยู่ใน Choice
    # (คจ1: เฉลยไม่ปนอยู่ในโจทย์ จึงส่งโจทย์ให้ผู้เรียนได้ตรง ๆ ; หน้าจอผู้สอนประกอบกลับเป็น {{ถูก | หลอก}} เอง)
    text = models.TextField("text")
    # ลำดับในแบบทดสอบ (ไม่ unique — จัดลำดับใหม่ทั้งรายการใน transaction เดียว ตาม §1)
    order = models.PositiveIntegerField("order", default=0)
    # คะแนนของข้อนี้ — ทศนิยม 2 ตำแหน่ง ค่าเริ่มต้น 1 ; จับคู่ / เติมคำแบ่งเท่ากันทุกคู่ / ช่อง
    # 0 ได้ = ข้อฝึกหัดที่ไม่คิดคะแนน (คฏ2) — แต่ทั้งชุดต้องมีคะแนนเต็ม > 0 จึงเผยแพร่ได้ (ตรวจในชั้น API
    # assessments/services.py เพราะต้องรวมหลายแถว) กันสมุดคะแนนก้อน 7 หารด้วยศูนย์
    points = models.DecimalField("points", max_digits=6, decimal_places=2, default=1)

    class Meta:
        verbose_name = "Question (assessments_question)"
        verbose_name_plural = "Question (assessments_question)"
        ordering = ("order", "id")
        # ชื่อ index ยาวได้ไม่เกิน 30 ตัวอักษร (ข้อจำกัดของ Django) จึงย่อคำนำหน้าเป็น assess_
        indexes = [models.Index(fields=["quiz", "order"], name="assess_question_quiz_order")]
        constraints = [
            models.CheckConstraint(
                condition=Q(question_type__in=QUESTION_TYPES),
                name="assessments_question_type_valid",
            ),
            # คะแนนต้องไม่ติดลบ (0 = ไม่คิดคะแนน — คฏ2 ; เดิมขั้น 5.2 บังคับ > 0)
            models.CheckConstraint(
                condition=Q(points__gte=0), name="assessments_question_points_not_negative"
            ),
        ]

    def __str__(self) -> str:
        return f"ข้อ {self.order}: {self.text[:50]}"


class QuestionMedia(TimeStampedModel):
    """
    ไฟล์ประกอบโจทย์ 1 ชิ้น: รูป / วิดีโอที่อัปโหลด หรือลิงก์ YouTube (ขร3 + ขศ2 + ขล1)
    ข้อละไม่เกิน 3 ชิ้น เรียงตาม order (จำนวนตรวจในชั้น API) — ตารางใหม่ที่รายงานไม่มี (§11 v2.12)
    """

    class Kind(models.TextChoices):
        """ชนิดสื่อ (ชื่อ field ตามสเปกคือ media_type)"""

        IMAGE = "image", "รูปภาพ"
        VIDEO = "video", "วิดีโอ"
        YOUTUBE = "youtube", "วิดีโอจาก YouTube"

    # คำถามที่สื่อนี้ประกอบ — ลบคำถาม → ลบสื่อ (และไฟล์) ตาม
    question = models.ForeignKey(
        Question, verbose_name="question", on_delete=models.CASCADE, related_name="media"
    )
    # ชนิดสื่อ
    media_type = models.CharField("media_type", max_length=10, choices=Kind.choices)
    # ลำดับใต้โจทย์ (ผู้เรียนเห็นตามลำดับนี้)
    order = models.PositiveIntegerField("order", default=0)
    # ตำแหน่งไฟล์บนที่เก็บไฟล์ (รูป / วิดีโอ) ; ว่าง = ลิงก์ YouTube — เก็บตำแหน่ง ไม่เก็บลิงก์เต็ม (เหมือน Content)
    file_url = models.FileField("file_url", upload_to=quiz_upload_path, max_length=255, blank=True)
    # ชื่อไฟล์เดิม / ขนาด (ไบต์) / ชนิดไฟล์ — มีไฟล์ ⇔ มีครบทั้ง 3
    file_name = models.CharField("file_name", max_length=255, blank=True)
    file_size = models.PositiveBigIntegerField("file_size", null=True, blank=True)
    mime_type = models.CharField("mime_type", max_length=100, blank=True)
    # ลิงก์ YouTube (เฉพาะชนิด youtube)
    external_url = models.URLField("external_url", max_length=500, blank=True)
    # คำอธิบายรูปสำหรับโปรแกรมอ่านหน้าจอ (ไม่บังคับ)
    alt_text = models.CharField("alt_text", max_length=300, blank=True)

    class Meta:
        verbose_name = "QuestionMedia (assessments_questionmedia)"
        verbose_name_plural = "QuestionMedia (assessments_questionmedia)"
        ordering = ("order", "id")
        constraints = [
            models.CheckConstraint(
                condition=Q(media_type__in=["image", "video", "youtube"]),
                name="assessments_questionmedia_type_valid",
            ),
            # รูป / วิดีโอ = มีไฟล์ ไม่มีลิงก์ ; YouTube = มีลิงก์ ไม่มีไฟล์
            models.CheckConstraint(
                condition=(
                    (Q(media_type__in=["image", "video"]) & Q(file_url__gt="") & Q(external_url=""))
                    | (Q(media_type="youtube") & Q(file_url="") & Q(external_url__gt=""))
                ),
                name="assessments_questionmedia_fields_match_type",
            ),
            # มีไฟล์ ⇔ มีชื่อไฟล์เดิม + ขนาด + ชนิดไฟล์ (แบบเดียวกับ Content)
            models.CheckConstraint(
                condition=(
                    Q(file_url="", file_name="", file_size__isnull=True, mime_type="")
                    | Q(
                        file_url__gt="",
                        file_name__gt="",
                        file_size__isnull=False,
                        mime_type__gt="",
                    )
                ),
                name="assessments_questionmedia_file_metadata",
            ),
        ]

    def __str__(self) -> str:
        return self.file_name or self.external_url


class Choice(TimeStampedModel):
    """
    ตัวเลือก 1 ตัวของข้อปรนัย / ถูก-ผิด / เติมคำ
    - ปรนัย: ถูก 1 ตัว ; แนบรูปได้ตัวละ 1 รูป (ขร3 + ขษ1)
    - ถูก/ผิด: 2 ตัว "ถูก" / "ผิด" (ระบบสร้าง ไม่มีรูป)
    - เติมคำ: blank_no = เลขช่องว่าง ({{1}} ในโจทย์) ; ถูก 1 ตัวต่อช่อง ; ข้อความเท่านั้น (แสดงในช่องเลือก)
    """

    # คำถามที่ตัวเลือกนี้อยู่
    question = models.ForeignKey(
        Question, verbose_name="question", on_delete=models.CASCADE, related_name="choices"
    )
    # เลขช่องว่างที่ตัวเลือกนี้สังกัด (เริ่ม 1) — ใช้เฉพาะข้อเติมคำ ; ชนิดอื่น = NULL
    blank_no = models.PositiveSmallIntegerField("blank_no", null=True, blank=True)
    # ข้อความของตัวเลือก — ว่างได้ถ้ามีรูป
    text = models.CharField("text", max_length=500, blank=True)
    # รูปของตัวเลือก (ข้อปรนัย) ; ว่าง = ไม่มีรูป
    image_url = models.FileField(
        "image_url", upload_to=quiz_upload_path, max_length=255, blank=True
    )
    # คำอธิบายรูป — บังคับเมื่อมีรูปแต่ไม่มีข้อความ (ให้โปรแกรมอ่านหน้าจออ่านได้ว่าตัวเลือกคืออะไร)
    image_alt = models.CharField("image_alt", max_length=300, blank=True)
    # เป็นคำตอบที่ถูกไหม — ห้ามส่งให้ผู้เรียน (ขถ1)
    is_correct = models.BooleanField("is_correct", default=False)
    # ลำดับที่ผู้สอนจัด (สุ่มตอนทำถ้าเปิดสวิตช์ — ลำดับที่สุ่มเก็บใน QuizAttempt.layout)
    order = models.PositiveIntegerField("order", default=0)

    class Meta:
        verbose_name = "Choice (assessments_choice)"
        verbose_name_plural = "Choice (assessments_choice)"
        ordering = ("blank_no", "order", "id")
        constraints = [
            # มีข้อความ หรือรูป อย่างน้อยอย่างหนึ่ง
            models.CheckConstraint(
                condition=Q(text__gt="") | Q(image_url__gt=""),
                name="assessments_choice_text_or_image",
            ),
            # มีรูปแต่ไม่มีข้อความ → ต้องมีคำอธิบายรูป
            models.CheckConstraint(
                condition=Q(image_url="") | Q(text__gt="") | Q(image_alt__gt=""),
                name="assessments_choice_image_only_needs_alt",
            ),
            # เลขช่องว่างเริ่มที่ 1
            models.CheckConstraint(
                condition=Q(blank_no__isnull=True) | Q(blank_no__gte=1),
                name="assessments_choice_blank_no_positive",
            ),
        ]

    def __str__(self) -> str:
        return self.text or self.image_alt or f"ตัวเลือก {self.pk}"


class MatchingPair(TimeStampedModel):
    """
    คู่ 1 คู่ของข้อจับคู่ หรือตัวหลอก 1 ตัว (ขว1)
    - คู่ปกติ: ฝั่งซ้าย (ข้อความ และ/หรือรูป) ↔ ฝั่งขวา (ข้อความเท่านั้น — ผู้เรียนเลือกจากช่องเลือก)
    - ตัวหลอก (is_distractor): มีแต่ฝั่งขวา ไม่มีคะแนน
    ฝั่งขวาซ้ำกันได้ → ผู้เรียนเห็นเป็นตัวเลือกเดียว ; เทียบด้วยข้อความหลังตัดช่องว่างหัวท้าย ตัวพิมพ์เล็ก/ใหญ่ต่างกัน
    (กติกาเทียบซ้ำ, ตัวหลอกห้ามซ้ำกับคำตอบ, ตัวเลือกไม่ซ้ำ 2–10 ตัว ตรวจในชั้น API)
    """

    # คำถาม (ชนิดจับคู่) ที่คู่นี้อยู่
    question = models.ForeignKey(
        Question, verbose_name="question", on_delete=models.CASCADE, related_name="pairs"
    )
    # ฝั่งซ้าย: ข้อความ — ว่างได้ถ้ามีรูป ; ตัวหลอกต้องว่าง
    left_text = models.CharField("left_text", max_length=500, blank=True)
    # ฝั่งซ้าย: รูป ; ว่าง = ไม่มีรูป
    left_image_url = models.FileField(
        "left_image_url", upload_to=quiz_upload_path, max_length=255, blank=True
    )
    # คำอธิบายรูปฝั่งซ้าย — บังคับเมื่อฝั่งซ้ายมีแต่รูป
    left_image_alt = models.CharField("left_image_alt", max_length=300, blank=True)
    # ฝั่งขวา (คำตอบที่คู่กัน หรือข้อความของตัวหลอก) — บังคับเสมอ
    right_text = models.CharField("right_text", max_length=500)
    # True = ตัวหลอก (ฝั่งขวาที่ไม่มีคู่) — ใช้ช่องแยก ไม่ใช้ "ฝั่งซ้ายว่าง" เพราะคู่ที่ฝั่งซ้ายเป็นรูปอย่างเดียว
    # ก็มีข้อความฝั่งซ้ายว่างเหมือนกัน
    is_distractor = models.BooleanField("is_distractor", default=False)
    # ลำดับฝั่งซ้ายที่ผู้เรียนเห็น (ฝั่งขวาสุ่มเสมอ)
    order = models.PositiveIntegerField("order", default=0)

    class Meta:
        verbose_name = "MatchingPair (assessments_matchingpair)"
        verbose_name_plural = "MatchingPair (assessments_matchingpair)"
        ordering = ("order", "id")
        constraints = [
            models.CheckConstraint(
                condition=Q(right_text__gt=""), name="assessments_matchingpair_right_required"
            ),
            # ตัวหลอก = ไม่มีฝั่งซ้าย ; คู่ปกติ = มีข้อความหรือรูปฝั่งซ้าย
            models.CheckConstraint(
                condition=(
                    (Q(is_distractor=True) & Q(left_text="") & Q(left_image_url=""))
                    | (Q(is_distractor=False) & (Q(left_text__gt="") | Q(left_image_url__gt="")))
                ),
                name="assessments_matchingpair_left_matches_kind",
            ),
            # ฝั่งซ้ายมีแต่รูป → ต้องมีคำอธิบายรูป
            models.CheckConstraint(
                condition=Q(left_image_url="") | Q(left_text__gt="") | Q(left_image_alt__gt=""),
                name="assessments_matchingpair_image_only_needs_alt",
            ),
        ]

    def __str__(self) -> str:
        left = "(ตัวหลอก)" if self.is_distractor else (self.left_text or self.left_image_alt)
        return f"{left} → {self.right_text}"


class QuizAttempt(TimeStampedModel):
    """
    การทำแบบทดสอบ 1 ครั้งของผู้เรียน 1 คน — เวลาทุกช่องบันทึกฝั่งเซิร์ฟเวอร์ (ห้ามเชื่อเวลาจากเบราว์เซอร์)
    หมดเวลาแล้วยังไม่ส่ง → ปิดแบบ lazy ตอนมีคำขอเข้ามา (submitted_at = due_at) ไม่ใช้งานตั้งเวลา (§7, §11 v2.2)
    """

    class Status(models.TextChoices):
        """สถานะการทำ"""

        IN_PROGRESS = "in_progress", "กำลังทำ"
        SUBMITTED = "submitted", "ส่งแล้ว"
        AUTO_SUBMITTED = "auto_submitted", "ส่งอัตโนมัติเมื่อหมดเวลา"
        # ไม่มีสถานะ "ตรวจแล้ว" (คฒ1 — ผู้ใช้เลือก 2026-12-13 ขั้น 5.4): status บอกแค่ว่าจบแบบไหน
        # ตรวจเสร็จหรือยังดูจาก score + graded_at (ไม่งั้นเปลี่ยนเป็น "ตรวจแล้ว" แล้วข้อมูลว่าส่งเอง /
        # หมดเวลาส่งให้จะหาย ซึ่งหน้าผลต้องแสดงป้าย "ส่งอัตโนมัติเมื่อหมดเวลา")

    # แบบทดสอบที่ทำ — มีการทำแล้วลบแบบทดสอบไม่ได้ (PROTECT — FK เข้าสู่คะแนน)
    quiz = models.ForeignKey(
        Quiz, verbose_name="quiz", on_delete=models.PROTECT, related_name="attempts"
    )
    # ผู้เรียน — ลบบัญชีไม่ได้ถ้ามีการทำ (PROTECT ; ปกติใช้ระงับบัญชี)
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="student",
        on_delete=models.PROTECT,
        related_name="quiz_attempts",
    )
    # ครั้งที่ 1, 2, 3, …
    attempt_number = models.PositiveIntegerField("attempt_number")
    # สถานะ
    status = models.CharField(
        "status", max_length=20, choices=Status.choices, default=Status.IN_PROGRESS
    )
    # เวลาเริ่ม (เซิร์ฟเวอร์) — ใช้บังคับเวลา
    started_at = models.DateTimeField("started_at")
    # เวลาที่ต้องส่ง บันทึกตอนเริ่ม = min(started_at + time_limit, Quiz.available_until)
    # NULL = ไม่มีเวลาบังคับ
    due_at = models.DateTimeField("due_at", null=True, blank=True)
    # เวลาส่ง (ส่งเอง = เวลาที่กด ; ส่งอัตโนมัติ = due_at) ; NULL = ยังไม่ส่ง
    submitted_at = models.DateTimeField("submitted_at", null=True, blank=True)
    # คะแนนรวมหลังตรวจ ; NULL = ยังไม่ตรวจ
    score = models.DecimalField("score", max_digits=8, decimal_places=2, null=True, blank=True)
    # เวลาที่ตรวจครบ (คฒ1): ตรวจอัตโนมัติทั้งหมด = เวลาส่ง ; มีอัตนัย = เวลาที่ผู้สอนตรวจข้อสุดท้าย
    # ("ก้อน 5 ส่วนที่ 2") ; NULL = ยังตรวจไม่ครบ (รอตรวจ) — graded_by = ผู้สอนที่ตรวจ (ตรวจอัตโนมัติ = NULL)
    graded_at = models.DateTimeField("graded_at", null=True, blank=True)
    graded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="graded_by",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    # ลำดับที่ผู้เรียนเห็นในการทำครั้งนี้ (สุ่มครั้งเดียวตอนเริ่ม แล้วคงที่แม้ปิดหน้าแล้วกลับมา — ขธ) เช่น
    # {"questions": [12, 10, 11], "choices": {"10": [41, 43, 42]},
    #  "right": {"11": ["str", "int", "bool"]}}
    # เก็บรายการรหัสตรง ๆ แทนเลขสุ่ม (seed) เพื่อเปิดดูได้ว่าผู้เรียนเห็นลำดับไหน และไม่พังถ้าวิธีสุ่มเปลี่ยน
    layout = models.JSONField("layout", default=dict, blank=True)

    class Meta:
        verbose_name = "QuizAttempt (assessments_quizattempt)"
        verbose_name_plural = "QuizAttempt (assessments_quizattempt)"
        ordering = ("quiz", "student", "attempt_number")
        indexes = [models.Index(fields=["quiz", "student"], name="assess_attempt_quiz_student")]
        constraints = [
            # เลขครั้งไม่ซ้ำต่อผู้เรียนต่อแบบทดสอบ
            models.UniqueConstraint(
                fields=["quiz", "student", "attempt_number"],
                name="assessments_attempt_number_unique",
            ),
            # "กำลังทำ" ได้ครั้งละ 1 ครั้งต่อผู้เรียนต่อแบบทดสอบ — กันเปิด 2 แท็บกดเริ่มพร้อมกันแล้วได้ 2 ครั้ง
            models.UniqueConstraint(
                fields=["quiz", "student"],
                condition=Q(status="in_progress"),
                name="assessments_attempt_one_in_progress",
            ),
            models.CheckConstraint(
                condition=Q(attempt_number__gte=1), name="assessments_attempt_number_positive"
            ),
            models.CheckConstraint(
                condition=Q(status__in=["in_progress", "submitted", "auto_submitted"]),
                name="assessments_attempt_status_valid",
            ),
            # กำลังทำ = ยังไม่มีเวลาส่ง ; สถานะอื่น = ต้องมีเวลาส่ง
            models.CheckConstraint(
                condition=(
                    (Q(status="in_progress") & Q(submitted_at__isnull=True))
                    | (~Q(status="in_progress") & Q(submitted_at__isnull=False))
                ),
                name="assessments_attempt_submitted_at_matches_status",
            ),
            models.CheckConstraint(
                condition=Q(score__isnull=True) | Q(score__gte=0),
                name="assessments_attempt_score_not_negative",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.student} — {self.quiz} ครั้งที่ {self.attempt_number}"


class Answer(TimeStampedModel):
    """
    คำตอบ 1 ข้อใน 1 การทำ (บันทึกทุกครั้งที่ตอบ — ขท1) ; รูปแบบ response ตามชนิดคำถาม (docs/database.md §7):
    ปรนัย / ถูก-ผิด {"choice_id": 501} ; จับคู่ {"pairs": {"<id คู่>": "<ข้อความฝั่งขวาที่เลือก>"}}
    เติมคำ {"blanks": {"1": <id ตัวเลือก>}} ; อัตนัย {"text": "…"} (≤ 2,000 ตัวอักษร — ตรวจในชั้น API)
    """

    # การทำที่คำตอบนี้อยู่ — ลบการทำ → ลบคำตอบตาม
    attempt = models.ForeignKey(
        QuizAttempt, verbose_name="attempt", on_delete=models.CASCADE, related_name="answers"
    )
    # คำถามที่ตอบ — มีคำตอบแล้วลบคำถามไม่ได้ (PROTECT ; คำถามถูกล็อกหลังมีคนทำอยู่แล้ว)
    question = models.ForeignKey(
        Question, verbose_name="question", on_delete=models.PROTECT, related_name="answers"
    )
    # คำตอบจริง (JSONB)
    response = models.JSONField("response", default=dict, blank=True)
    # ถูกครบไหม ; NULL = ยังไม่ตรวจ (อัตนัยรอผู้สอน)
    is_correct = models.BooleanField("is_correct", null=True, blank=True)
    # คะแนนที่ได้ — จับคู่ / เติมคำคิดตามสัดส่วนที่ถูก ปัด 2 ตำแหน่ง ; NULL = ยังไม่ตรวจ
    points_awarded = models.DecimalField(
        "points_awarded", max_digits=6, decimal_places=2, null=True, blank=True
    )
    # ความเห็นผู้สอนถึงผู้เรียน (อัตนัย — "ก้อน 5 ส่วนที่ 2")
    feedback = models.TextField("feedback", blank=True)

    class Meta:
        verbose_name = "Answer (assessments_answer)"
        verbose_name_plural = "Answer (assessments_answer)"
        ordering = ("attempt", "question")
        constraints = [
            models.UniqueConstraint(
                fields=["attempt", "question"], name="assessments_answer_unique"
            ),
            models.CheckConstraint(
                condition=Q(points_awarded__isnull=True) | Q(points_awarded__gte=0),
                name="assessments_answer_points_not_negative",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.attempt} — ข้อ {self.question_id}"
