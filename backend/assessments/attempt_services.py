"""
งานหลักของการทำแบบทดสอบฝั่งผู้เรียน (ขั้น 5.4) — เรียกจาก student_views.py ภายใน transaction.atomic()
อ้างอิง: docs/api.md §12 และ docs/decisions/block-5.md ("การทำแบบทดสอบ", "เวลา", คฒ1)

ข้อตกลงที่ใช้ทุกฟังก์ชัน:
- **เวลาทุกอย่างมาจากเซิร์ฟเวอร์** (timezone.now()) — ไม่เชื่อเวลาจากเบราว์เซอร์
- **หมดเวลาแล้วปิดให้แบบ lazy** (CLAUDE.md "ข้อควรระวังระหว่างพัฒนา" ข้อ 1 — Render ฟรีไม่มีงานเบื้องหลัง):
  ทุกคำขอที่แตะการทำของผู้เรียนเรียก close_overdue() ก่อน → การทำที่เลย due_at ถูกปิดเป็น auto_submitted
  โดยเวลาส่ง = due_at (ไม่ใช่เวลาที่มีคนเปิดหน้า)
- เริ่มทำ: ล็อกแถวแบบทดสอบ (แถวเดียวกับที่ผู้สอนล็อกตอนแก้ — assessments/access.get_quiz) → การตรวจ
  "มีคนทำแล้ว" ของผู้สอนกับการเริ่มทำไม่สวนกัน ; มีการทำค้างอยู่ = คืนการทำเดิม (กันเปิด 2 แท็บ)
- due_at = เวลาที่เร็วกว่าระหว่าง "เริ่ม + เวลาทำ" กับ "เวลาปิดของแบบทดสอบ" — ล็อกไว้ตอนเริ่ม
  (ผู้สอนเลื่อนเวลาปิดภายหลัง ไม่กระทบคนที่เริ่มแล้ว — ทุกคนรู้กำหนดของตัวเองแน่นอน)
- ลำดับที่สุ่มเก็บใน QuizAttempt.layout ครั้งเดียวตอนเริ่ม (ขธ + ขผ4)
- ผู้สอนยกเลิกเผยแพร่ระหว่างที่มีคนทำ: คนที่ทำค้างอยู่ทำต่อ / ส่งได้ ; คนใหม่เริ่มไม่ได้ (ไม่ให้เสียงานกลางคัน)
"""

import random
from datetime import datetime, timedelta
from typing import Any

from django.db.models import Count, Max, Q, QuerySet
from django.utils import timezone
from rest_framework import status

from academics.models import Course
from accounts.models import User
from assessments.grading import grade_attempt
from assessments.models import Answer, Question, Quiz, QuizAttempt
from assessments.question_services import field_errors, same_text
from assessments.services import with_summary
from common.exceptions import ApiError

# สถานะของแบบทดสอบ "สำหรับผู้เรียนคนนี้" — หน้าเว็บแบ่งกลุ่มแท็บแบบทดสอบ (ขภ2):
# ทำได้ตอนนี้ = available / in_progress ; ยังไม่เปิดให้ทำ = not_yet_open ; ทำครบแล้วหรือปิดแล้ว = done / closed
STATE_IN_PROGRESS = "in_progress"
STATE_AVAILABLE = "available"
STATE_NOT_YET_OPEN = "not_yet_open"
STATE_DONE = "done"
STATE_CLOSED = "closed"


def conflict(code: str, detail: str) -> ApiError:
    return ApiError(code, detail, status_code=status.HTTP_409_CONFLICT)


# ---------- ปิดการทำที่หมดเวลา (lazy) ----------


def finish_attempt(attempt: QuizAttempt, *, auto: bool, now: datetime | None = None) -> None:
    """
    ปิดการทำ 1 ครั้ง แล้วตรวจคะแนนทันที (ขฝ1 — ผลออกทันทีหลังส่ง) ; ต้องล็อกแถวการทำก่อนเรียก
    - ส่งเอง → submitted, เวลาส่ง = ตอนนี้ ; หมดเวลา → auto_submitted, เวลาส่ง = due_at
    - ตรวจเสร็จ → score = ผลรวม, graded_at = เวลาส่ง (คฒ1: status คงเดิม — ตรวจเสร็จดูจาก graded_at)
      ส่วนที่ 1 ทุกข้อตรวจอัตโนมัติ ; ก้อน 5 ส่วนที่ 2 (อัตนัย) จะเว้น graded_at ว่างจนผู้สอนตรวจครบ
    """
    if auto:
        attempt.status = QuizAttempt.Status.AUTO_SUBMITTED
        attempt.submitted_at = attempt.due_at
    else:
        attempt.status = QuizAttempt.Status.SUBMITTED
        attempt.submitted_at = now or timezone.now()
    attempt.score = grade_attempt(attempt)
    attempt.graded_at = attempt.submitted_at
    attempt.save(update_fields=["status", "submitted_at", "score", "graded_at", "updated_at"])


def close_overdue(attempts: QuerySet[QuizAttempt]) -> None:
    """
    ปิดทุกการทำในชุดนี้ที่ยังกำลังทำแต่เลย due_at แล้ว (ล็อกแถวก่อน — กันปิดซ้อนกับคำขออื่น)

    of=self: ล็อกเฉพาะแถวการทำ — QuizAttempt เรียงตามแบบทดสอบ / ผู้เรียน (Meta.ordering) Django จึง join
    2 ตารางนั้นมาด้วย ; ถ้าไม่ระบุ of จะล็อกแถวแบบทดสอบที่ทุกคนใช้ร่วมกัน ทำให้ผู้สอนที่เปิดหน้าผลกับ
    ผู้เรียนที่เปิดแท็บแบบทดสอบรอกันเป็นวง (deadlock) แล้วบางคำขอได้ 500 (common/tests/test_row_locks.py)
    """
    overdue = attempts.filter(
        status=QuizAttempt.Status.IN_PROGRESS, due_at__isnull=False, due_at__lte=timezone.now()
    ).select_for_update(of=("self",))
    for attempt in overdue:
        finish_attempt(attempt, auto=True)


def my_attempts(student: User, quizzes: QuerySet[Quiz] | None = None) -> QuerySet[QuizAttempt]:
    attempts = QuizAttempt.objects.filter(student=student)
    return attempts if quizzes is None else attempts.filter(quiz__in=quizzes)


# ---------- รายการ / ก่อนเริ่ม ----------


def visible_quizzes(course: Course, student: User) -> QuerySet[Quiz]:
    """
    แบบทดสอบที่ผู้เรียนเห็น: เผยแพร่อยู่ หรือเคยทำแล้ว (ผู้สอนยกเลิกเผยแพร่ภายหลัง — ยังทำต่อ / ดูผลได้)
    + จำนวนข้อ / คะแนนเต็ม (สำหรับหน้าก่อนเริ่ม)
    """
    mine = Quiz.objects.filter(course=course, attempts__student=student)
    return with_summary(
        Quiz.objects.filter(course=course).filter(Q(is_published=True) | Q(pk__in=mine))
    )


def annotate_mine(quizzes: list[Quiz], student: User, course: Course) -> None:
    """
    เติมข้อมูลของผู้เรียนคนนี้ลงในแต่ละแบบทดสอบ (คำสั่ง SQL เดียว ไม่ถามทีละชุด):
    my_attempt_count, my_best_score (ครั้งที่ได้สูงสุด — block-5.md "ทำได้หลายครั้ง"),
    my_in_progress (id การทำที่ค้างอยู่ / None), my_state (กลุ่มในแท็บแบบทดสอบ)
    """
    rows = (
        my_attempts(student)
        .filter(quiz__in=[quiz.pk for quiz in quizzes])
        .values("quiz")
        .annotate(
            count=Count("id"),
            best=Max("score"),
            open_id=Max("id", filter=Q(status=QuizAttempt.Status.IN_PROGRESS)),
        )
    )
    by_quiz = {row["quiz"]: row for row in rows}
    now = timezone.now()
    for quiz in quizzes:
        row = by_quiz.get(quiz.pk, {})
        quiz.my_attempt_count = row.get("count", 0)
        quiz.my_best_score = row.get("best")
        quiz.my_in_progress = row.get("open_id")
        quiz.my_state = state_for(quiz, course, now)


def attempts_left(quiz: Quiz) -> int | None:
    """จำนวนครั้งที่ยังทำได้ ; None = ไม่จำกัด (ต้องเรียก annotate_mine ก่อน)"""
    if quiz.max_attempts is None:
        return None
    return max(quiz.max_attempts - quiz.my_attempt_count, 0)


def state_for(quiz: Quiz, course: Course, now: datetime) -> str:
    """กลุ่มของแบบทดสอบสำหรับผู้เรียนคนนี้ (เรียงตามลำดับความสำคัญ — กำลังทำมาก่อนเสมอ)"""
    if quiz.my_in_progress:
        return STATE_IN_PROGRESS
    if course.is_closed or not quiz.is_published:
        return STATE_CLOSED
    if quiz.available_from and now < quiz.available_from:
        return STATE_NOT_YET_OPEN
    if quiz.available_until and now >= quiz.available_until:
        return STATE_CLOSED
    if quiz.max_attempts is not None and quiz.my_attempt_count >= quiz.max_attempts:
        return STATE_DONE
    return STATE_AVAILABLE


# ---------- เริ่มทำ ----------


def start_attempt(course: Course, quiz: Quiz, student: User) -> tuple[QuizAttempt, bool]:
    """
    เริ่มทำ (ต้องล็อกแถวแบบทดสอบก่อน) → (การทำ, สร้างใหม่ไหม)
    มีการทำค้างอยู่ → คืนการทำเดิม (False) ; ไม่ผ่านเงื่อนไข → 409 พร้อมรหัสบอกเหตุ
    """
    close_overdue(my_attempts(student).filter(quiz=quiz))
    current = my_attempts(student).filter(quiz=quiz, status=QuizAttempt.Status.IN_PROGRESS).first()
    if current is not None:
        return current, False

    annotate_mine([quiz], student, course)
    state = quiz.my_state
    if state == STATE_NOT_YET_OPEN:
        raise conflict("quiz_not_open", "This quiz is not open yet.")
    if state == STATE_CLOSED:
        raise conflict("quiz_closed", "This quiz is closed.")
    if state == STATE_DONE:
        raise conflict("quiz_no_attempts_left", "No attempts left for this quiz.")
    questions = list(quiz.questions.prefetch_related("choices", "pairs").order_by("order", "id"))
    if not questions:
        # ผู้สอนลบคำถามจนหมดหลังเผยแพร่ (ทำได้ถ้ายังไม่มีใครทำ)
        raise conflict("quiz_empty", "This quiz has no questions.")

    now = timezone.now()
    return (
        QuizAttempt.objects.create(
            quiz=quiz,
            student=student,
            attempt_number=quiz.my_attempt_count + 1,
            started_at=now,
            due_at=due_time(quiz, now),
            layout=build_layout(quiz, questions),
        ),
        True,
    )


def due_time(quiz: Quiz, now: datetime) -> datetime | None:
    """เวลาที่ต้องส่ง = เร็วกว่าระหว่าง เริ่ม + เวลาทำ กับ เวลาปิด ; ไม่มีทั้งคู่ = None (ไม่มีกำหนด)"""
    limits = []
    if quiz.time_limit_minutes:
        limits.append(now + timedelta(minutes=quiz.time_limit_minutes))
    if quiz.available_until:
        limits.append(quiz.available_until)
    return min(limits) if limits else None


def build_layout(quiz: Quiz, questions: list[Question]) -> dict[str, Any]:
    """
    ลำดับที่ผู้เรียนเห็นในการทำครั้งนี้ (สุ่มครั้งเดียว):
    - questions: รหัสข้อ (สุ่มถ้าเปิด shuffle_questions)
    - choices: {รหัสข้อ: [รหัสตัวเลือก]} — ปรนัยสุ่มถ้าเปิด shuffle_choices ; ถูก/ผิด "ถูก" ก่อนเสมอ
    - right: {รหัสข้อ: [ข้อความฝั่งขวาไม่ซ้ำ]} — ข้อจับคู่สุ่มเสมอ (ขผ4) ; คำตอบซ้ำแสดงเป็นตัวเลือกเดียว
      (เก็บข้อความตัวแรกที่พบหลังตัดช่องว่าง) และไม่บอกว่าตัวไหนเป็นตัวหลอก
    """
    rng = random.SystemRandom()
    order = [question.pk for question in questions]
    if quiz.shuffle_questions:
        rng.shuffle(order)
    choices: dict[str, list[int]] = {}
    right: dict[str, list[str]] = {}
    for question in questions:
        key = str(question.pk)
        if question.question_type == Question.Type.MATCHING:
            options: dict[str, str] = {}
            for pair in question.pairs.all():
                options.setdefault(same_text(pair.right_text), pair.right_text.strip())
            right[key] = list(options.values())
            rng.shuffle(right[key])
        else:
            ids = [choice.pk for choice in question.choices.all()]
            if quiz.shuffle_choices and question.question_type == Question.Type.MCQ:
                rng.shuffle(ids)
            choices[key] = ids
    return {"questions": order, "choices": choices, "right": right}


# ---------- บันทึกคำตอบ ----------


def ensure_open(attempt: QuizAttempt) -> None:
    """
    การทำต้องยังกำลังทำ และยังไม่เลยเวลา
    - หมดเวลา (ระบบส่งให้แล้ว หรือเพิ่งเลยเวลา) → 409 quiz_time_over
    - ผู้เรียนส่งเองไปแล้ว → 409 quiz_attempt_submitted
    การปิดการทำที่หมดเวลาทำใน close_overdue() ใน transaction แยกก่อนเรียกฟังก์ชันนี้ (student_views.py)
    เพราะ error ที่โยนจากที่นี่ยกเลิก transaction ของตัวเอง — ถ้าปิดในนี้ การปิดจะถูกยกเลิกไปด้วย
    """
    overdue = attempt.due_at is not None and attempt.due_at <= timezone.now()
    if attempt.status == QuizAttempt.Status.AUTO_SUBMITTED or (
        attempt.status == QuizAttempt.Status.IN_PROGRESS and overdue
    ):
        raise conflict("quiz_time_over", "Time is over; the saved answers were submitted.")
    if attempt.status != QuizAttempt.Status.IN_PROGRESS:
        raise conflict("quiz_attempt_submitted", "This attempt has already been submitted.")


def save_answer(attempt: QuizAttempt, question: Question, response: dict | None) -> Answer | None:
    """
    บันทึก (เขียนทับ) คำตอบ 1 ข้อ — ต้องล็อกแถวการทำก่อน (กันสวนกับการส่ง)
    response ว่าง (None / {}) = ลบคำตอบของข้อนี้ ; รูปแบบผิด → {"response": ["invalid"]}
    - ปรนัย / ถูก-ผิด: {"choice": รหัสตัวเลือกของข้อนี้}
    - จับคู่: {"pairs": {"<รหัสคู่ปกติ>": "<ข้อความที่อยู่ในรายการฝั่งขวาของข้อนี้>"}} — ตอบบางคู่ได้
    """
    ensure_open(attempt)
    if str(question.pk) not in {str(qid) for qid in attempt.layout.get("questions", [])}:
        raise field_errors({"question": "does_not_exist"})
    if not response:
        Answer.objects.filter(attempt=attempt, question=question).delete()
        return None
    clean = clean_response(attempt, question, response)
    answer, _ = Answer.objects.update_or_create(
        attempt=attempt, question=question, defaults={"response": clean}
    )
    return answer


def clean_response(attempt: QuizAttempt, question: Question, response: Any) -> dict:
    """ตรวจรูปแบบคำตอบตามชนิดข้อ แล้วคืนฉบับที่จะเก็บ (เก็บเฉพาะช่องที่รู้จัก)"""
    invalid = field_errors({"response": "invalid"})
    if not isinstance(response, dict):
        raise invalid
    if question.question_type == Question.Type.MATCHING:
        pairs = response.get("pairs")
        if not isinstance(pairs, dict) or len(pairs) == 0:
            raise invalid
        valid_pairs = {
            str(pk)
            for pk in question.pairs.filter(is_distractor=False).values_list("pk", flat=True)
        }
        options = set(attempt.layout.get("right", {}).get(str(question.pk), []))
        if any(key not in valid_pairs or value not in options for key, value in pairs.items()):
            raise invalid
        return {"pairs": {str(key): value for key, value in pairs.items()}}
    choice = response.get("choice")
    if not isinstance(choice, int) or isinstance(choice, bool):
        raise invalid
    if not question.choices.filter(pk=choice).exists():
        raise invalid
    return {"choice": choice}


# ---------- ส่ง ----------


def submit_attempt(attempt: QuizAttempt) -> None:
    """
    ผู้เรียนกดส่ง (ต้องล็อกแถวการทำก่อน — กันสวนกับการบันทึกคำตอบ / การส่งจากอีกแท็บ)
    - ยังกำลังทำ + ยังไม่เลยเวลา → ส่งเอง (submitted)
    - ยังกำลังทำ แต่เลยเวลาแล้ว → หมดเวลาส่งให้ (auto_submitted, เวลาส่ง = due_at) — ไม่ใช่ error
      เพราะคำตอบที่บันทึกไว้ถูกส่งตามกติกาอยู่แล้ว ผู้เรียนได้ผลตามปกติ
    - ส่งไปแล้ว (ส่งซ้ำ / ส่งจากอีกแท็บ / เน็ตกระตุกแล้วกดซ้ำ) → ไม่ทำอะไร ผู้เรียกตอบผลเดิม
    ข้อที่ยังไม่ตอบได้ 0 (หน้าต่างยืนยันบอกจำนวนข้อที่ยังไม่ตอบก่อนแล้ว — wireframe "ยืนยันส่ง")
    """
    if attempt.status != QuizAttempt.Status.IN_PROGRESS:
        return
    now = timezone.now()
    overdue = attempt.due_at is not None and attempt.due_at <= now
    finish_attempt(attempt, auto=overdue, now=now)
