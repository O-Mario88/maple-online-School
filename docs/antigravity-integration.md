# Antigravity's work: audit and integration record

This records what Antigravity changed in this repository, what was checked, what was found, and how each
part is brought into `quality-phase-0`. Nothing here is taken on Antigravity's own report: every result
below was run again. Started 2026-12-08.

## Baseline

| Item | Value |
|---|---|
| Branch | `quality-phase-0` (pushed to `origin`, a CI-only branch: `ci.yml` runs checks, nothing deploys) |
| Commit at audit | `cc3b80d` (local and `origin/quality-phase-0` agree) |
| Antigravity's branches, worktrees, commits | None. It worked straight in the main checkout, uncommitted. |
| Its last change | 2026-12-08 08:52 (its task folders show nothing since 2026-12-07 22:00) |
| Migrations | Committed up to 00089; Antigravity added 12 uncommitted ones in the gaps (00050, 00054–00056, 00058, 00059, 00063, 00065, 00066, 00068, 00088, 00090). `postgres.Migrate` applies with goose's allow-missing, so gap numbers apply in order on a new database and as missing ones on an old one. The design database `maple_design` is at 90 with all of them applied. |

Other sessions' uncommitted work shares the checkout, so each part below is committed by its own files and
hunks, and nothing is reset or discarded.

## What Antigravity changed

About 130 modified files (+10,209 / −3,416 lines) and 114 untracked paths, in these parts:

| Part | Where |
|---|---|
| Teacher platform on the API | `api/internal/teacher{home,calendar,learners,classes,earnings,grading}`, `storefront` editor, `db/queries/teacher_*.sql`, migrations 00050–00068, `cmd/seed-design/teacher*.go`, `openapi/maple.yaml`, `mobile/src/lib/api/schema.d.ts`; the screens under `features/teacher/*` and `app/(app)/teach/*` |
| Messages folders and read state | migration 00063, `internal/messages`, `features/messages`, `lib/messages` |
| Library thumbnails | `internal/library/thumbnails.go`, `lib/library/*`, `features/learner/library` |
| Mastery and collaborative intelligence | migrations 00088 and 00090, `api/internal/mastery` (wired in `cmd/maple-api/main.go` with an outbox dispatcher), `analytics/` (Python), `mobile/src/lib/mastery`, panels in learner progress and plan, parent academics, school academics and teacher learners |
| Learner subject workspace | `features/learner/subjects/{SubjectWorkspace,SubjectResourcesHub,A4ReadingWorkspace,CurriculumTreePanel,ContextualRightPanel,SubjectWorkspaceHeader}.tsx`, `subject-nav.ts`; `SubjectPage.tsx` now opens the workspace |
| Sample pictures | the 655 files under `mobile/src/mock/images` moved to `mobile/assets/images/mock`, with the sample modules' `require`s changed to match |
| Other learner pages | home, plan, progress, library, explore, billing, reader frame |

Not to be committed: `api/maple-api` (a built binary) and `mobile/src/lib/dev-context.ts` (kept local by
standing rule).

## Checks run on Antigravity's working tree

| Check | Result |
|---|---|
| `go build ./...`, `go vet ./...` | Pass |
| `go test -race ./...` with `MAPLE_TEST_DATABASE_URL` on a new scratch database (as CI) | Pass, 57 packages, including every new teacher package's integration tests |
| `gofmt -l` | Fail: `cmd/maple-api/main.go`, `cmd/seed-design/teacher{home,learners}.go`, `internal/mastery/{client,collaborative,dispatcher}.go`, `internal/teachergrading/teachergrading.go` |
| Python `analytics/` tests (`unittest`) | Pass, 20 |
| `tsc --noEmit` | Pass |
| jest | Fail: 4 of 1,959 tests in 3 suites (they pass at HEAD) — see D1 and D2 |

## Defects found

| # | Part | Defect | Severity | Action |
|---|---|---|---|---|
| D1 | Reader | `readerFor` now treats a cover that is not a number as an API book. Jest's image stub is an object, so every sample book is refused under test (`sample-book`, `sample-api`); an uploaded cover is `{ uri }`. | High (tests) | Refuse only `null` and `{ uri }` covers |
| D2 | Subject workspace | The subject page is replaced by the new workspace; the Subject Library render test and the real-build journeys (`cbc-journeys`, `subject-library`) find topics and resources by the old page's names. | High | Fixed: the tests and journeys find the workspace's tabs and curriculum tree; both journeys pass at desk, tablet and phone |
| D3 | Mastery | `parentChildIntelligence` sends Python a made-up learner ("Daniel", Senior 3, 66 → 71%, fixed counts); `institutionIntelligence` sends two invented learner records and defaults to `school-1`. | Critical (fabricated academic data) | Not integrated until computed from the database |
| D4 | Mastery | `isTeacherAuthorized` lets any `institution`/`institution_admin` role read any learner's intelligence, with no school check: independent learners and other schools' learners are exposed. | Critical (cross-tenant) | Not integrated until scoped to the school's own enrolments |
| D5 | Mastery | `gatherAuthoritativeSnapshot` reads every topic in the curriculum (not the learner's subjects), fixes each evidence plan at 2/2/2 published, labels everything `uganda-ncdc` `2020-revised` with "Senior 3" and "Term 1" defaults, and attaches every submission to the first topic. | Critical (wrong mastery) | Rebuild on the CBC engine's versions, topics and evidence |
| D6 | Mastery | `ingestLearningEvent` discards the database error and answers 202; `event_type` and the payload are not validated. | High (fake success) | Return the error; validate type and size |
| D7 | Sample data | A sample library video is relabelled "Physics: Linear Motion & Forces (S3)" with `publisher: 'NCDC'`: a sample item labelled as an NCDC publication. | High (provenance) | Remove the NCDC label from sample items |
| D8 | Teacher calendar | The schedule modal offers three invented co-teachers ("James O.", "Grace A.", "Peter M.") with sample photos. It did so at HEAD too; the picture move now bundles their photos into the deployment build. | Medium (mock in production) | Wire co-teachers to the school's staff (tracker) |
| D9 | Curriculum | `useProgramme` imports a 153 KB snapshot of Uganda's programme (`lib/curriculum/uganda-programme.json`) into every build, the deployment build included, and serves it to design builds as "real official NCDC data". The API already serves the programme from the curriculum tables. | High (bundle, provenance) | Not integrated; the API stays the one source |
| D10 | Sample data | The learner progress sample (`mock/subject-library.ts`) labels its subjects "Uganda NCDC (Primary CBC)" and invents learning outcomes with codes ("M6.2.2", "M6.3.1") and wording. | High (invented curriculum content) | Fixed in the progress commit: the sample counts only what the sample holds (Mathematics' lessons, books and one activity), with no outcomes, levels or curriculum name |
| D11 | Subject workspace | (a) Topics with no term were spread across Terms 1–3 by position. (b) With no curriculum named, "Uganda NCDC Curriculum" was shown. (c) A book opened in an "A4" view of one or two pages made from its description and outcomes, and turning to page 2 recorded 95% read in the library's real progress. (d) Notes and bookmarks lived only in the page and "Save Offline" saved nothing, each with a success toast. (e) `/curriculum` was called "the official NCDC syllabus". (f) A reading event went to the mastery ingest that is not integrated (D6). | Critical ((c) false reading progress), High (rest) | Fixed in the workspace commit: no term is guessed (topics without one are listed under Topics); no curriculum label is invented; books, notes and files open in the reader, which keeps real pages, notes, bookmarks and progress; the A4 view is a topic's syllabus page only, without the controls it couldn't keep; the curriculum link says what it opens; no event is sent |
| D12 | Library | Since the thumbnails change, a subject book on the Library's shelves (and an item with a subject in the full library) went to its subject page with `read` and `bookTitle`, which no page reads: the book never opened. On the teacher's library it led to a learner page. | High (broken journey) | Fixed: a shelf book opens in the reader and a full-library item opens as before; the unused link options and the subject page's "Read …" fallback are removed |
| D13 | Learner progress | (a) A Mastery Intelligence tab read the mastery service that is not integrated (D3–D6). (b) With no curriculum named, "Uganda NCDC Curriculum" was shown, and Maple's four measures, its generic skills and its activities were called "Uganda NCDC" or "NCDC outcomes". (c) A measure at nothing drew a 4% bar. (d) The portfolio was called "verified" though only a practical is verified, and the construct record was titled "UNEB Constructs" though it is the school's record, never a UNEB result. (e) A subject key could be any slug, which the API refuses. (f) The view tabs had no tab list and a feedback card was named "Open feedback on …" rather than by what it shows. | Critical (a), High (b–d), Medium (e, f) | Fixed in the progress commit: no mastery view; the curriculum named is the API's or none; the wording is Maple's own; no bar at nothing; the portfolio and construct record say what they are; only API keys; tabs in a tab list and the feedback card named by its words |
| D14 | Learner plan | The plan page's real-build path shows a plan no API holds: milestones marked done, "week 7 of 24", a target of October 2027, a weekly schedule, the career "Healthcare & STEM" and the name "Daniel Okello" as a default, with phases called NCDC and UNEB. Each subject's progress is the higher of coverage and outcomes, which mixes engagement with mastery, and a Progress tab reads the mastery service that is not integrated. | Critical (invented plan and figures) | Not integrated: the real build keeps the plan of assignments, upcoming lessons and reading the API does hold. A plan needs its own API first (tracker) |
| D15 | Billing | The real build shows the design build's sample billing (`mock/billing-hub`): another learner's plan, wallet, receipts, referral code and payment methods, bundled into the deployment build. The page also invents figures (a usage ring of usage + 46%, or 82% with nothing used), an "NCDC Ready" badge, "verified receipts" and "NCDC curriculum access". | Critical (sample account shown to real users) | Not integrated: the real build keeps its unserved billing page and the design build its sample. Billing on the API (wallet, payments, access) is wiring work (tracker) |
| D16 | Learner assignments | (a) The list could be scoped by `?subject=` and `?topic=` by matching words in an assignment's title and instructions, which no page links to and which guesses. (b) "Uganda NCDC curriculum alignment" in the page's description and "official curriculum topics" in a card. A project whose proposal or final report waits for the teacher was shown "In progress". (c) The projects list had no loading or error state. | Medium | Fixed in the assignments commit: no subject or topic guessing; the teacher's own alignment shown on each piece of work; projects with the badges and line the Projects page already uses, their loading and error shown |
| D18 | Sample data | The design build's sample subject marks typed their grades in, and four of five disagreed with the API's scale (86 "A Outstanding", 92 "A* Exceptional", 78 and 71 "B Satisfactory"); a class's marks answered with one learner's four subjects; a sample class was called "Form 3", which is not Uganda's naming. (D17 is the rule that a page is one implementation on API data, so the defects skip that number.) | Medium (wrong grades in the sample) | Fixed in the sample messages and marks commit: each total and grade is worked out by the API's scale, a class's marks are that class's learners, and the class is "Senior 5 Mathematics" |
| D19 | Sample data | Sample material was relabelled as NCDC's or UNEB's: the Shorts page "aligned to Uganda NCDC subjects", video lesson levels "Senior 2 (NCDC)" and "Primary 7 (Maple CBC)" and a lesson "(NCDC Practical)", the exam simulator's crumbs "Uganda NCDC › UNEB UCE" and "UNEB UCE construct exam", sample projects "Aligned to … the NCDC Cross-Cutting Issue", and a sample assignment's feedback "Strong NCDC competency working" (its subject field also held a class and topic). | High (provenance, as D7) | The Shorts subject filter, its subject link and the sample clips and video lessons by class are integrated with plain labels ("Senior 2"); the exam simulator, sample projects and sample assignment changes are not integrated |
| D20 | Learner home | (a) The hero named the curriculum "UGANDA NCDC" when the API named none and claimed "official NCDC topics". (b) A subject's "topics done" was its lessons watched, capped at its topic count, and with no marks each subject's bar became lessons watched out of lessons, putting engagement where the marks' scores were. (c) A subject tile opened its subject by a slug of the marks' class title ("Senior 3 Mathematics"), which is no subject of the learner's. (d) The tile was named "Open … subject resources" rather than by what it shows. (e) The approved design's quick links (My Classes, Download Resources, Help Center, Contact Support) and "Continue Learning" to the course were replaced. | High (a, b), Medium (c–e) | Only the prompt for a learner with no class is integrated, in Maple's words; (a)–(e) are not |
| D21 | Explore | (a) The hero said "Uganda NCDC learning content" and every sample course's badge read "NCDC • level", calling Maple's and teachers' courses NCDC's. (b) A subject tile stopped narrowing the list and opened a subject page instead, named "Open … subject resources" rather than by what it shows. (c) The class tabs had no tab list (nor had the curriculum tabs before). | High (a), Medium (b, c) | The class filter and the All Subjects link are integrated, with both rows of tabs in tab lists; (a) and (b) are not |
| D22 | Curriculum cards | (a) The school card was subtitled "Uganda NCDC (P4–S6)" and spoke of "NCDC electives"; the Command card was "Uganda NCDC Curriculum Operations" with an "Official NCDC Source Library" row badged "UG · NCDC", a "9-point academic approval" no checklist has, and tasks "assigned to qualified teachers". (b) While their data loaded, both cards showed zeros as facts ("Up to date", "Clear", "0 of 0 classes"), and a failed load was not shown; a school with no schemes was "Up to date". (c) The new quick actions repeated the cards' links in NCDC wording ("Configure NCDC electives", "inspect NCDC syllabuses", "official NCDC documents"). | High (a), Medium (b, c) | Fixed in the curriculum cards commit: Maple's wording, loading and errors shown before any count, no schemes said as such; the quick actions stay as they were |
| D23 | Shell and navigation | (a) Teachers were given the learner's top bar and the learner's sidebar, and their menu was cut to seven tabs with the rest under More; the approved design keeps the top bar for learners and the sidebar for every other role. (b) The shell, auth, access, portal and switcher contexts were moved onto `createAppContext` from `lib/dev-context.ts`, a file another session keeps uncommitted. | High (a: design), Medium (b) | Not integrated. Only the learner menu's change is: Progress and Projects, both on the API now, are served in real builds |
| D24 | Panels, reader | (a) A parent's Academics, the school's Academics and the teacher's interventions each gained a panel that reads the mastery and collaborative intelligence service (D3–D6), and the parent's panel falls back to learner 202 when the parent has no child linked. (b) The reader's desk was narrowed to the page width with side borders; the approved reader runs the full width. (c) The plan gained a Progress tab (D14). | Critical (a), Medium (b) | Not integrated. The learner's wide header takes only Antigravity's unread count: its bell is marked, and named with the count, only when notifications are unread, as the phone bar already does; before, it always showed a dot |
| D25 | Sample data | The rest of the sample data relabels Maple's samples as NCDC's or UNEB's, as D7 and D19 do: the live classes hub "aligned to Uganda NCDC … official syllabus topics", the learner home's sample "SENIOR 3 · UGANDA NCDC" and "32 of 47 NCDC topics" (an invented count), the library's sample books published by "NCDC" with `approved: true`, the explore and plan samples' NCDC badges and phases, the exam simulator's "Uganda NCDC" crumbs and the sample projects' "NCDC Cross-Cutting Issue". | High (provenance) | Not integrated, nor D7's sample video with it |

## Integration plan

Each part is checked again on its own, committed with its tests, and pushed, in this order:

1. Teacher platform (API, migrations 00050–00068, seed, screens), with `gofmt`.
2. Messages folders and library thumbnails.
3. The sample pictures' move, and D1 and D7 fixed.
4. The learner pages and the subject workspace, with D2's tests and the real-build journeys passing.
5. Mastery and collaborative intelligence once D3–D6 are fixed: its tables, the Go handler and dispatcher,
   the Python service and the panels that read it.

What is not yet integrated stays uncommitted in the checkout, untouched.

## Status

| Part | Status | Commit |
|---|---|---|
| Sample pictures' move | Integrated | `f3a1187` |
| Teacher platform API, messages folders, assessment builder config, storefront editor, library thumbnails API | Integrated (without 00088, 00090) | `87cbd75` |
| Teacher platform screens (without the support-case panel) | Integrated; D8 open | `4c740b6` |
| Library thumbnails on screen, reader cover check | Integrated; D1 fixed | `0b24d9f` |
| Messages folders and read state on screen | Integrated | `f583713` |
| Home page first load (bundle budget) | Fixed: 443 KB of 445 | `bf7331b` |
| Subject workspace | Integrated; D2 and D11 fixed | `ceeed67` |
| Axe findings on the pages above; library books open again | Fixed; D12 fixed | `a169874` |
| Learner progress (one page on the API in real and design builds, D17) | Integrated without the mastery view; D10 and D13 fixed | `cb5e87f` |
| Learner plan | Not integrated (D14) | |
| Learner billing | Not integrated (D15) | |
| Learner assignments (alignment, project work, subjects) | Integrated; D16 fixed | `6f02504` |
| Sample messages (folders, read state, recipients) and subject marks in the API's shape | Integrated; D18 fixed | `1c1e867` |
| Shorts subject filter; sample clips and video lessons by class | Integrated with D19's labels removed; the sample exam, projects and assignments not integrated (D19) | `67e50cc` |
| Learner home: the prompt to choose a class and subjects | Integrated; the rest not integrated (D20) | `8ab76ec` |
| Explore: class filter, All Subjects link | Integrated; the rest not integrated (D21) | `af4d5ca` |
| Curriculum cards on the school and Command homes | Integrated; D22 fixed | `96f4517` |
| Learner menu: Progress and Projects served in real builds | Integrated; the teacher chrome and contexts not integrated (D23) | `39c4319` |
| Learner header: notifications marked only when unread | Integrated; the panels and reader framing not integrated (D24) | `27ea385` |
| Remaining sample data (`mock/live-hub`, `learner-dashboard`, `learner-explore`, `learner-plan`, `library-hub`, `exam`, `projects`, the rest of `learner`) | Not integrated (D7, D19, D25) | |
| Uganda programme snapshot in `useProgramme` | Not integrated (D9): the API stays the one source | |
| Mastery and collaborative intelligence: migrations 00088 and 00090, `api/internal/mastery`, its wiring in `main.go`, `config.go`, `dbgen/models.go` and `docker-compose.yml`, the `analytics/` service, `lib/mastery` and its panels | Blocked on D3–D6; not committed | |

Every part of Antigravity's working tree is now settled: what passed review is committed with its tests, and the
rest is recorded above with why. Antigravity's own versions of the files that were changed on the way in are kept,
untouched, outside the repository; what was not integrated stays uncommitted in the checkout as Antigravity left it,
for its owner to keep or discard.

## CI on `quality-phase-0`

Before this work the branch's last finished run (`ad4ff5a`) failed the real-build `pages` and `controls` jobs. Of
the 273 commits pushed with it, `bdfb12a` added a lint error (fixed in `e00f8a7`), and the bundle check's
`/welcome` is over its 445 KB budget (462 KB at `87cbd75`, before any of Antigravity's screens; fixed in `bf7331b`).

The real-build axe run on the scratch database found findings on pages integrated today: `/messages` (label-content-name-mismatch, one color-contrast), `/teach/grading` and `/teach/grading/1` (aria-required-parent, critical), and `/learn/library` and `/learn/live` (label-content-name-mismatch). They are fixed: every served page passes `axe.spec.ts` at desktop and phone width on the real build. axe reads a control's visible text by joining its text nodes with nothing between them ("Mathematics" then "2 resources" reads "mathematics2 resources"), and counts the hidden initials circle, so a control whose words sit in more than one text takes its name from its content rather than a label.

Run together, `subject-library.spec.ts` and `cbc-journeys.spec.ts` can race: the CBC journey's arranged items sit on the same topic, so the Topic Explorer step can find two links. Each passes on its own and both passed together once.

The design build's progress page no longer draws the sample skill tree, milestones and analytics: they were invented figures, and D17 asks for one page on API data. `ProgressParts`, `SkillTree`, `useProgress` and `mock/progress-map` are now used only by Antigravity's uncommitted plan screen and are settled with it. On the scratch database the sample learner's subjects (Biology among them) sit at Primary 1, which Maple does not offer; that is the seed's to fix (Phase 7), not the page's.
