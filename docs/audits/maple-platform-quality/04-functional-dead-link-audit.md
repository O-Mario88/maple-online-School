# 04 · Functional and dead-link audit (consolidated)

This synthesises seven specialist reports. It doesn't repeat them; follow the links for steps, screenshots and every row.

- [`04a` Route crawl](specialist/04a-route-crawl.md) (RT-)
- [`04b` Learner](specialist/04b-learner-controls.md) (LC-)
- [`04c` Teacher](specialist/04c-teacher-controls.md) (TC-)
- [`04d` Parent](specialist/04d-parent-controls.md) (PC-)
- [`04e` School](specialist/04e-school-controls.md) (SC-)
- [`04f` Staff and public](specialist/04f-staff-and-public-controls.md) (SP-)
- [`04g` Logic and permissions](specialist/04g-logic-permissions.md) (LP-)

The lead's checks are in `approvals/01`–`07`. My re-tests are marked **(P)** and their evidence is in `evidence/principal-verification/`.

## 1. What was covered

| Item | Count |
|---|---|
| Route files crawled, desktop 1440 and phone 390, as owner, wrong role and signed out | 164 (233 crawl jobs per width; 466 page loads) |
| Dynamic routes with a real and an invalid id | 23 / 23 |
| Real menu items clicked | 36 desktop, 36 phone (re-checked: 25 hops (P)) |
| Navigation-like controls clicked once in the link pass | 537 of 575; 71 distinct destinations |
| Distinct controls classified (Agents 2–6) | 1,592 desktop, 1,249 phone |
| Journeys with real writes | 48 (`03` §4) |
| API operations read / paths probed | 173 / 88 × 10 principals (880 cells) + about 140 targeted + 25 (P) |
| Writes made (log lines) | 184 in the agents' `writes.jsonl` files + 4 by the Principal (plus their side effects) (`evidence/principal-verification/writes.jsonl`) |

**Not covered:**
- joining a live session (none was live);
- bootcamp enrolment (no control exists);
- a real payment provider;
- the 30 Command routes beyond their "Coming soon" screen;
- a locked subscription (none exists; the clock was not moved);
- comment approval, school verification and plan grants (no screen or API exists).

## 2. Routes

| Real build (desktop) | Routes | Notes |
|---|---|---|
| Real content | 43 (+1 empty state) | Recounted (P): exactly as Agent 1 reported |
| "Coming soon" | 112 | Learner 21, Teacher 17, Parent 2, School 9, **Command 31 of 33**, Shared 3, Public 29. The sample build has a full design for 114 of the 117 compared (RT-002) |
| Redirects | 6 | 4 end on "Coming soon": `/admin/accounting`, `/command/payouts`, `/command/revenue`, `/learn/library/read` |
| Error states | 2 | `/learn/apply` with no school; `/network/questions/[id]` for a learner (RT-009) |
| Crash | 1 on phones | `/learn/library` (RT-001), also on iOS and Android (Agent 10, lead) and re-tested (P) |

Bad ids show "Coming soon", the wrong page or a silent redirect on 13 routes (RT-014). Six good examples show a proper "not found". `/design-system`, an internal developer gallery, is served to customers (VD-012, re-tested (P)).

## 3. Dead links and dead ends

| Source of dead ends | What happens | IDs |
|---|---|---|
| Footer on every signed-in page (about 30 links) | Help, About, Terms, Privacy, Announcements, Shorts → "Coming soon"; "My Plan", "Videos", "Progress" → "isn't part of your account" for every non-learner; app-store badges do nothing | RT-007, SP-013 |
| In-page buttons and School Network side rails | The school's own "School Profile" → a learner page it may not open; parent "My Classes" / "Communities" / "Academics" → forbidden or "Coming soon"; four trending hashtags, "Saved", "Explore Now" do nothing; "See all" links open the school directory | RT-008, RT-018, LC-013, LC-014 |
| Designed school frames' own menus | Admissions, Accounting, Growth, Profile, Settings, Subscription → "Coming soon" | SC-009 |
| Public header and phone menu | 9 of 10 phone items and every header item except Curriculums, Sign in and Get started → "Coming soon"; "About" can't be clicked at 1280–1440 | SP-001, SP-014 |
| Safety links | "Report a concern" (classroom, school profile) → "Coming soon"; "Ask a parent to confirm" → "Coming soon" | V1-001, LC-016, SP-003 |
| Deep links | Signed out, `/report/2` → `/sign-in?id=2`, then home after sign-in (code-verified) | RT-010 |

**Totals:** 32 of 71 distinct in-app destinations are dead ends (`04a` §7). In the link pass, 75 of 537 clicks did nothing.

Across the control inventories (desktop): 237 controls lead to "Coming soon", 80 are dead and 155 are misleading. Only **4 controls in the whole app have an `href`**, so nothing can be opened in a new tab, copied or shared (RT-011), and keyboard users can't follow in-app links with Enter (LC-004).

## 4. Controls

| Class (desktop) | Learner | Teacher | Parent | School | Staff | Public | **All** |
|---|---|---|---|---|---|---|---|
| Works | 306 | 225 | 113 | 316 | 38 | 40 | **1,038** (65.2 %) |
| Honestly disabled | 4 | 7 | 2 | 9 | 0 | 3 | 25 |
| "Coming soon" | 58 | 43 | 30 | 35 | 22 | 49 | **237** (14.9 %) |
| Misleading | 33 | 37 | 37 | 36 | 7 | 5 | **155** (9.7 %) |
| Dead | 13 | 28 | 18 | 13 | 1 | 7 | **80** (5.0 %) |
| Works but not kept | 12 | 8 | 8 | 4 | 0 | 2 | 34 |
| Broken | 3 | 3 | 1 | 1 | 0 | 2 | 10 |
| Not verifiable | 9 | 2 | 1 | 1 | 0 | 0 | 13 |
| **Total** | 438 | 353 | 210 | 415 | 68 | 108 | **1,592** |

"Works" includes small controls (fields, chips). The journeys (`03` §4) show which big actions really save.

**Controls that look like they work but don't** (fake success, all confirmed by the lead or the Principal):
- "Send Inquiry" / "Apply" (LC-001, (P): 0 requests);
- plan buttons and "Request a short extension" (LC-003, (P));
- "Add … to your calendar" (LC-002);
- "Set catch-up work" (TC-014);
- "Suspend" toast says the opposite (SC-007);
- recovery forms say "sent" on failure (SP-010);
- the hard-coded bell dot (LC-006) and "Messages 3" (PC-004);
- "Continue with Email · magic link" (SP-011);
- "All Maple learners (after review)" publishes at once (SP-008).

Agent 12 counted **232 toast-only handlers in 67 files, 91 of them reachable from real routes** (`09` §1). The design-system test's toast guard misses them because of its file scope and pattern (DS-009).

## 5. Business logic: rules that hold and rules that fail

Verified by Agents 3–7 with real writes and, where marked, by the Principal. This list is the basis of the Logic score (22 hold, 26 fail).

| Holds (22) | Fails (26) |
|---|---|
| Every journal balanced (double entry) | **PV-001** double-click records cash twice (P) |
| Report-card arithmetic exact (two cards by hand) | **LP-001** payment above the balance accepted (P) |
| Reusing an idempotency key returns the first payment | **LP-002** two checkouts both settle |
| Statements, summary and export read the same ledger | **LP-003** void with a bursary leaves phantom entries |
| Wallet can't go negative (row lock) | **SC-002** billing a class twice bills twice |
| Tutor booking charged once on a double-click | **SC-001** invoices with no term vanish from the board (P) |
| Bootcamp enrolment idempotent (API) | **TC-005** one attendance mark per learner per day; registers overwrite |
| A bursary can't be awarded twice or beyond budget | **SC-004** school attendance totals counted per class (P) |
| Tuition bursary refuses a non-tuition invoice | **TC-001** one published report locks a class's term marks (P) |
| Back-dated cash refused before the invoice day or in the future | **TC-007** assignments can't target a class (P) |
| Instalments must add to 100 % and fall due in order | **TC-010** "Prepare report cards" makes empty cards |
| Reminders not repeated the same day | **SC-006** double-booking across a head's two schools |
| Cancelling an unpaid invoice posts a reversal | **SC-003** summary hides bursaries (9.7 % unexplained) |
| Timetable clashes refused within a school | **LP-006** entitlements never enforced |
| Grade bounds (negative, huge, NaN, ∞) refused | **SC-013** publishing report cards notifies no one |
| Messaging rules (learners can't message adults; parents only their children's teachers) | **TC-008** assignments can't be edited, published later or deleted |
| One submission on a double-click; text kept on failure | **TC-018** marked work can't be corrected |
| Marking reaches learner and parent correctly | **LP-010** "1e2" accepted as a mark of 100 |
| Marks correct on a class with no published report | **PC-009** attendance on the wrong day outside East Africa |
| Parent home figures match the API exactly | **SC-014** Academics figures wrong ("Subjects 48" is the national list) |
| Receivable = learners' statements (before audit residue) | **SC-007** "Suspend" says "has access again" |
| A parent's children's draft reports stay hidden | **LP-012** no refund path for bookings |
| | **TC-002** duplicate assignments, conversations, notes, lessons |
| | **V2-001** two definitions of one count |
| | **TC-023** marking page hides answers not stored as `essay` |
| | **PV-002** a payment can never be reversed (P) |

## 6. Access control at the route level

- **Signed out:** all 16 protected routes redirect to sign-in. No data is fetched. The original path is dropped (RT-010).
- **Wrong role:**
  - Six areas show "This page isn't part of your account".
  - The page still renders and fetches underneath (RT-006).
  - The client guard allows anything outside `/command /admin /teach /family /learn` (`lib/access/roles.ts:52`), so a learner or parent opens the teachers' space labelled "Teacher" (RT-004, (P)), and a learner gets "New assignment".
  - The API refused every wrong-role write tried. The API is the real line of defence, and it held: 0 cross-person or cross-school records in 880 cells + 25 (P).
- **Exceptions to "the API held":** LP-005 (feedback to classmates), LP-008 (live-room links), LP-004 (membership without consent). These are rule gaps, not scoping bugs. See `07`.

## 7. Refresh and Back

- 20 reloads per width came back identical and signed in.
- Back after every menu click returned without a reload.
- In-app navigation never reloads: 0 in 188 hops (Agent 8), 0 in 25 (P).
- **Failures:**
  - desktop Messages doesn't put the open thread in the address, so Back leaves Messages with a full reload (RT-016);
  - scroll is lost on Back on designed pages (FP-012);
  - the installed web app signs out when closed (XP-005).

## 8. Where I disagree with the specialists or the lead

| Claim | My finding |
|---|---|
| Agent 5: "the money and class forms send **one** request on a double-click (fee, payment on desktop and phone…)" | **Not reproduced for payments.** Two POSTs in 4 of 4 runs; a real double receipt on INV-000021 (PV-001). The form disables itself after React re-renders, which a double-click usually beats. Agent 5's single request was a race won once. The lead approved the claim without re-testing it |
| Agent 7 and the lead: LP-001 is "P0 *at go-live*" | Cash and bank recording needs no provider and is live today. **P0 now.** |
| Agent 4 and the lead: PC-001 is P1 | It is the client half of LP-002. **P0.** |
| Agent 3: TC-005 is P2 | One class's register overwrites another's; it is data loss of a statutory record and the cause of SC-004. **P1.** |
| Lead, approval 3: TC-003 confirmed "from my own knowledge of the code (the implementation agent wrote it)" | Self-knowledge isn't verification. The finding stands on Agent 3's evidence (both buttons open "Coming soon"), not on the lead's memory |
| Agent 1 / lead: RT-015 (#418) | Duplicate of FP-004 (public pages from exactly 900 px). The lead's signed-in correction was wrong and is retracted |

## 9. What is genuinely sound

- The assignment → submission → marking → learner and parent loop.
- The attendance register (persisting, visible to the parent).
- Messaging between teachers and families, under correct rules.
- The school ledger's double entry.
- Rosters, timetable and report-card publishing.
- The learner's school application.
- Tutor booking with a correct per-tutor idempotency key.
- Sign-up validation (15 cases).
- Activation and reset-link security.
- No account enumeration on sign-in and recovery.
- Tenant isolation and IDOR scoping throughout the API.

These are the base to build on.
