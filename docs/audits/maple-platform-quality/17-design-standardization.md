# 17 · Design standardization (phase 1 plan, 1 December 2026)

Edwin's three specs of 1 December 2026 (platform-wide UI standardization, one Sign In and Sign Up
layout, unified mobile navigation) set the target for phase 1. This file records what they decide, what
the code is today, where the specs and the earlier plans meet or differ, and the order of work. It
refines phase 1 of [`16-implementation-plan.md`](16-implementation-plan.md) and overrides one point of
[`10-design-system-proposal.md`](10-design-system-proposal.md) (§3.2, the learner's navigation).

## 1. Decisions

| # | Decision | Source |
|---|---|---|
| S1 | The public homepage (the design build's `/welcome`) is the master visual reference. Exact values come from the source code, not from the spec's indicative hex values | Spec 1 §4.1, §14 |
| S2 | Desktop navigation by role: **learners (independent and school) keep the homepage's horizontal top bar**; teachers, parents, school administrators and Maple staff use one shared sidebar. This overrides `10` §3.2, which gave learners the sidebar | Spec 1 §6 |
| S3 | Phones (web, iOS, Android): a bottom tab bar (four destinations and More) and a full-page, grouped More menu per role, the same on the mobile web and in the native apps | Spec 3 |
| S4 | Sign In and Sign Up are one layout (header, photo panel, form panel); only the form and the header's account link change, and the photo panel stays mounted. Phones are form-first, with no photo | Spec 2 |
| S5 | The photo is the original from the sign-up design, cropped from `mobile/src/mock/images/signup-panel.jpg` (its only surviving copy, about 605 × 927 px) until Edwin sends the full-resolution file | Edwin, 1 Dec |
| S6 | Content in the references that isn't true (statistics such as 1M+ and 50,000+, the "Parent, Kampala" testimonial, Google, Apple and Microsoft sign-in) is shown only when it becomes true | Specs 1 and 2, G22 |
| S7 | Order: commit the reviewed phase 0 work, finish phase 0b, then this | Edwin, 1 Dec |

## 2. The reference values (from the source)

**Tokens** (`mobile/src/constants/maple.ts`, used by 362 files):
- colours: primary blue `#2D4A6E`, navy `#101E45`, body `#253553`, secondary `#617089`, canvas `#F6F8FC`, surface `#FFFFFF`, border `#E2E8F0`, and success, warning and error with soft and text variants. The spec's indicative values (`#2D486B`, `#111F45`, `#243653`, `#F5F7FA`) are within a shade of these; the source values stand (S1). The logo's orange is in the logo artwork, not a token, and stays there;
- spacing: a 4 px scale (`Space` 4, 8, 12, 16, 20, 24, 32, 40, 48), which matches spec 1 §5 except for 64, which is to be added;
- radii (8 control, 10 large control, 12 card, 16 panel), control heights (32, 40, 44, 48), icon sizes (16, 20, 24, 28; stroke 1.85) and a type scale (page title 28/36 bold, section 20/28, card 16/24, body 15/22);
- font: Inter in four weights on every platform; the web loads WOFF2 since T-12.

**Homepage top bar** (`features/public/HomeNav.tsx`): drawn at the reference's pixels and scaled as a whole page (`RefScale`): 57 px tall (80 px on the tall variant), links 13.5 px with a 31 px gap, active link in primary blue weight 500 with a 2 px underline 10 px from the bottom, 38 px Sign in and Get started buttons with 6 px radii. These are the proportions every learner page's top bar must keep; `RefScale` itself is removed (T-23).

## 3. What is there today

| Area | Today | Spec |
|---|---|---|
| Tokens | Two modules: `constants/maple.ts` (362 importers) and `constants/theme.ts` (28 importers: its own `Colors` with dark-mode values, `Spacing`, `Type`, `Radius`, a 960 px breakpoint and a 264 px sidebar) | One set of tokens (spec 1 §3) |
| Colours | No raw hex colour outside the token files (a guard holds this) | Same |
| Type | 267 component files set raw `fontSize` numbers, mostly pixel copies of the designs | Text styles from one scale (spec 1 §13.5) |
| Learner desktop | A learner sidebar (`LearnerChrome`) in real builds; page-drawn frames in design builds | Homepage top bar (S2) |
| Other roles, desktop | The generic `Sidebar` (264 px) in real builds; about ten page-drawn frames in design builds (portal, teacher, academics, Command, network and others) | One sidebar, about 248 px, collapsible to 72 (spec 1 §12) |
| School Network | Its own navy frame and rail for every role | Inside the role's shell, with a sub-navigation |
| Phones | A tab bar of up to five items; More opens the whole menu as a drawer | Four tabs and More; More is a grouped full page (S3) |
| Sign In and Sign Up | Two routes with different left panels ("Welcome to Maple" and "Join Maple") inside `AuthPage` | One layout, one photo panel (S4) |
| Homepage | Not served in real builds: `/welcome` answers "Page not found" (T-06), so a real visitor never sees the master reference | Served (decision needed: §5) |

## 4. Where the specs meet the plan

Most of the specs are phase 1 of `16` as planned; three things are new.

| Spec item | Task | Note |
|---|---|---|
| One token set | T-22 | Fold `theme.ts` into `maple.ts`; add `Space` 64 and responsive page padding (16 / 20 / 24 / 32 / 40 / 48–64) |
| Typography components | T-22, T-20 | `PageHeading`, `SectionHeading`, `CardHeading`, `BodyText`, `SupportingText`, `Caption`, `FormLabel`; a lint ratchet on raw `fontSize` that only goes down |
| Buttons, cards, inputs, tables, tabs, dialogs | T-18, T-19, T-20, T-21 | As planned |
| Route manifest, role navigation | T-15 | Grows a `layout` field (public, learner, sidebar, auth, focused) and replaces `lib/served.ts` |
| Shells | T-16 | Five instead of four: `PublicShell`, `LearnerShell` (top bar, **new**), `SidebarShell` (teacher, parent, school, staff), `AuthShell`, `FocusShell` |
| Grouped More page | **new (T-16a)** | Profile card, sections, rows with icon, label, current value and chevron; the same rows on mobile web and native |
| One auth layout | **new (T-16b)** | Sign In and Sign Up as two forms in one mounted layout; the photo panel from S5 |
| Breakpoints | T-24 | Navigation at three breakpoints (compact, medium, expanded); padding by the spec's six widths |
| Remove page scaling | T-23 | `RefScale` and `FitScale` go; pages keep the designs' proportions without scaling |
| Visual regression | new gate | Screenshots at 360, 390, 430, 768, 1024, 1280, 1440 and 1920 px, the homepage included |

## 5. Decisions still needed

1. ~~**The homepage in real builds.**~~ **Decided (Edwin, 1 Dec): build the homepage on real data first**, before the tokens and shells. It is the master reference, so it is built to its design's look on API data; what can't work yet is hidden, and its invented statistics are dropped (S6).
2. **Learner pages that are full screen** (the reader, a lesson, a past paper): the spec allows hiding the top bar; recommendation: hide it, with a visible exit.

## 6. Order of work

One item at a time, each with its tests, proven on web, iOS and Android:

0. The homepage (`/welcome`) on real data (Edwin's choice, §5).
1. T-22 tokens: one module, page padding, `Space` 64; typography components; the raw `fontSize` ratchet.
2. T-15 route manifest with `layout`, replacing `lib/served.ts`.
3. T-16 shells: `SidebarShell` first (79 routes), then `LearnerShell`, `PublicShell`, `FocusShell`.
4. T-16a grouped More page for every role.
5. T-16b one auth layout with the photo.
6. T-18 to T-21 components, migrating pages portal by portal (public, auth, learner, teacher, parent, school, staff).
7. T-23 and T-24: no page scaling, three breakpoints.
8. Visual regression baseline and the completion report the spec asks for.

## 8. Wiring every sample page to the Go backend (Edwin, 1 December)

Edwin's direction after the homepage: **keep each designed page's components as they are, feed them from
the Go backend, and seed the local design database with the page's sample data, so a local real build
looks exactly like the design.** Done for the homepage (`c43038a`); the same for every page below, one at
a time, in this order (public first, then learner, parent, teacher, school, staff).

**Method, per page (the homepage's):**
1. Read what the design's components draw from the sample data (`mock/…`), field by field.
2. Give each field a real home: an existing table and endpoint, or a new one (migration, sqlc query,
   handler, tests first). Figures are counted, not stored; images are stored in the backend
   (`site_assets` for public pages); nothing invented is stored outside the design database.
3. Add the route and its fields to `openapi/maple.yaml` and regenerate the app's types.
4. Point the page's existing design components at the API (a mapper from the API's shape to the
   components' props, unit-tested); the sample data stays only for design builds.
5. Seed the page's sample data into the design database in `api/cmd/seed-design` (tested), so
   `npm run db:design` makes the local real build match the design.
6. Remove the page from `lib/served.ts` (if it was unbuilt) or its generic `Live*` screen.
7. Verify on a real export at 1536 and 375 px against the design; commit.

Things with no real source (a film, a lesson video, invented counts) show only when the data exists.

| Portal | Not served yet | Generic screen, not the design |
|---|---|---|
| Public and shared | 26 | 11 |
| Learner | 2 | 24 |
| Parent | 0 | 4 |
| Teacher | 0 | 15 |
| School | 0 | 17 |
| Staff | 18 | 13 |
| **All** | **46** | **84** |

| # | Route | Portal | Today | Status |
|---|---|---|---|---|
| 1 | `/` | Public & shared | Generic screen on the API (not the design) | To wire |
| 2 | `/[handle]` | Public & shared | Not served (Page not found) | To wire |
| 3 | `/checkout` | Public & shared | Generic screen on the API (not the design) | To wire |
| 4 | `/claim-child` | Public & shared | Not served (Page not found) | To wire |
| 5 | `/classroom/[slug]` | Public & shared | Not served (Page not found) | To wire |
| 6 | `/consent` | Public & shared | Not served (Page not found) | To wire |
| 7 | `/copilot` | Public & shared | Generic screen on the API (not the design) | To wire |
| 8 | `/counseling/[session]` | Public & shared | Not served (Page not found) | To wire |
| 9 | `/courses/[slug]` | Public & shared | Not served (Page not found) | To wire |
| 10 | `/design-system` | Public & shared | Not served (Page not found) | To wire |
| 11 | `/digest` | Public & shared | Not served (Page not found) | To wire |
| 12 | `/event` | Public & shared | Not served (Page not found) | To wire |
| 13 | `/explore` | Public & shared | Not served (Page not found) | **Wired** (08ecba7, fe9ccd1, this commit) |
| 14 | `/get-started` | Public & shared | Not served (Page not found) | To wire |
| 15 | `/guardian-consent` | Public & shared | Not served (Page not found) | To wire |
| 16 | `/help` | Public & shared | Not served (Page not found) | To wire |
| 17 | `/live/[slug]` | Public & shared | Not served (Page not found) | To wire |
| 18 | `/network` | Public & shared | Generic screen on the API (not the design) | To wire |
| 19 | `/network/learning` | Public & shared | Generic screen on the API (not the design) | To wire |
| 20 | `/network/questions/[id]` | Public & shared | Generic screen on the API (not the design) | To wire |
| 21 | `/network/school` | Public & shared | Generic screen on the API (not the design) | To wire |
| 22 | `/network/schools/[slug]` | Public & shared | Generic screen on the API (not the design) | To wire |
| 23 | `/network/teaching` | Public & shared | Generic screen on the API (not the design) | To wire |
| 24 | `/p/digest/[token]` | Public & shared | Not served (Page not found) | To wire |
| 25 | `/past-papers/[board]/[subject]/[year]` | Public & shared | Not served (Page not found) | To wire |
| 26 | `/pay` | Public & shared | Not served (Page not found) | To wire |
| 27 | `/pay/[token]` | Public & shared | Not served (Page not found) | To wire |
| 28 | `/qr-login` | Public & shared | Not served (Page not found) | To wire |
| 29 | `/qr-sign-in` | Public & shared | Not served (Page not found) | To wire |
| 30 | `/report-concern` | Public & shared | Generic screen on the API (not the design) | To wire |
| 31 | `/schools` | Public & shared | Not served (Page not found) | To wire |
| 32 | `/schools/pricing` | Public & shared | Not served (Page not found) | To wire |
| 33 | `/shorts` | Public & shared | Not served (Page not found) | To wire |
| 34 | `/universities` | Public & shared | Not served (Page not found) | To wire |
| 35 | `/universities/[slug]` | Public & shared | Not served (Page not found) | To wire |
| 36 | `/verify` | Public & shared | Not served (Page not found) | To wire |
| 37 | `/welcome` | Public & shared | Generic screen on the API (not the design) | To wire |
| 38 | `/learn/account` | Learner | Generic screen on the API (not the design) | To wire |
| 39 | `/learn/apply` | Learner | Generic screen on the API (not the design) | To wire |
| 40 | `/learn/assignments` | Learner | Generic screen on the API (not the design) | To wire |
| 41 | `/learn/assignments/[id]` | Learner | Generic screen on the API (not the design) | To wire |
| 42 | `/learn/assignments/[id]/feedback` | Learner | Generic screen on the API (not the design) | To wire |
| 43 | `/learn/billing` | Learner | Not served (Page not found) | To wire |
| 44 | `/learn/careers` | Learner | Generic screen on the API (not the design) | To wire |
| 45 | `/learn/course` | Learner | Generic screen on the API (not the design) | To wire |
| 46 | `/learn/explore` | Learner | Generic screen on the API (not the design) | To wire |
| 47 | `/learn/lesson` | Learner | Generic screen on the API (not the design) | To wire |
| 48 | `/learn/lessons` | Learner | Generic screen on the API (not the design) | To wire |
| 49 | `/learn/library` | Learner | Generic screen on the API (not the design) | To wire |
| 50 | `/learn/library/[id]` | Learner | Generic screen on the API (not the design) | To wire |
| 51 | `/learn/live` | Learner | Generic screen on the API (not the design) | To wire |
| 52 | `/learn/live-room` | Learner | Not served (Page not found) | To wire |
| 53 | `/learn/offline` | Learner | Generic screen on the API (not the design) | To wire |
| 54 | `/learn/paper` | Learner | Generic screen on the API (not the design) | To wire |
| 55 | `/learn/passport` | Learner | Generic screen on the API (not the design) | To wire |
| 56 | `/learn/past-papers` | Learner | Generic screen on the API (not the design) | To wire |
| 57 | `/learn/plan` | Learner | Generic screen on the API (not the design) | To wire |
| 58 | `/learn/progress` | Learner | Generic screen on the API (not the design) | To wire |
| 59 | `/learn/projects` | Learner | Generic screen on the API (not the design) | To wire |
| 60 | `/learn/schools` | Learner | Generic screen on the API (not the design) | To wire |
| 61 | `/learn/shorts` | Learner | Generic screen on the API (not the design) | To wire |
| 62 | `/learn/squads` | Learner | Generic screen on the API (not the design) | To wire |
| 63 | `/learn/squads/[id]` | Learner | Generic screen on the API (not the design) | To wire |
| 64 | `/family/academics` | Parent | Generic screen on the API (not the design) | To wire |
| 65 | `/family/approvals` | Parent | Generic screen on the API (not the design) | To wire |
| 66 | `/family/attendance` | Parent | Generic screen on the API (not the design) | To wire |
| 67 | `/family/settings` | Parent | Generic screen on the API (not the design) | To wire |
| 68 | `/teach/assignments/new` | Teacher | Generic screen on the API (not the design) | To wire |
| 69 | `/teach/attendance` | Teacher | Generic screen on the API (not the design) | To wire |
| 70 | `/teach/calendar` | Teacher | Generic screen on the API (not the design) | To wire |
| 71 | `/teach/class-spaces` | Teacher | Generic screen on the API (not the design) | To wire |
| 72 | `/teach/course-editor` | Teacher | Generic screen on the API (not the design) | To wire |
| 73 | `/teach/earnings` | Teacher | Generic screen on the API (not the design) | To wire |
| 74 | `/teach/grading` | Teacher | Generic screen on the API (not the design) | To wire |
| 75 | `/teach/host` | Teacher | Generic screen on the API (not the design) | To wire |
| 76 | `/teach/learners` | Teacher | Generic screen on the API (not the design) | To wire |
| 77 | `/teach/library` | Teacher | Generic screen on the API (not the design) | To wire |
| 78 | `/teach/new-session` | Teacher | Generic screen on the API (not the design) | To wire |
| 79 | `/teach/shorts` | Teacher | Generic screen on the API (not the design) | To wire |
| 80 | `/teach/storefront` | Teacher | Generic screen on the API (not the design) | To wire |
| 81 | `/teach/studio` | Teacher | Generic screen on the API (not the design) | To wire |
| 82 | `/teach/verification` | Teacher | Generic screen on the API (not the design) | To wire |
| 83 | `/admin/admissions` | School | Generic screen on the API (not the design) | To wire |
| 84 | `/admin/attendance` | School | Generic screen on the API (not the design) | To wire |
| 85 | `/admin/finance/accounting` | School | Generic screen on the API (not the design) | To wire |
| 86 | `/admin/finance/chart-of-accounts` | School | Generic screen on the API (not the design) | To wire |
| 87 | `/admin/finance/fees` | School | Generic screen on the API (not the design) | To wire |
| 88 | `/admin/finance/journal-entries` | School | Generic screen on the API (not the design) | To wire |
| 89 | `/admin/finance/ledger` | School | Generic screen on the API (not the design) | To wire |
| 90 | `/admin/growth` | School | Generic screen on the API (not the design) | To wire |
| 91 | `/admin/library` | School | Generic screen on the API (not the design) | To wire |
| 92 | `/admin/onboarding` | School | Generic screen on the API (not the design) | To wire |
| 93 | `/admin/report-cards` | School | Generic screen on the API (not the design) | To wire |
| 94 | `/admin/rosters` | School | Generic screen on the API (not the design) | To wire |
| 95 | `/admin/scan` | School | Generic screen on the API (not the design) | To wire |
| 96 | `/admin/school-profile` | School | Generic screen on the API (not the design) | To wire |
| 97 | `/admin/settings` | School | Generic screen on the API (not the design) | To wire |
| 98 | `/admin/subscription` | School | Generic screen on the API (not the design) | To wire |
| 99 | `/admin/timetable` | School | Generic screen on the API (not the design) | To wire |
| 100 | `/command/communications` | Staff | Generic screen on the API (not the design) | To wire |
| 101 | `/command/communications/announcements` | Staff | Generic screen on the API (not the design) | To wire |
| 102 | `/command/communications/broadcasts` | Staff | Generic screen on the API (not the design) | To wire |
| 103 | `/command/curricula` | Staff | Generic screen on the API (not the design) | To wire |
| 104 | `/command/finance/accounting` | Staff | Not served (Page not found) | To wire |
| 105 | `/command/finance/contracts` | Staff | Not served (Page not found) | To wire |
| 106 | `/command/finance/expenses` | Staff | Not served (Page not found) | To wire |
| 107 | `/command/finance/forecast` | Staff | Not served (Page not found) | To wire |
| 108 | `/command/finance/integrations` | Staff | Not served (Page not found) | To wire |
| 109 | `/command/finance/invoices` | Staff | Not served (Page not found) | To wire |
| 110 | `/command/finance/payouts` | Staff | Not served (Page not found) | To wire |
| 111 | `/command/finance/payroll` | Staff | Not served (Page not found) | To wire |
| 112 | `/command/finance/profitability` | Staff | Not served (Page not found) | To wire |
| 113 | `/command/finance/receivables` | Staff | Not served (Page not found) | To wire |
| 114 | `/command/finance/reports` | Staff | Not served (Page not found) | To wire |
| 115 | `/command/finance/revenue` | Staff | Not served (Page not found) | To wire |
| 116 | `/command/finance/revenue-recognition` | Staff | Not served (Page not found) | To wire |
| 117 | `/command/finance/settlements` | Staff | Not served (Page not found) | To wire |
| 118 | `/command/finance/subscriptions` | Staff | Not served (Page not found) | To wire |
| 119 | `/command/finance/tax` | Staff | Not served (Page not found) | To wire |
| 120 | `/command/finance/teacher-payables` | Staff | Not served (Page not found) | To wire |
| 121 | `/command/finance/transactions` | Staff | Not served (Page not found) | To wire |
| 122 | `/command/institutions` | Staff | Generic screen on the API (not the design) | To wire |
| 123 | `/command/ops` | Staff | Generic screen on the API (not the design) | To wire |
| 124 | `/command/overview` | Staff | Generic screen on the API (not the design) | To wire |
| 125 | `/command/security` | Staff | Generic screen on the API (not the design) | To wire |
| 126 | `/command/security/audit-logs` | Staff | Generic screen on the API (not the design) | To wire |
| 127 | `/command/security/data-requests` | Staff | Generic screen on the API (not the design) | To wire |
| 128 | `/command/security/support` | Staff | Generic screen on the API (not the design) | To wire |
| 129 | `/command/trust` | Staff | Generic screen on the API (not the design) | To wire |
| 130 | `/command/trust-queue` | Staff | Generic screen on the API (not the design) | To wire |

## 7. Route inventory

162 routes as the real-build crawl opens them (`mobile/e2e/real/routes.json`), whether a real build serves each today, and the layout it moves to. The audit's per-route scores are in [`03-page-scorecard.md`](03-page-scorecard.md).

| Target layout | Routes |
|---|---|
| Sidebar (teacher, parent, school, staff) | 79 |
| Learner top bar | 24 |
| Learner top bar or role sidebar (pages every role opens) | 18 |
| Public top bar | 21 |
| Auth | 12 |
| Focused (full screen) | 8 |

| Route | Opened by (crawl) | Real build | Target layout |
|---|---|---|---|
| `/` | learner, teacher, parent, school, Maple staff | served | Learner top bar / role sidebar |
| `/[handle]` | visitor | not served | Public (top bar) |
| `/about` | visitor | served | Public (top bar) |
| `/activate` | visitor | served | Auth |
| `/admin/academics` | school | served | Sidebar |
| `/admin/accounting` | school | served | Sidebar |
| `/admin/admissions` | school | served | Sidebar |
| `/admin/attendance` | school | served | Sidebar |
| `/admin/community` | school | served | Sidebar |
| `/admin/finance/accounting` | school | served | Sidebar |
| `/admin/finance/chart-of-accounts` | school | served | Sidebar |
| `/admin/finance/fees` | school | served | Sidebar |
| `/admin/finance/journal-entries` | school | served | Sidebar |
| `/admin/finance/ledger` | school | served | Sidebar |
| `/admin/growth` | school | served | Sidebar |
| `/admin/library` | school | served | Sidebar |
| `/admin/onboarding` | school | served | Sidebar |
| `/admin/report-cards` | school | served | Sidebar |
| `/admin/rosters` | school | served | Sidebar |
| `/admin/scan` | school | served | Sidebar |
| `/admin/school-profile` | school | served | Sidebar |
| `/admin/settings` | school | served | Sidebar |
| `/admin/subscription` | school | served | Sidebar |
| `/admin/timetable` | school | served | Sidebar |
| `/checkout` | learner, parent | served | Learner top bar / role sidebar |
| `/claim-child` | visitor | not served | Auth |
| `/classroom/[slug]` | learner | not served | Focused (full screen) |
| `/command/communications` | Maple staff | served | Sidebar |
| `/command/communications/announcements` | Maple staff | served | Sidebar |
| `/command/communications/broadcasts` | Maple staff | served | Sidebar |
| `/command/curricula` | Maple staff | served | Sidebar |
| `/command/finance/accounting` | Maple staff | not served | Sidebar |
| `/command/finance/contracts` | Maple staff | not served | Sidebar |
| `/command/finance/expenses` | Maple staff | not served | Sidebar |
| `/command/finance/forecast` | Maple staff | not served | Sidebar |
| `/command/finance/integrations` | Maple staff | not served | Sidebar |
| `/command/finance/invoices` | Maple staff | not served | Sidebar |
| `/command/finance/payouts` | Maple staff | not served | Sidebar |
| `/command/finance/payroll` | Maple staff | not served | Sidebar |
| `/command/finance/profitability` | Maple staff | not served | Sidebar |
| `/command/finance/receivables` | Maple staff | not served | Sidebar |
| `/command/finance/reports` | Maple staff | not served | Sidebar |
| `/command/finance/revenue` | Maple staff | not served | Sidebar |
| `/command/finance/revenue-recognition` | Maple staff | not served | Sidebar |
| `/command/finance/settlements` | Maple staff | not served | Sidebar |
| `/command/finance/subscriptions` | Maple staff | not served | Sidebar |
| `/command/finance/tax` | Maple staff | not served | Sidebar |
| `/command/finance/teacher-payables` | Maple staff | not served | Sidebar |
| `/command/finance/transactions` | Maple staff | not served | Sidebar |
| `/command/institutions` | Maple staff | served | Sidebar |
| `/command/ops` | Maple staff | served | Sidebar |
| `/command/overview` | Maple staff | served | Sidebar |
| `/command/payouts` | Maple staff | served | Sidebar |
| `/command/revenue` | Maple staff | served | Sidebar |
| `/command/security` | Maple staff | served | Sidebar |
| `/command/security/audit-logs` | Maple staff | served | Sidebar |
| `/command/security/data-requests` | Maple staff | served | Sidebar |
| `/command/security/support` | Maple staff | served | Sidebar |
| `/command/trust` | Maple staff | served | Sidebar |
| `/command/trust-queue` | Maple staff | served | Sidebar |
| `/consent` | visitor | not served | Auth |
| `/copilot` | learner | served | Learner top bar / role sidebar |
| `/counseling/[session]` | learner | not served | Focused (full screen) |
| `/courses/[slug]` | visitor | not served | Public (top bar) |
| `/curriculum` | learner, teacher, school, Maple staff | served | Learner top bar / role sidebar |
| `/curriculums` | visitor | served | Public (top bar) |
| `/design-system` | learner | not served | Sidebar |
| `/digest` | visitor | not served | Public (top bar) |
| `/event` | visitor | not served | Public (top bar) |
| `/explore` | visitor | not served | Public (top bar) |
| `/family/academics` | parent | served | Sidebar |
| `/family/approvals` | parent | served | Sidebar |
| `/family/attendance` | parent | served | Sidebar |
| `/family/settings` | parent | served | Sidebar |
| `/fees` | learner, parent, school | served | Learner top bar / role sidebar |
| `/forgot-password` | visitor | served | Auth |
| `/get-started` | visitor | not served | Auth |
| `/guardian-consent` | visitor | not served | Auth |
| `/help` | visitor | not served | Public (top bar) |
| `/inbox` | learner, teacher, parent, school, Maple staff | served | Learner top bar / role sidebar |
| `/learn/account` | learner | served | Learner (top bar) |
| `/learn/apply` | learner | served | Learner (top bar) |
| `/learn/assignments` | learner | served | Learner (top bar) |
| `/learn/assignments/[id]` | learner | served | Learner (top bar) |
| `/learn/assignments/[id]/feedback` | learner | served | Learner (top bar) |
| `/learn/billing` | learner | not served | Learner (top bar) |
| `/learn/careers` | learner | served | Learner (top bar) |
| `/learn/course` | learner | served | Learner (top bar) |
| `/learn/explore` | learner | served | Learner (top bar) |
| `/learn/lesson` | learner | served | Focused (full screen) |
| `/learn/lessons` | learner | served | Learner (top bar) |
| `/learn/library` | learner, teacher, parent, school, Maple staff | served | Learner (top bar) |
| `/learn/library/[id]` | learner | served | Learner (top bar) |
| `/learn/library/read` | learner | served | Focused (full screen) |
| `/learn/live` | learner, teacher, parent, school, Maple staff | served | Learner (top bar) |
| `/learn/live-room` | learner | not served | Focused (full screen) |
| `/learn/offline` | learner | served | Learner (top bar) |
| `/learn/paper` | learner | served | Focused (full screen) |
| `/learn/passport` | learner | served | Learner (top bar) |
| `/learn/past-papers` | learner | served | Learner (top bar) |
| `/learn/plan` | learner | served | Learner (top bar) |
| `/learn/progress` | learner | served | Learner (top bar) |
| `/learn/projects` | learner | served | Learner (top bar) |
| `/learn/schools` | learner | served | Learner (top bar) |
| `/learn/shorts` | learner | served | Learner (top bar) |
| `/learn/squads` | learner | served | Learner (top bar) |
| `/learn/squads/[id]` | learner | served | Learner (top bar) |
| `/learners/[id]` | teacher | served | Learner (top bar) |
| `/live/[slug]` | visitor | not served | Public (top bar) |
| `/marks/[id]` | teacher, school | served | Sidebar |
| `/messages` | teacher, parent, school | served | Learner top bar / role sidebar |
| `/messages/[id]` | teacher, parent, school | served | Learner top bar / role sidebar |
| `/messages/new` | teacher, parent, school | served | Learner top bar / role sidebar |
| `/more` | learner, teacher, parent, school, Maple staff | served | Learner top bar / role sidebar |
| `/network` | learner, parent | served | Learner top bar / role sidebar |
| `/network/learning` | learner | served | Learner top bar / role sidebar |
| `/network/questions/[id]` | teacher, learner | served | Learner top bar / role sidebar |
| `/network/school` | school | served | Learner top bar / role sidebar |
| `/network/schools/[slug]` | learner | served | Learner top bar / role sidebar |
| `/network/teaching` | teacher | served | Learner top bar / role sidebar |
| `/new-assignment` | teacher | served | Sidebar |
| `/past-papers/[board]/[subject]/[year]` | visitor | not served | Public (top bar) |
| `/pay` | visitor | not served | Public (top bar) |
| `/plans` | learner, teacher, parent, school | served | Learner top bar / role sidebar |
| `/pricing` | visitor | served | Public (top bar) |
| `/privacy` | visitor | served | Public (top bar) |
| `/qr-login` | visitor | not served | Auth |
| `/qr-sign-in` | visitor | not served | Auth |
| `/register/[id]` | teacher, school | served | Sidebar |
| `/report-concern` | learner | served | Learner top bar / role sidebar |
| `/report/[id]` | learner, parent, teacher, school | served | Sidebar |
| `/reset-password` | visitor | served | Auth |
| `/schools` | visitor | not served | Public (top bar) |
| `/schools/pricing` | visitor | not served | Public (top bar) |
| `/shorts` | visitor | not served | Public (top bar) |
| `/sign-in` | visitor | served | Auth |
| `/sign-up` | visitor | served | Auth |
| `/teach/assignments` | teacher | served | Sidebar |
| `/teach/assignments/new` | teacher | served | Sidebar |
| `/teach/attendance` | teacher | served | Sidebar |
| `/teach/attendance/[sessionId]` | teacher | served | Sidebar |
| `/teach/calendar` | teacher | served | Sidebar |
| `/teach/class-spaces` | teacher | served | Sidebar |
| `/teach/course-editor` | teacher | served | Sidebar |
| `/teach/earnings` | teacher | served | Sidebar |
| `/teach/grading` | teacher | served | Sidebar |
| `/teach/grading/[assignmentId]` | teacher | served | Sidebar |
| `/teach/host` | teacher | served | Focused (full screen) |
| `/teach/learners` | teacher | served | Sidebar |
| `/teach/library` | teacher | served | Sidebar |
| `/teach/live-host/[sessionId]` | teacher | served | Focused (full screen) |
| `/teach/new-session` | teacher | served | Sidebar |
| `/teach/shorts` | teacher | served | Sidebar |
| `/teach/storefront` | teacher | served | Sidebar |
| `/teach/studio` | teacher | served | Sidebar |
| `/teach/verification` | teacher | served | Sidebar |
| `/teachers` | visitor | served | Public (top bar) |
| `/terms` | visitor | served | Public (top bar) |
| `/universities` | visitor | not served | Public (top bar) |
| `/universities/[slug]` | visitor | not served | Public (top bar) |
| `/verify` | visitor | not served | Auth |
| `/welcome` | visitor | not served | Public (top bar) |
