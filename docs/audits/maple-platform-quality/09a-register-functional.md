# 09a · Defect register: functional (RT, LC, TC, PC, SC)

Index, totals and the status key: [`09-defect-register.md`](09-defect-register.md). Field text is condensed from the source report; the source report has the full steps to reproduce.

### RT-001 · P1 · The learner's Library crashes on phones

- **Portal / route:** Learner · `/learn/library` (a learner menu item: phone More sheet → Library, and the home card "Library →").
- **Component:** `mobile/src/app/(app)/learn/library/index.tsx:157-161` (`Phone`).
- **Description:** On a phone, the learner's Library replaces the whole page with "This page couldn't load". The console shows `TypeError: Cannot read properties of undefined (reading 'id')`.
- **Severity (final):** P1
- **Root cause:** RC-1, RC-10
- **Platforms:** seen on phone web (390). Desktop web works. Native not checked; the same `Phone` component renders on iOS and Android at phone widths, so they are
- **Status:** Confirmed — Principal re-test: browser 390: "This page couldn't load"
- **Evidence:** `evidence/route-crawl/learn_library-student-390.jpg`, `evidence/route-crawl/menu-learn_library-student-390-sheet.jpg`, `crawl.json` row `/learn/library` STUDENT phone (`rawCls: crash`, console error), `menu-phone.jsonl`. Desktop: `learn_library-student-1440.jpg` (works). (source: `specialist/04a-route-crawl.md`)
- **Fix:** Guard both reads (`const first = hub.continue[0]; const firstBook = first ? s.byId(first.id) : undefined;`, same for `done`) and show the same empty lines as desktop. This works the same on all four platforms because it's plain data handling. Add a unit test that renders `LibraryView` at phone width with an empty hub.
- **Effort:** S
- **Acceptance test:** At 390 px, a learner with no reading progress opens `/learn/library`: the page shows the shelves with empty Continue Reading and Completed sections, no console errors. Repeat in the iOS and Android apps.

### RT-002 · P1 · Most of the product is a "Coming soon" screen in the real build

- **Portal / route:** All portals. 112 of 164 route files (68%) show "Coming soon" at both widths. Learner 21/32, Teacher 17/25, Parent 2/4, School 9/21,
- **Component:** `mobile/src/features/preview/PreviewScreen.tsx` (renders "Coming soon" when there is no mock data).
- **Description:** In the build a customer gets, two-thirds of the routes are placeholders. The menus hide them (all 36 real menu items work), but they are still reached from footers, in-page buttons, School Network sidebars, redirects (`/admin/accounting`, `/command/payouts`, `/command/revenue`, `/learn/library/read`) and direct links. …
- **Severity (final):** P1
- **Root cause:** RC-1, RC-10, RC-16
- **Platforms:** desktop web and phone web (identical counts). Native not checked (same code path).
- **Status:** Confirmed — Principal re-test: recount of crawl.json (112/43/6/2/1) + 6 live routes
- **Evidence:** `evidence/route-crawl/crawl.json` (`cls: coming-soon`), screenshots `*-1440.jpg` / `*-390.jpg` for each, sample-build comparison `sample.jsonl` + `sample-*.jpg`. (source: `specialist/04a-route-crawl.md`)
- **Fix:** Product decision, but at minimum make every link to such a page disappear in real builds (see RT-007, RT-008), and return a real 404 for routes that aren't served.
- **Effort:** XL
- **Acceptance test:** Crawl the real build. No reachable link leads to a "Coming soon" page, and the count of "Coming soon" routes falls release by release.
- **Related:** DS-001, RT-007, RT-008

### RT-003 · P1 · Terms of Service and Privacy Policy are "Coming soon", but sign-up says you agree to them

- **Portal / route:** Public · `/terms`, `/privacy` (also `/help`, `/about`, `/pricing`, `/welcome`, `/teachers`).
- **Component:** `mobile/src/app/terms.tsx`, `privacy.tsx` (PreviewScreen in real builds); sign-up copy in `features/auth/SignUpCard.tsx`.
- **Description:** `/sign-up` says "By creating an account, you agree to our Terms of Service and Privacy Policy". The footer of every signed-in page links "Privacy Policy", "Terms of Service" and "Policies". All of these lead to "Coming soon". This is a platform for children.
- **Severity (final):** P1
- **Root cause:** RC-1
- **Platforms:** desktop web and phone web. Native not checked.
- **Status:** Confirmed — Principal re-test: browser: /terms, /privacy, /about, /welcome, /help all "Coming soon"; sign-up consent line present
- **Evidence:** `terms-none-1440.jpg`, `privacy-none-1440.jpg`, `sign-up-none-390.jpg`; link pass: `/privacy` and `/terms` reached 8 times each from footers, all `coming-soon` (`links-*.jsonl`). (source: `specialist/04a-route-crawl.md`)
- **Fix:** Ship static Terms and Privacy pages (they need no API). They render the same on web, iOS and Android as plain text screens.
- **Effort:** S
- **Acceptance test:** `/terms` and `/privacy` show the full documents, signed in and out, on all four platforms. The sign-up links open them.

### RT-004 · P2 · The role guard misses several areas: learners and parents get the teachers' space, and a learner gets "New assignment"

- **Portal / route:** `/network/teaching` (STUDENT, PARENT), `/new-assignment` (STUDENT), `/network/school` (STUDENT, PARENT, TEACHER), `/marks/1`, `/register/1`, `/learners/1` (STUDENT, PARENT).
- **Component:** `mobile/src/lib/access/roles.ts:27-52`. `AREAS` covers only `/command/ /admin/ /teach/ /family/ /learn/`. For anything else `canOpen` returns `true` (line 52), so the `['/network/school', LEADERS]` rule at line 44 can never apply.
- **Description:** A learner opening `/network/teaching` gets the full teachers' professional space, labelled "Daniel Okello · Teacher", with "Ask My Learners", "Create Project", "Collaborate (With Teachers)" and "Teaching Opportunities". The page also makes 6 class-roster requests that the API refuses (403). A parent gets the same, labe…
- **Severity (final):** P2
- **Root cause:** RC-5
- **Platforms:** desktop web and phone web (identical). Native not checked (same guard).
- **Status:** Confirmed — Principal re-test: browser: learner on /network/teaching labelled Teacher, "Ask My Learners"
- **Evidence:** `access-desktop.jsonl`, `access-phone.jsonl`. The API holds: `POST /api/v1/assessments/assessment/` as STUDENT and PARENT → `403 "Only teachers can create assignments."`, roster → 403, and teachers-only feed posts are filtered out (11 items for the student vs 14 for the teacher). See `api-access.txt`. (source: `specialist/04a-route-crawl.md`)
- **Fix:** Add `/network/teaching` (teacher), `/network/school` (leaders), `/new-assignment`, `/marks/`, `/register/`, `/learners/` (staff) to `roles.ts`. Better, derive the rules from one route→role table shared with `navigation.ts`. Platform-neutral.
- **Effort:** M
- **Acceptance test:** For each wrong role in section 8, these routes show the role notice on web, iOS and Android, and the page makes no API calls.

### RT-005 · P2 · "This page isn't part of your account" flashes on every page load for teachers, parents, schools and Maple staff

- **Portal / route:** Every portal page outside the learner area on a full load or refresh, e.g. `/teach/grading`, `/admin/rosters`, `/admin/finance/ledger`, `/family/attendance`.
- **Component:** `mobile/src/lib/access/use-role.ts:12-14` (`useWho` returns `portals: ['learner']` until `/auth/me` loads) and `mobile/src/lib/portal-context.tsx:44` (same fallback), used by `AppShell.tsx:43-44`.
- **Description:** Every portal page outside the learner area on a full load or refresh, e.g. `/teach/grading`, `/admin/rosters`, `/admin/finance/ledger`, `/family/attendance`. - `mobile/src/lib/access/use-role.ts:12-14` (`useWho` returns `portals: ['learner']` until `/auth/me` …
- **Severity (final):** P2
- **Root cause:** RC-4
- **Platforms:** seen on desktop web (2–3 frames, 80–150 ms on this machine) and phone web (
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `flash-teach_grading-teacher-390-fast3g.jpg`, `flash.json`, `flash-3g.json` (29 frames, 5818→6397 ms), desktop `flash-_teach_grading-teacher-1440.jpg` etc. (source: `specialist/04a-route-crawl.md`)
- **Fix:** Have `useWho`/`usePortal` expose a pending state. While `me` is pending, the shell shows a skeleton and `forbidden` is `false`. Works the same on all platforms.
- **Effort:** M
- **Acceptance test:** On Fast 3G, reload a staff page: no role notice and no learner tabs appear at any frame (rAF sampler as in `flash2.mjs`).
- **Merged:** duplicate of **FP-003**; tracked there.

### RT-006 · P2 · Pages a role can't open still load and fetch data behind the cover

- **Portal / route:** Any forbidden route, e.g. STUDENT `/teach/grading`, `/family/attendance`.
- **Component:** `mobile/src/components/shell/AppShell.tsx:140-151`. The navigator stays mounted, and `NotForRole` is an absolutely positioned cover over it.
- **Description:** Behind the notice, the page renders fully and calls its APIs. For a student on `/teach/grading` the DOM holds a marking form ("Mark · Out of 100 · Score · Comment · Save and next") for their own submission. On `/family/attendance` it holds their attendance. A screen reader is told to hide it (`aria-hidden` / `accessibi…
- **Severity (final):** P2
- **Root cause:** RC-5
- **Platforms:** desktop web and phone web. Native not checked (same shell).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `access-desktop.jsonl` (`visibleText` contains the underlying page; `api` lists `200 /api/v1/assessments/submission/`, `/assessments/assessment/1/`, `/attendance/daily/`). (source: `specialist/04a-route-crawl.md`)
- **Fix:** Render the role notice *instead of* the screen for that route (inside `ScreenBoundary`/`PortalScreen`, per screen), keeping the navigator mounted. Platform-neutral.
- **Effort:** M
- **Acceptance test:** As STUDENT, open `/teach/grading`: no requests other than `/auth/*` and `/access/`, and no page text besides the notice.

### RT-007 · P2 · The footer on every signed-in page is mostly dead links

- **Portal / route:** All signed-in portals, footer of every shell page (also `/sign-in`, `/sign-up`).
- **Component:** the in-app website footer (shared footer component under `features/public`/shell; links "My Plan, Subjects, Videos, Assignments, Progress, Library, Help Center, Contact Support, FAQs, Student Guides, Parent Guides, Learning Resources, Study Tips, Policies, Downloads, Announcements, About Maple, Our Educators, …, Privac…
- **Description:** Of the footer's targets, `/help`, `/about`, `/digest`, `/privacy`, `/terms`, `/explore`, `/shorts`, `/teachers` and `/welcome` are all "Coming soon". "My Plan", "Subjects", "Videos" and "Progress" go to learner pages that are "Coming soon". For teachers, parents, schools and Maple staff they show "This page isn't part …
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** desktop web and phone web. Native not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** section 7 (link pass), `links-*.jsonl`. (source: `specialist/04a-route-crawl.md`)
- **Fix:** Build the footer from the same filtered menu as the shell (`onlyAllowed(navFor(portal))`). Drop sections whose pages aren't served. Platform-neutral (and the native apps likely shouldn't show a website footer at all).
- **Effort:** S
- **Acceptance test:** For each role, every footer link opens a real page the role may open.

### RT-008 · P2 · Buttons inside real pages lead to "Coming soon" or to pages the role can't open

- **Portal / route:** School `/network/school` (also reached via `/admin/community`): **"School Profile" → `/learn/schools` → "This page isn't part of your account"** for the school itself. Parent `/network`: "My Classes" → `/learn/course` (not for role + coming soon), "Communities" → `/learn/squads` (not for role), "Academics" → `/family/a…
- **Component:** School `/network/school` (also reached via `/admin/community`): **"School Profile" → `/learn/schools` → "This page isn't part of your account"** for the school itself. Parent `/network`: "My Classes" → `/learn/course` (not for role + coming soon), "Communities" → `/learn/squads` (not for role), "Academics" → `/family/a…
- **Description:** School `/network/school` (also reached via `/admin/community`): for the school itself. Parent `/network`: "My Classes" → `/learn/course` (not for role + coming soon), "Communities" → `/learn/squads` (not for role), "Academics" → `/family/academics` (coming soo…
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** desktop web and phone web (see section 7 for which width each was found on). Native not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `links-*.jsonl`, section 7 table. (source: `specialist/04a-route-crawl.md`)
- **Fix:** Pass every in-page destination through the same "may open and is served" check as the menu, and hide or disable the rest. Platform-neutral.
- **Effort:** M
- **Acceptance test:** Link pass shows zero in-page controls landing on "Coming soon" or the role notice.

### RT-009 · P2 · Error states with no frame, heading or way out

- **Portal / route:** `/network/questions/1` as STUDENT ("Only the teacher who asked sees every answer."), `/network/questions/999999` as TEACHER, `/network/school` as STUDENT/PARENT/TEACHER ("School Network's school space is for school leaders."), `/learn/apply` with no `?school=` ("This school isn't taking applications through the School …
- **Component:** `mobile/src/lib/network/live.tsx:51-63` (`NetworkStatus` renders a bare `ErrorText`); `mobile/src/app/(app)/learn/apply.tsx:15-16`.
- **Description:** The page is a single red line in the middle of an empty screen. There's no h1, no portal menu on desktop (School Network pages drop the shell), and no back or home button. The `/learn/apply` message is also wrong: no school was chosen, but it says the school isn't taking applications.
- **Severity (final):** P2
- **Root cause:** RC-11
- **Platforms:** desktop web and phone web. Native not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `network_questions_1-student-1440.jpg`, `access-network_school-teacher-1440.jpg`, `learn_apply-student-1440.jpg`. (source: `specialist/04a-route-crawl.md`)
- **Fix:** Render these inside the network frame with a heading, an explanation and "Back to School Network" / "Go home" buttons. For `/learn/apply` with no school, redirect to `/learn/schools`.
- **Effort:** M
- **Acceptance test:** Each URL shows a titled state with a working way back, at both widths and in the apps.

### RT-010 · P2 · Links that need sign-in lose their destination

- **Portal / route:** Any signed-in deep link opened while signed out, e.g. `/report/2` (a report card link a parent might get), `/messages/1`, `/classroom/<slug>`.
- **Component:** `mobile/src/app/_layout.tsx:67-80` (after sign-in, `goHome` replaces the route with `/`).
- **Description:** Signed out, `/report/2` goes to `/sign-in?id=2`. The path is lost (only the query survives), and after sign-in the layout replaces whatever page with `/`.
- **Severity (final):** P2
- **Root cause:** RC-12
- **Platforms:** desktop web and phone web (redirect seen). Native not checked.
- **Status:** Partially confirmed — redirect observed; the post-sign-in landing is code-verified only
- **Evidence:** `access-desktop.jsonl` / `access-phone.jsonl` NONE rows (`/report/2 → /sign-in?id=2`, `/classroom/… → /sign-in?slug=…`), code at `_layout.tsx:78-80`. (source: `specialist/04a-route-crawl.md`)
- **Fix:** Carry the original path as `?next=` (validated to same-origin app paths) and go there after sign-in. On native, keep the pending deep link in memory.
- **Effort:** M
- **Acceptance test:** Signed out, open `/report/2`, sign in → lands on `/report/2`.

### RT-011 · P2 · In-app links aren't real links

- **Portal / route:** Whole app. Across 466 page loads only 4 controls had an `href` (`/explore?q=UNEB/Cambridge/WAEC/KCSE`). Every menu item, card link and footer link is a `div role=link` / `role=menuitem` / `role=tab` without `href`.
- **Component:** Whole app. Across 466 page loads only 4 controls had an `href` (`/explore?q=UNEB/Cambridge/WAEC/KCSE`). Every menu item, card link and footer link is a `div role=link` / `role=menuitem` / `role=tab` without `href`.
- **Description:** People can't open a page in a new tab, middle-click, long-press → "Copy link" on a phone, or see the destination in the status bar. Search engines and link checkers can't follow anything.
- **Severity (final):** P2
- **Root cause:** RC-12
- **Platforms:** web only (desktop and phone). Native apps don't have the concept.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `crawl.json` / raw `crawl-*.jsonl` `controls[].href` (null for every control except the four `/explore?q=` chips on `/curriculums`). (source: `specialist/04a-route-crawl.md`)
- **Fix:** On web, render navigation with Expo Router `<Link href>` (or `href` + `hrefAttrs` on Pressable) so it outputs `<a href>`. Native behaviour stays the same.
- **Effort:** M
- **Acceptance test:** `document.querySelectorAll('a[href]')` on any shell page includes every menu and card link.

### RT-012 · P2 · The phone tab bar changes from page to page within a portal

- **Portal / route:** Parent `/network` (tabs become Home / Academics / Messages "3" / Calendar / More; the real parent menu is Family / Messages / Fees / Lessons / More). School `/admin/finance/fees` (Home / Students / Finance / Reports / More vs Dashboard / Set-up / Fees / Lessons / More).
- **Component:** `AppShell.tsx` `portalTabs` → `PortalTabBar` (design tab bars) vs `TabBar`.
- **Description:** The bottom tabs swap to the design's set on some pages. Some of those tabs lead to "Coming soon" (Academics → `/family/academics`). The Messages badge said 3 while `/messages` showed 1 unread (badge source unconfirmed).
- **Severity (final):** P2
- **Root cause:** RC-3, RC-10
- **Platforms:** phone web. Native likely (same shell), unconfirmed.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `network-parent-390.jpg`, `admin_finance_fees-institution-390.jpg`. (source: `specialist/04a-route-crawl.md`)
- **Fix:** One tab bar per portal, from `navFor` filtered by role and served pages.
- **Effort:** M
- **Acceptance test:** On every page of a portal the phone tabs are identical.

### RT-013 · P3 · Every non-learner page asks for the learner's plan and gets a 403

- **Portal / route:** All teacher, parent, school and Command pages (137 of 137 such loads per viewport).
- **Component:** `mobile/src/lib/access/access-context.tsx:70-72,159` with the `portal-context.tsx:44` fallback (same cause as RT-005).
- **Description:** `GET /api/v1/access/?payer=learner → 403 "Only a learner has a learner's plan."` and a console error on every load, before the right `payer=teacher/parent/school` call.
- **Severity (final):** P3
- **Root cause:** RC-4
- **Platforms:** desktop web and phone web. Native likely.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `crawl.json` `failedRequests`; `api-access.txt`. (source: `specialist/04a-route-crawl.md`)
- **Fix:** Don't fetch access until `me` is known (same fix as RT-005).
- **Effort:** S
- **Acceptance test:** Zero 4xx requests on a teacher's home page load.
- **Merged:** duplicate of **FP-003**; tracked there.

### RT-014 · P3 · Bad ids show "Coming soon", the wrong page or a silent redirect instead of "not found"

- **Portal / route:** `/@nobody-here-zz`, `/classroom/zzz-none`, `/counseling/zzz-none`, `/courses/zzz-none`, `/live/zzz-none`, `/universities/zzz-none`, `/learn/library/00000000-…`, `/learn/squads/999999`, `/teach/attendance/999999`, `/teach/live-host/999999`, `/past-papers/zz/zz/1900` → "Coming soon". `/teach/grading/999999` → the whole m…
- **Component:** e.g. `mobile/src/app/[handle].tsx:56` (checks `mock` before validating the handle); `teach/grading/[assignmentId].tsx` re-exports `GradingScreen` without using the param.
- **Description:** `/@nobody-here-zz`, `/classroom/zzz-none`, `/counseling/zzz-none`, `/courses/zzz-none`, `/live/zzz-none`, `/universities/zzz-none`, `/learn/library/00000000-…`, `/learn/squads/999999`, `/teach/attendance/999999`, `/teach/live-host/999999`, `/past-papers/zz/zz/…
- **Severity (final):** P3
- **Root cause:** RC-1, RC-12
- **Platforms:** desktop and phone web. Native not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/04a-route-crawl.md`)
- **Fix:** Validate the id before choosing the preview path, and use one not-found state.
- **Effort:** S
- **Acceptance test:** Each invalid URL above shows a not-found state with a way back.

### RT-015 · P3 · Public pages throw React hydration error #418

- **Portal / route:** 55 desktop and 7 phone loads of public pages (e.g. `/@sarah-kimani`, `/about`, `/activate`, `/consent`, `/digest`, `/event`, `/help`).
- **Component:** 55 desktop and 7 phone loads of public pages (e.g. `/@sarah-kimani`, `/about`, `/activate`, `/consent`, `/digest`, `/event`, `/help`).
- **Description:** `Minified React error #418` (server HTML doesn't match the first client render) as an uncaught page error. The page then re-renders on the client.
- **Severity (final):** P3
- **Root cause:** RC-8
- **Platforms:** web only.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `crawl.json` `firstConsole`. (source: `specialist/04a-route-crawl.md`)
- **Fix:** Make the first client render match the static HTML (defer width- or time-based branches to an effect).
- **Effort:** S
- **Acceptance test:** No `pageerror` on any public page load.
- **Merged:** duplicate of **FP-004**; tracked there.

### RT-016 · P3 · Desktop Messages: opening a conversation doesn't change the address

- **Portal / route:** `/messages` (PARENT, desktop). Clicking "Mary's weekly progress" opens it in the side pane, but the URL stays `/messages`, so Back leaves Messages entirely (it went to `/family/attendance` with a full reload). On phone the same click opens `/messages/1` and Back returns to `/messages` correctly.
- **Component:** `/messages` (PARENT, desktop). Clicking "Mary's weekly progress" opens it in the side pane, but the URL stays `/messages`, so Back leaves Messages entirely (it went to `/family/attendance` with a full reload). On phone the same click opens `/messages/1` and Back returns to `/messages` correctly.
- **Description:** `/messages` (PARENT, desktop). Clicking "Mary's weekly progress" opens it in the side pane, but the URL stays `/messages`, so Back leaves Messages entirely (it went to `/family/attendance` with a full reload). On phone the same click opens `/messages/1` and Ba…
- **Severity (final):** P3
- **Root cause:** RC-12
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `refresh-desktop.jsonl` / `refresh-phone.jsonl` back rows. (source: `specialist/04a-route-crawl.md`)
- **Fix:** Reflect the open thread in the URL (`/messages/1` or `?thread=1`) on wide screens too.
- **Effort:** S
- **Acceptance test:** Desktop: open a thread, press Back → still on Messages.

### RT-017 · P3 · Real pages without an h1

- **Portal / route:** `/messages/[id]` (all roles), `/network/schools/[slug]`, `/learn/assignments/[id]/feedback`, `/sign-in`, `/sign-up`, `/learn/apply`. Phone only: `/admin/academics`, `/curriculums`.
- **Component:** `/messages/[id]` (all roles), `/network/schools/[slug]`, `/learn/assignments/[id]/feedback`, `/sign-in`, `/sign-up`, `/learn/apply`. Phone only: `/admin/academics`, `/curriculums`.
- **Description:** `/messages/[id]` (all roles), `/network/schools/[slug]`, `/learn/assignments/[id]/feedback`, `/sign-in`, `/sign-up`, `/learn/apply`. Phone only: `/admin/academics`, `/curriculums`. - `crawl.json` `h1` empty. (Handed to the accessibility auditor; listed here be…
- **Severity (final):** P3
- **Root cause:** RC-3
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `crawl.json` `h1` empty. (Handed to the accessibility auditor; listed here because it's a per-route fact.) (source: `specialist/04a-route-crawl.md`)
- **Fix:** One page title per page via the shared `PAGE_TITLE` props.
- **Effort:** S
- **Acceptance test:** Every real page exposes exactly one h1 at 390 and 1440 (Playwright count = 1), and the same page title on iOS/Android headers.

### RT-018 · P3 · Links that go to the wrong place, or do nothing

- **Portal / route:** Learner `/network`: "See all: People to Connect With", "See all: Upcoming Events" and "See all: Trending in Education" all open the school directory (`/learn/schools`), and "Events" opens Classes (`/learn/live`). Footer: "Policies" → Terms, "Study Tips" → Maple Shorts, "Announcements" → the weekly digest. School `/admi…
- **Component:** Learner `/network`: "See all: People to Connect With", "See all: Upcoming Events" and "See all: Trending in Education" all open the school directory (`/learn/schools`), and "Events" opens Classes (`/learn/live`). Footer: "Policies" → Terms, "Study Tips" → Maple Shorts, "Announcements" → the weekly digest. School `/admi…
- **Description:** Learner `/network`: "See all: People to Connect With", "See all: Upcoming Events" and "See all: Trending in Education" all open the school directory (`/learn/schools`), and "Events" opens Classes (`/learn/live`). Footer: "Policies" → Terms, "Study Tips" → Mapl…
- **Severity (final):** P3
- **Root cause:** RC-12
- **Platforms:** desktop web (where these controls were clicked). Phone web and native not checked for these controls.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** section 7 tables; `links-*.jsonl`. (source: `specialist/04a-route-crawl.md`)
- **Fix:** Point each control at its own destination, or hide it in real builds until that destination exists.
- **Effort:** S
- **Acceptance test:** Link pass: every control's landing page matches its label, and no link-like control is inert.

### LC-001 · P1 · Schools: "Send Inquiry" and vacancy "Apply" confirm actions that never happen

- **Portal / route:** Learner · `/learn/schools` → Exam Centres tab ("Send Inquiry", accessible name "Ask <school> about sitting exams") and Teaching Vacancies tab ("Apply", "Apply for <job>").
- **Component:** `mobile/src/features/learner/schools/SchoolPanels.tsx:150` and `:182`: `onPress={() => toast(...)}` with no API call.
- **Description:** "Send Inquiry" toasts *"Inquiry sent to Greenhill Academy. They see only what you sent."* "Apply" toasts *"Application started for Mathematics Teacher (O-Level). Nothing is shared until you send it."* No request is made, nothing is stored, and there is nothing to continue. A learner is also offered teacher job applicat…
- **Severity (final):** P1
- **Root cause:** RC-2, RC-10
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — Principal re-test: browser: toast "Inquiry sent to Greenhill Academy…", 0 non-GET requests
- **Evidence:** `evidence/learner-controls/ex2/1440-learn_schools-_Exam_Centres_.jpg`, `evidence/learner-controls/ex2/1440-learn_schools-_Teaching_Vacancies_.jpg`, `exercise2-*.jsonl`. (source: `specialist/04b-learner-controls.md`)
- **Fix:** In real builds, hide both buttons until an inquiry API exists (or send through the existing messages API to the school's admissions contact), and hide the Teaching Vacancies tab for learners.
- **Effort:** S
- **Acceptance test:** Clicking "Send Inquiry" either creates a record visible to the school (API check) or the button isn't there; a learner sees no vacancies tab. Repeat on iOS and Android.

### LC-003 · P1 · Plans: no way to buy, contradictory "Sample payment" message, fake extension request

- **Portal / route:** `/plans` (from "Choose a plan" on every page, "Upgrade Now" in the phone drawer).
- **Component:** `features/access/pricing-parts.tsx:75` (`toast(\`${a.pay(planId)} Everything is open again. (Sample payment.)\`)`) and `:77` (extension); `lib/access/access-context.tsx:84-89` (real builds return "Paying for a plan opens once mobile money is connected. Nothing has been charged.").
- **Description:** In the real build the toast reads *"Paying for a plan opens once mobile money is connected. Nothing has been charged. Everything is open again. (Sample payment.)"*: the sample build's ending is appended to the real message. "Request a short extension" toasts *"We've asked for a short extension. You'll hear back by emai…
- **Severity (final):** P1
- **Root cause:** RC-2, RC-10
- **Platforms:** desktop ("Choose Basic/Pro Study Pass/Premium") and phone (plan radio + "Pay to Continue").
- **Status:** Confirmed — Principal re-test: browser: "(Sample payment.)" toast, 0 non-GET requests
- **Evidence:** `exercise-1440.jsonl` `/plans#9-13`, `exercise-390.jsonl` `/plans#4`, `evidence/learner-controls/inv-plans-student-{1440,390}.jpg`. (source: `specialist/04b-learner-controls.md`)
- **Fix:** Drop the sample suffix in real builds; show the plan buttons as disabled with "Payments open soon" until the payments connector exists; remove the extension link or back it with an API.
- **Effort:** M
- **Acceptance test:** Real build: no toast mentions "Sample"; no control claims an action without a matching API call (network log); sample build unchanged.

### LC-002 · P2 · School Network "Add <event> to your calendar" says it's added, but nothing is saved

- **Portal / route:** `/network` right column "Upcoming Events" (also on the parent and teacher feeds per RT-018).
- **Component:** `features/network/feed/FeedPage.tsx:93,153-154` (`remembered` is page state only); `RailCards.tsx:169`.
- **Description:** The control's name changes to "Open Day is in your calendar". Nothing is sent to the API, no calendar file is offered, and after a reload it is "Add Open Day to your calendar" again.
- **Severity (final):** P2
- **Root cause:** RC-2
- **Platforms:** desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/04b-learner-controls.md`)
- **Fix:** Use the reminders API (`POST /api/v1/reminders/` with an `event:<post id>` item) and read the state back from it.
- **Effort:** M
- **Acceptance test:** Add, reload, and the event still shows as added; `GET /reminders/` lists it.

### LC-004 · P2 · In-app links can't be opened with the keyboard

- **Portal / route:** Every learner page: home cards ("View all →", "Report card →", assignment rows), breadcrumbs ("Assignments"), library book cards and "View All", School Network sidebars ("Explore Schools"…), footer links.
- **Component:** Pressables with `accessibilityRole="link"` and no `href` (e.g. `features/learner/library/ShelfParts.tsx:170`, the shared `Tap` with `role="link"`). React Native Web activates `role=button` on Enter/Space, but not a link without `href`.
- **Description:** Tab reaches all 764 controls on the 15 sampled pages, but on every `role=link` control Enter does nothing (9/9 tested). The same controls work with a mouse. Tabs (`role=tab`) work with Enter but ignore Space.
- **Severity (final):** P2
- **Root cause:** RC-6, RC-12
- **Platforms:** desktop web (keyboard). Phone and native: n/a.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** see source report (source: `specialist/04b-learner-controls.md`)
- **Fix:** Render navigation as real links (`<Link href>` / `href` on Pressable, as RT-011 recommends). That gives Enter for free on web and is a no-op on native. Add Space handling to the shared tab component.
- **Effort:** M
- **Acceptance test:** On each page, Tab to every link and press Enter: the same destination as a click.
- **Related:** RT-011

### LC-005 · P2 · Library never records reading, so "Continue Reading" and "Completed" can never fill

- **Portal / route:** `/learn/library` (desktop), Home "Continue Reading" card.
- **Component:** `app/(app)/learn/library/index.tsx` uses `ShelfParts.openShelfBook` (`ShelfParts.tsx:39-53`), which only calls `Linking.openURL`; `useRecordProgress` is used only by `LiveLibrary`'s assigned-reading list (`LiveLibrary.tsx:108`), which this page doesn't render for a learner with nothing assigned.
- **Description:** Opening "Basic Algebra" and "Our Environment" opened the external PDFs in new tabs and made
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** desktop web (phone crashes first, RT-001).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/learner-controls/j4-library.jsonl` (before/after), `exercise-1440.jsonl` `/learn/library#31-38` popups. (source: `specialist/04b-learner-controls.md`)
- **Fix:** On open, call `POST /api/v1/library/progress/ {item, completion: 0, new_visit: true}` (as `LiveLibrary` already does) and offer "Mark as done"; read the shelves from `/library/continue/`.
- **Effort:** M
- **Acceptance test:** Open a book, reload: it appears under Continue Reading on Library and Home, on all platforms.

### LC-006 · P2 · Notification bell dot is hard-coded

- **Portal / route:** see source report
- **Component:** `components/shell/LearnerChrome.tsx:103-111` (`<View style={s.bellDot} />` always), `features/learner/dashboard/DashPhone.tsx:32-34` (`redDot` always), `features/network/NetworkFrame.tsx:185` (`dot` always). A correct component exists: `components/shell/InboxBell.tsx` (count from the API).
- **Description:** With 5 unread and with 0 unread the bell looks identical (red dot, no number, accessible name "Notifications").
- **Severity (final):** P2
- **Root cause:** RC-2
- **Platforms:** seen on desktop web; phone and network frames verified in code only.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/learner-controls/j7-bell-before.jpg`, `evidence/learner-controls/j7-bell-after.jpg`, `j7-inbox.jsonl` (`summary` 5 → 0). (source: `specialist/04b-learner-controls.md`)
- **Fix:** Use `InboxBell` (unread count from `/inbox/summary/`) in all three places.
- **Effort:** M
- **Acceptance test:** Unread 0 → no dot; unread N → dot/number and the name "Notifications, N unread", on all platforms.

### LC-007 · P2 · Search is dead everywhere for the learner

- **Portal / route:** top bar "Search subjects, lessons, past papers" (every page) → `/learn/explore` ("Coming soon"); `/network`, `/network/learning`, `/network/schools/*` search boxes ignore typing + Enter.
- **Component:** `LearnerChrome.tsx:80-95` (`openMenuPage('/learn/explore')`); `NetworkFrame.tsx:181-182` (`SearchField` with no handler).
- **Description:** top bar "Search subjects, lessons, past papers" (every page) → `/learn/explore` ("Coming soon"); `/network`, `/network/learning`, `/network/schools/*` search boxes ignore typing + Enter. - `LearnerChrome.tsx:80-95` (`openMenuPage('/learn/explore')`); `NetworkF…
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `exercise-1440.jsonl` `/#7`, `/network#15`, `/network/learning#12`, `/network/schools/greenhill#14`. (source: `specialist/04b-learner-controls.md`)
- **Fix:** Hide the search boxes in real builds until search exists, or route them to the working searches (schools → `/learn/schools?q=`, library → Library search).
- **Effort:** M
- **Acceptance test:** Every visible search box returns results or isn't shown.

### LC-008 · P2 · Library search and subject filters silently search "Primary 6" only

- **Portal / route:** see source report
- **Component:** `features/learner/library/useShelf.ts:12,20` (`DEFAULT_LEVEL = 'Primary 6'`, used whatever the learner's class).
- **Description:** For Daniel (S3) the "Primary 6" level is pre-selected (its selected state isn't exposed to assistive tech). Search "algebra" → "Results (0) · Primary 6 • 'algebra'", although "Basic Algebra" (Senior 2) is on the shelf. "Mathematics, 2 resources" → 1 result. "Senior 3" → 0.
- **Severity (final):** P2
- **Root cause:** RC-11
- **Platforms:** desktop web (phone crashes, RT-001).
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/learner-controls/library-search-algebra-1440.jpg`, `evidence/learner-controls/library-subject-maths-1440.jpg`, `evidence/learner-controls/j4-library.jsonl`, `probe4.jsonl`. (source: `specialist/04b-learner-controls.md`)
- **Fix:** Default to "all levels" (or the learner's own class from `/auth/me`), show the level as a removable chip, and say "0 in Primary 6, N in all levels".
- **Effort:** M
- **Acceptance test:** S3 learner searches "algebra": Basic Algebra is found.

### LC-011 · P2 · A learner can't enrol in a bootcamp

- **Portal / route:** `/learn/live` (Bootcamps tab, "Upcoming Bootcamps").
- **Component:** `/learn/live` (Bootcamps tab, "Upcoming Bootcamps").
- **Description:** The not-enrolled "Science Practical Skills Bootcamp" (UGX 25,000, `enrolled: false`) offers only "View details", which opens `/live/science-practical-skills-bootcamp` ("Coming soon"). The API has `POST /bootcamps/{id}/enrol/`, but no control calls it.
- **Severity (final):** P2
- **Root cause:** RC-13
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `exercise-1440.jsonl` `/learn/live#47`, `evidence/learner-controls/j3-8-bootcamps.jpg`, `api-before/bootcamps_.txt`. (source: `specialist/04b-learner-controls.md`)
- **Fix:** Add "Enrol · UGX 25,000" (wallet, same idempotent pattern as the tutor booking) on the bootcamp card.
- **Effort:** M
- **Acceptance test:** Enrol once with a double-click: one wallet debit; the bootcamp moves to "My Enrolled Bootcamps".

### LC-013 · P2 · School Network buttons that go somewhere other than their label

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** (Beyond RT-018's "See all"/"Events"/hashtags.) - on resource posts opens `/learn/library` (not the file). On phone that is the RT-001 crash. `FeedPage.tsx:170` (`onOpen: () => router.push('/learn/library')`). - on the teacher-vacancy post opens `/messages`, wh…
- **Severity (final):** P2
- **Root cause:** RC-2
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `exercise-{1440,390}.jsonl` `/network#49,55,82,104-106,2,11`. (source: `specialist/04b-learner-controls.md`)
- **Fix:** Download → the resource's own file URL (the API has `resource.url`); vacancy Apply → hide for learners; Connect → hide until connections exist.
- **Effort:** M
- **Acceptance test:** Each control's destination matches its label, at both widths.

### LC-014 · P2 · Saved posts can't be found again

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** "Save" on posts is stored (`saved: true` for posts 12 and 13) and shows "Saved" after reload, but the sidebar "Saved" link does nothing on `/network` (on a profile page it just opens `/network`), and no screen lists saved posts or resources. `GET /network/saves/` covers saved
- **Severity (final):** P2
- **Root cause:** RC-13
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `j2-feed-after.json`, `exercise-1440.jsonl` `/network#9`, `/network/schools/greenhill` "Saved". (source: `specialist/04b-learner-controls.md`)
- **Fix:** A Saved tab (`/network/feed/?tab=saved` or a filter on `saved`), with the sidebar link going to it.
- **Effort:** M
- **Acceptance test:** Save a post → Saved → it's listed; unsave → gone.

### LC-016 · P2 · On a school profile, a post's report, Comment and Share don't work (report goes to "Coming soon")

- **Portal / route:** `/network/schools/<slug>` (e.g. greenhill): the post's "More for this post by <school>" button.
- **Component:** `features/network/NetworkProfilePage.tsx:63-65` (`onComment` and `onShare: () => router.push('/network')`, `onReport: () => router.push('/report-concern')`), while the feed uses the working report and comment sheets (`POST /network/posts/{id}/report/`, `/comments/`).
- **Description:** A learner who wants to report a school's post from its profile lands on "Report a concern · Coming soon" (V1-001's page) and can't report it. The same post can be reported from the feed. On the same cards, "Comment" and "Share" just open the `/network` feed, and the sidebar "Saved" opens the feed too.
- **Severity (final):** P2
- **Root cause:** RC-2
- **Platforms:** desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `exercise-{1440,390}.jsonl` `/network/schools/greenhill` "More for this post…" (`to: /report-concern`, `comingSoon: true`), "Comment" and "Share" (`to: /network`). (source: `specialist/04b-learner-controls.md`)
- **Fix:** Reuse the feed's report and comment sheets and share handler (`useFeedOps`) on profile posts; point "Report this school" to a real report too (V1-001).
- **Effort:** M
- **Acceptance test:** From a profile, report a post: `204`, and it leaves the learner's view.

### LC-021 · P2 · After asking, the learner's own question looks like an open question waiting for answers

- **Portal / route:** `/network/learning` (For Me and Questions tabs).
- **Component:** `features/network/FeedCards.tsx` `QuestionCard` shows no status; `lib/network/live-learning.ts` maps the learner's own `status: pending` post like any other question.
- **Description:** The toast said a moderator checks it, but the card then reads "Question (S3) · AUDIT TEST question… · Answer Question · Be the first to answer", with no "Waiting for a moderator". It offers the learner an answer button on their own question. The sidebar shows "Questions 2" while the tab shows "Questions 0".
- **Severity (final):** P2
- **Root cause:** RC-11
- **Platforms:** desktop web (screenshot) and phone web (`phone-verify.jsonl` lists it).
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/learner-controls/j2-8b-questions-tab.jpg`; API `status: pending` (`j2-feed-after.json`, post 15). (source: `specialist/04b-learner-controls.md`)
- **Fix:** Show the amber "Waiting for a moderator" chip (as `/network` already does) and no Answer button on the learner's own pending question.
- **Effort:** M
- **Acceptance test:** Ask → the card says it's waiting for a moderator, with no answer button, until it's published.

### LC-009 · P3 · Dead "View All" / "See All" and My Library rows

- **Portal / route:** `/learn/library` "View All" ×5 and "View All 2 Subjects" ×2 (nothing happens); My Library rows "All Resources / Assigned / Continue / Completed" and the panel "View All" → `/learn/library/fractions` ("Coming soon"); `/learn/live` bootcamps "See All" (nothing).
- **Component:** `ShelfParts.tsx:336-347` (`openBook(CURRENT_BOOK)` with `CURRENT_BOOK = 'fractions'`, a sample book id).
- **Description:** `/learn/library` "View All" ×5 and "View All 2 Subjects" ×2 (nothing happens); My Library rows "All Resources / Assigned / Continue / Completed" and the panel "View All" → `/learn/library/fractions` ("Coming soon"); `/learn/live` bootcamps "See All" (nothing).…
- **Severity (final):** P3
- **Root cause:** RC-1
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `exercise-1440.jsonl` `/learn/library#15,30,35,40-47,50`, `/learn/live#48`, `probe5.jsonl`. (source: `specialist/04b-learner-controls.md`)
- **Fix:** Point each to a filtered shelf, or hide until it exists.
- **Effort:** S
- **Acceptance test:** Every View All/See All shows the matching list.

### LC-010 · P3 · Failures show the browser's raw "Failed to fetch", and failed page loads have no retry

- **Portal / route:** every write (submit, react, reminder, booking, report, ask, mark read, apply) and page loads of Assignments, Network learning, Classes, Schools, Fees.
- **Component:** every write (submit, react, reminder, booking, report, ask, mark read, apply) and page loads of Assignments, Network learning, Classes, Schools, Fees.
- **Description:** The state handling is good (rollback, text kept), but the only message is the raw network error text. A failed page load leaves a single red "Failed to fetch" line with no "Try again".
- **Severity (final):** P3
- **Root cause:** RC-11
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/learner-controls/j1-a3-failure.jpg`, `evidence/learner-controls/fail-_learn_assignments.jpg` (and four more `fail-*.jpg`), `probe3.jsonl`. (source: `specialist/04b-learner-controls.md`)
- **Fix:** Map network errors to "You're offline or Maple can't be reached. Try again." with a retry button (TanStack `refetch`); keep API `detail` messages.
- **Effort:** S
- **Acceptance test:** With the API blocked, each page shows a plain-language message and a working "Try again".

### LC-012 · P3 · Notifications open pages that don't contain the item

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** "Assignment graded: Fractions test · You scored 92%…" opens `/learn/assignments`, which has no Fractions test (Marked = "Nothing here"; Home "Marked 0"). "Voice note from your teacher" opens `/messages`, empty for the learner.
- **Severity (final):** P3
- **Root cause:** RC-12
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `exercise2-1440.jsonl` (Notifications sheet), `api-before/inbox_.txt`, `assessments_assessment_.txt`. (source: `specialist/04b-learner-controls.md`)
- **Fix:** Link notifications to the item (`/learn/assignments/{id}/feedback`, `/messages/{thread}`) and don't create ones whose target the learner can't see.
- **Effort:** S
- **Acceptance test:** Every notification opens a page that shows the item.

### LC-015 · P3 · Comments go to moderation silently

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** "Send" on a comment returns `201 status: pending`, but the sheet just closes: no toast (unlike posts and questions), the comment count doesn't change, and the learner can't see their pending comment anywhere.
- **Severity (final):** P3
- **Root cause:** local (no shared cause)
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `j2-network.jsonl` step 13; `GET /network/posts/13/comments/` shows id 1 pending. (source: `specialist/04b-learner-controls.md`)
- **Fix:** Toast "Sent. A moderator checks comments before others see them." and show it to its author marked "Waiting for a moderator", as posts are.
- **Effort:** S
- **Acceptance test:** After commenting, the learner sees the comment with its pending state.

### LC-017 · P3 · Composer tools and Follow on a learner's post do nothing useful

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** On `/network` desktop the composer's "Add image / play / edit / chart" all just open the text-only "Create a post" sheet (`FeedTop.tsx:114`: every tool calls `onOpen`). "Follow" on a learner's post (Grace N.'s question) has no school to follow: `live-feed-hook.ts:67` resolves `false` without a request or a message, so …
- **Severity (final):** P3
- **Root cause:** RC-2
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `exercise-1440.jsonl` `/network#26-29`, code. (source: `specialist/04b-learner-controls.md`)
- **Fix:** Hide media tools until uploads exist; don't show Follow on posts by people.
- **Effort:** S
- **Acceptance test:** No visible tool or Follow button without an effect.

### LC-018 · P3 · "More filters" school preferences aren't kept

- **Portal / route:** `/learn/schools` → More Filters (Day/Boarding, programmes) and Recommendations → "Change my preferences".
- **Component:** `/learn/schools` → More Filters (Day/Boarding, programmes) and Recommendations → "Change my preferences".
- **Description:** Choosing STEM changes Recommendations ("Has the STEM programs you are exploring"). After a reload it's back to "No school matches your choices yet". The checkboxes also expose no checked state.
- **Severity (final):** P3
- **Root cause:** RC-2
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `j5a-schools.jsonl`, `probe2.jsonl` (`recsAfterReload`). (source: `specialist/04b-learner-controls.md`)
- **Fix:** Persist the preferences (per learner, server-side or at least local storage) and set `accessibilityState.checked`.
- **Effort:** S
- **Acceptance test:** Set STEM, reload: Recommendations still matched on STEM.

### LC-019 · P3 · "Add Another Account" in the account menu does nothing

- **Portal / route:** see source report
- **Component:** `components/shell/ContextSwitcher.tsx:172` (`onPress={() => setVisible(false)}`).
- **Description:** `components/shell/ContextSwitcher.tsx:172` (`onPress={() => setVisible(false)}`). - desktop and phone web (`probe1.jsonl`). - Hide it until multi-account exists, or route to sign-in with "add account". - The control is absent or opens a sign-in for a second ac…
- **Severity (final):** P3
- **Root cause:** RC-2
- **Platforms:** desktop and phone web (`probe1.jsonl`).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/04b-learner-controls.md`)
- **Fix:** Hide it until multi-account exists, or route to sign-in with "add account".
- **Effort:** S
- **Acceptance test:** The control is absent or opens a sign-in for a second account.

### LC-020 · P3 · The application "Reference" is made up in the browser

- **Portal / route:** see source report
- **Component:** `features/learner/schools/useApply.ts` (`reference: MAPLE-${school.id.slice(0,3)}-${today}`).
- **Description:** "Reference: MAPLE-5-20261108" is built from the school id and today's date, so every applicant to that school on that day gets the same "reference", and the school's record (application id 1) doesn't carry it.
- **Severity (final):** P3
- **Root cause:** RC-2
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `j5-apply-real-1440.jsonl` (`reload` text vs `api-applications`). (source: `specialist/04b-learner-controls.md`)
- **Fix:** Show a reference returned by the API (e.g. the application id or a server-made code).
- **Effort:** S
- **Acceptance test:** Two applications get different references that the school can look up.

### LC-022 · P3 · Fees page has no actions: no invoice detail, no receipts

- **Portal / route:** `/fees` (learner).
- **Component:** `/fees` (learner).
- **Description:** One row "INV-000002 · UGX 570,000 · balance UGX 0 · Paid" that isn't clickable. Notifications announce receipts RCT-000002 and RCT-000003, but they can't be viewed or downloaded anywhere.
- **Severity (final):** P3
- **Root cause:** RC-1
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/learner-controls/inv-fees-student-1440.jpg`, `inventory.json` (`/fees`: only shell and footer controls). (source: `specialist/04b-learner-controls.md`)
- **Fix:** Invoice detail with lines and payments, and receipt download (the finance API has the data).
- **Effort:** S
- **Acceptance test:** Open the invoice → see lines, payments and receipts.

### TC-001 · P1 · Term marks can't be saved for anyone in a class once one learner's term report is published

- **Portal / route:** Teacher · `/marks/1` (reached from Register → "Term marks and report cards").
- **Component:** `mobile/src/app/(app)/marks/[id].tsx:47-52` (`touched` includes every row with stored values; `handleSave` sends them all) with `api/internal/reports/store.go:151-161` (`SaveMarks` aborts the whole transaction if any entry's learner has a published report) and `handler.go:184`.
- **Description:** Daniel's Term 3 report is published, so his row is locked. The screen pre-fills his stored 18/74 and re-sends it on every save, and the API refuses the whole batch. No other learner in the class can get a mark saved, and the message doesn't say whose report is the problem.
- **Severity (final):** P1
- **Root cause:** RC-9
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — Principal re-test: code re-read reports/store.go: any published entry aborts the batch
- **Evidence:** `evidence/teacher-controls/j4-marks.jsonl` (save-double-click 409 ×2, 4b at 1440 and 390), `evidence/teacher-controls/j4-e-locked-1440.jpg`, `evidence/teacher-controls/j4-e-locked-390.jpg`. Class 2 works: `j4-f-class2.jpg`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Client: send only rows the teacher changed, and render locked rows read-only (the API could expose `locked` per learner). API: skip locked learners and return `{saved, locked: [ids]}` instead of failing the batch. Test both.
- **Effort:** S
- **Acceptance test:** With Daniel's report published, saving Grace's marks on `/marks/1` returns 200 and `GET /grading/subjects/?class=1` lists Grace; Daniel's row is read-only with a reason. On web, iOS and Android.

### TC-002 · P1 · Double-clicking creates duplicate assignments, conversations, family messages and lessons

- **Portal / route:** Teacher · `/new-assignment` "Publish assignment"; `/messages/new` "Send"; `/learners/[id]` "Message the family" → "Send"; `/learn/live` "Save as draft".
- **Component:** `app/(app)/new-assignment.tsx:37-47` (`handleSave` with `disabled={!canSave}` only; `busy` comes too late for a second click), `app/(app)/messages/new.tsx` (Send), `features/insights/ClassInsightView.tsx:53-58`, `features/learner/live/TeachPanel.tsx:46-56`. The API has no idempotency key for these POSTs (the tutor book…
- **Description:** Two quick clicks send two POSTs, both 201: assignments 4 and 5 (both "To do" for every learner), conversations 3 and 4 plus parent inbox notes 38 and 39, family notes 42 and 43, lessons 12 and 13. Controls with a guarded `busy` state sent one request (Library Add/Share, Add live session, composer Post, Send Feedback), …
- **Severity (final):** P1
- **Root cause:** RC-9
- **Platforms:** seen on desktop web (double-click). Phone taps call the same handlers; a double tap or a slow network retap is likely to do the same (not checked). Native not checked.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/teacher-controls/j1-assignment.jsonl` (publish-double-click, ids 4 and 5), `evidence/teacher-controls/x-student-assignments-1440.jpg` (listed twice), `evidence/teacher-controls/j6-messages.jsonl` (send-double-click, threads 3 and 4; parent inbox 38, 39), `evidence/teacher-controls/j8-learners.jsonl` (notes 42, 43), `evidence/teacher-controls/j7-lessons-library.jsonl` (lessons 12, 13). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Disable the control synchronously on press (a ref guard, not only `isPending`), and send an `Idempotency-Key` header on these POSTs, deduplicated by the API as the tutoring booking already does. Platform-neutral.
- **Effort:** M
- **Acceptance test:** Double-click (web) or double-tap (iOS/Android) each control above → exactly one record in the API.

### TC-003 · P1 · A teacher can't ask learners a question or set a project from the School Network

- **Portal / route:** Teacher · `/network/teaching` "Ask My Learners: (Question / Quiz)", "Create Project: (Class or Level)", "Share a Resource"; `/network` "Ask a Question: Get input from learners", "Find a Collaborator", "Discover PD", "Post a Teaching Idea".
- **Component:** `features/network/feed/FeedPage.tsx:51-55` (`GO` map: Ask My Learners / Create Project → `/teach/assignments/new`, Share a Resource → `/teach/library`, Post a Teaching Idea / Collaborate → `/network`); `lib/network/live-feed.ts:94` (the teacher composer always posts `kind: post, scope: teachers`).
- **Description:** The teacher space is built around asking learners questions and reviewing their answers ("Q&A with Learners", "View & Give Feedback"), but nothing in the UI creates a question or project. The API supports it: as TEACHER, `POST /network/posts/ {kind:'question', scope:'class', class:1,…}` → 201 published, and the learner…
- **Severity (final):** P1
- **Root cause:** RC-1
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/teacher-controls/exercise-1440.jsonl` / `-390.jsonl` rows on `/network` and `/network/teaching`; `evidence/teacher-controls/j5-network.jsonl` step 5a (API post, id 17). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** A question/project sheet on the teacher space that posts `kind: question/project`, `scope: class/school_level/maple_level`, with `answers_visible` and `due_at` (all already in `NetPostInput`). Hide the cards that have no destination. Platform-neutral.
- **Effort:** L
- **Acceptance test:** From `/network/teaching`, ask class 1 a question → it appears for an enrolled learner, on web, iOS and Android.

### TC-005 · P1 · Attendance is one mark per learner per day across every class and school; registers overwrite each other

- **Portal / route:** Teacher · `/register/[classId]`; Parent `/family/attendance`.
- **Component:** `api/db/queries/school.sql:114-120` (`UpsertDailyRegister … ON CONFLICT (student_id, record_date) DO UPDATE SET … institution_id = EXCLUDED.institution_id`); `api/internal/school/store.go:194-234`; the screen title is the class (`app/(app)/register/[id].tsx`).
- **Description:** The screen is a class register, but storage is one daily mark per learner, regardless of class or school. `/register/2` (Science) and `/register/3` (Lakeview) showed Daniel "Late" from the Maths register. Saving `/register/3` with Daniel Absent changed record 55 to `unauthorized_absent`, institution 2, and `/register/1…
- **Severity (final):** P1 (specialist: P2; changed: Was P2. A second class's register silently overwrites the first (data loss of a statutory record) and is the cause of SC-004's wrong school totals.)
- **Root cause:** RC-9, RC-17
- **Platforms:** seen on desktop web.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/teacher-controls/j3-register.jsonl` (steps "other-class…", "3b …"), `evidence/teacher-controls/j3-c-register3.jpg`, `evidence/teacher-controls/j3-d-overwritten.jpg`. Restored to Late afterwards (writes log). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Key marks by (student, date, class) or (student, date, institution) with a per-lesson table; show "Already marked by … at …" on other registers; never change `institution_id` on conflict. Migration plus API test.
- **Effort:** L
- **Acceptance test:** Save Maths (Late) and Science (Present) for the same learner and day → both kept; the parent sees both; Lakeview's register can't change Kampala Hill's mark.
- **Related:** SC-004

### TC-006 · P1 · Learners never see the teacher's School Network feedback

- **Portal / route:** Teacher `/network/questions/[id]` → Learner `/network/learning`, `/network`.
- **Component:** `lib/network/feed-queries.ts:67` `useAnswers` is used only by the teacher review (`lib/network/review-hook.ts`); `features/network/FeedCards.tsx:65` always shows "Answer sent. Your teacher will give feedback."
- **Description:** The review page says "Only you see every answer. Each learner sees your feedback on their own answer." Feedback and helpful are saved, and the learner's API returns them (`GET /network/posts/1/answers/` as STUDENT → `mine: true`, `helpful: true`, `feedback: "AUDIT TEST feedback (J5, edited)…"`). No learner screen reads…
- **Severity (final):** P1
- **Root cause:** RC-13
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — Principal re-test: code: only lib/network/review-hook.ts calls useAnswers
- **Evidence:** `evidence/teacher-controls/j5-network.jsonl` (5c, 5d), `evidence/teacher-controls/x-roles.jsonl` (`teacherFeedbackShown: false` at 1440 and 390), `evidence/teacher-controls/x-student_network_learning-1440.jpg`, `evidence/teacher-controls/x-student_network-390.jpg`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** For an answered question, fetch `posts/{id}/answers/` (own answer) and show feedback and helpful on the learner card; add an inbox note when feedback arrives. Test with `live-learning.test.ts`.
- **Effort:** M
- **Acceptance test:** After feedback, the learner's card shows it at both widths and in the apps.

### TC-007 · P1 · An assignment can't be set for a class; it goes to every learner in all the teacher's schools

- **Portal / route:** Teacher `/new-assignment` → Learner `/learn/assignments`.
- **Component:** `app/(app)/new-assignment.tsx` (no class field); `api/internal/learning/handler.go:125-189` (request has no class; `target_group` never set); `api/db/queries/learning.sql:21-51` (visible to anyone with an active membership in a school where the author is a member).
- **Description:** A teacher of S2 Maths at Kampala Hill and S3 Maths at Lakeview publishes once, and every learner at both schools, in any class, gets it as "To do". Also `term: null`, unlike seeded work. In the API, any other teacher's assignments in the same schools would show in Sarah's "Assignments" list too (same rule; not observab…
- **Severity (final):** P1
- **Root cause:** RC-17
- **Platforms:** seen on desktop and phone web (learner list at both widths).
- **Status:** Confirmed — Principal re-test: API: 5 assessments visible to the learner, target_group null
- **Evidence:** `evidence/teacher-controls/j1-assignment.jsonl` (form-fields: no class; api-teacher-after `target_group: null`), `evidence/teacher-controls/j1-api-after-student.json`, `evidence/teacher-controls/x-student-assignments-1440.jpg`. Negative test with a learner outside the class: (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Require `class` (or `target_group`) on create; scope learner visibility by enrolment; set the term. API test: a learner not enrolled gets 404.
- **Effort:** L
- **Acceptance test:** Publish to class 2 → an enrolled learner sees it; a learner in another class or school gets 404 and doesn't see it.

### TC-004 · P2 · Teachers are offered "Answer" on a learner's question, and it always fails

- **Portal / route:** Teacher · `/network`, `/network/teaching` (Grace N.'s question, post 4).
- **Component:** `features/network/feed/PostCard.tsx` (Answer shown for any question card); `api/internal/netfeed/rules.go` `CanAnswer` ("learners answer questions"); the error copy is the generic `ErrForbidden` message.
- **Description:** "Answer" opens "Your answer"; Send → `POST /network/posts/4/answers/` 403 with "You can't do that here. School Network keeps each level, class and school to its own people." The sheet stays open. A teacher can't reply to a learner's question at all (comments are the only route).
- **Severity (final):** P2
- **Root cause:** RC-5
- **Platforms:** seen on desktop web (sheet also opens on phone).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j5-network.jsonl` ("5f teacher answers learner question (post 4)"), `evidence/teacher-controls/j5-g-teacher-answer.jpg`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Product decision: allow teachers to answer learner questions in their scope (rules + test), or hide the button for non-learners and offer "Comment".
- **Effort:** M
- **Acceptance test:** As a teacher, a learner's question shows either a working answer box (API 201, the learner sees it) or no Answer button.

### TC-008 · P2 · Assignments can't be opened, edited, published later or deleted; drafts are stranded

- **Portal / route:** Teacher · Home "Assignments" card.
- **Component:** `features/teacher/TeacherWorkSection.tsx:52-62` (rows without `onPress`); no PATCH/DELETE routes in `api/internal/learning/handler.go:55-64`.
- **Description:** Rows show only "title · Out of N · Published/Draft": no class, no due date, nothing clickable. "Save draft" (switch off) creates a draft (id 6) that no control can ever publish, edit or delete. The duplicate from TC-002 can't be removed.
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j1-assignment.jsonl` (click-assignment-row-on-home, draft-on-home), `evidence/teacher-controls/j1-e-home-draft.jpg`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** An assignment detail screen (`/teach/assignments/[id]`) with publish/unpublish, edit and delete, backed by PATCH/DELETE; or hide "Save draft" until it exists.
- **Effort:** M
- **Acceptance test:** Create a draft → open it from Home → Publish → the learner sees it.

### TC-009 · P2 · Opened directly, a successful "Publish assignment" leaves the filled form with no confirmation

- **Portal / route:** Teacher · `/new-assignment` opened by URL, reload or bookmark.
- **Component:** `app/(app)/new-assignment.tsx:46` (`router.back()` with no history does nothing; no toast or reset).
- **Description:** With no history, success does nothing visible: the title stays filled, no message. The teacher presses again and gets a second assignment.
- **Severity (final):** P2
- **Root cause:** RC-12
- **Platforms:** seen on desktop and phone web (POST answered by a faked 201, no write).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/p1-newassign.jsonl`, `evidence/teacher-controls/p1-after-save-direct-1440.jpg`, `evidence/teacher-controls/p1-after-save-direct-390.jpg`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** On success, toast "Published to …" and `router.replace('/')` (or to the assignment), not `back()`.
- **Effort:** M
- **Acceptance test:** Open `/new-assignment` directly, publish → a confirmation and a different page; one record.

### TC-010 · P2 · "Prepare report cards" creates empty report cards and hides what it skipped

- **Portal / route:** Teacher · `/marks/[id]` "Prepare report cards"; `/report/[id]`.
- **Component:** `api/internal/reports/store.go:177+` (`Generate` writes a draft for every learner in the class, marks or not); `app/(app)/marks/[id].tsx:72-75` (message ignores `already_published`).
- **Description:** On class 1, where only Daniel has a mark (and his report is published), it created drafts 5 and 6 for Grace and Samuel showing "Overall — · No marks entered yet." The message said "Prepared 2 draft report cards. A school leader can publish them.", ignoring `already_published: 2`.
- **Severity (final):** P2
- **Root cause:** RC-9
- **Platforms:** seen on desktop web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j4-marks.jsonl` (prepare-report-cards, api-reports-after, open-draft-report), `evidence/teacher-controls/j4-b-prepared.jpg`, `evidence/teacher-controls/j4-c-draft-remarks.jpg`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Skip learners with no marks (return `skipped_no_marks`), and show all three numbers. Block publishing a report with no subjects.
- **Effort:** M
- **Acceptance test:** Prepare on a class where only one learner has marks → one draft; message "1 prepared, 2 have no marks yet, 1 already published".

### TC-011 · P2 · Messages: unread and stars aren't kept, the desktop hides unread, and five folders are always empty

- **Portal / route:** Teacher (all roles) · `/messages`.
- **Component:** `lib/messages/marks.ts:1-4` ("Kept for this visit only until the API stores them"); `lib/messages/view.ts:46-49` (topics and archive return false); desktop `MessagesPage` auto-opens the first thread.
- **Description:** After the parent replied, the phone list showed the thread "unread", but the desktop "Unread" folder was empty, because the newest thread is opened automatically and marked seen. Stars vanish on reload; read state resets on reload (every thread whose last message isn't yours becomes unread again). "Academic", "Admissio…
- **Severity (final):** P2
- **Root cause:** RC-11
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j6-messages.jsonl` (p6 steps), `evidence/teacher-controls/j6-f-unread.jpg`, `evidence/teacher-controls/j6-h-archived-1440.jpg`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Store read and star per user in the API (`PUT threads/{id}/read/star`); don't auto-open on desktop (or don't mark read until viewed for a moment); hide topic folders until threads carry a topic.
- **Effort:** M
- **Acceptance test:** Star, reload → still starred; an unread reply counts in "Unread" on desktop and phone; no permanently empty folders.

### TC-012 · P2 · "Plan a Lesson" accepts a past date, and the past draft vanishes

- **Portal / route:** Teacher · `/learn/live` "Plan a Lesson".
- **Component:** `features/learner/live/TeachPanel.tsx:46-56` (`parseLessonTime` doesn't refuse the past); `Drafts` lists only `upcomingLessons` (`TeachPanel.tsx:15`).
- **Description:** Date 2026-11-01 (a week ago) saved lesson 11 as a draft. No screen lists it, so it can't be published, fixed or deleted.
- **Severity (final):** P2
- **Root cause:** RC-9
- **Platforms:** seen on desktop web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j7-lessons-library.jsonl` (first run: "plan date=2026-11-01 … posts: 1"; lesson 11 in the API). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Refuse past times (client and API, like assignments' `parseDue`), and list every draft.
- **Effort:** M
- **Acceptance test:** A past date shows an error and sends nothing.

### TC-013 · P2 · "New conversation" leads nowhere, and a teacher can only write to families

- **Portal / route:** Teacher · `/messages` → "New conversation" → `/messages/new`.
- **Component:** `app/(app)/messages/new.tsx` (staff without `?student=` get "Start from a learner" with no link); `api/internal/messages/messages.go` (staff ↔ a learner's parents only).
- **Description:** The primary button opens an empty state: "Open a class from “Learners who need you” and choose a learner…", with no button to do so. A teacher can't write to a colleague, a school leader, a learner, or a school (which also breaks vacancy "Apply Now", TC-016).
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j6-messages.jsonl` (new-conversation-from-messages), `evidence/teacher-controls/j6-b-new-empty.jpg`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Put a learner picker (classes → learners) on `/messages/new` for staff; product decision on staff-to-staff messaging.
- **Effort:** M
- **Acceptance test:** From Messages → New conversation, a teacher can choose a class and a learner and send.

### TC-014 · P2 · "Set catch-up work" sets no work

- **Portal / route:** Teacher · `/learners/[id]` "Set catch-up work".
- **Component:** `features/insights/ClassInsightView.tsx:20, 53-58`; `api/internal/insights/insights.go:38` (`remedial_work` is a log kind).
- **Description:** "Saved." and "Last action just now", but only a note is stored (intervention 3). The learner's assignments stay at 5 and no notification arrives.
- **Severity (final):** P2
- **Root cause:** RC-2
- **Platforms:** seen on desktop web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j8-learners.jsonl` ("learner after catch-up"). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Rename to "Note catch-up work set" or create a real assignment for that learner (needs TC-007's class/learner targeting).
- **Effort:** M
- **Acceptance test:** The label matches the effect; if it sets work, the learner sees it.

### TC-016 · P2 · A teacher can't apply for a teaching vacancy

- **Portal / route:** Teacher · `/network` vacancy post "Apply Now"; rail "Mathematics Teacher (Secondary), Kampala Hill School"; "Teaching Opportunities".
- **Component:** `features/network/feed/FeedPage.tsx:28-35, 171` (vacancy → `VACANCY_CONTACT` = `/messages`).
- **Description:** "Apply Now" opens Messages, where a teacher can only write to a learner's family (TC-013). The rail vacancy does nothing on `/network` and opens `/network` from `/network/teaching`. "Teaching Opportunities" opens `/learn/schools`: "not part of your account".
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/exercise-1440.jsonl` / `-390.jsonl` (`/network` "Apply Now" → `/messages`; vacancy link `nothing`). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** A vacancy application (or at least a message to the school's admissions contact), or hide vacancy actions for now.
- **Effort:** M
- **Acceptance test:** "Apply Now" creates something the school can see, or isn't shown.

### TC-018 · P2 · Marked work can't be reopened or corrected

- **Portal / route:** Teacher · `/teach/grading`, Home "To mark".
- **Component:** `features/teacher/LiveMarking.tsx` (queue = unmarked only; `?id=` of a marked submission falls back to the first in the queue).
- **Description:** Once saved, a mark disappears from every teacher screen. `/teach/grading?id=1` (marked) silently opened another learner's submission. A mistyped mark (like my "1e2" → 100, TC-022) can't be fixed in the UI, although the API would accept an update (it upserts).
- **Severity (final):** P2
- **Root cause:** RC-9
- **Platforms:** seen on desktop web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j2-marking.jsonl` (queue-after-reload, open-marked-by-link). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** A "Marked" list with "Change mark"; `?id=` of a marked submission opens it pre-filled.
- **Effort:** M
- **Acceptance test:** Open a marked submission, change its score → the learner sees the new mark.

### TC-023 · P2 · The marking page shows "No written answer." for answers not stored as `essay`

- **Portal / route:** Teacher · `/teach/grading`.
- **Component:** `lib/learning/work.ts` `submittedAnswer` (reads only `answers_data.essay`).
- **Description:** Submission 1's `answers_data` is `{"text": "Solved all 5 quadratic equations."}`, and the page says "No written answer." Any submission made another way (seeded or migrated data, quizzes, other clients) is invisible to the marker.
- **Severity (final):** P2
- **Root cause:** RC-11
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j2-a-queue.jpg`, `evidence/teacher-controls/inv-teach_grading-teacher-390.jpg`, `evidence/teacher-controls/api-before/T_assessments_submission_.json`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Render every answer field (essay, text, per-question answers), and say "No answer was sent" only when `answers_data` is empty.
- **Effort:** M
- **Acceptance test:** Submission 1 shows its text.

### TC-024 · P2 · Marking queue and assignment lists read only the first 20 records (code-verified, not reproduced)

- **Portal / route:** Teacher · `/teach/grading`, Home "To mark", Home "Assignments".
- **Component:** `lib/learning/queries.ts:17-61` (`data.results` of page 1 only); `api/internal/httpx/page.go:10` (`PageSize = 20`); `lib/learning/work.ts` `toMark`.
- **Description:** "To mark" = first 20 submissions (newest first) minus first 20 grades. With more than 20 submissions in the teacher's schools, older unmarked work never appears ("oldest first" is false). With more than 20 grades, marked submissions whose grade is past page 1 reappear as "to mark".
- **Severity (final):** P2
- **Root cause:** RC-11
- **Platforms:** all (logic).
- **Status:** Partially confirmed — code-verified by the specialist; not reproduced (needs >20 records)
- **Evidence:** code only. Not reproduced: it needs over 20 learner submissions (writes as a learner beyond this audit's scope). Passed to the logic auditor (Agent 7). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** A server-side "to mark" endpoint (`?graded=false&ordering=submitted_at`) with paging in the UI.
- **Effort:** M
- **Acceptance test:** With 25 submissions and 22 grades, the queue holds exactly the 3 ungraded, oldest first.

### TC-025 · P2 · The teacher's School Network can't be reached from the teacher's menu or pages

- **Portal / route:** Teacher · `/network`, `/network/teaching`.
- **Component:** `lib/navigation.ts` teacher menu (Home, Lessons, Messages, Marking, Library, Curriculum: no School Network); `evidence/menus.json`.
- **Description:** Of the 348 first-level clicks made on non-network teacher pages (both widths), 0 lead to `/network*`. The only way in is typing the URL, so every network finding above is invisible to real teachers.
- **Severity (final):** P2
- **Root cause:** RC-3
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/exercise-1440.jsonl`, `evidence/teacher-controls/exercise-390.jsonl` (query in section 1), `evidence/menus.json`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Add "School Network" (→ `/network/teaching`) to the teacher menu once TC-003/TC-006 make it useful, or keep the routes unreachable on purpose and say so.
- **Effort:** M
- **Acceptance test:** A teacher reaches the network from the menu on every platform.

### TC-026 · P2 · Lessons page: a teacher can't host, edit, cancel or delete

- **Portal / route:** Teacher · `/learn/live` ("Lessons" in the menu).
- **Component:** `features/learner/live/LiveClasses.tsx:62-81` (`SessionRow`: "Opens 15 min before"; the live row has only "Join Class"); `TeachPanel.tsx`; `/teach/host` is "Coming soon" (RT-002).
- **Description:** It is the learners' page with a "Teach" panel: "Join your live classes… catch up on replays". The teacher's own 18:00 class shows "Opens 15 min before", so she can't open the room early to set up, and nothing starts, ends or records the session. No lesson or session can be edited, rescheduled, cancelled or deleted (dup…
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/inv-learn_live-teacher-1440.jpg`, `evidence/teacher-controls/j7-lessons-library.jsonl` (live-page), `evidence/teacher-controls/inv-home-teacher-390.jpg`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** For staff, a host row ("Open room" any time before start, "End"), edit/cancel actions, and Home "Today" built from lessons and sessions too.
- **Effort:** M
- **Acceptance test:** A teacher opens her room 30 min early and can cancel a lesson; Home "Today" lists today's lessons.

### TC-015 · P3 · Answers review: "Mark as helpful" alone isn't saved

- **Portal / route:** Teacher · `/network/questions/[id]`.
- **Component:** `features/network/AnswersReview.tsx:30-56` (helpful is part of the feedback draft; saved only by "Send Feedback").
- **Description:** The star turns on ("Marked helpful") but reloading shows "Mark as helpful" and the API has `helpful: false`. Nothing says it needs "Send Feedback".
- **Severity (final):** P3
- **Root cause:** RC-2
- **Platforms:** seen on desktop web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j5-network.jsonl` ("5c helpful without Send (Samuel)"). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Save helpful immediately (PUT), or label the button "Send" state clearly.
- **Effort:** S
- **Acceptance test:** Mark helpful, reload → still marked.

### TC-017 · P3 · The teacher composer can't post a teaching idea, resource or question

- **Portal / route:** Teacher · `/network` composer ("Share a tip, resource, question or classroom idea…").
- **Component:** `lib/network/live-feed.ts:94` (`kind: 'post'` always).
- **Description:** The placeholder invites "a tip, resource, question or classroom idea", but everything posts as `kind: post` to teachers. Post 18 shows in "For You" only, not "Teaching Ideas" / "Ideas"; the media tools are fake (LC-017).
- **Severity (final):** P3
- **Root cause:** local (no shared cause)
- **Platforms:** seen on desktop web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j5-network.jsonl` (5e). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** A kind picker (idea / resource / question) in the composer.
- **Effort:** S
- **Acceptance test:** Posting an idea shows it under "Teaching Ideas".

### TC-019 · P3 · "Report this post" is offered on the teacher's own posts

- **Portal / route:** Teacher · `/network`, `/network/teaching` ("More for this post by Sarah N.").
- **Component:** Teacher · `/network`, `/network/teaching` ("More for this post by Sarah N.").
- **Description:** The only item in a post's menu is "Report this post", including for the teacher's own posts; there's no edit or delete for one's own post.
- **Severity (final):** P3
- **Root cause:** RC-5
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/exercise2-1440.jsonl` ("/network › More for this post by Sarah N."), `evidence/teacher-controls/j5-h-report-sheet.jpg`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Own posts: Edit / Delete; others: Report.
- **Effort:** S
- **Acceptance test:** The menu on an own post has no Report.

### TC-020 · P3 · Missing confirmations and inconsistent formats on teacher forms

- **Portal / route:** `/report/[id]` "Save remarks"; `/learn/library` and `/learn/live` dates; `/teach/grading`; `/marks/[id]`.
- **Component:** `/report/[id]` "Save remarks"; `/learn/library` and `/learn/live` dates; `/teach/grading`; `/marks/[id]`.
- **Description:** "Save remarks" saves (PATCH 200) with no message at all. Dates: assignments ask DD/MM/YYYY, while Library share and lessons demand YYYY-MM-DD (and refuse 20/11/2026). Marking shows "handed in 10/28/2026" (US order). Marks show "12.50/50" after reload.
- **Severity (final):** P3
- **Root cause:** local (no shared cause)
- **Platforms:** seen on desktop web (grading also on phone).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/j4-marks.jsonl` (save-remarks: no toast), `evidence/teacher-controls/j7-lessons-library.jsonl`, `evidence/teacher-controls/j2-a-queue.jpg`, `evidence/teacher-controls/inv-teach_grading-teacher-390.jpg`, `evidence/teacher-controls/j4-marks.jsonl` (4c after reload). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** One date input and display format (the school's locale), a "Remarks saved" confirmation, trim trailing zeros.
- **Effort:** S
- **Acceptance test:** Every teacher form shows a confirmation after save and uses one date and number format (formatDate/formatMark); Playwright checks the toast text and format.

### TC-021 · P3 · Choice chips and the publish switch: state not exposed, keys inconsistent

- **Portal / route:** `/learn/live` and `/learn/library` chips (role `radio`); `/new-assignment` "Publish now".
- **Component:** `features/shared/DesignForm` `Choice`; RN `Switch`.
- **Description:** Chips have `role=radio` but no `aria-checked`, so a screen reader can't tell which class is chosen; Enter selects, Space doesn't. The switch toggles with Space, not Enter; its visible track is a pointer-only `div` with no role or name (the real control is a hidden input). (Accessibility auditor's lane; listed because i…
- **Severity (final):** P3
- **Root cause:** RC-6
- **Platforms:** seen on desktop web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/teacher-controls/keyboard.jsonl` (`kb2`, `kb3`). (source: `specialist/04c-teacher-controls.md`)
- **Fix:** `accessibilityState={{ checked }}` on chips with Space support; hide the switch's duplicate element.
- **Effort:** S
- **Acceptance test:** Chips and the publish switch expose aria-checked/aria-pressed on web (axe aria-required-attr = 0) and selected state on Android (uiautomator selected=true).

### TC-022 · P3 · Score accepts scientific notation

- **Portal / route:** `/teach/grading` "Score".
- **Component:** `lib/learning/work.ts` `scoreProblem` (`Number('1e2')` = 100).
- **Description:** "1e2" passes and is saved as 100 (grade 2 on submission 3, my probe).
- **Severity (final):** P3
- **Root cause:** RC-9
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/teacher-controls/j2-marking.jsonl` (`score="1e2"`, posts 1), `evidence/teacher-controls/writes.jsonl`. (source: `specialist/04c-teacher-controls.md`)
- **Fix:** Accept only `^\d+(\.\d+)?$`.
- **Effort:** S
- **Acceptance test:** see LP-010
- **Merged:** duplicate of **LP-010**; tracked there.

### PC-001 · P0 · Paying a fee can start two mobile-money charges, and the API can take more than the invoice

- **Portal / route:** Parent (and learner) · `/fees` → "Pay INV-…" → "Send payment prompt".
- **Component:** `mobile/src/lib/finance/queries.ts:152-160` (`useCheckout` makes a
- **Description:** Two quick presses send two checkout requests with different idempotency keys, so the API records two pending payments and sends two prompts to the payer's phone. Each is checked only against the unpaid balance, so two full-balance prompts both pass, and if the parent approves both (likely when the first seems slow), bo…
- **Severity (final):** P0 (specialist: P1; changed: Was P1. It is the client half of LP-002: two prompts with two keys, then settlement over-collects. One defect chain, one grade.)
- **Root cause:** RC-9
- **Platforms:** seen on desktop web (double-click) and phone web (double tap). Native not checked; a double tap or a retap on a slow network calls the same handler.
- **Status:** Confirmed — Principal re-test: browser: double-click "Send payment prompt" -> 2 checkout POSTs, 2 distinct keys (aborted)
- **Evidence:** `evidence/parent-controls/j4-fees.jsonl` (steps "double submit…", both widths); code above. (source: `specialist/04d-parent-controls.md`)
- **Fix:** client: create the idempotency key once when the panel opens (or per amount + invoice), keep it for retries, and guard `pay()` with a ref so a second press is ignored. API: refuse a checkout whose amount exceeds the balance minus pending payments, and in `settle` refuse (or credit) any amount beyond the balance. Test b…
- **Effort:** S
- **Acceptance test:** double-click and double tap send one request; two requests with different keys for the full balance → the second gets 400 "Pay up to the invoice's balance"; a confirmation beyond the balance never makes `paid_minor > total_minor`. On web, iOS and Android.
- **Related:** LP-002, PV-001

### PC-002 · P1 · A parent can't link a child: every "add a child" button opens "Coming soon"

- **Portal / route:** Parent · `/` "Add Child via QR Code or Claim Code", `/family/settings` same + "Link a child" → `/claim-child`.
- **Component:** `features/parent/ChildrenCard.tsx:56`, `app/(app)/family/settings.tsx:18`, `app/claim-child.tsx` (renders `PreviewScreen` without sample data); `openapi/maple.yaml:681-719` (family links: list, and approve/decline for admissions staff
- **Description:** The Home card promises "Switch between your children across all Maple-powered schools or claim a profile via QR code"; Settings says "Scan the Parent Claim card from your child's school, or type its 8-character code. The school confirms the link." All three buttons lead to "Claim your child · Coming soon".
- **Severity (final):** P1
- **Root cause:** RC-1
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/parent-controls/exercise-{1440,390}.jsonl` (`/claim-child`, CS), `evidence/parent-controls/inv-claim-child-parent-1440.jpg`. (source: `specialist/04d-parent-controls.md`)
- **Fix:** add `POST /family/links/claim/` (code or QR token → pending link), build the claim form, and show the pending row in "My Children". Or hide the buttons until it exists.
- **Effort:** L
- **Acceptance test:** a parent enters a valid claim code → a pending link appears in My Children and for the school's registrar; approval makes the child appear on Home. On all four platforms.

### PC-003 · P2 · No real child switcher, and mixed-children lists don't say which child

- **Portal / route:** Parent · `/`, `/family/settings` ("Active child profile"); `/learn/library` ("Reading set for your children"); `/learn/live`; `/inbox` payment notes.
- **Component:** `features/parent/ChildrenCard.tsx:13` (`selectedId` is local state used only for the row below it); `features/learner/library/LiveLibrary.tsx:114-125` (renders `a.title` per assigned row; the API row has `student` but no name); `features/learner/live/LiveClasses.tsx` (no child on any row); `api/internal/finance/store.g…
- **Description:** Choosing Mary N. changes "Daniel Okello · Mother · Active student profile" to Mary and nothing else: results, attendance, report cards and fees still list all four; reload returns to Daniel; the tabs expose no selected state. The Library shows "AUDIT TEST library item (J7) · Worksheet · Due in 12 days · Open" four time…
- **Severity (final):** P2
- **Root cause:** RC-17
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/parent-controls/j1-3-read.jsonl`, `evidence/parent-controls/j1-home-switched-*.jpg`, `evidence/parent-controls/j7-b-library-*.jpg`, `evidence/parent-controls/api-before/library_assigned_.txt`. (source: `specialist/04d-parent-controls.md`)
- **Fix:** one family-wide selected child (context + stored per device) that filters Home, Library, Classes, Fees and Attendance, with "All children" as an option; add `student_name` to `/library/assigned/` and payment notes; expose `aria-selected`/`accessibilityState.selected`.
- **Effort:** M
- **Acceptance test:** choosing Mary N. shows only Mary's results, attendance, reports, invoices, reading and classes, survives reload; with "All children" every row names its child. On all four platforms.

### PC-004 · P2 · Phone network tab bar: hard-coded "Messages 3", "Academics" to "Coming soon", "Calendar" to Attendance

- **Portal / route:** Parent · `/network` (phone).
- **Component:** `features/portal/PortalFrame.tsx:388-395` (`PARENT_TABS`: `{ label: 'Messages', href: '/messages', badge: 3 }`, Academics → `/family/academics`, Calendar → `/family/attendance`); rendered at `:453-456`.
- **Description:** The badge reads "Messages, 3 unread" whatever the real state. After my replies the client's own rule gave 1 unread (only Mr. Mugisha's thread), and the bar still said 3. This is the crawl's "badge 3 vs 1 unread". The bar also differs from the parent's real tab bar (Family, Messages, Fees, Lessons, More: RT-012).
- **Severity (final):** P2
- **Root cause:** RC-2, RC-3
- **Platforms:** seen on phone web. Desktop uses a sidebar whose count is computed. Native not checked (same component).
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** see source report (source: `specialist/04d-parent-controls.md`)
- **Fix:** use the portal's real phone tabs on network pages (RT-012) and `useUnreadMessages()` for any Messages badge; remove the sample constant.
- **Effort:** M
- **Acceptance test:** with 1 unread conversation the phone network bar shows 1 (or no bar change at all), and every tab opens a real parent page.

### PC-005 · P2 · Family Settings has no settings: no notifications, consent, privacy, co-guardian or account controls

- **Portal / route:** Parent · `/family/settings`.
- **Component:** `app/(app)/family/settings.tsx:10-25` (`LiveFamilySettings`: "Digest and privacy switches wait for the API"); compare the design `features/parent/settings/SettingsParts.tsx` (Notifications, Privacy & permissions, Parent & Guardian Access, Account). `openapi/maple.yaml` has no parent preference, consent or guardian-invi…
- **Description:** The page contains the child switcher, two buttons to "Coming soon" (PC-002) and "Privacy Policy" to "Coming soon" (RT-003). A parent can't choose how she is notified, see or withdraw consent for what is shared about her child, invite or remove another guardian, or change her phone or password. Nothing is stored and not…
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** above; `evidence/parent-controls/x-sample.jsonl`. (source: `specialist/04d-parent-controls.md`)
- **Fix:** design the consent model first (what is shared with schools, other families, School Network), store it per child, enforce it in the API reads, then build the settings; publish the privacy policy (RT-003).
- **Effort:** L
- **Acceptance test:** a parent changes a consent choice; it persists; an API read it governs changes accordingly (tested per platform).

### PC-006 · P2 · A parent's School Network comment is published at once, unmoderated, and served to learners

- **Portal / route:** Parent · `/network` → "Comment" → "Send"; API `POST /api/v1/network/posts/{id}/comments/`.
- **Component:** `api/internal/netfeed/store.go:246-260` (`Comment`: `status := statusPublished; if isLearner(v) { status = statusPending }`); no client reads comments (`lib/network/feed-queries.ts:96` only posts).
- **Description:** My comment "AUDIT TEST parent comment (PC-J8): will the Open Day be streamed for parents abroad?" on Kampala Hill's Open Day post went live immediately (comment 3, `published`), and STUDENT and TEACHER read it through the API. Learners' comments wait for a moderator; an adult's don't. Parents can comment on any public …
- **Severity (final):** P2
- **Root cause:** RC-5
- **Platforms:** API (any client); written from desktop web.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/parent-controls/j8-network.jsonl` (steps "comment: send", "comment visible to learner?"), `evidence/parent-controls/api-after/student_post8_comments.txt`. (source: `specialist/04d-parent-controls.md`)
- **Fix:** moderate every comment from a non-staff account (or forbid parent comments), return `pending` to the author, and add a comments list that shows only published ones. Test the rule in `rules_test.go`.
- **Effort:** M
- **Acceptance test:** a parent's comment is `pending`; STUDENT can't read it until a moderator publishes it; the parent sees "waiting for a moderator".
- **Merged:** duplicate of **LP-007**; tracked there.

### PC-007 · P2 · The School Network presents the parent as a learner or a teacher, and no parent page leads there

- **Portal / route:** Parent · `/network` sidebar "Learning Hub" → `/network/learning`; header "Grace Namukasa, Parent. Switch role".
- **Component:** `lib/access/roles.ts` (guards only `/network/school`, RT-004); `features/network/NetworkFrame.tsx:84-101` (role menu: `onPress={() => setCurrent(r.label)}` only relabels); the learning space builds "My Class – S3" from the parent's `/classes/` list.
- **Description:** "Learning Hub" opens the learners' space with the header "Grace N. · S3", "A safe learning space for S3 learners…", "My Class – S3 · Kampala Hill School · Taught by Sarah N. · Go to Class", "Ask a Question", "My Badges". "Grace N." is also the name of one of her children. The "Switch Role" menu offers Learner, Parent, …
- **Severity (final):** P2
- **Root cause:** RC-3, RC-5
- **Platforms:** seen on desktop web (the phone network has no sidebar or role menu). Native not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/parent-controls/x-network-spaces.jsonl`, `evidence/parent-controls/x-roleswitch.jsonl`, `evidence/parent-controls/exercise2-1440.jsonl` ("Switch to …"). (source: `specialist/04d-parent-controls.md`)
- **Fix:** guard `/network/learning` and `/network/teaching` by role (RT-004); show the role menu only for roles in `me.memberships`; add "School Network" to the parent menu if parents are meant to use it.
- **Effort:** M
- **Acceptance test:** as PARENT, `/network/learning` and `/network/teaching` show "not part of your account" (or redirect to `/network`); the header has no role menu; the network is reachable from the parent menu.

### PC-009 · P2 · Attendance shows the wrong day for parents outside East Africa

- **Portal / route:** Parent · `/family/attendance` (Recent days); `/` (Attendance card).
- **Component:** `features/parent/LiveAttendance.tsx:42` (`new Date(m.record_date).toLocaleDateString(…)`: a `YYYY-MM-DD` string is read as UTC midnight and shown in local time); `features/learner/AttendanceSection.tsx:46` (prints the raw `record_date`).
- **Description:** Every register day shows one day early west of UTC: Sunday 8 Nov "Late" shows as "Saturday, Nov 7 · Late"; Monday 26 Oct shows as "Sunday, Oct 25". Home prints "Last: Late on 2026-11-08".
- **Severity (final):** P2
- **Root cause:** RC-11
- **Platforms:** seen on desktop web with `timezoneId: America/New_York`. Phone web and native: same code; Hermes and browsers both read date-only strings as UTC, so likely the same (not checked).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/parent-controls/j1-3-read.jsonl` (step "attendance-new-york"). (source: `specialist/04d-parent-controls.md`)
- **Fix:** format the date parts directly (split `YYYY-MM-DD`, or `new Date(y, m-1, d)`), and use the same formatter on Home. Add a unit test with a non-EAT time zone.
- **Effort:** M
- **Acceptance test:** with TZ America/New_York and Asia/Tokyo the 8 Nov record shows "Sunday, Nov 8" on Attendance and Home.

### PC-010 · P2 · A teacher's "Message the family" note can't be answered: it opens Home

- **Portal / route:** Parent · `/inbox` → "A message from Sarah N. (O-Level Mathematics)".
- **Component:** `api/internal/insights/insights.go:180` (`inbox.Note{Kind: "teacher_message", …, Link: "/"}`); no thread is created.
- **Description:** "AUDIT TEST family message (J8): Daniel was late today; please help him arrive by 8:00." arrives as a notification only. Opening it marks it read and goes to Home; it isn't in Messages, and there is no way to reply.
- **Severity (final):** P2
- **Root cause:** RC-12
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/parent-controls/j9-inbox.jsonl`, `evidence/parent-controls/exercise-*.jsonl` (`/inbox` #13–14). (source: `specialist/04d-parent-controls.md`)
- **Fix:** have "Message the family" start (or append to) a conversation about the learner and link the note to it.
- **Effort:** M
- **Acceptance test:** the note opens a thread with a reply box; the parent's reply reaches the teacher.

### PC-011 · P2 · A parent can't see what work is due or what each child has coming up

- **Portal / route:** Parent · `/` (no upcoming section), `/family/academics` ("Coming soon"), `/family/attendance` (no "Excuse an absence").
- **Component:** `app/(app)/index.tsx` parent branch (`ChildrenCard`, `ParentResultsSection`, `AttendanceSection`, `ReportsSection` only); `app/(app)/family/academics.tsx` (`PreviewScreen` without sample data).
- **Description:** The API gives the parent 5 assignments (Algebra Worksheet due 9 Nov, Science Lab Report 10 Nov, Quadratic Equations 12 Nov, two J1 copies 20 Nov) and the children's classes, but no parent screen lists homework, due dates, missing work or each child's next class. Marks appear only after grading. The design's Academics p…
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/parent-controls/api-before/assessments_assessment_.txt`, `evidence/parent-controls/inv-family_academics-parent-*.jpg`, `evidence/parent-controls/sample-_family_academics-parent-1440.jpg`. (source: `specialist/04d-parent-controls.md`)
- **Fix:** an "Upcoming" card on Home and the Academics page on the existing assignments/submissions APIs, per child (PC-003).
- **Effort:** M
- **Acceptance test:** each child's due and missing work matches `/assessments/assessment/` and `/assessments/submission/` for that child.

### PC-012 · P2 · At class time the parent gets "Join Class" into the children's live lessons

- **Portal / route:** Parent · `/learn/live` (menu "Lessons").
- **Component:** `features/learner/live/LiveClasses.tsx:45-58` (`LiveNow` → `openLink(s.meeting_link)` for any non-student), `:104` (learner copy); the live-session API returns `meeting_link` for every session of every child's class to the parent (`evidence/parent-controls/api-before/live-sessions_live-session_.txt`).
- **Description:** At 09:05 the parent sees "Live Now · Fractions and Decimals · Ms. Achieng · 45 min · Join Class", which opens the class's meeting. Those classes include other families' children. The page doesn't say which child the class is for, and says "Join your live classes".
- **Severity (final):** P2
- **Root cause:** RC-5
- **Platforms:** seen on desktop and phone web (page clock moved to 09:05). Native not checked.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/parent-controls/j7-live-library.jsonl`. (source: `specialist/04d-parent-controls.md`)
- **Fix:** for parents, omit `meeting_link` in the API and show a read-only timetable ("Daniel: Fractions and Decimals, 09:00, Ms. Achieng"); change the copy.
- **Effort:** M
- **Acceptance test:** as PARENT the live-session response has no `meeting_link` and the page has no Join button at class time.
- **Merged:** duplicate of **LP-008**; tracked there.

### PC-008 · P3 · The parent is offered a post composer that refuses only after she has written

- **Portal / route:** Parent · `/network` ("Share a learning moment…", "Create", the four media buttons, "Post").
- **Component:** `lib/network/live-feed-hook.ts:33, :57-62` (`draftFor` returns nothing for a parent → toast `NO_POST`); the composer is still drawn for the parent (`home.composer`).
- **Description:** The parent types a post in "Create a post", presses Post, and only then reads "Parents follow schools, events and updates here. Posting is for learners, teachers and schools." The API also refuses (403), which is correct.
- **Severity (final):** P3
- **Root cause:** RC-2, RC-5
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/parent-controls/j8-network.jsonl`, `evidence/parent-controls/j8-api-probes.txt`. (source: `specialist/04d-parent-controls.md`)
- **Fix:** don't build `composer`/`create` for the parent feed.
- **Effort:** S
- **Acceptance test:** as PARENT the feed has no composer or Create button on any platform.

### PC-013 · P3 · The pay panel opens away from the invoice, with a raw amount and an unhelpful message

- **Portal / route:** Parent · `/fees` → "Pay INV-000004".
- **Component:** `features/finance/FeesCards.tsx:45` (one `PayPanel` after the whole list), `:54` (`useState(String(invoice.balance_minor))`), `:61-62`.
- **Description:** The panel appears under the last (paid) invoice, 392 px below the invoice being paid on desktop; the amount is pre-filled "570000" with no separators; "abc", "1,000.50" and "-5" all get "Enter an amount up to UGX 570,000." (the problem is the format).
- **Severity (final):** P3
- **Root cause:** local (no shared cause)
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/04d-parent-controls.md`)
- **Fix:** render the panel inside the chosen invoice's row; format the default; separate messages for format and limit.
- **Effort:** S
- **Acceptance test:** the panel follows its invoice; "1,000.50" → a format message.

### PC-014 · P3 · Report cards list class titles as subjects ("Primary 1A" on an S3 learner's report)

- **Portal / route:** Parent · `/report/2`, `/report/1`.
- **Component:** `app/(app)/report/[id].tsx:64` (`title={s.class_title}`); seed data enrols Daniel (S3) in "Primary 1A" (class 5, P1).
- **Description:** Daniel's report lists "O-Level Mathematics" and "Primary 1A"; Mary's lists "Primary 6 Mathematics". "Primary 1A" is a class, not a subject, and for an S3 learner it looks like an error in his report. The arithmetic is right (the 86 is averaged in).
- **Severity (final):** P3
- **Root cause:** local (no shared cause)
- **Platforms:** seen on desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/04d-parent-controls.md`)
- **Fix:** label rows with `subject_name` (fall back to the class title only when there is none); fix the seed enrolment.
- **Effort:** S
- **Acceptance test:** each report row names a subject; no primary class on a secondary learner's report.

### SC-001 · P1 · Invoices made on the school's screens never reach the Fees & Finance page, nor do payments and bursaries on them

- **Portal / route:** School · `/admin/finance/fees` (and its CSV exports); invoices made on `/admin/finance/fees` (⋮ › Invoice a class, phone: Fee Structures › Invoice a Class) or `/fees` (Invoice a class).
- **Component:** `features/finance/FeeSheets.tsx:112` and `features/finance/FeesCards.tsx:168` send `{class, fee_items, due_date}` with
- **Description:** Every invoice the school creates from the app has `term: null`. The Fees & Finance board, its tabs, the "Recent Payments" list, the Arrears list and all six CSVs (statements, collections by grade, arrears ageing, cash book, mobile money) are built from the current term's invoices only, so they ignore these invoices and…
- **Severity (final):** P1
- **Root cause:** RC-1, RC-10
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android (same code).
- **Status:** Confirmed — Principal re-test: API: audit invoices term null; code filter inv.term === f.term; board unchanged after 2 new receipts
- **Evidence:** `evidence/school-controls/j7-finance.jsonl` (steps "AUDIT invoices after 1st", "board after 1st invoice", "board after payment"); `evidence/school-controls/j/j7-d-board-after-invoices-1440.jpg`, `evidence/school-controls/j/j7-i-board-after-payment-1440.jpg`, `evidence/school-controls/j/j7-t-institution-fees-1440.jpg` (`/fees`: 9,981,000); `evidence/school-controls/j/kampala-hill-school-daily-cash-book.csv`; `evidence/school-controls/api-after/fin-i… (source: `specialist/04e-school-controls.md`)
- **Fix:** Make `term` required in `POST /finance/invoices/generate/` (default the school's active term on the server if absent) and send the chosen term from both forms (add a term chip, defaulting to the current term). Migrate existing null-term invoices to the term covering their `created_at`. In `feesOverview`, never silently…
- **Effort:** S
- **Acceptance test:** API test: generate without `term` → invoice has the active term. UI test (`fees-overview.test.ts` + Playwright): invoice a class from the sheet, record cash, reload → board's Collected and Recent Payments include it and the cash-book CSV total equals `GET /finance/summary/` collected.
- **Related:** PV-001

### SC-002 · P1 · Billing a class twice bills every learner twice

- **Portal / route:** School · `/admin/finance/fees` (⋮ › Invoice a class), `/fees` (Invoice a class).
- **Component:** `api/internal/finance/store.go:136` (`if g.Term != nil { … OpenInvoiceForTerm … skipped++ }`) with the screens sending no term (SC-001); the sheet's text promises "the API skips learners already billed this term" (`FeeSheets.tsx` comment, toast format).
- **Description:** The duplicate check only runs when a term is sent, and it never is. Repeating "Create invoices" for the same class and fee bills each learner again; the toast reports success both times and each family gets another "New invoice" note.
- **Severity (final):** P1
- **Root cause:** RC-9
- **Platforms:** seen D (API rule; P uses the same call). Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/school-controls/j7-finance.jsonl` ("create invoices (2nd, same class and fee)", "AUDIT invoices after 2nd"); `evidence/school-controls/api-after/fin-invoices.json`; parent inbox in `evidence/school-controls/j7-finance.jsonl`. (source: `specialist/04e-school-controls.md`)
- **Fix:** Same as SC-001 (term always set), plus a uniqueness rule per (student, term, fee item) in the API so a second run skips; show "Skipped N already billed" in the toast. Optionally disable "Create invoices" while the request is pending (it already is on the sheet).
- **Effort:** M
- **Acceptance test:** API integration test: generate twice for the same class/fees/term → second returns `created 0, skipped N`. Playwright: the second run's toast says "already billed" and `GET /finance/invoices/` count is unchanged.

### SC-004 · P1 · School attendance counts marks per class, not learners: wrong totals and "registers taken"

- **Portal / route:** School · `/admin/attendance`.
- **Component:** `features/school/live/LiveAttendanceMonitor.tsx:18–21` (one `classDayMarks` per class) and `lib/school/attendance-day.ts:36` `schoolDay` (flattens every class's marks and treats any class with marks as registered); interacts with TC-005 (`api/db/queries/school.sql:114–120`, one mark per learner per day).
- **Description:** The API returns a learner's single daily mark for every class the learner belongs to. The page sums them per class: one learner marked late is counted once per class they're in, and every class containing a marked learner is shown as "register taken".
- **Severity (final):** P1
- **Root cause:** RC-9, RC-10
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Status:** Confirmed — Principal re-test: code re-read attendance-day.ts schoolDay (flatMap across classes)
- **Evidence:** `evidence/school-controls/inv-admin_attendance-school-1440.jpg`; raw marks `evidence/school-controls/api-before/att_c1…c10_2026-11-08.json` (records 55, 57–59 returned for classes 1, 2, 4; record 55 for 5, 8, 9, 10); journey 4 table. (source: `specialist/04e-school-controls.md`)
- **Fix:** Fix TC-005 first (store marks per class register, or per school-day with the register that recorded them). Then compute the school day from distinct learners (`new Set(student)`) and mark a class "taken" only when a register was saved for that class (`recorded_for_class` or a register table). Shared code, all platforms…
- **Effort:** M
- **Acceptance test:** Unit test for `schoolDay` with one learner in three classes and one register → totals 1, taken 1/3. Playwright on the seeded day: Present 3 / Late 1 / 1 of 9.
- **Related:** TC-005

### SC-003 · P2 · The fee summary never shows bursaries, so "31% collected + 60% outstanding" leaves 9.7% unexplained

- **Portal / route:** School · `/admin/finance/fees` (desktop stats), `/` (home tiles), `/fees` (school cards); API `GET /finance/summary/`.
- **Component:** `features/school/live/LiveFees.tsx:225–226` (Collected and Outstanding as % of billed, no waived tile); `features/home/HomeStats.tsx:44–58`; `api/internal/finance/store.go:538` `Summary` returns billed, collected, outstanding and pending only. `FeesOverview.waived` exists (`fees-overview.ts`) and only the phone `Collec…
- **Description:** see section 4.1: billed 9,980,000 = collected 3,060,000 +
- **Severity (final):** P2
- **Root cause:** local (no shared cause)
- **Platforms:** seen D + P (phone shows "Waived by bursaries" only inside "View Collection Details"). Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/school-controls/api-before/fin-invoices-p1.json`, `fin-bursaries__school_1.json`, `journal-school1.csv.txt`; `evidence/school-controls/inv-admin_finance_fees-school-1440.jpg`; phone sheet text in `evidence/school-controls/j10-phone.jsonl` (first run, `evidence/school-controls/j/j10-a-collection-390.jpg`). (source: `specialist/04e-school-controls.md`)
- **Fix:** Add `waived_minor` to `/finance/summary/`; add a "Bursaries" stat (amount and % of billed) to the board, the home and `/fees`, on every platform (shared components).
- **Effort:** M
- **Acceptance test:** Unit test: collected + waived + outstanding = billed in `feesOverview` and the API summary; the board shows all three for the seeded school (3,060,000 / 970,000 / 5,950,000).

### SC-005 · P2 · The head of two schools can't work on the second one in Academics, School Network, Plans or phone Fees

- **Portal / route:** School · `/admin/academics`, `/network/school`, `/plans`, `/admin/finance/fees` (phone), `/` (home).
- **Component:** `features/school/live/LiveAcademics.tsx:112` and `lib/network/live-spaces-hook.ts:76` (`leaderSchools(...)[0]`); `lib/access/access-context.tsx:154` (first staff membership); `LiveFees.tsx:301` (phone header gets only the term box); `features/home/HomeStats.tsx:38` (fees for the first school) while `useClasses()` count…
- **Description:** Rosters, Timetable, Attendance, Report cards and the Ledger have a school picker, and desktop Fees has a "Campus" box. Academics, the school's network space, the plan page and the phone Fees page silently use the first school. "Switch school" lists School Mode / Teacher Mode / Add Another Account / Sign out, no schools…
- **Severity (final):** P2
- **Root cause:** RC-3
- **Platforms:** seen D (Academics, network, plans, home) and P (Fees, Academics, network, plans). Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/j/j6-b-picker-1440.jpg`; `evidence/school-controls/inv-admin_finance_fees-school-390.jpg`; `evidence/school-controls/inventory.json` (`390 /admin/finance/fees` has no "Campus" control); `evidence/school-controls/inv-home-school-1440.jpg`. (source: `specialist/04e-school-controls.md`)
- **Fix:** One "current school" in the shell header (persisted per account), used by every school page and the home figures; remove per-page `[0]`. The header control is shared, so desktop, phone, PWA and native get it together.
- **Effort:** M
- **Acceptance test:** Playwright as a two-school head: switch to Lakeview in the header → Academics shows Lakeview's terms/classes, network space is Lakeview's, phone Fees shows Lakeview's figures, plan names Lakeview.

### SC-006 · P2 · A teacher can be double-booked across the head's two schools

- **Portal / route:** School · `/admin/timetable`.
- **Component:** `api/db/queries/timetable.sql:53–66` `SlotClashes` filters `s.term_id = term_id`; each school has its own term, so lessons in another school are never compared.
- **Description:** Inside one school a teacher clash is refused with a clear reason. The same teacher at the same hour in the other school is accepted.
- **Severity (final):** P2
- **Root cause:** RC-9
- **Platforms:** seen D (API rule; P uses the same call). Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/j3-timetable.jsonl` ("Lakeview: Sarah N. Form 3 Sat 07:00 …"); `evidence/school-controls/j/j3-e-lakeview-added-1440.jpg`. (source: `specialist/04e-school-controls.md`)
- **Fix:** For the teacher (and only the teacher) compare overlapping dates across all active slots whose term dates overlap, regardless of school; name the other school in the message.
- **Effort:** M
- **Acceptance test:** API test: slot for teacher T at school A; slot for T at school B, overlapping term dates and time → 409 naming school A.

### SC-007 · P2 · Suspending a member shows "… has access again."

- **Portal / route:** School · `/admin/rosters` › Suspend.
- **Component:** `features/school/live/LiveRosters.tsx:27` reads `u.status` from the PATCH reply; `api/internal/institutions/handler.go:300` replies `{"id": m.ID}` only.
- **Description:** The screen builds its message from the API reply, which lacks the new status, so every suspension is announced as a reactivation.
- **Severity (final):** P2
- **Root cause:** RC-2
- **Platforms:** seen D. Not checked: P (same component), PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/j2-rosters.jsonl` (steps "suspend", "API membership 20", "after reload"); `evidence/school-controls/j/j2-e-suspended-1440.jpg`. (source: `specialist/04e-school-controls.md`)
- **Fix:** Return the full membership from the PATCH (as the OpenAPI type `SchoolMember` says) and/or build the message from the requested status.
- **Effort:** M
- **Acceptance test:** Component test with a reply of `{id}` and with a full member: suspend → "can no longer sign in"; reactivate → "has access again". API contract test: PATCH returns `status`.

### SC-008 · P2 · Two fee pages with different forms, date formats and totals; billing a class hides behind "Options for row N"; the phone board can't record a payment

- **Portal / route:** School · `/fees` (menu "Fees", home "School fees") and `/admin/finance/fees` (Fees & Finance).
- **Component:** `app/(app)/fees.tsx` + `features/finance/FeesCards.tsx` (forms, "Due date (YYYY-MM-DD, optional)"); `features/school/live/LiveFees.tsx` + `features/finance/FeeSheets.tsx` ("Due day (DD/MM/YYYY, optional)"); desktop billing only via `onMenu` in `FeesBoard.tsx:218` (⋮ labelled "Options for row N"); the phone menu (`LiveF…
- **Description:** The school has two fee pages. `/fees` shows the API summary (Billed 9,981,000; Outstanding 5,950,500 after my writes) and its own add/invoice/payment forms with ISO dates; Fees & Finance shows 9,980,000 / 5,950,000 with sheets that take DD/MM/YYYY. On desktop Fees & Finance the only way to invoice a class is the ⋮ at t…
- **Severity (final):** P2
- **Root cause:** RC-6
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/j/j7-t-institution-fees-1440.jpg` vs `evidence/school-controls/j/j7-i-board-after-payment-1440.jpg`; `evidence/school-controls/inventory.json` (`1440 /fees`, `1440 /admin/finance/fees`, `390 /admin/finance/fees`); `evidence/school-controls/j7-finance.jsonl` ("structure rows with ⋮"). (source: `specialist/04e-school-controls.md`)
- **Fix:** Keep one page (Fees & Finance) with the summary from the API; give "Invoice a class" and "Record payment" their own buttons on desktop and phone; name the row menu "Invoice a class with {fee}"; one date format (the app's DD/MM/YYYY with a date picker on native). Remove the duplicate forms from `/fees` (keep the family …
- **Effort:** M
- **Acceptance test:** Playwright at 1440 and 390: "Invoice a class" and "Record payment" visible by name on Fees & Finance; `/fees` for a school redirects there; the board's totals equal `GET /finance/summary/`.

### SC-009 · P2 · Three different desktop menus inside the school portal; the design-frame menus lead to "Coming soon" or the wrong page

- **Portal / route:** School · `/admin/academics` and `/admin/finance/fees` (design frames with their own sidebars) vs every other page (shell sidebar).
- **Component:** `features/school/kit/AdminKit.tsx` `AdminDesk` sidebar (Fees) and the Academics design frame, versus `components/shell` `navFor('school')`.
- **Description:** On desktop, the shell menu (Dashboard, Set-up, Fees, Lessons, Library, Messages, Curriculum, Rosters, Timetable, Attendance, Report cards, Academic year, Student ledger) is replaced on Academics by "Dashboard, Students, Teachers, Classes, Academics, Attendance, Fees & Billing, Reports, Communication, Settings" and on F…
- **Severity (final):** P2
- **Root cause:** RC-3
- **Platforms:** seen D. The phone equivalent (tab bars change per page) is RT-012. Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/exercise-1440.jsonl` (`/admin/academics#3–11`, `/admin/finance/fees#6–22`); `evidence/school-controls/inv-admin_academics-school-1440.jpg`, `evidence/school-controls/inv-admin_finance_fees-school-1440.jpg`, `evidence/school-controls/inv-home-school-1440.jpg`. (source: `specialist/04e-school-controls.md`)
- **Fix:** Render designed pages inside the shell (no own sidebar), or feed the frames `navFor(role)` filtered by served pages. Shared code, all platforms.
- **Effort:** L
- **Acceptance test:** Playwright: the set of left-menu labels is identical on every school page at 1440, and no entry leads to "Coming soon".

### SC-010 · P2 · The school can't post on the School Network, and isn't told why

- **Portal / route:** School · `/network/school` (Create Post, Publish Event, Add Job (Vacancy), School Profile) → `/network` composer.
- **Component:** `lib/network/live-feed.ts:95` (`as_school: leads[0]`, scope public); `api/internal/netfeed/rules.go:80–85` `CanPost` (school must be verified and published: `db/queries/netfeed.sql:26–27`); `db/queries/network.sql:2–16` (directory lists only verified + published schools).
- **Description:** "Create Post", "Publish Event" and "Add Job" all leave the school space for the general feed. Posting there as the school returns 403 with a generic message. Neither Kampala Hill (1) nor Lakeview (2) has a verified, published network profile: the directory lists six schools, and its "Lakeview International School" is a…
- **Severity (final):** P2
- **Root cause:** RC-5
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/j8-network.jsonl`; `evidence/school-controls/j/j8-a-composer-1440.jpg`, `evidence/school-controls/j/j8-e-after-post-1440.jpg`; `evidence/school-controls/api-before/network_schools.json`. (source: `specialist/04e-school-controls.md`)
- **Fix:** Show the school's verification status in its network space; disable the composer with "Apply for verification" (a real request) until verified; keep the composer inside the school space; hide Follow/Report/Apply on the school's own posts. Seed data: give Kampala Hill a profile or stop seeding posts "as" unverified scho…
- **Effort:** M
- **Acceptance test:** Playwright as an unverified school: the composer is replaced by the verification notice; as a verified school: a post appears in the school feed with `school.id` = the head's school.

### SC-011 · P2 · Set-up and Rosters manage almost nothing beyond invitations

- **Portal / route:** School · `/admin/onboarding`, `/admin/rosters`.
- **Component:** `features/school/LiveSetup.tsx` (steps: read-only school list, static curriculum banner, `InvitePeopleCard`, `FamilyLinksCard`; `finish` toasts "Set-up saved" with no request); `features/school/live/LiveRosters.tsx` (enrol only).
- **Description:** The set-up wizard can't change the school's name, logo, colours, level, contacts, terms, classes, subjects or fees; "Finish" says "Set-up saved." without saving anything. Rosters can invite (works) and add a learner to a class (works) but can't move or remove a learner from a class, import a spreadsheet (the route is d…
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/j1-setup.jsonl`, `evidence/school-controls/j/j1-a-step1-1440.jpg`, `evidence/school-controls/j/j1-c-step4-1440.jpg`; `evidence/school-controls/j2-rosters.jsonl`; `app/(app)/admin/rosters.tsx:5` comment. (source: `specialist/04e-school-controls.md`)
- **Fix:** Add an editable school profile step (name, logo, colours, level, contacts) and a "Terms" step; in Rosters add "Move to class / Remove from class", bulk CSV import with a preview, and invitation resend/withdraw; change "Finish" to "Done" with no "saved" claim.
- **Effort:** L
- **Acceptance test:** Playwright: change the school colour in Set-up → `GET /institutions/1/` shows it; remove Daniel from the AUDIT class → roster no longer lists him.

### SC-013 · P2 · Publishing report cards doesn't notify families; the one-learner publish has no confirmation or feedback

- **Portal / route:** School · `/admin/report-cards` (Publish N drafts), `/report/{id}` (Save remarks, Publish to the family).
- **Component:** `api/internal/reports/handler.go:297–337` `updateReport` and `store.go:273` (no `inbox.NotifyFamily`, unlike finance); `app/(app)/report/[id].tsx` (Save remarks / Publish with no confirmation and no success message).
- **Description:** Report cards are published without telling the family, and the per-learner publish has no safety step or feedback.
- **Severity (final):** P2
- **Root cause:** RC-17
- **Platforms:** seen D. Not checked: P (same screens), PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/j5-reports.jsonl`; `evidence/school-controls/j/j5-e-report6-published-1440.jpg`, `evidence/school-controls/j/j5-g-parent-report6-1440.jpg`; `evidence/school-controls/api-after/parent-inbox.json` (19 notes after all my writes: invoice 6, payment 5, message 3, fee_reminder 2, teacher_message 2, bursary 1 — (source: `specialist/04e-school-controls.md`)
- **Fix:** Notify the family on publish (and on any withdrawal, which should be an explicit, logged "withdraw" action, not a silent PATCH); confirm the single-learner publish like the class one; show "Remarks saved".
- **Effort:** M
- **Acceptance test:** API test: publish → one inbox note per linked parent and the learner; Playwright: "Publish to the family" asks to confirm and then shows "Published".

### SC-014 · P2 · Academics figures: grade "Students" counts class places, "Subjects 48" is the national list, "Add Academic Year" makes a term

- **Portal / route:** School · `/admin/academics`.
- **Component:** `lib/school/academics-live.ts:111` (sums each class's roster length per level); `subjectRows`/`matrixCount` read the national programme; `features/school/academics/academicsShape.ts:223` maps "Add Academic Year" to the term sheet.
- **Description:** see journey 6: P1 "15" is 15 enrolments of 12 learners; S2 "8" is 8 enrolments of 4; the column sums to 27 in a 15-learner school. "48 Subjects" and the subject matrix are Uganda's curriculum, not subjects the school offers. "Add Academic Year" / "New Academic Year" open "Create Term".
- **Severity (final):** P2
- **Root cause:** local (no shared cause)
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/inv-admin_academics-school-1440.jpg`; rosters `evidence/school-controls/api-before/roster_{1..10}.json`; `evidence/school-controls/j6-academics.jsonl`. (source: `specialist/04e-school-controls.md`)
- **Fix:** Count distinct learners per level; label subjects "National curriculum subjects" until schools choose theirs; rename "Add Academic Year" or add a real year record.
- **Effort:** M
- **Acceptance test:** Unit test for `academicsData` with one learner in two P1 classes → P1 shows 1.

### SC-015 · P2 · The head can't write to anyone

- **Portal / route:** School · `/messages`, `/messages/new`, `/network/school` (Invite Partner).
- **Component:** `/messages/new` "Start from a learner …" with no learner list for a leader; no broadcast/announcement endpoint; Messages folders (TC-011).
- **Description:** The head reads every teacher–family conversation (read-only, honestly labelled) but can't start a conversation with a parent, a teacher, a class's families or the whole school. "New conversation" says to start from a learner and offers none; "Invite Partner" opens this same dead end. This extends TC-013 (teacher) to th…
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/j9-messages.jsonl`; `evidence/school-controls/j/j9-b-thread5-1440.jpg`, `evidence/school-controls/j/j9-c-new-1440.jpg`. (source: `specialist/04e-school-controls.md`)
- **Fix:** For leaders: a contact picker (staff, a learner's family, a class's families) and an "Announcement" to a class, level or the school, delivered to inboxes; allow the head to join an existing thread when needed.
- **Effort:** M
- **Acceptance test:** As INSTITUTION send an announcement to Kampala Hill families → each parent's inbox has it.

### SC-012 · P3 · Records can't be corrected: lessons, terms, rooms, classes, fee items, bursaries

- **Portal / route:** School · `/admin/timetable`, `/admin/academics`, `/admin/finance/fees`.
- **Component:** Academics row menus drawn disabled (`LiveAcademics.tsx` `isAvailable`); timetable offers only "Remove"; no edit for terms/rooms/fee items/bursaries anywhere.
- **Description:** A typo in a term's dates, a room's seats, a fee's amount or a bursary's percent can't be fixed; a lesson can only be removed and re-added; every "Options for …" in Academics is greyed out.
- **Severity (final):** P3
- **Root cause:** RC-1
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/exercise-1440.jsonl` `/admin/academics#26–34` (disabled), `evidence/school-controls/keyboard.jsonl` (8 greyed-out controls not reachable), timetable inventory. (source: `specialist/04e-school-controls.md`)
- **Fix:** Edit sheets for term, room, lesson, stream, fee item and bursary, with the API refusing changes that would rewrite issued invoices (create a new fee version instead).
- **Effort:** S
- **Acceptance test:** Edit a room's seats → API shows the new value; editing a fee already invoiced is refused with an explanation.

### SC-016 · P3 · Ledger statement calls a cancelled invoice "paid", shows raw method codes, and cancelling doesn't tell the family

- **Portal / route:** School · `/admin/finance/ledger` (learner statement, Cancel invoice).
- **Component:** `features/school/live/LiveLedger.tsx` statement row (`debit_minor > 0 ? "billed" : "paid"`); the memo "Fee payment (mtn_momo)" is written by `api/internal/finance/store.go` `settle` (`"Fee payment (" + p.Method + ")"`); `store.go:262` `VoidInvoice` sends no family note.
- **Description:** The learner statement mislabels cancellations as payments and shows raw method codes, and the family is never told a bill was cancelled.
- **Severity (final):** P3
- **Root cause:** RC-9
- **Platforms:** seen D. Not checked: P (same component), PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/j/j7-g-after-void-1440.jpg`; `evidence/school-controls/j7-finance.jsonl` ("after void"); parent inbox in `evidence/school-controls/j7-finance.jsonl`. (source: `specialist/04e-school-controls.md`)
- **Fix:** Label credit lines by journal kind (payment / bursary / cancellation); map method codes with `paymentMethodLabel`; notify the family on cancellation.
- **Effort:** S
- **Acceptance test:** Component test: a `void` line renders "reversed"; API test: void → a family note.

### SC-017 · P3 · Fees pickers look like drop-downs but step to the next value on each tap

- **Portal / route:** School · `/admin/finance/fees` (Academic Year, Term, Campus, Filter, Grade Level).
- **Component:** `features/school/kit/AdminKit.tsx:101–131` `SelectBox` (`onPress={next}` with a chevron-down icon).
- **Description:** Each box shows a ▾ but a tap silently moves to the next option (e.g. Campus: Kampala Hill → Lakeview → Kampala Hill); with one term, Year and Term do nothing. With many schools or terms the user must cycle blindly; screen readers hear "Tap to change".
- **Severity (final):** P3
- **Root cause:** RC-2, RC-6
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/school-controls/exercise-1440.jsonl` `/admin/finance/fees#23–25, 32–33, 40`; `evidence/school-controls/j7-finance.jsonl` ("campus picker", "after one tap"). (source: `specialist/04e-school-controls.md`)
- **Fix:** A real menu/sheet listing the options (native: action sheet), with the selected value announced.
- **Effort:** S
- **Acceptance test:** Tapping "Campus" opens a list naming both schools; choosing one updates the board.

## Found during the fixes (after the audit)

These were found while fixing, not by the audit, and are not in the audit's totals. They are planned like any other defect and re-tested at the phase's independent re-check.

### SC-018 · P2 · On a phone, the school fees board has no way to record a cash or bank payment

- **Portal / route:** School · `/admin/finance/fees` below the wide breakpoint.
- **Component:** `features/school/live/LiveFees.tsx:244–251` (desktop quick actions include "Record Manual Payment") and `:300–312` (the phone menu doesn't). `RecordPaymentSheet` is opened only from `LiveFees`.
- **Description:** The bursar's main action exists only in the desktop layout. On a phone the menu offers Fee Structures, Scholarships, Installments, Payment Records (the ledger, read-only), Reminders and Reports, but no way to record money received.
- **Severity (final):** P2
- **Root cause:** RC-1, RC-8 (two layouts per width, each with its own list of actions)
- **Platforms:** phone width on web, PWA, iOS and Android (same component).
- **Status:** Found 2026-11-09 by the T-01 agent on the real build; confirmed in code by the lead. Not yet re-tested in a browser.
- **Fix:** One list of actions for both layouts, with "Record a payment" on the phone menu. Long term, one layout with breakpoints (T-24).
- **Planned in:** T-01, phase 0b (owner's decision, 2026-11-09).
- **Effort:** S
- **Acceptance test:** At 390 px, the bursar opens "Record a payment" from `/admin/finance/fees` and records one payment; the ledger shows it.

### PC-015 · P3 · The parent's "More children" chevron only shows a toast

- **Portal / route:** Parent · portal header child card.
- **Component:** `features/portal/PortalFrame.tsx:375` (`onPress={() => toast('Swipe to see all your children, or add one from Settings.')}`).
- **Description:** A control that looks like it opens the list of children only tells the parent to swipe. "Add one from Settings" points at a flow that doesn't exist (PC-002).
- **Severity (final):** P3
- **Root cause:** RC-2
- **Platforms:** all (shared component).
- **Status:** Found 2026-11-09 by the widened toast guard (`lib/design-system/design-system.test.ts`, KNOWN list); confirmed in code.
- **Fix:** Open the child switcher, or remove the chevron until it can (T-07).
- **Effort:** S
- **Acceptance test:** The toast guard's KNOWN list no longer has `PortalFrame.tsx`; pressing the chevron opens the children list or there is no chevron.
