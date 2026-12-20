"""
test ขั้น 5.9 ก — ล็อกอีเมล / รหัสหลังเจ้าของบัญชีเข้าสู่ระบบ (คร2) และลบบัญชีถาวร (คห1)

กติกาที่ตรวจ (docs/decisions/block-2.md แถวขั้น 5.9 ก):
  - อีเมล / รหัสแก้ได้จนกว่าเจ้าของบัญชีจะเข้าสู่ระบบครั้งแรก จากนั้นแก้ไม่ได้ (ช่องอื่นยังแก้ได้)
  - ลบถาวรได้เฉพาะบัญชีที่ยังไม่มีข้อมูลผูก ; มีข้อมูลผูก → 409 user_has_data ; ลบตัวเองไม่ได้
  - ลบแล้วจดประวัติ action=delete พร้อมข้อมูลของบัญชี (ไม่มีรหัสผ่าน) และลบรูปประจำตัวหลังบันทึกสำเร็จ
"""

from pathlib import Path

import pytest
from django.core.files.base import ContentFile
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken

from academics.models import Course
from accounts.models import User
from accounts.tests.ids import id_for
from accounts.tokens import issue_refresh_token
from accounts.user_deletion import linked_data_relations
from audit.models import AuditAction, AuditLog
from audit.services import log_action
from enrollment.models import Enrollment

pytestmark = pytest.mark.django_db

USERS_URL = "/api/v1/admin/users/"
PASSWORD = "a-strong-pass-123"


def detail_url(user: User) -> str:
    return f"{USERS_URL}{user.pk}/"


def make_user(email: str, role: str = User.Role.STUDENT, **extra) -> User:
    """บัญชีทดลอง (ข้อมูลสมมติ)"""
    extra.setdefault("first_name", "ทดลอง")
    extra.setdefault("last_name", "ระบบ")
    extra.setdefault("student_or_staff_id", id_for(email))
    return User.objects.create_user(email=email, password=PASSWORD, role=role, **extra)


def client_for(user: User) -> APIClient:
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_refresh_token(user).access_token}")
    return client


def make_course(teacher: User) -> Course:
    return Course.objects.create(
        academic_year=2569, semester=1, code="204111", name="Python พื้นฐาน", teacher=teacher
    )


@pytest.fixture
def admin() -> User:
    return make_user("admin@example.com", User.Role.ADMIN)


@pytest.fixture
def admin_client(admin: User) -> APIClient:
    return client_for(admin)


@pytest.fixture
def student() -> User:
    """บัญชีที่ยังไม่เคยเข้าสู่ระบบ และยังไม่มีข้อมูลผูก"""
    return make_user("somchai@example.com", student_or_staff_id="690000001")


@pytest.fixture
def media_in_tmp(settings, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


# --- ล็อกอีเมล / รหัส (คร2) ---


class TestIdentityLock:
    def test_unlocked_before_first_login(self, admin_client: APIClient, student: User) -> None:
        """ยังไม่เคยเข้าสู่ระบบ → แก้อีเมลและรหัสได้ (แก้คำผิดตอนสร้างบัญชี)"""
        assert admin_client.get(detail_url(student)).data["identity_locked"] is False

        response = admin_client.patch(
            detail_url(student),
            {"email": "somchai.j@example.com", "student_or_staff_id": "690000009"},
            format="json",
        )

        assert response.status_code == 200
        # รหัสเป็น PK → หาบัญชีด้วยรหัสใหม่ (รหัสเดิมไม่มีแล้ว)
        assert User.objects.get(pk="690000009").email == "somchai.j@example.com"
        assert not User.objects.filter(pk="690000001").exists()

    def test_real_login_locks_identity(self, admin_client: APIClient, student: User) -> None:
        """เข้าสู่ระบบผ่านหน้า login จริง → ล็อก (ใช้ last_login ที่ระบบตั้งตอนเข้าสู่ระบบ)"""
        login = APIClient().post(
            "/api/v1/auth/login/",
            {"identifier": student.email, "password": PASSWORD},
            format="json",
        )
        assert login.status_code == 200

        assert admin_client.get(detail_url(student)).data["identity_locked"] is True

    @pytest.mark.parametrize(
        ("field", "value", "code"),
        [
            ("email", "other@example.com", "locked"),
            ("student_or_staff_id", "690000009", "locked"),
            # ลบรหัสทิ้งไม่ได้อยู่แล้วทุกบัญชี (ขั้น PK.1) จึงได้ blank ก่อนถึงการตรวจล็อก
            ("student_or_staff_id", "", "blank"),
        ],
    )
    def test_locked_fields_cannot_change(
        self, admin_client: APIClient, student: User, field: str, value: str, code: str
    ) -> None:
        """เคยเข้าสู่ระบบแล้ว → แก้อีเมล / รหัสไม่ได้ (error ใต้ช่องนั้น) ไม่มีอะไรเปลี่ยน"""
        User.objects.filter(pk=student.pk).update(last_login=timezone.now())

        response = admin_client.patch(detail_url(student), {field: value}, format="json")

        assert response.status_code == 400
        assert response.data["code"] == "validation_error"
        assert response.data["fields"][field] == [code]
        student.refresh_from_db()
        assert (student.email, student.student_or_staff_id) == ("somchai@example.com", "690000001")

    def test_same_value_and_other_fields_still_save(
        self, admin_client: APIClient, student: User
    ) -> None:
        """ล็อกเฉพาะอีเมล / รหัส: ส่งค่าเดิม (ต่างแค่ตัวพิมพ์) ไม่ถือว่าแก้ ; ชื่อ / บทบาทยังแก้ได้"""
        User.objects.filter(pk=student.pk).update(last_login=timezone.now())

        response = admin_client.patch(
            detail_url(student),
            {"email": "SomChai@Example.com", "first_name": "สมชัย", "role": "teacher"},
            format="json",
        )

        assert response.status_code == 200
        student.refresh_from_db()
        assert (student.first_name, student.role) == ("สมชัย", "teacher")


# --- ลบบัญชีถาวร (คห1) ---


class TestDelete:
    def test_deletes_unused_account_and_logs_snapshot(
        self, admin_client: APIClient, admin: User, student: User
    ) -> None:
        """บัญชีไม่มีข้อมูลผูก → 204 ลบจริง ; ประวัติจดว่าลบบัญชีของใคร (ไม่มีรหัสผ่าน) ; บัตรเข้าสู่ระบบหายด้วย"""
        issue_refresh_token(student)
        student_id = student.pk
        assert admin_client.get(detail_url(student)).data["has_linked_data"] is False

        response = admin_client.delete(detail_url(student))

        assert response.status_code == 204
        assert not User.objects.filter(pk=student_id).exists()
        assert not OutstandingToken.objects.filter(user_id=student_id).exists()
        log = AuditLog.objects.get(action=AuditAction.DELETE)
        assert log.actor == admin
        assert log.object_id == str(student_id)
        assert log.changes["email"] == ["somchai@example.com", None]
        assert log.changes["student_or_staff_id"] == ["690000001", None]
        assert "password" not in log.changes

    def test_cannot_delete_self(self, admin_client: APIClient, admin: User) -> None:
        response = admin_client.delete(detail_url(admin))

        assert response.status_code == 403
        assert response.data["code"] == "cannot_modify_self"
        assert User.objects.filter(pk=admin.pk).exists()

    def test_unknown_user_is_404(self, admin_client: APIClient) -> None:
        assert admin_client.delete(f"{USERS_URL}999999/").status_code == 404

    def test_non_admin_cannot_delete(self, student: User) -> None:
        teacher = make_user("teacher@example.com", User.Role.TEACHER)
        assert client_for(teacher).delete(detail_url(student)).status_code == 403
        assert User.objects.filter(pk=student.pk).exists()

    @pytest.mark.parametrize(
        "link", ["teacher", "enrolled", "dropped", "audit_actor", "created_user"]
    )
    def test_account_with_linked_data_is_409(
        self, admin_client: APIClient, admin: User, student: User, link: str
    ) -> None:
        """มีข้อมูลผูกแบบใดก็ตาม → 409 user_has_data บัญชียังอยู่ และไม่จดประวัติการลบ"""
        if link == "teacher":
            make_course(student)
        elif link in ("enrolled", "dropped"):
            enrollment = Enrollment.objects.create(
                course=make_course(make_user("t@example.com", User.Role.TEACHER)), student=student
            )
            if link == "dropped":
                # ถูกถอนแล้วก็ยังนับ — ประวัติการลงทะเบียนเป็นข้อมูลของวิชา
                enrollment.status = Enrollment.Status.DROPPED
                enrollment.dropped_at = timezone.now()
                enrollment.save()
        elif link == "audit_actor":
            log_action(actor=student, action=AuditAction.UPDATE, target=student)
        else:
            make_user("new@example.com", created_by=student)

        assert admin_client.get(detail_url(student)).data["has_linked_data"] is True
        response = admin_client.delete(detail_url(student))

        assert response.status_code == 409
        assert response.data["code"] == "user_has_data"
        assert User.objects.filter(pk=student.pk).exists()
        assert not AuditLog.objects.filter(action=AuditAction.DELETE).exists()

    def test_list_marks_linked_data_per_user(self, admin_client: APIClient, student: User) -> None:
        """หน้ารายชื่อบอก has_linked_data ทุกคน (หน้าแก้ไขใช้ตัดสินว่าแสดงปุ่มลบไหม)"""
        teacher = make_user("teacher@example.com", User.Role.TEACHER)
        make_course(teacher)

        rows = {
            row["email"]: row["has_linked_data"]
            for row in admin_client.get(USERS_URL).data["results"]
        }

        assert rows["somchai@example.com"] is False
        assert rows["teacher@example.com"] is True

    def test_new_tables_count_automatically(self) -> None:
        """ตารางที่อ้างถึง User ถูกนับอัตโนมัติ — กันลืมเมื่อก้อนถัดไปเพิ่มตาราง (เช่น งานที่ส่ง)"""
        labels = {relation.related_model._meta.label for relation in linked_data_relations()}

        assert {
            "academics.Course",
            "enrollment.Enrollment",
            "assessments.QuizAttempt",
            "audit.AuditLog",
        } <= labels
        assert "token_blacklist.OutstandingToken" not in labels

    def test_avatar_file_removed_after_commit(
        self,
        admin_client: APIClient,
        student: User,
        media_in_tmp: Path,
        django_capture_on_commit_callbacks,
    ) -> None:
        """ลบบัญชี → ลบไฟล์รูปประจำตัวด้วย แต่หลังบันทึกสำเร็จเท่านั้น"""
        student.avatar_url.save("face.webp", ContentFile(b"fake-image"), save=True)
        saved = media_in_tmp / student.avatar_url.name
        assert saved.exists()

        with django_capture_on_commit_callbacks(execute=True):
            response = admin_client.delete(detail_url(student))

        assert response.status_code == 204
        assert not saved.exists()
