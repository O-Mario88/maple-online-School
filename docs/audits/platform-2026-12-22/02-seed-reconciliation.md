# 2. Seed coverage and reconciliation

Edwin asked on 21 Dec: "remember to seed the database to match what is on the frontend for a more accurate testing."
This section measures how far the seeded database already does that. The measurements were taken on a disposable
database, `maple_5cl7fv_audit_design`, seeded by `api/cmd/seed-design` from a fresh export of the frontend's sample data.

## How it was measured

- **Records** (`data/seed-reconciliation.sql`): every class, lesson, live session, assessment, fee item, invoice,
  library item, message thread and design account that the sample API names is looked up in the seeded tables.
- **Pages** (`mobile/e2e/audit/seed-text.spec.ts`, results in `data/seed-coverage.csv`):
  - Each of the 133 approved pages in `e2e/design-pages.json` is opened twice at 1536 × 1024, Kampala time: on the
    design build (sample data) and on the real build (Go API on the seeded database), signed in as the page's role.
  - Every figure (money, percentages, numbers of two or more digits) and every capitalised name of two to four words
    in the sample page is then looked for on the real page.
  - Dates, weekdays, clock times and "x ago" phrases are removed first, because they follow the day.
  - Sample records the seeded database stores under another id are opened at that id (`e2e/audit/live-urls.json`).
  - A page is read only once its text has held still for 1.5 seconds. The first run read some pages before a late
    count arrived, and all 92 pages that fell short were then compared again this way.
- **Repeatability**: two empty databases were seeded independently. Each table's rows were hashed without timestamps,
  generated ids and secrets.

## Results

| Measure | Result |
| --- | --- |
| Sample API records found in the database | 32 of 34 (the 2 "missing" live sessions are stored under their lesson's title, so they are mapped, not missing) |
| Approved pages compared | 131 of 133 (2 blocked by the design build itself) |
| Pages showing every sample figure and name | 42 PASS |
| Sample figures shown on the real pages | 2,411 of 2,781 (86.7%) |
| Sample names shown on the real pages | 4,341 of 4,688 (92.6%) |
| Two seeds give the same tables and row counts | PASS, 685 tables, 4,689,922 rows |
| Two seeds give the same contents | FAIL before the fix, PASS after it, except one table family (below) |

### Why the other 89 pages fall short

| Cause | Pages | What it means | Who acts |
| --- | --- | --- | --- |
| SEED GAP | 29 | A sample record or total the page shows is not stored. Examples: the live-classes week's sample classes, catalogue and network totals (Explore, Command Institutions), the host console's lesson materials, library books and their view counts, the P7 bootcamp's pass rate | Seeder, additive, failing test first |
| SAMPLE CLASH | 18 | Two approved samples give the same account different facts, so the seed can match only one. Kampala Hill has 19 classes from other pages' samples but the school dashboard's sample shows 4; the school's own Network space shows Riverside; the finance desk is signed in as Denis Okello while Command's account is Amina Kato; the P7 sample learner is Daniel Okello on one page and Moses Kiggundu in the seed; the school's role label is "School Administrator" in samples and Headteacher in the seeded membership | Edwin: align the samples (his 16 Dec rule), then seed |
| MINOR | 18 | One to three labels or counts, such as the bell count (12) or a single sub-heading | Backlog |
| MOVING | 10 | The sample is pinned to Term 1 or a fixed moment; the real page opens the current term or day | None: expected |
| REAL DIFFERS | 10 | The real page behaves differently from the design on purpose or by an open decision: signed out, `/get-started` and `/guardian-consent` ask for an account first; `/pay` and `/digest` without a link ask for the link; a teacher opening `/learn/live` gets Teach live; Maple's admin home shows other measures than its design | Edwin, where it is a decision |
| DEFECT | 2 | The P7 bootcamp classroom and live room never open for a signed-in learner (D-01) | Code fix |
| FIXTURE | 2 | `/universities` pages are listed as signed out but their samples draw a learner's frame | Test list |
| DESIGN BUILD | 2 | The design build itself shows an empty state for `/counseling/session-s1` and the sample digest link, so there is no sample to compare | Design build |

### Repeatability

Two seeds of empty databases first differed in 168 tables. The cause was Go's random map order: the five design
accounts, the parent's four children, the school's timetable teachers, squad mates, school prospectuses and schools'
free months were created in a different order each run. So ids shifted, and the parent's "first child" (the one
pages show when nothing names a child) could change.

- Fixed in `4f16f811`, with two failing tests first (`accountOrder`, `childrenInSampleOrder`). Each loop now runs in a
  fixed order.
- After the fix the two seeds match in every table except `user_activity_days`, `signup_journeys`,
  `learner_skill_mastery` and the tables derived from them. These depend on the hour the seed runs. The activity plan
  counts each person's days since joining in Kampala time. Between the two runs, one of 144,690 people crossed
  midnight, and the plan assigned the following people differently. The last 30 days' daily totals then differ.
  Logged as D-03 (P2): the Users & Growth figures can drift by the hour of seeding.
- Bulk accounts reuse the samples' names: 136 generated learners are called Daniel Okello. Searches for the design
  learner therefore find 139 people (D-12, P3).

## Seeder gaps this audit fills

The audit's rules allow additive seed coverage, with failing coverage tests first, but not seeding away a defect or
changing a sample. So:

- **SEED GAP** rows are filled one at a time, with a coverage test first. Each one is then compared again with
  `AUDIT_ONLY=<urls>`.
- **SAMPLE CLASH** rows are left as they are and listed for Edwin. Matching one sample there would break the other.
- **DEFECT** and **REAL DIFFERS** rows are not seeded around.
- Empty-state fixtures (the onboarding school, the independent learner, a parent with no linked child) are kept
  unpopulated.

Progress on the gaps is recorded in `data/seed-coverage.csv` (status column) and the retest plan.
