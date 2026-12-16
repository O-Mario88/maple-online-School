# 14 · Quality verification matrix and dashboard

Two measures are kept apart at all times:
- **Quality** (0–100): how good the implementation is.
- **Coverage** (0–100 %): how much of the real application was inspected and verified.

A high coverage percentage never raises quality. Quality never rises without a re-test.

## 1. Release gates

Every gate runs **against the real build on the design API, in CI, on every branch**, unless marked "manual".

| # | Gate | Measure | Target to release | Test / tool | Evidence for sign-off |
|---|---|---|---|---|---|
| G1 | No open P0 | Register count | 0 | Register + re-test of each | Re-test record per defect (who, when, how, result) |
| G2 | No open P1 in a critical journey | Register count | 0 | as G1 | as G1 |
| G3 | No reachable placeholder | Crawl: routes or links showing "Coming soon", the role notice for the owner, a crash, or an error state | 0 | Port of `route-crawl/raw/scripts/crawl.mjs` + `links.mjs` | Crawl JSON at 1440 and 390 |
| G4 | No dead or misleading control | Link pass and control exercise: dead, misleading, "works but not kept" | 0 | Port of the agents' `exercise.mjs` scripts (non-GET aborted) + a toast-guard unit test | Control-class JSON per portal |
| G5 | Money integrity | Double-click and triple-tap on every write form → exactly 1 record; over-balance → 400; settlement can't exceed the balance; reversal reconciles | 100 % pass | Playwright (`principal/school3.mjs`, `dbl-real.mjs`) + Go tests + a ledger property test | Test run + trial balance before and after |
| G6 | Safeguarding | The 5 release conditions in `07` §1.3 + a role × action policy table | 100 % pass | Go table test from the policy module | Test run |
| G7 | Isolation | Agent 7's matrix (88 paths × 10 principals) + the 25 Principal probes | 0 leaks | Port of `logic-permissions` scripts | `matrix.json` |
| G8 | Journeys | The 48 journeys in `03` §4, each per role | 48 / 48 pass on web; key 12 on iOS and Android | Playwright journeys; simulator and emulator scripts (manual until automated) | Per-journey pass log + screenshots |
| G9 | Phone performance (lab) | Slow 4G, 4× CPU, gzipped, median of 3, on 5 signed-in routes + `/sign-in` | FCP ≤ 1.8 s, LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms | Agent 8's cold-load script | `coldload-*.jsonl` |
| G10 | Navigation | First-visit hop click → content; blank frames; reloads; shell kept | ≤ 300 ms desktop, ≤ 1 s throttled phone; 0 blanks; 0 reloads; shell kept 100 % | Agent 8's `nav.mjs` + filmstrip scoring | `nav-*.jsonl` + film |
| G11 | Wrong-role and loading flashes | rAF sampler on throttled refresh, per staff role | 0 frames | `flash2.mjs` | sampler output |
| G12 | Bundle | First-load JS per signed-in route (gzip) | ≤ 300 KB (interim ≤ 445 KB) | `check:bundle` extended to every route | per-route table |
| G13 | Accessibility (automated) | axe on every served route at 390 and 1440 | 0 critical, 0 serious | Agent 9's `sweep.mjs` | `sweep-*.jsonl` |
| G14 | Accessibility (manual) | WCAG 2.2 AA criteria, incl. the 23 not tested | All applicable pass | Keyboard script + **VoiceOver (iOS), TalkBack (Android), NVDA (Windows)**: manual | Signed checklist per criterion |
| G15 | Responsive | Refined probe at 320, 375, 390, 768, 1024, 1440, 1920 × 3 scroll positions | 0 failures | Agent 9's `resp.mjs` | `resp-*.jsonl` |
| G16 | Native conformance | Safe areas, 200 % text, 44 / 48 targets, deep links cold and warm, keyboard, Back, session persistence | All pass on iOS and Android | Simulator and emulator checklist from `specialist/08`; uiautomator for Android state | Screenshots + dumps per item |
| G17 | Design system | Lint violations; ratchet counts (font size, radius, spacing, raw Pressable, scaling, hex) | 0 in migrated directories; descending each release | ESLint + `design-system.test.ts` (descending) | CI output |
| G18 | Visual quality | Design rubric (`specialist/05` §2) per route at both widths | ≥ 80 each, mean ≥ 85 (90 for 95+) | Reviewer scoring + visual snapshots | Score sheet + snapshots |
| G19 | Visual regression | Snapshot coverage of served routes × platforms | 100 % of served routes × web 1440 / 390; key routes × iOS / Android | Playwright snapshots on Linux CI (not macOS-only); native screenshots | Snapshot diff report |
| G20 | Tests | Render tests per real view (empty, `null`, error, maximum data); app coverage over **all** source; Go coverage | Every real view; ≥ 70 % app, ≥ 80 % Go | Jest + Testing Library; `go test -coverpkg` | Coverage reports |
| G21 | Contract | Generated types = committed; Go routes = OpenAPI | 0 drift | CI regenerate + diff | CI output |
| G22 | Content honesty | Literal statistics, "(Sample", toast-only handlers, invented testimonials in real-build strings | 0 | Content lint + toast guard | CI output |
| G23 | Security | Dependency and vulnerability scan; penetration test | No high or critical | `npm audit`, `govulncheck` (not run in this audit); external test (manual) | Reports |
| G24 | Field performance (for 95+) | p75 LCP, INP, CLS from real users on phones | ≤ 2.5 s, ≤ 200 ms, ≤ 0.1 | RUM in production | 28-day report |

**Release readiness:**
- **Pilot with a closed group of adults (no children):** G1–G7, G9, G13, G22.
- **Release to schools with children:** G1–G17 and G20–G22, with G14 and G16 done manually.
- **95+:** G18, G19, G23 and G24, plus the evidence in `01` Q19.

## 2. How verification works

1. **Fixed means re-tested.** A defect is "fixed" only after someone other than the implementer re-runs its acceptance test (from `09`) on the real build, on every platform named in the defect, and records the result.
2. **Failed verification reopens the defect** with the new evidence. Its severity can rise; it is not lowered without a new test.
3. **Scores rise only on re-test.** A dimension score is recomputed from the dashboard after each verification round using the formulas in `01` §2 and `03` §1. No score is raised on the strength of a commit, a code review or a claim.
4. **Coverage rises only on new inspection.** Adding iOS for the teacher role raises coverage, not quality.
5. **Gates can't be relaxed by re-recording.** No `*_RECORD=1` upward. Limits only descend.
6. **The builder's memory is not evidence** (`08` B5).

## 3. Quality dashboard

One page, refreshed by CI. **Today's values** are from this audit (8 Nov 2026); sources in brackets.

| Panel | Metric | Today | Target |
|---|---|---|---|
| **Coverage** | Audit coverage of the real application | **76 %** (`01` §3) | ≥ 90 % for 90+; 100 % for 100 |
| Routes | Total route files | **164** | — |
| | Tested (web desktop and phone, owner + wrong role + signed out) | **164** (100 %) | 164 |
| | Fully functional (served, no P0/P1 on the route) | **19** (`03`) | every served route |
| | Served with a P0 or P1 | **27** (6 with P0) | 0 |
| | Placeholder ("Coming soon" or a redirect to it) | **116** | 0 served |
| | Broken (crash or error state) | **3** (1 phone crash, 2 error states) | 0 |
| Links | Dead-end in-app destinations | **32 of 71** | 0 |
| | Link-pass clicks that did nothing | **75 of 537** | 0 |
| | Controls with an `href` | **4** (app-wide) | every link |
| Controls | Non-functional (dead + misleading + not kept + broken), desktop | **279 of 1,592 (17.5 %)** | 0 |
| | Phone | **180 of 1,249 (14.4 %)** | 0 |
| | Leading to "Coming soon" (desktop / phone) | **237 / 171** | 0 |
| | Toast-only handlers reachable from real routes | **91** in 21 files | 0 |
| Workflows | Critical journeys passing | **11 of 48** (3 clean); 21 partial; 16 fail | 48 / 48 |
| Defects | P0 / P1 / P2 / P3 (distinct, open) | **7 / 38 / 106 / 53** (`09`) | 0 / 0 / ≤ 10 / accepted |
| | Verified remediation (fixed and re-tested) | **0** | all |
| Accessibility | axe critical / serious (rules / nodes) | **3 / 185 · 6 / 95** | 0 / 0 |
| | WCAG 2.2 AA: fail / pass / not tested | **19 / 13 / 23** | 0 / all / 0 |
| | Pages with a unique title / landmarks / skip link | **0 / 0 / 0** | all |
| Design system | Literal font sizes / radii / spacings outside tokens | **4,027 / 2,568 / 8,541** | 0 |
| | Raw `Pressable` / hand-built tab files / local card components / local KPI tiles | **1,576 / 86 / 163 / 67** | 0 |
| | Visual languages / menu definitions / component kits / type scales | **6 / ≥ 10 / 4 / 2** | 1 / 1 / 1 / 1 |
| | Mean design score desktop / phone; pages ≥ 80 | **58.9 / 56.6; 0** | ≥ 85; all |
| Performance | Phone FCP / LCP, signed-in (gzipped) | **11.1–12.0 s / 11.4–14.4 s** | ≤ 1.8 s / ≤ 2.5 s |
| | First-visit hops that blank | **81 of 94** | 0 |
| | Signed-in routes over the JS budget | **24 of 24** (505–652 KB) | 0 |
| | Routes with CLS > 0.1 (of 12 measured) | **4** (max 0.90) | 0 |
| | Phone TBT | **263–423 ms** | ≤ 200 ms |
| | Full reloads in navigation | **0 of 213** hops | 0 |
| Responsive | Page × width failures (85 pages × 7 widths) | **38 of 595** (worst at 1024: 14; 390: 9) | 0 |
| | Cross-platform OK cells (iOS / Android / installed web app checked) | **36 of 57 (63 %)** | 100 % |
| | Native conformance items passing | **3.2 of 7 (45 %)** | 7 / 7 |
| Security | Isolation leaks in 905 probes | **0** | 0 |
| | Safeguarding rules passing | **8 of 18** | 18 / 18 |
| | Authorisation policy failures (rules, not scoping) | **4** (LP-004, LP-005, LP-007, LP-008) + client guard gaps on 6 routes (RT-004) | 0 |
| | Authentication and session checks passing | **3 of 8** | 8 / 8 |
| Tests | App statement coverage over all source / over files the tests load | **16.8 % / 94.0 %** | ≥ 70 % all-source |
| | Go statement coverage | **72.3 %** | ≥ 80 % |
| | Component render tests | **0** | every real view |
| | P0/P1 that an existing test would have caught | **0 of 33** | — |
| | e2e running on the real build in CI | **0** (all on the sample build; parity skips) | all |
| Visual regression | Routes with snapshots on the real build | **0 %** (`visual.spec.ts` is sample-only and macOS-only) | 100 % served × web; key routes × native |
| **Quality** | Overall (raw / gate / final) | **43.1 / P0 cap 39 / 39** | 100 |

## 4. Verification record (template)

Each defect closed in `09` carries a record like this. The first three rows are the Principal's re-tests of open defects (still open, recorded as baselines).

| Defect | Action | Verifier (not the implementer) | Date | Platform(s) | Method and evidence | Result | Status |
|---|---|---|---|---|---|---|---|
| PV-001 | Baseline re-test | Principal | 2026-11-08 | Web 1440 | Real double-click on INV-000021 → payments 15 + 16 (`principal-verification/browser-retests.jsonl`) | Reproduced | **Open** |
| LP-001 | Baseline re-test | Principal | 2026-11-08 | API | Cash 1,600 on INV-000018 → 201, balance −100 | Reproduced | **Open** |
| AX-001 | Baseline re-test | Principal | 2026-11-08 | Web 320/375/390 | Fresh load h1 width 0 (`ax001-*.jpg`) | Reproduced | **Open** |
| … | Fix verification | | | | | Pass / Fail → reopen | |
