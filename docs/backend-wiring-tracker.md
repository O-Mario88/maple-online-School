# Backend wiring tracker

Where every page of the app stands against the Go API, as of 8 December 2026 (branch `quality-phase-0`).
The statuses are the ones the wiring work uses:

| Status | Means |
|---|---|
| Mock only | Only the design build draws it, from sample data. A real build answers "Page not found" (`src/lib/unbuilt.ts`), and no API exists for it yet. |
| Partially connected | A real build serves it on the API, and a part the API cannot back yet is hidden (D17), not faked. |
| Backend ready | The API it needs exists, but a real build does not serve the page yet. |
| Wiring in progress | Being wired now. |
| Fully connected | A real build serves it on the API with no sample data. The real-build crawl opened it as its owner and found no "Coming soon", crash, error message, not-found page or wrong-role notice. |
| Functionality verified | Fully connected, and a real-build journey test (`mobile/e2e/real`) works it end to end against the API. |
| Blocked | Cannot be wired until something else is fixed or built; the row says what. |

Nothing is **Wiring in progress** today.

## How this was measured

- **The crawl.** `e2e/real/crawl.spec.ts` ran on 8 December against a real build and the Go API on a scratch copy of the design database. It covered all 206 route-and-owner pairs in `e2e/real/routes.json`, at desktop width, and took 5.8 minutes.
  - It found 0 "Coming soon" screens, 0 crashes, 0 error messages, 0 not-found pages and 0 wrong-role notices.
  - All 37 held routes answered "Page not found".
  - There were 59 uncaught page errors, within the limit `e2e/real/limits.json` holds. The crawl attributes them to React #418, where the static page is drawn at phone width and then redrawn at desktop width. This run's per-route messages were not kept, so that is the crawl's earlier finding, not re-read here.
- **Journey tests.** These real-build specs exercise their routes against the API: `money`, `double-submit`, `duplicate-payment`, `cbc-journeys`, `subject-library`, `reader`, `teacher-onboarding` and `navigation`. `axe` and `responsive` check accessibility and layout, not data.
- **Sample data in a real build.** `mockData()` returns nothing in a real build, so a served page can only draw the API or nothing.

## Summary

| Status | Route-and-owner pairs |
|---|---|
| Functionality verified | 14 |
| Fully connected | 154 |
| Partially connected | 1 |
| Backend ready | 5 |
| Mock only | 32 |
| Blocked | Mastery, the learner plan's own data and billing (below); none of them is a route of its own |
| **Total crawled** | **206** |

## Functionality verified (14)

| Route | Owner | Journey test |
|---|---|---|
| `/` | Learner | `subject-library`, `cbc-journeys` (the home's subjects lead into the subject pages) |
| `/learn/subjects` and a subject's activities, exercises, projects and videos | Learner | `cbc-journeys`, `subject-library` |
| `/learn/library/[id]` (reader) | Learner | `reader` |
| `/` | Teacher | `navigation` |
| `/new-assignment` | Teacher | `double-submit` (saves one draft) |
| `/messages/new` | Teacher | `double-submit` (sends one message) |
| `/learners/[id]` | Teacher | `double-submit` (one family note) |
| `/learn/live` | Teacher | `double-submit` (saves one lesson) |
| `/teach/verification` | Teacher | `teacher-onboarding` |
| `/fees` | Parent | `money`, `double-submit`, `duplicate-payment` (sandbox payment prompt) |
| `/fees` | School | `double-submit` (records one payment) |
| `/admin/finance/fees` | School | `money`, `double-submit`, `duplicate-payment` |
| `/command/trust-queue` | Maple Command | `teacher-onboarding` |
| `/sign-in` | Signed out | every spec signs in through it |

`cbc-journeys` also opens `/learn/assignments`, `/learn/past-papers`, `/learn/library` and `/learn/progress` as the learner, but only checks that they open. They count as fully connected.

## Fully connected (154)

These are served on a real build and crawled clean as their owner. "Crawled clean" means it shows no placeholder, crash, error or not-found page. It does not mean a journey test has worked the page.

| Owner | Routes |
|---|---|
| Learner | `/checkout`, `/curriculum`, `/fees`, `/inbox`, `/learn/account`, `/learn/apply`, `/learn/assignments` and an assignment with its feedback, `/learn/careers`, `/learn/course`, `/learn/lesson`, `/learn/lessons`, `/learn/library`, `/learn/library/read`, `/learn/paper`, `/learn/passport`, `/learn/past-papers`, `/learn/progress`, `/learn/projects`, `/learn/explore`, `/learn/live`, `/learn/schools`, `/learn/shorts`, `/learn/squads` and a squad, `/more`, `/network`, `/network/learning`, `/network/questions/[id]`, `/network/schools/[slug]`, `/plans`, `/report-concern`, `/report/[id]` |
| Teacher | `/curriculum`, `/inbox`, `/learn/library`, `/marks/[id]`, `/messages` and a conversation, `/more`, `/network/questions/[id]`, `/network/teaching`, `/teach/assignments`, `/plans`, `/register/[id]`, `/report/[id]`, `/teach/assignments/new`, `/teach/attendance` and a class, `/teach/calendar`, `/teach/class-spaces`, `/teach/course-editor`, `/teach/earnings`, `/teach/grading` and a class, `/teach/host`, `/teach/learners`, `/teach/library`, `/teach/live-host/[id]`, `/teach/new-session`, `/teach/shorts`, `/teach/storefront`, `/teach/studio` |
| Parent | `/`, `/checkout`, `/family/academics`, `/family/approvals`, `/family/attendance`, `/family/settings`, `/inbox`, `/learn/library`, `/learn/live`, `/messages` with conversations and a new one, `/more`, `/network`, `/plans`, `/report/[id]` |
| School | `/`, `/admin/academics`, `/admin/accounting`, `/admin/admissions`, `/admin/attendance`, `/admin/community`, `/admin/finance/accounting`, `/admin/finance/chart-of-accounts`, `/admin/finance/journal-entries`, `/admin/finance/ledger`, `/admin/growth`, `/admin/library`, `/admin/onboarding`, `/admin/report-cards`, `/admin/rosters`, `/admin/scan`, `/admin/school-profile`, `/admin/settings`, `/admin/subscription`, `/admin/timetable`, `/curriculum`, `/inbox`, `/learn/library`, `/learn/live`, `/marks/[id]`, `/messages` with a conversation and a new one, `/more`, `/network/school`, `/plans`, `/register/[id]`, `/report/[id]` |
| Maple Command | `/`, `/command/communications` with announcements and broadcasts, `/command/curricula`, `/command/institutions`, `/command/ops`, `/command/overview`, `/command/security` with audit logs, data requests and support, `/command/trust`, `/curriculum`, `/inbox`, `/learn/library`, `/learn/live`, `/more` |
| Signed out | `/@[teacher]`, `/about`, `/activate`, `/claim-child`, `/courses/[slug]`, `/curriculums`, `/explore`, `/forgot-password`, `/get-started`, `/help`, `/live/[slug]`, `/past-papers/[exam]/[subject]/[year]`, `/pricing`, `/privacy`, `/reset-password`, `/schools`, `/sign-up`, `/teachers`, `/terms`, `/welcome` |

`/about`, `/privacy`, `/terms` and `/help` are written pages and need no data.

## Partially connected (1)

| Route | On the API | Hidden until |
|---|---|---|
| `/learn/plan` | The learner's assignments, upcoming lessons and reading | A plan API (milestones, a target, a weekly schedule). Antigravity's plan invented these and is not integrated (D14). |

Antigravity's mastery panels for a parent's Academics, the school's Academics and the teacher's interventions are not counted here. They were never part of those pages (D24), and the pages are complete on the API without them.

## Backend ready (5)

| Route | API it would use | Why it is still held |
|---|---|---|
| `/learn/billing` | `/api/v1/wallet/`, `/api/v1/access/`, `/api/v1/finance/payments/` with checkout | The only billing page is the design's sample of another learner's account (D15). It needs building on these endpoints, in sandbox payments only. |
| `/learn/live-room` | `/api/v1/live-sessions/` and its join | The room view is design-only; live classes run in Jitsi or BigBlueButton through the join link today. |
| `/classroom/[slug]` | `/api/v1/open-classes/` (public, join, save) | `/live/[slug]` already serves the open class; this older room page is held. |
| `/counseling/[session]` | `/api/v1/counselling/{session}/` | The session page is design-only; the counselling record (N8c) is served from the class spaces. |
| `/schools/pricing` | `/api/v1/site/pricing/` | `/pricing` serves the prices; the schools page repeats them from samples. |

## Mock only (32)

| Route | Owner | Why |
|---|---|---|
| `/command/finance/*` (18 pages) and the old `/command/payouts` and `/command/revenue` | Maple Command | Maple's own books (accounting, payroll, tax, payouts and the rest) have no API. School finance is a different API and is served. |
| `/pay`, `/pay/[token]` | Signed out | There is no pay-by-link token endpoint. |
| `/consent`, `/guardian-consent` | Signed out | There is no guardian-consent endpoint. The co-curricular consent endpoint is a different thing. |
| `/digest` (and `/p/digest/[token]`, which the crawl does not open) | Signed out | There is no digest API. |
| `/event` | Signed out | There is no public event API. |
| `/qr-login`, `/qr-sign-in` | Signed out | There is no QR sign-in API. |
| `/shorts` | Signed out | There is no public shorts feed. The learner's `/learn/shorts` is served. |
| `/universities`, `/universities/[slug]` | Signed out | Higher Education (Career Compass) is planned, not built. |
| `/verify` | Signed out | There is no public verification lookup. Staff verify accounts and schools from Command. |
| `/design-system` | Learner (any) | A design reference page, never meant for a real build. |

## Blocked

| What | Blocked by |
|---|---|
| Mastery and collaborative intelligence (Antigravity's migrations 00088 and 00090, `api/internal/mastery`, the Python `analytics/` service, and the panels that read them) | D3 to D6 in `docs/antigravity-integration.md`. It sends the analytics made-up learners and counts. Any school role can read any learner's intelligence. Its evidence snapshot reads the whole curriculum under fixed defaults. Event ingestion drops database errors and answers 202. |
| The learner plan's own data | A plan API. Until then the plan shows only what the API holds (D14). |
| Billing on the API | Building the page on wallet, access and payments in sandbox (D15). This is listed under Backend ready; it is blocked only on the build. |

## Seeds

`api/cmd/seed-design` builds the design database from the design build's samples, so a real build on it shows the same school, people and classes. It is idempotent by construction: it drops and rebuilds a database whose name must end in `_design`. On 8 December it was fixed to match the programme:

- The sample school's classes are Primary 4A–4C, not Primary 1A–1C.
- The learner's school live classes are Senior 1, the level their topics belong to.
- The seed refuses any class below Primary 4, so no sample can put one there again.
- It reads the sample marks and conversations in the API's shape, and it exports every conversation the sample lists.

The shared `maple_design` database is not rebuilt by this change. Run `npm run db:design` to rebuild it.
