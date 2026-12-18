# Learner navigation audit: phase 1 (read-only)

This is the first step of Edwin's learner navigation proposal (15 Dec 2026). It covers each place the learner menu appears: the browser top bar, the installed-app/tablet sidebar, the phone tabs and the More menus.

Nothing was changed while auditing. This file is the click inventory, the defects found, and what needs Edwin's decision before phase 2.

## How it was checked

- **Code:** the newest learner navigation, on `quality-phase-0` at 83442f80. This branch is 11 commits behind it, so the audit used a detached copy.
- **Build and data:** a real (non-sample) web build of that code, run against a scratch copy of the design database built from the `quality-phase-0` seed. `maple_design` itself was not touched.
- **Account:** signed in as the sample learner, Daniel Okello (user 1).
- **Desktop:** 1440 × 900. I opened every menu destination and noted:
  - where it landed;
  - the page heading;
  - which menu item was lit;
  - every API request and its status;
  - console errors;
  - any error, sample or preview wording on the page.
- **Tablet and phone:** 1024 × 1366 and 390 × 844. I listed the menu and More menu each size draws.

## What each screen size draws

| Size | Navigation | Items shown before More |
| --- | --- | --- |
| Desktop browser (≥ 960 px) | Top bar + More menu | Home, My Plan, Subjects, Videos, Classes, Assignments, Progress |
| Tablet browser (1024 px) | Top bar + More menu | Home, My Plan, Subjects, Videos, Classes |
| Installed app / native tablet | Sidebar (same registry) | Every item; the rest under a collapsible More group |
| Phone (< 960 px) | Bottom tabs + More drawer | Home, Subjects, Classes, Library, More |

Every size reads the same registry, the `learner` menu in `mobile/src/lib/navigation.ts`, so phase 2 extends that registry rather than adding a new one.

The More drawer on phones repeats My Plan, Video Lessons, Live Classes, Assignments, Progress, School Network and Career Compass. Under "More pages" it then lists Explore, Shorts, Exam Practice, Past Papers, Achievements, Study Squads, Projects, My Account, Billing, Fees and Curriculum. A page reached through More lights the More tab or button on every size.

## Click inventory

"Works" means the page opened its own designed page. It also means every API call it made returned 200 and the console showed no errors.

| Menu item | Route | Result | APIs the page read | Status |
| --- | --- | --- | --- | --- |
| Home | `/` | Learner home | learner/home, learner/subjects, assessments, grading, live sessions, lessons, inbox | Works |
| My Plan | `/learn/plan` | My Plan | learner/subjects, learner/mastery, learner/progress, assessments, grading | Works |
| Subjects | `/learn/subjects` | Subject Library | learner/subjects, learner/subjects/class-12, library/continue, practice papers | Works; two items lit (see D6) |
| Video Lessons | `/learn/lessons` | Video Lessons | learner/video-lessons | Works |
| Live Classes | `/learn/live` | Live Classes & Tutoring | live sessions, bootcamps, open classes, tutoring, reminders, wallet | Works |
| Assignments | `/learn/assignments` | Assignments | assessments, grading/records, learner/projects, learner/subjects | Works |
| Progress | `/learn/progress` | My Learning Progress | learner/progress, grading/reports, grading/subjects, assessments | Works |
| Library | `/learn/library` | Digital Library | library/items, library/assigned, library/continue | Works |
| School Network | `/network` | Network home feed | network/feed, network/schools, classes | Works |
| Career Compass: Home | `/learn/careers` | Compass home | learner/careers, learner/counselling, learner/account, curriculum | Works |
| Career Compass: Interests | `?tab=interests` | Interests | same | Works |
| Career Compass: Career Explorer | `?tab=explorer` | Explorer | same | Works |
| Career Compass: Counselor | `?tab=counselor` | Counselor & Sessions | same | Works |
| Career Compass: Scholarships | `?tab=scholarships` | Scholarships | same | Works; seed providers are named "Sample …" (D8) |
| Career Compass: Career Events | `?tab=events` | Career Events | same | Works |
| Career Compass: Universities, Applications, Communities | `?tab=programs`, `applications`, `communities` | Opens Compass home | — | Held from real builds on purpose (`HELD` in `lib/careers/sections.ts`); not in the menu |
| Explore | `/learn/explore` | Explore & Learn | catalogue, curriculum/setup, grading/subjects, live sessions, learner/home | Works |
| Shorts | `/learn/shorts` | Maple Shorts | learner/shorts | Works; video posters blank (D7) |
| Exam Practice | `/learn/paper` | Opens a single paper ("UCE Mathematics 2023 Paper 1") | learner/practice-papers, practice-papers/1 | Opens one paper, not a list (D9) |
| Past Papers | `/learn/past-papers` | Past Papers | learner/practice-papers, practice-record | Works |
| Achievements | `/learn/passport` | Learning Passport | learner/passport | Works |
| Study Squads | `/learn/squads` | A squad (O-Level Maths Crew) | learner/squads | Works |
| **Projects** | `/learn/projects` | **"This page couldn't load"** | learner/projects returns `{"results":[]}` | **Broken (D1)** |
| My Account | `/learn/account` | Profile | learner/account, curriculum | Works |
| Billing | `/learn/billing` | Billing overview | learner/billing | Works |
| Fees | `/fees` | Fees | finance/invoices (the learner's own invoice) | Works |
| Curriculum | `/curriculum` | Curriculum | curriculum/programmes/UG | Works |
| Maple Plans (Pricing) | `/plans` | Free-month page | — | Page works; menu item is preview-only, so a real build reaches it only via the header's "Choose a plan" (D10) |
| **Offline Learning** | `/learn/offline` | **Unmatched Route** | — | **Not in the menu and no route (D2)** |
| Notifications (header bell) | `/inbox` | Notifications | inbox | Works; the bell shows the real unread count ("8 unread") |
| Messages (phone header) | `/messages` | Messages | messages/threads | Works; desktop header has no Messages button |

## Defects found

| # | Severity | Defect | Evidence | Remedy |
| --- | --- | --- | --- | --- |
| D1 | High | Projects crashes in a real build. | Two Go handlers register `GET /api/v1/learner/projects/`: `internal/subjects/subjects.go`, which answers `{"results":[]}`, and `internal/account/learner_records.go`, which answers the shape the page reads. The first one wins, `adaptProjectsPage` reads `raw.projects.map` on undefined, and the page shows "This page couldn't load". | Give the subjects handler its own path or merge the two. Add a test that the page's endpoint answers the page's shape. |
| D3 | High | A student can open the teacher's AI Subject Studio. | As a student, `GET /api/v1/teacher/studio/` answers 200 with teacher-mode details, and `POST …/studio/drafts/` has no role check. `/teach/studio` draws the AI studio for the learner. Students must never reach AI tools. | Make both handlers teacher-only (403 otherwise), keep `/teach/*` behind the teacher role in the app, and add tests. |
| D2 | Medium | Offline Learning is in the proposal's destination list but has no route and no menu item. | `/learn/offline` is an Unmatched Route. | Expected: offline is Premium-only behind a flag (docs/offline-learning.md). Keep it hidden until the encrypted package flow is built; don't add a menu item that opens nothing. |
| D4 | Medium | Active state is prefix-only, so query-string sections don't light their own child item. | `activeKey` matches on path prefix; Compass children differ only by `?tab=`. | Phase 2: match on exact route, nested route, query and registered aliases. |
| D5 | Medium | The More group's expansion and the sidebar's collapse are not saved. | Local component state only. `user_sidebar_preferences` (migration 00227) exists on `quality-phase-0` for Command and school. | Phase 4: add the `learner` scope additively and read/write it through the existing preferences API. |
| D6 | Low | On Subjects, two items are marked current. | `aria-current` on "Subjects" and "Video Lessons" (a tab inside the page). | Check during phase 2; it may only be the page's own tab. |
| D7 | Low | Shorts video posters are blank. | Cards draw a play icon on white. | Seed or serve the poster images. |
| D8 | Low | Real build shows seed scholarship providers named "Sample …". | Seed data in the local design database. | Rename in the seed; production never has demonstration data. |
| D9 | Low | Exam Practice opens one paper directly. | `/learn/paper` lands on "2023 Paper 1". | Confirm this is the approved design; otherwise open the paper list. |
| D10 | Low | Maple Plans is preview-only in the menu. | `pricing` is `p(...)` in the registry. | Show it in real builds now that `/plans` works, or keep it reachable through "Choose a plan" only. |

## Edwin's listed findings, checked against the newest code

His list was read from GitHub's `main`, which is 5 weeks behind `quality-phase-0`. Several items are already fixed.

| Finding | Now |
| --- | --- |
| Most learner destinations are preview-only | Fixed: only Maple Plans is still preview (D10). |
| Explore is preview-only but on a phone tab | Changed: Explore is live and sits under More; the phone tabs are now Home, Subjects, Classes, Library. |
| Notification dot always shown | Fixed: the bell shows the real unread count (27ea385f). |
| Header avatar from mock data | Fixed in real builds: the header shows the signed-in learner's name and initial. |
| More expansion from the active page only | Still open (D5). |
| Child navigation only for Career Compass | Still true; phase 2 generalises `children`. |
| Switcher shows one card per portal | Still true for learners; phase 3 adds learning contexts. |
| Role filtering uses the account's portals | Still true, and the studio gap (D3) shows why the server must check. |
| Active matching by route prefix | Still open (D4). |
| Unknown roles fall back to learner navigation | Still true: `portalsFor` returns `['learner']` when nothing else matches. Phase 3 should require a verified learner. |
| Career Compass preview-only | Fixed: six sections are live; three are held until built. |

## Decisions needed from Edwin

1. **Phone tabs.** The proposal keeps Home, Explore, Classes, Assignments, More, which is what `main` shows. The current approved learner home redesign (Dec 2026) uses Home, Subjects, Classes, Library, More. Which should stay?
2. **Sidebar grouping.** The first reference shows four headed groups: My Learning, Assessment & Progress, Discover and My Account. Today's menu is a flat list with a More group. Regrouping is a visible change, so it needs before and after screenshots and his approval.
3. **Phone menu standard.** Edwin's "Settings" screen is to be the platform phone menu. I'll mock the learner More drawer in that style and send screenshots before building it.

## Next steps

1. **Fix D1 and D3 first.** They are bugs, not design changes; each gets a failing test first.
2. **Phase 2:** registry ids, aliases, query-aware active state and generalised children.
3. **Phase 3:** learning contexts for an independent learner and a school learner, checked by the server.
4. **Phase 4:** add the `learner` scope to `user_sidebar_preferences`, plus effective entitlements and badge counts from Go.

Every visible change will come with before and after screenshots at desktop, tablet and phone widths.

## Follow-up (18 Dec 2026)

- D1 and D3 are fixed: one Go handler serves `GET /api/v1/learner/projects/`, and the teacher studio is teacher-only.
- Phase 3 and D5 are built. Learning contexts come from `GET /api/v1/learner/workspaces/`. The `learner` sidebar
  scope keeps the menu state per context (migration 00321, with an If-Match revision). School fees show only to a
  learner with a school.
- The rules for any further menu change are in `docs/navigation-standard.md`. The phone tabs stay Home, Subjects,
  Classes, Library and More.

