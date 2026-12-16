# Approval 1: Route crawl (Agent 1, report `04a-route-crawl.md`)

**Verdict: approved with two corrections and one added finding.** Checked by the lead (Claude) on
2026-11-08 before any further agent started. Nothing was fixed; fixes wait for Edwin's review.

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| Counts: 112 of 164 routes "Coming soon", 43–44 real | Recounted `evidence/route-crawl/crawl.json` with my own script (first row per route, desktop) | **Confirmed**: 112 coming-soon, 43 real-content, 6 redirect, 2 error, 1 empty |
| Classifications are right | Opened a seeded-random sample of 10 routes in my own Playwright run (6 the agent called coming-soon, 4 real), at 1440, as the owning role | **Confirmed 10/10** (`$K/verify1/out.json`, screenshots in `$K/verify1/`) |
| RT-001 Library crashes on phones | Opened `/learn/library` at 390×844 as STUDENT | **Confirmed**: "This page couldn't load"; root cause `learn/library/index.tsx:158–161` (`hub.continue[0].id` with no guard) |
| RT-003 Terms and Privacy are "Coming soon" | Opened `/terms`, `/privacy` signed out | **Confirmed** |
| RT-004 learners reach the teachers' space | Opened `/network/teaching` as STUDENT | **Confirmed** (teacher hero, menu and cards). `lib/access/roles.ts` guards `/network/school` only |
| RT-004 "could become P0 if a learner can post to teachers" | Read `api/internal/netfeed/rules.go` `CanPost`/`learnerReaches` and `rules_test.go:56` | **Not P0**: the API refuses a learner's post to `teachers` scope, and a unit test proves it. The page shows the learner's own visible posts inside the teacher frame; no teacher-only post reaches them. P2 stands |
| RT-005 "not part of your account" flash | Read `lib/portal-context.tsx:44` | **Root cause confirmed**: portals default to `['learner']` until `/me` loads |
| Parent `/plans` "Coming soon" | Opened as PARENT | **Confirmed** |
| Report format | Read the whole report | Meets the brief: coverage, tables, 18 defects in the required fields, unconfirmed items kept separate |

`$K` is the audit kit folder named in `00-audit-brief.md`.

## Corrections

1. **RT-015 understates React error #418.** The agent saw it on public pages (49 of 466 page loads in
   its console capture, which only kept the first three messages). My run caught it as an uncaught page error on signed-in
   pages for every role too: `/report-concern` (learner), `/admin/finance/chart-of-accounts` (school),
   `/command/communications/broadcasts` (Maple staff), `/network` (parent), `/teach/grading` (teacher).
   #418 means the server-rendered HTML doesn't match the first client render, so React discards it
   and renders again: a plausible cause of the flashes and blank screens Edwin reported. **Re-graded P2
   pending Agent 8 (navigation and performance), who must measure it.**
2. **Settle times** in `crawl.json` for `/admin/onboarding` and `/design-system` (~33 s) are a
   measuring artefact (a progress bar kept the wait check busy), as the agent itself noted. They must not be used as
   performance evidence; Agent 8 measures timing properly.

## Added finding

**V1-001 · P1 · "Report a concern" is "Coming soon" while safety links point to it.** `/report-concern`
shows "Coming soon" in the real build (confirmed above). It is the destination of the live classroom's
report action (`features/classroom/Stage.tsx`) and the school profile's "Report this school"
(`features/network/NetworkProfilePage.tsx`). For a children's platform, a reporting route that goes
nowhere is a safeguarding gap. Mitigation present: School Network posts have a working in-feed report
(API `POST /network/posts/{id}/report/`, tested). Platforms: web desktop and phone confirmed; native
not checked (same route).

## Open for later agents

- Writes were not tested (the brief forbids them in this pass): Agent 7 tests write permissions via the
  API in a controlled way.
- The unconfirmed items in the report's section 11 (fees 31% + 60%, Messages badge 3 vs 1 unread) go
  to Agent 7 (logic) and Agents 2–6 (controls).
- Native iOS/Android and the installed web app: Agent 10.

## Addendum (after Agent 8): correction 1 was wrong, and RT-015's original scope was right

Agent 8 showed that signed-in pages never throw React #418 (their HTML is an empty root, so there is
nothing to mismatch), and that the errors I attributed to signed-in pages came from the kit's
`/sign-in` step, which runs before the first target route. I re-read my own run
(`$K/verify1/out.json`): every #418 on a signed-in role was on that role's first route (the one
loaded right after `/sign-in`); none of its later routes had it. **#418 happens on public pages
only** (Agent 8 found the cause: the server renders public pages at a width of 0, so desktop
visitors' first paint is the phone layout, which React then throws away; see FP-004). RT-015's
P3 grade stands for the error itself; the visible effect on desktop is graded in FP-004.
