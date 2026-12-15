# Implementation report: curriculum, Antigravity integration and backend wiring

The final report the programme's Phase 18 asks for, as of 8 December 2026. The work sits on branch
`quality-phase-0`, a CI-only branch: it is not merged into `main`, and nothing is deployed. Each section points to
the record that holds the detail rather than repeating it. Unresolved issues are listed, not smoothed over.

## 1. Curriculum alignment

**Scope.** Uganda, Primary 4 to Senior 6. Nursery to Primary 3 left the programme (N1): their rows stay so older
records keep their class, and nothing new is made on them.

**Completed integrations.**
- The Lower Secondary CBC programme, phases 2a to 8d (`docs/curriculum-cbc.md`). Its own report,
  `docs/curriculum-cbc-report.md`, covers sources, versions, migration results and tests.
- NCDC library phases N1 to N8 (`docs/curriculum-ncdc.md`).
  - Lower Secondary syllabuses and assessment items for twelve subjects.
  - Every primary item from P4 to P7, in NCDC's item format.
  - Book plans and the four-stage review.
  - The co-curricular programme and the counselling record.
- Primary P4 to P7 as Maple's CBC adaptation of NCDC's books (`docs/curriculum-primary.md`).

**Academic mappings.** Topics, outcomes, constructs and bases of assessment are stored per subject and class. Library
items, exercises, practicals, Activities of Integration and Project Work are linked to them. NCDC's own material
is kept apart from Maple's adaptations, and nothing of Maple's is labelled NCDC's.

**Validation.** The curriculum's tests and checks are recorded in `docs/curriculum-cbc-tests.md`:
- 41 of 41 CBC, resource and navigation tests passed;
- 12 of 12 migration checks passed;
- of the §75–79 checks, 47 passed, 1 failed (project evidence uploads) and 6 are blocked (offline);
- of the 85 runs by platform, 61 passed, 10 are blocked and 14 were not run.

**Source gaps** (`docs/curriculum-cbc-report.md` §5):
- English, Mathematics, Geography and CRE are held only as Accelerated Education syllabuses. Other subjects on the menu have no syllabus held, and their topics stay empty rather than invented.
- None of these is held yet:
  - NCDC's Lower Secondary assessment framework;
  - UNEB's UCE guidelines, specifications and sample papers;
  - project and Activity of Integration guidance;
  - amendments since 2019;
  - licences for learning materials.
  
  Until they are, no UCE formula, weighting or exam format is set.
- Every imported topic, outcome and resource awaits academic review.

**Fixed today.** Sign-up still offered Primary 1 to 3 (`6153ceb`). The design seed's sample school was Primary 1A to 1C, and the learner's live classes were Primary 1 (`15f51f4`).

## 2. Antigravity integration

The full record is `docs/antigravity-integration.md`: the baseline, every part Antigravity changed, the checks run on its working tree, and defects D1 to D25. D17 is skipped because it is the name of the one-page rule. It also gives each part's status and commit.

- **Reviewed.** Antigravity's uncommitted working tree in this checkout. It had no branch or commits of its own; every change was reviewed against `HEAD` before any was taken.
- **Integrated.** These parts passed review, were committed with tests, and were pushed:
  - the sample pictures' move (`f3a1187`);
  - the teacher platform API and screens (`87cbd75`, `4c740b6`);
  - library thumbnails (`0b24d9f`);
  - messages folders and read state (`f583713`);
  - the subject workspace (`ceeed67`);
  - learner progress (`cb5e87f`);
  - assignments (`6f02504`);
  - the sample messages and marks (`1c1e867`);
  - Shorts' subject filter (`67e50cc`);
  - the home's set-up prompt (`8ab76ec`);
  - Explore's class filter (`af4d5ca`);
  - the curriculum cards (`96f4517`);
  - the learner menu (`39c4319`);
  - the notification bell (`27ea385`).
- **Defects.** There were 24, each ranked Critical, High or Medium in the record. Every defect in an integrated part was fixed before it went in, and each fix has a test that fails on Antigravity's version.
- **Excluded, with reasons:**
  - **Mastery and collaborative intelligence (D3 to D6).** The service invents learners and figures, any school role can read any learner, its snapshot reads the whole curriculum under fixed defaults, and ingestion hides database errors.
  - **The learner plan (D14).** It invents a plan and figures, and mixes engagement with mastery.
  - **Billing (D15).** It shows another learner's sample account to real users.
  - **The teacher chrome and the shared contexts (D23).** The teacher chrome goes against the approved navigation, and the contexts depend on another session's uncommitted file.
  - **Panels that read the mastery service, and the narrowed reader (D24).**
  - **Sample data that relabels Maple's samples as NCDC's or UNEB's (D7, D19, D25).**
  - **The programme snapshot (D9).** The API stays the one source.
  
  These stay uncommitted in the checkout, as Antigravity left them, for their owner to keep or discard.
- **Conflicts.** Where Antigravity's hunks shared a file with integrated work, only the reviewed hunks were committed. The rest were left in the working tree, and Antigravity's originals were backed up outside the repository.
- **Integration tests.** The results are in section 6.

## 3. Git repository

- **Branch:** `quality-phase-0`, pushed to `origin` after every commit. Nothing was force-pushed, and nothing was merged to `main`.
- **Today's commits,** in order:
  - `f20f054` to `7839a7d`: the Antigravity audit and integration;
  - `6153ceb`: sign-up;
  - `15f51f4`: the seed and samples;
  - `d8be078`: the wiring tracker;
  - then the fixes listed in section 6 and this report.
- **Continuous integration:** see section 6.
- **Uncommitted changes:** only Antigravity's parts that were not integrated (section 2), and files other sessions keep (`mobile/src/lib/dev-context.ts` and its users). None of this session's own work is left uncommitted.

## 4. Backend wiring

The tracker, `docs/backend-wiring-tracker.md`, holds the page-by-page status. It counts the 208 route-and-owner pairs the real-build crawl opens:

| Status | Pairs |
|---|---|
| Functionality verified (a journey test works it on the API) | 14 |
| Fully connected (served on the API and crawled clean) | 170 |
| Partially connected (the plan: its milestones wait for a plan API) | 1 |
| Backend ready (billing: the API exists, the page is held) | 1 |
| Mock only (`/design-system`, a design reference) | 1 |
| Blocked (no data model or a decision is needed first) | 21 |

- **Pages wired since the first count,** each on the Go API with its data moved into the database by the design seed and its pictures into `site_assets` (D17: one implementation per page, drawn in the design's look; what cannot work is hidden, not faked):
  - the schools' plans and pricing, and the live classroom (`7565e4f`);
  - the universities directory and a university's page (`48c0b22`);
  - the next live event and the certificate check (`65838ce`);
  - the weekly digest from a private link (`361248e`);
  - paying a school invoice from a private link, in the sandbox (`37af3a7`);
  - Maple Command's teacher payouts (`10c75aa`), subscriptions (HASH7) and payment transactions (HASH9);
  - and the teacher's earnings page now passes axe (HASH8).
- **Held pages.** 23 routes answer "Page not found" on a real build (`mobile/src/lib/unbuilt.ts`): 21 are blocked (the tracker gives each reason), billing waits on another session's file, and `/design-system` is never meant for a real build.
- **Not finished on wired pages.** Nothing in the app issues or sends digest links or pay links yet: no button in the school's fees pages and no WhatsApp or SMS sender. The design seed issues one of each, and the API issues pay links to a school's fees staff.
- **APIs added in the first integration** (`87cbd75`), each on its own migration with integration tests: the teacher home and its interventions, the teaching calendar, learners with cohorts and scores, class spaces, the grading queue, earnings with payout methods and withdrawals, messages' folders and read state, the assessment builder's configuration, the storefront editor and library thumbnails.
- **Database entities.** Migrations up to `00093` are applied on this branch (`00091` certificates, `00092` digest links, `00093` pay links among the latest). Antigravity's `00088` and `00090` (mastery) are not integrated.
- **Outstanding functionality.**
  - Maple's own ledger, which the 15 blocked Command finance pages need.
  - Guardian consent (D5, T-44), a counselling-call API, a QR sign-in design and short videos.
  - A plan API.
  - Billing built on the wallet, access and payments APIs, in sandbox.
  - Issuing and sending digest and pay links from the app.
  - Mastery from evidence, rebuilt in Go once D3 to D6 are fixed.
  - Python for analytics only.

## 5. Development data

- **Seed script:** `api/cmd/seed-design`, fed by `npm run db:design`. It builds the design database from the design build's samples. It is idempotent: it drops and rebuilds a database whose name must end in `_design`, and refuses to run in production.
- **Updated today:**
  - the sample school runs Primary 4 to 6;
  - the learner's live classes are Senior 1;
  - the seed refuses any class below Primary 4;
  - it reads the marks and conversations in the API's shape, which had stopped it running since `1c1e867`;
  - the export carries every conversation.
  
  It built a scratch database end to end: 39 people and 7 classes, with no class below Primary 4.
- **Dataset contents.**
  - Two schools and their term.
  - Classes, rosters, timetable, attendance and marks.
  - Fee items, invoices and payments.
  - The library and catalogue, live classes, tutors and bootcamps.
  - Messages, notices and the teacher's calendar.
  - The sample pages and their 655 pictures.
- **Sample accounts.** Six sign-ins: learner, teacher, parent, school, accountant and Maple Command. They are written to the git-ignored `.local/design-accounts.env`, never committed.
- **Curriculum fixtures.** The curriculum migrations and the curriculum import (`api/cmd/curriculum-import`).
- **Assessment evidence.** Marks, report cards and the Speed-Grader queue.
- **Finance.** Sandbox finance only: fee structures, invoices, installments, bursaries and payments, with the payment provider in test mode.
- **Not rebuilt.** The shared `maple_design` database was not rebuilt by this work. `npm run db:design` rebuilds it.

## 6. Testing

The statuses are Pass, Fail, Blocked and Not Run. Nothing that was not run is marked Pass.

TESTING_TABLE

## 7. Remaining work

REMAINING_WORK
