# 16 · Implementation plan: from 39 to 10/10

**Status: approved by Edwin on 8 November 2026 ("Approve as recommended"),** together with the
recommended phase 0 decisions D1, D4, D5, D11, D12, D15, D16, D17 and D18 in §2. The later decisions
(D2, D2b, D3, D6–D10, D13, D14) are still open and are asked for before the phase that needs them.

It turns the audit's recommendation (`15`), roadmap (`11`), backlog (`12`) and release gates (`14`) into
the order I will actually work in, how each step is proven, and where Edwin decides. It replaces the
earlier "Maple 10/10 plan" order (Design 1–5, Functionality 1–4, Logic 1–4): the audit showed that
order put pages before the shared causes underneath them.

## 1. What 10/10 means, and what I can and can't deliver alone

**10/10 is the audit's own definition** (`01` Q20), verified by someone other than me:
- every served route works on web, the installed web app, iOS and Android;
- unbuilt routes are unreachable;
- every control does what it says and saves what it should, proven by tests on the real build in CI;
- 0 open defects (or Edwin's written acceptance of each remaining P3);
- WCAG 2.2 AA, checked with real screen readers;
- phones fast in the field (p75 LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1);
- 100 % token and component compliance enforced by lint;
- every safeguarding rule tested on the server;
- 100 % audit coverage;
- an independent re-audit that confirms all of it.

**What I can take it to on my own: about 90.** That is phases 0–3 below. All of it is code, tests and
checks I can run here.

**What only Edwin can arrange: the last 10 points.** The evidence for 95–100 comes from outside this
machine:
- a penetration test;
- a data-protection review under Uganda's Data Protection and Privacy Act;
- real screen-reader testing (I can do part of it with VoiceOver on the iOS simulator);
- release builds on real low-end phones;
- a payment provider's sandbox;
- production hosting with real-user monitoring;
- usability sessions with schools and families;
- a load test;
- two stable release cycles.

I will prepare all of these, but I can't produce them.

## 2. Decisions I need first

From `15` §5, grouped by when each blocks work. My recommendation is in bold.

### Before phase 0 (they block the P0 fixes)

| # | Decision | My recommendation |
|---|---|---|
| D5 | Children's accounts | **For now, no learner under 18 signs up alone: schools invite them (or a parent claims them later). Remove the false "a parent must confirm" promise.** The full consent flow comes in phase 3 |
| D1 | May parents join or watch live classes? | **No, for now.** A logged, camera-off observer link can come later if schools ask |
| D4 | Verifying teachers and schools | **Self-registered teachers and schools start unverified, with no posting, school creation, inviting or class joining.** Maple staff verify them (by API in phase 0, by screen in phase 3) |
| D11 | Two dev dependencies: `@testing-library/react-native` and `axe-core` | **Approve both.** They are how the new gates work |
| D12 | Rebuild the design database | **Rebuild now** (it holds audit residue), then again whenever a migration lands |
| D15 | Committing | **Let me commit each finished task on a working branch, and open one pull request per phase** for you to review. Today about 27,000 lines are uncommitted; phase 0 starts by committing them in reviewable pieces |
| D16 | Independent re-checks | **Allow one fresh audit agent at the end of each phase** (one at a time, as in the audit) to re-test that phase. Without it, I'd be marking my own work, which the audit showed doesn't work (`08` B5) |
| D17 | The "sample page first" rule in my project notes | **Replace it.** It caused most of the "Coming soon" and fake-button defects (`08` A3, A4). The new rule: one implementation per page, on API-typed data, matching the design's look for everything that works. Controls that can't work yet are hidden, not copied |
| D18 | Terms of Service and Privacy Policy | **I write plain-language drafts marked "draft for legal review"**; your lawyer approves the text before anything is published to real users |

### Before phase 1

| # | Decision | My recommendation |
|---|---|---|
| D2 | Ship "Coming soon" pages at all? | **Never.** Unbuilt routes aren't served or linked |
| D10 | Web hosting | A host with brotli/gzip, HTTP/2 and immutable caching. **Pick one before phase 1 ends**; I'll make the build work on it |
| D13 | Dark mode | **Light only for now**, and delete the unused dark tokens |

### Before phases 2 and 3

| # | Decision | My recommendation |
|---|---|---|
| D6 | Attendance model | **Ask two partner schools:** per-lesson registers, or one daily register owned by the class teacher. I'll build whichever they choose |
| D7 | Moderation | **Hold adults' comments on learner spaces for moderation.** School leaders moderate their own schools; Maple moderates everything |
| D8 | Public claims and content | **Only real figures from data, only UNEB until other curricula exist, real licensed local photos, and no testimonials without written consent** |
| D9 | Pricing, plans, provider | Prices, trial length, what locks when a trial ends, and which mobile-money provider. **Until then, no plan buttons and nothing locked** |
| D14 | Staff portal scope | **For launch: moderation, verification, users, schools, payments (read-only), plan grants and an audit log.** The finance suite later |
| D3 | Higher-education network | **Defer it**, and take its screens out of real builds until the school product passes the release gates |
| D2b | The 116 placeholder routes | **Route by route: build or delete.** I'll bring a list with my suggestion for each at the start of phase 3 |

## 3. How I will work

1. **One task at a time, in the order below.** No parallel work.
2. **Test first.**
   - Each task starts with a test that fails because of the defect: a Go test, a render test or a Playwright test on the real build.
   - Then the fix makes it pass.
3. **Proven on every platform the defect names.** That means web at 1440 and 390, the iOS simulator, the Android emulator, and the installed web app where relevant.
4. **Gates first.**
   - Phase 0 begins by turning the audit's scripts into tests that run on the real build in CI on every branch: crawl, links, double-submit, wrong-role flash, navigation, axe and responsive.
   - Today's defects show up as known failures, and each fix turns one green.
   - Limits only ever go down; nothing is re-recorded upward.
5. **Small commits**, one per task, with plain-sentence messages describing the behaviour (with D15).
6. **No claims without evidence.**
   - Progress notes to Edwin list the test runs behind each "done".
   - Docs and project notes are written only after a test proves the claim, and no wider than the test (`08` A17).
7. **Scores move only after an independent re-test** at the end of each phase (D16).

## 4. Phases

Task IDs are in `12`; gates are in `14`.

### Phase 0a: the safety net (before any fix)

| Order | Task | What it means |
|---|---|---|
| 1 | Rebuild the design database (D12) | A clean, known starting state |
| 2 | T-15a | Commit the current work in reviewable pieces. Run CI on every branch |
| 3 | T-28 (report mode) | Move the audit scripts into `mobile/e2e/real/` and run them on the real build in CI: crawl (G3), link pass and control exercise (G4), double-submit on money forms (G5), wrong-role flash sampler (G11), navigation filmstrip (G10), axe sweep (G13) and responsive probe (G15). They report today's numbers rather than failing the build |
| 4 | T-28a (start) | Add the testing library, plus the first render tests: the Library with an empty hub, and the shell with a pending identity |
| 5 | Content and toast guards (G22) | Widen the toast guard to every file a real build ships, and add a content lint for invented figures and "(Sample" |

**Exit:** the CI dashboard shows the audit's baseline numbers from the real build. Every P0 has a failing test.

### Phase 0b: stop the harm (Category A)

| Order | Task | Fixes | Platforms proven |
|---|---|---|---|
| 1 | T-01 submit-once primitive, one key per payment intent; "Record a payment" on the phone fees board (added 2026-11-09) | PV-001, PC-001, TC-002, SC-002 (client), SC-018 | Web, iOS, Android |
| 2 | T-02 server balance guards, settlement re-check, database constraint | LP-001, LP-002 | API + web |
| 3 | T-36 (first part): payment reversal API; void with a bursary refused or reversed | PV-002, LP-003 | API |
| 4 | T-03 live-room links only to enrolled learners and verified staff; no links in lists (D1) | LP-008, PC-012 | API + all clients |
| 5 | T-04 membership needs the invitee's own acceptance | LP-004 | API |
| 6 | T-11 verified state for teachers and schools (D4) | SP-004 | API + sign-up screens |
| 7 | T-14 interim: no under-18 self-sign-up, date of birth stored, false promise removed (D5) | SP-003 | Web, iOS, Android |
| 8 | T-30b (first part): teachers' feedback returned only to its learner and the asking teacher | LP-005 | API |
| 9 | T-05 Terms and Privacy (D18, after legal approval) | RT-003 | All four |
| 10 | T-06 stop serving and linking every placeholder; real 404s; `/design-system` dev-only; "Report a concern" links removed until phase 3 | RT-002 (exposure), RT-007, RT-008, VD-012, V1-001 (links) | Web + native |
| 11 | T-07 delete fake success, hard-coded badges and dots, invented figures, non-existent sign-in methods; honest recovery errors | LC-001, LC-003, LC-006, PC-004, SP-006, SP-010, SP-011 | All four |
| 12 | T-09 Library crash; T-10 Curriculums collapse | RT-001, AX-001 | All four, incl. real iOS Safari |
| 13 | T-08 marketing footer out of tools; trial strip without layout shift | VD-004, FP-006 | Web |
| 14 | T-12 WOFF2 fonts, no TTF preload; T-13 compression and caching (local proxy until D10) | FP-007, FP-001 (part) | Web |

**Exit gates:**
- G1: 0 P0.
- G5: money integrity 100 %.
- G6: the five safeguarding conditions.
- G3: no reachable placeholder.
- G22: content honesty.
- Release blockers B1–B7 and B9–B11 closed. B8 ("Report a concern" and moderation screens) closes in phase 3; B12 (school data) in phase 2; B13 (phone white screen) and B14 (sessions and rate limits) in phase 1.

At this point a closed adults-only pilot becomes possible (`14`).

**Independent re-test. Projected score: about 50.**

### Phase 1: foundations (Category B, shared causes)

| Order | Task | Removes |
|---|---|---|
| 1 | T-22 one token scale, lint in warn mode, ratchets that only go down | RC-7 tokens; DS-007, DS-009 |
| 2 | T-18 `Tap` primitive: correct `aria-*`, `<a href>` links, focus ring, hit size | RC-6; AX-002, LC-004, RT-011, XP-009 |
| 3 | T-19 Button, IconButton, Link, Tabs (arrow keys), Segmented, Chip, SubNav, Menu | AX-005, AX-006, VD-010 |
| 4 | T-20 Card, PageHeader, KpiCard, DataTable, states (empty, error, not found, forbidden, offline, skeleton), one toast region, formatters | VD-011, AX-011, RT-009, PC-009, VD-016 |
| 5 | T-21 Field family, Form, Sheet and Dialog with native date pickers and keyboard avoidance | AX-020, VD-005, XP-008 |
| 6 | T-15 route manifest: menus, phone tabs, default-deny guard, page titles, 404s from one list | RC-3, RC-5 (client), RC-12; RT-004, RT-012, AX-003 |
| 7 | T-16 one `PortalShell` per portal: landmarks, skip link, safe areas, status bar; frames lose their own menus | VD-001, FP-005, AX-004, XP-001, XP-002 |
| 8 | T-17 pending identity: never the learner shell for staff | RC-4; FP-003, RT-005, RT-006 |
| 9 | T-23 remove `RefScale`/`FitScale` scaling; T-24 three breakpoints, no width branch on first render | AX-008, VD-002, FP-004, AX-009, SP-014 |
| 10 | T-25 server-rendered skeleton, one round trip for the session; T-29 transitions, prefetch, `?next=` after sign-in, "Keep me signed in" | FP-001, FP-002, RT-010, XP-005 |
| 11 | T-26 session revocation; T-27 failure-based, per-account rate limits | SP-007, SP-009 |
| 12 | T-30 iOS deep links; installed-web-app manifest and icons | XP-004, XP-006, XP-007 |
| 13 | T-30b one server policy module with a role × action test table | RC-5 (server); DS-012, LP-006 hook |
| 14 | T-28 gates switched to failing mode; T-28b contract fixtures and drift check | RC-10; DS-009, DS-010, DS-023 |

**Exit gates:**
- G9: phone FCP ≤ 1.8 s and LCP ≤ 2.5 s, lab.
- G10: 0 blank hops.
- G11: 0 wrong-role frames.
- G12: interim bundle budget.
- G13: axe 0 critical or serious on the kit gallery and the shell.
- G17: 0 lint errors in migrated directories.
- G21: contract drift 0.
- The kit and shell look the same on iOS and Android, checked by screenshots.

**Independent re-test. Projected score: about 60–65.**

### Phase 2: correct data and one look (Categories B and C)

**First, the school-data logic:**

| Order | Task | Fixes |
|---|---|---|
| 1 | T-31 attendance model (D6); totals per learner | TC-005, SC-004 |
| 2 | T-32 assignments target a class; edit, publish later, delete; paged marking queue | TC-007, TC-008, TC-024 |
| 3 | T-33 term-mark locks per learner; "Prepare" skips the unmarked; real report-card document | TC-001, TC-010, VD-015 |
| 4 | T-34 invoices need a term and are unique per term; one fees page; bursary line | SC-001, SC-002, SC-003, SC-008 |
| 5 | T-36 (rest): reversal screen and refunds | PV-002, LP-012 |
| 6 | T-35 notifications on report publishing; messaging gaps | SC-013, TC-011, PC-010 |

**Then every served page moves onto the shell and kit, one portal at a time.** Each page loses its
separate sample version (one implementation) and follows the redesign specs in `13`:

| Order | Task | Portal |
|---|---|---|
| 1 | T-37 | Learner |
| 2 | T-38 | Teacher |
| 3 | T-39 | Parent, with a real child switcher |
| 4 | T-40 | School, with Fees & Finance as the template |
| 5 | T-42 | School Network: teacher questions, learners seeing feedback, saved posts, school posting |
| 6 | T-41 | Public site: a real home page, honest content (D8) |

**Per portal, done means:**
- its journeys pass on the real build;
- visual snapshots at 390 and 1440 on web;
- screenshots on iOS and Android;
- axe clean;
- every route ≥ 75 on the design rubric (aiming for 80).

**Exit gates:**
- G2: 0 P1 in critical journeys.
- G8: all 48 journeys on web, the key 12 on iOS and Android.
- G13 on every served route.
- G15: 0 responsive failures.
- G16 on key routes.
- G20: render tests for every real view; app coverage ≥ 70 % over all source.

**Independent re-test. Projected score: about 70–78.**

### Phase 3: complete the product (Category C)

| Order | Task | Depends on |
|---|---|---|
| 1 | T-43 staff back office: API and screens for moderation (posts, comments, library), verification, users, schools, payments, plan grants and an audit log | D7, D14 |
| 2 | T-47 "Report a concern" as a case flow into the staff queue | T-43 |
| 3 | T-44 guardian consent, replacing the phase 0 interim | D5, legal text |
| 4 | T-45 parent linking by school-issued claim code | — |
| 5 | T-46 plans and payments with the provider's sandbox; entitlements enforced on the server | D9, provider contract |
| 6 | T-50 live classes: enrolment, hosting, join, and the parent policy | D1 |
| 7 | T-48 build or delete each placeholder route | D2b |
| 8 | T-49 higher-education network, only if kept | D3 |

**Exit gates:**
- G1 to G22 green in CI.
- Every served route functional on all four platforms.
- Journey e2e per role on web in CI, with the simulator and emulator checklist run each release.
- G18: design score ≥ 80 on every route, mean ≥ 85.
- Audit coverage ≥ 90 %, including iOS for every role.

**Independent re-test. Projected score: about 85–90.**

### Phase 4: evidence for 95+ (Edwin arranges, I prepare)

| What | Who | My part |
|---|---|---|
| Release builds (EAS) measured on a low-end Android phone on 3G | Edwin (accounts, a device) | Build profiles, the measuring scripts, fixing what they find |
| VoiceOver, TalkBack and NVDA testing | Edwin (or a tester) for NVDA and real devices | VoiceOver on the iOS simulator and TalkBack on the emulator for the 10 key journeys; checklists |
| Penetration test; `npm audit`, `govulncheck` | An external firm; the scans I can run | Running the scans, fixing findings, a security brief for the firm |
| Data-protection review | Edwin's lawyer | A data map (what is stored, why, for how long, who sees it) |
| Payment provider end to end | Edwin (contract) | Sandbox tests with webhook replay and failure cases |
| Production hosting with real-user monitoring | Edwin (D10) | Wiring the monitoring and a 28-day report |
| Usability sessions with learners, parents, teachers and bursars | Edwin (recruiting) | Session scripts and fixing what they find |
| Load test | Me, against a staging copy | The test and the fixes |
| Two stable release cycles | Both | Visual-regression baselines on 4 platforms; no reopened defects |

**Projected score: 95+**, once `01` Q19's evidence is complete.

### Phase 5: the 10/10 verification

An independent re-audit against `01` Q20, run the same way as this audit:
- one agent at a time;
- evidence for every claim;
- coverage counted separately from quality.

**100 is awarded only if every criterion is verified.**

## 5. Projected scores by phase

These are projections, not promises; each column counts only after its independent re-test.

| Dimension (weight) | Today | After 0 | After 1 | After 2 | After 3 | After 4–5 |
|---|---|---|---|---|---|---|
| Functionality (20) | 44 | 52 | 55 | 75 | 92 | 100 |
| Product logic (10) | 39 | 60 | 65 | 88 | 95 | 100 |
| Visual design (12) | 58 | 62 | 70 | 82 | 88 | 100 |
| Design-system consistency (10) | 36 | 38 | 70 | 92 | 95 | 100 |
| Frontend performance (12) | 22 | 40 | 72 | 78 | 82 | 100 |
| Navigation (8) | 53 | 62 | 85 | 90 | 94 | 100 |
| Responsive and mobile (7) | 64 | 70 | 85 | 90 | 93 | 100 |
| Accessibility (7) | 41 | 44 | 75 | 85 | 88 | 100 |
| Security and safeguarding (9) | 39 | 70 | 80 | 85 | 92 | 100 |
| Architecture and testing (5) | 42 | 55 | 75 | 88 | 92 | 100 |
| **Weighted overall** | **39** | **≈ 54** | **≈ 70** | **≈ 84** | **≈ 91** | **100** |
| Gate that applies | P0 → 39 | P1 → 69 | P1 → 69 | coverage → 79 | none | none |
| **Expected final** | **39** | **≈ 54** | **≈ 69** | **≈ 79** | **≈ 90** | **100** |

The gates explain the lower expected finals:
- **After phases 0 and 1:** P1s in critical journeys remain, which caps the score at 69.
- **After phase 2:** the payment provider, live classes and staff tools are still untested, which caps it at 79.
- **After phase 3:** the cap is lifted, but 95+ waits for phase 4's outside evidence.

## 6. Size and order

The audit's estimates for one experienced engineer:

| Phase | Effort |
|---|---|
| 0a + 0b | 3–4 weeks |
| 1 | 6–10 weeks |
| 2 | 6–8 weeks |
| 3 | 8–16 weeks, depending on the decisions |
| 4 | 2 release cycles |

I work through it one task at a time. The calendar time depends mostly on how quickly the decisions in
§2, legal text, hosting and the payment provider arrive. **Your review points are the end of each phase:**
I bring the re-test report and the new scores, and you decide whether to go on.

## 7. Risks, and how the plan handles them

| Risk | Handling |
|---|---|
| Money migrations damage data | Back up and reconcile the trial balance before and after each one; the constraint lands only after negative balances are reconciled |
| The shell rewrite changes every page | Visual snapshots of every route before phase 1; migration portal by portal, never all at once |
| A default-deny guard hides a real page | The crawl asserts every served route opens for its owner |
| Removing scaling changes layouts everywhere | Screenshot diffs at 390 and 1440, plus native screenshots, per route |
| Gates become green by lowering the bar | Limits only descend; no re-recording upward; the independent re-test is the judge |
| Building pages nobody needs | D2b: build or delete is decided route by route before phase 3 |
| My own optimism | No "done" without a test run; one independent re-test per phase; the builder's memory is never evidence |

## 8. What I need from you to start

1. Approve this plan, or tell me what to change.
2. The phase 0 decisions: D1, D4, D5, D11, D12, D15, D16, D17, D18.
3. Then I start with phase 0a step 1, rebuilding the design database, and report back at the end of
   phase 0 with the independent re-test.
