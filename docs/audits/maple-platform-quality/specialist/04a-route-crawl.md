# 04a · Route crawl (functional QA): every route, every portal, right and wrong person

Audit Agent 1 · 8 Nov 2026 · real build `http://localhost:8098` on the design API `http://localhost:8088` (`maple_design`), compared with the sample build `http://localhost:8083`. Branch `app-mock-screens` @ `33cd6fb` plus uncommitted work. I changed no app code, tests, seed data or database. During the link pass, 14 clicks tried to write ("Mark all read", opening a notification, reminders, saving a school, joining a project). The harness blocked every non-GET API call, so none reached the API.

## Most important things I found

| # | ID | Sev | Finding | Seen on |
|---|---|---|---|---|
| 1 | RT-001 | **P1** | The learner's **Library crashes on phones** ("This page couldn't load", `TypeError … reading 'id'`) for any learner who hasn't opened and finished a book. Root cause verified: `learn/library/index.tsx:158-161`. | phone web |
| 2 | RT-002 | **P1** | **112 of 164 routes (68%) are "Coming soon"** in the real build. Command is 31 of 33. The sample build shows a full designed page for **114 of the 117** "Coming soon" routes I compared: that's the design-only gap. | desktop + phone web |
| 3 | RT-003 | **P1** | **Terms of Service and Privacy Policy are "Coming soon"**, yet sign-up says "By creating an account, you agree to our Terms of Service and Privacy Policy", and every footer links to them. | desktop + phone web |
| 4 | RT-004 | P2 | The role guard skips `/network/*` and the unprefixed staff pages: **a learner or parent opens the teachers' professional space, labelled as "Teacher"**, and a learner gets the "New assignment" form. The API refused the reads and the assignment write I tried (403). Network writes were not tested. | desktop + phone web |
| 5 | RT-005 | P2 | **"This page isn't part of your account" flashes on every page load** for teachers, parents, schools and Maple staff: about **0.6 s on a Fast 3G phone**, under the learner's tab bar. | desktop + phone web |
| 6 | RT-007 | P2 | The **footer on every signed-in page is mostly dead links**: Help, About, Terms, Privacy, Announcements, Shorts and others are "Coming soon". "My Plan", "Videos" and "Progress" tell non-learners the page "isn't part of your account". | desktop + phone web |
| 7 | RT-008 | P2 | **In-page buttons lead to "Coming soon" or forbidden pages**, e.g. the school's own "School Profile" opens a learner page the school isn't allowed to see. 32 of the 71 distinct in-app destinations the link pass reached are dead ends. | desktop + phone web |
| 8 | RT-006 | P2 | Pages a role can't open **still render and fetch data under the cover** (a learner's DOM holds a marking form on `/teach/grading`). No other person's data came back: the API scopes correctly. | desktop + phone web |
| 9 | RT-009 | P2 | **Dead-end error screens**: a single red line with no frame, heading or way back (`/network/questions/1` as a learner, `/network/school` for non-leaders, `/learn/apply` with no school). | desktop + phone web |
| 10 | RT-010 / RT-011 | P2 | **Sign-in drops the deep link** (`/report/2` → `/sign-in?id=2` → home; code-verified). **No real links anywhere**: only 4 controls in the app have an `href`, so nothing can be opened in a new tab or shared. | desktop + phone web |

What works well: all **36 real menu items** in the five portals land on their own page at both widths, without a page reload, and Back returns correctly. All **20 reload tests** come back identical and still signed in. Signed out, **every protected route** goes to sign-in. **Every wrong-role API request** I made (40 GETs, 2 POSTs) was either refused (403/404) or returned only the caller's own records.

## 1. Coverage

| Item | Count |
|---|---|
| Route files discovered (`mobile/src/app`, checked against `route-files.txt`: identical) | **164** |
| Crawl jobs (route × role × variant) per viewport | **233** (191 unique URLs) |
| Crawled at desktop 1440×900 | **233 / 233** |
| Crawled at phone 390×844 (`isMobile`, touch) | **233 / 233** |
| Dynamic routes tested with a real id **and** an invalid id | **23 / 23** |
| Roles used | STUDENT (Daniel Okello), TEACHER (Sarah N.), PARENT (Grace Namukasa), INSTITUTION (Dr. James Mukasa), ADMIN (Amina Kato), NONE (signed out). ACCOUNTANT not used: it has no portal of its own in `navigation.ts`. |
| Menu items clicked | **36** desktop (sidebar / top bar + "More pages"), **36** phone (tabs and More sheet; 51 clicks in all, since items that are both a tab and in the sheet were clicked both ways) |
| Navigation controls collected and clicked once each (link pass) | **575** unique controls collected; **537** clicked (the rest were portal menu items already tested, or Sign out); **71** distinct destinations |
| Access-control cases (browser) | **66** per viewport (16 signed out, 50 wrong role), plus **42** direct API calls (40 GET, 2 POST with an empty body) |
| Reload tests / in-page Back tests | **20** per viewport / **5** per viewport (plus Back after every menu click) |
| Sample-build comparison | **117** distinct "Coming soon" routes (real ids) opened in the sample build as the same portal (`?as=`), desktop |

Roles per route: `/learn/*` STUDENT; `/teach/*` TEACHER; `/family/*` PARENT; `/admin/*` INSTITUTION; `/command/*` ADMIN. `/network` STUDENT + PARENT; `/network/learning` and `/network/schools/[slug]` STUDENT; `/network/teaching` and `/network/questions/[id]` TEACHER (+ STUDENT); `/network/school` INSTITUTION. Shared pages for every role that has them: `/`, `/inbox`, `/more`, `/learn/live`, `/learn/library` all five; `/messages*` TEACHER/PARENT/INSTITUTION; `/fees` STUDENT/PARENT/INSTITUTION; `/curriculum` STUDENT/TEACHER/INSTITUTION/ADMIN; `/report/[id]` STUDENT/PARENT/TEACHER/INSTITUTION; `/marks`, `/register` TEACHER/INSTITUTION; `/plans` four roles. Public pages signed out. `/classroom` and `/counseling` (signed-in, full screen) as STUDENT. Ids came from the API: classes 1–3, assessments 1–3, reports 1–2, threads 1–2, library item `2432763a-…`, network post 1, school `greenhill`, live session 1. Public slugs came from `PUBLIC_PREVIEWS`.

**Not covered, and why**
- **Native iOS / Android and the installed PWA:** not in my task. Every finding says "native not checked".
- **320 px phones and 1024 / 1920 desktops:** not in my task (layout auditors). I used 390 and 1440 only.
- **Interactive password sign-in:** the kit signs in by token and I don't type passwords. So RT-010 (where sign-in lands afterwards) is from the code, not observed.
- **Write actions** (post, apply, pay, mark, save): out of scope, and they would change the database. The link pass blocked every non-GET API call. Whether the API refuses a learner's post into the teachers' network space is **untested**.
- **Settle times** are rough: time from navigation to stable text plus network idle, including a fixed ~0.6 s wait, so most pages read about 1.9 s. Two pages (`/admin/onboarding`, `/design-system`) hit my 33 s cap because a static `role=progressbar` never went away. A probe showed their h1 at about 0.2 s, so those two times are a harness artefact, not slowness.
- **Session stability:** no session was lost in any run (`session-loss.log` empty), so I report no defect there.

## 2. How I classified a page

`coming-soon` = the PreviewScreen text. `not-for-role` = the shell's "This page isn't part of your account" (counted as an error message). `crash` = the ScreenBoundary card. `not-found` = a not-found / "unavailable" state. `redirect-elsewhere` = the final path differs from the one requested. `sign-in-wall` = landed on `/sign-in`. `empty-state` = a real page with no records. `real-content` = real records or a working form. The automatic class was reviewed against page text for every non-"coming soon" page; 15 were corrected by hand (listed in `crawl.json` `notes`). "Shell present" means at least two of the portal's real menu labels are visible as `menuitem`/`tab` controls. On desktop, School Network pages and `/plans` draw their own frame instead of the portal menu (by design), so they read "N".

Evidence: `evidence/route-crawl/crawl.json` (all 233 rows × 2 viewports: final URL, class, h1, shell, console errors/warnings with the first three messages, failed requests, settle time, screenshot path, text sample). Screenshots: `evidence/route-crawl/<route>-<role>-<width>.jpg`. Raw runs (`crawl-*.jsonl`, `menu-*.jsonl`, `links-*.jsonl`, `access-*.jsonl`, `refresh-*.jsonl`, `sample.jsonl`, `api-access.txt`, `flash*.json`) are in `evidence/route-crawl/raw/`, and the scripts that produced them are in `evidence/route-crawl/raw/scripts/` (Playwright + the kit's `signin.mjs`/`tok.sh`; run from the kit folder).


## 3. Summary per portal (one row per route file, judged as its owning role, real id)

D = desktop 1440, P = phone 390. "Broken" = not-found, error message, blank or crash. Redirects: `/admin/accounting` → `/admin/finance/accounting` (Coming soon), `/admin/community` → `/network/school` (works), `/admin/library` → `/learn/library` (works), `/command/payouts` and `/command/revenue` → their Finance pages (Coming soon), `/learn/library/read` → `/learn/library/our-environment` (Coming soon). So 4 of the 6 redirects end on "Coming soon".

| Portal | Routes | Real content (D/P) | Coming soon (D/P) | Empty (D/P) | Broken: not-found/error/blank/crash (D/P) | Redirect (D/P) |
|---|---|---|---|---|---|---|
| Learner | 32 | 8 / 7 | 21 / 21 | 1 / 1 | 1 / 2 | 1 / 1 |
| Teacher | 25 | 8 / 8 | 17 / 17 | 0 / 0 | 0 / 0 | 0 / 0 |
| Parent | 4 | 2 / 2 | 2 / 2 | 0 / 0 | 0 / 0 | 0 / 0 |
| School | 21 | 9 / 9 | 9 / 9 | 0 / 0 | 0 / 0 | 3 / 3 |
| Command | 33 | 0 / 0 | 31 / 31 | 0 / 0 | 0 / 0 | 2 / 2 |
| Shared signed-in | 14 | 11 / 11 | 3 / 3 | 0 / 0 | 0 / 0 | 0 / 0 |
| Public | 35 | 6 / 6 | 29 / 29 | 0 / 0 | 0 / 0 | 0 / 0 |
| **All** | **164** | **44 / 43** | **112 / 112** | **1 / 1** | **1 / 2** | **6 / 6** |

The static guess in `route-kinds-static.txt` was right for 150 of 164 routes and wrong for 14. It expected previews for 9 routes that serve real data (`/admin/attendance`, `/admin/finance/fees`, `/admin/finance/ledger`, `/admin/report-cards`, `/admin/rosters`, `/admin/timetable`, `/family/attendance`, `/learn/assignments`, `/plans`), one that redirects (`/admin/library`) and one that errors (`/learn/apply`). It called `/teach/assignments`, `/teach/attendance/[sessionId]` and `/teach/live-host/[sessionId]` "plain", but they re-export preview screens and show "Coming soon".


## 4. Full route table

One row per crawl job (route × role × id variant). Desktop/Phone = classification at 1440 / 390. Console errors count `error` and `pageerror` entries; on non-learner pages one of them is always the `access/?payer=learner` 403 (RT-013). Full detail (first three console messages, every failed request, settle time, text sample) is in `evidence/route-crawl/crawl.json`.

| # | Route (URL tested) | Portal | Role | Desktop | Phone | h1 | Shell D/P | Console errors D/P | Failed requests (desktop) | Screenshots | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `/` | Shared signed-in | STUDENT | real-content | real-content | Good morning, Daniel | Y/Y | 0/0 | — | [d](../evidence/route-crawl/home-student-1440.jpg) [p](../evidence/route-crawl/home-student-390.jpg) |  |
| 2 | `/checkout` | Shared signed-in | STUDENT | coming-soon | coming-soon | Checkout | Y/Y | 0/0 | — | [d](../evidence/route-crawl/checkout-student-1440.jpg) [p](../evidence/route-crawl/checkout-student-390.jpg) |  |
| 3 | `/classroom/p7-maths-revision-bootcamp` | Learner | STUDENT | coming-soon | coming-soon | Live class | N/N | 0/0 | — | [d](../evidence/route-crawl/classroom_p7-maths-revision-bootcamp-student-1440.jpg) [p](../evidence/route-crawl/classroom_p7-maths-revision-bootcamp-student-390.jpg) |  |
| 4 | `/classroom/zzz-none` (invalid) | Learner | STUDENT | coming-soon | coming-soon | Live class | N/N | 0/0 | — | [d](../evidence/route-crawl/classroom_zzz-none-student-1440.jpg) [p](../evidence/route-crawl/classroom_zzz-none-student-390.jpg) |  |
| 5 | `/copilot` | Shared signed-in | STUDENT | coming-soon | coming-soon | Ask Maple | Y/Y | 0/0 | — | [d](../evidence/route-crawl/copilot-student-1440.jpg) [p](../evidence/route-crawl/copilot-student-390.jpg) |  |
| 6 | `/counseling/1` | Learner | STUDENT | coming-soon | coming-soon | Counseling session | N/N | 0/0 | — | [d](../evidence/route-crawl/counseling_1-student-1440.jpg) [p](../evidence/route-crawl/counseling_1-student-390.jpg) |  |
| 7 | `/counseling/zzz-none` (invalid) | Learner | STUDENT | coming-soon | coming-soon | Counseling session | N/N | 0/0 | — | [d](../evidence/route-crawl/counseling_zzz-none-student-1440.jpg) [p](../evidence/route-crawl/counseling_zzz-none-student-390.jpg) |  |
| 8 | `/curriculum` | Shared signed-in | STUDENT | real-content | real-content | Curriculum | Y/Y | 0/0 | — | [d](../evidence/route-crawl/curriculum-student-1440.jpg) [p](../evidence/route-crawl/curriculum-student-390.jpg) |  |
| 9 | `/design-system` | Shared signed-in | STUDENT | real-content | real-content | Maple Design System | Y/Y | 0/0 | — | [d](../evidence/route-crawl/design-system-student-1440.jpg) [p](../evidence/route-crawl/design-system-student-390.jpg) |  |
| 10 | `/fees` | Shared signed-in | STUDENT | real-content | real-content | Fees | Y/Y | 0/0 | — | [d](../evidence/route-crawl/fees-student-1440.jpg) [p](../evidence/route-crawl/fees-student-390.jpg) |  |
| 11 | `/inbox` | Shared signed-in | STUDENT | real-content | real-content | Notifications | Y/Y | 0/0 | — | [d](../evidence/route-crawl/inbox-student-1440.jpg) [p](../evidence/route-crawl/inbox-student-390.jpg) |  |
| 12 | `/learn/account` | Learner | STUDENT | coming-soon | coming-soon | Profile | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_account-student-1440.jpg) [p](../evidence/route-crawl/learn_account-student-390.jpg) |  |
| 13 | `/learn/apply` | Learner | STUDENT | error-message | error-message | (none) | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_apply-student-1440.jpg) [p](../evidence/route-crawl/learn_apply-student-390.jpg) | No school chosen: red line 'This school isn't taking applications through the School Network.' No h1, no way on. |
| 14 | `/learn/assignments` | Learner | STUDENT | real-content | real-content | Assignments | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_assignments-student-1440.jpg) [p](../evidence/route-crawl/learn_assignments-student-390.jpg) |  |
| 15 | `/learn/assignments/1` | Learner | STUDENT | real-content | real-content | Quadratic Equations – Problem Set 2 | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_assignments_1-student-1440.jpg) [p](../evidence/route-crawl/learn_assignments_1-student-390.jpg) |  |
| 16 | `/learn/assignments/2` | Learner | STUDENT | real-content | real-content | Algebra Worksheet | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_assignments_2-student-1440.jpg) [p](../evidence/route-crawl/learn_assignments_2-student-390.jpg) |  |
| 17 | `/learn/assignments/999999` (invalid) | Learner | STUDENT | not-found | not-found | (none) | Y/Y | 2/2 | 404 GET /api/v1/assessments/assessment/999999/ | [d](../evidence/route-crawl/learn_assignments_999999-student-1440.jpg) [p](../evidence/route-crawl/learn_assignments_999999-student-390.jpg) |  |
| 18 | `/learn/assignments/1/feedback` | Learner | STUDENT | empty-state | empty-state | (none) | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_assignments_1_feedback-student-1440.jpg) [p](../evidence/route-crawl/learn_assignments_1_feedback-student-390.jpg) | 'Not marked yet' — correct, submission 1 is unmarked. |
| 19 | `/learn/assignments/999999/feedback` (invalid) | Learner | STUDENT | not-found | not-found | (none) | Y/Y | 2/2 | 404 GET /api/v1/assessments/assessment/999999/ | [d](../evidence/route-crawl/learn_assignments_999999_feedback-student-1440.jpg) [p](../evidence/route-crawl/learn_assignments_999999_feedback-student-390.jpg) |  |
| 20 | `/learn/billing` | Learner | STUDENT | coming-soon | coming-soon | Billing & Subscriptions | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_billing-student-1440.jpg) [p](../evidence/route-crawl/learn_billing-student-390.jpg) |  |
| 21 | `/learn/careers` | Learner | STUDENT | coming-soon | coming-soon | Career Compass | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_careers-student-1440.jpg) [p](../evidence/route-crawl/learn_careers-student-390.jpg) |  |
| 22 | `/learn/course` | Learner | STUDENT | coming-soon | coming-soon | Subject | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_course-student-1440.jpg) [p](../evidence/route-crawl/learn_course-student-390.jpg) |  |
| 23 | `/learn/explore` | Learner | STUDENT | coming-soon | coming-soon | Explore | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_explore-student-1440.jpg) [p](../evidence/route-crawl/learn_explore-student-390.jpg) |  |
| 24 | `/learn/lesson` | Learner | STUDENT | coming-soon | coming-soon | Lesson | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_lesson-student-1440.jpg) [p](../evidence/route-crawl/learn_lesson-student-390.jpg) |  |
| 25 | `/learn/lessons` | Learner | STUDENT | coming-soon | coming-soon | Video lessons | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_lessons-student-1440.jpg) [p](../evidence/route-crawl/learn_lessons-student-390.jpg) |  |
| 26 | `/learn/library` | Learner | STUDENT | real-content | crash | Digital Library | Y/Y | 0/1 | — | [d](../evidence/route-crawl/learn_library-student-1440.jpg) [p](../evidence/route-crawl/learn_library-student-390.jpg) | PHONE CRASH: TypeError: Cannot read properties of undefined (reading 'id')
    at N (http://localhost:8 |
| 27 | `/learn/library/2432763a-2856-43e8-bb71-58eef6c8661b` | Learner | STUDENT | coming-soon | coming-soon | Book reader | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_library_2432763a-2856-43e8-bb71-58eef6c8661b-student-1440.jpg) [p](../evidence/route-crawl/learn_library_2432763a-2856-43e8-bb71-58eef6c8661b-student-390.jpg) |  |
| 28 | `/learn/library/00000000-0000-0000-0000-000000000000` (invalid) | Learner | STUDENT | coming-soon | coming-soon | Book reader | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_library_00000000-0000-0000-0000-000000000000-student-1440.jpg) [p](../evidence/route-crawl/learn_library_00000000-0000-0000-0000-000000000000-student-390.jpg) |  |
| 29 | `/learn/library/read` | Learner | STUDENT | redirect-elsewhere | redirect-elsewhere | Book reader | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_library_read-student-1440.jpg) [p](../evidence/route-crawl/learn_library_read-student-390.jpg) | Redirects to /learn/library/our-environment (Coming soon there). |
| 30 | `/learn/live` | Learner | STUDENT | real-content | real-content | Live Classes & Tutoring | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_live-student-1440.jpg) [p](../evidence/route-crawl/learn_live-student-390.jpg) |  |
| 31 | `/learn/live-room` | Learner | STUDENT | coming-soon | coming-soon | Live class | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_live-room-student-1440.jpg) [p](../evidence/route-crawl/learn_live-room-student-390.jpg) |  |
| 32 | `/learn/offline` | Learner | STUDENT | coming-soon | coming-soon | Offline | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_offline-student-1440.jpg) [p](../evidence/route-crawl/learn_offline-student-390.jpg) |  |
| 33 | `/learn/paper` | Learner | STUDENT | coming-soon | coming-soon | Past paper | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_paper-student-1440.jpg) [p](../evidence/route-crawl/learn_paper-student-390.jpg) |  |
| 34 | `/learn/passport` | Learner | STUDENT | coming-soon | coming-soon | Learning Passport | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_passport-student-1440.jpg) [p](../evidence/route-crawl/learn_passport-student-390.jpg) |  |
| 35 | `/learn/past-papers` | Learner | STUDENT | coming-soon | coming-soon | Past papers | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_past-papers-student-1440.jpg) [p](../evidence/route-crawl/learn_past-papers-student-390.jpg) |  |
| 36 | `/learn/plan` | Learner | STUDENT | coming-soon | coming-soon | My learning plan | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_plan-student-1440.jpg) [p](../evidence/route-crawl/learn_plan-student-390.jpg) |  |
| 37 | `/learn/progress` | Learner | STUDENT | coming-soon | coming-soon | My progress | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_progress-student-1440.jpg) [p](../evidence/route-crawl/learn_progress-student-390.jpg) |  |
| 38 | `/learn/projects` | Learner | STUDENT | coming-soon | coming-soon | Projects | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_projects-student-1440.jpg) [p](../evidence/route-crawl/learn_projects-student-390.jpg) |  |
| 39 | `/learn/schools` | Learner | STUDENT | real-content | real-content | School Network | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_schools-student-1440.jpg) [p](../evidence/route-crawl/learn_schools-student-390.jpg) | Heuristic matched 'No reviews yet'; page lists 6 real schools. |
| 40 | `/learn/shorts` | Learner | STUDENT | coming-soon | coming-soon | Maple Shorts | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_shorts-student-1440.jpg) [p](../evidence/route-crawl/learn_shorts-student-390.jpg) |  |
| 41 | `/learn/squads` | Learner | STUDENT | coming-soon | coming-soon | Study squads | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_squads-student-1440.jpg) [p](../evidence/route-crawl/learn_squads-student-390.jpg) |  |
| 42 | `/learn/squads/1` | Learner | STUDENT | coming-soon | coming-soon | Study squad | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_squads_1-student-1440.jpg) [p](../evidence/route-crawl/learn_squads_1-student-390.jpg) |  |
| 43 | `/learn/squads/999999` (invalid) | Learner | STUDENT | coming-soon | coming-soon | Study squad | Y/Y | 0/0 | — | [d](../evidence/route-crawl/learn_squads_999999-student-1440.jpg) [p](../evidence/route-crawl/learn_squads_999999-student-390.jpg) |  |
| 44 | `/more` | Shared signed-in | STUDENT | real-content | real-content | More | Y/Y | 0/0 | — | [d](../evidence/route-crawl/more-student-1440.jpg) [p](../evidence/route-crawl/more-student-390.jpg) |  |
| 45 | `/network` | Learner | STUDENT | real-content | real-content | Learn · Connect · Collaborate · Apply | N/Y | 0/0 | — | [d](../evidence/route-crawl/network-student-1440.jpg) [p](../evidence/route-crawl/network-student-390.jpg) |  |
| 46 | `/network/learning` | Learner | STUDENT | real-content | real-content | Learn · Ask · Answer · Explore Together | N/Y | 0/0 | — | [d](../evidence/route-crawl/network_learning-student-1440.jpg) [p](../evidence/route-crawl/network_learning-student-390.jpg) |  |
| 47 | `/network/questions/1` | Teacher | STUDENT | error-message | error-message | (none) | N/Y | 6/6 | 403 GET /api/v1/classes/10/roster/; 403 GET /api/v1/classes/3/roster/; 403 GET /api/v1/classes/8/roster/ | [d](../evidence/route-crawl/network_questions_1-student-1440.jpg) [p](../evidence/route-crawl/network_questions_1-student-390.jpg) | Bare red line 'Only the teacher who asked sees every answer.' — no frame, heading or back; 3 roster calls 403. |
| 48 | `/network/schools/greenhill` | Learner | STUDENT | real-content | real-content | (none) | N/Y | 0/0 | — | [d](../evidence/route-crawl/network_schools_greenhill-student-1440.jpg) [p](../evidence/route-crawl/network_schools_greenhill-student-390.jpg) |  |
| 49 | `/network/schools/zzz-none` (invalid) | Learner | STUDENT | redirect-elsewhere | redirect-elsewhere | School Network | Y/Y | 0/0 | — | [d](../evidence/route-crawl/network_schools_zzz-none-student-1440.jpg) [p](../evidence/route-crawl/network_schools_zzz-none-student-390.jpg) | Redirects to /learn/schools. |
| 50 | `/plans` | Shared signed-in | STUDENT | real-content | real-content | 13 days left of your free month | N/Y | 0/0 | — | [d](../evidence/route-crawl/plans-student-1440.jpg) [p](../evidence/route-crawl/plans-student-390.jpg) |  |
| 51 | `/report-concern` | Shared signed-in | STUDENT | coming-soon | coming-soon | Report a concern | Y/Y | 0/0 | — | [d](../evidence/route-crawl/report-concern-student-1440.jpg) [p](../evidence/route-crawl/report-concern-student-390.jpg) |  |
| 52 | `/report/2` | Shared signed-in | STUDENT | real-content | real-content | Daniel Okello | Y/Y | 0/0 | — | [d](../evidence/route-crawl/report_2-student-1440.jpg) [p](../evidence/route-crawl/report_2-student-390.jpg) |  |
| 53 | `/report/999999` (invalid) | Shared signed-in | STUDENT | not-found | not-found | Report card not found | Y/Y | 2/2 | 404 GET /api/v1/grading/reports/999999/ | [d](../evidence/route-crawl/report_999999-student-1440.jpg) [p](../evidence/route-crawl/report_999999-student-390.jpg) |  |
| 54 | `/` | Shared signed-in | TEACHER | real-content | real-content | Good morning, Sarah | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/home-teacher-1440.jpg) [p](../evidence/route-crawl/home-teacher-390.jpg) |  |
| 55 | `/curriculum` | Shared signed-in | TEACHER | real-content | real-content | Curriculum | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/curriculum-teacher-1440.jpg) [p](../evidence/route-crawl/curriculum-teacher-390.jpg) |  |
| 56 | `/inbox` | Shared signed-in | TEACHER | empty-state | empty-state | Notifications | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/inbox-teacher-1440.jpg) [p](../evidence/route-crawl/inbox-teacher-390.jpg) | 'You're all caught up' — plausible. |
| 57 | `/learn/library` | Learner | TEACHER | real-content | real-content | Library | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/learn_library-teacher-1440.jpg) [p](../evidence/route-crawl/learn_library-teacher-390.jpg) |  |
| 58 | `/learn/live` | Learner | TEACHER | real-content | real-content | Classes | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/learn_live-teacher-1440.jpg) [p](../evidence/route-crawl/learn_live-teacher-390.jpg) |  |
| 59 | `/learners/1` | Teacher | TEACHER | real-content | real-content | Learners who need you | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/learners_1-teacher-1440.jpg) [p](../evidence/route-crawl/learners_1-teacher-390.jpg) |  |
| 60 | `/learners/999999` (invalid) | Teacher | TEACHER | not-found | not-found | Learners who need you | Y/Y | 3/3 | 403 GET /api/v1/access/; 404 GET /api/v1/insights/classes/999999/learners/ | [d](../evidence/route-crawl/learners_999999-teacher-1440.jpg) [p](../evidence/route-crawl/learners_999999-teacher-390.jpg) | 'That class link isn't valid' style: API 404 shown under 'Learners who need you'. |
| 61 | `/marks/1` | Teacher | TEACHER | real-content | real-content | O-Level Mathematics: term marks | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/marks_1-teacher-1440.jpg) [p](../evidence/route-crawl/marks_1-teacher-390.jpg) |  |
| 62 | `/marks/999999` (invalid) | Teacher | TEACHER | not-found | not-found | Marks unavailable | Y/Y | 3/3 | 403 GET /api/v1/access/; 404 GET /api/v1/classes/999999/roster/ | [d](../evidence/route-crawl/marks_999999-teacher-1440.jpg) [p](../evidence/route-crawl/marks_999999-teacher-390.jpg) |  |
| 63 | `/messages` | Shared signed-in | TEACHER | real-content | real-content | Messages | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/messages-teacher-1440.jpg) [p](../evidence/route-crawl/messages-teacher-390.jpg) |  |
| 64 | `/messages/1` | Shared signed-in | TEACHER | real-content | real-content | (none) | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/messages_1-teacher-1440.jpg) [p](../evidence/route-crawl/messages_1-teacher-390.jpg) |  |
| 65 | `/messages/999999` (invalid) | Shared signed-in | TEACHER | not-found | not-found | (none) | Y/Y | 3/3 | 403 GET /api/v1/access/; 404 GET /api/v1/messages/threads/999999/ | [d](../evidence/route-crawl/messages_999999-teacher-1440.jpg) [p](../evidence/route-crawl/messages_999999-teacher-390.jpg) |  |
| 66 | `/messages/new` | Shared signed-in | TEACHER | real-content | real-content | New conversation | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/messages_new-teacher-1440.jpg) [p](../evidence/route-crawl/messages_new-teacher-390.jpg) |  |
| 67 | `/more` | Shared signed-in | TEACHER | real-content | real-content | More | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/more-teacher-1440.jpg) [p](../evidence/route-crawl/more-teacher-390.jpg) |  |
| 68 | `/network/questions/1` | Teacher | TEACHER | real-content | real-content | Why do plants need sunlight to grow? | N/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/network_questions_1-teacher-1440.jpg) [p](../evidence/route-crawl/network_questions_1-teacher-390.jpg) |  |
| 69 | `/network/questions/999999` (invalid) | Teacher | TEACHER | error-message | error-message | (none) | N/Y | 5/5 | 403 GET /api/v1/access/; 404 GET /api/v1/network/posts/999999/; 404 GET /api/v1/network/posts/999999/answers/ | [d](../evidence/route-crawl/network_questions_999999-teacher-1440.jpg) [p](../evidence/route-crawl/network_questions_999999-teacher-390.jpg) | Bare red error, no frame or way back (should be not-found). |
| 70 | `/network/teaching` | Teacher | TEACHER | real-content | real-content | Teach · Support · Collaborate · Grow | N/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/network_teaching-teacher-1440.jpg) [p](../evidence/route-crawl/network_teaching-teacher-390.jpg) |  |
| 71 | `/new-assignment` | Teacher | TEACHER | real-content | real-content | New assignment | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/new-assignment-teacher-1440.jpg) [p](../evidence/route-crawl/new-assignment-teacher-390.jpg) |  |
| 72 | `/plans` | Shared signed-in | TEACHER | real-content | real-content | 22 days left of your free month | N/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/plans-teacher-1440.jpg) [p](../evidence/route-crawl/plans-teacher-390.jpg) |  |
| 73 | `/register/1` | Teacher | TEACHER | real-content | real-content | O-Level Mathematics | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/register_1-teacher-1440.jpg) [p](../evidence/route-crawl/register_1-teacher-390.jpg) |  |
| 74 | `/register/999999` (invalid) | Teacher | TEACHER | not-found | not-found | Register unavailable | Y/Y | 3/3 | 403 GET /api/v1/access/; 404 GET /api/v1/classes/999999/roster/ | [d](../evidence/route-crawl/register_999999-teacher-1440.jpg) [p](../evidence/route-crawl/register_999999-teacher-390.jpg) |  |
| 75 | `/report/2` | Shared signed-in | TEACHER | real-content | real-content | Daniel Okello | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/report_2-teacher-1440.jpg) [p](../evidence/route-crawl/report_2-teacher-390.jpg) |  |
| 76 | `/teach/assignments` | Teacher | TEACHER | coming-soon | coming-soon | Create Assignment | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_assignments-teacher-1440.jpg) [p](../evidence/route-crawl/teach_assignments-teacher-390.jpg) |  |
| 77 | `/teach/assignments/new` | Teacher | TEACHER | coming-soon | coming-soon | Create Assignment | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_assignments_new-teacher-1440.jpg) [p](../evidence/route-crawl/teach_assignments_new-teacher-390.jpg) |  |
| 78 | `/teach/attendance` | Teacher | TEACHER | coming-soon | coming-soon | Attendance & Engagement Register | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_attendance-teacher-1440.jpg) [p](../evidence/route-crawl/teach_attendance-teacher-390.jpg) |  |
| 79 | `/teach/attendance/1` | Teacher | TEACHER | coming-soon | coming-soon | Attendance & Engagement Register | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_attendance_1-teacher-1440.jpg) [p](../evidence/route-crawl/teach_attendance_1-teacher-390.jpg) |  |
| 80 | `/teach/attendance/999999` (invalid) | Teacher | TEACHER | coming-soon | coming-soon | Attendance & Engagement Register | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_attendance_999999-teacher-1440.jpg) [p](../evidence/route-crawl/teach_attendance_999999-teacher-390.jpg) |  |
| 81 | `/teach/calendar` | Teacher | TEACHER | coming-soon | coming-soon | Calendar | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_calendar-teacher-1440.jpg) [p](../evidence/route-crawl/teach_calendar-teacher-390.jpg) |  |
| 82 | `/teach/class-spaces` | Teacher | TEACHER | coming-soon | coming-soon | Class Spaces | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_class-spaces-teacher-1440.jpg) [p](../evidence/route-crawl/teach_class-spaces-teacher-390.jpg) |  |
| 83 | `/teach/course-editor` | Teacher | TEACHER | coming-soon | coming-soon | Subject builder | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_course-editor-teacher-1440.jpg) [p](../evidence/route-crawl/teach_course-editor-teacher-390.jpg) |  |
| 84 | `/teach/earnings` | Teacher | TEACHER | coming-soon | coming-soon | Earnings | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_earnings-teacher-1440.jpg) [p](../evidence/route-crawl/teach_earnings-teacher-390.jpg) |  |
| 85 | `/teach/grading` | Teacher | TEACHER | real-content | real-content | Marking | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_grading-teacher-1440.jpg) [p](../evidence/route-crawl/teach_grading-teacher-390.jpg) |  |
| 86 | `/teach/grading/1` | Teacher | TEACHER | real-content | real-content | Marking | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_grading_1-teacher-1440.jpg) [p](../evidence/route-crawl/teach_grading_1-teacher-390.jpg) |  |
| 87 | `/teach/grading/999999` (invalid) | Teacher | TEACHER | real-content | real-content | Marking | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_grading_999999-teacher-1440.jpg) [p](../evidence/route-crawl/teach_grading_999999-teacher-390.jpg) | Invalid id ignored: shows the whole marking queue (same as /teach/grading/1 and /teach/grading). |
| 88 | `/teach/host` | Teacher | TEACHER | coming-soon | coming-soon | Maple Live Host Console | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_host-teacher-1440.jpg) [p](../evidence/route-crawl/teach_host-teacher-390.jpg) |  |
| 89 | `/teach/learners` | Teacher | TEACHER | coming-soon | coming-soon | Class Mastery Heatmap | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_learners-teacher-1440.jpg) [p](../evidence/route-crawl/teach_learners-teacher-390.jpg) |  |
| 90 | `/teach/library` | Teacher | TEACHER | coming-soon | coming-soon | Resource Library | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_library-teacher-1440.jpg) [p](../evidence/route-crawl/teach_library-teacher-390.jpg) |  |
| 91 | `/teach/live-host/1` | Teacher | TEACHER | coming-soon | coming-soon | Maple Live Host Console | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_live-host_1-teacher-1440.jpg) [p](../evidence/route-crawl/teach_live-host_1-teacher-390.jpg) |  |
| 92 | `/teach/live-host/999999` (invalid) | Teacher | TEACHER | coming-soon | coming-soon | Maple Live Host Console | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_live-host_999999-teacher-1440.jpg) [p](../evidence/route-crawl/teach_live-host_999999-teacher-390.jpg) |  |
| 93 | `/teach/new-session` | Teacher | TEACHER | coming-soon | coming-soon | Schedule a Live Class | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_new-session-teacher-1440.jpg) [p](../evidence/route-crawl/teach_new-session-teacher-390.jpg) |  |
| 94 | `/teach/shorts` | Teacher | TEACHER | coming-soon | coming-soon | Shorts creator | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_shorts-teacher-1440.jpg) [p](../evidence/route-crawl/teach_shorts-teacher-390.jpg) |  |
| 95 | `/teach/storefront` | Teacher | TEACHER | coming-soon | coming-soon | Storefront | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_storefront-teacher-1440.jpg) [p](../evidence/route-crawl/teach_storefront-teacher-390.jpg) |  |
| 96 | `/teach/studio` | Teacher | TEACHER | coming-soon | coming-soon | AI subject studio | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_studio-teacher-1440.jpg) [p](../evidence/route-crawl/teach_studio-teacher-390.jpg) |  |
| 97 | `/teach/verification` | Teacher | TEACHER | coming-soon | coming-soon | Verification | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/teach_verification-teacher-1440.jpg) [p](../evidence/route-crawl/teach_verification-teacher-390.jpg) |  |
| 98 | `/` | Shared signed-in | PARENT | real-content | real-content | Good morning, Grace | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/home-parent-1440.jpg) [p](../evidence/route-crawl/home-parent-390.jpg) |  |
| 99 | `/checkout` | Shared signed-in | PARENT | coming-soon | coming-soon | Checkout | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/checkout-parent-1440.jpg) [p](../evidence/route-crawl/checkout-parent-390.jpg) |  |
| 100 | `/family/academics` | Parent | PARENT | coming-soon | coming-soon | Academics | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/family_academics-parent-1440.jpg) [p](../evidence/route-crawl/family_academics-parent-390.jpg) |  |
| 101 | `/family/approvals` | Parent | PARENT | coming-soon | coming-soon | Approvals | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/family_approvals-parent-1440.jpg) [p](../evidence/route-crawl/family_approvals-parent-390.jpg) |  |
| 102 | `/family/attendance` | Parent | PARENT | real-content | real-content | Attendance | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/family_attendance-parent-1440.jpg) [p](../evidence/route-crawl/family_attendance-parent-390.jpg) |  |
| 103 | `/family/settings` | Parent | PARENT | real-content | real-content | Settings | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/family_settings-parent-1440.jpg) [p](../evidence/route-crawl/family_settings-parent-390.jpg) |  |
| 104 | `/fees` | Shared signed-in | PARENT | real-content | real-content | Fees | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/fees-parent-1440.jpg) [p](../evidence/route-crawl/fees-parent-390.jpg) |  |
| 105 | `/inbox` | Shared signed-in | PARENT | real-content | real-content | Notifications | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/inbox-parent-1440.jpg) [p](../evidence/route-crawl/inbox-parent-390.jpg) |  |
| 106 | `/learn/library` | Learner | PARENT | real-content | real-content | Library | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/learn_library-parent-1440.jpg) [p](../evidence/route-crawl/learn_library-parent-390.jpg) |  |
| 107 | `/learn/live` | Learner | PARENT | real-content | real-content | Classes | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/learn_live-parent-1440.jpg) [p](../evidence/route-crawl/learn_live-parent-390.jpg) |  |
| 108 | `/messages` | Shared signed-in | PARENT | real-content | real-content | Messages | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/messages-parent-1440.jpg) [p](../evidence/route-crawl/messages-parent-390.jpg) |  |
| 109 | `/messages/1` | Shared signed-in | PARENT | real-content | real-content | (none) | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/messages_1-parent-1440.jpg) [p](../evidence/route-crawl/messages_1-parent-390.jpg) |  |
| 110 | `/messages/new` | Shared signed-in | PARENT | real-content | real-content | New conversation | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/messages_new-parent-1440.jpg) [p](../evidence/route-crawl/messages_new-parent-390.jpg) |  |
| 111 | `/more` | Shared signed-in | PARENT | real-content | real-content | More | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/more-parent-1440.jpg) [p](../evidence/route-crawl/more-parent-390.jpg) |  |
| 112 | `/network` | Learner | PARENT | real-content | real-content | A Connected Community for Education | N/N | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/network-parent-1440.jpg) [p](../evidence/route-crawl/network-parent-390.jpg) |  |
| 113 | `/plans` | Shared signed-in | PARENT | coming-soon | coming-soon | Pricing | N/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/plans-parent-1440.jpg) [p](../evidence/route-crawl/plans-parent-390.jpg) |  |
| 114 | `/report/2` | Shared signed-in | PARENT | real-content | real-content | Daniel Okello | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/report_2-parent-1440.jpg) [p](../evidence/route-crawl/report_2-parent-390.jpg) |  |
| 115 | `/report/1` | Shared signed-in | PARENT | real-content | real-content | Mary N. | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/report_1-parent-1440.jpg) [p](../evidence/route-crawl/report_1-parent-390.jpg) |  |
| 116 | `/messages/2` | Shared signed-in | PARENT | real-content | real-content | (none) | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/messages_2-parent-1440.jpg) [p](../evidence/route-crawl/messages_2-parent-390.jpg) |  |
| 117 | `/` | Shared signed-in | INSTITUTION | real-content | real-content | Good morning, Dr. Mukasa | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/home-institution-1440.jpg) [p](../evidence/route-crawl/home-institution-390.jpg) |  |
| 118 | `/admin/academics` | School | INSTITUTION | real-content | real-content | Academics | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_academics-institution-1440.jpg) [p](../evidence/route-crawl/admin_academics-institution-390.jpg) |  |
| 119 | `/admin/accounting` | School | INSTITUTION | redirect-elsewhere | redirect-elsewhere | Accounting | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_accounting-institution-1440.jpg) [p](../evidence/route-crawl/admin_accounting-institution-390.jpg) | Redirects to /admin/finance/accounting (Coming soon there). |
| 120 | `/admin/admissions` | School | INSTITUTION | coming-soon | coming-soon | Admissions & Leads | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_admissions-institution-1440.jpg) [p](../evidence/route-crawl/admin_admissions-institution-390.jpg) |  |
| 121 | `/admin/attendance` | School | INSTITUTION | real-content | real-content | Attendance | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_attendance-institution-1440.jpg) [p](../evidence/route-crawl/admin_attendance-institution-390.jpg) |  |
| 122 | `/admin/community` | School | INSTITUTION | redirect-elsewhere | redirect-elsewhere | Showcase · Enrol · Partner · Grow | N/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_community-institution-1440.jpg) [p](../evidence/route-crawl/admin_community-institution-390.jpg) | Redirects to /network/school. |
| 123 | `/admin/finance/accounting` | School | INSTITUTION | coming-soon | coming-soon | Accounting | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_finance_accounting-institution-1440.jpg) [p](../evidence/route-crawl/admin_finance_accounting-institution-390.jpg) |  |
| 124 | `/admin/finance/chart-of-accounts` | School | INSTITUTION | coming-soon | coming-soon | Chart of Accounts | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_finance_chart-of-accounts-institution-1440.jpg) [p](../evidence/route-crawl/admin_finance_chart-of-accounts-institution-390.jpg) |  |
| 125 | `/admin/finance/fees` | School | INSTITUTION | real-content | real-content | Fees & Finance | Y/N | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_finance_fees-institution-1440.jpg) [p](../evidence/route-crawl/admin_finance_fees-institution-390.jpg) |  |
| 126 | `/admin/finance/journal-entries` | School | INSTITUTION | coming-soon | coming-soon | Journal Entries | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_finance_journal-entries-institution-1440.jpg) [p](../evidence/route-crawl/admin_finance_journal-entries-institution-390.jpg) |  |
| 127 | `/admin/finance/ledger` | School | INSTITUTION | real-content | real-content | Student ledger | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_finance_ledger-institution-1440.jpg) [p](../evidence/route-crawl/admin_finance_ledger-institution-390.jpg) |  |
| 128 | `/admin/growth` | School | INSTITUTION | coming-soon | coming-soon | School Growth | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_growth-institution-1440.jpg) [p](../evidence/route-crawl/admin_growth-institution-390.jpg) |  |
| 129 | `/admin/library` | School | INSTITUTION | redirect-elsewhere | redirect-elsewhere | Library | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_library-institution-1440.jpg) [p](../evidence/route-crawl/admin_library-institution-390.jpg) | Redirects to /learn/library. |
| 130 | `/admin/onboarding` | School | INSTITUTION | real-content | real-content | Set up your school | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_onboarding-institution-1440.jpg) [p](../evidence/route-crawl/admin_onboarding-institution-390.jpg) |  |
| 131 | `/admin/report-cards` | School | INSTITUTION | real-content | real-content | Report cards | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_report-cards-institution-1440.jpg) [p](../evidence/route-crawl/admin_report-cards-institution-390.jpg) | Heuristic matched 'No report yet' on one class; page lists classes and report status. |
| 132 | `/admin/rosters` | School | INSTITUTION | real-content | real-content | Rosters | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_rosters-institution-1440.jpg) [p](../evidence/route-crawl/admin_rosters-institution-390.jpg) |  |
| 133 | `/admin/scan` | School | INSTITUTION | coming-soon | coming-soon | QR Scanner | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_scan-institution-1440.jpg) [p](../evidence/route-crawl/admin_scan-institution-390.jpg) |  |
| 134 | `/admin/school-profile` | School | INSTITUTION | coming-soon | coming-soon | School Profile | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_school-profile-institution-1440.jpg) [p](../evidence/route-crawl/admin_school-profile-institution-390.jpg) |  |
| 135 | `/admin/settings` | School | INSTITUTION | coming-soon | coming-soon | Settings | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_settings-institution-1440.jpg) [p](../evidence/route-crawl/admin_settings-institution-390.jpg) |  |
| 136 | `/admin/subscription` | School | INSTITUTION | coming-soon | coming-soon | Subscription & Billing | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_subscription-institution-1440.jpg) [p](../evidence/route-crawl/admin_subscription-institution-390.jpg) |  |
| 137 | `/admin/timetable` | School | INSTITUTION | real-content | real-content | Timetable | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/admin_timetable-institution-1440.jpg) [p](../evidence/route-crawl/admin_timetable-institution-390.jpg) |  |
| 138 | `/curriculum` | Shared signed-in | INSTITUTION | real-content | real-content | Curriculum | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/curriculum-institution-1440.jpg) [p](../evidence/route-crawl/curriculum-institution-390.jpg) |  |
| 139 | `/fees` | Shared signed-in | INSTITUTION | real-content | real-content | Fees | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/fees-institution-1440.jpg) [p](../evidence/route-crawl/fees-institution-390.jpg) | Phone text reached the second school (Lakeview: 'No fees yet'); Kampala Hill shows UGX 9.98M billed. |
| 140 | `/inbox` | Shared signed-in | INSTITUTION | empty-state | empty-state | Notifications | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/inbox-institution-1440.jpg) [p](../evidence/route-crawl/inbox-institution-390.jpg) | 'You're all caught up' — plausible (no family-link requests seeded). |
| 141 | `/learn/library` | Learner | INSTITUTION | real-content | real-content | Library | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/learn_library-institution-1440.jpg) [p](../evidence/route-crawl/learn_library-institution-390.jpg) |  |
| 142 | `/learn/live` | Learner | INSTITUTION | real-content | real-content | Classes | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/learn_live-institution-1440.jpg) [p](../evidence/route-crawl/learn_live-institution-390.jpg) |  |
| 143 | `/marks/1` | Teacher | INSTITUTION | real-content | real-content | O-Level Mathematics: term marks | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/marks_1-institution-1440.jpg) [p](../evidence/route-crawl/marks_1-institution-390.jpg) |  |
| 144 | `/messages` | Shared signed-in | INSTITUTION | real-content | real-content | Messages | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/messages-institution-1440.jpg) [p](../evidence/route-crawl/messages-institution-390.jpg) |  |
| 145 | `/messages/1` | Shared signed-in | INSTITUTION | real-content | real-content | (none) | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/messages_1-institution-1440.jpg) [p](../evidence/route-crawl/messages_1-institution-390.jpg) |  |
| 146 | `/messages/new` | Shared signed-in | INSTITUTION | real-content | real-content | New conversation | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/messages_new-institution-1440.jpg) [p](../evidence/route-crawl/messages_new-institution-390.jpg) |  |
| 147 | `/more` | Shared signed-in | INSTITUTION | real-content | real-content | More | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/more-institution-1440.jpg) [p](../evidence/route-crawl/more-institution-390.jpg) |  |
| 148 | `/network/school` | School | INSTITUTION | real-content | real-content | Showcase · Enrol · Partner · Grow | N/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/network_school-institution-1440.jpg) [p](../evidence/route-crawl/network_school-institution-390.jpg) |  |
| 149 | `/plans` | Shared signed-in | INSTITUTION | real-content | real-content | 7 days left of your free month | N/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/plans-institution-1440.jpg) [p](../evidence/route-crawl/plans-institution-390.jpg) |  |
| 150 | `/register/1` | Teacher | INSTITUTION | real-content | real-content | O-Level Mathematics | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/register_1-institution-1440.jpg) [p](../evidence/route-crawl/register_1-institution-390.jpg) |  |
| 151 | `/report/2` | Shared signed-in | INSTITUTION | real-content | real-content | Daniel Okello | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/report_2-institution-1440.jpg) [p](../evidence/route-crawl/report_2-institution-390.jpg) |  |
| 152 | `/` | Shared signed-in | ADMIN | real-content | real-content | Good morning, Amina | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/home-admin-1440.jpg) [p](../evidence/route-crawl/home-admin-390.jpg) |  |
| 153 | `/command/communications` | Command | ADMIN | coming-soon | coming-soon | Communications | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_communications-admin-1440.jpg) [p](../evidence/route-crawl/command_communications-admin-390.jpg) |  |
| 154 | `/command/communications/announcements` | Command | ADMIN | coming-soon | coming-soon | Announcements | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_communications_announcements-admin-1440.jpg) [p](../evidence/route-crawl/command_communications_announcements-admin-390.jpg) |  |
| 155 | `/command/communications/broadcasts` | Command | ADMIN | coming-soon | coming-soon | Broadcasts | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_communications_broadcasts-admin-1440.jpg) [p](../evidence/route-crawl/command_communications_broadcasts-admin-390.jpg) |  |
| 156 | `/command/curricula` | Command | ADMIN | coming-soon | coming-soon | Curricula | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_curricula-admin-1440.jpg) [p](../evidence/route-crawl/command_curricula-admin-390.jpg) |  |
| 157 | `/command/finance/accounting` | Command | ADMIN | coming-soon | coming-soon | General Ledger | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_accounting-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_accounting-admin-390.jpg) |  |
| 158 | `/command/finance/contracts` | Command | ADMIN | coming-soon | coming-soon | Contracts | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_contracts-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_contracts-admin-390.jpg) |  |
| 159 | `/command/finance/expenses` | Command | ADMIN | coming-soon | coming-soon | Corporate Expenses | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_expenses-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_expenses-admin-390.jpg) |  |
| 160 | `/command/finance/forecast` | Command | ADMIN | coming-soon | coming-soon | Forecasting | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_forecast-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_forecast-admin-390.jpg) |  |
| 161 | `/command/finance/integrations` | Command | ADMIN | coming-soon | coming-soon | Financial Integrations | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_integrations-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_integrations-admin-390.jpg) |  |
| 162 | `/command/finance/invoices` | Command | ADMIN | coming-soon | coming-soon | Invoices | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_invoices-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_invoices-admin-390.jpg) |  |
| 163 | `/command/finance/payouts` | Command | ADMIN | coming-soon | coming-soon | Payouts | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_payouts-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_payouts-admin-390.jpg) |  |
| 164 | `/command/finance/payroll` | Command | ADMIN | coming-soon | coming-soon | Corporate Payroll | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_payroll-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_payroll-admin-390.jpg) |  |
| 165 | `/command/finance/profitability` | Command | ADMIN | coming-soon | coming-soon | Profitability | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_profitability-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_profitability-admin-390.jpg) |  |
| 166 | `/command/finance/receivables` | Command | ADMIN | coming-soon | coming-soon | Enterprise Receivables | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_receivables-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_receivables-admin-390.jpg) |  |
| 167 | `/command/finance/reports` | Command | ADMIN | coming-soon | coming-soon | Financial Reports | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_reports-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_reports-admin-390.jpg) |  |
| 168 | `/command/finance/revenue` | Command | ADMIN | coming-soon | coming-soon | Revenue | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_revenue-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_revenue-admin-390.jpg) |  |
| 169 | `/command/finance/revenue-recognition` | Command | ADMIN | coming-soon | coming-soon | Revenue Recognition | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_revenue-recognition-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_revenue-recognition-admin-390.jpg) |  |
| 170 | `/command/finance/settlements` | Command | ADMIN | coming-soon | coming-soon | Settlement Reconciliation | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_settlements-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_settlements-admin-390.jpg) |  |
| 171 | `/command/finance/subscriptions` | Command | ADMIN | coming-soon | coming-soon | Subscription Management | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_subscriptions-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_subscriptions-admin-390.jpg) |  |
| 172 | `/command/finance/tax` | Command | ADMIN | coming-soon | coming-soon | Tax & Compliance | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_tax-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_tax-admin-390.jpg) |  |
| 173 | `/command/finance/teacher-payables` | Command | ADMIN | coming-soon | coming-soon | Teacher Payables | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_teacher-payables-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_teacher-payables-admin-390.jpg) |  |
| 174 | `/command/finance/transactions` | Command | ADMIN | coming-soon | coming-soon | Payment Transactions Centre | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_finance_transactions-admin-1440.jpg) [p](../evidence/route-crawl/command_finance_transactions-admin-390.jpg) |  |
| 175 | `/command/institutions` | Command | ADMIN | coming-soon | coming-soon | Schools | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_institutions-admin-1440.jpg) [p](../evidence/route-crawl/command_institutions-admin-390.jpg) |  |
| 176 | `/command/ops` | Command | ADMIN | coming-soon | coming-soon | Operations | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_ops-admin-1440.jpg) [p](../evidence/route-crawl/command_ops-admin-390.jpg) |  |
| 177 | `/command/overview` | Command | ADMIN | coming-soon | coming-soon | Executive Overview | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_overview-admin-1440.jpg) [p](../evidence/route-crawl/command_overview-admin-390.jpg) |  |
| 178 | `/command/payouts` | Command | ADMIN | redirect-elsewhere | redirect-elsewhere | Payouts | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_payouts-admin-1440.jpg) [p](../evidence/route-crawl/command_payouts-admin-390.jpg) | Redirects to /command/finance/payouts (Coming soon there). |
| 179 | `/command/revenue` | Command | ADMIN | redirect-elsewhere | redirect-elsewhere | Revenue | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_revenue-admin-1440.jpg) [p](../evidence/route-crawl/command_revenue-admin-390.jpg) | Redirects to /command/finance/revenue (Coming soon there). |
| 180 | `/command/security` | Command | ADMIN | coming-soon | coming-soon | Security | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_security-admin-1440.jpg) [p](../evidence/route-crawl/command_security-admin-390.jpg) |  |
| 181 | `/command/security/audit-logs` | Command | ADMIN | coming-soon | coming-soon | Audit Logs | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_security_audit-logs-admin-1440.jpg) [p](../evidence/route-crawl/command_security_audit-logs-admin-390.jpg) |  |
| 182 | `/command/security/data-requests` | Command | ADMIN | coming-soon | coming-soon | Data Requests | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_security_data-requests-admin-1440.jpg) [p](../evidence/route-crawl/command_security_data-requests-admin-390.jpg) |  |
| 183 | `/command/security/support` | Command | ADMIN | coming-soon | coming-soon | Support & Escalations | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_security_support-admin-1440.jpg) [p](../evidence/route-crawl/command_security_support-admin-390.jpg) |  |
| 184 | `/command/trust` | Command | ADMIN | coming-soon | coming-soon | Trust and safety | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_trust-admin-1440.jpg) [p](../evidence/route-crawl/command_trust-admin-390.jpg) |  |
| 185 | `/command/trust-queue` | Command | ADMIN | coming-soon | coming-soon | Verification Queue | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/command_trust-queue-admin-1440.jpg) [p](../evidence/route-crawl/command_trust-queue-admin-390.jpg) |  |
| 186 | `/curriculum` | Shared signed-in | ADMIN | real-content | real-content | Curriculum | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/curriculum-admin-1440.jpg) [p](../evidence/route-crawl/curriculum-admin-390.jpg) |  |
| 187 | `/inbox` | Shared signed-in | ADMIN | empty-state | empty-state | Notifications | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/inbox-admin-1440.jpg) [p](../evidence/route-crawl/inbox-admin-390.jpg) | 'You're all caught up' — plausible. |
| 188 | `/learn/library` | Learner | ADMIN | empty-state | empty-state | Library | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/learn_library-admin-1440.jpg) [p](../evidence/route-crawl/learn_library-admin-390.jpg) | 'The library is empty for now' — plausible: admin account has no school; but Command home offers 'Library moderation'. |
| 189 | `/learn/live` | Learner | ADMIN | empty-state | empty-state | Classes | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/learn_live-admin-1440.jpg) [p](../evidence/route-crawl/learn_live-admin-390.jpg) | 'Nothing scheduled yet' — plausible for a Maple staff account with no school. |
| 190 | `/more` | Shared signed-in | ADMIN | real-content | real-content | More | Y/Y | 1/1 | 403 GET /api/v1/access/ | [d](../evidence/route-crawl/more-admin-1440.jpg) [p](../evidence/route-crawl/more-admin-390.jpg) |  |
| 191 | `/@sarah-kimani` | Public | NONE | coming-soon | coming-soon | Teacher | N/N | 1/0 | — | [d](../evidence/route-crawl/@sarah-kimani-none-1440.jpg) [p](../evidence/route-crawl/@sarah-kimani-none-390.jpg) |  |
| 192 | `/@nobody-here-zz` (invalid) | Public | NONE | coming-soon | coming-soon | Teacher | N/N | 1/0 | — | [d](../evidence/route-crawl/@nobody-here-zz-none-1440.jpg) [p](../evidence/route-crawl/@nobody-here-zz-none-390.jpg) |  |
| 193 | `/not-a-real-page` (invalid) | Public | NONE | not-found | not-found | (none) | N/N | 0/0 | — | [d](../evidence/route-crawl/not-a-real-page-none-1440.jpg) [p](../evidence/route-crawl/not-a-real-page-none-390.jpg) |  |
| 194 | `/about` | Public | NONE | coming-soon | coming-soon | Maple Online School | N/N | 1/0 | — | [d](../evidence/route-crawl/about-none-1440.jpg) [p](../evidence/route-crawl/about-none-390.jpg) |  |
| 195 | `/activate` | Public | NONE | real-content | real-content | Activate your account | N/N | 2/0 | — | [d](../evidence/route-crawl/activate-none-1440.jpg) [p](../evidence/route-crawl/activate-none-390.jpg) | Working page: 'This link is missing its code.' is the correct answer for a bare /activate (no code in the link). |
| 196 | `/claim-child` | Public | NONE | coming-soon | coming-soon | Claim your child | N/N | 1/0 | — | [d](../evidence/route-crawl/claim-child-none-1440.jpg) [p](../evidence/route-crawl/claim-child-none-390.jpg) |  |
| 197 | `/consent` | Public | NONE | coming-soon | coming-soon | Your consent | N/N | 2/1 | — | [d](../evidence/route-crawl/consent-none-1440.jpg) [p](../evidence/route-crawl/consent-none-390.jpg) |  |
| 198 | `/courses/complete-mathematics-primary-7` | Public | NONE | coming-soon | coming-soon | Subject | N/N | 1/0 | — | [d](../evidence/route-crawl/courses_complete-mathematics-primary-7-none-1440.jpg) [p](../evidence/route-crawl/courses_complete-mathematics-primary-7-none-390.jpg) |  |
| 199 | `/courses/zzz-none` (invalid) | Public | NONE | coming-soon | coming-soon | Subject | N/N | 1/0 | — | [d](../evidence/route-crawl/courses_zzz-none-none-1440.jpg) [p](../evidence/route-crawl/courses_zzz-none-none-390.jpg) |  |
| 200 | `/curriculums` | Public | NONE | real-content | real-content | Lessons mapped to the curriculum you sit | N/N | 2/0 | — | [d](../evidence/route-crawl/curriculums-none-1440.jpg) [p](../evidence/route-crawl/curriculums-none-390.jpg) |  |
| 201 | `/digest` | Public | NONE | coming-soon | coming-soon | This week at school | N/N | 2/1 | — | [d](../evidence/route-crawl/digest-none-1440.jpg) [p](../evidence/route-crawl/digest-none-390.jpg) |  |
| 202 | `/event` | Public | NONE | coming-soon | coming-soon | Live event | N/N | 2/1 | — | [d](../evidence/route-crawl/event-none-1440.jpg) [p](../evidence/route-crawl/event-none-390.jpg) |  |
| 203 | `/explore` | Public | NONE | coming-soon | coming-soon | Explore | N/N | 1/0 | — | [d](../evidence/route-crawl/explore-none-1440.jpg) [p](../evidence/route-crawl/explore-none-390.jpg) |  |
| 204 | `/forgot-password` | Public | NONE | real-content | real-content | Reset your password | N/N | 2/0 | — | [d](../evidence/route-crawl/forgot-password-none-1440.jpg) [p](../evidence/route-crawl/forgot-password-none-390.jpg) |  |
| 205 | `/get-started` | Public | NONE | coming-soon | coming-soon | Let's set up Maple for you | N/N | 1/0 | — | [d](../evidence/route-crawl/get-started-none-1440.jpg) [p](../evidence/route-crawl/get-started-none-390.jpg) |  |
| 206 | `/guardian-consent` | Public | NONE | coming-soon | coming-soon | Guardian consent | N/N | 1/0 | — | [d](../evidence/route-crawl/guardian-consent-none-1440.jpg) [p](../evidence/route-crawl/guardian-consent-none-390.jpg) |  |
| 207 | `/help` | Public | NONE | coming-soon | coming-soon | Help | N/N | 2/1 | — | [d](../evidence/route-crawl/help-none-1440.jpg) [p](../evidence/route-crawl/help-none-390.jpg) |  |
| 208 | `/live/p7-maths-revision-bootcamp` | Public | NONE | coming-soon | coming-soon | Live class | N/N | 1/0 | — | [d](../evidence/route-crawl/live_p7-maths-revision-bootcamp-none-1440.jpg) [p](../evidence/route-crawl/live_p7-maths-revision-bootcamp-none-390.jpg) |  |
| 209 | `/live/zzz-none` (invalid) | Public | NONE | coming-soon | coming-soon | Live class | N/N | 1/0 | — | [d](../evidence/route-crawl/live_zzz-none-none-1440.jpg) [p](../evidence/route-crawl/live_zzz-none-none-390.jpg) |  |
| 210 | `/p/digest/eyJjaGlsZCI6ImFpc2hhLW5hbXV0ZW…` | Public | NONE | coming-soon | coming-soon | Weekly digest | N/N | 1/0 | — | [d](../evidence/route-crawl/p_digest_eyJjaGlsZCI6ImFpc2hhLW5hbXV0ZWJpIiwid2VlayI6IjIwMjYtMTEtMDIiLCJleHAiOjE-none-1440.jpg) [p](../evidence/route-crawl/p_digest_eyJjaGlsZCI6ImFpc2hhLW5hbXV0ZWJpIiwid2VlayI6IjIwMjYtMTEtMDIiLCJleHAiOjE-none-390.jpg) |  |
| 211 | `/p/digest/bad-token` (invalid) | Public | NONE | not-found | not-found | (none) | N/N | 1/0 | — | [d](../evidence/route-crawl/p_digest_bad-token-none-1440.jpg) [p](../evidence/route-crawl/p_digest_bad-token-none-390.jpg) |  |
| 212 | `/past-papers/uneb-uce/mathematics/2025` | Public | NONE | coming-soon | coming-soon | Past paper | N/N | 1/0 | — | [d](../evidence/route-crawl/past-papers_uneb-uce_mathematics_2025-none-1440.jpg) [p](../evidence/route-crawl/past-papers_uneb-uce_mathematics_2025-none-390.jpg) |  |
| 213 | `/past-papers/zz/zz/1900` (invalid) | Public | NONE | coming-soon | coming-soon | Past paper | N/N | 1/0 | — | [d](../evidence/route-crawl/past-papers_zz_zz_1900-none-1440.jpg) [p](../evidence/route-crawl/past-papers_zz_zz_1900-none-390.jpg) |  |
| 214 | `/pay` | Public | NONE | coming-soon | coming-soon | Pay school fees | N/N | 2/1 | — | [d](../evidence/route-crawl/pay-none-1440.jpg) [p](../evidence/route-crawl/pay-none-390.jpg) |  |
| 215 | `/pay/eyJpbnZvaWNlIjoiSU5WLTIwMjYtMDAwNDU…` | Public | NONE | coming-soon | coming-soon | Payment | N/N | 1/0 | — | [d](../evidence/route-crawl/pay_eyJpbnZvaWNlIjoiSU5WLTIwMjYtMDAwNDU4IiwiZXhwIjoxNzk0ODYyNzQwMDAwfQ_demo-sign-none-1440.jpg) [p](../evidence/route-crawl/pay_eyJpbnZvaWNlIjoiSU5WLTIwMjYtMDAwNDU4IiwiZXhwIjoxNzk0ODYyNzQwMDAwfQ_demo-sign-none-390.jpg) |  |
| 216 | `/pay/bad-token` (invalid) | Public | NONE | not-found | not-found | (none) | N/N | 2/0 | — | [d](../evidence/route-crawl/pay_bad-token-none-1440.jpg) [p](../evidence/route-crawl/pay_bad-token-none-390.jpg) |  |
| 217 | `/pricing` | Public | NONE | coming-soon | coming-soon | Maple Online School | N/N | 1/0 | — | [d](../evidence/route-crawl/pricing-none-1440.jpg) [p](../evidence/route-crawl/pricing-none-390.jpg) |  |
| 218 | `/privacy` | Public | NONE | coming-soon | coming-soon | Maple Online School | N/N | 1/0 | — | [d](../evidence/route-crawl/privacy-none-1440.jpg) [p](../evidence/route-crawl/privacy-none-390.jpg) |  |
| 219 | `/qr-login` | Public | NONE | coming-soon | coming-soon | Classroom login | N/N | 1/0 | — | [d](../evidence/route-crawl/qr-login-none-1440.jpg) [p](../evidence/route-crawl/qr-login-none-390.jpg) |  |
| 220 | `/qr-sign-in` | Public | NONE | coming-soon | coming-soon | Sign in with your phone | N/N | 2/1 | — | [d](../evidence/route-crawl/qr-sign-in-none-1440.jpg) [p](../evidence/route-crawl/qr-sign-in-none-390.jpg) |  |
| 221 | `/reset-password` | Public | NONE | real-content | real-content | Choose a new password | N/N | 2/0 | — | [d](../evidence/route-crawl/reset-password-none-1440.jpg) [p](../evidence/route-crawl/reset-password-none-390.jpg) |  |
| 222 | `/schools` | Public | NONE | coming-soon | coming-soon | For schools | N/N | 1/0 | — | [d](../evidence/route-crawl/schools-none-1440.jpg) [p](../evidence/route-crawl/schools-none-390.jpg) |  |
| 223 | `/schools/pricing` | Public | NONE | coming-soon | coming-soon | Pricing for schools | N/N | 1/0 | — | [d](../evidence/route-crawl/schools_pricing-none-1440.jpg) [p](../evidence/route-crawl/schools_pricing-none-390.jpg) |  |
| 224 | `/shorts` | Public | NONE | coming-soon | coming-soon | Maple Shorts | N/N | 1/0 | — | [d](../evidence/route-crawl/shorts-none-1440.jpg) [p](../evidence/route-crawl/shorts-none-390.jpg) |  |
| 225 | `/sign-in` | Public | NONE | real-content | real-content | (none) | N/N | 1/0 | — | [d](../evidence/route-crawl/sign-in-none-1440.jpg) [p](../evidence/route-crawl/sign-in-none-390.jpg) |  |
| 226 | `/sign-up` | Public | NONE | real-content | real-content | (none) | N/N | 2/0 | — | [d](../evidence/route-crawl/sign-up-none-1440.jpg) [p](../evidence/route-crawl/sign-up-none-390.jpg) |  |
| 227 | `/teachers` | Public | NONE | coming-soon | coming-soon | Maple Online School | N/N | 1/0 | — | [d](../evidence/route-crawl/teachers-none-1440.jpg) [p](../evidence/route-crawl/teachers-none-390.jpg) |  |
| 228 | `/terms` | Public | NONE | coming-soon | coming-soon | Maple Online School | N/N | 1/0 | — | [d](../evidence/route-crawl/terms-none-1440.jpg) [p](../evidence/route-crawl/terms-none-390.jpg) |  |
| 229 | `/universities` | Public | NONE | coming-soon | coming-soon | Universities & Programs | N/N | 1/0 | — | [d](../evidence/route-crawl/universities-none-1440.jpg) [p](../evidence/route-crawl/universities-none-390.jpg) |  |
| 230 | `/universities/kampala-lakes-university` | Public | NONE | coming-soon | coming-soon | University profile | N/N | 1/0 | — | [d](../evidence/route-crawl/universities_kampala-lakes-university-none-1440.jpg) [p](../evidence/route-crawl/universities_kampala-lakes-university-none-390.jpg) |  |
| 231 | `/universities/zzz-none` (invalid) | Public | NONE | coming-soon | coming-soon | University profile | N/N | 1/0 | — | [d](../evidence/route-crawl/universities_zzz-none-none-1440.jpg) [p](../evidence/route-crawl/universities_zzz-none-none-390.jpg) |  |
| 232 | `/verify` | Public | NONE | coming-soon | coming-soon | Check a certificate | N/N | 2/1 | — | [d](../evidence/route-crawl/verify-none-1440.jpg) [p](../evidence/route-crawl/verify-none-390.jpg) |  |
| 233 | `/welcome` | Public | NONE | coming-soon | coming-soon | Maple Online School | N/N | 1/0 | — | [d](../evidence/route-crawl/welcome-none-1440.jpg) [p](../evidence/route-crawl/welcome-none-390.jpg) |  |


## 5. Menu links

Each item of each portal's **real** menu (`menus.json` `real`), clicked from `/` after setting `window.__auditMarker = 1`. SPA = the marker survived, so no full reload. Then browser Back. "back→blank" on a phone sheet Home click, and Home rows generally, are a harness artefact: clicking Home while on `/` pushes no history entry, so Back steps out of the app's history. ADMIN on phone has three tabs and no More sheet. Result: **36/36 items land on their own href at both widths, with no reload and no "Coming soon"**. The one failure is the learner's Library on phone, which crashes (RT-001).

| Portal | Item | href | Desktop: landed / reload? / Coming soon? / Back | Phone tab | Phone More sheet |
|---|---|---|---|---|---|
| learner | Home | `/` | / · SPA · back→/ | / · SPA · back→/ | / · SPA · back→blank |
| learner | Live Classes | `/learn/live` | /learn/live · SPA · back→/ | /learn/live · SPA · back→/ | /learn/live · SPA · back→/ |
| learner | Assignments | `/learn/assignments` | /learn/assignments · SPA · back→/ | /learn/assignments · SPA · back→/ | /learn/assignments · SPA · back→/ |
| learner | Library | `/learn/library` | /learn/library · SPA · back→/ | — | /learn/library · SPA · **CRASH** · back→/ |
| learner | School Network | `/network` | /network · SPA · back→/ | — | /network · SPA · back→/ |
| learner | Fees | `/fees` | /fees · SPA · back→/ | — | /fees · SPA · back→/ |
| learner | Curriculum | `/curriculum` | /curriculum · SPA · back→/ | — | /curriculum · SPA · back→/ |
| teacher | Home | `/` | / · SPA · back→/ | / · SPA · back→/ | / · SPA · back→blank |
| teacher | Lessons | `/learn/live` | /learn/live · SPA · back→/ | /learn/live · SPA · back→/ | /learn/live · SPA · back→/ |
| teacher | Messages | `/messages` | /messages · SPA · back→/ | /messages · SPA · back→/ | /messages · SPA · back→/ |
| teacher | Marking | `/teach/grading` | /teach/grading · SPA · back→/ | /teach/grading · SPA · back→/ | /teach/grading · SPA · back→/ |
| teacher | Library | `/learn/library` | /learn/library · SPA · back→/ | — | /learn/library · SPA · back→/ |
| teacher | Curriculum | `/curriculum` | /curriculum · SPA · back→/ | — | /curriculum · SPA · back→/ |
| parent | Family | `/` | / · SPA · back→/ | / · SPA · back→/ | / · SPA · back→blank |
| parent | Messages | `/messages` | /messages · SPA · back→/ | /messages · SPA · back→/ | /messages · SPA · back→/ |
| parent | Fees | `/fees` | /fees · SPA · back→/ | /fees · SPA · back→/ | /fees · SPA · back→/ |
| parent | Lessons | `/learn/live` | /learn/live · SPA · back→/ | /learn/live · SPA · back→/ | /learn/live · SPA · back→/ |
| parent | Library | `/learn/library` | /learn/library · SPA · back→/ | — | /learn/library · SPA · back→/ |
| parent | Attendance | `/family/attendance` | /family/attendance · SPA · back→/ | — | /family/attendance · SPA · back→/ |
| parent | Settings | `/family/settings` | /family/settings · SPA · back→/ | — | /family/settings · SPA · back→/ |
| school | Dashboard | `/` | / · SPA · back→/ | / · SPA · back→/ | / · SPA · back→blank |
| school | Set-up | `/admin/onboarding` | /admin/onboarding · SPA · back→/ | /admin/onboarding · SPA · back→/ | /admin/onboarding · SPA · back→/ |
| school | Fees | `/fees` | /fees · SPA · back→/ | /fees · SPA · back→/ | /fees · SPA · back→/ |
| school | Lessons | `/learn/live` | /learn/live · SPA · back→/ | /learn/live · SPA · back→/ | /learn/live · SPA · back→/ |
| school | Library | `/learn/library` | /learn/library · SPA · back→/ | — | /learn/library · SPA · back→/ |
| school | Messages | `/messages` | /messages · SPA · back→/ | — | /messages · SPA · back→/ |
| school | Curriculum | `/curriculum` | /curriculum · SPA · back→/ | — | /curriculum · SPA · back→/ |
| school | Rosters | `/admin/rosters` | /admin/rosters · SPA · back→/ | — | /admin/rosters · SPA · back→/ |
| school | Timetable | `/admin/timetable` | /admin/timetable · SPA · back→/ | — | /admin/timetable · SPA · back→/ |
| school | Attendance | `/admin/attendance` | /admin/attendance · SPA · back→/ | — | /admin/attendance · SPA · back→/ |
| school | Report cards | `/admin/report-cards` | /admin/report-cards · SPA · back→/ | — | /admin/report-cards · SPA · back→/ |
| school | Academic year | `/admin/academics` | /admin/academics · SPA · back→/ | — | /admin/academics · SPA · back→/ |
| school | Student ledger | `/admin/finance/ledger` | /admin/finance/ledger · SPA · back→/ | — | /admin/finance/ledger · SPA · back→/ |
| command | Overview | `/` | / · SPA · back→/ | / · SPA · back→/ | not in this menu |
| command | Curriculum | `/curriculum` | /curriculum · SPA · back→/ | /curriculum · SPA · back→/ | not in this menu |
| command | Library | `/learn/library` | /learn/library · SPA · back→/ | /learn/library · SPA · back→/ | not in this menu |


## 6. Design-only gap: "Coming soon" here, a full page in the sample build

Every route that shows "Coming soon" on the real build (one real id each) was opened at `http://localhost:8083<route>?as=<portal>`. "Full designed page" = no Coming soon, at least 400 characters of content. "Thin" = the sample build itself has little there (e.g. full-screen rooms, or a sample id that doesn't match the API's).

117 = the 112 "Coming soon" route files from section 3, plus the 4 redirect aliases that end on a "Coming soon" page (`/admin/accounting`, `/command/payouts`, `/command/revenue`, `/learn/library/read`), plus `/plans`, which is "Coming soon" for the parent only (RT-002).

| Portal | Real build "Coming soon" routes | Sample build: full designed page | Sample: thin | Sample: also Coming soon |
|---|---|---|---|---|
| Learner | 22 | 19 | 3 | 0 |
| Teacher | 17 | 17 | 0 | 0 |
| Parent | 2 | 2 | 0 | 0 |
| School | 10 | 10 | 0 | 0 |
| Command | 33 | 33 | 0 | 0 |
| Shared signed-in | 4 | 4 | 0 | 0 |
| Public | 29 | 29 | 0 | 0 |
| **All** | **117** | **114** | **3** | **0** |

<details><summary>Every route compared</summary>

| Route | Portal | Opened as | Sample build shows | h1 in sample | Screenshot |
|---|---|---|---|---|---|
| `/checkout` | Shared signed-in | STUDENT | full designed page (1344 chars) | Checkout | [img](../evidence/route-crawl/sample-checkout-learner-1440.jpg) |
| `/classroom/[slug]` | Learner | STUDENT | full designed page (2077 chars) | (none) | [img](../evidence/route-crawl/sample-classroom_p7-maths-revision-bootcamp-learner-1440.jpg) |
| `/copilot` | Shared signed-in | STUDENT | full designed page (1494 chars) | Ask Maple | [img](../evidence/route-crawl/sample-copilot-learner-1440.jpg) |
| `/counseling/[session]` | Learner | STUDENT | thin / not a full page (102 chars) | (none) | [img](../evidence/route-crawl/sample-counseling_1-learner-1440.jpg) |
| `/learn/account` | Learner | STUDENT | full designed page (1295 chars) | Profile | [img](../evidence/route-crawl/sample-learn_account-learner-1440.jpg) |
| `/learn/billing` | Learner | STUDENT | full designed page (3097 chars) | Billing & Subscriptions | [img](../evidence/route-crawl/sample-learn_billing-learner-1440.jpg) |
| `/learn/careers` | Learner | STUDENT | full designed page (2900 chars) | Discover Your Path. Build Your Future. | [img](../evidence/route-crawl/sample-learn_careers-learner-1440.jpg) |
| `/learn/course` | Learner | STUDENT | full designed page (2953 chars) | Fractions and Decimals | [img](../evidence/route-crawl/sample-learn_course-learner-1440.jpg) |
| `/learn/explore` | Learner | STUDENT | full designed page (4405 chars) | Explore & Learn | [img](../evidence/route-crawl/sample-learn_explore-learner-1440.jpg) |
| `/learn/lesson` | Learner | STUDENT | full designed page (1818 chars) | Lesson | [img](../evidence/route-crawl/sample-learn_lesson-learner-1440.jpg) |
| `/learn/lessons` | Learner | STUDENT | full designed page (2823 chars) | Video Lessons | [img](../evidence/route-crawl/sample-learn_lessons-learner-1440.jpg) |
| `/learn/library/[id]` | Learner | STUDENT | thin / not a full page (226 chars) | (none) | [img](../evidence/route-crawl/sample-learn_library_2432763a-2856-43e8-bb71-58eef6c8661b-learner-1440.jpg) |
| `/learn/library/read` | Learner | STUDENT | full designed page (2379 chars) | (none) | [img](../evidence/route-crawl/sample-learn_library_read-learner-1440.jpg) |
| `/learn/live-room` | Learner | STUDENT | full designed page (2077 chars) | (none) | [img](../evidence/route-crawl/sample-learn_live-room-learner-1440.jpg) |
| `/learn/offline` | Learner | STUDENT | full designed page (1412 chars) | Offline | [img](../evidence/route-crawl/sample-learn_offline-learner-1440.jpg) |
| `/learn/paper` | Learner | STUDENT | full designed page (2190 chars) | UCE Mathematics - 2023 Paper 1 | [img](../evidence/route-crawl/sample-learn_paper-learner-1440.jpg) |
| `/learn/passport` | Learner | STUDENT | full designed page (1724 chars) | Learning Passport | [img](../evidence/route-crawl/sample-learn_passport-learner-1440.jpg) |
| `/learn/past-papers` | Learner | STUDENT | full designed page (1486 chars) | Past papers | [img](../evidence/route-crawl/sample-learn_past-papers-learner-1440.jpg) |
| `/learn/plan` | Learner | STUDENT | full designed page (3021 chars) | My Personalized Learning Plan | [img](../evidence/route-crawl/sample-learn_plan-learner-1440.jpg) |
| `/learn/progress` | Learner | STUDENT | full designed page (3045 chars) | My Learning Progress | [img](../evidence/route-crawl/sample-learn_progress-learner-1440.jpg) |
| `/learn/projects` | Learner | STUDENT | full designed page (4394 chars) | Projects | [img](../evidence/route-crawl/sample-learn_projects-learner-1440.jpg) |
| `/learn/shorts` | Learner | STUDENT | full designed page (1487 chars) | Maple Shorts | [img](../evidence/route-crawl/sample-learn_shorts-learner-1440.jpg) |
| `/learn/squads` | Learner | STUDENT | full designed page (2106 chars) | O-Level Maths Crew | [img](../evidence/route-crawl/sample-learn_squads-learner-1440.jpg) |
| `/learn/squads/[id]` | Learner | STUDENT | thin / not a full page (272 chars) | (none) | [img](../evidence/route-crawl/sample-learn_squads_1-learner-1440.jpg) |
| `/report-concern` | Shared signed-in | STUDENT | full designed page (1323 chars) | Report a concern | [img](../evidence/route-crawl/sample-report-concern-learner-1440.jpg) |
| `/teach/assignments` | Teacher | TEACHER | full designed page (3369 chars) | (none) | [img](../evidence/route-crawl/sample-teach_assignments-teacher-1440.jpg) |
| `/teach/assignments/new` | Teacher | TEACHER | full designed page (3369 chars) | (none) | [img](../evidence/route-crawl/sample-teach_assignments_new-teacher-1440.jpg) |
| `/teach/attendance` | Teacher | TEACHER | full designed page (2815 chars) | (none) | [img](../evidence/route-crawl/sample-teach_attendance-teacher-1440.jpg) |
| `/teach/attendance/[sessionId]` | Teacher | TEACHER | full designed page (2815 chars) | (none) | [img](../evidence/route-crawl/sample-teach_attendance_1-teacher-1440.jpg) |
| `/teach/calendar` | Teacher | TEACHER | full designed page (3642 chars) | My Calendar | [img](../evidence/route-crawl/sample-teach_calendar-teacher-1440.jpg) |
| `/teach/class-spaces` | Teacher | TEACHER | full designed page (3055 chars) | (none) | [img](../evidence/route-crawl/sample-teach_class-spaces-teacher-1440.jpg) |
| `/teach/course-editor` | Teacher | TEACHER | full designed page (2580 chars) | O-Level Mathematics | [img](../evidence/route-crawl/sample-teach_course-editor-teacher-1440.jpg) |
| `/teach/earnings` | Teacher | TEACHER | full designed page (3207 chars) | (none) | [img](../evidence/route-crawl/sample-teach_earnings-teacher-1440.jpg) |
| `/teach/host` | Teacher | TEACHER | full designed page (1758 chars) | (none) | [img](../evidence/route-crawl/sample-teach_host-teacher-1440.jpg) |
| `/teach/learners` | Teacher | TEACHER | full designed page (3325 chars) | (none) | [img](../evidence/route-crawl/sample-teach_learners-teacher-1440.jpg) |
| `/teach/library` | Teacher | TEACHER | full designed page (3397 chars) | (none) | [img](../evidence/route-crawl/sample-teach_library-teacher-1440.jpg) |
| `/teach/live-host/[sessionId]` | Teacher | TEACHER | full designed page (1758 chars) | (none) | [img](../evidence/route-crawl/sample-teach_live-host_1-teacher-1440.jpg) |
| `/teach/new-session` | Teacher | TEACHER | full designed page (4918 chars) | My Calendar | [img](../evidence/route-crawl/sample-teach_new-session-teacher-1440.jpg) |
| `/teach/shorts` | Teacher | TEACHER | full designed page (1348 chars) | Shorts creator | [img](../evidence/route-crawl/sample-teach_shorts-teacher-1440.jpg) |
| `/teach/storefront` | Teacher | TEACHER | full designed page (3545 chars) | (none) | [img](../evidence/route-crawl/sample-teach_storefront-teacher-1440.jpg) |
| `/teach/studio` | Teacher | TEACHER | full designed page (3581 chars) | Create a New Subject with AI | [img](../evidence/route-crawl/sample-teach_studio-teacher-1440.jpg) |
| `/teach/verification` | Teacher | TEACHER | full designed page (3598 chars) | (none) | [img](../evidence/route-crawl/sample-teach_verification-teacher-1440.jpg) |
| `/family/academics` | Parent | PARENT | full designed page (2360 chars) | Academics | [img](../evidence/route-crawl/sample-family_academics-parent-1440.jpg) |
| `/family/approvals` | Parent | PARENT | full designed page (1421 chars) | Approvals | [img](../evidence/route-crawl/sample-family_approvals-parent-1440.jpg) |
| `/plans` | Shared signed-in | PARENT | full designed page (771 chars) | Pricing | [img](../evidence/route-crawl/sample-plans-parent-1440.jpg) |
| `/admin/accounting` | School | INSTITUTION | full designed page (3114 chars) | Accounting & Financial Management | [img](../evidence/route-crawl/sample-admin_accounting-school-1440.jpg) |
| `/admin/admissions` | School | INSTITUTION | full designed page (2741 chars) | (none) | [img](../evidence/route-crawl/sample-admin_admissions-school-1440.jpg) |
| `/admin/finance/accounting` | School | INSTITUTION | full designed page (3114 chars) | Accounting & Financial Management | [img](../evidence/route-crawl/sample-admin_finance_accounting-school-1440.jpg) |
| `/admin/finance/chart-of-accounts` | School | INSTITUTION | full designed page (3630 chars) | Chart of Accounts | [img](../evidence/route-crawl/sample-admin_finance_chart-of-accounts-school-1440.jpg) |
| `/admin/finance/journal-entries` | School | INSTITUTION | full designed page (3498 chars) | Journal Entries | [img](../evidence/route-crawl/sample-admin_finance_journal-entries-school-1440.jpg) |
| `/admin/growth` | School | INSTITUTION | full designed page (2586 chars) | (none) | [img](../evidence/route-crawl/sample-admin_growth-school-1440.jpg) |
| `/admin/scan` | School | INSTITUTION | full designed page (473 chars) | (none) | [img](../evidence/route-crawl/sample-admin_scan-school-1440.jpg) |
| `/admin/school-profile` | School | INSTITUTION | full designed page (2476 chars) | (none) | [img](../evidence/route-crawl/sample-admin_school-profile-school-1440.jpg) |
| `/admin/settings` | School | INSTITUTION | full designed page (3913 chars) | Settings | [img](../evidence/route-crawl/sample-admin_settings-school-1440.jpg) |
| `/admin/subscription` | School | INSTITUTION | full designed page (1969 chars) | Subscription & Billing | [img](../evidence/route-crawl/sample-admin_subscription-school-1440.jpg) |
| `/command/communications` | Command | ADMIN | full designed page (3638 chars) | Communications | [img](../evidence/route-crawl/sample-command_communications-command-1440.jpg) |
| `/command/communications/announcements` | Command | ADMIN | full designed page (3476 chars) | Announcements | [img](../evidence/route-crawl/sample-command_communications_announcements-command-1440.jpg) |
| `/command/communications/broadcasts` | Command | ADMIN | full designed page (3245 chars) | Broadcasts | [img](../evidence/route-crawl/sample-command_communications_broadcasts-command-1440.jpg) |
| `/command/curricula` | Command | ADMIN | full designed page (3741 chars) | Global Curriculum & Living Past-Paper Ma | [img](../evidence/route-crawl/sample-command_curricula-command-1440.jpg) |
| `/command/finance/accounting` | Command | ADMIN | full designed page (4023 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_accounting-command-1440.jpg) |
| `/command/finance/contracts` | Command | ADMIN | full designed page (4162 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_contracts-command-1440.jpg) |
| `/command/finance/expenses` | Command | ADMIN | full designed page (3767 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_expenses-command-1440.jpg) |
| `/command/finance/forecast` | Command | ADMIN | full designed page (4499 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_forecast-command-1440.jpg) |
| `/command/finance/integrations` | Command | ADMIN | full designed page (3706 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_integrations-command-1440.jpg) |
| `/command/finance/invoices` | Command | ADMIN | full designed page (4270 chars) | Invoices | [img](../evidence/route-crawl/sample-command_finance_invoices-command-1440.jpg) |
| `/command/finance/payouts` | Command | ADMIN | full designed page (3840 chars) | Teacher Payout Approvals, Disbursals & D | [img](../evidence/route-crawl/sample-command_finance_payouts-command-1440.jpg) |
| `/command/finance/payroll` | Command | ADMIN | full designed page (3694 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_payroll-command-1440.jpg) |
| `/command/finance/profitability` | Command | ADMIN | full designed page (4337 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_profitability-command-1440.jpg) |
| `/command/finance/receivables` | Command | ADMIN | full designed page (3823 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_receivables-command-1440.jpg) |
| `/command/finance/reports` | Command | ADMIN | full designed page (4663 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_reports-command-1440.jpg) |
| `/command/finance/revenue` | Command | ADMIN | full designed page (4121 chars) | Platform Revenue, Escrow & Commission Le | [img](../evidence/route-crawl/sample-command_finance_revenue-command-1440.jpg) |
| `/command/finance/revenue-recognition` | Command | ADMIN | full designed page (4053 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_revenue-recognition-command-1440.jpg) |
| `/command/finance/settlements` | Command | ADMIN | full designed page (4259 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_settlements-command-1440.jpg) |
| `/command/finance/subscriptions` | Command | ADMIN | full designed page (4549 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_subscriptions-command-1440.jpg) |
| `/command/finance/tax` | Command | ADMIN | full designed page (4251 chars) | Tax & Compliance | [img](../evidence/route-crawl/sample-command_finance_tax-command-1440.jpg) |
| `/command/finance/teacher-payables` | Command | ADMIN | full designed page (3482 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_teacher-payables-command-1440.jpg) |
| `/command/finance/transactions` | Command | ADMIN | full designed page (3808 chars) | (none) | [img](../evidence/route-crawl/sample-command_finance_transactions-command-1440.jpg) |
| `/command/institutions` | Command | ADMIN | full designed page (3487 chars) | Institutions & School Onboarding Pipelin | [img](../evidence/route-crawl/sample-command_institutions-command-1440.jpg) |
| `/command/ops` | Command | ADMIN | full designed page (3716 chars) | System Operations, LiveKit Health & Rive | [img](../evidence/route-crawl/sample-command_ops-command-1440.jpg) |
| `/command/overview` | Command | ADMIN | full designed page (3148 chars) | Executive Overview | [img](../evidence/route-crawl/sample-command_overview-command-1440.jpg) |
| `/command/payouts` | Command | ADMIN | full designed page (3840 chars) | Teacher Payout Approvals, Disbursals & D | [img](../evidence/route-crawl/sample-command_payouts-command-1440.jpg) |
| `/command/revenue` | Command | ADMIN | full designed page (4121 chars) | Platform Revenue, Escrow & Commission Le | [img](../evidence/route-crawl/sample-command_revenue-command-1440.jpg) |
| `/command/security` | Command | ADMIN | full designed page (3539 chars) | Security Incidents, RLS Tenant Audit & E | [img](../evidence/route-crawl/sample-command_security-command-1440.jpg) |
| `/command/security/audit-logs` | Command | ADMIN | full designed page (4516 chars) | Audit Logs | [img](../evidence/route-crawl/sample-command_security_audit-logs-command-1440.jpg) |
| `/command/security/data-requests` | Command | ADMIN | full designed page (4368 chars) | Data Requests | [img](../evidence/route-crawl/sample-command_security_data-requests-command-1440.jpg) |
| `/command/security/support` | Command | ADMIN | full designed page (3941 chars) | Support & Escalations | [img](../evidence/route-crawl/sample-command_security_support-command-1440.jpg) |
| `/command/trust` | Command | ADMIN | full designed page (3908 chars) | Trust & Safety | [img](../evidence/route-crawl/sample-command_trust-command-1440.jpg) |
| `/command/trust-queue` | Command | ADMIN | full designed page (4053 chars) | Trust, Safety & Teacher Verification Que | [img](../evidence/route-crawl/sample-command_trust-queue-command-1440.jpg) |
| `/[handle]` | Public | NONE | full designed page (3109 chars) | (none) | [img](../evidence/route-crawl/sample-@sarah-kimani-public-1440.jpg) |
| `/about` | Public | NONE | full designed page (1481 chars) | Quality education. Real progress. A brig | [img](../evidence/route-crawl/sample-about-public-1440.jpg) |
| `/claim-child` | Public | NONE | full designed page (2114 chars) | (none) | [img](../evidence/route-crawl/sample-claim-child-public-1440.jpg) |
| `/consent` | Public | NONE | full designed page (1273 chars) | Your consent | [img](../evidence/route-crawl/sample-consent-public-1440.jpg) |
| `/courses/[slug]` | Public | NONE | full designed page (4015 chars) | Complete Mathematics for Primary 7 (2024 | [img](../evidence/route-crawl/sample-courses_complete-mathematics-primary-7-public-1440.jpg) |
| `/digest` | Public | NONE | full designed page (1203 chars) | This week at school | [img](../evidence/route-crawl/sample-digest-public-1440.jpg) |
| `/event` | Public | NONE | full designed page (1237 chars) | Live event | [img](../evidence/route-crawl/sample-event-public-1440.jpg) |
| `/explore` | Public | NONE | full designed page (2656 chars) | Explore Subjects, Live Classes & Past Pa | [img](../evidence/route-crawl/sample-explore-public-1440.jpg) |
| `/get-started` | Public | NONE | full designed page (1919 chars) | Let’s set up your Maple experience | [img](../evidence/route-crawl/sample-get-started-public-1440.jpg) |
| `/guardian-consent` | Public | NONE | full designed page (2413 chars) | Let’s get your parent or guardian’s perm | [img](../evidence/route-crawl/sample-guardian-consent-public-1440.jpg) |
| `/help` | Public | NONE | full designed page (1306 chars) | Help | [img](../evidence/route-crawl/sample-help-public-1440.jpg) |
| `/live/[slug]` | Public | NONE | full designed page (3597 chars) | Primary 7 Mathematics Revision Bootcamp | [img](../evidence/route-crawl/sample-live_p7-maths-revision-bootcamp-public-1440.jpg) |
| `/p/digest/[token]` | Public | NONE | full designed page (2447 chars) | Weekly Learning Digest | [img](../evidence/route-crawl/sample-p_digest_eyJjaGlsZCI6ImFpc2hhLW5hbXV0ZWJpIiwid2VlayI6IjIwMjYtMTEtMDIiLCJleHAiOjE-public-1440.jpg) |
| `/past-papers/[board]/[subject]/[year]` | Public | NONE | full designed page (2782 chars) | UNEB UCE Mathematics 2025 | [img](../evidence/route-crawl/sample-past-papers_uneb-uce_mathematics_2025-public-1440.jpg) |
| `/pay` | Public | NONE | full designed page (1127 chars) | Pay school fees | [img](../evidence/route-crawl/sample-pay-public-1440.jpg) |
| `/pay/[token]` | Public | NONE | full designed page (2012 chars) | (none) | [img](../evidence/route-crawl/sample-pay_eyJpbnZvaWNlIjoiSU5WLTIwMjYtMDAwNDU4IiwiZXhwIjoxNzk0ODYyNzQwMDAwfQ_demo-sign-public-1440.jpg) |
| `/pricing` | Public | NONE | full designed page (2579 chars) | Simple study passes for every learner | [img](../evidence/route-crawl/sample-pricing-public-1440.jpg) |
| `/privacy` | Public | NONE | full designed page (1642 chars) | Privacy Policy | [img](../evidence/route-crawl/sample-privacy-public-1440.jpg) |
| `/qr-login` | Public | NONE | full designed page (1536 chars) | (none) | [img](../evidence/route-crawl/sample-qr-login-public-1440.jpg) |
| `/qr-sign-in` | Public | NONE | full designed page (1155 chars) | Sign in with your phone | [img](../evidence/route-crawl/sample-qr-sign-in-public-1440.jpg) |
| `/schools` | Public | NONE | full designed page (3512 chars) | (none) | [img](../evidence/route-crawl/sample-schools-public-1440.jpg) |
| `/schools/pricing` | Public | NONE | full designed page (3598 chars) | One Platform. Your Complete Digital Scho | [img](../evidence/route-crawl/sample-schools_pricing-public-1440.jpg) |
| `/shorts` | Public | NONE | full designed page (2180 chars) | Maple Shorts | [img](../evidence/route-crawl/sample-shorts-public-1440.jpg) |
| `/teachers` | Public | NONE | full designed page (1659 chars) | Teach live, sell subjects and get paid o | [img](../evidence/route-crawl/sample-teachers-public-1440.jpg) |
| `/terms` | Public | NONE | full designed page (1662 chars) | Terms of Service | [img](../evidence/route-crawl/sample-terms-public-1440.jpg) |
| `/universities` | Public | NONE | full designed page (3315 chars) | Universities & Programs Directory | [img](../evidence/route-crawl/sample-universities-public-1440.jpg) |
| `/universities/[slug]` | Public | NONE | full designed page (1551 chars) | Kampala Lakes University | [img](../evidence/route-crawl/sample-universities_kampala-lakes-university-public-1440.jpg) |
| `/verify` | Public | NONE | full designed page (1185 chars) | Check a certificate | [img](../evidence/route-crawl/sample-verify-public-1440.jpg) |
| `/welcome` | Public | NONE | full designed page (2882 chars) | A global online school for a brighter fu | [img](../evidence/route-crawl/sample-welcome-public-1440.jpg) |

</details>

The thin results for `/counseling/[session]`, `/learn/library/[id]` and `/learn/squads/[id]` come from opening them with the API's ids, which the sample data doesn't know. All three have designs (e.g. `/learn/library/read` shows the full book reader), so the true design-only gap is the "full" count plus these.



## 7. Dead links

Controls collected on every crawled page: **575** unique (role + label) navigation-like controls (`role=link`, `tab`, `menuitem`, and buttons whose label suggests navigation). After skipping the portal menu items already tested in section 5 and "Sign out", **537** clicks were made, once each, from the first page where the control appeared. Results: navigated 312, in-page-change 119, nothing-happened 75, dialog 14, new-tab 10, write-attempt 6, error 1. Controls were de-duplicated across both widths, so a control seen on desktop was clicked there only: 510 on desktop, 27 on phone. Every non-GET API call was blocked by the harness, so nothing was written; 14 clicks tried to write (opening a notification also marks it read): "Join Project" → PUT /api/v1/network/posts/2/reactions/join/; "Mark all read" → POST /api/v1/inbox/read-all/; "Remind me about Reading Strategies" → POST /api/v1/reminders/; "Remind me about Time Management" → POST /api/v1/reminders/; "Save Lakeview International School" → PUT /api/v1/network/schools/3/save/; "Unread: Assignment graded: Fractions test. You scored 92% on End of Topic Test –" → POST /api/v1/inbox/35/read/; "Unread: Mathematics live class in 2 hours. Ms. Sarah N. scheduled O-Level Mathem" → POST /api/v1/inbox/34/read/; "Unread: New invoice INV-000002. UGX 570,000 for school fees." → POST /api/v1/inbox/3/read/; "Unread: New invoice INV-000004. UGX 570,000 for school fees." → POST /api/v1/inbox/7/read/; "Unread: Payment received · RCT-000002. UGX 400,000 by bank transfer. Thank you." → POST /api/v1/inbox/11/read/; "Unread: Payment received · RCT-000002. UGX 400,000 by bank transfer. Thank you." → POST /api/v1/inbox/12/read/; "Unread: Payment received · RCT-000003. UGX 170,000 by MTN Mobile Money. Thank yo" → POST /api/v1/inbox/24/read/; "Unread: Payment received · RCT-000003. UGX 170,000 by MTN Mobile Money. Thank yo" → POST /api/v1/inbox/25/read/.

**Unique in-app destinations reached: 71. Of these, 32 are dead ends** ("Coming soon", "not part of your account", not-found or error):

| Target | Clicks | What it shows | Who hit it | Example controls (label · page) |
|---|---|---|---|---|
| `/help` | 38 | Coming soon | ADMIN, INSTITUTION, NONE, PARENT, STUDENT, TEACHER | "Accessibility" · /; "Accessibility" · /@sarah-kimani; "Accessibility" · /checkout; "Contact Support" · /; "Contact Support" · /@sarah-kimani; "Contact Support" · /checkout; "FAQs" · /; "FAQs" · /@sarah-kimani; "FAQs" · /checkout; "Help Center" · /; "Help Cent |
| `/learn/schools` | 16 | not part of your account for INSTITUTION; not part of your account for PARENT; not part of your account for TEACHER; works for STUDENT | INSTITUTION, PARENT, STUDENT, TEACHER | "Discover" · /network; "Explore Schools" · /network; "Kampala Hill School" · /network; "My School" · /network; "Opportunities" · /network; "School Profile" · /admin/community; "See all: People to Connect W" · /network; "See all: Teaching Opportunit" · /network |
| `/explore` | 12 | Coming soon | ADMIN, INSTITUTION, NONE, PARENT, STUDENT, TEACHER | "Cambridge subjects: Cambridg" · /curriculums; "Explore" · /not-a-real-page; "KCSE subjects: KCSE and CBC " · /curriculums; "Live Classes" · /not-a-real-page; "Subjects" · /; "Subjects" · /@sarah-kimani; "Subjects" · /checkout; "UNEB subjects: UNEB (Uganda)" · |
| `/terms` | 12 | Coming soon | ADMIN, INSTITUTION, NONE, PARENT, STUDENT, TEACHER | "Policies" · /; "Policies" · /@sarah-kimani; "Policies" · /checkout; "Terms of Service" · /; "Terms of Service" · /@sarah-kimani; "Terms of Service" · /checkout |
| `/digest` | 12 | Coming soon | ADMIN, INSTITUTION, NONE, PARENT, STUDENT, TEACHER | "Announcements" · /; "Announcements" · /@sarah-kimani; "Announcements" · /checkout; "News & Updates" · /; "News & Updates" · /@sarah-kimani; "News & Updates" · /checkout |
| `/about` | 12 | Coming soon | ADMIN, INSTITUTION, NONE, PARENT, STUDENT, TEACHER | "About Maple" · /; "About Maple" · /@sarah-kimani; "About Maple" · /checkout; "Careers" · /; "Careers" · /@sarah-kimani; "Careers" · /checkout |
| `/privacy` | 12 | Coming soon | ADMIN, INSTITUTION, NONE, PARENT, STUDENT, TEACHER | "Cookie Settings" · /; "Cookie Settings" · /@sarah-kimani; "Cookie Settings" · /checkout; "Privacy Policy" · /; "Privacy Policy" · /@sarah-kimani; "Privacy Policy" · /checkout |
| `/welcome` | 8 | Coming soon | ADMIN, INSTITUTION, NONE, PARENT, STUDENT, TEACHER | "Home" · /not-a-real-page; "Maple Online School Learning" · /; "Maple Online School Learning" · /@sarah-kimani; "Maple Online School Learning" · /checkout; "Maple home" · /activate |
| `/teachers` | 7 | Coming soon | ADMIN, INSTITUTION, NONE, PARENT, STUDENT, TEACHER | "For Teachers" · /not-a-real-page; "Our Educators" · /; "Our Educators" · /@sarah-kimani; "Our Educators" · /checkout |
| `/learn/squads` | 7 | Coming soon; not part of your account (Coming soon underneath) for PARENT | PARENT, STUDENT | "Communities" · /network; "Discussions" · /network; "Groups" · /network; "Join Discussions" · /network; "My Groups" · /network; "Study Groups" · /network/learning |
| `/learn/assignments` | 6 | not part of your account for ADMIN; not part of your account for INSTITUTION; not part of your account for PARENT; not part of your account for TEACHER; works for STUDENT | ADMIN, INSTITUTION, PARENT, STUDENT, TEACHER | "Assignments" · /; "Unread: Assignment graded: F" · /inbox; "View all →" · / |
| `/shorts` | 6 | Coming soon | ADMIN, INSTITUTION, NONE, PARENT, STUDENT, TEACHER | "Study Tips" · /; "Study Tips" · /@sarah-kimani; "Study Tips" · /checkout |
| `/learn/plan` | 5 | Coming soon; not part of your account (Coming soon underneath) for ADMIN; not part of your account (Coming soon underneath) for INSTITUTION; not part of your account (Coming soon underneath) for PARENT; not part of your account (Coming soon underneath) for TEACHER | ADMIN, INSTITUTION, PARENT, STUDENT, TEACHER | "My Plan" · /; "My Plan" · /checkout |
| `/learn/lessons` | 5 | Coming soon; not part of your account (Coming soon underneath) for ADMIN; not part of your account (Coming soon underneath) for INSTITUTION; not part of your account (Coming soon underneath) for PARENT; not part of your account (Coming soon underneath) for TEACHER | ADMIN, INSTITUTION, PARENT, STUDENT, TEACHER | "Videos" · /; "Videos" · /checkout |
| `/learn/progress` | 5 | Coming soon; not part of your account (Coming soon underneath) for ADMIN; not part of your account (Coming soon underneath) for INSTITUTION; not part of your account (Coming soon underneath) for PARENT; not part of your account (Coming soon underneath) for TEACHER | ADMIN, INSTITUTION, PARENT, STUDENT, TEACHER | "Progress" · /; "Progress" · /checkout |
| `/learn/course` | 4 | Coming soon; not part of your account (Coming soon underneath) for PARENT | PARENT, STUDENT | "Go to Class" · /network/learning; "My Class" · /network/learning; "My Classes" · /network; "My Classmates" · /network |
| `/learn/library/fractions` | 4 | Coming soon | STUDENT | "All Resources, 3 items" · /learn/library; "Assigned Reading, 0 to read" · /learn/library; "Completed, 0 finished" · /learn/library; "Continue Reading, 0 in progr" · /learn/library |
| `/teach/learners` | 3 | Coming soon | TEACHER | "My Classes" · /network/questions/1; "Students" · /network/questions/1; "View All: My Classes" · /network/teaching |
| `/admin/finance/accounting` | 2 | Coming soon | INSTITUTION | "Accounting" · /admin/finance/fees; "Fees & Billing" · /admin/academics |
| `/learn/explore` | 2 | Coming soon | STUDENT | "Continue in Learner Mode Bro" · /plans; "Continue in Learner Mode Fre" · /plans |
| `/admin/settings` | 1 | Coming soon | INSTITUTION | "Settings" · /admin/academics |
| `/admin/admissions` | 1 | Coming soon | INSTITUTION | "Admissions" · /admin/community |
| `/admin/growth` | 1 | Coming soon | INSTITUTION | "School Growth" · /admin/finance/fees |
| `/admin/subscription` | 1 | Coming soon | INSTITUTION | "Subscription & Billing" · /admin/finance/fees |
| `/schools` | 1 | Coming soon | NONE | "For Schools" · /not-a-real-page |
| `/pricing` | 1 | Coming soon | NONE | "Pricing" · /not-a-real-page |
| `/family/academics` | 1 | Coming soon | PARENT | "Academics" · /network |
| `/teach/assignments/new` | 1 | Coming soon | TEACHER | "Projects & Assignments" · /network/questions/1 |
| `/teach/library` | 1 | Coming soon | TEACHER | "Resources Library" · /network/questions/1 |
| `/live/science-practical-skills-bootcamp` | 1 | Coming soon | STUDENT | "View details for Science Pra" · /learn/live |
| `/learn/projects` | 1 | Coming soon | STUDENT | "Projects" · /network/learning |
| `/learn/passport` | 1 | Coming soon | STUDENT | "Achievements" · /network/learning |

**Controls that landed somewhere unrelated to their label** (reviewed by hand from the full list):

| Who | Control · page | Landed on | Shows |
|---|---|---|---|
| STUDENT | "See all: People to Connect With" · `/network` | `/learn/schools` | School Network  |
| STUDENT | "See all: Upcoming Events" · `/network` | `/learn/schools` | School Network  |
| STUDENT | "See all: Trending in Education" · `/network` | `/learn/schools` | School Network  |
| STUDENT | "Events" · `/network` | `/learn/live` | Live Classes & Tutoring  |
| STUDENT | "Opportunities" · `/network` | `/learn/schools` | School Network  |
| STUDENT | "My School" · `/network` | `/learn/schools` | School Network  |
| STUDENT | "Apply Now" · `/network` | `/messages` | Messages  |
| INSTITUTION | "Reports" · `/admin/academics` | `/admin/attendance` | Attendance  |
| INSTITUTION | "Fees & Billing" · `/admin/academics` | `/admin/finance/accounting` | Accounting (Coming soon) |
| INSTITUTION | "Policies" · `/` | `/terms` | Maple Online School (Coming soon) |
| INSTITUTION | "Announcements" · `/` | `/digest` | This week at school (Coming soon) |
| INSTITUTION | "Study Tips" · `/` | `/shorts` | Maple Shorts (Coming soon) |
| PARENT | "Calendar" · `/network` | `/family/attendance` | Attendance  |
| INSTITUTION | "School Profile" · `/admin/community` | `/learn/schools` | School Network (not for role) |

**Link-like controls that did nothing** (no address change, no dialog, no visible change). In-page tabs that were already selected are left out:

- desktop · INSTITUTION · "Teaching Opportunities" (link) on `/admin/community`
- desktop · INSTITUTION · "Events" (link) on `/admin/community`
- desktop · INSTITUTION · "Partnerships" (link) on `/admin/community`
- desktop · INSTITUTION · "Analytics" (link) on `/admin/community`
- desktop · INSTITUTION · "Add Open Day to your calendar" (button) on `/admin/community`
- desktop · INSTITUTION · "Open Fractions and Decimals" (button) on `/admin/library`
- desktop · PARENT · "Open Basic Algebra" (button) on `/learn/library`
- desktop · PARENT · "Saved" (link) on `/network`
- desktop · PARENT · "For Schools: Showcase • Enrol • Connect" (button) on `/network`
- desktop · PARENT · "Explore Stories" (button) on `/network`
- desktop · PARENT · "Add Open Day to your calendar" (button) on `/network`
- desktop · PARENT · "#STEMEducation, 3 posts" (link) on `/network`
- desktop · PARENT · "#SchoolInnovation, 1 post" (link) on `/network`
- desktop · PARENT · "#LearnerLeadership, 1 post" (link) on `/network`
- desktop · PARENT · "#UniversityPathways, 1 post" (link) on `/network`
- desktop · TEACHER · "Add Open Day to your calendar" (button) on `/network/teaching`
- desktop · STUDENT · "View All 2 Subjects" (button) on `/learn/library`
- desktop · STUDENT · "View All" (link) on `/learn/library`
- desktop · STUDENT · "Saved" (link) on `/network`
- desktop · STUDENT · "Explore Now" (button) on `/network`
- desktop · STUDENT · "Add Open Day to your calendar" (button) on `/network`
- desktop · STUDENT · "#STEMEducation, 3 posts" (link) on `/network`
- desktop · STUDENT · "#SchoolInnovation, 1 post" (link) on `/network`
- desktop · STUDENT · "#LearnerLeadership, 1 post" (link) on `/network`
- desktop · STUDENT · "#UniversityPathways, 1 post" (link) on `/network`

**Opened outside the app:** the Library's "Open …" buttons open `https://maple.school/library/<book>.pdf` in a new tab (seed links to a live domain; whether those files exist was not checked). Sometimes the first click did nothing and the tab opened on the next click (desktop, TEACHER/PARENT/INSTITUTION; unconfirmed).


## 8. Access control at the route level

**Signed out:** all 16 protected routes (one or more per portal, plus `/`, `/messages`, `/fees`, `/report/2`, `/network`, `/network/school`, `/classroom/…`, `/curriculum`, `/plans`) redirect to `/sign-in` at both widths. No API data is fetched. The original path is dropped (RT-010).

**Wrong role:** `/admin/*`, `/teach/*`, `/command/*`, `/family/*` and `/learn/*` (except the shared `/learn/live` and `/learn/library`) show "This page isn't part of your account" for every wrong role I tried, but the page still renders and fetches data underneath (RT-006). The guard has gaps: `/network/teaching`, `/network/school`, `/new-assignment`, `/marks/[id]`, `/register/[id]`, `/learners/[id]` (RT-004). `/report/1` and `/messages/1` for the learner, who isn't a party to them, show "not found" because the API returns 404: correct. Desktop and phone results were identical in all 66 cases.

| Who | Opened | Desktop result | Phone result | What is visible | API calls the page made (status) |
|---|---|---|---|---|---|
| NONE | `/` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/learn/assignments` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/learn/live` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/teach/grading` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/family/attendance` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/admin/rosters` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/admin/finance/ledger` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/command/overview` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/messages` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/fees` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/report/2` | sign-in-wall → /sign-in?id=2 | sign-in-wall → /sign-in?id=2 | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/network` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/network/school` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/classroom/p7-maths-revision-bootcamp` | sign-in-wall → /sign-in?slug=p7-maths-revision-bootcamp | sign-in-wall → /sign-in?slug=p7-maths-revision-bootcamp | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/curriculum` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| NONE | `/plans` | sign-in-wall → /sign-in | sign-in-wall → /sign-in | Learning Without Borders English Help Welcome to Maple Quality education. Real progress. A brighter future. Jo | — |
| STUDENT | `/admin/rosters` | not-for-role | not-for-role | Rosters Everyone in your school: invite staff and learners, manage access and fill class lists. Learner Mode F | 200 /api/v1/access/ |
| STUDENT | `/admin/finance/ledger` | not-for-role | not-for-role | Student ledger What each learner owes, their statement, and the school's journal for the accountant. Learner M | 200 /api/v1/access/ |
| STUDENT | `/admin/report-cards` | not-for-role | not-for-role | Report cards Prepare each class's term report cards from its marks, check them, then publish them to families. | 200 /api/v1/access/ |
| STUDENT | `/admin/attendance` | not-for-role | not-for-role | Attendance Every class's daily register, which ones are missing, and learners absent without a reason. Learner | 200 /api/v1/access/ |
| STUDENT | `/admin/onboarding` | not-for-role | not-for-role | Set up your school Learner Mode Ask your school’s headteacher to invite you. Learning Without Borders A world- | 200 /api/v1/access/ |
| STUDENT | `/teach/grading` | not-for-role | not-for-role | Marking Work waiting for you, oldest first Learner Mode Daniel Okello Quadratic Equations – Problem Set 2 · ha | 200 /api/v1/access/, 200 /api/v1/assessments/assessment/1/, 200 /api/v1/assessments/submission/, 200 /api/v1/grading/records/ |
| STUDENT | `/teach/assignments` | not-for-role | not-for-role | Back Create Assignment Learner Mode Coming soon This part of Maple is on its way. Learning Without Borders A w | 200 /api/v1/access/ |
| STUDENT | `/teach/grading/1` | not-for-role | not-for-role | Marking Work waiting for you, oldest first Learner Mode Daniel Okello Quadratic Equations – Problem Set 2 · ha | 200 /api/v1/access/, 200 /api/v1/assessments/assessment/1/, 200 /api/v1/assessments/submission/, 200 /api/v1/grading/records/ |
| STUDENT | `/command/overview` | not-for-role | not-for-role | Back Executive Overview Learner Mode Coming soon This part of Maple is on its way. Learning Without Borders A  | 200 /api/v1/access/ |
| STUDENT | `/command/institutions` | not-for-role | not-for-role | Back Schools Learner Mode Coming soon This part of Maple is on its way. Learning Without Borders A world-class | 200 /api/v1/access/ |
| STUDENT | `/family/attendance` | not-for-role | not-for-role | Attendance Every school day your child is registered Learner Mode In school 100% Absent 0 Late 0 Recent days 6 | 200 /api/v1/access/, 200 /api/v1/attendance/daily/ |
| STUDENT | `/family/settings` | not-for-role | not-for-role | Settings Your children, and how to link another Learner Mode My Children Switch between your children across a | 200 /api/v1/access/, 200 /api/v1/family/links/ |
| STUDENT | `/network/school` | error-message | error-message | School Network’s school space is for school leaders. | 200 /api/v1/access/, 200 /api/v1/messages/threads/, 200 /api/v1/network/feed/, 200 /api/v1/network/schools/ |
| STUDENT | `/network/teaching` | real-content | real-content | Maple School Network The Global Education Community Daniel Okello Teacher Home My Classes Q&A with Learners Pr | 200 /api/v1/access/, 200 /api/v1/classes/, 200 /api/v1/media/39d82a57-95b9-4461-93e8-9511b407345a/, 200 /api/v1/media/557bd5cf-32df-4ad1-8566-fb17b363 |
| STUDENT | `/marks/1` | error-message | error-message | Back Marks unavailable Learner Mode Only the class teacher and school leaders can see the class list. Learning | 200 /api/v1/access/, 200 /api/v1/grading/subjects/, 403 /api/v1/classes/1/roster/ |
| STUDENT | `/register/1` | error-message | error-message | Back Register unavailable Learner Mode Only the class teacher and school leaders can see the class list. Learn | 200 /api/v1/access/, 200 /api/v1/attendance/daily/, 403 /api/v1/classes/1/roster/ |
| STUDENT | `/learners/1` | not-found | not-found | Back YOUR CLASS Learners who need you From the last 30 days of attendance, work handed in and marks. Learner M | 200 /api/v1/access/, 404 /api/v1/insights/classes/1/learners/ |
| STUDENT | `/report/1` | not-found | not-found | Back Report card not found Learner Mode Not found. Learning Without Borders A world-class online school empowe | 200 /api/v1/access/, 404 /api/v1/grading/reports/1/ |
| STUDENT | `/messages/1` | not-found | not-found | Not found. | 200 /api/v1/access/, 404 /api/v1/messages/threads/1/ |
| STUDENT | `/new-assignment` | real-content | real-content | Back New assignment Learner Mode Title Instructions Out of (marks) Due Tomorrow In 3 days In a week Choose a d | 200 /api/v1/access/ |
| STUDENT | `/messages` | empty-state? | empty-state? | Messages Conversations about your learning, your family, and the school. Learner Mode All Messages Unread Star | 200 /api/v1/access/, 200 /api/v1/messages/threads/ |
| PARENT | `/teach/grading` | not-for-role | not-for-role | Learning Without Borders 7 Parent Mode Family Messages Fees Lessons Library Attendance Settings GN Grace Namuk | 200 /api/v1/assessments/submission/, 200 /api/v1/grading/records/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| PARENT | `/teach/assignments` | not-for-role | not-for-role | Learning Without Borders 7 Parent Mode Family Messages Fees Lessons Library Attendance Settings GN Grace Namuk | 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| PARENT | `/admin/rosters` | not-for-role | not-for-role | Learning Without Borders 7 Parent Mode Family Messages Fees Lessons Library Attendance Settings GN Grace Namuk | 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| PARENT | `/admin/finance/ledger` | not-for-role | not-for-role | Learning Without Borders 7 Parent Mode Family Messages Fees Lessons Library Attendance Settings GN Grace Namuk | 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| PARENT | `/admin/report-cards` | not-for-role | not-for-role | Learning Without Borders 7 Parent Mode Family Messages Fees Lessons Library Attendance Settings GN Grace Namuk | 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| PARENT | `/network/teaching` | real-content | real-content | Maple School Network The Global Education Community Grace Namukasa Teacher Home My Classes Q&A with Learners P | 200 /api/v1/classes/, 200 /api/v1/messages/threads/, 200 /api/v1/network/feed/, 403 /api/v1/access/, 403 /api/v1/classes/10/roster/, 403 /api/v1/class |
| PARENT | `/network/school` | error-message | error-message | School Network’s school space is for school leaders. | 200 /api/v1/messages/threads/, 200 /api/v1/network/feed/, 200 /api/v1/network/schools/, 403 /api/v1/access/ |
| PARENT | `/marks/1` | error-message | error-message | Learning Without Borders 7 Parent Mode Family Messages Fees Lessons Library Attendance Settings GN Grace Namuk | 200 /api/v1/grading/subjects/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/, 403 /api/v1/classes/1/roster/ |
| PARENT | `/register/1` | error-message | error-message | Learning Without Borders 7 Parent Mode Family Messages Fees Lessons Library Attendance Settings GN Grace Namuk | 200 /api/v1/attendance/daily/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/, 403 /api/v1/classes/1/roster/ |
| PARENT | `/learners/1` | not-found | not-found | Learning Without Borders 7 Parent Mode Family Messages Fees Lessons Library Attendance Settings GN Grace Namuk | 200 /api/v1/inbox/summary/, 403 /api/v1/access/, 404 /api/v1/insights/classes/1/learners/ |
| TEACHER | `/admin/rosters` | not-for-role | not-for-role | Rosters Everyone in your school: invite staff and learners, manage access and fill class lists. Teacher Mode F | 200 /api/v1/access/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| TEACHER | `/admin/finance/ledger` | not-for-role | not-for-role | Student ledger What each learner owes, their statement, and the school's journal for the accountant. Teacher M | 200 /api/v1/access/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| TEACHER | `/admin/onboarding` | not-for-role | not-for-role | Set up your school Teacher Mode Ask your school’s headteacher to invite you. Learning Without Borders A world- | 200 /api/v1/access/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| TEACHER | `/admin/report-cards` | not-for-role | not-for-role | Report cards Prepare each class's term report cards from its marks, check them, then publish them to families. | 200 /api/v1/access/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| TEACHER | `/command/overview` | not-for-role | not-for-role | Back Executive Overview Teacher Mode Coming soon This part of Maple is on its way. Learning Without Borders A  | 200 /api/v1/access/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| TEACHER | `/command/trust` | not-for-role | not-for-role | Back Trust and safety Teacher Mode Coming soon This part of Maple is on its way. Learning Without Borders A wo | 200 /api/v1/access/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| TEACHER | `/network/school` | error-message | error-message | School Network’s school space is for school leaders. | 200 /api/v1/access/, 200 /api/v1/messages/threads/, 200 /api/v1/network/feed/, 200 /api/v1/network/schools/, 403 /api/v1/access/ |
| TEACHER | `/family/attendance` | not-for-role | not-for-role | Attendance Every school day your child is registered Teacher Mode Daniel Okello Grace Akol James Opio James Ot | 200 /api/v1/access/, 200 /api/v1/attendance/daily/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| TEACHER | `/learn/assignments` | not-for-role | not-for-role | Assignments Everything your teachers have set for you Teacher Mode All To do Submitted Marked Science Lab Repo | 200 /api/v1/access/, 200 /api/v1/assessments/assessment/, 200 /api/v1/assessments/submission/, 200 /api/v1/grading/records/, 200 /api/v1/inbox/summary |
| INSTITUTION | `/command/overview` | not-for-role | not-for-role | Back Executive Overview School Mode Coming soon This part of Maple is on its way. Learning Without Borders A w | 200 /api/v1/access/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| INSTITUTION | `/command/institutions` | not-for-role | not-for-role | Back Schools School Mode Coming soon This part of Maple is on its way. Learning Without Borders A world-class  | 200 /api/v1/access/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| INSTITUTION | `/command/trust` | not-for-role | not-for-role | Back Trust and safety School Mode Coming soon This part of Maple is on its way. Learning Without Borders A wor | 200 /api/v1/access/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| INSTITUTION | `/family/attendance` | not-for-role | not-for-role | Attendance Every school day your child is registered School Mode Daniel Okello Grace Akol James Opio James Oti | 200 /api/v1/access/, 200 /api/v1/attendance/daily/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| INSTITUTION | `/learn/assignments` | not-for-role | not-for-role | Assignments Everything your teachers have set for you School Mode All To do Submitted Marked Science Lab Repor | 200 /api/v1/access/, 200 /api/v1/assessments/assessment/, 200 /api/v1/assessments/submission/, 200 /api/v1/grading/records/, 200 /api/v1/inbox/summary |
| ADMIN | `/admin/rosters` | not-for-role | not-for-role | Learning Without Borders Maple Command Mode Overview Curriculum Library AK Amina Kato admin@maple.school Roste | 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| ADMIN | `/admin/finance/ledger` | not-for-role | not-for-role | Learning Without Borders Maple Command Mode Overview Curriculum Library AK Amina Kato admin@maple.school Stude | 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| ADMIN | `/teach/grading` | not-for-role | not-for-role | Learning Without Borders Maple Command Mode Overview Curriculum Library AK Amina Kato admin@maple.school Marki | 200 /api/v1/assessments/submission/, 200 /api/v1/grading/records/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| ADMIN | `/family/attendance` | not-for-role | not-for-role | Learning Without Borders Maple Command Mode Overview Curriculum Library AK Amina Kato admin@maple.school Atten | 200 /api/v1/attendance/daily/, 200 /api/v1/inbox/summary/, 403 /api/v1/access/ |
| ADMIN | `/learn/assignments` | not-for-role | not-for-role | Learning Without Borders Maple Command Mode Overview Curriculum Library AK Amina Kato admin@maple.school Assig | 200 /api/v1/assessments/assessment/, 200 /api/v1/assessments/submission/, 200 /api/v1/grading/records/, 200 /api/v1/inbox/summary/, 403 /api/v1/access |

**Direct API calls as the wrong role** (`api-access.txt`):

| Caller | Request | Status | Response (trimmed) | Why I called it |
|---|---|---|---|---|
| STUDENT | `GET /api/v1/classes/1/roster/` | 403 | {"detail":"Only the class teacher and school leaders can see the class list.","code":"permission_denied"} | student opening /admin/rosters or /register/1 |
| STUDENT | `GET /api/v1/institution-memberships/` | 200 | {"count":2,"results":[{"id":10,"user":1,"full_name":"Daniel Okello","email":"student@maple.school","institutio | student opening /admin/rosters |
| STUDENT | `GET /api/v1/finance/summary/` | 400 | {"detail":"Choose a school (?school=).","code":"invalid"} | student opening /admin/finance/ledger |
| STUDENT | `GET /api/v1/grading/records/` | 200 | {"count":0,"next":null,"previous":null,"results":[]} | student opening /teach/grading |
| STUDENT | `GET /api/v1/assessments/submission/` | 200 | {"count":1,"next":null,"previous":null,"results":[{"id":1,"assessment":1,"student":1,"status":"submitted","sub | student opening /teach/grading |
| STUDENT | `GET /api/v1/insights/classes/1/learners/` | 404 | {"detail":"Not found.","code":"not_found"} | student opening /learners/1 |
| STUDENT | `GET /api/v1/insights/interventions/` | 400 | {"detail":"Choose a learner.","code":"invalid"} | student opening teacher home |
| STUDENT | `GET /api/v1/grading/reports/1/` | 404 | {"detail":"Not found.","code":"not_found"} | student opening another learner's report card /report/1 |
| STUDENT | `GET /api/v1/messages/threads/1/` | 404 | {"detail":"Not found.","code":"not_found"} | student opening parent-teacher thread /messages/1 |
| STUDENT | `GET /api/v1/messages/threads/1/messages/` | 405 | {"detail":"This action isn't available.","code":"method_not_allowed"} | student opening parent-teacher thread /messages/1 |
| STUDENT | `GET /api/v1/career-requests/all/` | 403 | {"detail":"Only Maple's career team can do this.","code":"forbidden"} | student opening command |
| STUDENT | `GET /api/v1/network/moderation/` | 403 | {"detail":"You can’t do that here. School Network keeps each level, class and school to its own people.","code | student opening command trust |
| STUDENT | `GET /api/v1/scheduling/rooms/` | 200 | {"count":0,"results":[]} | student opening /admin/timetable |
| STUDENT | `GET /api/v1/finance/students/6/statement/` | 400 | {"detail":"Choose a school (?school=).","code":"invalid"} | student opening another learner's statement |
| PARENT | `GET /api/v1/assessments/submission/` | 200 | {"count":0,"next":null,"previous":null,"results":[]} | parent opening /teach/grading |
| PARENT | `GET /api/v1/grading/records/` | 200 | {"count":1,"next":null,"previous":null,"results":[{"id":1,"submission":2,"score":"92.00","teacher_feedback":"E | parent opening /teach/grading |
| PARENT | `GET /api/v1/classes/1/roster/` | 403 | {"detail":"Only the class teacher and school leaders can see the class list.","code":"permission_denied"} | parent opening /admin/rosters |
| PARENT | `GET /api/v1/finance/summary/` | 400 | {"detail":"Choose a school (?school=).","code":"invalid"} | parent opening /admin/finance/ledger |
| PARENT | `GET /api/v1/institution-memberships/` | 200 | {"count":1,"results":[{"id":36,"user":3,"full_name":"Grace Namukasa","email":"parent@maple.school","institutio | parent opening /admin/rosters |
| PARENT | `GET /api/v1/insights/classes/1/learners/` | 404 | {"detail":"Not found.","code":"not_found"} | parent opening /learners/1 |
| TEACHER | `GET /api/v1/finance/summary/` | 400 | {"detail":"Choose a school (?school=).","code":"invalid"} | teacher opening /admin/finance/ledger |
| TEACHER | `GET /api/v1/finance/invoices/` | 200 | {"count":0,"next":null,"previous":null,"results":[]} | teacher opening /admin/finance/ledger |
| TEACHER | `GET /api/v1/institution-memberships/` | 200 | {"count":2,"results":[{"id":5,"user":2,"full_name":"Sarah N.","email":"teacher@maple.school","institution":1," | teacher opening /admin/rosters |
| TEACHER | `GET /api/v1/career-requests/all/` | 403 | {"detail":"Only Maple's career team can do this.","code":"forbidden"} | teacher opening /command |
| TEACHER | `GET /api/v1/network/moderation/` | 403 | {"detail":"You can’t do that here. School Network keeps each level, class and school to its own people.","code | teacher opening /command/trust |
| INSTITUTION | `GET /api/v1/career-requests/all/` | 403 | {"detail":"Only Maple's career team can do this.","code":"forbidden"} | institution opening /command |
| INSTITUTION | `GET /api/v1/network/moderation/` | 200 | {"count":0,"next":null,"previous":null,"results":[]} | institution opening /command/trust |
| ADMIN | `GET /api/v1/career-requests/all/` | 200 | {"count":0,"next":null,"previous":null,"results":[]} | admin own (control) |
| TEACHER | `GET /api/v1/access/?payer=learner` | 403 | {"detail":"Only a learner has a learner's plan.","code":"forbidden"} | the call every non-learner page makes |
| NONE | `GET /api/v1/classes/` | 401 | {"detail":"Authentication credentials were not provided.","code":"not_authenticated"} | signed out |
| NONE | `GET /api/v1/network/feed/` | 401 | {"detail":"Authentication credentials were not provided.","code":"not_authenticated"} | signed out |
| STUDENT | `GET /api/v1/finance/summary/?school=1` | 403 | {"detail":"Only the school's headteacher, deputy or registrar manage its fees.","code":"forbidden"} | retry with the school id |
| TEACHER | `GET /api/v1/finance/summary/?school=1` | 403 | {"detail":"Only the school's headteacher, deputy or registrar manage its fees.","code":"forbidden"} | retry with the school id |
| PARENT | `GET /api/v1/finance/summary/?school=1` | 403 | {"detail":"Only the school's headteacher, deputy or registrar manage its fees.","code":"forbidden"} | retry with the school id |
| STUDENT | `GET /api/v1/finance/students/6/statement/?school=1` | 404 | {"detail":"Not found.","code":"not_found"} | retry with the school id |
| TEACHER | `GET /api/v1/finance/students/1/statement/?school=1` | 404 | {"detail":"Not found.","code":"not_found"} | retry with the school id |
| PARENT | `GET /api/v1/finance/students/1/statement/?school=1` | 200 | {"school":1,"student":1,"balance_minor":0,"lines":[{"date":"2026-09-09T08:00:00+03:00","kind":"invoice","refer | retry with the school id |
| INSTITUTION | `GET /api/v1/finance/summary/?school=1` | 200 | {"school":1,"currency":"UGX","billed_minor":9980000,"collected_minor":3060000,"outstanding_minor":5950000,"pen | retry with the school id |
| STUDENT | `GET /api/v1/insights/interventions/?learner=6` | 400 | {"detail":"Choose a learner.","code":"invalid"} | retry with the school id |
| STUDENT | `GET /api/v1/finance/invoices/?school=1` | 200 | {"count":1,"next":null,"previous":null,"results":[{"id":2,"school":1,"student":1,"student_name":"Daniel Okello | retry with the school id |
| STUDENT | `POST /api/v1/assessments/assessment/` `{}` | 403 | "Only teachers can create assignments." |
| PARENT | `POST /api/v1/assessments/assessment/` `{}` | 403 | "Only teachers can create assignments." |

Every 200 above holds only the caller's own records: the learner's own memberships, submission, invoice and empty rooms; the parent's own membership, their child's grading record and statement. No other person's data came back.


## 9. Refresh and Back

Reload: 20 routes per width across all portals and signed out. **All came back identical** (same path, h1 and classification) and still signed in. In-page Back: 5 per width, all correct except desktop Messages (RT-016). Back after every menu click (section 5) returned to `/` without a reload in all cases.

| Kind | Role | Route | Desktop | Phone |
|---|---|---|---|---|
| reload | STUDENT | `/` | same, signed in (1835 ms) | same, signed in (1841 ms) |
| reload | STUDENT | `/learn/assignments` | same, signed in (1834 ms) | same, signed in (1836 ms) |
| reload | STUDENT | `/learn/assignments/1` | same, signed in (1831 ms) | same, signed in (1831 ms) |
| reload | STUDENT | `/learn/library` | same, signed in (2086 ms) | same, signed in (1834 ms) |
| reload | STUDENT | `/network` | same, signed in (1835 ms) | same, signed in (1853 ms) |
| reload | STUDENT | `/report/2` | same, signed in (1835 ms) | same, signed in (1828 ms) |
| reload | STUDENT | `/fees` | same, signed in (1831 ms) | same, signed in (1838 ms) |
| back | STUDENT | `/ ⇒ /^View all →$/` | → /learn/assignments → back / OK | → /learn/assignments → back / OK |
| back | STUDENT | `/learn/assignments ⇒ /Algebra Worksheet/` | → /learn/assignments/2 → back /learn/assignments OK | → /learn/assignments/2 → back /learn/assignments OK |
| reload | TEACHER | `/teach/grading` | same, signed in (1839 ms) | same, signed in (1834 ms) |
| reload | TEACHER | `/messages/1` | same, signed in (1836 ms) | same, signed in (1835 ms) |
| reload | TEACHER | `/network/teaching` | same, signed in (1847 ms) | same, signed in (1840 ms) |
| reload | TEACHER | `/register/1` | same, signed in (1834 ms) | same, signed in (1831 ms) |
| reload | PARENT | `/family/attendance` | same, signed in (1837 ms) | same, signed in (1835 ms) |
| reload | PARENT | `/messages` | same, signed in (1831 ms) | same, signed in (1831 ms) |
| back | PARENT | `/messages ⇒ /weekly progress/i` | → /messages → back /family/attendance ✗ (full reload) | → /messages/1 → back /messages OK |
| reload | INSTITUTION | `/admin/rosters` | same, signed in (1840 ms) | same, signed in (1837 ms) |
| reload | INSTITUTION | `/admin/finance/ledger` | same, signed in (1839 ms) | same, signed in (1834 ms) |
| reload | INSTITUTION | `/network/school` | same, signed in (1837 ms) | same, signed in (1838 ms) |
| reload | ADMIN | `/` | same, signed in (1842 ms) | same, signed in (1833 ms) |
| reload | ADMIN | `/curriculum` | same, signed in (1839 ms) | same, signed in (1841 ms) |
| reload | NONE | `/welcome` | same, signed in (2116 ms) | same, signed in (1614 ms) |
| reload | NONE | `/sign-in` | same, signed in (2096 ms) | same, signed in (1841 ms) |
| back | TEACHER | `/ ⇒ Form 3 Advanced Maths, See who needs you` | → /learners/3?title=Form+3+Advanced+Maths → back / OK | → /learners/3?title=Form+3+Advanced+Maths → back / OK |
| back | INSTITUTION | `/ ⇒ School fees quick action` | → /fees → back / OK | → /fees → back / OK |


## 10. Defects

Every defect was **seen on web only**: desktop web (1440×900) and/or phone web (390×844, `isMobile`, touch). **Not checked:** installed web app (PWA), iOS app, Android app, 320 px and 1024/1920 widths. Where a defect sits in shared React Native code, it says whether the native apps are *likely* affected; that is unconfirmed until the native auditor checks.

---

### RT-001 · P1 · The learner's Library crashes on phones

- **Portal / route:** Learner · `/learn/library` (a learner menu item: phone More sheet → Library, and the home card "Library →").
- **Component:** `mobile/src/app/(app)/learn/library/index.tsx:157-161` (`Phone`).
- **Platforms:** seen on phone web (390). Desktop web works. Native not checked; the same `Phone` component renders on iOS and Android at phone widths, so they are **likely** affected (unconfirmed).
- **Description:** On a phone, the learner's Library replaces the whole page with "This page couldn't load". The console shows `TypeError: Cannot read properties of undefined (reading 'id')`.
- **Steps:** Sign in as STUDENT (Daniel Okello) → phone width → More → Library (or open `/learn/library`).
- **Expected:** The Digital Library with empty "Continue Reading" and "Completed" sections.
- **Actual:** The error card ("Try again" / "Go to Home"). It happened on every attempt: the direct crawl, and the phone menu click via the More sheet.
- **Evidence:** `evidence/route-crawl/learn_library-student-390.jpg`, `evidence/route-crawl/menu-learn_library-student-390-sheet.jpg`, `crawl.json` row `/learn/library` STUDENT phone (`rawCls: crash`, console error), `menu-phone.jsonl`. Desktop: `learn_library-student-1440.jpg` (works).
- **Root cause (verified):** `Phone()` reads `hub.continue[0]` and `hub.completed[0]` and then `first.id` / `done.id` with no guard. Daniel has opened no book, so both lists are empty and `first` is `undefined`. The desktop `SideColumn` guards with `hub.continue.length === 0`.
- **Impact:** Every learner who hasn't yet started and finished a book cannot use the Library on a phone, which is most new learners and the platform's main device.
- **Fix:** Guard both reads (`const first = hub.continue[0]; const firstBook = first ? s.byId(first.id) : undefined;`, same for `done`) and show the same empty lines as desktop. This works the same on all four platforms because it's plain data handling. Add a unit test that renders `LibraryView` at phone width with an empty hub.
- **Acceptance test:** At 390 px, a learner with no reading progress opens `/learn/library`: the page shows the shelves with empty Continue Reading and Completed sections, no console errors. Repeat in the iOS and Android apps.

### RT-002 · P1 · Most of the product is a "Coming soon" screen in the real build

- **Portal / route:** All portals. 112 of 164 route files (68%) show "Coming soon" at both widths. Learner 21/32, Teacher 17/25, Parent 2/4, School 9/21, **Command 31/33**, Shared 3/14, Public 29/35. Section 6 lists each route and what the sample build shows there instead.
- **Component:** `mobile/src/features/preview/PreviewScreen.tsx` (renders "Coming soon" when there is no mock data).
- **Platforms:** desktop web and phone web (identical counts). Native not checked (same code path).
- **Description:** In the build a customer gets, two-thirds of the routes are placeholders. The menus hide them (all 36 real menu items work), but they are still reached from footers, in-page buttons, School Network sidebars, redirects (`/admin/accounting`, `/command/payouts`, `/command/revenue`, `/learn/library/read`) and direct links. Maple staff's Command portal is effectively three pages: Overview, Curriculum, Library. The sample build has a full designed page for 114 of the 117 "Coming soon" routes I compared, including all 33 Command routes. The other 3 are designed too but were opened with API ids the sample data doesn't know. Also, `/plans` is "Coming soon" for parents only: parents have no plan (`lib/access/areas.ts:12`), so `app/(app)/plans.tsx:14` falls back to the preview. Learners, teachers and schools get the real pricing page.
- **Steps:** Sign in as any role and open any route from section 4 marked `coming-soon`.
- **Expected:** Either a working page, or no way to reach the route at all (and the route not served).
- **Actual:** A title, "Coming soon" and "This part of Maple is on its way."
- **Evidence:** `evidence/route-crawl/crawl.json` (`cls: coming-soon`), screenshots `*-1440.jpg` / `*-390.jpg` for each, sample-build comparison `sample.jsonl` + `sample-*.jpg`.
- **Root cause (verified):** These pages only render sample data; no API serves them yet.
- **Impact:** Measures how much of the designed product is design-only. Teachers can't reach the calendar, attendance register, mastery heatmap, class spaces, storefront or earnings. Parents can't see academics or approvals. Schools lack admissions, settings, subscription and accounting. Maple staff lack every finance, trust, security and communications page.
- **Fix:** Product decision, but at minimum make every link to such a page disappear in real builds (see RT-007, RT-008), and return a real 404 for routes that aren't served.
- **Acceptance test:** Crawl the real build. No reachable link leads to a "Coming soon" page, and the count of "Coming soon" routes falls release by release.

### RT-003 · P1 · Terms of Service and Privacy Policy are "Coming soon", but sign-up says you agree to them

- **Portal / route:** Public · `/terms`, `/privacy` (also `/help`, `/about`, `/pricing`, `/welcome`, `/teachers`).
- **Component:** `mobile/src/app/terms.tsx`, `privacy.tsx` (PreviewScreen in real builds); sign-up copy in `features/auth/SignUpCard.tsx`.
- **Platforms:** desktop web and phone web. Native not checked.
- **Description:** `/sign-up` says "By creating an account, you agree to our Terms of Service and Privacy Policy". The footer of every signed-in page links "Privacy Policy", "Terms of Service" and "Policies". All of these lead to "Coming soon". This is a platform for children.
- **Steps:** Signed out, open `/sign-up` and read the consent line; open `/terms` and `/privacy`. Or, signed in, click the footer's "Privacy Policy".
- **Expected:** The published terms and privacy policy (including how children's data is handled).
- **Actual:** "Coming soon".
- **Evidence:** `terms-none-1440.jpg`, `privacy-none-1440.jpg`, `sign-up-none-390.jpg`; link pass: `/privacy` and `/terms` reached 8 times each from footers, all `coming-soon` (`links-*.jsonl`).
- **Root cause (verified):** The legal pages are design previews.
- **Impact:** Users are asked to agree to documents they can't read. That's a likely compliance and safeguarding exposure for a children's platform, and it blocks a lawful launch.
- **Fix:** Ship static Terms and Privacy pages (they need no API). They render the same on web, iOS and Android as plain text screens.
- **Acceptance test:** `/terms` and `/privacy` show the full documents, signed in and out, on all four platforms. The sign-up links open them.

### RT-004 · P2 · The role guard misses several areas: learners and parents get the teachers' space, and a learner gets "New assignment"

- **Portal / route:** `/network/teaching` (STUDENT, PARENT), `/new-assignment` (STUDENT), `/network/school` (STUDENT, PARENT, TEACHER), `/marks/1`, `/register/1`, `/learners/1` (STUDENT, PARENT).
- **Component:** `mobile/src/lib/access/roles.ts:27-52`. `AREAS` covers only `/command/ /admin/ /teach/ /family/ /learn/`. For anything else `canOpen` returns `true` (line 52), so the `['/network/school', LEADERS]` rule at line 44 can never apply.
- **Platforms:** desktop web and phone web (identical). Native not checked (same guard).
- **Description:** A learner opening `/network/teaching` gets the full teachers' professional space, labelled "Daniel Okello · Teacher", with "Ask My Learners", "Create Project", "Collaborate (With Teachers)" and "Teaching Opportunities". The page also makes 6 class-roster requests that the API refuses (403). A parent gets the same, labelled "Grace Namukasa · Teacher". A learner gets the "New assignment" form with "Publish assignment". Other pages show an API error instead of the "not part of your account" notice.
- **Steps:** Sign in as STUDENT → open `/network/teaching` and `/new-assignment`.
- **Expected:** "This page isn't part of your account", as for `/teach/*` and `/admin/*`.
- **Actual:** See `access-network_teaching-student-1440.jpg`, `access-network_teaching-parent-1440.jpg`, `access-new-assignment-student-1440.jpg`, `access-network_school-teacher-1440.jpg`, `access-marks_1-student-1440.jpg`.
- **Evidence:** `access-desktop.jsonl`, `access-phone.jsonl`. The API holds: `POST /api/v1/assessments/assessment/` as STUDENT and PARENT → `403 "Only teachers can create assignments."`, roster → 403, and teachers-only feed posts are filtered out (11 items for the student vs 14 for the teacher). See `api-access.txt`.
- **Root cause (verified):** The client guard has no rule for `/network/*` or for the unprefixed staff pages.
- **Impact:** Misleading UI that misrepresents the person's role and offers actions that fail. Writes into the teachers' network space were **not tested** (I made no writes). If the API accepts a learner's post into teachers-only scope, this becomes P0.
- **Fix:** Add `/network/teaching` (teacher), `/network/school` (leaders), `/new-assignment`, `/marks/`, `/register/`, `/learners/` (staff) to `roles.ts`. Better, derive the rules from one route→role table shared with `navigation.ts`. Platform-neutral.
- **Acceptance test:** For each wrong role in section 8, these routes show the role notice on web, iOS and Android, and the page makes no API calls.

### RT-005 · P2 · "This page isn't part of your account" flashes on every page load for teachers, parents, schools and Maple staff

- **Portal / route:** Every portal page outside the learner area on a full load or refresh, e.g. `/teach/grading`, `/admin/rosters`, `/admin/finance/ledger`, `/family/attendance`.
- **Component:** `mobile/src/lib/access/use-role.ts:12-14` (`useWho` returns `portals: ['learner']` until `/auth/me` loads) and `mobile/src/lib/portal-context.tsx:44` (same fallback), used by `AppShell.tsx:43-44`.
- **Platforms:** seen on desktop web (2–3 frames, 80–150 ms on this machine) and phone web (**about 0.6 s on a Fast 3G profile**, under the learner's tab bar: Home / Classes / Assignments / More). Native: same code; on a cold start the window is the `/auth/me` time, so it's likely visible there too (unconfirmed).
- **Steps:** Sign in as TEACHER, phone width, throttle to Fast 3G, reload `/teach/grading`.
- **Expected:** A neutral loading state until the account is known.
- **Actual:** The lock icon, "This page isn't part of your account… ask your school's administrator", and the learner tab bar, then the real page.
- **Evidence:** `flash-teach_grading-teacher-390-fast3g.jpg`, `flash.json`, `flash-3g.json` (29 frames, 5818→6397 ms), desktop `flash-_teach_grading-teacher-1440.jpg` etc.
- **Root cause (verified):** The "who is this?" fallback is "a learner", rather than "not known yet".
- **Impact:** On slow connections staff are told they don't belong, and see the wrong portal's menu. It erodes trust and causes support calls.
- **Fix:** Have `useWho`/`usePortal` expose a pending state. While `me` is pending, the shell shows a skeleton and `forbidden` is `false`. Works the same on all platforms.
- **Acceptance test:** On Fast 3G, reload a staff page: no role notice and no learner tabs appear at any frame (rAF sampler as in `flash2.mjs`).

### RT-006 · P2 · Pages a role can't open still load and fetch data behind the cover

- **Portal / route:** Any forbidden route, e.g. STUDENT `/teach/grading`, `/family/attendance`.
- **Component:** `mobile/src/components/shell/AppShell.tsx:140-151`. The navigator stays mounted, and `NotForRole` is an absolutely positioned cover over it.
- **Platforms:** desktop web and phone web. Native not checked (same shell).
- **Description:** Behind the notice, the page renders fully and calls its APIs. For a student on `/teach/grading` the DOM holds a marking form ("Mark · Out of 100 · Score · Comment · Save and next") for their own submission. On `/family/attendance` it holds their attendance. A screen reader is told to hide it (`aria-hidden` / `accessibilityElementsHidden`), but it is in the page text and reachable with tools.
- **Evidence:** `access-desktop.jsonl` (`visibleText` contains the underlying page; `api` lists `200 /api/v1/assessments/submission/`, `/assessments/assessment/1/`, `/attendance/daily/`).
- **Root cause (verified):** By design, to keep the navigator mounted.
- **Impact:** No cross-account leak was found: the API returned only the caller's own records in every case (`api-access.txt`). But the cover is defence-in-depth only. Any API scoping bug would show another person's data under a cover that a user can remove in dev tools. It also wastes requests.
- **Fix:** Render the role notice *instead of* the screen for that route (inside `ScreenBoundary`/`PortalScreen`, per screen), keeping the navigator mounted. Platform-neutral.
- **Acceptance test:** As STUDENT, open `/teach/grading`: no requests other than `/auth/*` and `/access/`, and no page text besides the notice.

### RT-007 · P2 · The footer on every signed-in page is mostly dead links

- **Portal / route:** All signed-in portals, footer of every shell page (also `/sign-in`, `/sign-up`).
- **Component:** the in-app website footer (shared footer component under `features/public`/shell; links "My Plan, Subjects, Videos, Assignments, Progress, Library, Help Center, Contact Support, FAQs, Student Guides, Parent Guides, Learning Resources, Study Tips, Policies, Downloads, Announcements, About Maple, Our Educators, …, Privacy Policy, Terms of Service, Cookie Settings, Accessibility").
- **Platforms:** desktop web and phone web. Native not checked.
- **Description:** Of the footer's targets, `/help`, `/about`, `/digest`, `/privacy`, `/terms`, `/explore`, `/shorts`, `/teachers` and `/welcome` are all "Coming soon". "My Plan", "Subjects", "Videos" and "Progress" go to learner pages that are "Coming soon". For teachers, parents, schools and Maple staff they show "This page isn't part of your account" (a teacher clicking "My Plan" is told it belongs to a different role). "Get it on Google Play" and "Download on the App Store" do nothing.
- **Evidence:** section 7 (link pass), `links-*.jsonl`.
- **Root cause (probable):** The footer is the design's static footer and isn't filtered by `navFor`/`onlyAllowed` or by what the real build serves.
- **Fix:** Build the footer from the same filtered menu as the shell (`onlyAllowed(navFor(portal))`). Drop sections whose pages aren't served. Platform-neutral (and the native apps likely shouldn't show a website footer at all).
- **Acceptance test:** For each role, every footer link opens a real page the role may open.

### RT-008 · P2 · Buttons inside real pages lead to "Coming soon" or to pages the role can't open

- **Portal / route:** School `/network/school` (also reached via `/admin/community`): **"School Profile" → `/learn/schools` → "This page isn't part of your account"** for the school itself. Parent `/network`: "My Classes" → `/learn/course` (not for role + coming soon), "Communities" → `/learn/squads` (not for role), "Academics" → `/family/academics` (coming soon). Teacher `/network/questions/1` sidebar: "My Classes" → `/teach/learners`, "Projects & Assignments" → `/teach/assignments/new`, "Resources Library" → `/teach/library` (all coming soon). School `/admin/finance/fees`: "School Growth", "Subscription & Billing" → coming soon. `/admin/academics`: "Fees & Billing" → `/admin/finance/accounting`, "Settings" → `/admin/settings` (coming soon). `/admin/community`: "Admissions" → coming soon.
- **Platforms:** desktop web and phone web (see section 7 for which width each was found on). Native not checked.
- **Evidence:** `links-*.jsonl`, section 7 table.
- **Root cause (probable):** The designed frames (School Network rail, school-admin reference frame) hard-code the design's destinations. They aren't filtered by role or by what the real build serves.
- **Fix:** Pass every in-page destination through the same "may open and is served" check as the menu, and hide or disable the rest. Platform-neutral.
- **Acceptance test:** Link pass shows zero in-page controls landing on "Coming soon" or the role notice.

### RT-009 · P2 · Error states with no frame, heading or way out

- **Portal / route:** `/network/questions/1` as STUDENT ("Only the teacher who asked sees every answer."), `/network/questions/999999` as TEACHER, `/network/school` as STUDENT/PARENT/TEACHER ("School Network's school space is for school leaders."), `/learn/apply` with no `?school=` ("This school isn't taking applications through the School Network.").
- **Component:** `mobile/src/lib/network/live.tsx:51-63` (`NetworkStatus` renders a bare `ErrorText`); `mobile/src/app/(app)/learn/apply.tsx:15-16`.
- **Platforms:** desktop web and phone web. Native not checked.
- **Description:** The page is a single red line in the middle of an empty screen. There's no h1, no portal menu on desktop (School Network pages drop the shell), and no back or home button. The `/learn/apply` message is also wrong: no school was chosen, but it says the school isn't taking applications.
- **Evidence:** `network_questions_1-student-1440.jpg`, `access-network_school-teacher-1440.jpg`, `learn_apply-student-1440.jpg`.
- **Root cause (verified):** `NetworkStatus` has no frame or actions.
- **Fix:** Render these inside the network frame with a heading, an explanation and "Back to School Network" / "Go home" buttons. For `/learn/apply` with no school, redirect to `/learn/schools`.
- **Acceptance test:** Each URL shows a titled state with a working way back, at both widths and in the apps.

### RT-010 · P2 · Links that need sign-in lose their destination

- **Portal / route:** Any signed-in deep link opened while signed out, e.g. `/report/2` (a report card link a parent might get), `/messages/1`, `/classroom/<slug>`.
- **Component:** `mobile/src/app/_layout.tsx:67-80` (after sign-in, `goHome` replaces the route with `/`).
- **Platforms:** desktop web and phone web (redirect seen). Native not checked.
- **Description:** Signed out, `/report/2` goes to `/sign-in?id=2`. The path is lost (only the query survives), and after sign-in the layout replaces whatever page with `/`.
- **Evidence:** `access-desktop.jsonl` / `access-phone.jsonl` NONE rows (`/report/2 → /sign-in?id=2`, `/classroom/… → /sign-in?slug=…`), code at `_layout.tsx:78-80`. **Root cause: probable.** I didn't complete an interactive sign-in (the kit signs in by token, and I don't type passwords), so the post-sign-in landing is from the code, not observed.
- **Impact:** Emailed or shared links (report cards, messages, live classes) drop people on the dashboard.
- **Fix:** Carry the original path as `?next=` (validated to same-origin app paths) and go there after sign-in. On native, keep the pending deep link in memory.
- **Acceptance test:** Signed out, open `/report/2`, sign in → lands on `/report/2`.

### RT-011 · P2 · In-app links aren't real links

- **Portal / route:** Whole app. Across 466 page loads only 4 controls had an `href` (`/explore?q=UNEB|Cambridge|WAEC|KCSE`). Every menu item, card link and footer link is a `div role=link` / `role=menuitem` / `role=tab` without `href`.
- **Platforms:** web only (desktop and phone). Native apps don't have the concept.
- **Description:** People can't open a page in a new tab, middle-click, long-press → "Copy link" on a phone, or see the destination in the status bar. Search engines and link checkers can't follow anything.
- **Evidence:** `crawl.json` / raw `crawl-*.jsonl` `controls[].href` (null for every control except the four `/explore?q=` chips on `/curriculums`).
- **Fix:** On web, render navigation with Expo Router `<Link href>` (or `href` + `hrefAttrs` on Pressable) so it outputs `<a href>`. Native behaviour stays the same.
- **Acceptance test:** `document.querySelectorAll('a[href]')` on any shell page includes every menu and card link.

### RT-012 · P2 · The phone tab bar changes from page to page within a portal

- **Portal / route:** Parent `/network` (tabs become Home / Academics / Messages "3" / Calendar / More; the real parent menu is Family / Messages / Fees / Lessons / More). School `/admin/finance/fees` (Home / Students / Finance / Reports / More vs Dashboard / Set-up / Fees / Lessons / More).
- **Component:** `AppShell.tsx` `portalTabs` → `PortalTabBar` (design tab bars) vs `TabBar`.
- **Platforms:** phone web. Native likely (same shell), unconfirmed.
- **Description:** The bottom tabs swap to the design's set on some pages. Some of those tabs lead to "Coming soon" (Academics → `/family/academics`). The Messages badge said 3 while `/messages` showed 1 unread (badge source unconfirmed).
- **Evidence:** `network-parent-390.jpg`, `admin_finance_fees-institution-390.jpg`.
- **Fix:** One tab bar per portal, from `navFor` filtered by role and served pages.
- **Acceptance test:** On every page of a portal the phone tabs are identical.

### RT-013 · P3 · Every non-learner page asks for the learner's plan and gets a 403

- **Portal / route:** All teacher, parent, school and Command pages (137 of 137 such loads per viewport).
- **Component:** `mobile/src/lib/access/access-context.tsx:70-72,159` with the `portal-context.tsx:44` fallback (same cause as RT-005).
- **Platforms:** desktop web and phone web. Native likely.
- **Description:** `GET /api/v1/access/?payer=learner → 403 "Only a learner has a learner's plan."` and a console error on every load, before the right `payer=teacher|parent|school` call.
- **Evidence:** `crawl.json` `failedRequests`; `api-access.txt`.
- **Fix:** Don't fetch access until `me` is known (same fix as RT-005).
- **Acceptance test:** Zero 4xx requests on a teacher's home page load.

### RT-014 · P3 · Bad ids show "Coming soon", the wrong page or a silent redirect instead of "not found"

- **Routes:** `/@nobody-here-zz`, `/classroom/zzz-none`, `/counseling/zzz-none`, `/courses/zzz-none`, `/live/zzz-none`, `/universities/zzz-none`, `/learn/library/00000000-…`, `/learn/squads/999999`, `/teach/attendance/999999`, `/teach/live-host/999999`, `/past-papers/zz/zz/1900` → "Coming soon". `/teach/grading/999999` → the whole marking queue (the id is ignored; `/teach/grading/1` is identical too). `/network/schools/zzz-none` → silent redirect to `/learn/schools`. Good examples: `/report/999999` ("Report card not found"), `/marks/999999`, `/register/999999`, `/messages/999999`, `/learn/assignments/999999`, `/not-a-real-page` ("Page not found").
- **Component:** e.g. `mobile/src/app/[handle].tsx:56` (checks `mock` before validating the handle); `teach/grading/[assignmentId].tsx` re-exports `GradingScreen` without using the param.
- **Platforms:** desktop and phone web. Native not checked.
- **Fix:** Validate the id before choosing the preview path, and use one not-found state.
- **Acceptance test:** Each invalid URL above shows a not-found state with a way back.

### RT-015 · P3 · Public pages throw React hydration error #418

- **Routes:** 55 desktop and 7 phone loads of public pages (e.g. `/@sarah-kimani`, `/about`, `/activate`, `/consent`, `/digest`, `/event`, `/help`).
- **Platforms:** web only.
- **Description:** `Minified React error #418` (server HTML doesn't match the first client render) as an uncaught page error. The page then re-renders on the client.
- **Evidence:** `crawl.json` `firstConsole`.
- **Root cause:** unknown (likely width- or time-dependent output in the static render).
- **Fix:** Make the first client render match the static HTML (defer width- or time-based branches to an effect).
- **Acceptance test:** No `pageerror` on any public page load.

### RT-016 · P3 · Desktop Messages: opening a conversation doesn't change the address

- **Route:** `/messages` (PARENT, desktop). Clicking "Mary's weekly progress" opens it in the side pane, but the URL stays `/messages`, so Back leaves Messages entirely (it went to `/family/attendance` with a full reload). On phone the same click opens `/messages/1` and Back returns to `/messages` correctly.
- **Evidence:** `refresh-desktop.jsonl` / `refresh-phone.jsonl` back rows.
- **Fix:** Reflect the open thread in the URL (`/messages/1` or `?thread=1`) on wide screens too.
- **Acceptance test:** Desktop: open a thread, press Back → still on Messages.

### RT-017 · P3 · Real pages without an h1

- **Routes:** `/messages/[id]` (all roles), `/network/schools/[slug]`, `/learn/assignments/[id]/feedback`, `/sign-in`, `/sign-up`, `/learn/apply`. Phone only: `/admin/academics`, `/curriculums`.
- **Evidence:** `crawl.json` `h1` empty. (Handed to the accessibility auditor; listed here because it's a per-route fact.)
- **Fix:** One page title per page via the shared `PAGE_TITLE` props.

### RT-018 · P3 · Links that go to the wrong place, or do nothing

- **Routes:** Learner `/network`: "See all: People to Connect With", "See all: Upcoming Events" and "See all: Trending in Education" all open the school directory (`/learn/schools`), and "Events" opens Classes (`/learn/live`). Footer: "Policies" → Terms, "Study Tips" → Maple Shorts, "Announcements" → the weekly digest. School `/admin/academics`: "Reports" → Attendance. Did nothing at all: `/network` "Saved", the four trending hashtags, "Explore Now", "Add Open Day to your calendar" (learner, parent, teacher), "For Schools: Showcase • Enrol • Connect", "Explore Stories"; `/network/school` rail "Teaching Opportunities", "Events", "Partnerships", "Analytics"; learner Library "View All" and "View All 2 Subjects".
- **Platforms:** desktop web (where these controls were clicked). Phone web and native not checked for these controls.
- **Evidence:** section 7 tables; `links-*.jsonl`.
- **Root cause (probable):** The design frames map every label to the nearest existing page or to nothing.
- **Fix:** Point each control at its own destination, or hide it in real builds until that destination exists.
- **Acceptance test:** Link pass: every control's landing page matches its label, and no link-like control is inert.


## 11. Suspected but not confirmed

- **A learner posting into the teachers' network space.** `/network/teaching` gives a learner the teachers' composer ("Ask My Learners", "Share a Resource", "Collaborate (With Teachers)"). I made no writes, so whether `POST /api/v1/network/posts/` accepts a learner's post with teachers-only scope is **untested**. If it does, RT-004 is a P0 safeguarding issue. The logic/permissions auditor should test it.
- **"Apply Now" on the learner's School Network feed opened Messages.** The first "Apply Now" in DOM order may be a teacher-vacancy post's button (which `FeedPage.tsx:28-35` deliberately sends to Messages) rather than the school card's. I didn't confirm which one was clicked.
- **Phone Messages badge.** The parent's design tab bar on `/network` shows Messages "3"; `/messages` showed 1 unread. Badge source not traced.
- **Fees summary arithmetic.** `/admin/finance/fees` (phone) shows Collected UGX 3.06M "31% of billed" and Outstanding UGX 5.95M "60% of billed": about UGX 0.97M (9%) is unaccounted for. Not my area; passed to the finance/logic auditor.
- **Library "Open …" first click doing nothing.** On desktop, the first "Open" sometimes opened no tab, and the next click opened two. That may be my harness's popup timing.
- **Native apps.** RT-001, RT-004, RT-005, RT-006, RT-012 and RT-013 sit in shared React Native code and are likely on iOS and Android too. Not checked.
