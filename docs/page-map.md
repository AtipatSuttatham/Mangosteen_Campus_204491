# แผนที่หน้าเว็บ — แก้หน้านี้ต้องแก้ไฟล์ไหน

ไฟล์นี้ตอบคำถาม **"ถ้าจะแก้หน้า X ต้องเปิดไฟล์ไหน"** สำหรับคนที่ดูแลโค้ดต่อ (งห1 — ผู้ใช้เลือก 2026-12-25)
- **`PROJECT_STRUCTURE.md`** เรียงตามโฟลเดอร์และบอกว่า "ไฟล์นี้ทำอะไร"
- **ไฟล์นี้** เรียงตามหน้าเว็บ ให้ระดับ**โฟลเดอร์และไฟล์หลัก** (ไม่ไล่ทุกไฟล์) ส่วนรายละเอียดรายไฟล์ให้ดูใน `PROJECT_STRUCTURE.md`

> **ไฟล์นี้มี test กันข้อมูลเก่า** — `frontend/src/pageMap.test.ts` เทียบคอลัมน์ "ที่อยู่" ของทุกตารางด้านล่างกับหน้าใน `frontend/src/router.tsx`
> - เพิ่มหน้าแล้วลืมเพิ่มแถว หรือลบ / เปลี่ยนที่อยู่หน้าแล้วลืมแก้แถว → test แดงและบอกว่าที่อยู่ไหนขาด / เกิน
> - **กติกาของตาราง:** คอลัมน์แรกเขียนที่อยู่ในเครื่องหมาย `` ` `` ให้ตรงกับ router ทุกตัวอักษร (เช่น `` `/courses/:courseId` ``) ; 1 ที่อยู่ = 1 แถว
> - อัปเดตไฟล์นี้ใน PR เดียวกับที่เพิ่ม / ย้ายหน้า (เหมือน `PROJECT_STRUCTURE.md`)

**อ่านตารางอย่างไร**
- **หน้า (บทบาท)** — ที่อยู่เดียวกันอาจเป็นคนละหน้าตามบทบาท (สลับใน `frontend/src/pages/courses/CourseRoutes.tsx`)
- **ไฟล์หน้าเว็บ** — นับจาก `frontend/src/` ; ไฟล์แรกคือตัวหน้า ที่เหลือคือชิ้นส่วนสำคัญ
- **API → backend** — ไฟล์ใน `frontend/src/api/` ที่หน้าเรียก → app และไฟล์ view ใน `backend/` (ชั้นถัดไปของ backend: `access.py` สิทธิ์ → `services.py` กติกา → `models.py` — ดู [`architecture.md`](architecture.md))
- **ข้อความ** — หมวดใน `frontend/src/i18n/locales/th.ts`

---

## 1. ส่วนที่ใช้ร่วมกันทุกหน้า

ข้อความบนจอ, สี / ฟอนต์, ชิ้นส่วนหน้าจอกลาง, เมนู, การเรียก API / error, วันที่, แคช และ**ไฟล์ที่ต้องแก้คู่กันระหว่างหน้าเว็บกับ backend**
อยู่ในตาราง [`architecture.md` §7 "ถ้าจะแก้เรื่องนี้ ต้องไปที่ไหน"](architecture.md#7-ถ้าจะแก้เรื่องนี้-ต้องไปที่ไหน) ที่เดียว (ไม่เขียนซ้ำที่นี่)
— แก้ส่วนเหล่านี้แล้วมีผลหลายหน้าพร้อมกัน ตรวจหน้าที่ใช้ให้ครบก่อน

---

## 2. เข้าสู่ระบบ / หน้าแรก / ข้อมูลส่วนตัว

| ที่อยู่ | หน้า (บทบาท) | ไฟล์หน้าเว็บ | API → backend | ข้อความ |
|---|---|---|---|---|
| `/login` | หน้าเข้าสู่ระบบ (ยังไม่เข้าสู่ระบบ) | `pages/LoginPage.tsx` | `api/auth.ts` → `accounts/views.py` (+ `login_lockout.py` ตัวนับผิดรหัส) | `login`, `auth` |
| `/` | หน้าแรก (ทุกบทบาท — ชั่วคราวจนถึงก้อน 10) | `pages/HomePage.tsx` | — (ไม่เรียก API) | `home` |
| `/profile` | ข้อมูลส่วนตัว UC-02 (ทุกบทบาท) | `pages/profile/` — `ProfilePage.tsx`, `ProfileInfoForm.tsx`, `PasswordForm.tsx`, `avatarFile.ts` | `api/auth.ts` → `accounts/views.py` (+ `avatars.py` รูปประจำตัว, `login_lockout.py` ตัวนับรหัสเดิมผิด) | `profile` |

## 3. ผู้ดูแลระบบ — บัญชีผู้ใช้

| ที่อยู่ | หน้า (บทบาท) | ไฟล์หน้าเว็บ | API → backend | ข้อความ |
|---|---|---|---|---|
| `/users` | จัดการบัญชีผู้ใช้ (ผู้ดูแลระบบ) | `pages/admin/users/` — `UsersPage.tsx`, `UsersTable.tsx` / `UsersCards.tsx`, หน้าต่าง `*Dialog.tsx`, `userForm.ts` | `api/adminUsers.ts` → `accounts/manage_views.py` (+ `user_deletion.py`, `passwords.py`) | `adminUsers`, `userForm` |
| `/users/import` | นำเข้าผู้ใช้จาก CSV 3 ขั้น (ผู้ดูแลระบบ) | `pages/admin/users/import/` — `CsvImportPage.tsx`, `UploadStep.tsx`, `ReviewStep.tsx`, `DoneStep.tsx` | `api/adminUsers.ts` → `accounts/manage_views.py` + `csv_import.py` | `csvImport` |

## 4. รายวิชา

| ที่อยู่ | หน้า (บทบาท) | ไฟล์หน้าเว็บ | API → backend | ข้อความ |
|---|---|---|---|---|
| `/courses` | ผู้สอน = รายวิชาของฉัน ; ผู้เรียน = รายวิชาของฉัน + เข้าร่วมด้วยรหัส ; ผู้ดูแลระบบ = จัดการรายวิชา | `pages/courses/` — `TeacherCoursesPage.tsx` + `CreateCourseDialog.tsx` ; `StudentCoursesPage.tsx` + `JoinCourseSection.tsx` ; `AdminCoursesPage.tsx` + `AdminCourseList.tsx` | `api/courses.ts` → `academics/views.py` (ผู้ดูแลระบบ `academics/admin_urls.py`) ; เข้าร่วมด้วยรหัส → `enrollment/views.py` | `courses`, `studentCourses`, `adminCourses`, `courseForm` |
| `/courses/:courseId` | ผู้สอน / ผู้ดูแลระบบ = หน้ารายวิชา แท็บเนื้อหา ; ผู้เรียน = หน้ารายวิชา แท็บบทเรียน | ผู้สอน: `pages/courses/CoursePage.tsx` + `CourseHeader.tsx` + `content/` (`ContentTab.tsx`, `ModuleCard.tsx`, `UploadFilesDialog.tsx`, `useUploadQueue.ts`) ; ผู้เรียน: `StudentCoursePage.tsx` + `StudentCourseHeader.tsx` + `lesson/` (`LessonModules.tsx`, `ContentView.tsx`) ; แถวแบบทดสอบ / งานท้ายบทใช้ร่วมกับแท็บของตัวเอง (`StudentQuizRow.tsx`, `StudentAssignmentRow.tsx`) | `api/content.ts` → `content/views.py` (+ `uploads.py`, `file_types.py`) ; หัวรายวิชา `api/courses.ts` → `academics/views.py` | `coursePage`, `content`, `lesson`, `studentCourses` |
| `/courses/:courseId/quizzes` | ผู้สอน / ผู้ดูแลระบบ = แท็บแบบทดสอบ ; ผู้เรียน = แท็บแบบทดสอบของผู้เรียน | ผู้สอน: `pages/courses/quizzes/QuizzesTab.tsx` + `CreateQuizDialog.tsx` ; ผู้เรียน: `studentQuizzes/StudentQuizzesTab.tsx` | `api/quizzes.ts` → `assessments/views.py` ; ผู้เรียน `api/studentQuizzes.ts` → `assessments/student_views.py` | `quizzes`, `studentQuizzes` |
| `/courses/:courseId/assignments` | ผู้สอน / ผู้ดูแลระบบ = แท็บงาน ; ผู้เรียน = แท็บงานของผู้เรียน | ผู้สอน: `pages/courses/assignments/AssignmentsTab.tsx` + `AssignmentRow.tsx` ; ผู้เรียน: `studentAssignments/StudentAssignmentsTab.tsx` | `api/assignments.ts` → `assignments/views.py` ; ผู้เรียน `api/studentAssignments.ts` → `assignments/student_views.py` | `assignments`, `studentAssignments` |
| `/courses/:courseId/students` | แท็บผู้เรียน (ผู้สอน / ผู้ดูแลระบบ) | `pages/courses/StudentsTab.tsx` + `AddStudentsDialog.tsx` (`AddBySearch.tsx` / `AddByList.tsx` / `ReviewList.tsx` / `AddReport.tsx`) | `api/enrollments.ts` → `enrollment/views.py` | `roster`, `addStudents` |
| `/courses/:courseId/settings` | แท็บตั้งค่า (ผู้สอน / ผู้ดูแลระบบ) | `pages/courses/SettingsTab.tsx` + `settings/` (ส่วนละไฟล์ `*Section.tsx`, `useSettingsActions.ts`) | `api/courses.ts` → `academics/views.py` (+ `join_codes.py`, `course_ids.py`) | `courseSettings`, `courseForm` |

## 5. แบบทดสอบ

| ที่อยู่ | หน้า (บทบาท) | ไฟล์หน้าเว็บ | API → backend | ข้อความ |
|---|---|---|---|---|
| `/courses/:courseId/quizzes/:quizId` | ผู้สอน / ผู้ดูแลระบบ = พาไปแท็บคำถาม ; ผู้เรียน = หน้าก่อนเริ่มทำ + ประวัติการทำ | ผู้สอน: `pages/courses/quizzes/QuizPage.tsx` + `useQuizPage.ts` ; ผู้เรียน: `studentQuizzes/StudentQuizPage.tsx` + `AttemptHistory.tsx` + `QuizResultScreen.tsx` (ผลรายข้อ `ResultQuestion.tsx`) | `api/quizzes.ts` → `assessments/views.py` ; ผู้เรียน `api/studentQuizzes.ts` → `assessments/student_views.py` (+ `attempt_services.py`) | `quizzes`, `studentQuizzes`, `result` |
| `/courses/:courseId/quizzes/:quizId/questions` | แท็บคำถาม (ผู้สอน / ผู้ดูแลระบบ) | `pages/courses/quizzes/QuizQuestionsTab.tsx` + `QuestionList.tsx` + `QuestionEditor.tsx` (`MatchingPairs.tsx`, `QuestionMediaSection.tsx`, `questionForm.ts`) | `api/quizzes.ts` → `assessments/question_views.py` (+ `question_services.py`, `uploads.py`) | `quizzes` |
| `/courses/:courseId/quizzes/:quizId/settings` | แท็บตั้งค่าแบบทดสอบ (ผู้สอน / ผู้ดูแลระบบ) | `pages/courses/quizzes/QuizSettingsTab.tsx` + `quizSettingsForm.ts` | `api/quizzes.ts` → `assessments/views.py` (+ `services.py`) | `quizzes` |
| `/courses/:courseId/quizzes/:quizId/results` | แท็บผลการทำ + ตรวจข้อเขียน (ผู้สอน / ผู้ดูแลระบบ) | `pages/courses/quizResults/ResultsTab.tsx` + `ResultsTable.tsx` + `ResultsStats.tsx` | `api/quizResults.ts` → `assessments/result_views.py` (+ `result_services.py`) | `quizResults` |
| `/courses/:courseId/quizzes/:quizId/results/:studentId` | หน้า "ดู" การทำของผู้เรียน 1 คน + เฉลย (ผู้สอน / ผู้ดูแลระบบ) | `pages/courses/quizResults/AttemptViewPage.tsx` + `AttemptPicker.tsx` + `AnswerRow.tsx` | `api/quizResults.ts` → `assessments/result_views.py` | `quizResults` |
| `/courses/:courseId/quizzes/:quizId/attempts/:attemptId` | หน้าทำแบบทดสอบจับเวลา (ผู้เรียน — ไม่มีเมนูด้านข้าง) | `pages/courses/studentQuizzes/QuizTakePage.tsx` + `TakeQuestion.tsx` + `QuestionNav.tsx` + `TakeDialogs.tsx` (`useQuizClock.ts`, `useAnswerSaver.ts`) | `api/studentQuizzes.ts` → `assessments/student_views.py` (+ `attempt_services.py` เวลา / ส่ง, `grading.py` ตรวจคะแนน) | `take` |

## 6. งาน / ส่งงาน / ตรวจให้คะแนน

| ที่อยู่ | หน้า (บทบาท) | ไฟล์หน้าเว็บ | API → backend | ข้อความ |
|---|---|---|---|---|
| `/courses/:courseId/assignments/new` | สร้างงาน (ผู้สอน) | `pages/courses/assignments/NewAssignmentPage.tsx` + `AssignmentForm.tsx` (`AttachmentsField.tsx`, `LatePolicyField.tsx`, `useAssignmentForm.ts`, `saveAssignment.ts`) | `api/assignments.ts` → `assignments/views.py` (+ `services.py`, `uploads.py`) | `assignments` |
| `/courses/:courseId/assignments/:assignmentId` | ผู้สอน / ผู้ดูแลระบบ = หน้างาน แท็บโจทย์และการตั้งค่า ; ผู้เรียน = หน้าส่งงาน | ผู้สอน: `pages/courses/assignments/AssignmentPage.tsx` + `AssignmentPageShell.tsx` + `AssignmentSettingsTab.tsx` (`PastDueDialog.tsx`) ; ผู้เรียน: `studentAssignments/StudentAssignmentPage.tsx` + `SubmissionForm.tsx` + `useSubmission.ts` + `SubmittedWork.tsx` + `LateSubmitDialog.tsx` | `api/assignments.ts` → `assignments/views.py` ; ผู้เรียน `api/studentAssignments.ts` → `assignments/student_views.py` (+ `student_services.py`) | `assignments`, `studentAssignments` |
| `/courses/:courseId/assignments/:assignmentId/submissions/:studentId?` | แท็บงานที่ส่ง — รายชื่อ / ตรวจให้คะแนน 1 คน (ผู้สอน / ผู้ดูแลระบบ) | `pages/courses/grading/SubmissionsTab.tsx` + `RosterList.tsx` + `GradingPanel.tsx` + `FileViewer.tsx` + `ScoreDock.tsx` (`useGradeForm.ts`) | `api/grading.ts` → `assignments/grading_views.py` (+ `grading_services.py`) | `grading` |

## 7. หน้าสำหรับนักพัฒนา (เฉพาะ `pnpm dev` — ไม่อยู่ในเว็บที่ deploy)

| ที่อยู่ | หน้า (บทบาท) | ไฟล์หน้าเว็บ | API → backend | ข้อความ |
|---|---|---|---|---|
| `/dev/components` | ตัวอย่างคอมโพเนนต์พื้นฐาน (ใครก็เปิดได้) | `dev/ComponentGallery.tsx` — เพิ่มตัวอย่างทุกครั้งที่เพิ่ม / แก้ `components/ui/` | — | `devGallery` |
| `/dev/health` | ทดสอบการต่อ backend | `dev/HealthPage.tsx` | `api/health.ts` → `common/views.py` (`/api/health/`) | `health` |
