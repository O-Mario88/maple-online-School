# 01 · Executive verdict

**Principal Red-Team Audit Agent · 8 November 2026 · branch `app-mock-screens` at `33cd6fb` plus ~350 uncommitted files.**

The specialists audited the real build on `localhost:8098` (what a customer gets), the sample build on `:8083`, the design API on `:8088`, and (Agent 10) the iOS simulator and Android emulator. I re-tested every P0 and 21 P1s myself. I did not rely on the lead's approvals: the lead is the same AI agent that built most of this product. Evidence for my re-tests is in `evidence/principal-verification/`.

## The verdict in one table

| Measure | Value |
|---|---|
| **Quality of implementation, raw weighted** | **43.1 / 100** (4.3 / 10) |
| Gate that applies | **Unresolved, confirmed P0 → overall capped at 39** (the P1, coverage and "no independent verification" gates also apply but cap higher) |
| **Quality of implementation, final** | **39 / 100 (3.9 / 10)** |
| **Audit coverage** | **76 %** of the real application inspected and verified (method in §3) |
| **Release readiness** | **Not releasable.** Not production-ready, not enterprise-grade, not safe to onboard children or take money. |
| Open defects (distinct, after merging duplicates) | **204**: **7 P0**, 38 P1, 106 P2, 53 P3 (`09-defect-register.md`) |
| Edwin's question, "rate the work out of 10" | **3.9 / 10** |

The 7 P0 records are five separate problems:

1. **Money is recorded wrong today.** One double-click on the real build's "Record payment" recorded the cash twice (PV-001). I did it on an audit invoice: payments 15 and 16, so INV-000021 shows UGX 2,000 paid on a UGX 1,000 invoice. The API also accepts a payment larger than the balance (LP-001; I reproduced it: 201, balance −100). No payment can be reversed (PV-002, P1), and the Fees & Finance board doesn't even show the new payments (SC-001). This needs no payment provider, so it is a defect now, not "at go-live".
2. **Mobile money will over-collect at go-live.** A double tap on the parent's "Send payment prompt" sends two charges with two keys (PC-001; re-tested: 2 POSTs, 2 keys). Settlement never re-checks the balance (LP-002), so both charges settle. Only the sandbox switch stops it today.
3. **Any signed-in stranger can get the link to a children's live class.** `POST /open-classes/{id}/join/` has no identity, role or enrolment check (LP-008; code at `api/internal/openclasses/openclasses.go:220`). Anyone can self-register as a "teacher" with no checks or activation (SP-004, SP-015).
4. **An unverified, self-registered "school" can attach any existing user, including a child, as an active member without consent, then bill the family** (LP-004).
5. **The under-18 guardian check is only words on a screen** (SP-003). A 14-year-old is told a parent must confirm, but the account works at once. No date of birth is stored anywhere in the schema (re-checked), so no age rule can ever be enforced. The Terms and Privacy Policy the sign-up says you agree to are "Coming soon" (RT-003).

## The most serious shortcomings

| # | Shortcoming | Evidence |
|---|---|---|
| 1 | Money integrity: double-recorded cash, over-payment, double mobile-money settlement, no reversal, payments invisible on the board | PV-001, LP-001, LP-002, PC-001, PV-002, SC-001, LP-003 |
| 2 | Safeguarding: open live-room links, consent-free membership, cosmetic under-18 check, unverified teachers and schools, no staff moderation screen, "Report a concern" is "Coming soon", private feedback served to classmates | LP-008, LP-004, SP-003, SP-004, SP-002, V1-001, LP-005 |
| 3 | Two-thirds of the product is a placeholder: 112 of 164 routes show "Coming soon"; Maple staff have 3 working pages of 33 and no back-office API | RT-002, SP-017, SP-012 |
| 4 | Phones get a white screen for 11–12 s on every signed-in page (20–22 s as served today), then a 300 ms blank on every first visit | FP-001, FP-007, FP-002 |
| 5 | Fake success: buttons claim things happened that didn't ("Inquiry sent", "Nothing has been charged. Everything is open again. (Sample payment.)"), hard-coded badges, invented public figures | LC-001, LC-003, LC-006, PC-004, SP-006 |
| 6 | Core school logic is wrong: one attendance mark per learner per day overwrites other classes' registers, school attendance totals are invented, assignments can't target a class, one published report locks a whole class's marks, billing twice bills twice | TC-005, SC-004, TC-007, TC-001, SC-002 |
| 7 | Six visual languages in one product, four component kits, ~10 hard-coded menus, text scaled down to 6–7 px | VD-001, DS-006, DS-003, AX-008, VD-002 |
| 8 | The quality gates test the sample build, freeze today's numbers and render no component: 0 of 33 P0/P1 defects were caught by an existing test | DS-009, DS-010, `specialist/09…` §6.4 |
| 9 | Crashes and collapses on phones: the learner Library crashes on web, iOS and Android; the main public page renders one letter per line | RT-001, AX-001 |
| 10 | Public front door: no home page, sign-in methods that don't exist, false figures ("50,000+ learners" against 16), no legal pages | SP-001, SP-011, SP-006, RT-003 |

## 1. What I re-tested myself

Method key: **B** = my own Playwright run on the real build with system Chrome; **A** = my own API calls with the audit kit; **C** = I re-read the code; **W** = a live write through the product, logged in `evidence/principal-verification/writes.jsonl`. Every other piece of evidence is in `evidence/principal-verification/` (`browser-retests.jsonl`, `api-retests.txt`, `code-retests.txt`, `isolation-probes.txt` and the screenshots).

### P0 and P0 candidates

| ID | Method | Result | Verdict |
|---|---|---|---|
| LP-001 over-payment | W: cash 1,600 on audit INV-000018 (balance 1,500) | 201, RCT-000014; paid 2,100 on 2,000, balance −100, "paid" | **Confirmed; severity changed**: P0 *now*, not "at go-live" |
| LP-002 settlement over-collects | C: `finance/handler.go:455` checkout ignores pending payments; `store.go:354–443` Confirm/settle never re-read the balance. A: INV-000020 paid 8,000 on 4,000 | Logic as reported; settlement not re-executed | **Confirmed** (code + ledger state). Counted as an unresolved P0 |
| PC-001 double tap starts two charges | B: parent `/fees`, double-click "Send payment prompt", checkout POST held and aborted | 2 POSTs, 2 different keys. `queries.ts:151` says "One idempotency key per tap": the wrong model, written down on purpose | **Confirmed; severity changed P1 → P0** (same chain as LP-002) |
| SP-003 under-18 check | C: `SignUpCard.tsx:95–96` register body; grep for "birth" in `api/db/migrations` and the baseline | No date of birth or class sent; no column anywhere | **Confirmed; severity changed P1 → P0** |
| LP-004 consent-free membership | C: `institutions/handler.go` `updateMembership` (≈249–273) | A leader may PATCH `status: active`; the invitee's `accept` is optional | **Confirmed (code); severity changed P1 → P0** |
| LP-008 live-room links | A: parent sees 10 sessions, 10 links (hosts `live.maple.school`, `meet.google.com`). C: open-class `join` has no check at all | As reported, and wider: *any* signed-in account | **Confirmed; severity changed P2 → P0** for the open-class part |
| **PV-001 (new)** | B ×4: school "Record payment" double-click with the POST held → 2 POSTs, 2 keys each time. W: real double-click on audit INV-000021 | Payments 15 and 16 created; paid 2,000 on 1,000; the board still says UGX 3,060,000 collected | **New P0** |
| **PV-002 (new)** | C: OpenAPI and router | `/finance/payments/{id}/` is GET only; no reverse, void or refund | **New P1** |

### P1 sample (21 findings graded P1 at the end, across every area; FP-004, a P2, is included for the #418 contradiction)

| ID | Method | Result | Verdict |
|---|---|---|---|
| RT-001 Library crash on phones | B 390 | "This page couldn't load" (`rt001-learn_library-student-390.jpg`) | Confirmed |
| RT-002 "Coming soon" share | My recount of `route-crawl/crawl.json` + 6 live routes | 112 / 43 / 6 / 2 / 1 exactly; all 6 live routes "Coming soon" | Confirmed |
| RT-003 legal pages | B | `/terms`, `/privacy`, `/about`, `/welcome`, `/help` "Coming soon"; sign-up says "By creating an account, you agree to our Terms of Service and Privacy Policy." | Confirmed |
| LC-001 fake "Send Inquiry" | B, network watched | Toast "Inquiry sent to Greenhill Academy. They see only what you sent." and 0 non-GET requests | Confirmed |
| LC-003 fake plan purchase | B | "…Nothing has been charged. Everything is open again. (Sample payment.)" and 0 requests | Confirmed |
| TC-001 term marks locked | C `reports/store.go:145–165` | Any entry with a published report aborts the whole batch | Confirmed |
| TC-006 feedback never shown | C | Only `lib/network/review-hook.ts` calls `useAnswers` | Confirmed |
| TC-007 no class targeting | A | 5 assignments visible to the learner, all `target_group: null`, including both audit duplicates | Confirmed |
| SC-001 invoices vanish | A + C + B | Audit invoices `term: null`; `fees-overview.ts:206` keeps `inv.term === f.term`; board unchanged after my 2 receipts | Confirmed |
| SC-004 attendance totals | C `attendance-day.ts:36–45` | `flatMap` over every class's marks | Confirmed |
| SP-004 self-registered teacher | C | `selfServiceRoles` has teacher and institution; `IsTeacher` trusts `v.Role == "teacher"` | Confirmed |
| SP-007 reset keeps sessions | C | `resetPassword` only calls `SetPassword` | Confirmed |
| SP-009 per-IP limit | C | `ratelimit.go` counts every request per IP | Confirmed (not re-run: it would lock out every agent for a minute) |
| SP-017 no back office | A as ADMIN | `/institutions/` count 0; finance summary 403 | Confirmed |
| LP-005 feedback to classmates | A as STUDENT | `shown: all`, Mary N.'s feedback "Well explained — you named chlorophyll…" | **Confirmed; severity changed P2 → P1** |
| FP-001 / FP-007 empty page, fonts | curl | `#root` holds an empty Suspense boundary; 5 `.ttf` preloads | Confirmed |
| FP-004 #418 | B, 12 loads | 1–2 errors at 900 and 1440 px, 0 at 390 and 899 | Confirmed |
| AX-001 one letter per line | B fresh load 320/375/390 | h1 width 0, height 1,360 px at all three | Confirmed |
| VD-001 six languages | B screenshots | `/`, `/learn/live`, `/network`, `/plans` in four different frames; `/plans` carries the old logo lockup | Confirmed |
| DS-009 frozen ratchet | C | `CEILING` equals today's counts | Confirmed |
| V1-001 "Report a concern" | B | "Coming soon" | Confirmed |

Also re-tested (P2): RT-004 (a learner on `/network/teaching` is labelled "Teacher" with "Ask My Learners"), VD-012 (`/design-system` served to a learner), LP-007 (a parent's comment is published and served to a learner), LP-006 (only `main.go` imports `internal/access`) and FP-005 (the learner menu disappears after opening `/network`). All confirmed.

### The three "what works" claims

| Claim | My test | Verdict |
|---|---|---|
| **No data leaks across people and schools** (Agent 7: 880 cells, "leaked 0") | 25 probes of my own outside Agent 7's matrix: other families' payments and invoices, submissions, reports, threads, statements, another school's summary as the registrar, signed-out lists (`isolation-probes.txt`) | **Partly true.** IDOR and tenant isolation hold: 0 of 25 returned anyone else's record. But "no leaks across people" is false as stated. LP-005 serves one child's private feedback to classmates. LP-008 hands children's live-room links to any account. The matrix counted 0 leaks because those were tested outside it |
| **The payment double-tap** (Agent 5: money forms send one request on a double-click; Agent 2: tutor booking charged once) | Parent pay: 2 POSTs, 2 keys. School "Record payment": 2 POSTs in 4 of 4 runs, and one real double receipt | **Not reproduced for school payments; contradicted.** Agent 5's single request was a race the UI won once. Tutor booking (per-tutor key, `lib/classes-hub/live.tsx:109`) is the only correct pattern in the app |
| **The shell never does a full reload** | Menu walks as learner, teacher and school, with a window marker and a document-request counter | **Confirmed**: 0 document loads in 25 hops, markers kept. But "never reloads" is not "never rebuilds": the learner's menu vanishes on `/network` and the school frame swaps on `/admin/academics` (FP-005) |

### Contradictions between reports, resolved

| Contradiction | Resolution |
|---|---|
| **PC-001 graded P1 vs LP-002 graded "P0 at go-live"** | One defect chain: a client that makes a new key per tap (PC-001), a checkout that ignores pending payments, and a settlement that never re-checks (LP-002). Two prompts alone move no money, which is why Agent 4 said P1. Agent 7 proved both settle. **Both are P0.** |
| **Do "P0 at go-live" defects count as unresolved P0s today?** | **Yes**, for three reasons. (1) The defect is in code that ships; going live is a configuration change, not a code change. (2) The score measures the implementation, not the environment. (3) The question is moot: PV-001 and LP-001 are P0 today without any provider, so the 39 cap applies either way. |
| **RT-015 (P3, #418 on public pages) vs FP-004 (P2) and approval 1's correction** | Agent 8 is right and the lead's correction was wrong. #418 happens on public pages from exactly 900 px. My 12-load re-test: 0 errors at 390 and 899, 1–2 at 900 and 1440. Signed-in pages are sent empty and can't mismatch. **RT-015 is merged into FP-004 (P2, for the visible stretched-phone-layout swap).** |
| **"The parity test passes" (lead, `mobile/e2e/parity.spec.ts`) vs RT-002 / VD-001** | No contradiction, because the test checks something else. It covers **8 pages of 164**. It only checks that labels from the sample appear on the live page, so it *requires* non-working sample buttons to be copied (RC-2). It allows up to 8 missing labels per page (`parity-limits.json`), its limits can be re-recorded, and it **skips in CI**. "Passing" is not evidence of function or design quality. |
| **Design ~59 vs functionality** | Agent 11 scored only the 76 working routes (66 rows): how they *look*. "Coming soon" appears once in that table, as a tidy card (58). Functionality is dominated by the 68 % of routes that are placeholders. Both are right; they measure different things. In my per-route scorecard (`03`), placeholders are capped at 10 overall. |
| **Agent 5: payments send one request vs PC-001: two** | Two requests, contradicted above (PV-001). |
| **LP "leaked 0" vs V3-001 / LP-005** | See "what works" above: tenant isolation holds; per-person privacy does not. |

## 2. Scoring

### Method

- Each dimension has a stated formula over measured inputs; inputs come from the specialists' data or my re-tests.
- Scores are kept to one decimal and never rounded up.
- **My additional rule:** a dimension that contains an unresolved, confirmed P0 is capped at 39, the same principle as the overall gate. It affects Logic (raw 45.8) and Security (raw 45.4). Without it, the raw total would be 44.3 instead of 43.1. The final score is 39 either way.

| Dimension | Weight | Score | How it was computed (evidence) |
|---|---|---|---|
| Functionality and feature completeness | 20 | **44.2** | 0.4 × routes with real content (44/164 = 26.8 %) + 0.3 × controls that work or are honestly disabled (1,063 / 1,592 desktop = 66.8 %) + 0.3 × journey score (11 pass, 21 partial, 16 fail of 48 = 44.8 %). Missing outright: staff back office (SP-017), plan purchase (LC-003), parent linking (PC-002), higher-education network (`04g` §9) |
| Product logic and end-to-end workflows | 10 | **39.0** (raw 45.8) | 22 verified business rules hold, 26 fail (ledger balanced, report arithmetic exact and isolation hold; money, attendance, marks, targeting, billing fail). Capped: 5 P0s are in this dimension |
| Visual design and enterprise presentation | 12 | **57.7** | Mean of Agent 11's five sub-scores at both widths: H 58.0 / 54.9, C 59.7 / 59.0, T 65.6 / 61.8, V 61.5 / 60.3, E 49.8 / 47.1. Spot-checked (VD-001, VD-002, VD-012) |
| Design-system consistency | 10 | **36.3** | 0.5 × visual consistency (C sub-score 59.4) + 0.5 × code adoption of tokens and shared components (mean 13.4 %: type 5.9 %, spacing 4.3 %, radius 7.3 %, Tap 1.9 %, Tabs 14.9 %, Button 32.5 %, Card 23.1 %, Stat 17.3 %) |
| Frontend performance and rendering | 12 | **21.8** | Share of Agent 8's 16 pre-set targets met (2 met, 3 partly met): phone FCP 11.1–12.0 s against 1.8 s; CLS up to 0.90; JS 505–652 KB against 445 KB; 81/94 first visits blank |
| Navigation and interaction quality | 8 | **53.1** | Menus land 100 % (0.15), no full reloads 100 % (0.15), in-app destinations not dead ends 39/71 (0.15), first-visit hops without a blank 13/94 (0.15), controls neither dead nor misleading 85.2 % (0.15), staff cold loads without the wrong-role flash 0 % (0.10), real links / keyboard-activatable links 0 % (0.15) |
| Responsive and mobile experience | 7 | **64.0** | Mean of: phone-width layout pass rate (1 − 22/255 = 91.4 %); phone design score 56.6; cross-platform parity, OK cells on iOS/Android/PWA 36/57 = 63.2 %; native conformance 45.2 % (safe areas, large text and touch targets fail; deep links half; session persistence 2/3; Back and dark mode pass) |
| Accessibility | 7 | **40.6** | WCAG 2.2 AA criteria passing among those tested: 13 of 32 (23 not tested; no real screen reader). axe: 3 critical rules / 185 nodes, 6 serious / 95 nodes |
| Security, privacy and safeguarding | 9 | **39.0** (raw 45.4) | Mean of authentication and sessions 37.5 % (3 of 8 checks pass), authorisation and isolation 80 (0 IDOR or tenant leaks in 905 probes), safeguarding rules 44 % (8 of 18), privacy and compliance 20 (no published policy, no age or consent stored). Capped: 3 P0s |
| Architecture, maintainability and testing | 5 | **42.0** | Mean of: Go coverage 72.3; app coverage over all source 16.8; P0/P1 caught by existing tests 0 of 33 (0); CI on current work 0 (uncommitted, CI runs on `main` only); tsc and lint clean (100); contract fidelity 90 (typed client, 5 undocumented endpoints); routes free of sample branching 15.2 % |
| **Weighted total (raw)** | 100 | **43.1** | Σ(score × weight) / 100 |

### Gates

| Gate | Applies? | Cap |
|---|---|---|
| Unresolved confirmed P0 | **Yes**: PV-001 and LP-001 today; LP-002/PC-001, LP-004, LP-008 and SP-003 too | **39** ← binding |
| Unresolved P1 in a critical journey | Yes (RT-001, TC-007, TC-001, SC-001, LC-003, …) | 69 |
| Critical functionality not tested | Yes: no real payment provider, no release native build, no live class joined, iOS only for the learner | 79 |
| Major areas not inspected | Yes: iOS for 4 roles, the Android installed web app, production hosting | no 90+ |
| No runtime testing | No: runtime testing was extensive | — |
| No independent verification after implementation | Yes: nothing has been fixed yet, so nothing has been re-verified | no 100 |

**Final: 39 / 100 = 3.9 / 10.** Without the P0s, the P1 gate would cap at 69, but the raw score (43.1) is already well below it. Fixing the P0s alone raises the score to about 43, not to 69.

## 3. Audit coverage: 76 %

Coverage is how much of the *real application* was actually inspected and verified, weighted by importance. It is not a quality score.

| Area | Weight | Inspected and verified | Basis |
|---|---|---|---|
| Route reachability (web) | 10 | 100 % | 164/164 routes × desktop and phone × owning role, plus wrong-role and signed-out cases |
| Controls on served pages | 15 | 95 % | 1,592 desktop + 1,249 phone distinct controls classified; persistence verified per write type, not per control |
| Workflows and journeys | 15 | 85 % | 48 journeys with real writes. Not testable: joining a live session (none live), bootcamp enrolment, real payment |
| API logic and authorisation | 10 | 75 % | All 173 operations read; 88 paths × 10 principals probed live (880 cells) + ~140 targeted + my 25 |
| Platforms | 15 | 66 % | Web desktop and phone 100 %; installed web app ~60 % (emulated + real iOS for the learner); Android ~50 % (4 roles, ~24 pages); iOS ~20 % (learner only) |
| Accessibility | 7 | 47 % | 85 page-role pairs × 2 widths with axe; 32 of 55 criteria tested; no assistive technology (× 0.8) |
| Performance | 8 | 50 % | 108 cold loads on 12 routes, 188 navigation hops, bundles for 26 routes; no production hosting, warm cache or native release |
| Visual design | 8 | 90 % | All 76 working routes at 2 widths (66 scored rows); native from Agent 10's screenshots |
| Architecture and tests | 5 | 90 % | Every gate run; static inventory over all source |
| Security beyond authorisation | 7 | 40 % | No penetration test, no dependency or vulnerability scan (`npm audit`, `govulncheck` not run), production configuration unknown |
| **Weighted** | 100 | **76.2 %** | |

## 4. The 20 questions

**1. What is Maple's verified current overall score out of 100?**
**39** (raw weighted 43.1, capped at 39 by unresolved, confirmed P0s). 3.9 out of 10.

**2. What is the verified functionality score?**
**44.2 / 100.** Only 44 of 164 routes have real content. Two-thirds of the controls on those pages work or are honestly disabled, and 11 of 48 journeys pass (21 partly, 16 fail).

**3. What is the visual design score?**
**60.1 / 100** for visual design alone (hierarchy, consistency, typography, colour and imagery, both widths). It is **57.7** including enterprise credibility. No page reaches 80. The best are learner Home and Assignments (73).

**4. What is the enterprise presentation score?**
**48.4 / 100** (Agent 11's enterprise-credibility sub-score: 49.8 desktop, 47.1 phone). It is the weakest sub-score on every portal. Causes: "Coming soon" on 68 % of routes, a marketing footer under working tools, invented figures, form-dump finance pages and stock imagery from another continent.

**5. What is the frontend engineering score?**
**30.9 / 100**: performance 21.8, design-system consistency 36.3 and architecture 42.0, weighted 12 : 10 : 5.

**6. What is the navigation and performance score?**
**34.3 / 100**: navigation 53.1 and performance 21.8, weighted 8 : 12. Menus work and never reload. But phones wait 11–12 s for a signed-in page, 81 of 94 first visits blank for ≥ 300 ms, and staff see the learner shell and a "not part of your account" flash on every cold load.

**7. Which parts of the product are least usable?**
- The Maple staff portal: 3 working pages out of 33, no back office (SP-012, SP-017).
- Plans and payment: nothing can be bought, and the message is false (LC-003).
- The learner Library on phones: it crashes (RT-001).
- The School Network as a working tool for teachers and schools: teachers can't ask, learners never see feedback, schools can't post (TC-003, TC-006, SC-010).
- Family settings: there is nothing to set (PC-005).
- The public site: no home page, no legal pages (SP-001, RT-003).
- School `/fees`: a form dump of about 40 outline buttons (VD-005).

**8. Which routes are broken or inaccessible?**
- **Crash:** `/learn/library` on phones (web, iOS, Android).
- **Error dead ends:** `/learn/apply` without a school, and `/network/questions/[id]` for a learner (RT-009).
- **Unreadable on phones:** `/curriculums` (AX-001).
- **"Coming soon":** 112 routes, plus 4 redirects that end there (`/admin/accounting`, `/command/payouts`, `/command/revenue`, `/learn/library/read`). These include `/terms`, `/privacy`, `/report-concern`, `/claim-child`, `/guardian-consent`, `/welcome`, `/about` and 31 of 33 `/command/*` routes.
- **Wrong page for a bad id:** 11 routes (RT-014).
- **Reachable by the wrong role:** `/network/teaching`, `/network/school`, `/new-assignment`, `/marks/[id]`, `/register/[id]`, `/learners/[id]` (RT-004).
- **Not part of the role's account:** `/learn/schools` for the school's own "School Profile" button (RT-008).

The full list is in `02` and `03`.

**9. Which controls appear functional but are not?**
- **Fake success:**
  - "Send Inquiry" and vacancy "Apply" (LC-001);
  - "Choose Basic/Pro/Premium", "Pay to Continue" and "Request a short extension" (LC-003);
  - "Add … to your calendar" (LC-002);
  - "Set catch-up work" (TC-014);
  - "Suspend" says the opposite (SC-007);
  - "Mark as helpful" alone (TC-015);
  - recovery forms say "sent" on failure (SP-010).
- **Hard-coded indicators:** the bell's red dot (LC-006); "Messages 3" (PC-004).
- **Wrong destination:** links to "Coming soon" or to forbidden pages from footers, side rails and in-page buttons, 32 of 71 destinations (RT-007, RT-008, RT-018).
- **Saves but leads nowhere:** "Save" posts with no saved list (LC-014); a teacher's "Answer" on a learner's question always fails (TC-004).
- **Promises it doesn't keep:** "Continue with Email · magic link" (SP-011); "All Maple learners (after review)" publishes at once (SP-008).
- **Counts:** 155 misleading, 80 dead and 34 works-but-not-kept desktop controls, out of 1,592.

**10. Which workflows have incorrect logic?**
- **Payments:**
  - double-recorded cash (PV-001);
  - over-balance payments (LP-001);
  - double settlement (LP-002);
  - voiding an invoice with a bursary leaves phantom ledger entries (LP-003);
  - invoices from school screens carry no term and vanish from the board (SC-001);
  - billing a class twice bills twice (SC-002);
  - no bursary line in the summary (SC-003).
- **Attendance:** one mark per learner per day overwrites other classes and schools (TC-005); school totals counted per class (SC-004); wrong day outside East Africa (PC-009).
- **Assignments:** can't target a class (TC-007); duplicates on double-click (TC-002).
- **Marks:** one published report locks the whole class's term marks (TC-001); "Prepare report cards" creates empty cards (TC-010); "1e2" accepted as a mark (LP-010).
- **Timetable:** a teacher can be double-booked across a head's two schools (SC-006).
- **Plans:** entitlements are never enforced (LP-006).
- **Counts:** two definitions of one count (V2-001); the marking queue reads the first 20 records only (TC-024, code-verified).

**11. Which design choices are visibly unprofessional?**
- Six visual languages in one product (VD-001).
- A pricing page with its own shell, the old logo and 7 px text on phones (VD-002).
- Invented statistics and an anonymous testimonial with a blank avatar (SP-006).
- A 30-link marketing footer, mostly dead, under timetables and ledgers (VD-004).
- Form dumps for finance (VD-005).
- A North American Georgian-college photo used as a Ugandan school's cover and as Maple's own hero (VD-006).
- "Maple" set navy on navy, and generic glyphs for Google and Apple (VD-008).
- An internal design-system page served to customers (VD-012).
- Gold primary buttons on white, competing with Maple Blue (I-7).
- A report card that doesn't look like an official document (VD-015).

**12. Which shared components are responsible for the most inconsistency?**
- `components/shell/AppShell.tsx`: chooses frames from 24 flags.
- The frame components that draw their own menus: `PortalFrame`, `AdminKit`, `NetworkFrame`, `PricingDesk`/`PricingPhone`, `academicsShape`, `BooksFrame`, `CommandFrame`.
- `RefScale`/`FitScale`.
- The four component kits (`components/ui`, `PortalParts`, `AdminKit`, `CmdParts`/`FinKit`).
- Raw `Pressable` (1,576 against 30 `Tap`).
- Hand-built tabs (86 files against 2 using the shared `Tabs`).
- `PageScroll` + `SiteFooter`.

In code, the root causes are RC-3, RC-6 and RC-7 (`09-design-system-architecture`, `10`).

**13. Which previous engineering decisions caused the most technical debt?**
- **Sample-first, two implementations per page (RC-1, 31 open defects):** 139 of 164 routes branch on sample data, and 53 % of the code is reachable only from "Coming soon" routes.
- **"Exact replica of the sample" as the acceptance bar, copying controls before they work (RC-2, 23 defects).**
- **Designs that bring their own frame and menu (RC-3, 20).**
- **Raw `Pressable` and four kits (RC-6, 21).**
- **Writes designed with no retry or invariant model (RC-9, 20, including every money P0).**
- **Gates pointed at the sample build, with ratchets frozen at today's counts (RC-10, 15).**
- **Transform-scaled screenshot canvases (RC-7).**

See `08-self-critique.md`.

**14. Which reported problems could not be reproduced?**

Of the findings I re-tested, **none failed to reproduce.** What did not hold:
- **Agent 5's claim** that the money forms send one request on a double-click (I got two requests 4 of 4 times, and a real double receipt).
- **The lead's approval-1 correction** that #418 also hits signed-in pages: already retracted, and my re-test agrees with the retraction.
- **The lead's "37.57 vs 37.5" hint:** these are two assignments, as Agent 10 showed.
- **"Leaked 0"** as a claim about people rather than tenants.

Still unconfirmed (labelled as such by the specialists):
- **Not reproduced live:**
  - TC-024 (first 20 records): code only.
  - LP-006 on a live locked account: no locked account exists.
  - RT-010's post-sign-in landing: code only.
  - LP-002's settlement: I did not re-execute it.
- **Specialists' unconfirmed observations:**
  - iOS touch freeze (U-1);
  - a second Library crash site (U-4);
  - the keyboard covering iOS forms (U-3);
  - AI-generated photos (VD §11);
  - the Library "Open" first click doing nothing.

**15. Which critical requirements have not been implemented?**
- Staff back office: users, schools, payments, verification, plan grants, curriculum edits (SP-017).
- Moderation screens (SP-002) and comment moderation (SP-016).
- Teacher and school verification (SP-004).
- Guardian consent and age (SP-003).
- Parent–child linking (PC-002).
- Plan purchase and server-side entitlements (LC-003, LP-006).
- A live payment provider.
- Payment reversal (PV-002).
- Published Terms and Privacy Policy (RT-003).
- "Report a concern" (V1-001).
- A public home page (SP-001).
- The **higher-education network**, which does not exist in the API at all (`04g` §9).
- 112 designed routes, including the teacher calendar, attendance register, class spaces and earnings; parent academics; school admissions, settings and accounting; and every Command finance, trust and security page.

**16. What are the ten highest-priority corrective actions?**
1. **Money integrity.**
   - A shared submit-once mutation primitive with one idempotency key per payment intent.
   - Server: amount ≤ balance (pending included) at record, checkout and settlement; a database `CHECK`.
   - A payment-reversal endpoint.
   - Payments with no term must still appear on the board.
   - (PV-001, LP-001, LP-002, PC-001, PV-002, SC-001, SC-002, TC-002)
2. **Close the safeguarding P0s on the server.**
   - Gate open-class `join` to enrolled learners and staff.
   - Require the invitee's own acceptance of a membership.
   - Add a "verified" state that gates teacher posting and school creation.
   - Store the date of birth and hold under-18 accounts until a guardian confirms, or stop self-sign-up for under-18s until that exists.
   - (LP-008, LP-004, SP-004, SP-003)
3. **Publish Terms and Privacy as static pages;** remove every link to an unserved page; return a real 404 for unserved routes; keep the Command placeholders out of real builds. (RT-003, RT-002, RT-007, RT-008, SP-001)
4. **Delete every fake success, hard-coded indicator and invented figure.** Widen the toast guard and add a content lint. (LC-001, LC-003, LC-006, PC-004, SP-006, SP-010, SP-011)
5. **Fix the crashes and collapses.** Add render tests that load every real view with empty and `null` API data. (RT-001, AX-001)
6. **Web delivery.**
   - An app-frame skeleton instead of `null` while restoring.
   - WOFF2 fonts, not preloaded TTFs.
   - Compression and immutable caching.
   - `startTransition` and prefetch on menu navigation.
   - A "pending" identity state.
   - (FP-001, FP-007, FP-002, FP-003)
7. **One shell per portal from one route manifest:** menus, default-deny guards, footer, page title, landmarks. Frames lose their own menus. (VD-001, DS-003, RT-012, SC-009, FP-005, RT-004, RT-006, AX-003, AX-004)
8. **Fix school-data logic.**
   - The attendance model.
   - Totals counted per learner.
   - Class targeting for assignments.
   - Term-mark locks per learner.
   - Unique billing per term.
   - Notifications when reports are published.
   - (TC-005, SC-004, TC-007, TC-001, SC-002, SC-013, TC-010)
9. **Point the gates at the real build.**
   - A crawl in CI that fails on any reachable "Coming soon", role notice or dead link.
   - Component render tests and double-submit tests.
   - Fixtures generated from the contract.
   - axe and performance budgets on signed-in pages.
   - CI on every branch.
   - Commit the 27,000-line change set in reviewable pieces.
   - (DS-009, DS-010, DS-018)
10. **A minimum staff back office (API and screens):** moderation of posts, comments and library items; a verification queue; user and school lookup; a payments view; an audit log. (SP-002, SP-016, SP-017)

**17. Which improvements would produce the greatest platform-wide benefit?**
- **One route manifest** that drives menus, guards, footer, tab bars and page titles, with one shell per portal. It retires RC-3, RC-5 (client) and RC-12, about 45 defects.
- **One shared interaction kit** (`Tap`, `Button`, `Tabs`, `Field`, `Sheet`, `KpiCard`, `Table`, `EmptyState`) that emits correct web ARIA, focus, keyboard and size. It retires about 20 accessibility and design defects at once (RC-6).
- **A submit-once mutation primitive** (RC-9).
- **Real-build CI gates** (RC-10).
- **Fixing the web delivery pipeline** (RC-14).
- **Removing transform-scaled canvases** (RC-7).
- **Collapsing the sample/real split into one implementation on contract-typed data** (RC-1).

See `11` and `12`.

**18. What must be completed to achieve 90/100?**

All of `11`'s phases A and B and most of C. Measurably:
- **Defects:**
  - 0 P0 and 0 P1;
  - ≤ 10 P2, none in safeguarding or money.
- **Routes:**
  - no reachable "Coming soon" (unbuilt routes not served);
  - every journey in `14` passing on the real build, on web, iOS and Android, in CI.
- **Performance:** phone LCP ≤ 2.5 s and CLS ≤ 0.1 on every signed-in route; 0 blank navigation frames.
- **Accessibility:** axe critical and serious = 0; WCAG 2.2 AA pass on all applicable criteria, with VoiceOver and TalkBack checks.
- **Design system:**
  - ≥ 90 % token and shared-component adoption, enforced by lint;
  - one shell per portal;
  - every route's design score ≥ 80 (mean ≥ 85) on desktop and phone.
- **Safeguarding:** the policies in `07` implemented and tested.
- **Back office:** the staff back office live.
- **Audit coverage:** ≥ 90 %, including iOS for every role and a release native build.

**19. What additional evidence is necessary to justify 95/100?**
- **Field data:**
  - real-user monitoring (p75 LCP, INP, CLS) from production-like hosting;
  - release iOS and Android builds measured on a low-end Android phone on a 3G network.
- **Accessibility:** testing with real screen readers (VoiceOver, TalkBack, NVDA) and an external accessibility review.
- **Security:** a third-party penetration test and a dependency and vulnerability scan.
- **Payments:** end-to-end tests against the payment provider's sandbox with webhook replay and failure cases.
- **Legal:** a data-protection review of children's data under Uganda's Data Protection and Privacy Act.
- **Usability:** sessions with learners, parents, teachers and bursars in the market.
- **Load:** a load test of the API.
- **Stability:** two release cycles with visual-regression baselines on all four platforms and no reopened defects.

**20. What exact criteria must be verified before a score of 100/100 is permitted?**
- **Routes and controls:**
  - every served route is functional on all four platforms;
  - every unbuilt route is unreachable;
  - every control does what its label says and persists where it should, verified by a real-build crawl and journey suite in CI.
- **Defects:** 0 open defects of any severity, or a written acceptance by Edwin for each remaining P3.
- **Accessibility:** all applicable WCAG 2.2 AA criteria pass, verified with assistive technology on each platform.
- **Performance:** field p75 LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1, on phones in the target market.
- **Design system:** 100 % token and component compliance enforced by lint (no ratchet exceptions).
- **Visual regression:** coverage of every route × 4 platforms.
- **Safeguarding and privacy:** every rule in `07` tested on the server, and the external reviews in Q19 closed.
- **Audit coverage:** 100 % of the application inspected.
- **Independent re-verification:** after implementation, by someone other than the implementer, with every defect re-tested and closed, and no score raised without a re-test.

## 5. Edwin's rating and the remaining work

**3.9 out of 10.** The work has real strengths:
- authorisation and tenant isolation that held against more than 900 probes;
- a balanced double-entry ledger;
- a typed API contract with no drift;
- clean type checks and lint;
- an assignment-to-marking loop that works end to end;
- a token palette that keeps the brand colours consistent.

But it does not yet work as a product. It records money wrong, it can't be trusted with children, two-thirds of it is a placeholder, it is slow on the phones it is built for, and it looks like several products stitched together. The tests that would have caught this were pointed at the sample build.

**Remaining work, in order** (detail in `11`, tasks in `12`):
1. **Immediate (Category A, about 2–3 weeks for one engineer):**
   - the P0 money and safeguarding fixes;
   - legal pages;
   - hiding unserved routes and links;
   - deleting fake success and invented figures;
   - RT-001 and AX-001;
   - the delivery quick wins (fonts, compression, skeleton).
2. **Shared foundations (Category B, about 6–10 weeks):**
   - route manifest and one shell per portal;
   - pending identity;
   - default-deny guard;
   - submit-once primitive;
   - the shared interaction kit and one token scale;
   - removing `RefScale`;
   - real-build CI gates;
   - then migrating pages portal by portal.
3. **Product decisions and builds (Category C, about 3–6 months, depending on Edwin's decisions in `15`):**
   - staff back office;
   - verification and guardian consent;
   - parent linking;
   - plans and payments with a provider;
   - the school-data model fixes;
   - choosing which of the 112 designed routes to build and which to delete;
   - the higher-education network.
