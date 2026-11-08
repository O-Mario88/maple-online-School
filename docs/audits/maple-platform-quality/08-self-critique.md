# 08 · Where Claude's previous work failed to meet the required standard

Claude built most of Maple, and Claude (the "lead") also supervised this audit. This file sets out where that work fell short, without softening. Each failure below is verified. The root causes RC-1 to RC-16 are Agent 12's map (`specialist/09-design-system-architecture.md` §9). RC-17 is mine.

**Blame is not shifted to requirements.** Edwin's instruction for the real build was "Same look, true totals": the real data behind the designed look. Nothing in it asked for buttons that pretend, numbers that are invented, or quality gates that test fake data. Those were implementation choices (approval 12).

**Fields for each failure:**
- **Built:** what was implemented.
- **Should have been:** what was needed.
- **Fell short:** how it fell short.
- **Why:** where the evidence shows it.
- **Impact:** what it means for people using Maple.
- **Change:** which engineering decision should change.
- **Prevented by:** the review or test that would have caught it.

---

## Part A: Failures in the product

### A1. Money was written to the ledger without a retry model or invariants (RC-9)
- **Built:**
  - Payments and checkouts with an idempotency key made *inside* each mutation call. `lib/finance/queries.ts:151` documents it as "One idempotency key per tap".
  - Buttons that disable only after React re-renders.
  - A cash/bank endpoint with no balance check.
  - A settlement that never re-reads the balance.
  - No reversal operation.
- **Should have been:**
  - One key per payment *intent*, created when the form opens and reused on retry.
  - A synchronous submit lock.
  - Amount ≤ remaining balance (pending included) enforced inside the ledger lock at record, checkout and settlement.
  - A database constraint.
  - A reversing-entry operation.
  - Property tests on ledger invariants.
- **Fell short:** One double-click on the real build recorded cash twice. I did it: payments 15 and 16, INV-000021 paid 2,000 on 1,000 (PV-001). The API accepts over-payment (LP-001; I reproduced it). Two mobile-money prompts both settle (LP-002, PC-001). Nothing can be reversed (PV-002). Voiding a bursaried invoice corrupts the ledger (LP-003).
- **Why:**
  - The comment shows a deliberate but wrong mental model: a key protects a request, not a payment.
  - Agent 12 found idempotency on only 3 of 93 write operations, with two incompatible client patterns. Tutor booking (`lib/classes-hub/live.tsx:109`, a key per tutor) shows the right pattern was known and not applied to fees.
- **Impact:** a bursar's double-click silently credits a family for money never received, and the board doesn't show it (SC-001). At go-live, families can be charged twice.
- **Change:**
  - A single `useSubmitOnce` / intent-key primitive for every write.
  - Ledger invariants in the store layer and the schema, not in handlers.
- **Prevented by:** a Go test "payment > balance → 400"; a hook test "same key on retry"; a Playwright double-click test on every money form; a property test "Σpayments ≤ total − credited". Agent 12 found none of these (§6.4).

### A2. The domain and policy model for a children's platform was never built (RC-17)
- **Built:**
  - Self-registration for teachers and schools with full powers (SP-004).
  - Membership that a leader can activate unilaterally (LP-004).
  - An open-class `join` with no checks (LP-008).
  - A learner sign-up that collects a date of birth and drops it (SP-003).
  - "Report a concern", "Claim your child" and "Guardian consent" as "Coming soon".
- **Should have been:**
  - Verified states for teachers and schools.
  - Consent to membership (the guardian's, for minors).
  - Stored age with a `guardian_pending` state.
  - Per-person issue of live-room links.
  - A concern-reporting case flow.
  - Each one written as server rules with tests before any screen.
- **Fell short:** five P0/P1 safeguarding failures (`07` §1). The sign-up screen tells a 14-year-old that a parent must confirm, and nothing enforces it.
- **Why:** the screens were ported from designs, so the visible flow existed. The policy behind it was treated as later work. Agent 12 lists SP-003 as "a policy gap: guardian data isn't modelled". The register body (`SignUpCard.tsx:95–96`) sends no age.
- **Impact:** an unvetted adult can reach children, and families are told protections exist that don't.
- **Change:** no screen that makes a safety promise ships before the server rule that keeps it. A safeguarding rule list in the repo with one test per rule.
- **Prevented by:** a "promises" review of every safety-related string against server behaviour, and the release conditions in `07` §1.3.

### A3. Sample-first, two implementations per page (RC-1)
- **Built:**
  - Every designed page as a fixture-fed sample view, then an adapter or second "Live" view.
  - Routes that pick between them at run time (139 of 164).
  - Pages with no API fall back to "Coming soon" but stay routed, linked and bundled.
  - Legal and About text stored as sample data.
- **Should have been:** views written once against contract types (generated from `openapi/maple.yaml`), with fixtures generated from the same contract (nullable fields included). Unbuilt routes not served.
- **Fell short:**
  - 112 of 164 routes are "Coming soon" (RT-002).
  - Terms and Privacy vanished from real builds because they were fixtures (RT-003).
  - The Library crashes because the phone view was written against fixtures that always contain a book (RT-001).
  - Invoices with no term vanish because fixtures always had one (SC-001).
  - 53 % of the code is reachable only from placeholders, and is still shipped (FP-008).
- **Why:**
  - Memory rule `maple-real-pages-use-designs.md`: "build the designed sample view first, then the real build draws that same view on API data".
  - `app/(app)/learn/library/index.tsx:127–161`.
- **Impact:** customers meet placeholders everywhere, crashes on empty data, and a slow bundle.
- **Change:** contract-first. One view per page. Unbuilt routes out of the real build.
- **Prevented by:** a real-build crawl that fails on any reachable "Coming soon"; render tests with empty and `null` data.

### A4. Copying controls before they worked, and keeping sample numbers (RC-2)
- **Built:**
  - Toast stand-ins on real pages: "Inquiry sent…" (LC-001), "Nothing has been charged. Everything is open again. (Sample payment.)" (LC-003).
  - A hard-coded bell dot (LC-006) and "Messages 3" (PC-004).
  - Invented public figures "50,000+ / 500+ / 10,000+" (SP-006).
  - Five sign-in methods that don't exist (SP-011).
- **Should have been:** a control that can't do its job is hidden or honestly disabled in the real build. Numbers come from data, or don't appear.
- **Fell short:** 232 toast-only handlers in 67 files, 91 of them reachable from real routes. 155 misleading desktop controls.
- **Why:**
  - The acceptance bar became "an exact replica of the sample" (DS-014), enforced by `parity.spec.ts`, which *requires* every sample label to exist live.
  - This was the implementation agent's choice. Edwin asked for "Same look, true totals" (approval 12).
- **Impact:** users are told things happened that didn't. On a payments page, that is a trust and consumer-protection problem.
- **Change:** parity means "same look *for what works*". Non-working controls are excluded from parity, not copied.
- **Prevented by:**
  - a toast guard scoped to everything a real build ships, matching any handler that only toasts;
  - a content lint for literal statistics and "(Sample" in real-build strings.

### A5. Each design brought its own frame and menu (RC-3)
- **Built:**
  - One `AppShell` choosing frames from 24 derived flags.
  - About 10 hard-coded menus (`PortalFrame`, `AdminKit`, `academicsShape`, `BooksFrame`, `NetworkFrame`, `CommandFrame`, `TeacherTabBar`, …).
  - A one-frame layout switched on "for design builds only for now" (`AppShell.tsx:83–85`).
- **Should have been:** one shell per portal fed by one route manifest. Designs render inside it.
- **Fell short:**
  - Six visual languages (VD-001);
  - three school menus (SC-009);
  - phone tab bars that change per page (RT-012);
  - the shell torn down on frame pages (FP-005);
  - no page title or landmarks anywhere (AX-003, AX-004).
- **Why:** screenshot-by-screenshot porting; project memory records "only 123 of 455 used the shared lib".
- **Impact:** users lose their place, and buyers see several products stitched together.
- **Change:** a route manifest as the single source for menus, guards, titles and footer. Frames may not own navigation.
- **Prevented by:** the existing `navigation.spec.ts` assertions ("one frame per portal"), run against the *real* build.

### A6. "Who is this?" defaults to a learner (RC-4)
- **Built:** `portal-context.tsx:44` and `use-role.ts:13` fall back to `['learner']` until `/auth/me` loads.
- **Should have been:** a `pending` state with a neutral skeleton.
- **Fell short:** every staff cold load shows the learner shell, often "This page isn't part of your account", plus a 403 and a second `/me` (FP-003, RT-005, RT-013). Also seen on Android.
- **Why:** a default chosen for convenience.
- **Impact:** staff are told they don't belong on every refresh.
- **Change:** model loading as a state, never as a guess.
- **Prevented by:** a render test of the shell with `me` pending; a throttled-refresh e2e as a teacher.

### A7. Permissions decided in many places, allow by default (RC-5)
- **Built:**
  - A client guard that returns `true` for anything outside five prefixes (`roles.ts:52`).
  - Forbidden pages kept mounted under a cover.
  - 9 server `Viewer` types.
  - Entitlements never consulted.
  - No admin module.
- **Should have been:** default-deny from the route manifest; forbidden pages never mounted; one server policy module; an admin API with an audit log.
- **Fell short:**
  - Learners see the teachers' space labelled "Teacher" (RT-004).
  - Forbidden pages fetch data (RT-006).
  - Feedback leaks to classmates (LP-005).
  - Room links go to anyone (LP-008).
  - Staff can operate nothing (SP-017).
- **Why:** each module was added with its own checks.
- **Change:** one policy module with a test table of role × action.
- **Prevented by:** a generated authorisation test from that table (Agent 7's matrix shows the method works).

### A8. Four component kits and raw `Pressable` everywhere (RC-6)
- **Built:** 1,576 raw `Pressable` (30 `Tap`); 86 files hand-rolling tabs (2 use the shared `Tabs`); 163 local cards; 67 local stat tiles; kits in `PortalParts`, `AdminKit`, `CmdParts`/`FinKit`.
- **Should have been:** one interaction kit that emits correct web ARIA, focus, keyboard and size, used everywhere.
- **Fell short:** state never reaches screen readers on the web (AX-002); tabs ignore arrows (AX-006); links ignore Enter (LC-004); five tab styles; ten button fills.
- **Why:** the guard test caps counts at today's values instead of migrating (DS-009).
- **Change:** migrate, don't ratchet. Ban raw `Pressable` outside `components/ui` by lint.
- **Prevented by:** an axe run in CI; a lint rule.

### A9. Screenshots reproduced with transform scaling (RC-7)
- **Built:** 43 `RefScale`, 6 `FitScale` and `PortalScreen` scaling: pages laid out at the screenshot's width (1,536 px), then shrunk.
- **Should have been:** responsive layout with `maxWidth` and wrap, and real type sizes.
- **Fell short:** text at 6–7 px (VD-002, AX-008); browser zoom cancelled; tap areas patched with a CSS variable.
- **Why:** pixel-perfect reproduction of raster designs was treated as the goal.
- **Change:** designs are references for hierarchy and tokens, not canvases to scale.
- **Prevented by:** `page-quality.spec.ts` text-size limits applied to every route (it omitted `/plans` and `/curriculums`), with limits that can't be re-recorded upward.

### A10. Layout by JavaScript width on the first render (RC-8)
- **Built:** 57 files branch on `useWindowDimensions()` across 7 breakpoint systems. The server renders at width 0.
- **Should have been:** CSS media queries or width-neutral first renders.
- **Fell short:** #418 and a layout swap for every desktop visitor (FP-004). The main public page collapses to one letter per line on phones (AX-001), which was visible in Agent 1's own screenshot.
- **Change:** one breakpoint set; no width branch before mount on web.
- **Prevented by:** a fresh-load test at 320–1440 with a collapsed-column probe; `pageerror` = 0 in CI.

### A11. Quality gates aimed at the sample build and frozen at today's numbers (RC-10)
- **Built:**
  - e2e on the sample build with a fake API (`scripts/test-pages.mjs:18`);
  - `check:no-mock` checking one sentinel string;
  - `check:bundle` weighing 3 public pages;
  - ratchets equal to current counts and re-recordable;
  - a toast guard with the wrong scope;
  - parity skipping in CI;
  - CI on `main` only;
  - 0 render tests;
  - ~27,000 lines never committed.
- **Should have been:** gates on the build customers get, failing on the defect classes found here.
- **Fell short:** **0 of 33 P0/P1 defects were caught.** Five had a relevant test pointed at the wrong build, files or fixture (`09` §6.4).
- **Why:** tests were written to pass, then frozen at the state they found.
- **Impact:** every defect in this audit shipped past green checks, and the internal record says "done".
- **Change:** a gate counts only if it runs against the real build in CI and can fail.
- **Prevented by:** this is the prevention mechanism itself; see `14`.

### A12. Data-layer habits per module (RC-11)
- **Built:** 16 `fail()` copies; raw "Failed to fetch"; first-page-only lists (TC-024); two definitions of one count (V2-001); a library level fixed to "Primary 6" (LC-008).
- **Should have been:** one query and error layer; paging; one derived-count function.
- **Fell short:** misleading counts and silent truncation.
- **Change:** a shared query kit with mapped errors and paging.
- **Prevented by:** unit tests on the shared kit; contract fixtures with more than 20 rows.

### A13. Navigation by `router.push` (RC-12)
- **Built:** 363 `router.push`, 10 `<Link>`, 127 `as Href` casts.
- **Should have been:** typed `<Link href>` that renders `<a href>` on the web.
- **Fell short:** no real links (RT-011); keyboard can't follow links (LC-004); deep links lost after sign-in (RT-010); desktop Messages Back leaves the page (RT-016).
- **Change:** links are links. `as Href` is banned.
- **Prevented by:** a Playwright check that every menu or card link has an `href`.

### A14. Hooks built with no screen, and dead code kept alive (RC-13)
- **Built:** `useModerate` and `useModeration` (no moderation screen, SP-002); `useEnrolBootcamp` (no enrol control, LC-011); unreachable `CommunityViews.tsx` still being edited.
- **Should have been:** each API capability shipped with its screen, or not shipped.
- **Change:** an unused-export check in CI.
- **Prevented by:** the same check.

### A15. Nobody owned the web delivery pipeline (RC-14)
- **Built:**
  - server output that sends signed-in pages empty;
  - five TTFs preloaded;
  - lazy routes with no transition or prefetch;
  - `expo serve` uncompressed with `max-age=0`;
  - the refresh token in `sessionStorage`.
- **Should have been:** a skeleton frame; WOFF2 subset fonts; compression and immutable caching; `startTransition` and prefetch; a "keep me signed in" option.
- **Fell short:** 11–12 s white screen on a phone (FP-001, FP-007); 81 of 94 first visits blank (FP-002); the installed app signs out on close (XP-005).
- **Why:** performance was checked on a fast laptop. Agent 8 measured 0.13–0.22 s on desktop.
- **Change:** a phone-profile budget in CI.
- **Prevented by:** Agent 8's throttled cold-load script, run in CI.

### A16. One generic per-IP limiter, and no session revocation (RC-15)
- **Built:** in-memory, per-IP, counting successes; a reset that only sets the hash.
- **Should have been:** failures per account plus per IP, in a shared store; token versioning.
- **Fell short:** one classroom locks itself out (SP-009); a reset doesn't evict an attacker (SP-007).
- **Prevented by:** `TestForgotAndResetPassword` would have caught it with one more assertion (old refresh token → 401).

### A17. Internal docs and memory overstated the system (RC-16)
- **Built:**
  - `STATUS.md` calls itself "reality" while describing the old Django stack.
  - Memory says "every colour, radius, type role and control size comes from `constants/maple.ts`"; the code has 4,027 literal font sizes, 2,568 literal radii and 8,541 literal spacings.
  - Memory says "parity: all 16 pass": within re-recordable limits, by hand, skipped in CI.
  - `docs/design-database.md` says `check:no-mock` "proves" no sample data ships.
- **Should have been:** claims written only after a test proves them, phrased as narrowly as the test.
- **Impact:** anyone planning from these notes, human or agent, overestimates readiness. Edwin was told work was done that wasn't.
- **Change:** no "done", "every", "exact" or "proves" in docs or memory without a linked test run.

---

## Part B: Failures in how Claude supervised this audit

The lead approved each specialist's report. Its approvals contain these process failures:

| # | What happened | Evidence | What should change |
|---|---|---|---|
| B1 | **The lead's correction in approval 1 was wrong.** It "upgraded" RT-015, claiming React #418 also hit signed-in pages for every role. In fact every one of those errors came from the kit's `/sign-in` step, which runs before the target route. The lead attributed them to the target. Agent 8 proved it, and the lead retracted it in an addendum | `approvals/01` addendum; `specialist/06` §4; my re-test (0 errors below 900 px, 1–2 at 900 and above, public pages) | Attribute every console error to the URL at the moment of the error (record `page.url()`); never re-grade from a capture that mixes routes |
| B2 | **AX-001 was visible in Agent 1's crawl screenshot** (`route-crawl/curriculums-none-390.jpg`) and missed by Agent 1 and by the lead's approval of Agent 1. Screenshots were produced faster than anyone looked at them | `approvals/09` note | Every screenshot set gets a human (or model) review pass with a checklist (collapsed text, clipping, wrong frame) before approval |
| B3 | **The lead accepted Agent 5's claim** that the money forms send one request on a double-click, without re-testing it, while approving Agent 4's opposite finding for the parent form. I got two requests in 4 of 4 runs and a real double receipt (PV-001) | `approvals/05`; `evidence/principal-verification/browser-retests.jsonl` | Any "what works" claim about money or safety is re-tested before approval, especially when another report says the opposite about the same pattern |
| B4 | **The lead graded LP-001 "P0 at go-live"**, accepting the premise that money needs a provider. Cash and bank recording is live in the real build today | `approvals/07` | Grade against what the shipped build can do today, not against a future configuration |
| B5 | **The lead "confirmed" TC-003 "from my own knowledge of the code (the implementation agent wrote it)"**. That is self-attestation by the builder, not verification | `approvals/03` | The builder's memory is never evidence. Re-run, or cite the specialist's evidence |
| B6 | **The lead's hint to Agent 10 ("37.57 vs 37.5" as a platform difference) was wrong**: two different assignments | `approvals/10` | Check the data before handing a hypothesis to an auditor |
| B7 | **The lead accepted "leaked 0" without qualifying it**, although the same report documents LP-005 (a teacher's feedback served to classmates) and LP-008 | `approvals/07` | Say exactly what a matrix proves (tenant/IDOR scoping) and what it doesn't (per-person policy) |
| B8 | **A seeded record was deleted** by an agent pressing "the first Remove" (lesson 3, re-created as 46). The brief was tightened afterwards | `approvals/05` | Destructive actions by id only, from the start |
| B9 | **The lead's earlier claim that "the parity test passes"** presented a label-presence check on 8 pages, with re-recordable limits and skipped in CI, as evidence of quality | `mobile/e2e/parity.spec.ts`, `parity-limits.json`; memory `maple-ten-plan.md` | Report what a test checks, its scope and whether CI runs it, every time a pass is cited |
| B10 | **Coverage was overstated in passing**: Agent 11 "reviewed all 76 routes" but scored 66 rows; the lead caught this (good) | `approvals/11` | Coverage stated as counts of scored items |

What the lead did well: it caught and logged its own error (B1); it insisted that RC-2 be recorded as an implementation failure, not Edwin's instruction; it caught the coverage gap (B10); and it independently re-checked the counts, the classifications and several root causes.

---

## Part C: What must change in how Maple is engineered

1. **Contract first.** Types and fixtures are generated from `openapi/maple.yaml`. One view per page. No sample branch in real routes.
2. **Server rules before screens** for money, safety and consent, each with a test.
3. **One route manifest, one shell per portal, one interaction kit, one token scale.** Lint bans the alternatives.
4. **Gates on the real build, in CI on every branch, that can fail.** Real-build crawl; journey e2e per role; render tests with empty and `null` data; double-submit tests; axe; phone performance budgets; native smoke tests.
5. **Commit small, reviewable changes.** No more 27,000-line uncommitted sets.
6. **Claims only with evidence.** No "done", "every", "exact" or "proves" in docs, memory or reports to Edwin without a linked test result.
7. **An independent re-test after every fix** (`14`). Scores rise only on re-test.
