"""
เส้นทางของ API งานที่มอบหมาย (ขั้น 6.3) — ต่ออยู่ใต้ /api/v1/courses/ (config/urls.py)
รายละเอียด docs/api.md §13 ; คำอธิบายแต่ละที่อยู่อยู่ใน assignments/views.py
"""

from django.urls import path

from assignments.views import (
    AssignmentActionView,
    AssignmentDetailView,
    AssignmentListView,
    AttachmentCreateView,
    AttachmentDetailView,
)

urlpatterns = [
    path("<course_id:pk>/assignments/", AssignmentListView.as_view(), name="course-assignments"),
    path(
        "<course_id:pk>/assignments/<int:assignment_id>/",
        AssignmentDetailView.as_view(),
        name="assignment-detail",
    ),
    path(
        "<course_id:pk>/assignments/<int:assignment_id>/publish/",
        AssignmentActionView.as_view(action="publish"),
        name="assignment-publish",
    ),
    path(
        "<course_id:pk>/assignments/<int:assignment_id>/unpublish/",
        AssignmentActionView.as_view(action="unpublish"),
        name="assignment-unpublish",
    ),
    # ---------- ไฟล์ประกอบโจทย์ ----------
    path(
        "<course_id:pk>/assignments/<int:assignment_id>/attachments/",
        AttachmentCreateView.as_view(),
        name="assignment-attachment-create",
    ),
    path(
        "<course_id:pk>/assignment-attachments/<int:attachment_id>/",
        AttachmentDetailView.as_view(),
        name="assignment-attachment-detail",
    ),
]
