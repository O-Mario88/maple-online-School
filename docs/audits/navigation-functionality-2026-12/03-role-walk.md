# 03 · Role-by-role navigation walk (§4–§7, §13)

The walk harness is `zz-audit-walk.spec.ts`, a temporary file that is not committed. It signs in as each role on the deployment web build (:8098) against the scratch API. For each viewport it does the following:

1. Collects every visible menu item, sidebar link, top-bar tab and phone-bar tab. On tablet and phone it also collects the entries in "More" and on `/more`.
2. Opens each one in turn and records where it landed, the first visible heading, and which menu item is highlighted.
3. Records any role notice, error, crash or not-found state, layout overflow, console errors and failed API calls, and takes a screenshot.

Viewports are desktop 1440×900, tablet 768×1024 and phone 390×844. All three are **browser emulation (Chromium)**, not native iOS or Android, which were not run in this audit.

Roles 1–6 are the design accounts (walk 2). Roles 7–15 are accounts created for this audit through the real sign-up and invite flows (walk 3).

| Role | Width | Menu entries | Hops | Landed on a page | Role notice / error | Failed API calls (non-learner-home) |
|---|---|---|---|---|---|---|
| ACCOUNTANT | desktop | 18 | 18 | 18 | 0 | 3 |
| ACCOUNTANT | phone | 5 | 16 | 16 | 0 | 0 |
| ACCOUNTANT | tablet | 7 | 19 | 18 | 0 | 0 |
| ADMIN | desktop | 36 | 36 | 36 | 0 | 0 |
| ADMIN | phone | 5 | 19 | 19 | 0 | 0 |
| ADMIN | tablet | 7 | 22 | 21 | 0 | 0 |
| INSTITUTION | desktop | 23 | 23 | 23 | 0 | 2 |
| INSTITUTION | phone | 5 | 17 | 17 | 0 | 0 |
| INSTITUTION | tablet | 7 | 20 | 19 | 0 | 0 |
| PARENT | desktop | 9 | 9 | 9 | 0 | 0 |
| PARENT | phone | 11 | 21 | 21 | 4 | 4 |
| PARENT | tablet | 9 | 18 | 17 | 1 | 0 |
| STUDENT | desktop | 7 | 7 | 7 | 0 | 0 |
| STUDENT | phone | 9 | 32 | 32 | 0 | 0 |
| STUDENT | tablet | 7 | 29 | 28 | 0 | 0 |
| TEACHER | desktop | 7 | 7 | 7 | 0 | 0 |
| TEACHER | phone | 7 | 26 | 26 | 0 | 0 |
| TEACHER | tablet | 7 | 25 | 24 | 0 | 0 |
| CLASSTEACHER | desktop | 7 | 7 | 7 | 0 | 0 |
| CLASSTEACHER | phone | 7 | 26 | 26 | 0 | 0 |
| CLASSTEACHER | tablet | 7 | 25 | 24 | 0 | 0 |
| COUNSELOR | desktop | 5 | 5 | 5 | 0 | 0 |
| COUNSELOR | phone | 7 | 19 | 19 | 0 | 0 |
| COUNSELOR | tablet | 7 | 18 | 17 | 0 | 0 |
| DOS | desktop | 23 | 23 | 23 | 0 | 2 |
| DOS | phone | 5 | 17 | 17 | 0 | 0 |
| DOS | tablet | 7 | 20 | 19 | 0 | 0 |
| EXAMOFFICER | desktop | 23 | 23 | 23 | 0 | 23 |
| EXAMOFFICER | phone | 5 | 17 | 17 | 0 | 4 |
| EXAMOFFICER | tablet | 7 | 20 | 19 | 0 | 6 |
| INDEP | desktop | 7 | 7 | 7 | 0 | 1 |
| INDEP | phone | 9 | 31 | 31 | 0 | 2 |
| INDEP | tablet | 7 | 28 | 27 | 0 | 1 |
| INDEPPARENT | desktop | 0 | 0 | 0 | 0 | 0 |
| INDEPPARENT | phone | 5 | 18 | 18 | 1 | 3 |
| INDEPPARENT | tablet | 7 | 19 | 18 | 1 | 3 |
| LIBRARIAN | desktop | 4 | 4 | 4 | 0 | 0 |
| LIBRARIAN | phone | 7 | 21 | 21 | 0 | 0 |
| LIBRARIAN | tablet | 7 | 20 | 19 | 0 | 0 |
| REGISTRAR | desktop | 18 | 18 | 18 | 0 | 37 |
| REGISTRAR | phone | 5 | 16 | 16 | 0 | 5 |
| REGISTRAR | tablet | 7 | 19 | 18 | 0 | 7 |
| TUTOR | desktop | 7 | 7 | 7 | 0 | 0 |
| TUTOR | phone | 7 | 28 | 28 | 0 | 0 |
| TUTOR | tablet | 7 | 27 | 26 | 0 | 0 |

Totals: 847 hops, 832 landed on a route, 7 showed a role notice, error, crash or not-found.

## What the numbers mean and don't mean

- **"Landed on a route"** means the click navigated. It is not a pass, because a page can land and still be wrong. Every finding in 04-findings.md comes from looking at the landed pages and their API calls.
- **The harness undercounts errors.** It detects the shared error and role-notice components. It misses page-specific messages such as the registrar's "Only the school's finance staff manage its fees." (F-010), found by reading the screenshots.
- **"More" entries that weren't found** (15 hops) are the logo link "Learning Without Borders". The harness picked it up from the drawer header and it isn't a menu item. That is a harness artefact, not a defect.
- **Learner home calls.** On a cold load of `/`, non-learners sometimes mount the learner home first and get 403 on `learner/home` and `learner/subjects`. That is F-002, and those calls are left out of the failed-API column.

## Per-role summary

| Role | Navigation | Destinations | Main issues |
|---|---|---|---|
| Learner (school) | 7 top tabs plus More (14) on desktop. Phone bar and drawer on tablet and phone | All land and the right tab lights | None in navigation |
| Learner (independent) | Same | All land | `/learn/live` asks for a school context and gets 409 (F-013) |
| Teacher (design, class teacher at 2 schools) | Top bar | All land | Builder publishing reaches no learners (F-014) |
| Independent tutor | Top bar | All land | None in navigation |
| Class teacher, counsellor, librarian (teacher account) | Top bar (5–7 entries) | All land | None in navigation |
| School parent | 9-item sidebar on desktop. Home bar on phone and tablet | Sidebar lands. The phone home links go into learner-only pages (F-001) | F-001, F-015, F-021 |
| Independent parent (new) | Navy home sidebar | **No menu on desktop. The home fails** | F-009 (P0) |
| Headteacher | Grouped school sidebar (23) | All land | "Lessons" opens the learner page (F-005). Dashboard and Fees totals disagree (F-012) |
| Accountant (head + registrar + bursar) | 18 | All land | Attendance panel 403 (F-007) |
| Registrar only | 18, including Finance and Accounting | Finance pages are dead ends, out of the frame | F-010 (P1) |
| Director of studies | 23, including Finance, Accounting and Settings | Finance pages leave the frame | F-010 |
| Exam officer | 23 | `curriculum/schemes` 403 on every page | F-010, F-011 |
| Platform admin (Command) | 36 sidebar items. Phone bar of 5 | All land | Sidebar has no `aria-current` (F-006) |
