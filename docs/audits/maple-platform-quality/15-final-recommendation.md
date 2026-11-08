# 15 · Final recommendation

**Do not release Maple to schools, families or children in its current state.**

The score is 39 / 100 (3.9 / 10), and audit coverage is 76 %:
- it records money wrong today;
- it lets unvetted adults reach children's classes;
- it makes safety promises it doesn't keep;
- two-thirds of it is a placeholder.

The foundations worth keeping:
- tenant isolation;
- the balanced ledger;
- the typed contract;
- the assignment and marking loop;
- the colour and type tokens.

The plan below fixes causes, not symptoms (`11`, `12`).

## 1. Fix immediately (Category A, start now)

| # | Fix | Defects | Task |
|---|---|---|---|
| 1 | Submit-once with one key per payment intent on every write form | PV-001, PC-001, TC-002, SC-002 | T-01 |
| 2 | Server: payment ≤ remaining balance (pending included) at record, checkout and settlement; a database constraint | LP-001, LP-002 | T-02 |
| 3 | Live-room links only to enrolled learners and verified staff; no links in list responses | LP-008 | T-03 |
| 4 | Membership activates only on the invitee's (or guardian's) acceptance | LP-004 | T-04 |
| 5 | Teachers and schools unverified until Maple verifies them | SP-004 | T-11 |
| 6 | Store the date of birth; under-18 accounts held until a guardian confirms, or no under-18 self-sign-up yet | SP-003 | T-14 |
| 7 | Publish Terms and Privacy (static) | RT-003 | T-05 |
| 8 | Stop serving and linking every "Coming soon" route; 404 for unserved; `/design-system` dev-only | RT-002, RT-007, RT-008, VD-012 | T-06 |
| 9 | Delete fake success, hard-coded badges and dots, invented figures and fake sign-in methods | LC-001, LC-003, LC-006, PC-004, SP-006, SP-010, SP-011 | T-07 |
| 10 | Fix the Library crash and the Curriculums collapse | RT-001, AX-001 | T-09, T-10 |
| 11 | Fonts (WOFF2, no TTF preload), compression, immutable caching | FP-007, FP-001 | T-12, T-13 |
| 12 | Commit the uncommitted work in reviewable pieces; CI on every branch | DS-018 | T-15a |

## 2. Refactor (Category B, shared causes)

1. **One route manifest** generating menus, phone tabs, guards (default deny), titles and 404s (T-15).
2. **One `PortalShell` per portal** with landmarks and safe areas. Frames lose their own navigation; the School Network and school finance render inside it (T-16).
3. **A pending identity state:** never the learner shell for staff (T-17).
4. **One interaction kit** (`Tap`, `Button`, `Link`, `Tabs`, `Field`, `Sheet`, `KpiCard`, `DataTable`, states) that is accessible by construction (T-18 to T-21).
5. **One token scale, enforced by lint, with descending ratchets** (T-22).
6. **Remove all transform scaling** (T-23); three breakpoints with no width branch on the first render (T-24).
7. **Web delivery:** a server-rendered skeleton, one round trip for the session, transitions and prefetch (T-25, T-29).
8. **Sessions and limits:** token versioning; failure-based, per-account rate limits (T-26, T-27).
9. **One server policy module**, including feedback visible only to its author (T-30b).
10. **Gates on the real build:** crawl, journeys, double-submit, axe, performance budgets, render tests, contract fixtures (T-28, T-28a, T-28b).

## 3. Redesign (Category C)

- Every served page migrated onto the shell and kit, portal by portal. Start with the ten specifications in `13`: Fees & Finance, school `/fees` (retired), Library, Plans, School Network, teacher Lessons, the public home and Curriculums, Sign-up, the staff Overview and the report card.
- School-data logic: attendance model, class targeting, term locks, invoice terms and uniqueness, payment reversal, report-publishing notifications (T-31 to T-36).
- Staff back office: API and screens for moderation, verification, users, schools, payments, plan grants and an audit log (T-43).
- Guardian consent, parent linking, plans with a live provider, "Report a concern" (T-44 to T-47).

## 4. Must not be released until corrected (release blockers)

| # | Blocker | Defects | Release gate (`14`) |
|---|---|---|---|
| B1 | Cash recorded twice from one double-click; payments above the balance accepted; no reversal | PV-001, LP-001, PV-002 | G1, G5 |
| B2 | Two mobile-money charges from one double tap, both settled | PC-001, LP-002 | G1, G5 (before any payment provider is switched on) |
| B3 | Any signed-in account can get a children's live-room link | LP-008 | G1, G6 |
| B4 | An unverified organisation can attach any user, including a child, without consent | LP-004 | G1, G6 |
| B5 | Under-18 guardian check cosmetic; no age stored | SP-003 | G1, G6 |
| B6 | Anyone can be a "teacher" or "school" with no verification | SP-004 | G2, G6 |
| B7 | No published Terms or Privacy Policy on a platform that collects children's data | RT-003 | G3 |
| B8 | "Report a concern" is a placeholder; staff can't moderate from the product | V1-001, SP-002 | G2, G6 |
| B9 | A teacher's private feedback is served to classmates | LP-005 | G2, G6 |
| B10 | Placeholders reachable from menus, footers, rails and links; fake success messages | RT-002, RT-007, RT-008, LC-001, LC-003 | G3, G4, G22 |
| B11 | Library crashes on every phone; Curriculums unreadable on phones | RT-001, AX-001 | G2, G15 |
| B12 | Wrong school data: registers overwrite each other, invented attendance totals, assignments to every class, a whole class's marks locked, invisible and duplicate invoices | TC-005, SC-004, TC-007, TC-001, SC-001, SC-002 | G2, G8 |
| B13 | A white screen for 11–12 s on phones for every signed-in page | FP-001, FP-007 | G9 |
| B14 | Password reset keeps attackers signed in; one IP locks out a whole school | SP-007, SP-009 | G2 |

A closed pilot with adults only (staff and invited teachers, no children, no real payments) is possible after B1, B3–B5, B7, B10 and B11 are closed and re-tested.

## 5. What Edwin must decide

These are choices, not bugs. Engineering can't close the related defects until they are made.

| # | Decision | Options | Recommendation | Blocks |
|---|---|---|---|---|
| D1 | **May parents join or watch their children's live classes?** | (a) No; (b) a separate observer link, mic and camera off, logged, per class; (c) as today (full join link) | (b) if schools want it; otherwise (a). Never (c) | LP-008 parent half, PC-012, T-03, T-50 |
| D2 | **Ship "Coming soon" routes at all?** | (a) Never: unbuilt routes not served; (b) a "Coming soon" page with a date and a way back, reachable only from one roadmap page | (a). The audit shows placeholders are the product's most common surface and its weakest. Decide route by route which of the 116 to build, and delete the rest from the code | RT-002, T-06, T-48 |
| D3 | **The higher-education network (universities, programmes, scholarships, counsellors, Career Compass).** It doesn't exist in the API; it exists only as sample screens | (a) Build it as planned (`maple-career-compass` memory); (b) defer and remove its screens from real builds; (c) drop it | (b): defer until the school product passes release gates; remove `/universities*` and Career Compass from real builds | T-49 |
| D4 | **Verification of schools and teachers** | Who verifies (Maple staff), with what evidence (registration certificate, UNEB centre number, teaching registration, references), how long it takes, and what an unverified account may do meanwhile | No posting, no school creation, no inviting and no class joining until verified; a staff queue with an audit log | SP-004, LP-004, T-11, T-43 |
| D5 | **Children's accounts** | (a) Learners under 18 only by school invitation or a parent's claim; (b) self-sign-up held until a guardian confirms; (c) as today | (a) now, (b) once the consent flow exists. Take legal advice under Uganda's Data Protection and Privacy Act on the consent wording | SP-003, T-14, T-44 |
| D6 | **Attendance model** | (a) Per-lesson registers (every class takes its own); (b) one daily register owned by the class teacher | Ask two partner schools; then fix the data model to match. Today's model is (b) in the database and (a) on screen | TC-005, SC-004, T-31 |
| D7 | **Moderation policy** | Are adults' comments on children's spaces held for moderation? Who moderates: Maple, school leaders, or both? | Hold adults' comments on learner spaces; leaders moderate their schools; Maple moderates everything | LP-007, SP-002, T-43 |
| D8 | **Public claims and content** | The figures, testimonials, exam boards and photos to show | Only true figures from data; only UNEB until others exist; real, licensed local photos; no testimonial without written consent | SP-006, VD-003, VD-006 |
| D9 | **Pricing, plans and the payment provider** | Prices, trial length, what is locked when a trial ends, which mobile-money provider | Decide before T-46. Until then, show no plan buttons and lock nothing on the server | LC-003, LP-006, T-46 |
| D10 | **Hosting for the web build** | A host with compression, HTTP/2 and immutable caching | Required for G9 | T-13 |
| D11 | **New dev dependencies** | `@testing-library/react-native`, axe-core in the repo (installed only in the scratch folder during the audit) | Approve both: they are how the gates work | T-28, T-28a |
| D12 | **Rebuild the design database** | It holds audit residue: negative balances, a voided invoice with a bursary, test users 38–40, institution 9, the Principal's INV-000021 with two payments | Rebuild with `npm run db:design` after reading this audit | — |
| D13 | **Dark mode** | Support it, or keep the app light-only | Keep light-only for now; delete the dead dark tokens (simpler) | DS-007 |
| D14 | **Scope of the staff portal** | Which of the 30 designed Command pages are needed for launch | Moderation, verification, users, schools, payments (read-only), plan grants, audit log. The finance suite later | SP-017, T-43, T-48 |

## 6. Bottom line

Maple's strongest work is invisible: authorisation that held against more than 900 probes, a ledger that always balances, a typed contract, and the assignment-to-marking loop. Its weakest work is what customers touch first:
- money handling on a double-click;
- safety promises that are only text;
- a front door with no home page or legal pages;
- a phone white screen of 11 seconds;
- a product that is mostly placeholders in six visual styles.

The fix is not more pages. It is fewer, honest pages on one shell, one kit and one set of server rules, proven by tests that run against the build customers get.
