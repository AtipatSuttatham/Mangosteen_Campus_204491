"""
เส้นทางของ API แบบทดสอบ (ขั้น 5.3) — ต่ออยู่ใต้ /api/v1/courses/ (config/urls.py)
รายละเอียด docs/api.md §11 ; คำอธิบายแต่ละที่อยู่อยู่ใน assessments/views.py
(แบบทดสอบ), assessments/question_views.py (คำถาม / สื่อ),
assessments/result_views.py (ผลการทำ — ขั้น 5.7 ข) และ assessments/student_views.py (ผู้เรียน)
"""

from django.urls import path

from assessments.question_views import (
    MediaCreateView,
    MediaDetailView,
    MediaMoveView,
    QuestionCreateView,
    QuestionDetailView,
    QuestionMoveView,
)
from assessments.result_views import QuizResultsView, StudentResultView
from assessments.student_views import AnswerView, AttemptDetailView, AttemptStartView, SubmitView
from assessments.views import QuizActionView, QuizDetailView, QuizListView

urlpatterns = [
    path("<course_id:pk>/quizzes/", QuizListView.as_view(), name="course-quizzes"),
    path("<course_id:pk>/quizzes/<int:quiz_id>/", QuizDetailView.as_view(), name="quiz-detail"),
    path(
        "<course_id:pk>/quizzes/<int:quiz_id>/publish/",
        QuizActionView.as_view(action="publish"),
        name="quiz-publish",
    ),
    path(
        "<course_id:pk>/quizzes/<int:quiz_id>/unpublish/",
        QuizActionView.as_view(action="unpublish"),
        name="quiz-unpublish",
    ),
    # ---------- คำถาม (ขั้น 5.3 ข) ----------
    path(
        "<course_id:pk>/quizzes/<int:quiz_id>/questions/",
        QuestionCreateView.as_view(),
        name="question-create",
    ),
    path(
        "<course_id:pk>/questions/<int:question_id>/",
        QuestionDetailView.as_view(),
        name="question-detail",
    ),
    path(
        "<course_id:pk>/questions/<int:question_id>/move/",
        QuestionMoveView.as_view(),
        name="question-move",
    ),
    # ---------- สื่อประกอบโจทย์ ----------
    path(
        "<course_id:pk>/questions/<int:question_id>/media/",
        MediaCreateView.as_view(),
        name="question-media-create",
    ),
    path("<course_id:pk>/media/<int:media_id>/", MediaDetailView.as_view(), name="media-detail"),
    path("<course_id:pk>/media/<int:media_id>/move/", MediaMoveView.as_view(), name="media-move"),
    # ---------- ผู้สอน: ผลการทำ (ขั้น 5.7 ข) ----------
    path(
        "<course_id:pk>/quizzes/<int:quiz_id>/results/",
        QuizResultsView.as_view(),
        name="quiz-results",
    ),
    path(
        "<course_id:pk>/quizzes/<int:quiz_id>/results/<user_id:student_id>/",
        StudentResultView.as_view(),
        name="quiz-student-result",
    ),
    # ---------- ผู้เรียน: การทำแบบทดสอบ (ขั้น 5.4) ----------
    path(
        "<course_id:pk>/quizzes/<int:quiz_id>/attempts/",
        AttemptStartView.as_view(),
        name="attempt-start",
    ),
    path(
        "<course_id:pk>/attempts/<int:attempt_id>/",
        AttemptDetailView.as_view(),
        name="attempt-detail",
    ),
    path(
        "<course_id:pk>/attempts/<int:attempt_id>/submit/",
        SubmitView.as_view(),
        name="attempt-submit",
    ),
    path(
        "<course_id:pk>/attempts/<int:attempt_id>/answers/<int:question_id>/",
        AnswerView.as_view(),
        name="attempt-answer",
    ),
]
