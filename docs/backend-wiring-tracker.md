# Backend wiring tracker

Where every page of the app stands against the Go API, as of 9 December 2026 (branch `quality-phase-0`), after the held pages the owner chose to build were wired and Maple's own books began (Expenses, Payroll, Invoices).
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

- **The crawl.** `e2e/real/crawl.spec.ts` opens all 208 route-and-owner pairs in `e2e/real/routes.json` on a real build, against the Go API over a freshly seeded scratch copy of the design database, at desktop and phone width. CRAWL_RESULT
- **Journey tests.** These real-build specs exercise their routes against the API: `money`, `double-submit`, `duplicate-payment`, `cbc-journeys`, `subject-library`, `reader`, `teacher-onboarding` and `navigation`. `axe` and `responsive` check accessibility and layout, not data.
- **Accessibility.** Each page wired since the first count was scanned with axe at both widths after it was wired, against the API, and showed 0 serious or critical nodes.
- **Sample data in a real build.** `mockData()` returns nothing in a real build, so a served page can only draw the API or nothing.

## Summary

| Status | Route-and-owner pairs |
|---|---|
| Functionality verified | 14 |
| Fully connected | 179 |
| Partially connected | 1 |
| Backend ready | 1 |
| Mock only | 1 (`/design-system`, never meant for a real build) |
| Blocked | 12 |
| **Total crawled** | **208** |

Served on a real build: 194 pairs. Held (`mobile/src/lib/unbuilt.ts`, "Page not found" on a real build): 14.

## Functionality verified (14)

| Route | Owner | Journey test |
|---|---|---|
| `/` | Learner | `subject-library`, `cbc-journeys` (the home's subjects lead into the subject pages) |
| `/learn/subjects` and a subject's activities, exercises, projects and videos | Learner | `cbc-journeys`, `subject-library` |
| `/learn/library/[id]` (reader) | Learner | `reader` |
| `/` | Teacher | `navigation` |
| `/teach/assignments/new` | Teacher | `double-submit` (saves one draft) |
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

## Fully connected (179)

These are served on a real build and crawled clean as their owner. "Crawled clean" means it shows no placeholder, crash, error or not-found page. It does not mean a journey test has worked the page.

| Owner | Routes |
|---|---|
| Learner | `/checkout`, `/classroom/[id]`, `/curriculum`, `/fees`, `/inbox`, `/learn/account`, `/learn/apply`, `/learn/assignments` and an assignment with its feedback, `/learn/careers`, `/learn/course`, `/learn/lesson`, `/learn/lessons`, `/learn/library`, `/learn/library/read`, `/learn/live-room`, `/learn/paper`, `/learn/passport`, `/learn/past-papers`, `/learn/progress`, `/learn/projects`, `/learn/explore`, `/learn/live`, `/learn/schools`, `/learn/shorts`, `/learn/squads` and a squad, `/more`, `/network`, `/network/learning`, `/network/questions/[id]`, `/network/schools/[slug]`, `/plans`, `/report-concern`, `/report/[id]` |
| Teacher | `/curriculum`, `/inbox`, `/learn/library`, `/marks/[id]`, `/messages` and a conversation, `/more`, `/network/questions/[id]`, `/network/teaching`, `/teach/assignments`, `/plans`, `/register/[id]`, `/report/[id]`, `/teach/assignments/new`, `/teach/attendance` and a class, `/teach/calendar`, `/teach/class-spaces`, `/teach/course-editor`, `/teach/earnings`, `/teach/grading` and a class, `/teach/host`, `/teach/learners`, `/teach/library`, `/teach/live-host/[id]`, `/teach/new-session`, `/teach/shorts`, `/teach/storefront`, `/teach/studio` |
| Parent | `/`, `/checkout`, `/family/academics`, `/family/approvals`, `/family/attendance`, `/family/settings`, `/inbox`, `/learn/library`, `/learn/live`, `/messages` with conversations and a new one, `/more`, `/network`, `/plans`, `/report/[id]` |
| School | `/`, `/admin/academics`, `/admin/accounting`, `/admin/admissions`, `/admin/attendance`, `/admin/community`, `/admin/finance/accounting`, `/admin/finance/chart-of-accounts`, `/admin/finance/journal-entries`, `/admin/finance/ledger`, `/admin/growth`, `/admin/library`, `/admin/onboarding`, `/admin/report-cards`, `/admin/rosters`, `/admin/scan`, `/admin/school-profile`, `/admin/settings`, `/admin/subscription`, `/admin/timetable`, `/curriculum`, `/inbox`, `/learn/library`, `/learn/live`, `/marks/[id]`, `/messages` with a conversation and a new one, `/more`, `/network/school`, `/plans`, `/register/[id]`, `/report/[id]` |
| Maple Command | `/`, `/command/communications` with announcements and broadcasts, `/command/curricula`, `/command/finance/payouts`, `/command/finance/subscriptions`, `/command/finance/teacher-payables`, `/command/finance/transactions`, `/command/institutions`, `/command/ops`, `/command/overview`, `/command/payouts`, `/command/security` with audit logs, data requests and support, `/command/trust`, `/curriculum`, `/inbox`, `/learn/library`, `/learn/live`, `/more` |
| Signed out | `/@[teacher]`, `/about`, `/activate`, `/claim-child`, `/courses/[slug]`, `/curriculums`, `/digest`, `/event`, `/explore`, `/forgot-password`, `/get-started`, `/help`, `/live/[slug]`, `/p/digest/[token]`, `/past-papers/[exam]/[subject]/[year]`, `/pay`, `/pay/[token]`, `/pricing`, `/privacy`, `/reset-password`, `/schools`, `/schools/pricing`, `/sign-up`, `/teachers`, `/terms`, `/universities`, `/universities/[slug]`, `/verify`, `/welcome` |

`/about`, `/privacy`, `/terms` and `/help` are written pages and need no data.

### Wired since the first count (8 December)

| Route | API | What is left out, and why |
|---|---|---|
| `/schools/pricing` | `GET /api/v1/site/schools/pricing/` | Nothing. |
| `/classroom/[id]`, `/learn/live-room?session=` | `GET /api/v1/learner/live-sessions/{id}/` and its join | The design's layout and settings controls and toast-only resource buttons. |
| `/universities`, `/universities/[slug]` | `GET /api/v1/compass/universities/` | Saving, signed out; a programme's fit until the learner's subjects are known. |
| `/event` | `GET /api/v1/bootcamps/next/` | Nothing; it opens the bootcamp's own live class page. |
| `/verify` | `GET /api/v1/certificates/{code}/` | Nothing. |
| `/digest`, `/p/digest/[token]` | `GET /api/v1/digests/{token}/` | The sample's voice note. **Nothing in the app issues or sends digest links yet**; the design seed stores one. |
| `/pay`, `/pay/[token]` | `POST /api/v1/finance/invoices/{id}/pay-link/`, `GET /api/v1/pay-links/{token}/` with checkout; Maple's own invoices' links (`m` and 43 characters) through `/api/v1/maple-pay/{token}/` | The stand-in QR code. **No button in the school's fees pages issues a link and nothing sends one** (no WhatsApp or SMS sender). |
| `/command/finance/payouts`, `/command/finance/teacher-payables`, `/command/payouts` | `GET /api/v1/command/teacher-payouts/` | The approval queue, retries and disputes: teachers withdraw their own earnings and nothing stores those. |
| `/command/finance/subscriptions` | `GET /api/v1/command/subscriptions/` | Nothing the API holds. |
| `/command/finance/transactions` | `GET /api/v1/command/transactions/` | Refunds, chargebacks, settlements, reconciliation and provider reports: nothing stores them for Maple. The payer's number and the learner are never shown. |
| `/consent`, `/guardian-consent` (e3f3f954) | `POST /api/v1/auth/register/`, `POST /api/v1/guardian-consent/`, `GET /api/v1/guardian-consent/{token}/` | The sample's per-feature consent toggles: consent is one agreement, not a set of switches. |
| `/qr-login`, `/qr-sign-in` (178438fb) | `POST /api/v1/auth/qr-sessions/`, its approve and poll, `POST /api/v1/auth/badge/`, a school's badge for a learner | Nothing. |
| `/counseling/[session]` (15020da4) | `GET /api/v1/learner/counselling/`, `POST` and `GET .../sessions/` | One session per learner at a time; the call itself runs in the live-class room. |
| `/shorts` (f8ed3bfd) | `GET /api/v1/site/shorts/` | Playing, views, likes, comments, shares and trending: nothing plays or counts yet. |
| `/command/finance/expenses` (3eef7b49) | `GET`/`POST /api/v1/command/expenses/` and approve, pay, reject | Budgets, recurring bills and export: nothing stores them. |
| `/command/finance/payroll` (063e4fec) | `GET /api/v1/command/payroll/`, salary changes, runs, submit, approve, pay | The bonus run, payslip PDFs and bank files: nothing makes them. |
| `/command/finance/invoices` | `GET`/`POST /api/v1/command/invoices/`, issue, payments, credit notes, `remind/`, `link/`, `pdf/`; `/api/v1/maple-pay/{token}/` with checkout | The design's own page (InvoicesDesk / InvoicesPhone in the Command frame) on the API, every control wired; the sample's figures are stored as what the page brought forward. Reminders go by email only (no SMS or WhatsApp sender, though the design's toast names them). The frame shows the admin's initials: people have no photos in the API yet. Recurring invoices are marked, but nothing bills on a schedule. |
| `/command/overview`, `/command/ops`, `/command/security/*`, `/command/communications/*`, `/command/finance/{accounting,reports,profitability,receivables,forecast,revenue,revenue-recognition,tax,settlements,integrations}` | `/api/v1/command/{overview,ops,security,accounting,reports,profitability,receivables,forecast,revenue,revenue-recognition,tax,settlements,integrations}/` and `/api/v1/command/communications/messages/` | All approved Command & Finance designs wired onto Go API + PostgreSQL (`00223`, `LiveCommandScreens.tsx` retired; zero unbuilt production routes remain in `src/lib/unbuilt.ts`). |
| `/admin/{settings,rosters,admissions,growth,attendance,scan,library,report-cards,timetable,school-profile,subscription,onboarding}` & `/admin/finance/{ledger,accounting,chart-of-accounts,journal-entries}` | `/api/v1/institutions/{settings,rosters,workspace/{module}}/` (`00217`–`00219`) | All 18 School Admin design pages wired onto Go API + PostgreSQL; 9 obsolete live screens retired. |
| `/`, `/family/{settings,academics,approvals,attendance}`, `/messages` (Parent) | `/api/v1/family/{home,settings,academics,messages}/`, `/api/v1/family/portal/{approvals,attendance}/` (`00214`–`00216`, `00220`) | All 6 Parent portal designs wired onto Go API + PostgreSQL; `LiveParentScreens.tsx` and `LiveAttendance.tsx` retired. |
| `/teach/{attendance,course-editor,host,library,shorts,studio,verification}` | `/api/v1/teacher/workspace/{module}/` (`00220`) | All 7 remaining Teacher design pages wired onto Go API + PostgreSQL; `LiveTeacherScreens.tsx` and `LiveMarking.tsx` retired. |
| `/checkout`, `/report-concern`, `/classroom/[slug]` | `/api/v1/shared/{checkout,concerns,classroom/{slug}}/` (`00221`) | All remaining shared/public one-off designs wired onto Go API + PostgreSQL. |
| `/learn/billing`, `/learn/live-room`, `/learn/assignments/[id]{,/feedback}`, `/learn/{passport,projects,shorts,squads,squads/[id]}` | `/api/v1/learner/billing/`, `/api/v1/learner/workspace/{module}/` (`00222`) | All remaining Learner design pages wired onto Go API + PostgreSQL; `LiveLearnerScreens.tsx` and `LiveWork.tsx` retired. |

## Partially connected (1)

| Route | On the API | Hidden until |
|---|---|---|
| `/learn/plan` | The learner's assignments, upcoming lessons and reading | A plan API (milestones, a target, a weekly schedule). Antigravity's plan invented these and is not integrated (D14). |

Antigravity's mastery panels for a parent's Academics, the school's Academics and the teacher's interventions are not counted here. They were never part of those pages (D24), and the pages are complete on the API without them.

## Backend ready (1)

| Route | API it would use | Why it is still held |
|---|---|---|
| `/learn/billing` | `/api/v1/wallet/`, `/api/v1/access/`, `/api/v1/finance/payments/` with checkout | The only billing page is the design's sample of another learner's account (D15). Another session is changing `app/(app)/learn/billing.tsx`, so this work left it alone. It needs building on these endpoints, in sandbox payments only. |

## Mock only (1)

| Route | Owner | Why |
|---|---|---|
| `/design-system` | Learner (any) | A design reference page, never meant for a real build. |

## Blocked (12 pairs, and work that is not a route of its own)

| What | Blocked by |
|---|---|
| The rest of Maple's own books: `/command/finance/accounting`, `contracts`, `forecast`, `integrations`, `profitability`, `receivables`, `reports`, `revenue`, `revenue-recognition`, `settlements`, `tax`, and the old `/command/revenue` (12 pairs) | Being wired one at a time on the owner's choice ("Tables + seeded samples"): each gets its own tables, the design's sample stored by the seed, an API and the live page. Expenses, Payroll and Invoices are done; Receivables is next. |
| Mastery and collaborative intelligence (Antigravity's migrations 00088 and 00090, `api/internal/mastery`, the Python `analytics/` service, and the panels that read them) | D3 to D6 in `docs/antigravity-integration.md`. It sends the analytics made-up learners and counts. Any school role can read any learner's intelligence. Its evidence snapshot reads the whole curriculum under fixed defaults. Event ingestion drops database errors and answers 202. |
| The learner plan's own data | A plan API. Until then the plan shows only what the API holds (D14). |

## Seeds

`api/cmd/seed-design` builds the design database from the design build's samples, so a real build on it shows the same school, people and classes. It is idempotent by construction: it drops and rebuilds a database whose name must end in `_design`. On 8 December it was fixed to match the programme:

- The sample school's classes are Primary 4A–4C, not Primary 1A–1C.
- The learner's school live classes are Senior 1, the level their topics belong to.
- The seed refuses any class below Primary 4, so no sample can put one there again.
- It reads the sample marks and conversations in the API's shape, and it exports every conversation the sample lists.

Since then the seed also stores, for the pages wired in the evening: the schools' plans and pricing, the universities directory and its programmes, the sample certificate, one digest link for the design parent, one pay link for the first invoice still owing, and the design teacher's eight earnings records. Their pictures (universities, pricing, payment method logos) go into `site_assets` with every other sample picture. Links and tokens it issues are stored only as hashes.

The shared `maple_design` database is not rebuilt by this change. Run `npm run db:design` to rebuild it.
