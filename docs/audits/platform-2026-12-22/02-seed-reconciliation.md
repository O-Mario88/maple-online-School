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

The first pass called 30 pages SEED GAP. Each was then read line by line against the database and the API, and
none turned out to be a record the seeder could add without changing a sample or the product. They are sorted by
their real cause below.

| Cause | Pages | What it means | Who acts |
| --- | --- | --- | --- |
| SAMPLE CLASH | 29 | Two approved samples give the same account or record different facts, so the seed can match only one. Kampala Hill has 19 classes from other pages' samples but the school dashboard's sample shows 4; CERT-7F3K-21 is Amina Nakato's in the public sample and Daniel's in the passport sample; Sarah's profile differs between the bootcamp and teacher samples; the school sample shows a trial banner and "School Administrator" on a school other samples make paid with a Headteacher; other samples' books sort ahead of the library sample's; the course sample's headline says 32 lessons but lists 28 | Edwin aligns the samples, then the seed follows |
| MINOR | 20 | One to three labels or counts, such as the bell count (12) or a single sub-heading | Backlog |
| MOVING | 16 | The sample is pinned to a fixed week or month (live classes 19-25 Oct 2026, the October payout batch); the real page opens the current one | None: expected |
| REAL DIFFERS | 13 | The real page behaves differently on purpose or by an open decision: signed out, `/get-started` and `/guardian-consent` ask for an account first; `/pay` and `/digest` without a link ask for the link; a teacher opening `/learn/live` gets Teach live; Maple's admin home shows other measures than its design; Shorts signed out has no bookmarks or trending; Past Papers shows a learner only their own level's papers; My Plan's percentages are computed by the analytics service | Edwin decides where it is a choice |
| DESIGN BUILD | 3 | The design build itself shows an empty state (`/counseling/session-s1`, the sample digest and pay links) or an older sample (`/sarah-kimani`), so there is nothing current to compare | Design build |
| FIXTURE | 3 | `/universities` pages are listed as signed out but their samples draw a learner's frame; the host console needs a class in progress | Test list |
| DEFECT | 2 | The P7 bootcamp classroom and live room never open for a signed-in learner (D-01) | Code fix |
| TWO PAGES | 2 | The real build draws a separate page, not the design: `/consent` (LiveConsent) and `/event` (opens the next live class). Five more routes are built the same way: `/qr-sign-in`, `/verify`, `/report-concern`, `/checkout`, `/learn/apply` (D-13) | Edwin: which look is approved |
| MISSING | 2 | Totals the API cannot supply: the welcome page's 1M+ learners, 10K+ teachers, 500+ schools and Explore's 1,230 subjects and 3,482 results are counted from the records; there is no brought-forward figure for site or catalogue totals (D-14) | API extension |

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

## Seeder gaps

The audit's rules allow additive seed coverage, with failing coverage tests first, but not seeding away a defect or
changing a sample. After the page-by-page reading there is no pure seed gap left:

- The one count that first looked missing (8 submissions waiting to mark) is stored and shown; the first run read the
  page before the count arrived.
- **SAMPLE CLASH** rows are left as they are and listed for Edwin. Matching one sample there would break the other.
  Once he picks which sample wins, the seed follows in a test-first change.
- **MISSING** rows need the API to carry brought-forward site and catalogue totals, as CLAUDE.md asks for figures the
  records cannot reproduce. That is product work, reported here, not done in the audit.
- **DEFECT**, **TWO PAGES** and **REAL DIFFERS** rows are not seeded around.
- Empty-state fixtures (the onboarding school, the independent learner, a parent with no linked child) are kept
  unpopulated.
