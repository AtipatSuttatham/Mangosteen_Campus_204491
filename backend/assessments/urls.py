"""
เส้นทางของ API แบบทดสอบ (ขั้น 5.3) — ต่ออยู่ใต้ /api/v1/courses/ (config/urls.py)
รายละเอียด docs/api.md §11 ; คำอธิบายแต่ละที่อยู่อยู่ใน assessments/views.py
"""

from django.urls import path

from assessments.views import QuizActionView, QuizDetailView, QuizListView

urlpatterns = [
    path("<int:pk>/quizzes/", QuizListView.as_view(), name="course-quizzes"),
    path("<int:pk>/quizzes/<int:quiz_id>/", QuizDetailView.as_view(), name="quiz-detail"),
    path(
        "<int:pk>/quizzes/<int:quiz_id>/publish/",
        QuizActionView.as_view(action="publish"),
        name="quiz-publish",
    ),
    path(
        "<int:pk>/quizzes/<int:quiz_id>/unpublish/",
        QuizActionView.as_view(action="unpublish"),
        name="quiz-unpublish",
    ),
]
