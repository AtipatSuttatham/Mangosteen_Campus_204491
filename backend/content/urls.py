"""
เส้นทางของ API เนื้อหารายวิชา (ขั้น 4.3) — ต่ออยู่ใต้ /api/v1/courses/ (config/urls.py)
รายละเอียด docs/api.md §10 ; คำอธิบายแต่ละที่อยู่อยู่ใน content/views.py
"""

from django.urls import path

from content.views import (
    ContentActionView,
    ContentCreateView,
    ContentDetailView,
    ContentFileReplaceView,
    ContentFileUploadView,
    ModuleActionView,
    ModuleDetailView,
    ModuleListView,
)

urlpatterns = [
    # ---------- หน่วยการเรียน ----------
    path("<course_id:pk>/modules/", ModuleListView.as_view(), name="course-modules"),
    path(
        "<course_id:pk>/modules/<int:module_id>/", ModuleDetailView.as_view(), name="module-detail"
    ),
    path(
        "<course_id:pk>/modules/<int:module_id>/publish/",
        ModuleActionView.as_view(action="publish"),
        name="module-publish",
    ),
    path(
        "<course_id:pk>/modules/<int:module_id>/unpublish/",
        ModuleActionView.as_view(action="unpublish"),
        name="module-unpublish",
    ),
    path(
        "<course_id:pk>/modules/<int:module_id>/move/",
        ModuleActionView.as_view(action="move"),
        name="module-move",
    ),
    # ---------- เพิ่มเนื้อหาในหน่วย ----------
    path(
        "<course_id:pk>/modules/<int:module_id>/contents/text/",
        ContentCreateView.as_view(kind="text"),
        name="content-create-text",
    ),
    path(
        "<course_id:pk>/modules/<int:module_id>/contents/link/",
        ContentCreateView.as_view(kind="link"),
        name="content-create-link",
    ),
    path(
        "<course_id:pk>/modules/<int:module_id>/contents/file/",
        ContentFileUploadView.as_view(),
        name="content-create-file",
    ),
    # ---------- เนื้อหา 1 ชิ้น ----------
    path(
        "<course_id:pk>/contents/<int:content_id>/",
        ContentDetailView.as_view(),
        name="content-detail",
    ),
    path(
        "<course_id:pk>/contents/<int:content_id>/file/",
        ContentFileReplaceView.as_view(),
        name="content-replace-file",
    ),
    path(
        "<course_id:pk>/contents/<int:content_id>/publish/",
        ContentActionView.as_view(action="publish"),
        name="content-publish",
    ),
    path(
        "<course_id:pk>/contents/<int:content_id>/unpublish/",
        ContentActionView.as_view(action="unpublish"),
        name="content-unpublish",
    ),
    path(
        "<course_id:pk>/contents/<int:content_id>/move/",
        ContentActionView.as_view(action="move"),
        name="content-move",
    ),
]
