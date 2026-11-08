# 12 · Implementation backlog

Developer-ready tasks, ordered so that shared fixes come first. Defect IDs refer to `09-defect-register.md`. File paths come from the specialist reports. Effort is for one experienced engineer: S ≤ 1 day, M ≤ 1 week, L 1–3 weeks, XL > 3 weeks.

**Specialist types:**
- **API** = Go backend;
- **FE** = React Native / Expo front end;
- **FS** = full stack;
- **DS** = design-system engineer;
- **QA** = test automation;
- **Ops** = build and hosting;
- **Product** = Edwin's decision needed first.

**Rules for every task:**
1. **Write the failing test first.**
2. **Run it against the real build** (`localhost:8098` on the design API) or the Go suite.
3. **Commit small.**
4. **Have someone other than the implementer re-test** before closing (`14` §4).

## 0. Order of work and parallel lanes

| Lane | Tasks | Can run in parallel with | Conflict risk |
|---|---|---|---|
| L1 Money (API + FE) | T-01, T-02, T-36 | L2, L3, L4 | Low: `api/internal/finance`, `lib/finance` |
| L2 Safeguarding (API) | T-03, T-04, T-11, T-14, T-26, T-27, T-30b | L1, L3, L4 | Medium: `institutions`, `signup`, `identity` and `openclasses` touch shared auth; sequence T-30b last |
| L3 Honesty and content (FE) | T-05, T-06, T-07, T-08, T-09, T-10 | L1, L2, L4 | Medium: T-06 and T-15 both touch menus. Do T-06 as link removal only; T-15 then replaces it |
| L4 Delivery (FE + Ops) | T-12, T-13, T-25, T-29 | L1, L2, L3 | Low |
| L5 Foundations (DS + FE) | T-15 → T-16 → T-17; T-18 → T-19 → T-20 → T-21; T-22, T-23, T-24 | after A; T-18–T-21 in parallel with T-15–T-17 | **High**: `AppShell.tsx`, `components/ui`. One owner per file set |
| L6 Gates (QA) | T-15a, T-28, T-28a, T-28b | from day 1 | Low: tests and CI only |
| L7 Correctness (API + FE) | T-31 – T-35 | after T-01 / T-02; in parallel with L5 | Medium: school data migrations |
| L8 Migration (FE) | T-37 – T-42 | after L5 | High per portal: one portal per engineer |
| L9 Product builds | T-43 – T-50 | after Edwin's decisions (`15`) and L5 | Medium |

**Regression risks to watch:**
- **Money migrations (T-02, T-34, T-36):** back up the database; reconcile the trial balance before and after.
- **The shell rewrite (T-16):** every route's frame changes. Take visual snapshots per route before starting.
- **Removing scaling (T-23):** layouts change on every scaled page. Take a Playwright screenshot diff per route at 390 and 1440, and native screenshots.
- **Default-deny guard (T-15):** a missing manifest entry hides a real page. The crawl must assert every served route opens for its owner.
- **Lint in error mode (T-22):** turn it on per directory as each portal migrates, not globally.

---

## Category A: immediate corrections (phase 0)

### T-01 · Submit-once mutation primitive with an intent key
- **Defects:** PV-001, PC-001, TC-002, SC-002 (client half), DS-011.
- **User impact:** a double-click no longer records money twice or sends duplicate assignments, messages or invoices.
- **Priority:** P0. **Depends on:** none. **Type:** FE. **Effort:** M.
- **Routes:** `/admin/finance/fees`, `/fees`, `/new-assignment`, `/messages*`, `/learners/[id]`, `/learn/live` (teacher), `/admin/rosters`, `/admin/timetable`.
- **Files:**
  - new `lib/api/use-submit.ts`;
  - `lib/finance/queries.ts:150–172` (`useCheckout`, `useRecordPayment`);
  - the `useLearning`, `useMessages`, `useLessons` mutation files;
  - `components/ui` `Button`.
- **Approach:**
  - `useSubmit(intentId)` creates one `Idempotency-Key` when the form or sheet opens and reuses it on retry.
  - A synchronous `useRef` lock rejects a second call while one is in flight.
  - `Button` awaits `onPress` and shows "Saving…".
  - Replace the per-call `newIdempotencyKey()` everywhere. Copy the correct pattern from `lib/classes-hub/live.tsx:109`.
- **Tests:**
  - hook unit test (two calls → one request, same key on retry);
  - Playwright double-click and triple-tap at 1440 and 390 on every write form, asserting one record via the API (port `principal/school3.mjs`).
- **Done when:** 0 duplicates in the double-submit suite on web; the same check on iOS and Android by tapping fast in the simulator and emulator.

### T-02 · Server money guards and settlement re-check
- **Defects:** LP-001, LP-002, PC-001 (server), DS-011.
- **User impact:** the ledger can't take more than an invoice owes.
- **Priority:** P0. **Depends on:** none. **Type:** API. **Effort:** M.
- **Files:**
  - `api/internal/finance/handler.go:384` (`recordPayment`) and `:432` (`checkout`);
  - `store.go:300` (`RecordPayment`), `:354` (`Confirm`), `:382` (`settle`);
  - new migration with `CHECK (paid_minor + credited_minor <= total_minor)` or an equivalent trigger.
- **Approach:**
  - Under `LockSchoolLedger`, compute remaining = total − paid − credited − pending.
  - Refuse `amount > remaining` at record and checkout.
  - In `settle`, re-check and fail the payment (with an alert) if it would over-settle.
  - Reconcile existing negative balances before adding the constraint (design database: rebuild).
- **Tests:**
  - Go: cash above balance → 400;
  - two checkouts of the full balance → second refused (or its settlement fails);
  - property test: Σ successful payments ≤ total − credited for random sequences.
- **Done when:** Agent 7's `fin-overpay` and `fin-checkout` probes and my LP-001 probe return 400; the trial balance has no negative receivable.

### T-03 · Gate live-room links
- **Defects:** LP-008, PC-012.
- **User impact:** strangers can't get a children's class link.
- **Priority:** P0. **Depends on:** Edwin's decision on parents observing (`15`) for the parent half only. **Type:** API. **Effort:** M.
- **Files:**
  - `api/internal/openclasses/openclasses.go:117` (`Join`) and `:220` (`join`);
  - the `livesessions` list and detail serialisers;
  - `lib/classes-hub/*`.
- **Approach:**
  - `join` requires a learner role at the class's level (and enrolment or save where intended) or verified staff.
  - Remove `meeting_link` from list responses.
  - Add `POST /live-sessions/{id}/join/` that issues the link per person in a window around the start time, and logs it.
- **Tests:**
  - Go table: self-registered teacher / school / parent / learner of another level → 403;
  - enrolled learner → 200;
  - list responses contain no `meeting_link`.
- **Done when:** the table test passes and Agent 7's `open-join` probe is refused.

### T-04 · Membership needs the invitee's consent
- **Defects:** LP-004.
- **Priority:** P0. **Depends on:** none. **Type:** API. **Effort:** M.
- **Files:**
  - `api/internal/institutions/handler.go` (`updateMembership` ≈249–273, `accept` ≈276, `invite`/`bulk_invite`);
  - `store.go AddMembership`.
- **Approach:**
  - For an existing account, a leader can't set `active`; only the invitee's `accept` does. For a learner under 18, the guardian accepts (after T-14 / T-44).
  - Inviting requires a verified institution (T-11).
  - Notify the invitee in the app.
- **Tests:** Go: leader PATCH to active → 403; invitee accept → active; unverified institution invite → 403.
- **Done when:** Agent 7's `consent` probe is refused.

### T-05 · Publish Terms and Privacy; legal line in tools
- **Defects:** RT-003, SP-001 (part).
- **Priority:** P1 (release blocker). **Depends on:** Edwin provides the legal text. **Type:** FE + Product. **Effort:** S (engineering).
- **Files:** `app/terms.tsx`, `app/privacy.tsx` (currently `InfoPage` from fixtures), `features/public/info/InfoPage.tsx`.
- **Approach:** static content modules outside `mock/`, rendered on all four platforms; linked from sign-up and the legal line.
- **Tests:** the crawl asserts `/terms` and `/privacy` show the documents, signed in and out.
- **Done when:** the crawl passes on web; both pages are seen on iOS and Android.

### T-06 · Stop serving and linking placeholders
- **Defects:** RT-002 (exposure), RT-007, RT-008, RT-014, RT-018, SP-001, SP-013, VD-011, VD-012, V1-001 (links), FP-008 (part).
- **User impact:** no dead ends.
- **Priority:** P1. **Depends on:** none (replaced later by T-15). **Type:** FE. **Effort:** M.
- **Files:**
  - `features/preview/PreviewScreen.tsx`;
  - `features/command/kit/CommandRoute.tsx`, `features/school/kit/AdminRoute.tsx`;
  - `features/public/SiteFooter.tsx`, `HomeNav.tsx`;
  - the School Network rails (`lib/network/frames.ts`);
  - `app/design-system.tsx`.
- **Approach:**
  - In real builds, routes without a real page render `NotFound` (HTTP 404 on the web) and are removed from footers, rails, the header and in-page buttons.
  - `/design-system` only when `__DEV__`.
  - Bad ids render `NotFound`.
- **Tests:** link pass (`links.mjs`) on the real build: 0 destinations show "Coming soon" or the role notice.
- **Done when:** 0 dead ends in the link pass at 1440 and 390.

### T-07 · Delete fake success, hard-coded indicators and invented figures
- **Defects:**
  - LC-001, LC-002, LC-003, LC-006, LC-019;
  - PC-004;
  - SC-007 (fix the toast text);
  - SP-006 (+VD-003), SP-008 (label), SP-010, SP-011;
  - TC-014, TC-015;
  - VD-008 (provider marks).
- **Priority:** P1. **Depends on:** none. **Type:** FE. **Effort:** M.
- **Files:**
  - `features/learner/schools/SchoolPanels.tsx:150,182`;
  - `features/access/pricing-parts.tsx:75–77`; `lib/access/access-context.tsx:84–89`;
  - `components/shell/LearnerChrome.tsx:103–111`;
  - `features/portal/PortalFrame.tsx:392`;
  - `features/auth/SignInPanel.tsx:21–23,53`, `SignUpPanel.tsx`, `SignUpCard.tsx:36,133`, `SignInCard.tsx`;
  - `features/public/curriculums/content.ts:27–44`;
  - `app/forgot-password.tsx:16–18`, `activate.tsx`.
- **Approach:**
  - Remove or hide controls that can't act; wire the bell to `/inbox/summary/`.
  - Show only email + password sign-in.
  - Show recovery success only on a 200, and reset `busy` in `finally`.
  - Remove statistics and testimonials; list only UNEB.
- **Tests:**
  - widen `design-system.test.ts`'s toast guard to every file a real build ships, and to any handler whose body only calls `toast`;
  - a content lint for "(Sample", literal statistics and "magic link";
  - Playwright failure simulation on recovery forms (port `jb-failures`).
- **Done when:** 0 toast-only handlers reachable from real routes; the guard fails if one is added.

### T-08 · Remove the website footer from tools; stop layout shift
- **Defects:** VD-004, RT-007, FP-006.
- **Priority:** P2. **Depends on:** none. **Type:** FE. **Effort:** S.
- **Files:** `components/shell/PageScroll.tsx`, `features/public/SiteFooter.tsx`, `TrialStrip.tsx`.
- **Approach:** the full footer in `PublicShell` only; a one-line legal footer in tools; reserve the trial strip's height before `/access/` answers.
- **Tests:** "Stay in the Loop" absent on signed-in routes; CLS ≤ 0.1 on teacher `/`, parent `/`, `/admin/attendance` (Agent 8's script).
- **Done when:** both assertions pass.

### T-09 · Library crash on phones
- **Defects:** RT-001; check U-4 (`ShelfParts.tsx:201–213`).
- **Priority:** P1. **Type:** FE. **Effort:** S.
- **Files:** `app/(app)/learn/library/index.tsx:157–161`, `features/learner/library/ShelfParts.tsx`.
- **Approach:** guard `hub.continue[0]` and `hub.completed[0]`; empty-state lines like desktop.
- **Tests:** a render test of the library view at phone width with an empty hub (first use of T-28a); a Playwright run at 390.
- **Done when:** no crash on web 390, iOS or Android with an empty reading history.

### T-10 · `/curriculums` collapses on phones
- **Defects:** AX-001.
- **Priority:** P1. **Type:** FE. **Effort:** S.
- **Files:** `features/public/curriculums/CurriculumsPage.tsx:45–48,79`.
- **Approach:** `width: '100%', maxWidth: COLUMN` instead of `Math.min(width, COLUMN)`.
- **Tests:** fresh load at 320/360/375/390: no text element narrower than 30 px and taller than 150 px (Agent 9's `manual8.mjs`).
- **Done when:** the test passes, and the page is readable in real iOS Safari.

### T-11 · Verification state for teachers and institutions
- **Defects:** SP-004, LP-004 (part).
- **Priority:** P0/P1. **Depends on:** Edwin's verification policy (`15`). **Type:** API. **Effort:** M.
- **Files:**
  - `api/internal/signup/handler.go:31` (`selfServiceRoles`);
  - `netfeed/rules.go:74` (`IsTeacher`), `:81–97` (`CanPost`);
  - `institutions/handler.go:123–128` (create school);
  - a new migration (`verified_at`, `verified_by` on users and institutions).
- **Approach:** self-registered teachers and schools start unverified. `IsTeacher`, `CanPost`, `createSchool`, `invite` and open-class `join` require verification. The screen tells them they are pending.
- **Tests:** Go per power: unverified → 403; verified → 200.
- **Done when:** Agent 6's self-registered post and school-creation steps are refused.

### T-12 · Fonts
- **Defects:** FP-007.
- **Priority:** P1. **Type:** FE/Ops. **Effort:** S.
- **Files:** `lib/fonts/inter.ts`, `app/+html.tsx`.
- **Approach:** a WOFF2 Latin subset of 400/500/600/700 with `font-display: swap`; no TTF preloads on the web.
- **Tests:** a Playwright check that no `.ttf` is requested on the web; total font bytes ≤ 150 KB.
- **Done when:** phone FCP on signed-in routes drops by ≥ 6 s in Agent 8's cold-load script.

### T-13 · Hosting
- **Defects:** FP-001 (part).
- **Priority:** P1. **Depends on:** a choice of host. **Type:** Ops. **Effort:** S–M.
- **Approach:** brotli or gzip; HTTP/2; `Cache-Control: public, max-age=31536000, immutable` on hashed chunks.
- **Tests:** a curl header check in CI.
- **Done when:** the headers are present and raw JS per page transfers ≤ 650 KB.

### T-14 · Under-18 hold
- **Defects:** SP-003.
- **Priority:** P0. **Depends on:** Edwin's decision (`15` §2). **Type:** FS. **Effort:** L.
- **Files:** `features/auth/SignUpCard.tsx:95–96`, `lib/auth/signup.ts:83–91`, `api/internal/signup/handler.go:64–70`, a new migration (`date_of_birth`, `guardian_status`).
- **Approach:**
  - Send and store the date of birth.
  - Under 18 → `guardian_pending`, limited to read-only learning; the guardian flow arrives in T-44.
  - **Interim option** if Edwin prefers: disable learner self-sign-up for under-18s (schools invite them) and remove the false promise.
- **Tests:** a Go contract test that the register body carries the date of birth; a 14-year-old's account is limited; Playwright on sign-up.
- **Done when:** Agent 6's B1 journey shows a stored age and a limited account.

---

## Category B: shared components and architecture (phase 1)

### T-15 · Route manifest
- **Defects:** RT-004, RT-012, PC-004, SC-009 (menus), AX-003, DS-005, VD-017.
- **Priority:** P1. **Depends on:** T-06. **Type:** FE. **Effort:** L.
- **Files:** new `lib/routes.ts`; replaces `lib/navigation.ts navFor`, `lib/access/roles.ts`, `TabBar.tsx`, `PortalFrame.tsx schoolTabs()`, `TeacherTabBar.tsx`, the menus in `AdminKit.tsx:21–38`, `academicsShape.ts`, `BooksFrame.tsx:13–41`, `CommandFrame.tsx`.
- **Approach:** entries `{path, portals, title, icon, menu, phoneTab, served}`. Generate menus, tab bars, More sheets, the default-deny guard, `document.title` and the not-served 404.
- **Tests:**
  - a unit test that every route file has an entry;
  - the crawl asserts every served route opens for its owner and shows the role notice for every other role;
  - phone tabs identical on every page of a portal.
- **Done when:** the crawl's access section shows the notice for all 6 RT-004 routes, and tab sets never change within a portal.

### T-15a · Commit the work; CI on every branch
- **Defects:** DS-018.
- **Priority:** P1. **Depends on:** none. **Type:** QA/Ops. **Effort:** M.
- **Approach:** split the ~27,000-line change set into reviewable commits (migrations 00011–00019 each with its package); `ci.yml` on `pull_request` and `push` for all branches.
- **Done when:** CI is green on the branch.

### T-16 · `PortalShell`
- **Defects:** VD-001, VD-014, FP-005, AX-004, XP-001, XP-002, SC-005 (school switcher in the shell), PC-007.
- **Priority:** P1. **Depends on:** T-15, T-18. **Type:** DS/FE. **Effort:** L.
- **Files:** `components/shell/AppShell.tsx` (24 flags), `Sidebar.tsx`, `LearnerChrome.tsx`, `lib/live-designs.ts`, `lib/portal-frame.ts`, `features/network/NetworkFrame.tsx`, `features/portal/PortalFrame.tsx`.
- **Approach:**
  - Implement `10` §3.2: landmarks, skip link, app bar, sidebar or tabs from the manifest, legal line, `SafeAreaView`, status-bar style.
  - Frames render only content plus a `SubNav`.
  - Delete `isLiveDesign` frame switching.
- **Tests:**
  - Playwright: the same header and nav DOM on every route of a portal; `main` landmark and skip link present; the learner menu still present on `/network`;
  - native screenshots for safe areas.
- **Done when:** VD-001 acceptance (`09c`) passes.

### T-17 · Pending identity
- **Defects:** FP-003, RT-005, RT-013, RT-006, AX-015, FP-009 (duplicate `/me`).
- **Priority:** P1. **Depends on:** T-16. **Type:** FE. **Effort:** S.
- **Files:** `lib/portal-context.tsx:44`, `lib/access/use-role.ts:12–14`, `lib/access/access-context.tsx:70–72,152–163`, `AppShell.tsx:140–151`.
- **Approach:**
  - `usePortal` returns `pending` while `me` is unknown; the shell shows a skeleton.
  - `useLiveAccess` stays disabled until the portal is known.
  - `Forbidden` renders instead of the screen.
- **Tests:** a throttled refresh as teacher and school with an rAF sampler (`flash2.mjs`): no "Learner" and no notice in any frame; 0 4xx; one `/me`.
- **Done when:** the sampler passes on web and on an Android cold start.

### T-18 · `Tap` primitive
- **Defects:** AX-002, AX-007, AX-022, XP-009, RT-011, LC-004.
- **Priority:** P1. **Type:** DS. **Effort:** M.
- **Files:** `components/ui/primitives.tsx`.
- **Approach:** map state to `aria-*` on the web; `href` renders `<a>`; focus ring tokens; hit slop from the size tokens.
- **Tests:** render tests (ARIA per state); Playwright `a[href]` on menu links; Enter follows links.
- **Done when:** axe `aria-required-attr` = 0 on gallery pages.

### T-19 · Navigation controls
- **Components:** `Button`, `IconButton`, `Link`, `Tabs`, `Segmented`, `Chip`, `SubNav`, `Menu`.
- **Defects:** AX-005, AX-006, AX-016, VD-010, TC-021.
- **Priority:** P1. **Depends on:** T-18. **Type:** DS. **Effort:** L.
- **Approach:** `10` §4 rules; roving tab index; arrow keys.
- **Tests:** a keyboard test per component (Playwright on the gallery); Android uiautomator `selected`.
- **Done when:** all components pass the keyboard and ARIA tests on the web; Android state is exposed.

### T-20 · Content components and states
- **Components:**
  - `Card`, `Section`, `PageHeader`, `KpiCard`, `KpiRow`, `DataTable`/`DataList`, `Badge`, `Avatar`;
  - the states `EmptyState`, `ErrorState`, `NotFound`, `Forbidden`, `Offline`, `Skeleton`;
  - `Toast` via one live region;
  - the formatters.
- **Defects:** VD-011, VD-016, AX-011, RT-009, LC-010, PC-009 (`formatDate`), VD-009 (KPI abbreviation).
- **Priority:** P1. **Depends on:** T-18. **Type:** DS. **Effort:** L.
- **Tests:** render tests; formatter unit tests (negative money as credit, marks, dates in the school's time zone); toast announced (DOM live-region timing).
- **Done when:** the gallery is axe-clean and formatter tests cover every case in VD-016.

### T-21 · Forms
- **Components:** `Field` family, `Form`, `Sheet`/`Dialog`.
- **Defects:** AX-020, SC-017, LP-010 (client), VD-005, XP-008, U-3.
- **Priority:** P1. **Depends on:** T-18. **Type:** DS. **Effort:** L.
- **Approach:** native date pickers; decimal-only number field; keyboard avoidance; Android status-bar dim.
- **Tests:** render and keyboard tests; iOS simulator check that fields near the bottom stay visible above the keyboard.
- **Done when:** none of the listed defects reproduces.

### T-22 · Tokens and lint
- **Defects:** DS-007, DS-009, VD-007, AX-012, AX-013.
- **Priority:** P1. **Depends on:** none (lint in warn mode). **Type:** DS. **Effort:** L.
- **Files:** `constants/maple.ts` (single source), delete `theme.ts` scales, `palette.ts`, the per-area token files; `eslint.config`; `design-system.test.ts`.
- **Approach:** `10` §2 and §9.
- **Tests:** contrast test of the pairs in use; descending ratchets (target 0); lint error mode per migrated directory.
- **Done when:** ratchets at 0 in migrated directories; axe contrast 0.

### T-23 · Remove transform scaling
- **Defects:** AX-008, VD-002 (part), DS-008, XP-003 (part), FP-010 (probable).
- **Priority:** P1. **Depends on:** T-20, T-24. **Type:** FE. **Effort:** L.
- **Files:** `features/public/home/RefScale.tsx` (43 uses), `AuthChrome FitScale` (6), `PortalScreen` scaling, `features/learner/frame/LightFrame.tsx`, `features/access/PricingDesk.tsx`/`PricingPhone.tsx`.
- **Tests:** the text-size probe: 0 content text under 12 px at 320–1920 on every served route; browser zoom 200 % enlarges text.
- **Done when:** `refScale` ratchet = 0.

### T-24 · Three breakpoints, no width branch on first render
- **Defects:** FP-004, AX-009, AX-010, SP-014, DS-022.
- **Priority:** P2. **Depends on:** T-22. **Type:** FE. **Effort:** L.
- **Approach:** a `responsive()` style helper emitting media queries on the web; replace `useWindowDimensions` in render paths.
- **Tests:** `pageerror` = 0 on public pages at 900 and 1440; the responsive probe at 7 widths shows 0 failures.
- **Done when:** both tests pass.

### T-25 · Server-rendered skeleton instead of `null`
- **Defects:** FP-001.
- **Priority:** P1. **Depends on:** T-16, T-17. **Type:** FE. **Effort:** M.
- **Files:** `app/_layout.tsx:94–96`, `lib/auth/auth-context.tsx:50–67`, `lib/landing.ts:39–43`; API: return the user with the refresh response.
- **Tests:** Agent 8's phone cold load: FCP ≤ 1.8 s, LCP ≤ 2.5 s (gzipped, with T-12 and T-13).
- **Done when:** the budget passes on 5 routes.

### T-26 · Session revocation
- **Defects:** SP-007, LP-011.
- **Priority:** P1. **Type:** API. **Effort:** M.
- **Files:** `api/internal/signup/handler.go:242–279`, `identity/handler.go` (`consumeRefresh`, `issue`, `RequireUser`), a migration (`token_version`).
- **Tests:** extend `TestForgotAndResetPassword`: old access and refresh tokens → 401 after a reset; "sign out everywhere"; admin suspend → 401.
- **Done when:** Agent 6's `jb-reset` last step returns 401.

### T-27 · Rate limiting
- **Defects:** SP-009, DS-013.
- **Priority:** P1. **Type:** API. **Effort:** M.
- **Files:** `api/internal/httpx/ratelimit.go:12–43`, `identity/handler.go:18–19,38`.
- **Approach:** failures only, per account plus per IP, exponential backoff, a Postgres-backed store, integer `Retry-After`.
- **Tests:** Go: 30 users from one IP sign in within a minute; 10 wrong passwords slow that account only.
- **Done when:** both tests pass.

### T-28 · Real-build CI gates
- **Defects:** DS-009, DS-010, FP-008, RC-10.
- **Priority:** P1. **Depends on:** T-15a. **Type:** QA. **Effort:** L.
- **Approach:**
  - CI builds the real build, seeds the design database, and runs: the crawl (fails on "Coming soon", role notice, crash, `pageerror`); the link pass; the journeys in `14`; double-submit; axe at 390 and 1440; the bundle budget per signed-in route; Agent 8's phone cold-load budget on 5 routes.
  - `check:bundle` covers signed-in routes.
  - `check:no-mock` also scans for sample strings.
- **Done when:** re-introducing RT-001, LC-001 or PV-001 fails CI.

### T-28a · Render tests
- **Defects:** DS-010.
- **Priority:** P1. **Depends on:** Edwin approving `@testing-library/react-native`. **Type:** QA. **Effort:** L.
- **Approach:** every real view rendered with empty, `null`, error and maximum-length data.
- **Done when:** `app/`, `components/ui` and `components/shell` coverage > 0 (target ≥ 70 % over all source by phase 2).

### T-28b · Contract fixtures and drift check
- **Defects:** DS-002, DS-023, SC-001-class bugs.
- **Priority:** P2. **Type:** QA. **Effort:** M.
- **Approach:** generate fixtures from `openapi/maple.yaml`, nullable fields included; CI regenerates `schema.d.ts` and diffs; compare Go routes with the contract.
- **Done when:** the drift check fails on an undocumented endpoint.

### T-29 · Navigation and session
- **Defects:** FP-002, RT-010, RT-016, XP-005, SP-011 (remember me), FP-012.
- **Priority:** P2. **Depends on:** T-15. **Type:** FE. **Effort:** M.
- **Files:** `lib/menu-nav.ts:22–24`, `app/_layout.tsx:67–80`, `lib/auth/token-store.web.ts`, Messages wide view.
- **Approach:**
  - `startTransition` and `router.prefetch` for menu destinations; a real suspense fallback;
  - a validated same-origin `?next=`;
  - "Keep me signed in" (persistent storage only when ticked; always in the installed app with consent);
  - the open thread in the URL.
- **Tests:** Agent 8's `nav.mjs`: 0 blank hops and first visit ≤ 300 ms on desktop; a deep link survives sign-in; the installed app relaunch stays signed in.
- **Done when:** all three tests pass.

### T-30 · iOS deep links; installed-web-app metadata
- **Defects:** XP-004, XP-006, XP-007.
- **Priority:** P2. **Type:** FE. **Effort:** M.
- **Tests:** an iOS simulator cold deep link lands on the page; Lighthouse-style manifest checks with Playwright (manifest, `apple-touch-icon`, maskable icon, `viewport-fit=cover`).
- **Done when:** both pass.

### T-30b · One server policy module
- **Defects:** DS-012, LP-005, LP-006 (hook), RT-004 (server parity).
- **Priority:** P1. **Depends on:** T-03, T-04, T-11. **Type:** API. **Effort:** L.
- **Approach:**
  - Replace the 9 `Viewer` types with one `policy.Can(viewer, action, resource)` and a role × action table.
  - Serialise answers with `feedback`/`helpful` only for the author and the asking teacher (LP-005).
  - Add an entitlement check hook for later (LP-006).
- **Tests:** a generated table test from the policy (the method of Agent 7's matrix).
- **Done when:** LP-005 is refused for classmates.

---

## Category C: correctness, migration and product (phases 2–3)

### T-31 · Attendance model
- **Defects:** TC-005, SC-004, PC-009.
- **Priority:** P1. **Depends on:** Edwin's choice: per-lesson registers, or one daily register with one owner (`15`). **Type:** FS. **Effort:** L.
- **Files:** `api/db/queries/school.sql:114–120` (`ON CONFLICT (student_id, record_date)`), `db/baseline/legacy_schema.sql:1195`, `lib/school/attendance-day.ts:36–45`.
- **Tests:**
  - Go: two classes' registers on one day keep both marks (or the second teacher is told the daily register is owned);
  - school totals count learners, not marks;
  - fix the fixture in `attendance-day.test`.
- **Done when:** Agent 5's J4 numbers equal the records (3 present, 1 late, 1 register).

### T-32 · Assignments: class targeting and lifecycle
- **Defects:** TC-007, TC-008, TC-009, TC-024.
- **Priority:** P1. **Type:** FS. **Effort:** L.
- **Files:** `api/db/queries/learning.sql:21–51`, the assessment handler and model, `/new-assignment`, `lib/learning/queries.ts:17–61`.
- **Approach:** a required `target_group`; visibility = enrolled in the target; edit, publish later and delete; a server "to mark" endpoint with paging.
- **Tests:** Go visibility per class; the queue holds the 3 ungraded out of 25.
- **Done when:** Agent 3's J1 passes.

### T-33 · Term marks and report cards
- **Defects:** TC-001, TC-010, PC-014, VD-015.
- **Priority:** P1. **Type:** FS. **Effort:** M.
- **Files:** `api/internal/reports/store.go:145–165`, `marks/[id].tsx:47–52`.
- **Approach:**
  - Lock only the learners whose report is published, and say so per row.
  - Send only changed rows.
  - "Prepare" skips learners without marks and lists them.
  - Subjects, not class titles.
  - `DocumentLayout`.
- **Tests:** Go: one published learner doesn't block the class.
- **Done when:** Agent 3's J4 passes on class 1.

### T-34 · Invoices and the fees page
- **Defects:** SC-001, SC-002, SC-003, SC-008, SC-016, SC-017, VD-005.
- **Priority:** P1. **Depends on:** T-02. **Type:** FS. **Effort:** L.
- **Files:** `lib/finance/fees-overview.ts:206`, `features/school/live/LiveFees.tsx:97`, `app/(app)/fees.tsx`, a migration (uniqueness on learner + fee item + term).
- **Approach:** the term is required (default: the active term); the board includes term-less legacy invoices under "No term"; billing twice is refused; a bursary line in the summary; one school fees page (the Fees & Finance template inside the shell).
- **Tests:** Go uniqueness; a fees-overview unit test with `term: null` fixtures.
- **Done when:** Agent 5's J7 passes.

### T-35 · Notifications and messaging gaps
- **Defects:** SC-013, SC-015, TC-013, TC-011, PC-010, LC-012.
- **Priority:** P2. **Type:** FS. **Effort:** M.
- **Tests:** Go: publish → family note; a leader can start a thread within policy.
- **Done when:** both tests pass, and Agent 4's J9 and Agent 5's J5 pass.

### T-36 · Payment reversal, void with bursary, refunds
- **Defects:** PV-002, LP-003, LP-012.
- **Priority:** P1. **Depends on:** T-02. **Type:** FS. **Effort:** M.
- **Approach:** `POST /finance/payments/{id}/reverse/` with a required reason; a reversing journal; balance restored; the family notified; void either refused or reversing the bursary; wallet refunds.
- **Tests:** Go: journal net zero after a reversal; LP-003's net receivable and bursary expense are 0 after a void.
- **Done when:** the trial balance reconciles after each test.

### T-37 – T-40 · Migrate the portals onto the shell and kit
- **One portal per engineer:**
  - T-37 learner;
  - T-38 teacher;
  - T-39 parent (including a real child switcher, PC-003);
  - T-40 school (Fees & Finance as the template; Academics inside the shell; editable timetable and rosters: SC-005, SC-012, SC-014).
- **Defects:** VD-001, VD-005, VD-009, VD-010, VD-013, plus each portal's P2s.
- **Priority:** P1. **Depends on:** T-16 to T-24. **Type:** FE. **Effort:** XL total (L per portal).
- **Approach:**
  - Follow `13` for the high-priority pages.
  - Delete each page's sample branch as it moves (one implementation, on contract types).
- **Tests:** visual snapshots at 390 and 1440 plus iOS and Android screenshots; axe; journeys.
- **Done when:** each portal's routes score ≥ 75 on the design rubric and its journeys pass.

### T-41 · Public site
- **Defects:** SP-001, SP-006, SP-014, VD-006, VD-008, FP-011, AX-017.
- **Priority:** P1. **Depends on:** Edwin's content. **Type:** FE + Product. **Effort:** L.
- **Approach:** a real `/welcome` (static); the header shows served pages only; honest content; the image policy; SVG logo; no autoplay.
- **Done when:** SP-001's acceptance passes.

### T-42 · School Network completion
- **Defects:** TC-003, TC-006, TC-004, TC-016, TC-017, TC-019, TC-025, LC-007, LC-013, LC-014, LC-015, LC-016, LC-017, LC-021, SC-010, PC-007, PC-008, V2-001.
- **Priority:** P1. **Depends on:** T-16, T-30b. **Type:** FS. **Effort:** L.
- **Done when:** Agent 3's J5 and Agent 2's J2 pass.

### T-43 · Staff back office
- **Defects:** SP-017, SP-002, SP-016, SP-012, SP-018, SP-008, LP-007.
- **Priority:** P1. **Depends on:** T-30b, T-11. **Type:** FS. **Effort:** XL.
- **Approach:**
  - **API:** users, schools, payments (read-only first), plan grants, the verification queue, comment moderation, an audit log for every staff action.
  - **Screens:** Command Moderation, Verification, Users, Schools, Payments, Overview figures.
- **Tests:** Go permission table for staff actions; journeys A1–A4 pass.
- **Done when:** SP-017's acceptance passes.

### T-44 · Guardian consent
- **Defects:** SP-003 (full).
- **Priority:** P0 → closes the T-14 interim. **Depends on:** Edwin's consent policy and legal text. **Type:** FS. **Effort:** L.
- **Approach:** a consent request to a guardian (email or SMS), a record of consent, limited use until then, revocation.
- **Done when:** `07` §1.3 condition 4 passes.

### T-45 · Parent linking (claim code)
- **Defects:** PC-002, SP-005, PC-005, PC-011.
- **Priority:** P1. **Type:** FS. **Effort:** L.
- **Approach:** the school issues a claim code; the parent claims it from sign-up, Home or Settings; the school approves; family settings for notifications and consent.
- **Done when:** a parent with a code reaches their child's dashboard on all platforms.

### T-46 · Plans and payments live
- **Defects:** LC-003, LP-006, VD-002, PC-013.
- **Priority:** P1. **Depends on:** Edwin's pricing, a provider contract, T-01, T-02. **Type:** FS. **Effort:** L.
- **Approach:** provider sandbox end to end with webhook replay; entitlements enforced in middleware; the pricing page inside the shell.
- **Done when:** a purchase in the sandbox unlocks access, and a locked account is refused by the server.

### T-47 · Report a concern
- **Defects:** V1-001, LC-016.
- **Priority:** P1. **Depends on:** T-43. **Type:** FS. **Effort:** M.
- **Done when:** a report from the classroom or a school profile appears in the staff queue with an acknowledgement.

### T-48 · Decide on each placeholder route
- **Defects:** RT-002.
- **Priority:** P2. **Depends on:** Edwin (`15` §5). **Type:** Product + FE. **Effort:** XL (depends on the choices).
- **Approach:** for each of the 116 routes, build it (on the kit, against the contract) or delete it and its design code.
- **Done when:** 0 placeholder routes remain in the code.

### T-49 · Higher-education network
- **Defects:** (not implemented).
- **Priority:** P3 until decided. **Depends on:** Edwin (`15`). **Type:** Product + FS. **Effort:** XL.

### T-50 · Live classes: enrolment, host, join, parent observer
- **Defects:** LC-011, TC-012, TC-026, LP-008 (parent half).
- **Priority:** P2. **Depends on:** T-03 and Edwin's observer decision. **Type:** FS. **Effort:** L.
- **Done when:** a learner enrols, joins at the start time and appears in attendance; a parent follows the decided policy.
