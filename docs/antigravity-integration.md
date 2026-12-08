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
| D2 | Subject workspace | The subject page is replaced by the new workspace; the Subject Library render test and the real-build journeys (`cbc-journeys`, `subject-library`) find topics and resources by the old page's names. | High | Bring the workspace in with its tests and the journeys re-run, or keep the verified page until then |
| D3 | Mastery | `parentChildIntelligence` sends Python a made-up learner ("Daniel", Senior 3, 66 → 71%, fixed counts); `institutionIntelligence` sends two invented learner records and defaults to `school-1`. | Critical (fabricated academic data) | Not integrated until computed from the database |
| D4 | Mastery | `isTeacherAuthorized` lets any `institution`/`institution_admin` role read any learner's intelligence, with no school check: independent learners and other schools' learners are exposed. | Critical (cross-tenant) | Not integrated until scoped to the school's own enrolments |
| D5 | Mastery | `gatherAuthoritativeSnapshot` reads every topic in the curriculum (not the learner's subjects), fixes each evidence plan at 2/2/2 published, labels everything `uganda-ncdc` `2020-revised` with "Senior 3" and "Term 1" defaults, and attaches every submission to the first topic. | Critical (wrong mastery) | Rebuild on the CBC engine's versions, topics and evidence |
| D6 | Mastery | `ingestLearningEvent` discards the database error and answers 202; `event_type` and the payload are not validated. | High (fake success) | Return the error; validate type and size |
| D7 | Sample data | A sample library video is relabelled "Physics: Linear Motion & Forces (S3)" with `publisher: 'NCDC'`: a sample item labelled as an NCDC publication. | High (provenance) | Remove the NCDC label from sample items |
| D8 | Teacher calendar | The schedule modal offers three invented co-teachers ("James O.", "Grace A.", "Peter M.") with sample photos. It did so at HEAD too; the picture move now bundles their photos into the deployment build. | Medium (mock in production) | Wire co-teachers to the school's staff (tracker) |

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
| Learner pages, subject workspace, curriculum cards | D2, D7 open; not yet committed | |
| Mastery and collaborative intelligence | Blocked on D3–D6; not committed | |

## CI on `quality-phase-0`

Before this work the branch's last finished run (`ad4ff5a`) failed the real-build `pages` and `controls` jobs. Of
the 273 commits pushed with it, `bdfb12a` added a lint error (fixed in `e00f8a7`), and the bundle check's
`/welcome` is over its 445 KB budget (462 KB at `87cbd75`, before any of Antigravity's screens).
