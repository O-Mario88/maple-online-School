# 11 · Transformation roadmap: from 39 to 100

**Starting point.** 39 / 100 final (43.1 raw), 76 % audit coverage, 204 open defects (7 P0, 38 P1). See `01`.

**The rule for the whole roadmap.** Fix root causes before migrating pages. A page migrated onto a broken shell, kit or write model has to be migrated twice. So the work is split three ways:
- **Category A:** immediate corrections. Stop harm and dishonesty now, mostly local changes.
- **Category B:** shared components and architecture. The causes behind most defects (RC-1 to RC-17).
- **Category C:** fundamental product redesign and decisions. Edwin's choices first (`15`), then build.

Effort is for one experienced engineer: S ≤ 1 day, M ≤ 1 week, L 1–3 weeks, XL > 3 weeks. Task IDs refer to `12`.

## 1. Phases

| Phase | Goal | Contents | Exit gate (all re-tested by someone other than the implementer) | Score ceiling after it |
|---|---|---|---|---|
| **0. Stop the harm** (weeks 0–2, Category A) | No P0; no dishonest UI; legal minimum | T-01 to T-14: money integrity (submit-once, balance guards, reversal, settlement), safeguarding server gates (open-class join, membership consent, verification flag, under-18 hold), Terms and Privacy pages, hide unserved routes and links, delete fake success and invented figures, RT-001, AX-001, font, compression and skeleton quick wins | 0 P0; the real-build crawl finds no reachable "Coming soon" from any menu, footer or in-page link; double-click tests pass on every money form; the safeguarding tests in `07` §1.3 pass | ≤ 69 (P1s remain), realistically **about 50** |
| **1. Foundations** (weeks 2–8, Category B) | Remove the shared causes | T-15 to T-30: route manifest; `PortalShell` (one per portal); pending identity; default-deny guard; interaction kit (`Tap`, `Button`, `Link`, `Tabs`, `Field`, `Sheet`, `KpiCard`, `DataTable`, states); one token scale with lint; remove `RefScale`/`FitScale`; delivery pipeline (skeleton SSR, WOFF2, transitions, prefetch, caching); real-build CI gates; component render tests; commit the change set in pieces | Gates in `14` §1 green in CI on the real build; axe critical/serious = 0 on the kit gallery; phone FCP ≤ 2.5 s on signed-in routes | **about 60–65** |
| **2. Correctness and migration** (weeks 6–14, Categories B and C) | Right data, one look | T-31 to T-42: school-data logic (attendance model, totals, class targeting, term locks, invoice term and uniqueness, report notifications, payment reversal UI); migrate every served page portal by portal onto the shell and kit; the School Network inside the shell; one fees page; report card document | All 48 journeys in `03` §4 pass on the real build (web), 0 P1, design score ≥ 75 on every served route | **about 70–78** |
| **3. Product completion** (weeks 10–26, Category C) | Build or delete every designed route; staff can run Maple | T-43 to T-50: staff back office (API + Command screens: moderation, verification, users, schools, payments, plan grants, audit log); guardian consent and parent linking; plans and payments with a live provider sandbox; "Report a concern"; decide and build or delete each of the 112 placeholder routes; the higher-education network if Edwin keeps it | Every served route functional on web, iOS and Android; journey e2e per role on all four platforms in CI; audit coverage ≥ 90 % | **about 85–90** |
| **4. Hardening** (ongoing, ≥ 2 release cycles) | Evidence for 95+ | Field performance data, release native builds on low-end Android, real screen readers, penetration test, data-protection review, usability sessions in market, load test, visual-regression baselines on 4 platforms | `01` Q19 evidence complete; no reopened defects for 2 releases | 95+ |
| **5. Verification** | 100 | An independent re-audit against `01` Q20 | All Q20 criteria verified | 100 |

These are estimates of where the score lands if each phase's exit gate is met, not promises. Scores only rise after a re-test (`14`).

## 2. Every quality dimension

### 2.1 Functionality and feature completeness (weight 20; now 44.2)
- **Current:**
  - 44 of 164 routes have real content; 112 are "Coming soon".
  - 66.8 % of desktop controls work or are honestly disabled.
  - 11 of 48 journeys pass.
  - No back office, plan purchase, parent linking or higher-education network.
- **Target (100):** every served route works end to end on four platforms; unbuilt routes are not served; every control does what its label says and persists; every journey in `14` passes in CI.
- **Gap:** 116 placeholder routes to build or remove; 279 non-functional controls; 37 journeys not passing.
- **Approach:**
  - **A:** stop serving and linking placeholders (T-05, T-06); delete fake success (T-07).
  - **C:** Edwin decides route by route (`15` §5); build the back office (T-43), parent linking (T-45), plans (T-46).
- **Affected:** all portals; Command (31 routes); `PreviewScreen`, `CommandRoute`, `AdminRoute`, `InfoPage`.
- **Priority / effort / risk:** P1 / XL / medium. Risk: building designs that nobody needs. Decide first.
- **Acceptance:** the crawl in CI shows 0 reachable placeholders; control-class audit shows 0 dead and 0 misleading; 48/48 journeys pass.
- **Expected improvement:** +25 to +40 on this dimension in phases 0–3.

### 2.2 Product logic and end-to-end workflows (10; now 39, raw 45.8)
- **Current:** 22 business rules hold, 26 fail; 5 P0s (money, consent, links).
- **Target:** every money, attendance, marks, targeting and consent rule enforced on the server with tests; ledger invariants as database constraints.
- **Gap:** 26 failing rules (`04` §5).
- **Approach:**
  - **A:** T-01 (submit-once client) and T-02 (server balance guards and settlement);
  - **B:** T-31 (attendance model), T-32 (class targeting), T-33 (term locks), T-34 (invoice term, uniqueness), T-35 (report notifications), T-36 (reversal);
  - plus Go property tests on the ledger.
- **Affected:** `api/internal/finance`, `learning`, `school`, `reports`; `lib/finance`, `lib/school`.
- **Priority / effort / risk:** P0–P1 / L / high (money data migration).
- **Acceptance:** each rule in `04` §5 has a Go test that fails before the fix and passes after; the double-click e2e passes.
- **Expected improvement:** to about 85 after phase 2, 95+ with phase 3's payment-provider tests.

### 2.3 Visual design and enterprise presentation (12; now 57.7)
- **Current:** mean 58.9 desktop / 56.6 phone; enterprise credibility 49.8 / 47.1; no page ≥ 80; six visual languages.
- **Target:** every route ≥ 90 on Agent 11's rubric at both widths and natively. One shell. No invented content. Market-representative imagery.
- **Gap:** about 32 points on average.
- **Approach:**
  - **A:** remove invented figures and the footer from tools (T-07, T-08);
  - **B:** shell + kit + tokens (T-15 to T-24);
  - then **C:** page redesigns per `13` (T-37 to T-41).
- **Affected:** every served route; worst first (`03` §7.1).
- **Priority / effort / risk:** P1 / XL / medium (visual churn).
- **Acceptance:** Agent 11's rubric re-scored by a reviewer; Playwright visual snapshots on 4 platforms.
- **Expected improvement:** +15 after phase 1, +30 after phase 2.

### 2.4 Design-system consistency (10; now 36.3)
- **Current:**
  - token and component adoption 13.4 %: Tap 1.9 %, spacing 4.3 %, type 5.9 %, radius 7.3 %, Tabs 14.9 %, Stat 17.3 %, Card 23.1 %, Button 32.5 %;
  - 4 kits, 2 scales, 7 breakpoint sets, about 10 menus.
- **Target:** 100 % adoption enforced by lint; 1 kit, 1 scale, 3 breakpoints, 1 route manifest.
- **Gap:** every literal and hand-built control.
- **Approach:**
  - **B:** build the kit (T-18 to T-21);
  - add lint in warn mode, then error mode per directory as each portal migrates (T-22);
  - descending ratchets.
- **Affected:** 1,576 Pressables, 86 tab files, 163 cards, 67 tiles, 4,027 font sizes, 8,541 spacings.
- **Priority / effort / risk:** P1 / XL / medium. Mitigation: migrate portal by portal behind visual snapshots.
- **Acceptance:** lint error count 0 in `app/` and `features/`; `design-system.test.ts` ceilings at 0.
- **Expected improvement:** to about 70 after phase 1 (kit + lint), 95+ after phase 2.

### 2.5 Frontend performance and rendering (12; now 21.8)
- **Current:**
  - phone FCP 11.1–12.0 s (20–22 s as served);
  - CLS up to 0.90;
  - JS 505–652 KB;
  - 81/94 first visits blank;
  - TBT 263–423 ms.
- **Target:**
  - field p75 LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 on phones in the market;
  - JS ≤ 300 KB per signed-in route;
  - 0 blank frames.
- **Gap:** about 9 s of first paint; 200–350 KB of JS per route.
- **Approach:**
  - **A:** WOFF2 subset and stop the TTF preload; compression; immutable cache (T-12, T-13);
  - **B:** skeleton SSR instead of `null` and one round trip for refresh + me (T-25); `startTransition` + prefetch (T-29); reserve space for the trial strip and remove the footer from tools (T-08); drop design-only code from real builds and budget every signed-in route (T-06, T-28); server-sized images (T-41).
- **Affected:** `app/_layout.tsx`, `lib/auth`, `lib/fonts`, `lib/menu-nav.ts`, hosting config, route files.
- **Priority / effort / risk:** P1 / L / low.
- **Acceptance:** Agent 8's throttled cold-load and navigation scripts in CI; the budgets in `14`.
- **Expected improvement:** to about 70 after phase 1; 90+ with field data and native release builds.

### 2.6 Navigation and interaction quality (8; now 53.1)
- **Current:** menus and no-reload work; 32/71 dead destinations; 13/94 first visits without a blank; staff flashes on every cold load; 0 real links; keyboard can't follow links.
- **Target:** 0 dead destinations; 0 blanks; 0 flashes; every link an `<a href>`; keyboard-complete; deep links survive sign-in on every platform.
- **Approach:**
  - **B:** route manifest + `PortalShell` (T-15, T-16);
  - pending identity (T-17);
  - `Link` (T-19);
  - `?next=` on sign-in (T-29);
  - iOS deep-link handling (T-30).
- **Affected:** all.
- **Priority / effort / risk:** P1 / L / low.
- **Acceptance:** link pass 0 dead ends; `a[href]` on every menu and card link; throttled refresh with no wrong-role frame; deep-link e2e on web, iOS and Android.
- **Expected improvement:** to about 85 after phase 1.

### 2.7 Responsive and mobile experience (7; now 64.0)
- **Current:**
  - phone layout pass 91.4 %; phone design 56.6;
  - cross-platform OK cells 63.2 %; native conformance 45.2 %;
  - Library crash on all phones;
  - status-bar overlap, large text breaks, installed app signs out.
- **Target:**
  - 100 % layout pass at 320–1920;
  - native conformance 100 % (safe areas, 200 % text, 44 / 48 targets, deep links, session, keyboard);
  - parity on 4 platforms for every served route;
  - release builds.
- **Approach:**
  - **A:** RT-001, AX-001 (T-09, T-10);
  - **B:** `PortalShell` safe areas (T-16), no transform scaling (T-23), 3 breakpoints (T-24), keyboard avoidance in `Form` (T-21), persistent web session (T-29).
- **Priority / effort / risk:** P1 / M–L / low.
- **Acceptance:** Agent 9's responsive script at 7 widths = 0 failures; the iOS simulator and Android emulator matrix (`14`) with no XP defects; large-text runs at iOS AX-XXL and Android 2.0.
- **Expected improvement:** to about 85 after phase 1, 95 with release builds.

### 2.8 Accessibility (7; now 40.6)
- **Current:** WCAG 2.2 AA 13 pass / 19 fail / 23 not tested; axe 3 critical and 6 serious rules; no assistive-technology testing.
- **Target:** all applicable AA criteria pass, verified with VoiceOver, TalkBack and NVDA; axe 0.
- **Approach:**
  - **B:** the kit emits ARIA, focus and keyboard (T-18 to T-21);
  - shell titles, landmarks and skip link (T-16);
  - contrast roles (T-22);
  - no scaling (T-23);
  - then test the 23 untested criteria.
- **Priority / effort / risk:** P1 / M (mostly inherited from the kit) / low.
- **Acceptance:** axe in CI on every served route at 2 widths = 0 critical and serious; manual assistive-technology scripts for the 10 key journeys.
- **Expected improvement:** to about 80 after phase 1, 95+ after assistive-technology testing.

### 2.9 Security, privacy and safeguarding (9; now 39, raw 45.4)
- **Current:** isolation strong (0 leaks in 905 probes); safeguarding 8 of 18 rules pass; authentication and sessions 3 of 8 checks; no policy published.
- **Target:** every safeguarding rule enforced and tested; session revocation; failure-based rate limits; no raw HTML stored; published policies; penetration test and data-protection review closed.
- **Approach:**
  - **A:** T-03 (open-class join), T-04 (membership consent), T-11 (verification flag), T-14 (under-18 hold), T-05 (legal pages);
  - **B:** T-26 (token versioning), T-27 (rate limiter), one server policy module (T-30b);
  - **C:** T-44 (guardian consent flow), T-43 (moderation and verification screens), T-47 ("Report a concern").
- **Priority / effort / risk:** P0 / L / high (policy decisions in `15`).
- **Acceptance:** the release conditions in `07` §1.3; a generated role × action test table; external penetration test.
- **Expected improvement:** to about 70 after phase 0, 90 after phase 3, 95+ after external review.

### 2.10 Architecture, maintainability and testing (5; now 42.0)
- **Current:**
  - 0 render tests; app coverage 16.8 % over all source;
  - gates on the sample build; ratchets frozen; CI on `main` only;
  - 27,000 uncommitted lines;
  - 139 of 164 routes branch on sample data.
- **Target:**
  - real-build gates on every branch;
  - render tests for every view on empty, `null` and maximum data;
  - app coverage ≥ 70 % over all source, with meaningful assertions;
  - one implementation per page;
  - contract drift checked in CI.
- **Approach:**
  - **A:** commit the work in reviewable slices (T-15a);
  - **B:** CI gates (T-28), testing library (T-28a), contract-generated fixtures (T-28b), remove sample branching from real routes as each page migrates (T-37+).
- **Priority / effort / risk:** P1 / L / low.
- **Acceptance:** `14` §1 gates; mutation of a known defect (re-introduce RT-001) fails CI.
- **Expected improvement:** to about 75 after phase 1, 90 after phase 2.

## 3. Category summary

| Category | What | Tasks (`12`) | Weeks (1 engineer) |
|---|---|---|---|
| **A: immediate corrections** | P0 money and safeguarding gates; legal pages; hide placeholders and dead links; delete fake success and invented figures; RT-001, AX-001; font, compression and skeleton quick wins; trial strip and footer shift | T-01 – T-14 | 2–3 |
| **B: shared components and architecture** | route manifest; `PortalShell`; pending identity; default-deny guard; interaction kit; tokens + lint; remove scaling; delivery pipeline; session and rate limit; policy module; CI on the real build; render tests; contract fixtures | T-15 – T-30 | 6–10 |
| **C: product redesign and decisions** | school-data model fixes; payment reversal UI; page migration and redesign (`13`); back office; guardian consent and linking; plans and provider; "Report a concern"; build or delete the 112 placeholder routes; the higher-education network | T-31 – T-50 | 12–24, depending on Edwin's decisions |

## 4. How to use the tools found in this audit

Only tools that were actually available here are listed.

| Tool | Use during implementation |
|---|---|
| **Playwright with system Chrome** (`mobile/node_modules/playwright`) | Promote the audit scripts into `mobile/e2e/real/`: the crawl (`evidence/route-crawl/raw/scripts/crawl.mjs`, `links.mjs`, `access.mjs`, `refresh.mjs`), the navigation and performance scripts (`evidence/frontend-performance/scripts/nav.mjs` and the cold-load script), the double-click checks (`evidence/principal-verification` / kit `principal/school3.mjs`, `dbl-real.mjs`), and the responsive probe (`evidence/accessibility-responsive/scripts/resp.mjs`). Run them **against the real build** on the design API, in CI, on every branch |
| **axe-core 4.10.3** (installed in the scratch folder only, with Edwin's permission) | Add it as a dev dependency (Edwin's decision) and run Agent 9's `sweep.mjs` on every served route at 390 and 1440 in CI; fail on critical and serious |
| **The parity script** (`mobile/e2e/parity.spec.ts`) | Change its meaning: compare **only controls that work**, run it in CI, and stop re-recording limits upward. Better: replace it with visual snapshots of the new kit pages |
| **iOS Simulator** (iPhone 18 Pro, Expo Go) and **Android emulator** (Pixel 9 via `adb`) | Agent 10's matrix (`specialist/08` §1) as a release checklist: safe areas, large text (AX-XXL / 2.0), deep links, keyboard, Back, dark mode. Use uiautomator dumps for Android accessibility state. Move to development and release builds for timing |
| **Go tests and coverage** (`go test -cover`, `-coverpkg=./internal/...`) | A test per rule in `04` §5 and `07` §1.3; property tests on the ledger; a generated authorisation table test from Agent 7's `matrix.json` |
| **Jest and coverage** | Add `@testing-library/react-native` (Edwin's decision). Render tests per view with empty, `null` and maximum data; coverage over all source (`--collectCoverageFrom='src/**'`), not only the files tests load |
| **tsc, ESLint** | Add the lint rules in `10` §9; ban `as Href` |
| **curl and read-only SQL** | Ledger reconciliation checks (receivable = statements, Σpayments ≤ total − credited) as a nightly job on the design database |
| **Not available here** | Lighthouse CLI, real screen readers, release native builds, a payment provider, production. These are needed for phase 4 (`01` Q19) |
