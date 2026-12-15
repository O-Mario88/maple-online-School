# 09 · Defect register (index and totals)

Every defect from the twelve specialist reports, the lead's added items (V1-001, V2-001, V3-001, V11-001) and the Principal's own findings (PV-001, PV-002), de-duplicated. Severities are **final** (the Principal's), with the specialist's grade shown where it changed. Full entries (portal, route, component, description, platforms, status, evidence, fix, effort, acceptance test) are in:

- [`09a-register-functional.md`](09a-register-functional.md): routes and links (RT), learner (LC), teacher (TC), parent (PC), school (SC) controls.
- [`09b-register-logic-security.md`](09b-register-logic-security.md): Principal (PV), logic and permissions (LP), staff and public (SP), lead items (V).
- [`09c-register-experience-architecture.md`](09c-register-experience-architecture.md): visual (VD), performance (FP), accessibility and responsive (AX), cross-platform (XP), architecture and design system (DS).

**Status key:** confirmed (P) = re-tested by the Principal in this pass (`evidence/principal-verification/`); confirmed (L) = specialist evidence re-checked by the lead in an approval; confirmed (S) = specialist evidence only, not re-tested independently; partial = code-verified or partly reproduced. **Root causes** RC-1 to RC-16 are Agent 12's map (`specialist/09-design-system-architecture.md` §9). The Principal adds **RC-17: the domain and policy model is missing** (age and guardian, verification of teachers and schools, consent to membership, class targeting, who may join a live class, payment reversal), which no amount of UI work fixes. **Effort:** S ≤ 1 day, M ≤ 1 week, L 1–3 weeks, XL > 3 weeks (one engineer).

## Totals

- Defect records: **218** (212 specialist + 4 lead + 2 Principal). Merged as duplicates: **14**. Distinct open defects: **204**.

| Severity | Specialist grades (212) | Final, all records | **Final, distinct open** |
|---|---|---|---|
| P0 | 2 (both "at go-live") | 7 | **7** |
| P1 | 39 | 41 | **38** |
| P2 | 114 | 111 | **106** |
| P3 | 57 | 59 | **53** |

Of the distinct open defects, the 23 DS entries are cause-level (architecture) items rather than user-facing symptoms; without them the user-facing counts are: P0 7, P1 30, P2 93, P3 51.

### By area (distinct open)

| Area | P0 | P1 | P2 | P3 | Total |
|---|---|---|---|---|---|
| Accessibility and responsive | 0 | 1 | 12 | 9 | 22 |
| Architecture and design system | 0 | 8 | 13 | 2 | 23 |
| Cross-platform | 0 | 0 | 5 | 4 | 9 |
| Lead items | 0 | 1 | 0 | 1 | 2 |
| Learner controls | 0 | 2 | 11 | 9 | 22 |
| Logic, money, permissions | 5 | 3 | 3 | 2 | 13 |
| Parent controls | 1 | 1 | 7 | 3 | 12 |
| Performance | 0 | 1 | 7 | 3 | 11 |
| Routes and links | 0 | 3 | 8 | 4 | 15 |
| School controls | 0 | 3 | 11 | 3 | 17 |
| Staff and public | 1 | 7 | 6 | 3 | 17 |
| Teacher controls | 0 | 6 | 14 | 5 | 25 |
| Visual design | 0 | 2 | 9 | 5 | 16 |
| **All** | **7** | **38** | **106** | **53** | **204** |

### By root cause (distinct open defects; a defect can have two causes)

| Cause | Defects |
|---|---|
| RC-1 | 31 |
| RC-2 | 23 |
| RC-6 | 21 |
| RC-3 | 20 |
| RC-9 | 20 |
| RC-5 | 18 |
| RC-10 | 15 |
| RC-11 | 13 |
| RC-7 | 12 |
| RC-12 | 11 |
| local (no shared cause) | 11 |
| RC-17 | 9 |
| RC-13 | 6 |
| RC-8 | 6 |
| RC-15 | 5 |
| RC-14 | 5 |
| RC-4 | 5 |
| RC-16 | 4 |

### Severity changes made by the Principal

| ID | Was | Now | Why |
|---|---|---|---|
| TC-005 | P2 | **P1** | Was P2. A second class's register silently overwrites the first (data loss of a statutory record) and is the cause of SC-004's wrong school totals. |
| PC-001 | P1 | **P0** | Was P1. It is the client half of LP-002: two prompts with two keys, then settlement over-collects. One defect chain, one grade. |
| SP-003 | P1 | **P0** | Was P1 (flagged as possible P0 by the lead). Under-18 accounts are fully active without guardian consent while the product tells families a parent must confirm; no age is stored anywhere, so no age rule can ever be enforced. Safeguarding breach for a children's platform. |
| LP-001 | P0 (at go-live) | **P0** | Was "P0 at go-live". Cash/bank recording needs no payment provider and is live in the real build today; the UI double-click path (PV-001) produced a real over-payment in the Principal re-test. |
| LP-002 | P0 (at go-live) | **P0** | Was "P0 at go-live". Counted as an unresolved P0: the code ships and only a configuration switch (sandbox) stands between it and real money. |
| LP-004 | P1 | **P0** | Was P1. An unverified, self-registered organisation can make any existing account (including a child) an active member with no consent, then bill the family. Account-integrity and safeguarding breach. |
| LP-005 | P2 | **P1** | Was P2. A teacher's written feedback to one child is returned to every classmate by the API (re-tested). Not shown in any screen today, which is why it is P1 and not P0. |
| LP-008 | P2 | **P0** | Was P2. `POST /open-classes/{id}/join/` has no identity, role or enrolment check (code re-read: `openclasses.go:220`); any signed-in account, including a self-registered unverified adult, gets the live room link of a children's class. Parents receiving their own children's class links is a product decision, not part of the P0. |
| PV-001 | — (new) | **P0** | New: real double receipt from one double-click on the real build. |
| PV-002 | — (new) | **P1** | New: payments cannot be reversed. |

### Merged duplicates

| Duplicate | Kept as |
|---|---|
| RT-015 | FP-004 |
| VD-003 | SP-006 |
| PC-012 | LP-008 |
| PC-006 | LP-007 |
| SP-016 | LP-007 |
| TC-022 | LP-010 |
| RT-005 | FP-003 |
| AX-019 | RT-017 |
| V3-001 | LP-005 |
| V11-001 | VD-002 |
| FP-007 | FP-001 |
| LP-011 | SP-007 |
| SP-005 | PC-002 |
| RT-013 | FP-003 |

## All defects (one line each, by final severity)

| ID | Severity | Title | Area | Root cause | Status | Effort | Merged |
|---|---|---|---|---|---|---|---|
| LP-001 | P0 (at go-live) → **P0** | A recorded cash/bank payment can exceed the invoice balance | Logic, money, permissions | RC-9 | confirmed (P) | S |  |
| LP-002 | P0 (at go-live) → **P0** | Checkout + webhook settle more than the balance (PC-001 at settlement) | Logic, money, permissions | RC-9 | confirmed (P) | M |  |
| LP-004 | P1 → **P0** | A self-registered school can attach any real user without consent | Logic, money, permissions | RC-5, RC-17 | confirmed (P) | M |  |
| LP-008 | P2 → **P0** | Any signed-in account, including an unverified self-registered adult, gets the live room link of a children's open class; parents get every class link (PC-012) | Logic, money, permissions | RC-5, RC-17 | confirmed (P) | M |  |
| PC-001 | P1 → **P0** | Paying a fee can start two mobile-money charges, and the API can take more than the invoice | Parent controls | RC-9 | confirmed (P) | S |  |
| PV-001 | P0 | A double-click on "Record payment" records the cash twice, in the real build, today | Logic, money, permissions | RC-9 | confirmed (P) | M |  |
| SP-003 | P1 → **P0** | The under-18 safeguard is cosmetic: date of birth and class are collected, then thrown away | Staff and public | RC-17 | confirmed (P) | L |  |
| AX-001 | P1 | The public Curriculums page collapses to one letter per line on every phone (fresh load) | Accessibility and responsive | RC-8, RC-10 | confirmed (P) | S |  |
| DS-001 | P1 | Every designed page exists twice, and 139 of 164 routes branch on sample data at run time | Architecture and design system | RC-1 | confirmed (S) | XL |  |
| DS-002 | P1 | Product content is stored as sample data, so real builds lose it | Architecture and design system | RC-1 | confirmed (S) | L |  |
| DS-003 | P1 | The shell picks frames from 24 flags; designs carry their own menus; the one-frame layout is off in real builds | Architecture and design system | RC-3 | confirmed (S) | L |  |
| DS-009 | P1 | Quality gates guard the sample build and freeze today's numbers | Architecture and design system | RC-10 | confirmed (P) | M |  |
| DS-010 | P1 | No component is ever rendered in a test; reported coverage hides it | Architecture and design system | RC-10 | confirmed (L) | L |  |
| DS-011 | P1 | Writes aren't designed for double submits or for ledger and attendance invariants | Architecture and design system | RC-9 | confirmed (S) | L |  |
| DS-012 | P1 | Authorisation is reimplemented per API module; entitlements aren't enforced; there's no admin module | Architecture and design system | RC-5 | confirmed (S) | L |  |
| DS-014 | P1 | "Exact replica of the sample" is the acceptance bar, so non-working controls are required | Architecture and design system | RC-2 | confirmed (S) | S |  |
| FP-001 | P1 | Signed-in pages are sent empty and stay white for ~11 s on a phone (~21 s as served today) | Performance | RC-10, RC-14 | confirmed (P) | L |  |
| LC-001 | P1 | Schools: "Send Inquiry" and vacancy "Apply" confirm actions that never happen | Learner controls | RC-2, RC-10 | confirmed (P) | S |  |
| LC-003 | P1 | Plans: no way to buy, contradictory "Sample payment" message, fake extension request | Learner controls | RC-2, RC-10 | confirmed (P) | M |  |
| LP-003 | P1 | Voiding an invoice with a bursary award corrupts the ledger | Logic, money, permissions | RC-9 | confirmed (L) | S |  |
| LP-005 | P2 → **P1** | A teacher's private feedback is served to every classmate (V3-001) | Logic, money, permissions | RC-5 | confirmed (P) | S |  |
| PC-002 | P1 | A parent can't link a child: every "add a child" button opens "Coming soon" | Parent controls | RC-1 | confirmed (S) | L |  |
| PV-002 | P1 | A recorded payment can never be reversed or voided, so a wrong or duplicate receipt is permanent | Logic, money, permissions | RC-9, RC-17 | confirmed (P) | M |  |
| RT-001 | P1 | The learner's Library crashes on phones | Routes and links | RC-1, RC-10 | confirmed (P) | S |  |
| RT-002 | P1 | Most of the product is a "Coming soon" screen in the real build | Routes and links | RC-1, RC-10, RC-16 | confirmed (P) | XL |  |
| RT-003 | P1 | Terms of Service and Privacy Policy are "Coming soon", but sign-up says you agree to them | Routes and links | RC-1 | confirmed (P) | S |  |
| SC-001 | P1 | Invoices made on the school's screens never reach the Fees & Finance page, nor do payments and bursaries on them | School controls | RC-1, RC-10 | confirmed (P) | S |  |
| SC-002 | P1 | Billing a class twice bills every learner twice | School controls | RC-9 | confirmed (L) | M |  |
| SC-004 | P1 | School attendance counts marks per class, not learners: wrong totals and "registers taken" | School controls | RC-9, RC-10 | confirmed (P) | M |  |
| SP-001 | P1 | A visitor can't find out what Maple is | Staff and public | RC-1 | confirmed (S) | M |  |
| SP-002 | P1 | Maple staff can't moderate anything from the product | Staff and public | RC-13 | confirmed (S) | M |  |
| SP-004 | P1 | Anyone can self-register as a teacher or a school, with no checks, and Maple can't see them | Staff and public | RC-5, RC-17 | confirmed (P) | L |  |
| SP-006 | P1 | Public claims with no basis (content truth) | Staff and public | RC-2 | confirmed (L) | S |  |
| SP-007 | P1 | A password reset doesn't end existing sessions | Staff and public | RC-15 | confirmed (P) | M |  |
| SP-009 | P1 | The sign-in limit is per IP and counts successes: one person locks out a whole school or network | Staff and public | RC-15 | confirmed (P) | M |  |
| SP-017 | P1 | No staff back office in the API: users, schools, payments, plans, verification, curriculum | Staff and public | RC-5 | confirmed (P) | XL |  |
| TC-001 | P1 | Term marks can't be saved for anyone in a class once one learner's term report is published | Teacher controls | RC-9 | confirmed (P) | S |  |
| TC-002 | P1 | Double-clicking creates duplicate assignments, conversations, family messages and lessons | Teacher controls | RC-9 | confirmed (L) | M |  |
| TC-003 | P1 | A teacher can't ask learners a question or set a project from the School Network | Teacher controls | RC-1 | confirmed (L) | L |  |
| TC-005 | P2 → **P1** | Attendance is one mark per learner per day across every class and school; registers overwrite each other | Teacher controls | RC-9, RC-17 | confirmed (L) | L |  |
| TC-006 | P1 | Learners never see the teacher's School Network feedback | Teacher controls | RC-13 | confirmed (P) | M |  |
| TC-007 | P1 | An assignment can't be set for a class; it goes to every learner in all the teacher's schools | Teacher controls | RC-17 | confirmed (P) | L |  |
| V1-001 | P1 | "Report a concern" is "Coming soon" while safety links point to it | Lead items | RC-1 | confirmed (P) | M |  |
| VD-001 | P1 | The product is six visual languages, not one design system | Visual design | RC-3, RC-10, RC-16 | confirmed (P) | XL |  |
| VD-002 | P1 | Pricing page: a separate shell, cards off the edge, and 7 px text on phones | Visual design | RC-3, RC-7 | confirmed (P) | M |  |
| FP-007 | P1 | Fonts: 1.68 MB of TTF preloaded on every page (part of FP-001) | Performance | RC-10, RC-14 | confirmed (P) | S | → FP-001 |
| V3-001 | P1 | Classmates receive the teacher's private feedback (merged into LP-005) | Lead items | RC-5 | confirmed (L) | M | → LP-005 |
| VD-003 | P1 | Invented and seeded figures styled as verified facts | Visual design | RC-2 | confirmed (S) | M | → SP-006 |
| AX-002 | P2 | [SHARED] Selected, checked and expanded states never reach screen readers on the web | Accessibility and responsive | RC-6 | confirmed (L) | M |  |
| AX-003 | P2 | [SHARED] Every page has the same title, "Maple Online School" | Accessibility and responsive | RC-3 | confirmed (L) | S |  |
| AX-004 | P2 | [SHARED] No skip link and no landmarks: keyboard and screen-reader users must cross the whole menu on every page | Accessibility and responsive | RC-3 | confirmed (L) | S |  |
| AX-005 | P2 | [SHARED] Navigation is built from the wrong roles (tabs, menus, menubar) | Accessibility and responsive | RC-6 | confirmed (S) | M |  |
| AX-006 | P2 | [SHARED] Hand-built tab bars don't work with arrow keys or Space | Accessibility and responsive | RC-6 | confirmed (S) | M |  |
| AX-007 | P2 | [SHARED] The keyboard focus ring is invisible on blue hero buttons and faint on the navy School Network rail | Accessibility and responsive | RC-6 | confirmed (S) | M |  |
| AX-008 | P2 | [SHARED] Scaled "reference" frames shrink text (to 6 px) and cancel browser zoom | Accessibility and responsive | RC-7 | confirmed (S) | L |  |
| AX-009 | P2 | The School Network desktop frame breaks between 960 and about 1100 px | Accessibility and responsive | RC-8 | confirmed (S) | M |  |
| AX-010 | P2 | Phone: School Network post actions run off the screen ("Save" cut off) | Accessibility and responsive | RC-8 | confirmed (S) | M |  |
| AX-011 | P2 | [SHARED] Toasts and inline status messages aren't reliably announced | Accessibility and responsive | RC-6 | confirmed (S) | M |  |
| AX-012 | P2 | [SHARED] Text contrast failures in tokens used across portals | Accessibility and responsive | RC-7 | confirmed (S) | M |  |
| AX-015 | P2 | Keyboard and screen readers reach the hidden page behind "This page isn't part of your account" | Accessibility and responsive | RC-4, RC-5 | confirmed (S) | M |  |
| DS-004 | P2 | The signed-in identity has no "pending" state | Architecture and design system | RC-4 | confirmed (S) | S |  |
| DS-005 | P2 | The client role guard allows by default, keeps forbidden pages mounted, and copies role groups by hand | Architecture and design system | RC-5 | confirmed (S) | M |  |
| DS-006 | P2 | Four component kits; the shared library is a minority | Architecture and design system | RC-6 | confirmed (L) | XL |  |
| DS-007 | P2 | Two type, spacing and radius scales; a laundered palette; spacing ungoverned | Architecture and design system | RC-7 | confirmed (S) | L |  |
| DS-008 | P2 | Transform-scaled screenshot canvases (43 `RefScale`, 6 `FitScale`, `PortalScreen`, pricing) | Architecture and design system | RC-7 | confirmed (S) | L |  |
| DS-013 | P2 | One generic in-memory per-IP limiter that counts successes | Architecture and design system | RC-15 | confirmed (S) | L |  |
| DS-015 | P2 | Data-layer conventions are per module | Architecture and design system | RC-11 | confirmed (S) | L |  |
| DS-016 | P2 | Links are imperative pushes with casts that disable typed routes | Architecture and design system | RC-12 | confirmed (S) | L |  |
| DS-017 | P2 | An orphaned data layer and dead views | Architecture and design system | RC-13 | confirmed (S) | L |  |
| DS-018 | P2 | ~27,000 lines of uncommitted work, including 9 migrations and 7 API modules, never run by CI | Architecture and design system | RC-10, RC-16 | confirmed (S) | M |  |
| DS-019 | P2 | Internal docs and memory misstate the system | Architecture and design system | RC-16 | confirmed (S) | S |  |
| DS-021 | P2 | Data hard-coded in components | Architecture and design system | RC-2 | confirmed (S) | L |  |
| DS-022 | P2 | First render branches on JavaScript width, across seven breakpoint systems | Architecture and design system | RC-8 | confirmed (S) | L |  |
| FP-002 | P2 | The first visit to every page blanks the page area for ≥ 300 ms ("navigation blanks the screen") | Performance | RC-14 | confirmed (L) | M |  |
| FP-003 | P2 | Staff see the learner's shell, and often "This page isn't part of your account", on every cold load and refresh (RT-005, widened) | Performance | RC-4 | confirmed (S) | S |  |
| FP-004 | P2 | Public pages throw #418 at ≥ 900 px: the server renders the phone layout and the browser throws it away | Performance | RC-8 | confirmed (P) | M |  |
| FP-005 | P2 | Designed-frame pages tear down and rebuild the whole shell ("the interface rebuilds") | Performance | RC-3 | confirmed (P) | L |  |
| FP-006 | P2 | Large layout shifts: the free-trial strip and the site footer | Performance | RC-4 | confirmed (S) | M |  |
| FP-008 | P2 | Every signed-in route is over the 445 KB JS budget; the budget check doesn't look at them | Performance | RC-1, RC-10 | confirmed (S) | M |  |
| FP-010 | P2 | Main-thread blocking on phones | Performance | RC-7 | confirmed (S) | M |  |
| LC-002 | P2 | School Network "Add <event> to your calendar" says it's added, but nothing is saved | Learner controls | RC-2 | confirmed (S) | M |  |
| LC-004 | P2 | In-app links can't be opened with the keyboard | Learner controls | RC-6, RC-12 | confirmed (L) | M |  |
| LC-005 | P2 | Library never records reading, so "Continue Reading" and "Completed" can never fill | Learner controls | RC-1 | confirmed (S) | M |  |
| LC-006 | P2 | Notification bell dot is hard-coded | Learner controls | RC-2 | confirmed (L) | M |  |
| LC-007 | P2 | Search is dead everywhere for the learner | Learner controls | RC-1 | confirmed (S) | M |  |
| LC-008 | P2 | Library search and subject filters silently search "Primary 6" only | Learner controls | RC-11 | confirmed (L) | M |  |
| LC-011 | P2 | A learner can't enrol in a bootcamp | Learner controls | RC-13 | confirmed (S) | M |  |
| LC-013 | P2 | School Network buttons that go somewhere other than their label | Learner controls | RC-2 | confirmed (S) | M |  |
| LC-014 | P2 | Saved posts can't be found again | Learner controls | RC-13 | confirmed (S) | M |  |
| LC-016 | P2 | On a school profile, a post's report, Comment and Share don't work (report goes to "Coming soon") | Learner controls | RC-2 | confirmed (S) | M |  |
| LC-021 | P2 | After asking, the learner's own question looks like an open question waiting for answers | Learner controls | RC-11 | confirmed (L) | M |  |
| LP-006 | P2 | Entitlements are never enforced on the server | Logic, money, permissions | RC-5 | confirmed (P) | M |  |
| LP-007 | P2 | Adult comments reach children unmoderated; children's comments can never be approved | Logic, money, permissions | RC-5 | confirmed (P) | M |  |
| LP-009 | P2 | The API stores HTML/script in text fields unsanitised (stored-XSS latent) | Logic, money, permissions | RC-9 | partial | M |  |
| PC-003 | P2 | No real child switcher, and mixed-children lists don't say which child | Parent controls | RC-17 | confirmed (S) | M |  |
| PC-004 | P2 | Phone network tab bar: hard-coded "Messages 3", "Academics" to "Coming soon", "Calendar" to Attendance | Parent controls | RC-2, RC-3 | confirmed (L) | M |  |
| PC-005 | P2 | Family Settings has no settings: no notifications, consent, privacy, co-guardian or account controls | Parent controls | RC-1 | confirmed (S) | L |  |
| PC-007 | P2 | The School Network presents the parent as a learner or a teacher, and no parent page leads there | Parent controls | RC-3, RC-5 | confirmed (S) | M |  |
| PC-009 | P2 | Attendance shows the wrong day for parents outside East Africa | Parent controls | RC-11 | confirmed (S) | M |  |
| PC-010 | P2 | A teacher's "Message the family" note can't be answered: it opens Home | Parent controls | RC-12 | confirmed (S) | M |  |
| PC-011 | P2 | A parent can't see what work is due or what each child has coming up | Parent controls | RC-1 | confirmed (S) | M |  |
| RT-004 | P2 | The role guard misses several areas: learners and parents get the teachers' space, and a learner gets "New assignment" | Routes and links | RC-5 | confirmed (P) | M |  |
| RT-006 | P2 | Pages a role can't open still load and fetch data behind the cover | Routes and links | RC-5 | confirmed (S) | M |  |
| RT-007 | P2 | The footer on every signed-in page is mostly dead links | Routes and links | RC-1 | confirmed (S) | S |  |
| RT-008 | P2 | Buttons inside real pages lead to "Coming soon" or to pages the role can't open | Routes and links | RC-1 | confirmed (S) | M |  |
| RT-009 | P2 | Error states with no frame, heading or way out | Routes and links | RC-11 | confirmed (S) | M |  |
| RT-010 | P2 | Links that need sign-in lose their destination | Routes and links | RC-12 | partial | M |  |
| RT-011 | P2 | In-app links aren't real links | Routes and links | RC-12 | confirmed (S) | M |  |
| RT-012 | P2 | The phone tab bar changes from page to page within a portal | Routes and links | RC-3, RC-10 | confirmed (S) | M |  |
| SC-003 | P2 | The fee summary never shows bursaries, so "31% collected + 60% outstanding" leaves 9.7% unexplained | School controls | local (no shared cause) | confirmed (L) | M |  |
| SC-005 | P2 | The head of two schools can't work on the second one in Academics, School Network, Plans or phone Fees | School controls | RC-3 | confirmed (S) | M |  |
| SC-006 | P2 | A teacher can be double-booked across the head's two schools | School controls | RC-9 | confirmed (S) | M |  |
| SC-007 | P2 | Suspending a member shows "… has access again." | School controls | RC-2 | confirmed (S) | M |  |
| SC-008 | P2 | Two fee pages with different forms, date formats and totals; billing a class hides behind "Options for row N"; the phone board can't record a payment | School controls | RC-6 | confirmed (S) | M |  |
| SC-009 | P2 | Three different desktop menus inside the school portal; the design-frame menus lead to "Coming soon" or the wrong page | School controls | RC-3 | confirmed (S) | L |  |
| SC-010 | P2 | The school can't post on the School Network, and isn't told why | School controls | RC-5 | confirmed (S) | M |  |
| SC-011 | P2 | Set-up and Rosters manage almost nothing beyond invitations | School controls | RC-1 | confirmed (S) | L |  |
| SC-013 | P2 | Publishing report cards doesn't notify families; the one-learner publish has no confirmation or feedback | School controls | RC-17 | confirmed (S) | M |  |
| SC-014 | P2 | Academics figures: grade "Students" counts class places, "Subjects 48" is the national list, "Add Academic Year" makes a term | School controls | local (no shared cause) | confirmed (S) | M |  |
| SC-015 | P2 | The head can't write to anyone | School controls | RC-1 | confirmed (S) | M |  |
| SP-008 | P2 | Staff library items skip the review the screen promises, and staff can't remove them on a screen | Staff and public | RC-5 | confirmed (S) | M |  |
| SP-010 | P2 | Recovery forms claim success when the request failed, and hang with no connection | Staff and public | RC-2, RC-11 | confirmed (S) | S |  |
| SP-011 | P2 | Sign-in leads with five ways that don't exist; "Continue with Email" promises a magic link; no remember-me | Staff and public | RC-2 | confirmed (S) | S |  |
| SP-012 | P2 | The staff portal is three thin pages that speak to someone else | Staff and public | RC-1 | confirmed (S) | M |  |
| SP-014 | P2 | The desktop public header overlaps at 1280–1440; "About" can't be clicked | Staff and public | RC-8 | confirmed (S) | M |  |
| SP-015 | P2 | Email verification is optional (off by default), and emailed links point to the wrong site | Staff and public | RC-15 | confirmed (S) | S |  |
| TC-004 | P2 | Teachers are offered "Answer" on a learner's question, and it always fails | Teacher controls | RC-5 | confirmed (S) | M |  |
| TC-008 | P2 | Assignments can't be opened, edited, published later or deleted; drafts are stranded | Teacher controls | RC-1 | confirmed (S) | M |  |
| TC-009 | P2 | Opened directly, a successful "Publish assignment" leaves the filled form with no confirmation | Teacher controls | RC-12 | confirmed (S) | M |  |
| TC-010 | P2 | "Prepare report cards" creates empty report cards and hides what it skipped | Teacher controls | RC-9 | confirmed (S) | M |  |
| TC-011 | P2 | Messages: unread and stars aren't kept, the desktop hides unread, and five folders are always empty | Teacher controls | RC-11 | confirmed (S) | M |  |
| TC-012 | P2 | "Plan a Lesson" accepts a past date, and the past draft vanishes | Teacher controls | RC-9 | confirmed (S) | M |  |
| TC-013 | P2 | "New conversation" leads nowhere, and a teacher can only write to families | Teacher controls | RC-1 | confirmed (S) | M |  |
| TC-014 | P2 | "Set catch-up work" sets no work | Teacher controls | RC-2 | confirmed (S) | M |  |
| TC-016 | P2 | A teacher can't apply for a teaching vacancy | Teacher controls | RC-1 | confirmed (S) | M |  |
| TC-018 | P2 | Marked work can't be reopened or corrected | Teacher controls | RC-9 | confirmed (S) | M |  |
| TC-023 | P2 | The marking page shows "No written answer." for answers not stored as `essay` | Teacher controls | RC-11 | confirmed (S) | M |  |
| TC-024 | P2 | Marking queue and assignment lists read only the first 20 records (code-verified, not reproduced) | Teacher controls | RC-11 | partial | M |  |
| TC-025 | P2 | The teacher's School Network can't be reached from the teacher's menu or pages | Teacher controls | RC-3 | confirmed (S) | M |  |
| TC-026 | P2 | Lessons page: a teacher can't host, edit, cancel or delete | Teacher controls | RC-1 | confirmed (S) | M |  |
| VD-004 | P2 | The marketing website footer sits under working tools, inconsistently | Visual design | RC-3 | confirmed (S) | S |  |
| VD-005 | P2 | Form-dump pages for finance and teaching | Visual design | RC-6 | confirmed (S) | M |  |
| VD-006 | P2 | Imagery that is off-market, upscaled or placeholder | Visual design | local (no shared cause) | confirmed (S) | M |  |
| VD-007 | P2 | Two type scales, 78 literal sizes, and content text under 12 px | Visual design | RC-7 | confirmed (S) | L |  |
| VD-008 | P2 | Sign-in and sign-up visual defects | Visual design | RC-2 | confirmed (S) | M |  |
| VD-009 | P2 | Clipping and truncation on working pages | Visual design | RC-7 | confirmed (S) | M |  |
| VD-010 | P2 | Duplicate component styles: tabs, KPI tiles, buttons, radii | Visual design | RC-6 | confirmed (S) | L |  |
| VD-011 | P2 | Placeholder, empty and error states are the product's weakest surfaces | Visual design | RC-1 | confirmed (S) | M |  |
| VD-012 | P2 | An internal developer page is served to customers | Visual design | RC-1 | confirmed (P) | M |  |
| XP-001 | P2 | Native phone pages draw under the status bar and Dynamic Island; the feedback page's only back link is hidden | Cross-platform | RC-3 | confirmed (L) | S |  |
| XP-002 | P2 | iOS: the learner's More drawer puts its logo and Close button under the clock and Dynamic Island | Cross-platform | RC-3 | confirmed (S) | M |  |
| XP-003 | P2 | Large text breaks the learner home, Live Classes and the tab bar on iOS and Android | Cross-platform | RC-7 | confirmed (S) | M |  |
| XP-004 | P2 | iOS: opening the app from a link lands on Home instead of the linked page | Cross-platform | RC-12 | confirmed (S) | M |  |
| XP-005 | P2 | The installed web app signs the user out every time it is closed (native apps stay signed in) | Cross-platform | RC-14 | confirmed (L) | S |  |
| PC-006 | P2 | A parent's School Network comment is published at once, unmoderated, and served to learners | Parent controls | RC-5 | confirmed (L) | M | → LP-007 |
| PC-012 | P2 | At class time the parent gets "Join Class" into the children's live lessons | Parent controls | RC-5 | confirmed (L) | M | → LP-008 |
| RT-005 | P2 | "This page isn't part of your account" flashes on every page load for teachers, parents, schools and Maple staff | Routes and links | RC-4 | confirmed (L) | M | → FP-003 |
| SP-005 | P2 | Parents can't sign up | Staff and public | RC-1, RC-17 | confirmed (S) | M | → PC-002 |
| SP-016 | P2 | A learner's comment can never be published | Staff and public | RC-5 | confirmed (S) | M | → LP-007 |
| AX-013 | P3 | Field and control borders are too faint (1.4.11) | Accessibility and responsive | RC-6 | confirmed (S) | S |  |
| AX-014 | P3 | Accessible names don't contain the visible label (2.5.3) | Accessibility and responsive | RC-6 | confirmed (S) | S |  |
| AX-016 | P3 | [SHARED] Menus and dialogs: no name, no expanded state, nested buttons, no arrow keys | Accessibility and responsive | RC-6 | confirmed (S) | S |  |
| AX-017 | P3 | "How it works" plays itself even when the device asks for reduced motion | Accessibility and responsive | local (no shared cause) | confirmed (S) | S |  |
| AX-018 | P3 | Text spacing (1.4.12) hides labels behind ellipses | Accessibility and responsive | RC-7 | confirmed (S) | S |  |
| AX-020 | P3 | Forms: required fields, errors and input semantics aren't exposed | Accessibility and responsive | RC-6 | confirmed (S) | S |  |
| AX-021 | P3 | Forced colours (Windows High Contrast) lose selected states and a button edge | Accessibility and responsive | RC-6 | confirmed (S) | S |  |
| AX-022 | P3 | Three touch or click targets under 24 px | Accessibility and responsive | RC-6, RC-7 | confirmed (S) | S |  |
| AX-023 | P3 | Smaller axe items | Accessibility and responsive | local (no shared cause) | confirmed (S) | S |  |
| DS-020 | P3 | Very long view functions; styles split out to meet the 800-line rule | Architecture and design system | RC-6 | confirmed (S) | L |  |
| DS-023 | P3 | Small contract drift, and no CI check for it | Architecture and design system | RC-10 | confirmed (S) | L |  |
| FP-009 | P3 | Refetching and request waterfalls | Performance | RC-4, RC-11 | confirmed (S) | S |  |
| FP-011 | P3 | Oversized, unoptimised and lazy above-the-fold images | Performance | RC-14 | confirmed (S) | S |  |
| FP-012 | P3 | History details: scroll lost on Back for designed pages, reset on refresh; Forward refetches | Performance | RC-3 | confirmed (S) | S |  |
| LC-009 | P3 | Dead "View All" / "See All" and My Library rows | Learner controls | RC-1 | confirmed (S) | S |  |
| LC-010 | P3 | Failures show the browser's raw "Failed to fetch", and failed page loads have no retry | Learner controls | RC-11 | confirmed (S) | S |  |
| LC-012 | P3 | Notifications open pages that don't contain the item | Learner controls | RC-12 | confirmed (S) | S |  |
| LC-015 | P3 | Comments go to moderation silently | Learner controls | local (no shared cause) | confirmed (S) | S |  |
| LC-017 | P3 | Composer tools and Follow on a learner's post do nothing useful | Learner controls | RC-2 | confirmed (S) | S |  |
| LC-018 | P3 | "More filters" school preferences aren't kept | Learner controls | RC-2 | confirmed (S) | S |  |
| LC-019 | P3 | "Add Another Account" in the account menu does nothing | Learner controls | RC-2 | confirmed (S) | S |  |
| LC-020 | P3 | The application "Reference" is made up in the browser | Learner controls | RC-2 | confirmed (S) | S |  |
| LC-022 | P3 | Fees page has no actions: no invoice detail, no receipts | Learner controls | RC-1 | confirmed (S) | S |  |
| LP-010 | P3 | "1e2" and scientific notation accepted as a grade (TC-022, cross-platform) | Logic, money, permissions | RC-9 | confirmed (S) | S |  |
| LP-012 | P3 | No refund / wallet-credit path; booking money is unrecoverable | Logic, money, permissions | RC-9 | confirmed (S) | S |  |
| PC-008 | P3 | The parent is offered a post composer that refuses only after she has written | Parent controls | RC-2, RC-5 | confirmed (S) | S |  |
| PC-013 | P3 | The pay panel opens away from the invoice, with a raw amount and an unhelpful message | Parent controls | local (no shared cause) | confirmed (S) | S |  |
| PC-014 | P3 | Report cards list class titles as subjects ("Primary 1A" on an S3 learner's report) | Parent controls | local (no shared cause) | confirmed (S) | S |  |
| RT-014 | P3 | Bad ids show "Coming soon", the wrong page or a silent redirect instead of "not found" | Routes and links | RC-1, RC-12 | confirmed (S) | S |  |
| RT-016 | P3 | Desktop Messages: opening a conversation doesn't change the address | Routes and links | RC-12 | confirmed (S) | S |  |
| RT-017 | P3 | Real pages without an h1 | Routes and links | RC-3 | confirmed (S) | S |  |
| RT-018 | P3 | Links that go to the wrong place, or do nothing | Routes and links | RC-12 | confirmed (S) | S |  |
| SC-012 | P3 | Records can't be corrected: lessons, terms, rooms, classes, fee items, bursaries | School controls | RC-1 | confirmed (S) | S |  |
| SC-016 | P3 | Ledger statement calls a cancelled invoice "paid", shows raw method codes, and cancelling doesn't tell the family | School controls | RC-9 | confirmed (S) | S |  |
| SC-017 | P3 | Fees pickers look like drop-downs but step to the next value on each tap | School controls | RC-2, RC-6 | confirmed (S) | S |  |
| SP-013 | P3 | Signed-out footer links bounce silently back to sign-in | Staff and public | RC-1 | confirmed (S) | S |  |
| SP-018 | P3 | A rejected library item's reason never reaches the author | Staff and public | RC-13 | confirmed (S) | S |  |
| SP-019 | P3 | Sign-up reveals whether an email has an account | Staff and public | RC-15 | confirmed (S) | S |  |
| TC-015 | P3 | Answers review: "Mark as helpful" alone isn't saved | Teacher controls | RC-2 | confirmed (S) | S |  |
| TC-017 | P3 | The teacher composer can't post a teaching idea, resource or question | Teacher controls | local (no shared cause) | confirmed (S) | S |  |
| TC-019 | P3 | "Report this post" is offered on the teacher's own posts | Teacher controls | RC-5 | confirmed (S) | S |  |
| TC-020 | P3 | Missing confirmations and inconsistent formats on teacher forms | Teacher controls | local (no shared cause) | confirmed (S) | S |  |
| TC-021 | P3 | Choice chips and the publish switch: state not exposed, keys inconsistent | Teacher controls | RC-6 | confirmed (S) | S |  |
| V2-001 | P3 | Two different "Questions" counts on the learner space (menu 2, tab 0) | Lead items | RC-11 | confirmed (L) | S |  |
| VD-013 | P3 | Content width and title alignment change from page to page | Visual design | RC-3, RC-7 | confirmed (S) | S |  |
| VD-014 | P3 | Phone headers appear on some pages and not others | Visual design | RC-3 | confirmed (S) | S |  |
| VD-015 | P3 | The report card does not look like an official document | Visual design | local (no shared cause) | confirmed (S) | S |  |
| VD-016 | P3 | Raw data formatting in tools that handle money and marks | Visual design | RC-11 | confirmed (S) | S |  |
| VD-017 | P3 | Navigation labels and icons that don't match | Visual design | RC-3 | confirmed (S) | S |  |
| XP-006 | P3 | Web-app install metadata is incomplete: no install tags in the server HTML, no `viewport-fit=cover`, no touch or maskable icon, no offline start | Cross-platform | RC-14 | confirmed (S) | S |  |
| XP-007 | P3 | Sign-in offers platform-wrong options: "Continue with Apple" on Android, "Face ID, Touch ID, Windows Hello" everywhere | Cross-platform | RC-2 | confirmed (S) | S |  |
| XP-008 | P3 | Android: sheets don't dim the status bar | Cross-platform | RC-6 | confirmed (S) | S |  |
| XP-009 | P3 | Native touch targets are below the iOS (44 pt) and Android (48 dp) minimums | Cross-platform | RC-6 | confirmed (S) | S |  |
| AX-019 | P3 | More pages without an h1 (adds to RT-017) | Accessibility and responsive | RC-3 | confirmed (S) | S | → RT-017 |
| LP-011 | P3 | A password reset / sign-out doesn't revoke the access token; no account-ban path (cite SP-007) | Logic, money, permissions | RC-15 | confirmed (S) | S | → SP-007 |
| RT-013 | P3 | Every non-learner page asks for the learner's plan and gets a 403 | Routes and links | RC-4 | confirmed (S) | S | → FP-003 |
| RT-015 | P3 | Public pages throw React hydration error #418 | Routes and links | RC-8 | confirmed (S) | S | → FP-004 |
| TC-022 | P3 | Score accepts scientific notation | Teacher controls | RC-9 | confirmed (L) | S | → LP-010 |
| V11-001 | P3 | Empty white box under the pricing hero on phones (merged into VD-002) | Lead items | RC-3, RC-7 | confirmed (L) | S | → VD-002 |

## Found during the fixes (after the audit)

Not in the totals above, which stay as the audit measured them. Each is re-tested at its phase's independent re-check.

| ID | Severity | Title | Area | Root cause | Status | Effort | Planned in |
|---|---|---|---|---|---|---|---|
| SC-018 | P2 | On a phone, the school fees board has no way to record a cash or bank payment | School controls | RC-1, RC-8 | confirmed in code | S | T-01 (phase 0b, owner's decision 2026-11-09) |
| PC-015 | P3 | The parent's "More children" chevron only shows a toast | Parent controls | RC-2 | confirmed in code | S | T-07 |
| SP-020 | P3 | The staff console's Settings and unbuilt menu items answer with a toast | Staff and public | RC-2 | confirmed in code | S | T-06, T-07 |
| PV-003 | P2 | Once, a payment was saved with fewer digits than the amount field showed | Logic, money, permissions | RC-9 | seen once, not reproduced | S | not planned yet (owner to decide) |
| XP-010 | P3 | A failed request on a phone shows the raw network error | Cross-platform | RC-11 | seen on Android and iOS | S | T-07 |
