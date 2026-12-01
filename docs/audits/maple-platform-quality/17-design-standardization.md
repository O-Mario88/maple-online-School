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

1. **The homepage in real builds.** The master reference isn't served to real visitors. Serving it means building it on real data: the hero, the curriculum chooser and search (they need the Explore page), live classes happening now (open classes), and the trial lesson. It also means dropping its invented statistics (S6). Recommendation: build it as the first public page of phase 1, with Explore.
2. **Learner pages that are full screen** (the reader, a lesson, a past paper): the spec allows hiding the top bar; recommendation: hide it, with a visible exit.

## 6. Order of work

One item at a time, each with its tests, proven on web, iOS and Android:

1. T-22 tokens: one module, page padding, `Space` 64; typography components; the raw `fontSize` ratchet.
2. T-15 route manifest with `layout`, replacing `lib/served.ts`.
3. T-16 shells: `SidebarShell` first (79 routes), then `LearnerShell`, `PublicShell`, `FocusShell`.
4. T-16a grouped More page for every role.
5. T-16b one auth layout with the photo.
6. T-18 to T-21 components, migrating pages portal by portal (public, auth, learner, teacher, parent, school, staff).
7. T-23 and T-24: no page scaling, three breakpoints.
8. Visual regression baseline and the completion report the spec asks for.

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
