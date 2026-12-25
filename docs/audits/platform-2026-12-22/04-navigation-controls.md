# 04 — Navigation and control register

Measured on 22 December 2026 on the real build. The API ran on the disposable audit database (served on 8097, with
the build on 8098).

The inventory, reconciled both ways, is in `01-inventory.md`:

- menu items against route files
- route files against menu items
- the API description against the server

This register covers what happened when every route was opened and every control pressed.

## Menus

| Check | Status | Result |
|---|---|---|
| Every available menu item opens a page | PASS | 171 of 172 links resolve to a route file. The one exception is the teacher's Students item, which claims `/learners`, a path with no page of its own (D-05, P3). |
| Unavailable items | MISSING | 23 items (Command 18, school 5) are hidden from the sidebars and `/more`, because `showUnavailable` is false. No page stands behind them (`06-missing.md` B). |
| Pages without a menu owner | PASS / BLOCKED | 46 of the 52 pages without a menu owner are reached by a link. 5 School Connect pages are reached only by typing their address while their menu items await approval (BLOCKED). `/design-system` isn't built into the real app (N/A). |
| Shared hrefs within a portal | FAIL (P3) | 3 hrefs are shared by two or three items, so the second item never lights as the open page (D-08). |
| Phone More menu | BLOCKED | F-008: does More on a phone open the side drawer or the full `/more` page? Edwin to choose. |

## Every route, opened as its owner (crawl)

- **The run.** 208 routes were opened at desktop (1440) and phone (390) widths, each by the account that owns it.
  Signed-out pages were opened signed out.
- **What each page counted.** Coming soon, crash, not found, wrong-role notice, error message and page errors.
- **Spec.** `e2e/real/crawl.spec.ts`. Results are kept in the audit's scratch evidence.

| Measure | Desktop | Phone | Status |
|---|---|---|---|
| Coming soon | 0 | 0 | PASS |
| Crash screen | 0 | 0 | PASS |
| Not found | 0 | 0 | PASS |
| Wrong-role notice on the owner's own page | 0 | 0 | PASS |
| Error message | 0 | 0 | PASS |
| Held routes served | 0 | 0 | PASS |
| Page errors | 68 | 24 | FAIL (P3, D-11) |

All the page errors are React #418 hydration errors, on 34 signed-out pages. They are within the CI allowance.

Layout sweep at 320, 768 and 1920 px:

- No page scrolls sideways.
- One text block collapses at 320 px (D-34).
- The extra widths (360 and tablet landscape) are in `08-accessibility.md` under reflow (D-39).

## Every control, pressed once (controls sweep)

**The run**

- **Spec.** `e2e/real/controls.spec.ts`, run in resumable parts with `REAL_PART`.
- **What was pressed.** Every distinct control (button, link, tab, menu item, checkbox), pressed once on a fresh load,
  on the 87 served pages in `e2e/real/served.json`, as the page's owner, at desktop width.
- **Writes.** Every write to the API was aborted, so nothing was saved.
- **What each press recorded.** Whether the press changed the address, the text or the dialogs, or announced something.
  Then whether the result was a crash, "Page not found", "Coming soon" or the wrong-role notice.

| Result | Signed out | Learner | Teacher | Parent | School | Maple admin | All | Gate limit (one run) | Status |
|---|---|---|---|---|---|---|---|---|---|
| Crash | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | PASS |
| Coming soon | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | PASS |
| Page not found | 0 | 1 | 2 | 0 | 0 | 4 | **7** | 0 | FAIL |
| Wrong-role notice | 0 | 0 | 22 | 22 | 21 | 20 | **85** | 13 | FAIL |
| No visible response | 3 | 47 | 193 | 78 | 169 | 30 | 520 | 244 (noisy) | needs judgement, below |

All 14 parts finished. Each part skips a control it has already pressed, but only within that part. Summing the parts
therefore counts some shared controls (top bar, menus) once per part. The "no visible response" total is higher than
one uninterrupted run would give, so it isn't compared with the gate's limit. The not-found and wrong-role results
were each read and are listed below.

### Dead or wrong destinations

| Where | Control | Result | Defect |
|---|---|---|---|
| Maple Command `/inbox` | 4 tax deadline notices | "Page not found": they link to the API address `/api/v1/command/tax-obligations/`. One notice's title has no obligation name ("Prepare: , 2026-12"). | D-35 (P2) |
| Learner `/inbox` | "Time to study" reminder | "Page not found": it links to `/learn`, which has no page | D-43 (P2) |
| Teacher `/network/questions/1` | Settings, and the author's name | "Page not found": `/settings` has no page | D-44 (P3) |
| `/learn/library` as teacher, parent, school staff and Maple admin | 20 subject cards and "View All Subjects" per role (80 links) | Wrong-role notice: the cards open the learner-only subject page | D-42 (P2) |
| `/network/school`, `/network/teaching`, the parent's `/network` | "See all" on Upcoming Events, Teaching Opportunities, Upcoming PD & Events and Trending in Education (5 links) | Wrong-role notice | D-42 (P2) |

### Controls with no visible response

The sweep's "nothing" count includes controls that respond in ways it can't see:

- a tab that is already selected
- a selection or highlight that changes colour but not text
- a chart bar
- a control under an open modal
- a file picker

Five of them were checked by hand:

| Page | Control | What it really does | Status |
|---|---|---|---|
| School `/admin/report-cards` | Import CSV | Opens the file picker | PASS |
| School `/admin/report-cards` | Export | Downloads `Primary-4A-Mathematics-marks.csv` | PASS |
| School `/admin/timetable` | Teacher View, Room View | Highlights the picked lesson's teacher or room; the text doesn't change (`TimetableViews.tsx:135`) | PASS |
| Teacher `/new-assignment` | Top bar Home, Students | `/new-assignment` opens the Create Assignment dialog over `/teach/assignments`. The dialog covers the top bar, so the press lands on the dialog's backdrop. This is expected for a dialog. | PASS |
| Learner `/learn/assignments/1` | Try again | The served list's sample ids 1 and 2 aren't the learner's. The page correctly refuses them, and Try again repeats the refusal. | N/A (test data, D-37) |

The other "nothing" results weren't each checked by hand. They are counted as NOT RUN for "works as intended": the
sweep proves only that they don't crash or lead to a dead page. The full list is kept with the scratch evidence.

## Not covered

| Item | Status |
|---|---|
| Controls at phone width | NOT RUN. The sweep presses at desktop only. Phone menus were exercised by the real-build journey specs in `e2e/real` (40 of 40 pass), not control by control. |
| Controls that save (forms, approvals, payments) | Covered by the handoff matrix (`05-handoffs.md`), which drives the API, and by the journeys. The sweep aborts writes. |
| Controls that appear only after another is pressed | NOT RUN. The sweep presses only what a fresh page shows. |
| The 121 crawled routes outside `served.json` (design-only, redirect, detail pages reached by id) | Opened by the crawl. Their controls weren't pressed. |
