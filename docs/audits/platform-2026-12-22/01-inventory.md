# 1. Inventories, reconciled both ways

Measured on 22 December 2026 at `4a147bbc` by `mobile/scripts/audit/inventory.audit.ts` (reads the route files and the
six menu registries exactly as the app imports them) and `mobile/scripts/audit/api-probe.mjs` (the API description
against the running server and the app's source). The full registers are CSV files in `data/`.

## Pages and menus

| | Count |
| --- | --- |
| Route files under `mobile/src/app` | 200 (197 pages, 3 layouts) |
| Menu items, all six registries | 162: Command 57, learner 33, school 32, teacher 19, independent learner's parent 12, school learner's parent 9 |
| Menu items marked unavailable (hidden from the sidebars and `/more`, because `showUnavailable` is false) | 23: Command 18, school 5 |

### Menu → page (`data/nav-item-routes.csv`)

- **PASS, 171 of 172 links of available items.** Every available item's `href`, and every path it claims in `also`,
  resolves to a route file the way Expo Router resolves it (static segments before `[param]` before `[...rest]`).
- **FAIL (P3), 1.** The teacher's **Students** item claims `/learners`, which has no page of its own: Expo Router
  resolves it to `/[handle]`, the public teacher page. It only lights the item; nothing links to `/learners`.
- **MISSING, 23.** Unavailable items with no page behind them. School: Students directory, Teachers directory,
  Classes, Accounts Receivable, Reports. Command: Schools, Live Classes, Marketplace, Finance Overview, Auto
  Accountant, Periods, LiveKit, Queues, Infrastructure, Incidents, Flagged Content, Safeguarding, Appeals, Policies,
  Templates, Delivery Logs, Reports, Platform Settings. These are listed in the missing implementation register.
- Within a portal, three hrefs are shared by two or three items (`data/nav-collisions.csv`): the learner's Careers
  and Career Compass home (`/learn/careers`), and the independent learner's parent's Classes, Live Classes and Live
  Tutoring (`/learn/live`) and Teachers and Messages (`/messages`). Each pair is the approved menu's own wording; the
  menu lights the first, so the second never shows as the open page. Logged as P3 for Edwin's navigation review, not
  changed.

### Page → menu (`data/routes.csv`)

| Verdict | Pages |
| --- | --- |
| Opened by a menu item | 106 |
| Owned by a menu item (a detail page under it, or a path it claims) | 35 |
| Redirect kept for an old address | 4 (`/admin/accounting`, `/admin/community`, `/command/payouts`, `/command/revenue`) |
| No menu owner | 52 |

Of the 52 without a menu owner, 46 are reached by a link, checked by searching the app's source for each address:
public pages from the site's header, footer, sign-in and sign-up (for example `/about`, `/pricing`, `/sign-in`,
`/forgot-password`, `/verify`, `/courses/[slug]`), emailed links (`/activate`, `/reset-password`, `/pay/[token]`,
`/p/digest/[token]`), and links inside signed-in pages (`/inbox` and `/more` from the frames' bell and More buttons,
`/teach/live-host/[sessionId]`, `/live/[slug]`, `/register/[id]`, `/marks/[id]`, `/report/[id]`,
`/counseling/[session]`, `/checkout`, `/claim-child`, `/join`, `/report-concern`, `/plans`). The other six:

| Page | How it is reached | Status |
| --- | --- | --- |
| `/admin/exam-applications`, `/admin/exam-visits`, `/admin/recruitment`, `/admin/school-prospectus`, `/command/school-approvals` | Only by typing the address: their menu items await Edwin's approval (School Connect menu proposal, 21 Dec) | BLOCKED on approval |
| `/design-system` | Nothing in a real build (`src/lib/unbuilt.ts` holds it back) | N/A |

`/learn/library/read` forwards to the sample book `our-environment`, which the seeder stores, so it opens on the
design database; on a database without that book it would be a dead end (P3).

## API description against the server (`data/api-probe.json`)

All 990 operations in `openapi/maple.yaml` were called once signed out, with each path parameter at its first allowed
value. A route the server lacks answers with the router's own 404 on a second method too.

- **PASS, 982.** The server has the route (401 on private routes, or the public route's own answer).
- **BLOCKED, 8.** Offline learning's devices and licences (`/api/v1/offline/...`) are mounted only when
  `OFFLINE_ENABLED` is on, which it is not in development. As designed (docs/offline-learning.md).
- No 5xx answer on any operation.

## The app's calls against the description

697 distinct `/api/v1/` addresses are written in `mobile/src`. 648 match the description.

- **FAIL (P3), 37 undocumented routes.** The server answers but `openapi/maple.yaml` doesn't describe them, among
  them the parent's home, messages, settings, academics and portal approvals, the learner's passport, shorts, project
  board, squads and mastery, the shared checkout and concerns, the Command broadcasts, announcements and forecast,
  and the teacher's shorts. Listed in `data/api-probe.json` (`calls` with `inSpec: false`).
- **N/A, 3.** `/api/v1/design/pages/` and `/api/v1/design/assets/` exist only when `DESIGN_PAGES` is on (the design
  database build); `/api/v1/teacher/` is a prefix the code completes.
- Seven `site/assets` pictures named in API-shaped sample files (`support-sample.ts`, `trust-hub-sample.ts`,
  `payables-sample.ts`) are not in the seeded `site_assets`. Those files type the API's answer and feed tests only;
  the real pages read photos from the API, so nothing on a real page is broken (N/A).
