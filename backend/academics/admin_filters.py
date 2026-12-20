"""
ตัวกรอง "ปีการศึกษา" / "ภาคเรียน" ของหน้า /admin/ (ขั้น PK.3)

ปี / ภาคเป็นส่วนหนึ่งของ course_id ไม่ใช่ช่องในตาราง จึงใส่ชื่อช่องใน list_filter ตรง ๆ ไม่ได้ ต้องเขียนตัวกรองเอง
- หน้า Course ใช้ CourseYearFilter / CourseSemesterFilter
- หน้าของตารางที่มี FK ชื่อ course (Enrollment, Module) ใช้ตัวที่ชื่อขึ้นต้นด้วย Related
"""

from django.contrib import admin

from academics.course_ids import SEMESTER, YEAR
from academics.models import Course


class CourseYearFilter(admin.SimpleListFilter):
    """กรองตามปีการศึกษา — ตัวเลือก = ปีที่มีรายวิชาอยู่จริง ปีล่าสุดก่อน"""

    title = "academic_year"
    parameter_name = "academic_year"
    # เส้นทางจากตารางของหน้านั้นไปถึง course_id
    course_path = "course_id"

    def lookups(self, request, model_admin):
        years = Course.objects.annotate(part=YEAR).order_by("-part")
        return [(year, year) for year in years.values_list("part", flat=True).distinct()]

    def queryset(self, request, queryset):
        if not self.value():
            return queryset
        return queryset.filter(**{f"{self.course_path}__endswith": f"-{self.value()}"})


class CourseSemesterFilter(admin.SimpleListFilter):
    """กรองตามภาคเรียน 1 / 2 / 3"""

    title = "semester"
    parameter_name = "semester"
    course_path = "course_id"

    def lookups(self, request, model_admin):
        semesters = Course.objects.annotate(part=SEMESTER).order_by("part")
        return [(part, part) for part in semesters.values_list("part", flat=True).distinct()]

    def queryset(self, request, queryset):
        if not self.value():
            return queryset
        # "-1-" ตรงกับส่วนภาคเท่านั้น : รหัสวิชามี "-" ไม่ได้ และส่วนปีไม่มี "-" ปิดท้าย
        return queryset.filter(**{f"{self.course_path}__contains": f"-{self.value()}-"})


class RelatedCourseYearFilter(CourseYearFilter):
    course_path = "course__course_id"


class RelatedCourseSemesterFilter(CourseSemesterFilter):
    course_path = "course__course_id"
