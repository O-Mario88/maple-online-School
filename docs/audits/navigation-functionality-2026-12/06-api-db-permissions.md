# 06 · API, database and permissions (§10–§12)

## Role access matrix: GET endpoints

The probe is `apimatrix.py` in the scratchpad. Each role signs in through the real sign-in and requests every GET path in `openapi/maple.yaml` that has no path parameter, with no query string. A 400 usually means a required filter such as `?school=` is missing. Those paths were probed again with the parameter where it mattered (see the notes below). **There were no 5xx answers in 2,752 requests.**

172 GET endpoints without path parameters × 16 roles (NONE = signed out).

| Role | 200 | 400 | 401 | 403 | 404 | 409 | 5xx |
|---|---|---|---|---|---|---|---|
| NONE | 14 | 0 | 157 | 0 | 1 | 0 | 0 |
| STUDENT | 92 | 18 | 0 | 61 | 1 | 0 | 0 |
| TEACHER | 92 | 17 | 0 | 61 | 1 | 1 | 0 |
| PARENT | 80 | 17 | 0 | 73 | 1 | 1 | 0 |
| INSTITUTION | 90 | 17 | 0 | 63 | 1 | 1 | 0 |
| ACCOUNTANT | 91 | 17 | 0 | 62 | 1 | 1 | 0 |
| ADMIN | 116 | 19 | 0 | 35 | 1 | 1 | 0 |
| INDEP | 89 | 18 | 0 | 61 | 3 | 1 | 0 |
| INDEPPARENT | 80 | 17 | 0 | 73 | 1 | 1 | 0 |
| COUNSELOR | 91 | 17 | 0 | 62 | 1 | 1 | 0 |
| REGISTRAR | 91 | 17 | 0 | 62 | 1 | 1 | 0 |
| CLASSTEACHER | 92 | 17 | 0 | 61 | 1 | 1 | 0 |
| LIBRARIAN | 91 | 17 | 0 | 62 | 1 | 1 | 0 |
| DOS | 90 | 17 | 0 | 63 | 1 | 1 | 0 |
| EXAMOFFICER | 89 | 17 | 0 | 64 | 1 | 1 | 0 |
| TUTOR | 90 | 17 | 0 | 63 | 1 | 1 | 0 |

Signed out, 200: 14 paths, all public catalogue/site: `/api/v1/curriculum/full-tree/`, `/api/v1/universities/`, `/api/v1/bootcamps/next/`, `/api/v1/catalogue/`, `/api/v1/site/home/`, `/api/v1/site/about/`, `/api/v1/site/teachers/`, `/api/v1/site/reach/`, `/api/v1/site/help/`, `/api/v1/site/pricing/`, `/api/v1/site/billing/`, `/api/v1/site/schools/`, `/api/v1/site/schools/pricing/`, `/api/v1/site/shorts/`.

### Who may read what (grouped by the set of roles that get 200)

| Roles that get 200 | Endpoints |
|---|---|
| STUDENT, TEACHER, PARENT, INSTITUTION, ACCOUNTANT, ADMIN, INDEP, INDEPPARENT, COUNSELOR, REGISTRAR, CLASSTEACHER, LIBRARIAN, DOS, EXAMOFFICER, TUTOR | 59: `auth/me/`, `grading/records/`, `attendance/daily/`, `grading/subjects/`, `grading/reports/`, `scheduling/terms/`, `scheduling/rooms/`, `scheduling/timetable/`, `institutions/`, `institution-memberships/`, `family/links/`, `inbox/` … |
| ADMIN | 37: `career-requests/all/`, `command/subscriptions/`, `command/teacher-payouts/`, `command/teacher-payables/`, `command/institutions/`, `command/curricula/`, `command/trust-queue/`, `command/trust/`, `command/ops/`, `command/security/`, `command/security/audit/`, `command/security/audit/verify/` … |
| (none) | 21: `grading/constructs/`, `insights/interventions/`, `messages/contacts/`, `command/year-end/pack.zip`, `past-papers`, `past-papers/legacy-practice`, `learner/home/day-goals/`, `curriculum/content-tasks/teachers/`, `lessons/lesson-note/`, `lessons/lesson-recording/`, `lessons/lesson-attendance/`, `live-sessions/session-reminder/` … |
| NONE, STUDENT, TEACHER, PARENT, INSTITUTION, ACCOUNTANT, ADMIN, INDEP, INDEPPARENT, COUNSELOR, REGISTRAR, CLASSTEACHER, LIBRARIAN, DOS, EXAMOFFICER, TUTOR | 14: `curriculum/full-tree/`, `universities/`, `bootcamps/next/`, `catalogue/`, `site/home/`, `site/about/`, `site/teachers/`, `site/reach/`, `site/help/`, `site/pricing/`, `site/billing/`, `site/schools/` … |
| STUDENT, INDEP | 13: `library/study-next/`, `learner/account/`, `learner/careers/`, `learner/counselling/`, `learner/plan/`, `learner/work/`, `learner/subjects/`, `learner/projects/`, `learner/progress/`, `learner/portfolio/`, `learner/video-lessons/`, `learner/home/` … |
| TEACHER, INSTITUTION, ACCOUNTANT, COUNSELOR, REGISTRAR, CLASSTEACHER, LIBRARIAN, DOS, EXAMOFFICER, TUTOR | 10: `teacher/home/`, `teacher/calendar/`, `teacher/learners/`, `teacher/workspaces/`, `teacher/class-spaces/`, `teacher/library/`, `teacher/library/colleagues/`, `teacher/grading/`, `teacher/courses/`, `teacher/courses/studio/` |
| TEACHER, ACCOUNTANT, COUNSELOR, REGISTRAR, CLASSTEACHER, LIBRARIAN, TUTOR | 3: `teacher/earnings/tax-profile/`, `tutoring/sessions/learners/`, `teacher-application/` |
| STUDENT | 3: `learner/course/`, `learner/lesson/`, `academic-context/` |
| STUDENT, PARENT, INDEP, INDEPPARENT | 3: `study-credits/`, `payment-methods/`, `purchases/` |
| TEACHER, PARENT, INSTITUTION, ACCOUNTANT, ADMIN, INDEPPARENT, COUNSELOR, REGISTRAR, CLASSTEACHER, LIBRARIAN, DOS, EXAMOFFICER, TUTOR | 2: `ops/risk/`, `ops/recommendations/` |
| PARENT, INDEPPARENT | 2: `parent/progress/`, `parent/workspaces/` |
| TEACHER, INSTITUTION, ACCOUNTANT, ADMIN, COUNSELOR, REGISTRAR, CLASSTEACHER, LIBRARIAN, DOS, EXAMOFFICER, TUTOR | 2: `counselling/guide/`, `counselling/` |
| TEACHER, INSTITUTION, CLASSTEACHER, DOS | 1: `curriculum/schemes/` |
| TEACHER, INSTITUTION, ADMIN, COUNSELOR, CLASSTEACHER, LIBRARIAN, DOS, EXAMOFFICER | 1: `live-sessions/live-session/attendance-summary/` |
| INSTITUTION, ACCOUNTANT, ADMIN, REGISTRAR, DOS, EXAMOFFICER | 1: `network/moderation/` |

### Probes with parameters, by hand

| Check | Result |
|---|---|
| Parent `grading/records` and `finance/invoices` | Scoped to the linked children (users 1, 6, 7 and 8). Pass |
| `finance/summary?school=1` | Headteacher and accountant 200. Registrar, DOS and exam officer 403 (F-010) |
| `schools/1/books/*` | Headteacher 200. Registrar, DOS and exam officer 403 |
| `curriculum/schemes/` | Headteacher, DOS, teachers and class teachers 200. Exam officer, registrar, librarian and counsellor 403 (F-011) |
| `learners/6/progress/` | Linked parent 200. Unlinked parent 404 "That learner isn't one of yours." Pass |
| `finance/invoices/13/` | Linked parent 200, another parent 404. Pass |
| `messages/threads/9/` | Participants 200. Another parent or learner 404. School leader 200, as documented. Pass |
| `assessments/assessment/194/` | A learner outside the class gets 404. Pass |
| `ops/risk`, `ops/recommendations` | 200 but empty for parents and tutors. These should be 403, or the endpoints are wider than they need to be (minor) |
| `teacher/attendance`, `teacher/co-curricular` | 200 but empty for learners and parents (minor, same note) |
| Finance webhook | Unsigned 401, wrong amount 409, a repeat is harmless. Pass |

## Database (§11), scratch database seeded by this branch

| Check | Result |
|---|---|
| Tables | 645 (2 have no primary key: `command_security_alert_steps`, `school_timetable_requirements`) |
| Foreign keys | 1,118. 492 single-column foreign keys aren't the leading column of any index (F-020) |
| Invoices for a learner who isn't a member of the school | 0 |
| Invoices whose lines don't sum to the total | 0 |
| Submissions scored above the maximum | 0 |
| Parent links not approved | 0 |
| Active enrolments without a membership at the class's school | **109 enrolments, 33 learners** (F-019) |
| Teacher class spaces with members or a linked class | **0 of 4** (F-014) |
| Parents with approved children but no stored home profile | **1 of 2**: every parent created after the seed (F-009) |
| Code querying a table that doesn't exist | `notifications_notification` in the family store (F-021) |

## Architecture boundaries

- **Go API:** every checked page reads from it. No page read hardcoded sample data from the app bundle.
- **Seeded data in the Go code:** several API responses mix stored design profiles, or hardcoded Go fallbacks, into real accounts' data (F-009, F-015, F-021). This breaks the CLAUDE.md rule "The real app must not read hardcoded sample data".
- **Python analytics:** not exercised in this audit beyond its 20 unit tests.
- **Students and AI:** the API description lists no AI endpoints, so there was nothing for the matrix to test. The no-AI-for-learners rule was not otherwise verified.
