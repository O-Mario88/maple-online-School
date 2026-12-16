# 04e · School controls (functional QA): does every control a school leader can reach work, is the result really saved, and are the school's figures right?

Audit Agent 5 · 8 Nov 2026 · real build `http://localhost:8098` on the design API `http://localhost:8088` (`maple_design`), as INSTITUTION (Dr. James Mukasa, headteacher of **Kampala Hill School**, institution 1, and **Lakeview International School**, institution 2). Cross-checks as PARENT (Grace Namukasa), STUDENT (Daniel Okello) and TEACHER (Sarah N.). Branch `app-mock-screens` @ `33cd6fb` plus uncommitted work. I changed no app code, tests, migrations or seed data, never touched `maple_dev`, sent nothing outside the app (no SMTP is configured, so the two invitation emails only reach the API log) and made no real payment (cash records only; no checkout). I made **30 write requests through the product** (section 7; `EV/writes.jsonl`, 32 lines with one correction and one side-effect summary), including **one harness accident that I repaired**: a script pressed the wrong "Remove" and deleted seeded Lakeview lesson 3; I re-created it through the Timetable screen (lesson 46, same class, day, time, room and term). Evidence is in `evidence/school-controls/` (`EV/` below); scripts in the kit folder `$K/sc/`.

Known findings are cited by ID and not re-reported: RT-002, RT-007, RT-008, RT-012, RT-016, RT-018, LC-002, LC-003, LC-004, LC-007, LC-010, LC-013, LC-014, LC-019, TC-001, TC-005, TC-010, TC-011, TC-013, TC-019, TC-021, PC-001, PC-006, PC-014, V1-001.

## Most important things I found

| # | ID | Sev | Finding | Seen on |
|---|---|---|---|---|
| 1 | SC-001 | **P1** | **Invoices the school makes on its own screens never reach the Fees & Finance page, nor do payments on them.** Both invoice forms send no term, so the invoice is stored with `term: null`; the board shows the current term only and drops it, with every payment and bursary on it. I billed the AUDIT class (INV-000016, UGX 1,000), recorded UGX 400 cash (RCT-000008), UGX 100 more on the phone (RCT-000009) and waived UGX 100: the ledger and the API moved (collected 3,060,000 → 3,060,500; journal balanced) but **the board stayed at "UGX 3,060,000 · 31%", "UGX 5,950,000 · 60%", "15 invoices"**, "Recent Payments" never listed the cash and the daily cash-book CSV has nothing for today. | desktop + phone web |
| 2 | SC-002 | **P1** | **Billing a class twice bills every learner twice.** The API skips "already billed this term" only when a term is sent, and the screens never send one. Two runs of "Create invoices" on the same class and fee made INV-000016 and INV-000017 for Daniel; both toasts said "Created 1 invoice", the family got two "New invoice" notes. | desktop (API; phone uses the same call) |
| 3 | SC-004 | **P1** | **School-wide attendance totals are invented.** Today's page says **Present 9 · Late 7 · Registers taken 7/9**; the records say 4 learners (3 present, 1 late) from **one** register. It adds up each class's marks, and since a mark belongs to the learner for the whole day (TC-005), Daniel's one "late" counts in 7 classes and 6 classes that took no register count as "taken". | desktop + phone web |
| 4 | SC-005 | P2 | **The head can't reach his second school in half the portal.** Rosters, Timetable, Attendance, Report cards and the Ledger switch schools; **Academics, the School Network school space, the plan page and phone Fees show only Kampala Hill**, and Academics' "Kampala Hill School. Switch school" opens the role sheet with no schools in it. | desktop + phone web |
| 5 | SC-003 | P2 | **"31% collected + 60% outstanding": the missing 9.7% is bursaries.** Reconciled to the shilling: 9,980,000 billed = 3,060,000 paid + **970,000 waived by four bursary awards** + 5,950,000 owed; the journal agrees (debits = credits = 14,010,000; bursary expense 970,000). Only the phone's "Collection details" sheet shows the waived figure. | desktop + phone web |
| 6 | SC-007 | P2 | **Suspending someone says the opposite.** Two taps on "Suspend" did suspend Peter Opio (API `suspended`, "suspended" after reload), but the toast said **"Peter Opio has access again."** | desktop web |
| 7 | SC-006 | P2 | **A teacher can be double-booked across the head's two schools.** Clashes inside one school are refused with a clear reason; Sarah N. at Lakeview Saturday 07:00 was accepted while she teaches Kampala Hill's AUDIT class at that hour. | desktop (API rule) |
| 8 | SC-010 | P2 | **The school can't post on the School Network and isn't told why.** "Create Post / Publish Event / Add Job" leave the school space; posting is refused (403 "School Network keeps each level, class and school to its own people.") because Kampala Hill isn't a verified, published network school. Neither of his schools is in the directory; the listed "Lakeview International School" is another record (id 3). | desktop + phone web |
| 9 | SC-013 | P2 | **Publishing report cards tells families nothing.** Both publish controls work and the parent sees the card at once (reports 5, 6), but no notification is created although the toast says "Families can see it now."; "Publish to the family" on one learner has no confirmation and no message. | desktop web |
| 10 | SC-008 | P2 | **Two fee pages with different forms, date formats and totals.** `/fees` shows the API totals (Billed 9,981,000) and ISO-date forms; Fees & Finance shows 9,980,000 and DD/MM/YYYY sheets; on desktop its only "Invoice a class" is the ⋮ "Options for row N"; the phone board can't record a payment. | desktop + phone web |

What works well: **the ledger is sound.** Every write posted a balanced journal (after all my writes: 90 lines, debits = credits = 14,013,600; receivable 5,950,400 = the API's outstanding = the learners' statements). Daniel's INV-000016 reads the same for the school, the parent and the learner (UGX 1,000, bursary 100, paid 400 → balance 500, then 400). Cancelling an unpaid invoice posts a reversing entry; a bursary can't be awarded twice to one invoice or beyond its budget; a tuition bursary refuses an invoice without tuition; back-dated cash is refused before the invoice day or in the future; instalment plans must add to 100% and fall due in order; reminders aren't repeated the same day. **Forms validate well** and the money and class forms send **one** request on a double-click (fee, payment on desktop and phone, room, class; the enrolment's double request is absorbed by the API). **Rosters, Timetable, Attendance, Report cards and the Ledger switch schools.** A timetable lesson reaches the teacher, the learner and the parent. The head's view of family conversations is honestly read-only. Tab reaches 845 of 856 controls on 12 school pages (the rest are greyed out).

## 1. Coverage

| Item | Desktop 1440×900 | Phone 390×844 (`isMobile`, touch) |
|---|---|---|
| School routes from the brief, opened as INSTITUTION on the real build | **26 / 26**: menu 13 (`/`, `/admin/onboarding`, `/fees`, `/learn/live`, `/learn/library`, `/messages`, `/curriculum`, `/admin/rosters`, `/admin/timetable`, `/admin/attendance`, `/admin/report-cards`, `/admin/academics`, `/admin/finance/ledger`) + `/admin/finance/fees`, `/network/school`, `/marks/1`, `/register/1`, `/report/2`, `/messages/1`, `/messages/new`, `/inbox`, `/more`, `/plans` + redirects `/admin/accounting` (→ `/admin/finance/accounting`, "Coming soon"), `/admin/community` (→ `/network/school`), `/admin/library` (→ `/learn/library`) | **26 / 26** |
| Extra pages opened | `/report/5`, `/report/6`, `/messages/5`, `/marks/11`, `/register/6`, `/register/7`, `/network`, `/learners/{1–10}`; as PARENT `/fees`, `/report/6`; Lakeview tab of every page that has one | `/fees` record payment, Fees & Finance sheets |
| Interactive elements found (DOM + ARIA roles, visible) | **1,505** | **1,115** |
| Pointer-only elements with no role | **0** | **0** |
| First-level clicks (fresh load each; shell/footer once; **every non-GET call aborted**, which doubles as the failure test) | **581** | **469** |
| Second-level: menus, sheets and tabs opened / controls inside clicked | **25** of 27 opened (2 of my trigger names matched nothing; the same menus were opened via "Switch mode") / **236** (47 "error" = sheet controls hidden behind an open sheet or greyed out; their journeys cover them) | **18** of 31 opened (13 desktop-only triggers don't exist on the phone: Add Fee Item, Record Manual Payment, Set Installment Deadlines, the ⋮, the board's tabs, Academics' tabs; see SC-008) / **200** |
| Distinct controls classified (identical repeats on a page merged; redirect pages merged into their targets) | **415** | **332** (456 table rows in all) |
| Keyboard: Tab reachability | 12 pages, **845 / 856** reached (the 11 not reached are all greyed out) | not applicable |
| Keyboard: activation | 15 controls × Enter and Space (`keyboard.jsonl`) | not applicable |
| End-to-end journeys with real writes | 10 (section 3), cross-checked as PARENT, STUDENT and TEACHER through the API and on the parent's screen | finance re-run on the phone (sheets, CSVs, a cash payment on `/fees`); every page's controls in the click pass |
| Failure simulation (`page.route` abort) | every write in the click pass, plus a targeted aborted payment | every write in the click pass |
| Double-submit | add fee, add grade stream, add room, enrolment, record payment (POST held 1.5 s), invoice twice (deliberate), invite | record payment (double tap, POST held) |
| Finance reconciliation | every invoice, payment, bursary award and journal line of both schools, before and after my writes (section 4) | |

**Method.** Agent 4's kit adapted to INSTITUTION (`$K/sc/`): inventory (`EV/inventory.json`, `EV/inv-*.jpg`), first-level click pass with writes aborted (`EV/exercise-{1440,390}.jsonl`, screenshots `EV/ex/`), second-level pass for sheets and tabs (`EV/exercise2-*.jsonl`, `EV/ex2/`), keyboard (`EV/keyboard.jsonl`), and journeys with real writes (`EV/j1-setup.jsonl` … `EV/j10-phone.jsonl`, screenshots `EV/j/`, downloaded CSVs `EV/j/*.csv`). Journey helpers record each write's method, path, status and reply (`$K/sc/jlib.mjs`). Classification is automatic, then overridden by hand where a journey showed the truth; `$K/sc/table.py` holds every override with its reason, and the full table is `EV/control-inventory.md`.

**Harness notes.** (1) My journeys ran while the click passes were still going; my new records (class 11, fee item 9, bursary 4) appear as extra chips in some later click-pass rows. The passes aborted every write, so they changed nothing. (2) One journey script pressed the first "Remove" on Lakeview's timetable instead of my own lesson and deleted seeded lesson 3; I logged it and re-created it through the screen (lesson 46, same class, day, time, room, term). (3) My first journey run logged that DELETE under the wrong id; `writes.jsonl` carries the correction.

**Not covered, and why**
- **Installed web app (PWA), iOS, Android, 320 px and 1024/1920 widths:** not in my task. Every defect says "not checked" for them.
- **A mobile-money or card payment:** forbidden by the brief; I recorded only cash through the school's own forms.
- **Accepting an invitation, and a parent link request:** would need the invitee's account (no SMTP; the invited addresses are `example.invalid`) or a parent claim (PC-002, "Coming soon"). The Family links queue was empty.
- **Changing branding, terms in Set-up, subjects, grading scales:** no control exists (SC-011, SC-014). I didn't add a term (it could never be edited or removed again, SC-012) — validation only.
- **Moving a learner between classes, bulk import, deactivating a parent:** not offered (SC-011).
- **Joining a live class and the meeting link:** not clicked (Agents 2 and 4 covered the same control).
- **Sign out:** not clicked. **Share:** browser share sheet, not observable.
- **Agent 7's area:** API permissions and accounting rules beyond what the screens do (two code-level suspicions are passed on in section 6).

## 2. Results

### 2.1 Classification counts (distinct controls; repeats on a page merged)

| Class | Meaning | Desktop | Phone |
|---|---|---|---|
| works | Right action; saved where it should be | **316** | **282** |
| works-no-persist | Shows it worked, but it isn't kept | **4** | **1** |
| dead | Does nothing | **13** | **0** |
| misleading | Does something other than its label says, or says something false | **36** | **23** |
| coming-soon | Goes to a "Coming soon" page or says so honestly | **35** | **20** |
| disabled-ok | Honestly greyed out until valid | **9** | **4** |
| broken | Errors or refuses its main action | **1** | **1** |
| not-verifiable | Nothing observable here (share sheet; sign out not clicked) | **1** | **1** |
| **Total** | | **415** | **332** |

"works" includes form fields and choice chips that do their small job; the journeys show which of the bigger actions really save (section 3). The **misleading** rows are mostly: the design-frame menus (SC-009), the network school space's buttons (SC-010), "Suspend" (SC-007), the fee pickers (SC-017), "Options for row N" (SC-008), the second invoice form (SC-001/SC-002), "Add Academic Year" (SC-014), "Switch school" (SC-005), the plan buttons (LC-003), "New conversation" (SC-015), and footer links into learner pages (RT-007). **Coming-soon** rows are the footer (RT-007), the design menus' Admissions / Accounting / Growth / Profile / Settings / Subscription (SC-009), Grading Scales and Competency Framework (honest), and network "Update Admissions" / "Settings". **Dead** rows are the Messages folders (TC-011), three search boxes (LC-007), the fee table's tick boxes, and four network menu entries (Teaching Opportunities, Events, Partnerships, Analytics). The **broken** row is "Save marks" on `/marks/1` (TC-001).

### 2.2 Control inventory

Columns: page, control (`×N` = N identical controls), type (ARIA role), result at each width, whether the effect is saved (verified through the API: yes / no / n-a), what it does with the evidence row, and the defect ID. Generated by `$K/sc/table.py` from the click passes plus the journeys; the same table is in `EV/control-inventory.md`.

| # | Page | Control | Type | Desktop 1440 | Phone 390 | Persisted | What it does / evidence | Defect |
|---|---|---|---|---|---|---|---|---|
| 1 | / | Notifications | button | works | works | n-a | Opens /inbox ("You're all caught up": invoices/receipts only; nothing for a head) · `exercise-1440.jsonl /#0` |  |
| 2 | / | School Mode. Switch mode ×2 | button | works | works | n-a | Opens "Switch Your Role & School": School Mode / Teacher Mode / Add Another Account / Sign out; no school list · `exercise-1440.jsonl /#1` | SC-005, LC-019 |
| 3 | / | Dashboard | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#2` |  |
| 4 | / | Set-up | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#3` |  |
| 5 | / | Fees | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#4` |  |
| 6 | / | Lessons | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#5` |  |
| 7 | / | Library | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#6` |  |
| 8 | / | Messages | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#7` |  |
| 9 | / | Curriculum | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#8` |  |
| 10 | / | Rosters | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#9` |  |
| 11 | / | Timetable | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#10` |  |
| 12 | / | Attendance | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#11` |  |
| 13 | / | Report cards | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#12` |  |
| 14 | / | Academic year | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#13` |  |
| 15 | / | Student ledger | menuitem | works | — | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl /#14` |  |
| 16 | / | Choose a plan | button | works | works | n-a | Opens /plans · `exercise-1440.jsonl /#16` |  |
| 17 | / | School fees, Bill classes, record payments, export the ledger | button | works | works | n-a | Opens /fees (the second, plainer fees page with its own forms) · `exercise-1440.jsonl /#18` | SC-008 |
| 18 | / | Staff and set-up, Invite teachers and manage your school | button | works | works | n-a | Opens /admin/onboarding · `exercise-1440.jsonl /#19` |  |
| 19 | / | Curriculum, The Uganda subjects your classes follow | button | works | works | n-a | Opens /curriculum · `exercise-1440.jsonl /#20` |  |
| 20 | / | Messages, Every conversation between staff and families | button | works | works | n-a | Opens /messages (read-only oversight of teacher–family threads) · `exercise-1440.jsonl /#21` |  |
| 21 | / | Biology Live Classes, P1 · Biology | button | works | works | n-a | "My classes": opens /register/{id}; the head can take any class's register (TC-005 applies) · `exercise-1440.jsonl /#22` | TC-005 |
| 22 | / | English Live Classes, P1 · English | button | works | works | n-a | "My classes": opens /register/{id}; the head can take any class's register (TC-005 applies) · `exercise-1440.jsonl /#23` | TC-005 |
| 23 | / | Form 3 Advanced Maths, S3 | button | works | works | n-a | "My classes": opens /register/{id}; the head can take any class's register (TC-005 applies) · `exercise-1440.jsonl /#24` | TC-005 |
| 24 | / | Mathematics Live Classes, P1 · Mathematics | button | works | works | n-a | "My classes": opens /register/{id}; the head can take any class's register (TC-005 applies) · `exercise-1440.jsonl /#25` | TC-005 |
| 25 | / | O-Level Mathematics, S2 | button | works | works | n-a | "My classes": opens /register/{id}; the head can take any class's register (TC-005 applies) · `exercise-1440.jsonl /#26` | TC-005 |
| 26 | / | O-Level Science, S2 | button | works | works | n-a | "My classes": opens /register/{id}; the head can take any class's register (TC-005 applies) · `exercise-1440.jsonl /#27` | TC-005 |
| 27 | / | Primary 1A, P1 | button | works | works | n-a | "My classes": opens /register/{id}; the head can take any class's register (TC-005 applies) · `exercise-1440.jsonl /#28` | TC-005 |
| 28 | / | Primary 1B, P1 | button | works | works | n-a | "My classes": opens /register/{id}; the head can take any class's register (TC-005 applies) · `exercise-1440.jsonl /#29` | TC-005 |
| 29 | / | Primary 1C, P1 | button | works | works | n-a | "My classes": opens /register/{id}; the head can take any class's register (TC-005 applies) · `exercise-1440.jsonl /#30` | TC-005 |
| 30 | / | Primary 6 Mathematics, P6 | button | works | works | n-a | "My classes": opens /register/{id}; the head can take any class's register (TC-005 applies) · `exercise-1440.jsonl /#31` | TC-005 |
| 31 | / | Biology Live Classes, See who needs you | button | works | works | n-a | Opens /learners/{class} · `exercise-1440.jsonl /#32` |  |
| 32 | / | English Live Classes, See who needs you | button | works | works | n-a | Opens /learners/{class} · `exercise-1440.jsonl /#33` |  |
| 33 | / | Form 3 Advanced Maths, See who needs you | button | works | works | n-a | Opens /learners/{class} · `exercise-1440.jsonl /#34` |  |
| 34 | / | Mathematics Live Classes, See who needs you | button | works | works | n-a | Opens /learners/{class} · `exercise-1440.jsonl /#35` |  |
| 35 | / | O-Level Mathematics, See who needs you | button | works | works | n-a | Opens /learners/{class} · `exercise-1440.jsonl /#36` |  |
| 36 | / | O-Level Science, See who needs you | button | works | works | n-a | Opens /learners/{class} · `exercise-1440.jsonl /#37` |  |
| 37 | / | Primary 1A, See who needs you | button | works | works | n-a | Opens /learners/{class} · `exercise-1440.jsonl /#38` |  |
| 38 | / | Primary 1B, See who needs you | button | works | works | n-a | Opens /learners/{class} · `exercise-1440.jsonl /#39` |  |
| 39 | / | Primary 1C, See who needs you | button | works | works | n-a | Opens /learners/{class} · `exercise-1440.jsonl /#40` |  |
| 40 | / | Primary 6 Mathematics, See who needs you | button | works | works | n-a | Opens /learners/{class} · `exercise-1440.jsonl /#41` |  |
| 41 | / | Daniel Okello, Term 3 2026 · Published | button | works | works | n-a | Opens /report/{id}; drafts editable by the head (j5) · `exercise-1440.jsonl /#42` |  |
| 42 | / | Grace N., Term 3 2026 · Draft | button | works | works | n-a | Opens /report/{id}; drafts editable by the head (j5) · `exercise-1440.jsonl /#43` |  |
| 43 | / | Mary N., Term 3 2026 · Published | button | works | works | n-a | Opens /report/{id}; drafts editable by the head (j5) · `exercise-1440.jsonl /#44` |  |
| 44 | / | Samuel N., Term 3 2026 · Draft | button | works | works | n-a | Opens /report/{id}; drafts editable by the head (j5) · `exercise-1440.jsonl /#45` |  |
| 45 | / | Maple Online School Learning Without Borders, home | link | coming-soon | coming-soon | n-a | Footer → /welcome (Coming soon) · `exercise-1440.jsonl /#46` | RT-007 |
| 46 | / | My Plan | link | misleading | misleading | n-a | Footer → /learn/plan (Coming soon) (not part of your account) · `exercise-1440.jsonl /#47` | RT-007 |
| 47 | / | Subjects | link | coming-soon | coming-soon | n-a | Footer → /explore (Coming soon) · `exercise-1440.jsonl /#48` | RT-007 |
| 48 | / | Videos | link | misleading | misleading | n-a | Footer → /learn/lessons (Coming soon) (not part of your account) · `exercise-1440.jsonl /#49` | RT-007 |
| 49 | / | Assignments | link | misleading | misleading | n-a | Footer → /learn/assignments (not part of your account) · `exercise-1440.jsonl /#50` | RT-007 |
| 50 | / | Progress | link | misleading | misleading | n-a | Footer → /learn/progress (Coming soon) (not part of your account) · `exercise-1440.jsonl /#51` | RT-007 |
| 51 | / | Library | link | works | works | n-a | → /learn/library  Notes, textbooks, past papers and videos from your teachers and Maple. / Browse · `exercise-1440.jsonl /#52` |  |
| 52 | / | Help Center | link | coming-soon | coming-soon | n-a | Footer → /help (Coming soon) · `exercise-1440.jsonl /#53` | RT-007 |
| 53 | / | Contact Support | link | coming-soon | coming-soon | n-a | Footer → /help (Coming soon) · `exercise-1440.jsonl /#54` | RT-007 |
| 54 | / | FAQs | link | coming-soon | coming-soon | n-a | Footer → /help (Coming soon) · `exercise-1440.jsonl /#55` | RT-007 |
| 55 | / | Student Guides | link | coming-soon | coming-soon | n-a | Footer → /help (Coming soon) · `exercise-1440.jsonl /#56` | RT-007 |
| 56 | / | Parent Guides | link | coming-soon | coming-soon | n-a | Footer → /help (Coming soon) · `exercise-1440.jsonl /#57` | RT-007 |
| 57 | / | Learning Resources | link | works | works | n-a | Footer → /learn/library · `exercise-1440.jsonl /#58` | RT-007 |
| 58 | / | Study Tips | link | coming-soon | coming-soon | n-a | Footer → /shorts (Coming soon) · `exercise-1440.jsonl /#59` | RT-007 |
| 59 | / | Policies | link | coming-soon | coming-soon | n-a | Footer → /terms (Coming soon) · `exercise-1440.jsonl /#60` | RT-007 |
| 60 | / | Downloads | link | works | works | n-a | Footer → /learn/library · `exercise-1440.jsonl /#61` | RT-007 |
| 61 | / | Announcements | link | coming-soon | coming-soon | n-a | Footer → /digest (Coming soon) · `exercise-1440.jsonl /#62` | RT-007 |
| 62 | / | About Maple | link | coming-soon | coming-soon | n-a | Footer → /about (Coming soon) · `exercise-1440.jsonl /#63` | RT-007 |
| 63 | / | Our Educators | link | coming-soon | coming-soon | n-a | Footer → /teachers (Coming soon) · `exercise-1440.jsonl /#64` | RT-007 |
| 64 | / | Careers | link | coming-soon | coming-soon | n-a | Footer → /about (Coming soon) · `exercise-1440.jsonl /#65` | RT-007 |
| 65 | / | News & Updates | link | coming-soon | coming-soon | n-a | Footer → /digest (Coming soon) · `exercise-1440.jsonl /#66` | RT-007 |
| 66 | / | Email address for the newsletter | input:email | works | works | n-a | Footer → same page · Enter an email address like name@example.com. · `exercise-1440.jsonl /#67` | RT-007 |
| 67 | / | Subscribe | button | works | works | n-a | Footer → same page · Enter an email address like name@example.com. · `exercise-1440.jsonl /#68` | RT-007 |
| 68 | / | Get it on Google Play | link | works | works | n-a | Footer → same page · The Maple app is coming to Google Play soon. · `exercise-1440.jsonl /#69` | RT-007 |
| 69 | / | Download on the App Store | link | works | works | n-a | Footer → same page · The Maple app is coming to the App Store soon. · `exercise-1440.jsonl /#70` | RT-007 |
| 70 | / | Privacy Policy | link | coming-soon | coming-soon | n-a | Footer → /privacy (Coming soon) · `exercise-1440.jsonl /#71` | RT-007 |
| 71 | / | Terms of Service | link | coming-soon | coming-soon | n-a | Footer → /terms (Coming soon) · `exercise-1440.jsonl /#72` | RT-007 |
| 72 | / | Cookie Settings | link | coming-soon | coming-soon | n-a | Footer → /privacy (Coming soon) · `exercise-1440.jsonl /#73` | RT-007 |
| 73 | / | Accessibility | link | coming-soon | coming-soon | n-a | Footer → /help (Coming soon) · `exercise-1440.jsonl /#74` | RT-007 |
| 74 | / | Language: English. Change language | button | coming-soon | coming-soon | n-a | Footer → same page (Coming soon) · `exercise-1440.jsonl /#75` | RT-007 |
| 75 | /admin/onboarding | School profile | button | works | works | n-a | Step labels jump to the step (j1); "School profile" only lists the two schools, nothing to edit; "Curriculum" is a fixed banner · `exercise-1440.jsonl /admin/onboarding#18` | SC-011 |
| 76 | /admin/onboarding | Curriculum | button | works | works | n-a | Step labels jump to the step (j1); "School profile" only lists the two schools, nothing to edit; "Curriculum" is a fixed banner · `exercise-1440.jsonl /admin/onboarding#19` | SC-011 |
| 77 | /admin/onboarding | Invite people | button | works | works | n-a | Step labels jump to the step (j1); "School profile" only lists the two schools, nothing to edit; "Curriculum" is a fixed banner · `exercise-1440.jsonl /admin/onboarding#20` | SC-011 |
| 78 | /admin/onboarding | Family links | button | works | works | n-a | Step labels jump to the step (j1); "School profile" only lists the two schools, nothing to edit; "Curriculum" is a fixed banner · `exercise-1440.jsonl /admin/onboarding#21` | SC-011 |
| 79 | /admin/onboarding | Back | button | disabled-ok | disabled-ok | n-a | Greyed out on step 1 · `exercise-1440.jsonl /admin/onboarding#22` |  |
| 80 | /admin/onboarding | Continue | button | works | works | n-a | Next step; on step 4 becomes "Finish" → toast "Set-up saved. Come back any time." with no request (j1) · `exercise-1440.jsonl /admin/onboarding#23` | SC-011 |
| 81 | /fees | Fee name ×2 | input:text | works | works | n-a | Form field · `exercise-1440.jsonl /fees#18` |  |
| 82 | /fees | Amount (UGX) ×3 | input:text | works | works | n-a | Form field · `exercise-1440.jsonl /fees#19` |  |
| 83 | /fees | Add fee ×2 | button | works | works | yes | Second "add a fee" form (validation seen; same API as the Fees & Finance sheet, verified there) · `exercise-1440.jsonl /fees#20` | SC-008 |
| 84 | /fees | ✓ Biology Live Classes | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#21` | TC-021 |
| 85 | /fees | English Live Classes | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#22` | TC-021 |
| 86 | /fees | Mathematics Live Classes | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#23` | TC-021 |
| 87 | /fees | O-Level Mathematics | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#24` | TC-021 |
| 88 | /fees | O-Level Science | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#25` | TC-021 |
| 89 | /fees | Primary 1A | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#26` | TC-021 |
| 90 | /fees | Primary 1B | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#27` | TC-021 |
| 91 | /fees | Primary 1C | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#28` | TC-021 |
| 92 | /fees | Primary 6 Mathematics | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#29` | TC-021 |
| 93 | /fees | Term 3 tuition · UGX 450,000 | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#30` | TC-021 |
| 94 | /fees | Science & virtual lab pack · UGX 120,000 | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#31` | TC-021 |
| 95 | /fees | Tuition Fee · UGX 450,000 | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#32` | TC-021 |
| 96 | /fees | Boarding Fee · UGX 1,200,000 | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#33` | TC-021 |
| 97 | /fees | Lunch Fee · UGX 150,000 | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#34` | TC-021 |
| 98 | /fees | Examination Fee · UGX 200,000 | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#35` | TC-021 |
| 99 | /fees | Development Fee · UGX 100,000 | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#36` | TC-021 |
| 100 | /fees | ICT Fee · UGX 250,000 | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#37` | TC-021 |
| 101 | /fees | Due date (YYYY-MM-DD, optional) | input:text | works | works | n-a | Form field · `exercise-1440.jsonl /fees#38` |  |
| 102 | /fees | Create invoices | button | misleading | misleading | yes | Second invoice form: sends no term (like the sheet, j7a) so its invoices are left off the Fees & Finance board and can be billed twice; disabled until a fee is chosen · `exercise-1440.jsonl /fees#39` | SC-001, SC-002, SC-008 |
| 103 | /fees | ✓ Peter Opio · UGX 700,000 due | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#40` | TC-021 |
| 104 | /fees | John Achieng · UGX 700,000 due | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#41` | TC-021 |
| 105 | /fees | James Otim · UGX 700,000 due | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#42` | TC-021 |
| 106 | /fees | Mary Atim · UGX 700,000 due | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#43` | TC-021 |
| 107 | /fees | Ruth Adong · UGX 475,000 due | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#44` | TC-021 |
| 108 | /fees | John Otim · UGX 475,000 due | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#45` | TC-021 |
| 109 | /fees | Mary Achieng · UGX 250,000 due | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#46` | TC-021 |
| 110 | /fees | Peter Atim · UGX 400,000 due | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#47` | TC-021 |
| 111 | /fees | James Opio · UGX 30,000 due | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#48` | TC-021 |
| 112 | /fees | Sarah Nabwire · UGX 380,000 due | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#49` | TC-021 |
| 113 | /fees | ✓ Cash | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#50` | TC-021 |
| 114 | /fees | Bank deposit | button | works | works | n-a | Choice chip (class, fee, learner or method); selected state shown by a "✓" only · `exercise-1440.jsonl /fees#51` | TC-021 |
| 115 | /fees | Record payment | button | works | works | yes | Second record-payment form; validation "Enter an amount up to …" (the sheet version verified in j7c) · `exercise-1440.jsonl /fees#53` | SC-008 |
| 116 | /learn/live | Publish AUDIT TEST lesson (J7) | button | works | works | yes | The head can publish a teacher's draft lesson (write aborted here; Agent 3 verified the same control) · `exercise-1440.jsonl /learn/live#17` |  |
| 117 | /learn/live | Biology Live Classes | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#18` |  |
| 118 | /learn/live | English Live Classes | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#19` |  |
| 119 | /learn/live | Form 3 Advanced Maths | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#20` |  |
| 120 | /learn/live | Mathematics Live Classes | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#21` |  |
| 121 | /learn/live | O-Level Mathematics | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#22` |  |
| 122 | /learn/live | O-Level Science | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#23` |  |
| 123 | /learn/live | Primary 1A | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#24` |  |
| 124 | /learn/live | Primary 1B | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#25` |  |
| 125 | /learn/live | Primary 1C | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#26` |  |
| 126 | /learn/live | Primary 6 Mathematics | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#27` |  |
| 127 | /learn/live | Title | input:text | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#28` |  |
| 128 | /learn/live | Date (YYYY-MM-DD) | input:text | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#29` |  |
| 129 | /learn/live | Time (HH:MM) | input:text | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#30` |  |
| 130 | /learn/live | Save as draft | button | works | works | yes | Validation shown; same staff forms Agent 3 verified · `exercise-1440.jsonl /learn/live#31` |  |
| 131 | /learn/live | Fractions and Decimals Mastery · Mon 9 Nov, 12:00 | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#32` |  |
| 132 | /learn/live | AUDIT TEST lesson (J7) · Thu 12 Nov, 10:00 | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#33` |  |
| 133 | /learn/live | Meeting link | input:url | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/live#34` |  |
| 134 | /learn/live | Add live session | button | works | works | yes | Validation shown; same staff forms Agent 3 verified · `exercise-1440.jsonl /learn/live#35` |  |
| 135 | /learn/live | Watch the replay of Poetry and Imagery | button | works | works | n-a | Opens the replay link in a new tab · `exercise-1440.jsonl /learn/live#36` |  |
| 136 | /learn/live | Watch the replay of Ratios and Rates | button | works | works | n-a | Opens the replay link in a new tab · `exercise-1440.jsonl /learn/live#37` |  |
| 137 | /learn/library | Search the library | input:text | works | works | n-a | Searches ("Results for …") · `exercise-1440.jsonl /learn/library#17` |  |
| 138 | /learn/library | Open AUDIT TEST library item (J7) | button | works | works | n-a | Opens the item's link in a new tab · `exercise-1440.jsonl /learn/library#18` |  |
| 139 | /learn/library | Open Basic Algebra | button | works | works | n-a | Opens the item's link in a new tab · `exercise-1440.jsonl /learn/library#19` |  |
| 140 | /learn/library | Open Fractions and Decimals | button | works | works | n-a | Opens the item's link in a new tab · `exercise-1440.jsonl /learn/library#20` |  |
| 141 | /learn/library | Open Our Environment | button | works | works | n-a | Opens the item's link in a new tab · `exercise-1440.jsonl /learn/library#21` |  |
| 142 | /learn/library | Title | input:text | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/library#22` |  |
| 143 | /learn/library | Web address | input:url | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/library#23` |  |
| 144 | /learn/library | Notes | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/library#24` |  |
| 145 | /learn/library | Video | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/library#25` |  |
| 146 | /learn/library | Past paper | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/library#26` |  |
| 147 | /learn/library | Textbook | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/library#27` |  |
| 148 | /learn/library | Worksheet | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/library#28` |  |
| 149 | /learn/library | Kampala Hill School library | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/library#29` |  |
| 150 | /learn/library | Lakeview International School library | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/library#30` |  |
| 151 | /learn/library | Only me | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/library#31` |  |
| 152 | /learn/library | All Maple learners (after review) | radio | works | works | n-a | Form choice/field · `exercise-1440.jsonl /learn/library#32` |  |
| 153 | /learn/library | Add | button | works | works | yes | Add-a-link form: validation shown ("Give the item a title."); shelf choice includes both schools' libraries (not written here) · `exercise-1440.jsonl /learn/library#33` |  |
| 154 | /messages | New conversation | button | misleading | misleading | n-a | Opens /messages/new: "Start from a learner … choose a learner to write to their family" with no way to do so; the head can write to nobody · `exercise-1440.jsonl /messages#18` | SC-015, TC-013 |
| 155 | /messages | All Messages, 5 | tab | works | — | n-a | Already selected · `exercise-1440.jsonl /messages#19` |  |
| 156 | /messages | Unread, 4 | tab | works-no-persist | — | no | Filters for this visit; read state and stars are not kept · `exercise-1440.jsonl /messages#20` | TC-011 |
| 157 | /messages | Starred | tab | works-no-persist | — | no | Filters for this visit; read state and stars are not kept · `exercise-1440.jsonl /messages#21` | TC-011 |
| 158 | /messages | Academic | tab | dead | — | n-a | Always "Nothing in … yet." · `exercise-1440.jsonl /messages#22` | TC-011 |
| 159 | /messages | Admissions | tab | dead | — | n-a | Always "Nothing in … yet." · `exercise-1440.jsonl /messages#23` | TC-011 |
| 160 | /messages | Events | tab | dead | — | n-a | Always "Nothing in … yet." · `exercise-1440.jsonl /messages#24` | TC-011 |
| 161 | /messages | Announcements | tab | works | — | n-a | Footer → same page · `exercise-1440.jsonl /messages#25` | RT-007 |
| 162 | /messages | Archived | tab | dead | — | n-a | Always "Nothing in … yet." · `exercise-1440.jsonl /messages#26` | TC-011 |
| 163 | /messages | Search conversations | search | works | works | n-a | Filters the list · `exercise-1440.jsonl /messages#27` |  |
| 164 | /messages | AUDIT TEST message (J6). Grace Namukasa: AUDIT TEST parent phone reply | button | works | works | n-a | Opens the conversation read-only: "You can read this conversation. The teacher and the family write in it." (j9) · `exercise-1440.jsonl /messages#28` | RT-016 |
| 165 | /messages | AUDIT TEST parent conversation (PC-J5). Grace Namukasa: AUDIT TEST: a  | button | works | works | n-a | Opens the conversation read-only: "You can read this conversation. The teacher and the family write in it." (j9) · `exercise-1440.jsonl /messages#29` | RT-016 |
| 166 | /messages | Mary’s weekly progress. Grace Namukasa: AUDIT TEST parent reply (PC-J5 | button | works | works | n-a | Opens the conversation read-only: "You can read this conversation. The teacher and the family write in it." (j9) · `exercise-1440.jsonl /messages#30` | RT-016 |
| 167 | /messages | AUDIT TEST message (J6). Grace Namukasa: AUDIT TEST parent reply (J6): | button | works | works | n-a | Opens the conversation read-only: "You can read this conversation. The teacher and the family write in it." (j9) · `exercise-1440.jsonl /messages#31` | RT-016 |
| 168 | /messages | Science lab preparation. Mr. Mugisha: Remember to review Chapter 4 bef | button | works | works | n-a | Opens the conversation read-only: "You can read this conversation. The teacher and the family write in it." (j9) · `exercise-1440.jsonl /messages#32` | RT-016 |
| 169 | /messages | Star this conversation | button | works-no-persist | — | no | Star for this visit only · `exercise-1440.jsonl /messages#33` | TC-011 |
| 170 | /curriculum | Nursery | tab | works | works | n-a | Shows that level/class's national subjects (P1–P3 share one list, so no visible change) · `exercise-1440.jsonl /curriculum#18` |  |
| 171 | /curriculum | Primary | tab | works | works | n-a | Shows that level/class's national subjects (P1–P3 share one list, so no visible change) · `exercise-1440.jsonl /curriculum#19` |  |
| 172 | /curriculum | Lower Secondary | tab | works | works | n-a | Shows that level/class's national subjects (P1–P3 share one list, so no visible change) · `exercise-1440.jsonl /curriculum#20` |  |
| 173 | /curriculum | Advanced Secondary | tab | works | works | n-a | Shows that level/class's national subjects (P1–P3 share one list, so no visible change) · `exercise-1440.jsonl /curriculum#21` |  |
| 174 | /curriculum | P1 | tab | works | works | n-a | Shows that level/class's national subjects (P1–P3 share one list, so no visible change) · `exercise-1440.jsonl /curriculum#22` |  |
| 175 | /curriculum | P2 | tab | works | works | n-a | Shows that level/class's national subjects (P1–P3 share one list, so no visible change) · `exercise-1440.jsonl /curriculum#23` |  |
| 176 | /curriculum | P3 | tab | works | works | n-a | Shows that level/class's national subjects (P1–P3 share one list, so no visible change) · `exercise-1440.jsonl /curriculum#24` |  |
| 177 | /curriculum | P4 | tab | works | works | n-a | Shows that level/class's national subjects (P1–P3 share one list, so no visible change) · `exercise-1440.jsonl /curriculum#25` |  |
| 178 | /curriculum | P5 | tab | works | works | n-a | Shows that level/class's national subjects (P1–P3 share one list, so no visible change) · `exercise-1440.jsonl /curriculum#26` |  |
| 179 | /curriculum | P6 | tab | works | works | n-a | Shows that level/class's national subjects (P1–P3 share one list, so no visible change) · `exercise-1440.jsonl /curriculum#27` |  |
| 180 | /curriculum | P7 | tab | works | works | n-a | Shows that level/class's national subjects (P1–P3 share one list, so no visible change) · `exercise-1440.jsonl /curriculum#28` |  |
| 181 | /admin/rosters | Kampala Hill School | tab | works | works | n-a | School picker: Lakeview shows its 2 staff, 4 learners (j2) · `exercise-1440.jsonl /admin/rosters#18` |  |
| 182 | /admin/rosters | Lakeview International School | tab | works | works | n-a | School picker: Lakeview shows its 2 staff, 4 learners (j2) · `exercise-1440.jsonl /admin/rosters#19` |  |
| 183 | /admin/rosters | Search by name or email | input:text | works | works | n-a | Filters ("kato" → 3 staff) · `exercise-1440.jsonl /admin/rosters#20` |  |
| 184 | /admin/rosters | Staff (14) | tab | works | works | n-a | Group tabs; counts match the API (14/15/1, Invited 0 → 1 after j2) · `exercise-1440.jsonl /admin/rosters#21` |  |
| 185 | /admin/rosters | Learners (15) | tab | works | works | n-a | Group tabs; counts match the API (14/15/1, Invited 0 → 1 after j2) · `exercise-1440.jsonl /admin/rosters#22` |  |
| 186 | /admin/rosters | Parents (1) | tab | works | works | n-a | Group tabs; counts match the API (14/15/1, Invited 0 → 1 after j2) · `exercise-1440.jsonl /admin/rosters#23` |  |
| 187 | /admin/rosters | Invited (0) | tab | works | works | n-a | Group tabs; counts match the API (14/15/1, Invited 0 → 1 after j2) · `exercise-1440.jsonl /admin/rosters#24` |  |
| 188 | /admin/rosters | Suspend ×13 | button | misleading | misleading | yes | Two taps suspend (PATCH, saved: membership 20 "suspended"), but the toast says "Peter Opio has access again." (j2b) · `exercise-1440.jsonl /admin/rosters#25` | SC-007 |
| 189 | /admin/rosters | Teachers | button | works | works | n-a | Invite role chip · `exercise-1440.jsonl /admin/rosters#38` | TC-021 |
| 190 | /admin/rosters | Class teachers | button | works | works | n-a | Invite role chip · `exercise-1440.jsonl /admin/rosters#39` | TC-021 |
| 191 | /admin/rosters | Deputies | button | works | works | n-a | Invite role chip · `exercise-1440.jsonl /admin/rosters#40` | TC-021 |
| 192 | /admin/rosters | Registrar (fees) | button | works | works | n-a | Invite role chip · `exercise-1440.jsonl /admin/rosters#41` | TC-021 |
| 193 | /admin/rosters | Students | button | works | works | n-a | Invite role chip · `exercise-1440.jsonl /admin/rosters#42` | TC-021 |
| 194 | /admin/rosters | Email addresses (one per line) | textarea | works | works | n-a | Invite field (validates addresses) · `exercise-1440.jsonl /admin/rosters#43` |  |
| 195 | /admin/rosters | Send invitations | button | works | works | yes | POST bulk_invite → "Invited 1 person as a student" and the Invited tab lists them (j2); no way to resend or cancel an invitation · `exercise-1440.jsonl /admin/rosters#44` | SC-011 |
| 196 | /admin/timetable | Every class | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#20` | TC-021 |
| 197 | /admin/timetable | Biology Live Classes ×2 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#21` | TC-021 |
| 198 | /admin/timetable | English Live Classes ×2 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#22` | TC-021 |
| 199 | /admin/timetable | Mathematics Live Classes ×2 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#23` | TC-021 |
| 200 | /admin/timetable | O-Level Mathematics ×2 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#24` | TC-021 |
| 201 | /admin/timetable | O-Level Science ×2 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#25` | TC-021 |
| 202 | /admin/timetable | Primary 1A ×2 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#26` | TC-021 |
| 203 | /admin/timetable | Primary 1B ×2 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#27` | TC-021 |
| 204 | /admin/timetable | Primary 1C ×2 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#28` | TC-021 |
| 205 | /admin/timetable | Primary 6 Mathematics ×2 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#29` | TC-021 |
| 206 | /admin/timetable | Remove ×42 | button | works | works | yes | Two taps delete the lesson (DELETE 204, j3b/j3c); a lesson can't be edited, only removed and re-added · `exercise-1440.jsonl /admin/timetable#30` | SC-012 |
| 207 | /admin/timetable | Monday | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#81` | TC-021 |
| 208 | /admin/timetable | Tuesday | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#82` | TC-021 |
| 209 | /admin/timetable | Wednesday | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#83` | TC-021 |
| 210 | /admin/timetable | Thursday | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#84` | TC-021 |
| 211 | /admin/timetable | Friday | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#85` | TC-021 |
| 212 | /admin/timetable | Saturday | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#86` | TC-021 |
| 213 | /admin/timetable | Starts | input:text | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#87` | TC-021 |
| 214 | /admin/timetable | Ends | input:text | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#88` | TC-021 |
| 215 | /admin/timetable | No room | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#89` | TC-021 |
| 216 | /admin/timetable | Computer Lab | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#90` | TC-021 |
| 217 | /admin/timetable | Lab 1 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#91` | TC-021 |
| 218 | /admin/timetable | Live Room A1 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#92` | TC-021 |
| 219 | /admin/timetable | Playground | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#93` | TC-021 |
| 220 | /admin/timetable | Room 1 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#94` | TC-021 |
| 221 | /admin/timetable | Room 2 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#95` | TC-021 |
| 222 | /admin/timetable | Science Lab 2 | button | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#96` | TC-021 |
| 223 | /admin/timetable | Add lesson | button | works | works | yes | POST timetable (lesson 44 saved; teacher, learner and parent see it in their day's timetable); same-school clashes refused with a reason; a clash in the head's OTHER school is accepted (j3b) · `exercise-1440.jsonl /admin/timetable#97` | SC-006 |
| 224 | /admin/timetable | New term name | input:text | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#98` | TC-021 |
| 225 | /admin/timetable | First day | input:text | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#99` | TC-021 |
| 226 | /admin/timetable | Last day | input:text | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#100` | TC-021 |
| 227 | /admin/timetable | Make it the current term | button | works | works | n-a | Toggle chip (not saved here) · `exercise-1440.jsonl /admin/timetable#101` | TC-021 |
| 228 | /admin/timetable | Add term | button | works | works | yes | Validation shown (not saved: a term can't be edited or deleted afterwards) · `exercise-1440.jsonl /admin/timetable#102` | SC-012 |
| 229 | /admin/timetable | New room name | input:text | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#103` | TC-021 |
| 230 | /admin/timetable | Seats | input:text | works | works | n-a | Class/day/room chip or time field of the add forms (validation "times like 08:00", "must end after it starts") · `exercise-1440.jsonl /admin/timetable#104` | TC-021 |
| 231 | /admin/timetable | Add room | button | works | works | yes | POST rooms (room 9 saved, j3); seats validated 1–5,000; double-click → one request · `exercise-1440.jsonl /admin/timetable#105` |  |
| 232 | /admin/attendance | Previous day | button | works | works | n-a | Moves a day back ("Saturday, November 7") · `exercise-1440.jsonl /admin/attendance#20` |  |
| 233 | /admin/attendance | Next day | button | disabled-ok | disabled-ok | n-a | Greyed out on today · `exercise-1440.jsonl /admin/attendance#21` |  |
| 234 | /admin/attendance | Primary 1B, Take the register now | button | misleading | misleading | n-a | Opens /register/{id}, which already shows "1 present" from another class's register: the class counts as not taken while its learners are marked (SC-004, TC-005) (→ /register/6) · `exercise-1440.jsonl /admin/attendance#22` | SC-004 |
| 235 | /admin/attendance | Primary 1C, Take the register now | button | misleading | misleading | n-a | Opens /register/{id}, which already shows "1 present" from another class's register: the class counts as not taken while its learners are marked (SC-004, TC-005) (→ /register/7) · `exercise-1440.jsonl /admin/attendance#23` | SC-004 |
| 236 | /admin/report-cards | Biology Live Classes | button | works | works | n-a | Class chip: shows the class's learners and their TERM report (one per learner, not per class) · `exercise-1440.jsonl /admin/report-cards#20` | PC-014 |
| 237 | /admin/report-cards | English Live Classes | button | works | works | n-a | Class chip: shows the class's learners and their TERM report (one per learner, not per class) · `exercise-1440.jsonl /admin/report-cards#21` | PC-014 |
| 238 | /admin/report-cards | Mathematics Live Classes | button | works | works | n-a | Class chip: shows the class's learners and their TERM report (one per learner, not per class) · `exercise-1440.jsonl /admin/report-cards#22` | PC-014 |
| 239 | /admin/report-cards | O-Level Mathematics | button | works | works | n-a | Class chip: shows the class's learners and their TERM report (one per learner, not per class) · `exercise-1440.jsonl /admin/report-cards#23` | PC-014 |
| 240 | /admin/report-cards | O-Level Science | button | works | works | n-a | Class chip: shows the class's learners and their TERM report (one per learner, not per class) · `exercise-1440.jsonl /admin/report-cards#24` | PC-014 |
| 241 | /admin/report-cards | Primary 1A | button | works | works | n-a | Class chip: shows the class's learners and their TERM report (one per learner, not per class) · `exercise-1440.jsonl /admin/report-cards#25` | PC-014 |
| 242 | /admin/report-cards | Primary 1B | button | works | works | n-a | Class chip: shows the class's learners and their TERM report (one per learner, not per class) · `exercise-1440.jsonl /admin/report-cards#26` | PC-014 |
| 243 | /admin/report-cards | Primary 1C | button | works | works | n-a | Class chip: shows the class's learners and their TERM report (one per learner, not per class) · `exercise-1440.jsonl /admin/report-cards#27` | PC-014 |
| 244 | /admin/report-cards | Primary 6 Mathematics | button | works | works | n-a | Class chip: shows the class's learners and their TERM report (one per learner, not per class) · `exercise-1440.jsonl /admin/report-cards#28` | PC-014 |
| 245 | /admin/report-cards | Enter marks | button | works | works | n-a | Opens /marks/{class} · `exercise-1440.jsonl /admin/report-cards#29` | TC-001 |
| 246 | /admin/report-cards | Prepare again from marks | button | works | works | yes | POST generate → "Prepared 0 report cards … 1 was already published." on the AUDIT class (j5); empty drafts on classes without marks · `exercise-1440.jsonl /admin/report-cards#30` | TC-010 |
| 247 | /admin/report-cards | Daniel Okello, A · 89% | button | works | works | n-a | Opens /report/{id} · `exercise-1440.jsonl /admin/report-cards#31` |  |
| 248 | /admin/academics | Maple home | link | works | works | n-a | Goes to / · `exercise-1440.jsonl /admin/academics#1` |  |
| 249 | /admin/academics | Students | menuitem | misleading | — | n-a | Design-frame menu: all three open /admin/rosters · `exercise-1440.jsonl /admin/academics#3` | SC-009 |
| 250 | /admin/academics | Teachers | menuitem | misleading | — | n-a | Design-frame menu: all three open /admin/rosters · `exercise-1440.jsonl /admin/academics#4` | SC-009 |
| 251 | /admin/academics | Classes | menuitem | misleading | — | n-a | Design-frame menu: all three open /admin/rosters · `exercise-1440.jsonl /admin/academics#5` | SC-009 |
| 252 | /admin/academics | Academics | menuitem | works | — | n-a | Current page · `exercise-1440.jsonl /admin/academics#6` |  |
| 253 | /admin/academics | Fees & Billing | menuitem | coming-soon | — | n-a | Opens /admin/finance/accounting "Coming soon" (the working Fees page is elsewhere) · `exercise-1440.jsonl /admin/academics#8` | SC-009 |
| 254 | /admin/academics | Reports | menuitem | misleading | — | n-a | "Reports" opens /admin/attendance · `exercise-1440.jsonl /admin/academics#9` | SC-009 |
| 255 | /admin/academics | Communication | menuitem | works | — | n-a | Opens /messages · `exercise-1440.jsonl /admin/academics#10` |  |
| 256 | /admin/academics | Settings | menuitem | coming-soon | — | n-a | Opens /admin/settings "Coming soon" · `exercise-1440.jsonl /admin/academics#11` | SC-009 |
| 257 | /admin/academics | Kampala Hill School. Switch school | button | misleading | — | n-a | Labelled "Switch school" but opens the role sheet; Lakeview can't be chosen (Academics shows only the first school) · `exercise-1440.jsonl /admin/academics#12` | SC-005 |
| 258 | /admin/academics | Search | input:text | dead | — | n-a | Typing + Enter does nothing · `exercise-1440.jsonl /admin/academics#13` | LC-007 |
| 259 | /admin/academics | Notifications, 0 unread | button | works | works | n-a | Opens /inbox ("You're all caught up": invoices/receipts only; nothing for a head) · `exercise-1440.jsonl /admin/academics#14` |  |
| 260 | /admin/academics | Help | link | coming-soon | — | n-a | Opens /help "Coming soon" · `exercise-1440.jsonl /admin/academics#15` | RT-002 |
| 261 | /admin/academics | Dr. James Mukasa. Switch mode | button | works | — | n-a | Opens "Switch Your Role & School": School Mode / Teacher Mode / Add Another Account / Sign out; no school list · `exercise-1440.jsonl /admin/academics#16` | SC-005, LC-019 |
| 262 | /admin/academics | Overview | tab | works | — | n-a | Tab scrolls to / shows the section · `exercise-1440.jsonl /admin/academics#17` |  |
| 263 | /admin/academics | Campuses | tab | works | — | n-a | Tab scrolls to / shows the section · `exercise-1440.jsonl /admin/academics#18` |  |
| 264 | /admin/academics | Academic Years | tab | works | — | n-a | Tab scrolls to / shows the section · `exercise-1440.jsonl /admin/academics#19` |  |
| 265 | /admin/academics | Terms / Semesters | tab | works | — | n-a | Tab scrolls to / shows the section · `exercise-1440.jsonl /admin/academics#20` |  |
| 266 | /admin/academics | Grade Streams | tab | works | — | n-a | Tab scrolls to / shows the section · `exercise-1440.jsonl /admin/academics#21` |  |
| 267 | /admin/academics | Subjects & Matrix | tab | works | — | n-a | Shows the 48 national subjects (not the school's own choice); "Add Subject" greyed out · `exercise-1440.jsonl /admin/academics#22` | SC-014 |
| 268 | /admin/academics | Grading Scales | tab | coming-soon | — | n-a | "Nothing set up yet"; its Add button is greyed out (honest) · `exercise-1440.jsonl /admin/academics#23` |  |
| 269 | /admin/academics | Competency Framework | tab | coming-soon | — | n-a | "Nothing set up yet"; its Add button is greyed out (honest) · `exercise-1440.jsonl /admin/academics#24` |  |
| 270 | /admin/academics | Add Campus | button | disabled-ok | disabled-ok | n-a | Drawn greyed out ("not ready") · `exercise-1440.jsonl /admin/academics#25` | SC-005 |
| 271 | /admin/academics | Options for Kampala Hill School | button | disabled-ok | — | n-a | Every row's ⋯ is greyed out: no campus, year, term or stream can be edited or deleted · `exercise-1440.jsonl /admin/academics#26` | SC-012 |
| 272 | /admin/academics | Add Academic Year | button | misleading | — | n-a | Opens "Create Term" (there is no academic-year record) · `exercise-1440.jsonl /admin/academics#27` | SC-014 |
| 273 | /admin/academics | Options for 2026 | button | disabled-ok | — | n-a | Every row's ⋯ is greyed out: no campus, year, term or stream can be edited or deleted · `exercise-1440.jsonl /admin/academics#28` | SC-012 |
| 274 | /admin/academics | Add Term | button | works | — | yes | "Create Term" sheet; validation "The term must end after it starts." (j6; not saved) · `exercise-1440.jsonl /admin/academics#29` |  |
| 275 | /admin/academics | Options for Term 3 2026 | button | disabled-ok | — | n-a | Every row's ⋯ is greyed out: no campus, year, term or stream can be edited or deleted · `exercise-1440.jsonl /admin/academics#30` | SC-012 |
| 276 | /admin/academics | Add Grade | button | works | — | yes | "Add Grade Stream" sheet → POST classes (class 11 saved, j6); double-click → one request; validation for name and level · `exercise-1440.jsonl /admin/academics#31` |  |
| 277 | /admin/academics | Options for P1 | button | disabled-ok | — | n-a | Every row's ⋯ is greyed out: no campus, year, term or stream can be edited or deleted · `exercise-1440.jsonl /admin/academics#32` | SC-012 |
| 278 | /admin/academics | Options for P6 | button | disabled-ok | — | n-a | Every row's ⋯ is greyed out: no campus, year, term or stream can be edited or deleted · `exercise-1440.jsonl /admin/academics#33` | SC-012 |
| 279 | /admin/academics | Options for S2 | button | disabled-ok | — | n-a | Every row's ⋯ is greyed out: no campus, year, term or stream can be edited or deleted · `exercise-1440.jsonl /admin/academics#34` | SC-012 |
| 280 | /admin/academics | Open Subjects & Subject Matrix | button | works | — | n-a | Shows the 48 national subjects (not the school's own choice); "Add Subject" greyed out · `exercise-1440.jsonl /admin/academics#35` | SC-014 |
| 281 | /admin/academics | Open Grading Scales | button | coming-soon | — | n-a | "Nothing set up yet"; its Add button is greyed out (honest) · `exercise-1440.jsonl /admin/academics#36` |  |
| 282 | /admin/academics | Open Competency Framework | button | coming-soon | — | n-a | "Nothing set up yet"; its Add button is greyed out (honest) · `exercise-1440.jsonl /admin/academics#37` |  |
| 283 | /admin/finance/ledger | Search learners | input:text | works | works | n-a | Filters learners · `exercise-1440.jsonl /admin/finance/ledger#20` |  |
| 284 | /admin/finance/ledger | James Otim, Billed UGX 700,000 · paid UGX 0 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#21` | SC-016 |
| 285 | /admin/finance/ledger | John Achieng, Billed UGX 700,000 · paid UGX 0 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#22` | SC-016 |
| 286 | /admin/finance/ledger | Mary Atim, Billed UGX 700,000 · paid UGX 0 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#23` | SC-016 |
| 287 | /admin/finance/ledger | Peter Opio, Billed UGX 700,000 · paid UGX 0 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#24` | SC-016 |
| 288 | /admin/finance/ledger | Grace N., Billed UGX 570,000 · paid UGX 0 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#25` | SC-016 |
| 289 | /admin/finance/ledger | Samuel N., Billed UGX 570,000 · paid UGX 0 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#26` | SC-016 |
| 290 | /admin/finance/ledger | John Otim, Billed UGX 700,000 · paid UGX 0 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#27` | SC-016 |
| 291 | /admin/finance/ledger | Ruth Adong, Billed UGX 700,000 · paid UGX 0 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#28` | SC-016 |
| 292 | /admin/finance/ledger | Peter Atim, Billed UGX 700,000 · paid UGX 300,000 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#29` | SC-016 |
| 293 | /admin/finance/ledger | Sarah Nabwire, Billed UGX 700,000 · paid UGX 320,000 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#30` | SC-016 |
| 294 | /admin/finance/ledger | Mary Achieng, Billed UGX 700,000 · paid UGX 0 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#31` | SC-016 |
| 295 | /admin/finance/ledger | James Opio, Billed UGX 700,000 · paid UGX 600,000 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#32` | SC-016 |
| 296 | /admin/finance/ledger | Daniel Okello, Billed UGX 570,000 · paid UGX 570,000 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#33` | SC-016 |
| 297 | /admin/finance/ledger | Grace Akol, Billed UGX 700,000 · paid UGX 700,000 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#34` | SC-016 |
| 298 | /admin/finance/ledger | Mary N., Billed UGX 570,000 · paid UGX 570,000 | button | works | works | n-a | Opens the learner's running statement and invoices; matches the journal (Daniel: balance 500 after j7); a cancelled invoice reads "paid UGX 1,000" · `exercise-1440.jsonl /admin/finance/ledger#35` | SC-016 |
| 299 | /admin/finance/ledger | Export the journal (CSV) | button | works | works | n-a | Downloads kampala-hill-school-journal-YYYY-MM-DD.csv; debits = credits (14,013,500), receivable = API outstanding (j7b) · `exercise-1440.jsonl /admin/finance/ledger#36` |  |
| 300 | /admin/finance/fees | Maple home | link | works | works | n-a | Goes to / · `exercise-1440.jsonl /admin/finance/fees#1` |  |
| 301 | /admin/finance/fees | Search | input:text | dead | — | n-a | Typing + Enter does nothing · `exercise-1440.jsonl /admin/finance/fees#2` | LC-007 |
| 302 | /admin/finance/fees | Notifications, 0 unread | button | works | works | n-a | Opens /inbox ("You're all caught up": invoices/receipts only; nothing for a head) · `exercise-1440.jsonl /admin/finance/fees#3` |  |
| 303 | /admin/finance/fees | Dr. James Mukasa, Headteacher. Switch mode | button | works | — | n-a | Opens "Switch Your Role & School": School Mode / Teacher Mode / Add Another Account / Sign out; no school list · `exercise-1440.jsonl /admin/finance/fees#4` | SC-005, LC-019 |
| 304 | /admin/finance/fees | Students | menuitem | works | — | n-a | Design-frame menu: opens the matching real page (Students → Rosters) · `exercise-1440.jsonl /admin/finance/fees#6` | SC-009 |
| 305 | /admin/finance/fees | Admissions | menuitem | coming-soon | — | n-a | Design-frame menu entry → "Coming soon" · `exercise-1440.jsonl /admin/finance/fees#7` | SC-009 |
| 306 | /admin/finance/fees | Academics | menuitem | works | — | n-a | Design-frame menu: opens the matching real page (Students → Rosters) · `exercise-1440.jsonl /admin/finance/fees#8` | SC-009 |
| 307 | /admin/finance/fees | Report Cards | menuitem | works | — | n-a | Design-frame menu: opens the matching real page (Students → Rosters) · `exercise-1440.jsonl /admin/finance/fees#11` | SC-009 |
| 308 | /admin/finance/fees | Fees & Finance | menuitem | works | — | n-a | Current page · `exercise-1440.jsonl /admin/finance/fees#13` |  |
| 309 | /admin/finance/fees | Student Ledger | menuitem | works | — | n-a | Design-frame menu: opens the matching real page (Students → Rosters) · `exercise-1440.jsonl /admin/finance/fees#14` | SC-009 |
| 310 | /admin/finance/fees | Accounting | menuitem | coming-soon | — | n-a | Design-frame menu entry → "Coming soon" · `exercise-1440.jsonl /admin/finance/fees#15` | SC-009 |
| 311 | /admin/finance/fees | School Growth | menuitem | coming-soon | — | n-a | Design-frame menu entry → "Coming soon" · `exercise-1440.jsonl /admin/finance/fees#16` | SC-009 |
| 312 | /admin/finance/fees | School Network | menuitem | works | — | n-a | Design-frame menu: opens the matching real page (Students → Rosters) · `exercise-1440.jsonl /admin/finance/fees#17` | SC-009 |
| 313 | /admin/finance/fees | Communication | menuitem | works | — | n-a | Design-frame menu: opens the matching real page (Students → Rosters) · `exercise-1440.jsonl /admin/finance/fees#19` | SC-009 |
| 314 | /admin/finance/fees | School Profile | menuitem | coming-soon | — | n-a | Design-frame menu entry → "Coming soon" · `exercise-1440.jsonl /admin/finance/fees#20` | SC-009 |
| 315 | /admin/finance/fees | Settings | menuitem | coming-soon | — | n-a | Design-frame menu entry → "Coming soon" · `exercise-1440.jsonl /admin/finance/fees#21` | SC-009 |
| 316 | /admin/finance/fees | Subscription & Billing | menuitem | coming-soon | — | n-a | Design-frame menu entry → "Coming soon" · `exercise-1440.jsonl /admin/finance/fees#22` | SC-009 |
| 317 | /admin/finance/fees | Academic Year: 2026. Tap to change | button | misleading | — | n-a | Looks like a drop-down, but each tap moves to the next option; with one term there is nothing to change · `exercise-1440.jsonl /admin/finance/fees#23` | SC-017 |
| 318 | /admin/finance/fees | Term: Term 3 2026. Tap to change | button | misleading | — | n-a | Looks like a drop-down, but each tap moves to the next option; with one term there is nothing to change · `exercise-1440.jsonl /admin/finance/fees#24` | SC-017 |
| 319 | /admin/finance/fees | Campus: Kampala Hill School. Tap to change | button | works | — | n-a | Cycles to Lakeview (UGX 0, 0 invoices) and back (j7f). Desktop only: the phone page has no campus picker · `exercise-1440.jsonl /admin/finance/fees#25` | SC-005, SC-017 |
| 320 | /admin/finance/fees | Overview | tab | works | — | n-a | Tab switches the board · `exercise-1440.jsonl /admin/finance/fees#26` |  |
| 321 | /admin/finance/fees | Fee Structures | tab | works | — | n-a | Tab switches the board · `exercise-1440.jsonl /admin/finance/fees#27` |  |
| 322 | /admin/finance/fees | Scholarships & Bursaries | tab | works | — | n-a | Tab switches the board · `exercise-1440.jsonl /admin/finance/fees#28` |  |
| 323 | /admin/finance/fees | Payments | tab | works | — | n-a | Tab switches the board · `exercise-1440.jsonl /admin/finance/fees#29` |  |
| 324 | /admin/finance/fees | Arrears | tab | works | — | n-a | Tab switches the board · `exercise-1440.jsonl /admin/finance/fees#30` |  |
| 325 | /admin/finance/fees | Reports | tab | works | works | n-a | Tab switches the board · `exercise-1440.jsonl /admin/finance/fees#31` |  |
| 326 | /admin/finance/fees | Filter: Term 3 2026. Tap to change ×2 | button | misleading | misleading | n-a | Looks like a drop-down, but each tap moves to the next option; with one term there is nothing to change · `exercise-1440.jsonl /admin/finance/fees#32` | SC-017 |
| 327 | /admin/finance/fees | Filter: All Grades. Tap to change | button | misleading | — | n-a | Looks like a drop-down, but each tap moves to the next option; with one term there is nothing to change · `exercise-1440.jsonl /admin/finance/fees#33` | SC-017 |
| 328 | /admin/finance/fees | Configure Fee Structures | button | works | — | n-a | Quick action switches to that tab · `exercise-1440.jsonl /admin/finance/fees#34` |  |
| 329 | /admin/finance/fees | Manage Scholarships | button | works | — | n-a | Quick action switches to that tab · `exercise-1440.jsonl /admin/finance/fees#35` |  |
| 330 | /admin/finance/fees | Set Installment Deadlines | button | works | — | yes | Opens "Installment deadlines": shares must make 100%, due in order (API messages shown); Lakeview plan saved (j7f) · `exercise-1440.jsonl /admin/finance/fees#36` |  |
| 331 | /admin/finance/fees | Send Arrears Reminders | button | works | — | yes | POST reminders → "Reminded 11 families in the app." then "Every family in arrears already had a reminder today." (j7f); "Reminded" status lost on reload · `exercise-1440.jsonl /admin/finance/fees#37` |  |
| 332 | /admin/finance/fees | Record Manual Payment | button | works | — | yes | Sheet → cash UGX 400 saved, receipt RCT-000008, ledger posted; one request on double-click; validation and back-dating rules work (j7c) — but the board never shows it · `exercise-1440.jsonl /admin/finance/fees#38` | SC-001 |
| 333 | /admin/finance/fees | Generate Fee Statements | button | works | — | n-a | Downloads statements CSV; totals equal the board (9,980,000 / 3,060,000 / 970,000 / 5,950,000) but omit screen-made invoices (j7g) · `exercise-1440.jsonl /admin/finance/fees#39` | SC-001 |
| 334 | /admin/finance/fees | Grade Level: All Grades. Tap to change | button | misleading | — | n-a | Looks like a drop-down, but each tap moves to the next option; with one term there is nothing to change · `exercise-1440.jsonl /admin/finance/fees#40` | SC-017 |
| 335 | /admin/finance/fees | Add Fee Item | button | works | — | yes | Sheet → fee item 9 saved; validation for name/amount; double-click → one request (j7a) · `exercise-1440.jsonl /admin/finance/fees#41` |  |
| 336 | /admin/finance/fees | Select row N ×13 | checkbox | dead | — | n-a | Tick box with no bulk action anywhere · `exercise-1440.jsonl /admin/finance/fees#42` |  |
| 337 | /admin/finance/fees | Options for row N ×8 | button | misleading | — | yes | The ⋮ "Options" opens "Invoice a class" for that fee — the only way to bill a class on desktop; invoices it makes have no term (j7a) · `exercise-1440.jsonl /admin/finance/fees#43` | SC-001, SC-002, SC-008 |
| 338 | /admin/finance/fees | Edit First Installment | button | works | — | yes | Opens "Installment deadlines": shares must make 100%, due in order (API messages shown); Lakeview plan saved (j7f) · `exercise-1440.jsonl /admin/finance/fees#59` |  |
| 339 | /admin/finance/fees | Edit Second Installment | button | works | — | yes | Opens "Installment deadlines": shares must make 100%, due in order (API messages shown); Lakeview plan saved (j7f) · `exercise-1440.jsonl /admin/finance/fees#60` |  |
| 340 | /admin/finance/fees | Edit Third Installment | button | works | — | yes | Opens "Installment deadlines": shares must make 100%, due in order (API messages shown); Lakeview plan saved (j7f) · `exercise-1440.jsonl /admin/finance/fees#61` |  |
| 341 | /admin/finance/fees | Edit Final Installment | button | works | — | yes | Opens "Installment deadlines": shares must make 100%, due in order (API messages shown); Lakeview plan saved (j7f) · `exercise-1440.jsonl /admin/finance/fees#62` |  |
| 342 | /admin/finance/fees | View All: Recent Payments | link | works | works | n-a | Desktop: Payments tab; phone: Student ledger · `exercise-1440.jsonl /admin/finance/fees#63` |  |
| 343 | /admin/finance/fees | Send Reminders | button | works | — | yes | POST reminders → "Reminded 11 families in the app." then "Every family in arrears already had a reminder today." (j7f); "Reminded" status lost on reload · `exercise-1440.jsonl /admin/finance/fees#69` |  |
| 344 | /network/school | Home | link | works | — | n-a | Current page · `exercise-1440.jsonl /network/school#1` |  |
| 345 | /network/school | School Profile | link | misleading | — | n-a | Opens /learn/schools: "This page isn't part of your account" — the school can't see or edit its own profile · `exercise-1440.jsonl /network/school#2` | SC-010, RT-008 |
| 346 | /network/school | Posts & Updates | link | misleading | — | n-a | Leaves the school space for the general /network feed · `exercise-1440.jsonl /network/school#3` | SC-010 |
| 347 | /network/school | Admissions | link | coming-soon | — | n-a | Opens /admin/admissions or /admin/settings: "Coming soon" · `exercise-1440.jsonl /network/school#4` | RT-008 |
| 348 | /network/school | Teaching Opportunities | link | dead | — | n-a | Menu entry does nothing (stays on the page) · `exercise-1440.jsonl /network/school#5` | RT-018 |
| 349 | /network/school | Events | link | dead | — | n-a | Menu entry does nothing (stays on the page) · `exercise-1440.jsonl /network/school#6` | RT-018 |
| 350 | /network/school | Partnerships | link | dead | — | n-a | Menu entry does nothing (stays on the page) · `exercise-1440.jsonl /network/school#7` | RT-018 |
| 351 | /network/school | Analytics | link | dead | — | n-a | Menu entry does nothing (stays on the page) · `exercise-1440.jsonl /network/school#8` | RT-018 |
| 352 | /network/school | Community | link | misleading | — | n-a | Leaves the school space for the general /network feed · `exercise-1440.jsonl /network/school#9` | SC-010 |
| 353 | /network/school | Messages, 5 new | link | works | — | n-a | Opens /messages · `exercise-1440.jsonl /network/school#10` |  |
| 354 | /network/school | Settings | link | coming-soon | — | n-a | Opens /admin/admissions or /admin/settings: "Coming soon" · `exercise-1440.jsonl /network/school#11` | RT-008 |
| 355 | /network/school | Search schools, people, opportunities... | search | dead | — | n-a | Typing + Enter does nothing · `exercise-1440.jsonl /network/school#12` | LC-007 |
| 356 | /network/school | Messages | button | works | — | n-a | Opens /messages · `exercise-1440.jsonl /network/school#14` |  |
| 357 | /network/school | Create Post | button | misleading | misleading | no | Leaves the school space for the general /network feed; posting as the school is refused (403 "School Network keeps each level…"): Kampala Hill is not verified and nothing says so (j8) · `exercise-1440.jsonl /network/school#15` | SC-010 |
| 358 | /network/school | Publish Event | button | misleading | misleading | no | Leaves the school space for the general /network feed; posting as the school is refused (403 "School Network keeps each level…"): Kampala Hill is not verified and nothing says so (j8) · `exercise-1440.jsonl /network/school#16` | SC-010 |
| 359 | /network/school | Add Job (Vacancy) | button | misleading | misleading | no | Leaves the school space for the general /network feed; posting as the school is refused (403 "School Network keeps each level…"): Kampala Hill is not verified and nothing says so (j8) · `exercise-1440.jsonl /network/school#17` | SC-010 |
| 360 | /network/school | Update Admissions | button | coming-soon | coming-soon | n-a | Opens /admin/admissions "Coming soon" · `exercise-1440.jsonl /network/school#18` | RT-008 |
| 361 | /network/school | Invite Partner | button | misleading | misleading | n-a | Opens Messages, where the head can write to nobody (→ /messages) · `exercise-1440.jsonl /network/school#19` | SC-015 |
| 362 | /network/school | School Feed | tab | works | works | n-a | Tab · `exercise-1440.jsonl /network/school#20` |  |
| 363 | /network/school | About | tab | works | works | n-a | Tab · `exercise-1440.jsonl /network/school#21` |  |
| 364 | /network/school | Admissions | tab | works | works | n-a | Tab · `exercise-1440.jsonl /network/school#22` |  |
| 365 | /network/school | Opportunities | tab | works | works | n-a | Tab · `exercise-1440.jsonl /network/school#23` |  |
| 366 | /network/school | Events | tab | works | works | n-a | Tab · `exercise-1440.jsonl /network/school#24` |  |
| 367 | /network/school | Follow ×3 | button | misleading | misleading | yes | "Follow" on the school's own posts (follow yourself) · `exercise-1440.jsonl /network/school#25` | SC-010 |
| 368 | /network/school | More for this post by Kampala Hill School ×3 | button | misleading | misleading | n-a | "Report this post" on the school's own post · `exercise-1440.jsonl /network/school#26` | TC-019 |
| 369 | /network/school | Like ×3 | button | works | works | yes | Reaction (write aborted in the pass: "Failed to fetch"; Agent 4 verified the same control) · `exercise-1440.jsonl /network/school#27` | LC-014 |
| 370 | /network/school | Comment ×3 | button | works | works | yes | Opens "Add a comment" (not sent) · `exercise-1440.jsonl /network/school#28` | PC-006 |
| 371 | /network/school | Share ×3 | button | not-verifiable | not-verifiable | n-a | Browser share sheet · `exercise-1440.jsonl /network/school#29` |  |
| 372 | /network/school | Save ×3 | button | works | works | yes | Reaction (write aborted in the pass: "Failed to fetch"; Agent 4 verified the same control) · `exercise-1440.jsonl /network/school#30` | LC-014 |
| 373 | /network/school | Apply Now | button | misleading | misleading | n-a | The school is offered "Apply Now" on its own vacancy; opens Messages (→ /messages) · `exercise-1440.jsonl /network/school#39` | LC-013 |
| 374 | /network/school | See all: Upcoming Events | link | misleading | misleading | n-a | Opens /learn/schools: "isn't part of your account" · `exercise-1440.jsonl /network/school#44` | RT-008 |
| 375 | /network/school | Add Open Day to your calendar | button | misleading | misleading | no | Says it's added; nothing saved · `exercise-1440.jsonl /network/school#45` | LC-002 |
| 376 | /marks/1 | Back | link | works | works | n-a | Goes back · `exercise-1440.jsonl /marks/1#17` |  |
| 377 | /marks/1 | Classwork /20 ×4 | input:text | works | works | n-a | Mark field · `exercise-1440.jsonl /marks/1#19` |  |
| 378 | /marks/1 | Exam /80 ×4 | input:text | works | works | n-a | Mark field · `exercise-1440.jsonl /marks/1#20` |  |
| 379 | /marks/1 | Save marks | button | broken | broken | no | Refused for the whole class because a learner's term report is published · `exercise-1440.jsonl /marks/1#27` | TC-001 |
| 380 | /marks/1 | Prepare report cards | button | works | works | yes | Same generate call as Report cards · `exercise-1440.jsonl /marks/1#28` | TC-010 |
| 381 | /register/1 | Daniel Okello | button | works | works | n-a | Cycles the learner's mark · `exercise-1440.jsonl /register/1#19` | TC-005 |
| 382 | /register/1 | Grace N. | button | works | works | n-a | Cycles the learner's mark · `exercise-1440.jsonl /register/1#20` | TC-005 |
| 383 | /register/1 | Mary N. | button | works | works | n-a | Cycles the learner's mark · `exercise-1440.jsonl /register/1#21` | TC-005 |
| 384 | /register/1 | Samuel N. | button | works | works | n-a | Cycles the learner's mark · `exercise-1440.jsonl /register/1#22` | TC-005 |
| 385 | /register/1 | Save register | button | works | works | yes | Saves (write aborted here; one mark per learner per day across classes) · `exercise-1440.jsonl /register/1#23` | TC-005 |
| 386 | /register/1 | Term marks and report cards | button | works | works | n-a | Opens /marks/1 · `exercise-1440.jsonl /register/1#24` |  |
| 387 | /messages/1 | Back to messages | button | works | works | n-a | Back to the list · `exercise-1440.jsonl /messages/1#17` |  |
| 388 | /messages/1 | Star this conversation | button | works-no-persist | works-no-persist | no | Star for this visit only · `exercise-1440.jsonl /messages/1#18` | TC-011 |
| 389 | /more | Library | button | works | works | n-a | More sheet entry opens its page · `exercise-1440.jsonl /more#18` |  |
| 390 | /more | Messages | button | works | works | n-a | More sheet entry opens its page · `exercise-1440.jsonl /more#19` |  |
| 391 | /more | Curriculum | button | works | works | n-a | More sheet entry opens its page · `exercise-1440.jsonl /more#20` |  |
| 392 | /more | Rosters | button | works | works | n-a | More sheet entry opens its page · `exercise-1440.jsonl /more#21` |  |
| 393 | /more | Timetable | button | works | works | n-a | More sheet entry opens its page · `exercise-1440.jsonl /more#22` |  |
| 394 | /more | Attendance | button | works | works | n-a | More sheet entry opens its page · `exercise-1440.jsonl /more#23` |  |
| 395 | /more | Report cards | button | works | works | n-a | More sheet entry opens its page · `exercise-1440.jsonl /more#24` |  |
| 396 | /more | Academic year | button | works | works | n-a | More sheet entry opens its page · `exercise-1440.jsonl /more#25` |  |
| 397 | /more | Student ledger | button | works | works | n-a | More sheet entry opens its page · `exercise-1440.jsonl /more#26` |  |
| 398 | /plans | Maple home | link | works | — | n-a | → /  Learning Without Borders / School Mode · `exercise-1440.jsonl /plans#0` |  |
| 399 | /plans | Search subjects, lessons, past papers, and more... | search | dead | — | n-a | Learner search box on the school's plan page; does nothing · `exercise-1440.jsonl /plans#1` | LC-007 |
| 400 | /plans | Dashboard | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#2` |  |
| 401 | /plans | Set-up | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#3` |  |
| 402 | /plans | Fees | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#4` |  |
| 403 | /plans | Lessons | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#5` |  |
| 404 | /plans | Messages | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#7` |  |
| 405 | /plans | Curriculum | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#8` |  |
| 406 | /plans | Rosters | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#9` |  |
| 407 | /plans | Timetable | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#10` |  |
| 408 | /plans | Attendance | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#11` |  |
| 409 | /plans | Report cards | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#12` |  |
| 410 | /plans | Academic year | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#13` |  |
| 411 | /plans | Student ledger | link | works | — | n-a | Plan page side menu navigates · `exercise-1440.jsonl /plans#14` |  |
| 412 | /plans | Choose School Standard | button | misleading | — | no | Toast "Paying for a plan opens once mobile money is connected. Nothing has been charged." No school is named (two schools) · `exercise-1440.jsonl /plans#15` | LC-003, SC-005 |
| 413 | /plans | Choose School Plus | button | misleading | — | no | Toast "Paying for a plan opens once mobile money is connected. Nothing has been charged." No school is named (two schools) · `exercise-1440.jsonl /plans#16` | LC-003, SC-005 |
| 414 | /plans | Continue in School Mode Browse, explore and use free resources while y | button | works | — | n-a | Goes to / · `exercise-1440.jsonl /plans#17` |  |
| 415 | /plans | Need more time? Request a short extension | button | misleading | — | no | Claims a request; nothing is sent · `exercise-1440.jsonl /plans#18` | LC-003 |
| 416 | / | School | tab | — | works | n-a | Phone home: switches between the school view and the head's own teacher view (MY CLASSROOM) · `exercise-390.jsonl /#2` |  |
| 417 | / | Teacher | tab | — | works | n-a | Phone home: switches between the school view and the head's own teacher view (MY CLASSROOM) · `exercise-390.jsonl /#3` |  |
| 418 | / | Dashboard | tab | — | works | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-390.jsonl /#64` |  |
| 419 | / | Set-up | tab | — | works | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-390.jsonl /#65` |  |
| 420 | / | Fees | tab | — | works | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-390.jsonl /#66` |  |
| 421 | / | Lessons | tab | — | works | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-390.jsonl /#67` |  |
| 422 | / | More | tab | — | works | n-a | Shell menu (desktop sidebar / phone tabs / More) navigates; "Lessons" opens a page titled "Classes" · `exercise-390.jsonl /#68` |  |
| 423 | /admin/academics | Switch mode | button | — | works | n-a | Opens "Switch Your Role & School": School Mode / Teacher Mode / Add Another Account / Sign out; no school list · `exercise-390.jsonl /admin/academics#2` | SC-005, LC-019 |
| 424 | /admin/academics | Campuses: Manage campuses and school branches | button | — | works | n-a | Phone section row: opens that section · `exercise-390.jsonl /admin/academics#3` |  |
| 425 | /admin/academics | Academic Years: Set academic years and terms | button | — | works | n-a | Phone section row: opens that section · `exercise-390.jsonl /admin/academics#4` |  |
| 426 | /admin/academics | Terms / Semesters: Configure term dates and holidays | button | — | works | n-a | Phone section row: opens that section · `exercise-390.jsonl /admin/academics#5` |  |
| 427 | /admin/academics | Grade Streams: Manage grades, sections and streams | button | — | works | n-a | Phone section row: opens that section · `exercise-390.jsonl /admin/academics#6` |  |
| 428 | /admin/academics | Subjects & Subject Matrix: Configure subjects per grade | button | — | works | n-a | Phone section row: opens that section · `exercise-390.jsonl /admin/academics#7` |  |
| 429 | /admin/academics | Grading Scales: Set grading systems and descriptors | button | — | works | n-a | Phone section row: opens that section · `exercise-390.jsonl /admin/academics#8` |  |
| 430 | /admin/academics | Competency Framework: Manage competency areas and rubrics | button | — | works | n-a | Phone section row: opens that section · `exercise-390.jsonl /admin/academics#9` |  |
| 431 | /admin/academics | New Academic Year | button | — | misleading | n-a | Opens "Create Term" (there is no academic-year record) · `exercise-390.jsonl /admin/academics#11` | SC-014 |
| 432 | /admin/academics | Create Term | button | — | works | yes | "Create Term" sheet; validation "The term must end after it starts." (j6; not saved) · `exercise-390.jsonl /admin/academics#12` |  |
| 433 | /admin/academics | Import from Template | button | — | disabled-ok | n-a | Drawn greyed out ("not ready") · `exercise-390.jsonl /admin/academics#13` | SC-005 |
| 434 | /admin/academics | Students | tab | — | misleading | n-a | Design-frame menu: all three open /admin/rosters · `exercise-390.jsonl /admin/academics#16` | SC-009 |
| 435 | /admin/academics | Academics | tab | — | works | n-a | Current page · `exercise-390.jsonl /admin/academics#17` |  |
| 436 | /admin/academics | Reports | tab | — | misleading | n-a | "Reports" opens /admin/attendance · `exercise-390.jsonl /admin/academics#18` | SC-009 |
| 437 | /admin/finance/fees | Switch mode | button | — | works | n-a | Opens "Switch Your Role & School": School Mode / Teacher Mode / Add Another Account / Sign out; no school list · `exercise-390.jsonl /admin/finance/fees#2` | SC-005, LC-019 |
| 438 | /admin/finance/fees | View Collection Details | button | — | works | n-a | Phone: "Collection details" sheet: the only place that shows "Waived by bursaries" · `exercise-390.jsonl /admin/finance/fees#4` | SC-003 |
| 439 | /admin/finance/fees | Fee Structures: Set tuition, boarding, exams, etc. | button | — | works | n-a | Phone menu row opens its sheet · `exercise-390.jsonl /admin/finance/fees#5` |  |
| 440 | /admin/finance/fees | Scholarships & Bursaries: Manage student financial support | button | — | works | n-a | Phone menu row opens its sheet · `exercise-390.jsonl /admin/finance/fees#6` |  |
| 441 | /admin/finance/fees | Installment Schedules: Set payment deadlines | button | — | works | yes | Opens "Installment deadlines": shares must make 100%, due in order (API messages shown); Lakeview plan saved (j7f) · `exercise-390.jsonl /admin/finance/fees#7` |  |
| 442 | /admin/finance/fees | Payment Records: View and manage all payments | button | — | works | n-a | Phone: opens the Student ledger · `exercise-390.jsonl /admin/finance/fees#8` |  |
| 443 | /admin/finance/fees | Automated Reminders: In-app reminders to families in arrears | button | — | works | yes | POST reminders → "Reminded 11 families in the app." then "Every family in arrears already had a reminder today." (j7f); "Reminded" status lost on reload · `exercise-390.jsonl /admin/finance/fees#9` |  |
| 444 | /admin/finance/fees | Reports: Collections, arrears, ledgers | button | — | works | n-a | Phone menu row opens its sheet · `exercise-390.jsonl /admin/finance/fees#10` |  |
| 445 | /admin/finance/fees | Home | tab | — | works | n-a | Phone design-frame tab bar (differs per page: "Reports" opens Report cards from Fees but Attendance from Academics and the network space) · `exercise-390.jsonl /admin/finance/fees#13` | RT-012 |
| 446 | /admin/finance/fees | Students | tab | — | works | n-a | Phone design-frame tab bar (differs per page: "Reports" opens Report cards from Fees but Attendance from Academics and the network space) · `exercise-390.jsonl /admin/finance/fees#14` | RT-012 |
| 447 | /admin/finance/fees | Finance | tab | — | works | n-a | Phone design-frame tab bar (differs per page: "Reports" opens Report cards from Fees but Attendance from Academics and the network space) · `exercise-390.jsonl /admin/finance/fees#15` | RT-012 |
| 448 | /network/school | Notifications | button | — | works | n-a | Opens /inbox ("You're all caught up": invoices/receipts only; nothing for a head) · `exercise-390.jsonl /network/school#0` |  |
| 449 | /network/school | Switch mode | button | — | works | n-a | Opens "Switch Your Role & School": School Mode / Teacher Mode / Add Another Account / Sign out; no school list · `exercise-390.jsonl /network/school#1` | SC-005, LC-019 |
| 450 | /network/school | Students | tab | — | works | n-a | Phone design-frame tab bar (differs per page: "Reports" opens Report cards from Fees but Attendance from Academics and the network space) · `exercise-390.jsonl /network/school#35` | RT-012 |
| 451 | /network/school | Academics | tab | — | works | n-a | Phone design-frame tab bar (differs per page: "Reports" opens Report cards from Fees but Attendance from Academics and the network space) · `exercise-390.jsonl /network/school#36` | RT-012 |
| 452 | /network/school | Reports | tab | — | works | n-a | Phone design-frame tab bar (differs per page: "Reports" opens Report cards from Fees but Attendance from Academics and the network space) · `exercise-390.jsonl /network/school#37` | RT-012 |
| 453 | /plans | Continue in School Mode Free plan: 5 lessons, 1 live class and 10 pape | button | — | works | n-a | Goes to / · `exercise-390.jsonl /plans#0` |  |
| 454 | /plans | School Standard, UGX 3,000 / learner a month | radio | — | works | n-a | Plan choice (phone) · `exercise-390.jsonl /plans#1` |  |
| 455 | /plans | School Plus, UGX 5,000 / learner a month | radio | — | works | n-a | Plan choice (phone) · `exercise-390.jsonl /plans#2` |  |
| 456 | /plans | Pay to Continue | button | — | misleading | no | Toast "Paying for a plan opens once mobile money is connected. Nothing has been charged." No school is named (two schools) · `exercise-390.jsonl /plans#3` | LC-003, SC-005 |

## 3. Journey results

Every write was read back through `$K/api.sh … GET`, after a reload, and where it matters as another role. Raw logs: `EV/j1-setup.jsonl` … `EV/j10-phone.jsonl`; screenshots `EV/j/`.

### Journey 1: Set-up (`/admin/onboarding`) · **PARTIAL: only invitations can be set up** (SC-011)

| Check | Result |
|---|---|
| What can be configured | Four steps. **School profile**: two read-only lines ("Kampala Hill School · you lead this school", same for Lakeview); no name, logo, colours, address, level or contact can be changed, although the API stores `primary_color`, `secondary_color`, `school_level`. **Curriculum**: a fixed banner "Uganda NCDC (UNEB): ready … 48 subjects"; nothing to choose. **Invite people**: one invite card per school (works). **Family links**: "Nothing waiting". No terms, classes, subjects or fees in the wizard. |
| Harmless change | Invited `audit-test-teacher-sc@example.invalid` as Teacher to **Lakeview** (step 3, second card). Before: 6 Lakeview memberships; after: 7, new membership 38 `pending`, `subject_teacher`. Double-click sent one request. |
| Step labels | Tapping a step label jumps to it (works) |
| Finish | Toast "Set-up saved. Come back any time." and a jump to Home, **with no request** (each step saves itself, so nothing is wrong, but nothing was "saved" either) |
| Phone | Same steps; reached and tapped in the click pass (`exercise-390.jsonl`) |

### Journey 2: Rosters · **PASS with defects** (SC-007, SC-011)

| Check | Result |
|---|---|
| School picker | Kampala Hill (Staff 14 · Learners 15 · Parents 1 · Invited 0) and Lakeview (Staff 2 · Learners 4): match `GET /institution-memberships/` (36 rows) |
| Search | "kato" → Mr. D. Kato, Mr. Kato, Mr. S. Kato |
| Invite a test learner | `audit-test-learner-sc@example.invalid` as Students → "Invited 1 person as a student…"; Invited tab (1) lists it; API membership `pending`. "not-an-email" refused before any request |
| Add a learner to a class | Learners tab › Class lists › AUDIT TEST class › "Add to class" on Daniel Okello → toast "Daniel Okello added to AUDIT TEST stream (SC-J6)"; `GET /classes/11/roster/` → enrolment 33. A double-click sent **two** POSTs; the API returned the same enrolment, so no duplicate |
| Suspend / reactivate | Peter Opio (design learner): first tap "Tap again to suspend", second tap → API `suspended`, row "Learner · suspended" after reload, **toast "Peter Opio has access again."** (SC-007). "Reactivate" (one tap) → `active` again |
| Missing | No **move** or **remove from class** (only "Add to class"); no **bulk import** (the design and the route comment promise "Smart CSV/Excel Bulk Roster Manager"); invitations can't be resent or withdrawn; a parent can't be linked to a learner from here (only the Set-up "Family links" queue) |

### Journey 3: Timetable · **PASS within one school, FAIL across schools** (SC-006, SC-012)

| Check | Result |
|---|---|
| Add a lesson | AUDIT class, Saturday 07:00–07:40 → toast "AUDIT TEST stream (SC-J6) added on Saturday at 07:00."; lesson 44 in the API; still there after reload and when filtered to the class |
| Validation | "25:00" → "Enter the start and end as times like 08:00."; 07:40–07:00 → "The lesson must end after it starts." (no request) |
| Clash in the same school | Same class 07:20–08:00 and Sarah N.'s O-Level Mathematics at 07:00 → 409 "This lesson clashes with the timetable: the teacher is already teaching then." shown under the form |
| Clash across the head's two schools | Lakeview › Form 3 Advanced Maths (Sarah N.) Saturday 07:00–07:40 → **201, lesson 45 saved** (SC-006). I removed it again |
| Who sees it | `GET /scheduling/timetable/?day=5` as TEACHER, STUDENT and PARENT all return lesson 44, so each one's "Today" card shows it on a Saturday. **PASS** |
| Remove | Two taps ("Tap again to remove") → DELETE 204. My script pressed the first "Remove" on the Lakeview page, which was seeded lesson 3 (Monday 15:00, Live Studio B): logged and re-created through the screen as lesson 46 |
| Rooms | Seats "0" refused; "AUDIT TEST room (SC-J3)", 12 seats → room 9; double-click → one request |
| Missing | A lesson, term or room can't be edited or deleted except lessons (remove and re-add). Terms can be added but never corrected (SC-012) |

### Journey 4: Attendance, school-wide · **FAIL** (SC-004)

`/admin/attendance` today (Sunday 8 Nov) against `GET /attendance/daily/?class={1…10}&record_date=2026-11-08`:

| Class | Marks the API returns for the class | Register actually taken today? |
|---|---|---|
| 1 O-Level Mathematics | Daniel late; Grace N., Mary N., Samuel N. present (records 55, 57–59) | **yes** (Agent 3) |
| 2 O-Level Science | the same four records 55, 57–59 | no |
| 4 Primary 6 Mathematics | the same four records | no |
| 5 Primary 1A | record 55 (Daniel late) | no |
| 8, 9, 10 (English/Maths/Biology Live) | record 55 (Daniel late) each | no |
| 6 Primary 1B, 7 Primary 1C | none | no |

| Figure | Screen | Recomputed from the raw records (distinct learners) |
|---|---|---|
| Present | **9** | 3 (records 57, 58, 59) |
| Late | **7** | 1 (record 55) |
| Absent | 0 | 0 |
| Registers taken | **7/9** | 1/9 (only class 1 was registered) |
| In school | 100% | 100% |
| "Registers not taken" | Primary 1B, Primary 1C | eight classes |

Root cause (verified): `LiveAttendanceMonitor.tsx` asks for each class's marks and `lib/school/attendance-day.ts:36–48` adds them up; the API stores one mark per learner per day (TC-005), so one learner's mark is returned for every class they are in and counted once per class, and any class containing a learner who was marked anywhere counts as "taken". The Lakeview tab shows Form 3 as registered with Kampala Hill's marks (institution 1) for the same reason. "Take the register now" on 1B/1C opens a register already showing "1 present" (exercise-1440 `/admin/attendance#22`).

### Journey 5: Report cards · **PASS on publishing, FAIL on telling families** (SC-013, TC-010, TC-001)

| Check | Result |
|---|---|
| Prepare (AUDIT class: Daniel only, report already published) | "Prepared 0 report cards for AUDIT TEST stream (SC-J6). 1 was already published." (API `{generated: 0, already_published: 1}`) |
| Class view | O-Level Mathematics: Daniel A 89% Published, Grace N. B 75% Draft, Mary N. A 86% Published, Samuel N. C 62.5% Draft; "Publish 2 drafts". The figures are each learner's **term** report (Samuel's comes from O-Level Science only), not this class's |
| Head remark on a draft (report 6) | "Head teacher" field → "Save remarks" → PATCH 200, saved and kept after reload; **no confirmation on screen** |
| Publish one learner (report 6) | "Publish to the family": one tap, no confirmation, no message → PATCH `is_published: true`; the parent's API list goes 2 → 3 reports, `/report/6` as PARENT shows "Term 3 2026 · Published … Head teacher: AUDIT TEST head remark (SC-J5)…" |
| Publish the class's drafts (report 5) | "Publish 1 draft" → "Tap again to publish 1 report card to families" → toast "Published 1 report card. Families can see it now."; the parent now sees 4 |
| Family told? | **No.** The parent's inbox gained nothing (latest notes are the earlier teacher messages); invoices, payments, bursaries and reminders all notify, report cards don't |
| Before/after for the parent | Before: reports 1, 2. After publishing: 1, 2, 5, 6. Restored through the API (`is_published: false`, head remark emptied): back to 1, 2; `/report/6` as PARENT → 404. Note that the API lets a leader **un-publish** silently (no screen offers it, families lose the card without notice) — for Agent 7 |
| TC-010 / TC-001 | Not re-tested beyond the above: TC-001 already blocks class 1's marks; my publish was reversed so the state is as Agent 4 left it |

### Journey 6: Academics (`/admin/academics`) · **FAIL on three figures** (SC-014, SC-005)

| Figure on screen | Recomputed from the API | Verdict |
|---|---|---|
| Campus **1**, table: Kampala Hill · Uganda · mixed · **15** students | Head leads **2** active schools (`/auth/me/`); Kampala Hill has 15 active learner memberships | count wrong for this head (Lakeview missing, SC-005); 15 right |
| Academic Year 1 (2026, Sep 9 – Dec 8, 1 term, Current) | `GET /scheduling/terms/`: Kampala Hill term 1 "Term 3 2026" 2026-09-09 → 2026-12-08, active | right |
| Term 1 | same | right |
| Grade Levels **3** (P1, P6, S2) → 4 after my AUDIT S6 stream | distinct `class_level` of Kampala Hill's classes: P1, P6, S2 (+S6) | right |
| Grade stream "Students": **P1 15**, P6 4, **S2 8** | rosters: P1 classes 5–10 hold 15 *enrolments* of **12** learners (Daniel is in 4 of them); S2 classes 1–2 hold 8 enrolments of **4** learners. The column sums to 27 for a school of 15 | **wrong** (counts places in classes) |
| Subjects **48** | `programme.tracks[].levels[].classes[].subjects` of the national curriculum, not the school's subjects (no school-subject API exists) | misleading label |
| Grading Scales 0, Competency Areas 0 | nothing stored; Add buttons greyed out | honest |

Actions: "Add Grade" → "Add Grade Stream" sheet created class 11 (S6, Sarah N.), double-click → one POST; validation for name and level. "Add Term" / "Create Term" validate ("The term must end after it starts."). **"Add Academic Year" opens "Create Term"**. "Add Campus", "Import from Template" and every row's "Options for …" are greyed out: nothing here can be edited or deleted.

### Journey 7: Fees and finance · **FAIL** (SC-001, SC-002, SC-003, SC-008, SC-016, SC-017) — see section 4 for the raw numbers

| Step (Kampala Hill unless noted) | Screen | API / ledger after | Verdict |
|---|---|---|---|
| Add a fee | "Add Fee Item" sheet: empty name, "abc", "1,000.50", "0", "-5" refused before any request; "AUDIT TEST fee (SC-J7)" UGX 1,000, S6, Term 3 2026 → "added at UGX 1,000"; double-click → one POST | fee item 9 | PASS |
| Invoice a class | Only via the fee row's ⋮ "Options for row 9" → "Invoice a class" (fee pre-selected, "Each learner is billed UGX 1,000"); AUDIT class, due 30/11/2026 → "Created 1 invoice. Each family has a note in the app." | INV-000016, Daniel, **term null**, class 11, due 2026-11-30; summary billed 9,980,000 → 9,981,000 | saved; **board unchanged** (SC-001) |
| Invoice the same class again | same → "Created 1 invoice." | **INV-000017**, a second bill for the same fee | FAIL (SC-002) |
| Cancel the duplicate | Student ledger › Daniel › INV-000017 "Cancel invoice" → "Tap again to cancel" → "INV-000017 cancelled. A reversing entry is in the journal." | status void, journal 29 reverses 1,000 | PASS; statement line reads "Invoice cancelled · INV-000017 · **paid** UGX 1,000"; the family keeps the "New invoice INV-000017" note (SC-016) |
| Record a cash payment | "Record Manual Payment": search by name or invoice number works; 0 / 2,000 / "abc" / "1000.5" → "Enter an amount up to UGX 1,000."; 01/01/2030 → "That day hasn't come yet"; 01/09/2026 → API "That day is before the invoice was issued."; aborted POST → "Failed to fetch", text kept; UGX 400 with a double-click (POST held 1.5 s) → **one** POST → "Recorded UGX 400 for Daniel Okello. Receipt RCT-000008." | payment 8, journal 30 (Dr Cash 400 / Cr Receivable 400); invoice paid 400, `partially_paid` | saved; **board's "Total Collected" and "Recent Payments" unchanged** (SC-001) |
| Award a bursary | Scholarships tab › New Bursary: 0 / 101 / 12.5 % refused; "AUDIT TEST bursary (SC-J7)" 10% of all fees, budget 1,000 → created (bursary 4). Award to Daniel's INV-000016 → UGX 100 waived. Second award → "This bursary already covers that invoice." Bright Futures (tuition) on the same invoice → "That invoice has nothing left for this bursary to cover." | award 5, journal 31 (Dr Bursaries 100 / Cr Receivable 100); bursary 4 `awarded 100, learners 1` | PASS (the tuition message is misleading: the invoice has no tuition line) |
| Instalment plan (Lakeview) | Desktop "Campus" box → Lakeview (UGX 0, 0 invoices). "Set Installment Deadlines": 90% → API "The installments add up to 90%; they must add up to 100%."; B due before A → "Installments fall due in order, each after the one before."; A 90% 01/12/2026 + B 10% 15/12/2026 → "Saved 2 installments. Arrears now follow the plan." | installments 5, 6 for school 2 / term 2 | PASS |
| Send reminders | "Send Arrears Reminders" → "Reminded 11 families in the app."; again → "Every family in arrears already had a reminder today." | reminders `{reminded: 11}` then `{reminded: 0, skipped: 11}`; the parent got "Kampala Hill School: UGX 513,000 for Samuel N. has been due since 24 September 2026…" (513,000 = 90% of 570,000 due under the plan) | PASS; the "Reminded" badge is lost on reload |
| Phone | No campus picker (Lakeview's fees unreachable on a phone), no "Record Manual Payment" and no "Add Fee Item" on the board; "Fee Structures" sheet offers "Add Fee Item" / "Invoice a Class"; "Payment Records" opens the ledger. On `/fees` (phone) I recorded UGX 100 cash on INV-000016 with a double tap (POST held): **one** POST → RCT-000009 | invoice paid 500, balance 400 | saved; board still unchanged |
| The family's view | PARENT `/fees`: "INV-000016 · Daniel Okello · UGX 1,000 · balance UGX 500 · due Mon 30 Nov" (before the phone payment); STUDENT and PARENT API agree; notes "New invoice INV-000016/17", "Payment received · RCT-000008", the bursary note | | PASS |
| Exports | Desktop: "Generate Fee Statements" + four Reports CSVs; phone: Reports sheet's four CSVs; Ledger "Export the journal (CSV)". All download. The board's CSVs total exactly what the board shows (statements: 9,980,000 / 3,060,000 / 970,000 / 5,950,000; collections by grade 9,980,000 / 3,060,000 / 5,950,000; arrears ageing 11 learners 5,920,000; cash book 7 payments 3,060,000) and therefore **leave out INV-000016 and today's cash**. The journal CSV includes everything and balances | | PASS on download, FAIL on completeness (SC-001) |

### Journey 8: School Network for the school (`/network/school`) · **FAIL** (SC-010)

| Check | Result |
|---|---|
| Which school | The space is Kampala Hill's (`leaderSchools[0]`); there is no switch to Lakeview, and the account menu at the top shows only the role sheet |
| Verified? Listed? | `GET /network/schools/` lists 6 schools: Greenhill (5), Kigezi (6), **Lakeview International School (3)**, Maple Online Academy (8), Riverside (4), St. Mary's (7). **Neither of the head's schools (1, 2) is listed**; `/network/schools/1/` and `/2/` → 404. The listed Lakeview is a different institution record with the same name |
| Create Post / Publish Event / Add Job | All three leave the school space for `/network`. The composer there sends `as_school: 1, scope: public` → **403** "You can't do that here. School Network keeps each level, class and school to its own people." (API rule: only verified and published schools post). Nothing explains verification or how to get it; "School Profile" in the network menu and "Update Admissions" go to pages he can't use |
| Seeded posts | The feed nevertheless shows "Kampala Hill School" posts (Robotics, Open Day, vacancy), created by the seed, which bypasses the rule (data note, not a product path) |
| Own posts | Offer "Follow" (follow yourself), "Report this post" and "Apply Now" on the school's own vacancy |
| Phone | Same; "Invite Partner" opens Messages, where the head can write to nobody |

### Journey 9: Messages and inbox (brief) · **PARTIAL** (SC-015, TC-011, TC-013)

The head sees all 5 teacher–family conversations of Kampala Hill, read-only and labelled honestly ("You can read this conversation. The teacher and the family write in it."). "Unread 4" can't be cleared for good (TC-011). "New conversation" says "Start from a learner … choose a learner to write to their family" but there is no learner to choose: **the head can write to no one** — not a parent, a teacher, or the whole school. The inbox says "Invoices, payments and what your school has confirmed" and was empty.

### Journey 10: Plans (`/plans`) · **FAIL** (LC-003, SC-005)

"7 days left of your free month … Choose Your Plan — Get back to full learning and reach your goals faster." School Standard UGX 3,000 and School Plus UGX 5,000 per learner a month. "Choose School Standard/Plus" (phone: "Pay to Continue") → toast "Paying for a plan opens once mobile money is connected. Nothing has been charged." (LC-003); "Request a short extension" sends nothing (LC-003). The page never says **which school** the plan is for: the app asks the API for the first staff membership's school (Kampala Hill), so Lakeview's plan can't be seen. Its search box ("Search subjects, lessons, past papers…") is the learner's and does nothing.

## 4. Finance reconciliation (Kampala Hill School, Term 3 2026; Lakeview had no fees)

All figures in UGX. Sources: `EV/api-before/fin-*.json`, `EV/api-before/journal-school1.csv.txt` (before my writes), `EV/api-after/*.json`, `EV/api-after/journal-school1.csv.txt`, `EV/j/*.csv`.

### 4.1 Before my writes: the "31% + 60%" gap is the bursaries

| Invoice | Learner | Class | Billed | Paid | Bursary | Owed | Status |
|---|---|---|---:|---:|---:|---:|---|
| INV-000001 | Mary N. | 4 Primary 6 Mathematics | 570,000 | 570,000 | 0 | 0 | paid |
| INV-000002 | Daniel Okello | 4 | 570,000 | 570,000 | 0 | 0 | paid |
| INV-000003 | Grace N. | 4 | 570,000 | 0 | 0 | 570,000 | issued |
| INV-000004 | Samuel N. | 4 | 570,000 | 0 | 0 | 570,000 | issued |
| INV-000005 | Sarah Nabwire | 5 Primary 1A | 700,000 | 320,000 | 0 | 380,000 | part paid |
| INV-000006 | James Opio | 5 | 700,000 | 600,000 | **70,000** (Sibling Discount 10% of all, BUR-000004) | 30,000 | part paid |
| INV-000007 | Grace Akol | 5 | 700,000 | 700,000 | 0 | 0 | paid |
| INV-000008 | Peter Atim | 5 | 700,000 | 300,000 | 0 | 400,000 | part paid |
| INV-000009 | Mary Achieng | 5 | 700,000 | 0 | **450,000** (Sports Scholarship 100% of 450,000 tuition, BUR-000003) | 250,000 | part paid |
| INV-000010 | John Otim | 5 | 700,000 | 0 | **225,000** (Bright Futures 50% of tuition, BUR-000002) | 475,000 | part paid |
| INV-000011 | Ruth Adong | 5 | 700,000 | 0 | **225,000** (Bright Futures, BUR-000001) | 475,000 | part paid |
| INV-000012 | Mary Atim | 5 | 700,000 | 0 | 0 | 700,000 | issued |
| INV-000013 | James Otim | 5 | 700,000 | 0 | 0 | 700,000 | issued |
| INV-000014 | John Achieng | 6 Primary 1B | 700,000 | 0 | 0 | 700,000 | issued |
| INV-000015 | Peter Opio | 7 Primary 1C | 700,000 | 0 | 0 | 700,000 | issued |
| **Total (15)** | | | **9,980,000** | **3,060,000** | **970,000** | **5,950,000** | |

- Payments (7, all successful): RCT-000001 570,000 bank; RCT-000002 400,000 bank; RCT-000003 170,000 MTN; RCT-000004 320,000 bank; RCT-000005 600,000 Airtel; RCT-000006 700,000 bank; RCT-000007 300,000 cash = **3,060,000**, equal to the invoices' paid totals.
- **9,980,000 = 3,060,000 + 970,000 + 5,950,000.** Shares of billed: collected 30.7% ("31%"), **waived 9.7%**, outstanding 59.6% ("60%"). Every invoice satisfies total − paid − credited = balance.
- Journal (78 lines): debits = credits = **14,010,000**; every journal balances. Account balances: Cash at hand 300,000 + Bank 1,990,000 + Mobile-money clearing 770,000 = 3,060,000 collected; **Student fees receivable 5,950,000** (= the API's outstanding, and the sum of the per-learner receivables); Fee income −9,980,000; **Bursaries and scholarships 970,000**.
- The board: Total Collected 3,060,000 "31% of billed", Outstanding 5,950,000 "60% of billed", 11 Students with Arrears "73%" (11/15), Total Students 15 "15 invoices". Payment status: Paid in Full 3 (INV 1, 2, 7), Partially Paid 1 (James Opio, 95.7% settled, above the 90% due by now), In Arrears 11. **All match the records; the only thing missing is a "waived" figure** (SC-003). The phone's "Collection details" sheet has it (Waived by bursaries 970,000).
- Arrears under the instalment plan (40% by 24 Sep, 30% by 11 Oct, 20% by 24 Oct, 10% by 23 Nov ⇒ 90% due today): 8 learners 45 days overdue (owing 4,890,000) and 3 learners 28 days (1,030,000) = 11 learners, 5,920,000. The arrears-ageing CSV says the same.

### 4.2 After my writes

| Step | Invoice / payment | API summary (billed / collected / outstanding) | Journal (debits = credits) | Board (collected / outstanding / invoices) |
|---|---|---|---|---|
| Before | — | 9,980,000 / 3,060,000 / 5,950,000 | 14,010,000 = 14,010,000 | 3,060,000 / 5,950,000 / 15 |
| Invoice AUDIT class | INV-000016 Daniel 1,000, **term null** | 9,981,000 / 3,060,000 / 5,951,000 | balanced | **unchanged** |
| Invoice again | INV-000017 Daniel 1,000 (duplicate) | 9,982,000 / 3,060,000 / 5,952,000 | balanced | **unchanged** |
| Cancel INV-000017 | void + reversing journal 29 | 9,981,000 / 3,060,000 / 5,951,000 | 14,013,000 = 14,013,000 | unchanged |
| Cash 400 on INV-000016 | RCT-000008 | 9,981,000 / 3,060,400 / 5,950,600 | balanced | **unchanged**, payment not listed |
| Bursary 10% on INV-000016 | BUR-000005, 100 | 9,981,000 / 3,060,400 / 5,950,500 | **14,013,500 = 14,013,500**; Cash 300,400, Receivable 5,950,500, Income −9,981,000, Bursaries 970,100 | unchanged |
| Cash 100 on the phone (`/fees`) | RCT-000009 | **9,981,000 / 3,060,500 / 5,950,400** | **14,013,600 = 14,013,600** (90 lines); Cash 300,500, Receivable 5,950,400 (Daniel 400), Income −9,981,000, Bursaries 970,100 (`api-after/journal-school1-final.csv.txt`) | unchanged |

Cross-checks after the bursary step: Daniel's receivable in the journal **500** = his ledger statement "Balance UGX 500" = INV-000016 balance 500 as INSTITUTION, PARENT and STUDENT (`GET /finance/invoices/`) = the parent's `/fees` line "UGX 1,000 · balance UGX 500 · due Mon 30 Nov". Billed − collected − outstanding = 970,100 = bursaries 970,000 + 100. The `/fees` page (API summary) showed Billed 9,981,000 / Outstanding 5,950,500 at the same moment the Fees & Finance board showed 3,060,000 / 5,950,000 (SC-001, SC-008). The home tiles show "UGX 3.06M / 5.95M" (rounded; they follow the API summary). Lakeview: summary 0 / 0 / 0 before and after; plan saved.

**Result: the ledger, statements, the family's view and the API summary reconcile exactly; the Fees & Finance board and its exports don't include anything made from the screens (SC-001), and the board never shows bursaries (SC-003).**

## 5. Defects

Platforms: **D** = desktop web 1440×900, **P** = phone web 390×844 (`isMobile`, touch). Not checked for any defect: installed web app (PWA), iOS, Android, 320 px, 1024/1920 widths (not in my task). Every fix below is in shared code or the API, so it reaches all four experiences; where the screen differs I say how.

### SC-001 · P1 · Invoices made on the school's screens never reach the Fees & Finance page, nor do payments and bursaries on them

- **Portal / route:** School · `/admin/finance/fees` (and its CSV exports); invoices made on `/admin/finance/fees` (⋮ › Invoice a class, phone: Fee Structures › Invoice a Class) or `/fees` (Invoice a class).
- **Component / file:** `features/finance/FeeSheets.tsx:112` and `features/finance/FeesCards.tsx:168` send `{class, fee_items, due_date}` with **no `term`**; `api/internal/finance/handler.go:216` makes `term` optional and stores null; `features/school/live/LiveFees.tsx:100` filters the board to the current term; `lib/finance/fees-overview.ts:206` keeps only `inv.term === f.term` and `:211` drops payments whose invoice was dropped.
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android (same code).
- **Description:** Every invoice the school creates from the app has `term: null`. The Fees & Finance board, its tabs, the "Recent Payments" list, the Arrears list and all six CSVs (statements, collections by grade, arrears ageing, cash book, mobile money) are built from the current term's invoices only, so they ignore these invoices and every payment and bursary on them. The ledger, the API summary, `/fees` and the family's app do include them, so the school sees two different sets of numbers.
- **Steps:** As INSTITUTION: Fees & Finance › Add Fee Item (UGX 1,000, S6, Term 3 2026) › ⋮ on its row › Invoice a class › AUDIT class › Create invoices; Record Manual Payment › Daniel › 400 cash; reload.
- **Expected:** Billed +1,000, Collected +400, the payment in Recent Payments and in the daily cash-book CSV.
- **Actual:** API `GET /finance/invoices/16/` → `term: null`; API summary billed 9,981,000, collected 3,060,400; the board still "UGX 3,060,000 · 31%", "UGX 5,950,000 · 60%", "15 invoices"; Recent Payments starts at 10 Oct; the cash-book CSV has 7 payments, 3,060,000. After a further 100 on the phone the API says 3,060,500 and the board is still 3,060,000.
- **Evidence:** `EV/j7-finance.jsonl` (steps "AUDIT invoices after 1st", "board after 1st invoice", "board after payment"); `EV/j/j7-d-board-after-invoices-1440.jpg`, `EV/j/j7-i-board-after-payment-1440.jpg`, `EV/j/j7-t-institution-fees-1440.jpg` (`/fees`: 9,981,000); `EV/j/kampala-hill-school-daily-cash-book.csv`; `EV/api-after/fin-invoices.json`; phone `EV/j10-phone.jsonl`.
- **Severity:** P1 (the bursar's primary screen shows money wrong; P0 "money wrong" is arguable because the ledger itself is right).
- **Root cause:** verified (code above and the stored `term: null`).
- **Impact:** A bursar records cash and the page doesn't move; the cash book handed to the board doesn't match the till; arrears and statements omit new bills; the two fee pages disagree.
- **Recommended fix:** Make `term` required in `POST /finance/invoices/generate/` (default the school's active term on the server if absent) and send the chosen term from both forms (add a term chip, defaulting to the current term). Migrate existing null-term invoices to the term covering their `created_at`. In `feesOverview`, never silently drop records: show "No term" invoices in an "Other" bucket or count them under the current term. Works on every platform (API + shared code).
- **Acceptance test:** API test: generate without `term` → invoice has the active term. UI test (`fees-overview.test.ts` + Playwright): invoice a class from the sheet, record cash, reload → board's Collected and Recent Payments include it and the cash-book CSV total equals `GET /finance/summary/` collected.

### SC-002 · P1 · Billing a class twice bills every learner twice

- **Portal / route:** School · `/admin/finance/fees` (⋮ › Invoice a class), `/fees` (Invoice a class).
- **Component / file:** `api/internal/finance/store.go:136` (`if g.Term != nil { … OpenInvoiceForTerm … skipped++ }`) with the screens sending no term (SC-001); the sheet's text promises "the API skips learners already billed this term" (`FeeSheets.tsx` comment, toast format).
- **Platforms:** seen D (API rule; P uses the same call). Not checked: PWA, iOS, Android.
- **Description:** The duplicate check only runs when a term is sent, and it never is. Repeating "Create invoices" for the same class and fee bills each learner again; the toast reports success both times and each family gets another "New invoice" note.
- **Steps:** Invoice the AUDIT class for the AUDIT fee; open the same ⋮ › Invoice a class › same class › Create invoices.
- **Expected:** "1 learner was already billed" (skipped), no new invoice.
- **Actual:** `{"created":1,"skipped":0}` twice → INV-000016 and INV-000017 for Daniel, each UGX 1,000; parent and learner each got two "New invoice" notes (ids 48/50 and 47/49).
- **Evidence:** `EV/j7-finance.jsonl` ("create invoices (2nd, same class and fee)", "AUDIT invoices after 2nd"); `EV/api-after/fin-invoices.json`; parent inbox in `EV/j7-finance.jsonl`.
- **Severity:** P1 (families are billed twice; a re-run after a network hiccup is enough).
- **Root cause:** verified.
- **Impact:** Double billing, double arrears, reminders for money not owed, and a manual clean-up (cancel each duplicate; refused once anything is paid on it).
- **Recommended fix:** Same as SC-001 (term always set), plus a uniqueness rule per (student, term, fee item) in the API so a second run skips; show "Skipped N already billed" in the toast. Optionally disable "Create invoices" while the request is pending (it already is on the sheet).
- **Acceptance test:** API integration test: generate twice for the same class/fees/term → second returns `created 0, skipped N`. Playwright: the second run's toast says "already billed" and `GET /finance/invoices/` count is unchanged.

### SC-003 · P2 · The fee summary never shows bursaries, so "31% collected + 60% outstanding" leaves 9.7% unexplained

- **Portal / route:** School · `/admin/finance/fees` (desktop stats), `/` (home tiles), `/fees` (school cards); API `GET /finance/summary/`.
- **Component / file:** `features/school/live/LiveFees.tsx:225–226` (Collected and Outstanding as % of billed, no waived tile); `features/home/HomeStats.tsx:44–58`; `api/internal/finance/store.go:538` `Summary` returns billed, collected, outstanding and pending only. `FeesOverview.waived` exists (`fees-overview.ts`) and only the phone `CollectionSheet` shows it.
- **Platforms:** seen D + P (phone shows "Waived by bursaries" only inside "View Collection Details"). Not checked: PWA, iOS, Android.
- **Description / reconciliation:** see section 4.1: billed 9,980,000 = collected 3,060,000 + **bursaries 970,000** + outstanding 5,950,000; journal account 5100 "Bursaries and scholarships" = 970,000. Nothing is lost, but no school-facing summary says so.
- **Steps:** Open `/admin/finance/fees` at 1440; add up the two percentages.
- **Expected:** A "Waived (bursaries)" figure, so the parts add to 100%.
- **Actual:** "31% of billed" + "60% of billed"; no waived figure on desktop, home or `/fees`; the API summary has no field for it.
- **Evidence:** `EV/api-before/fin-invoices-p1.json`, `fin-bursaries__school_1.json`, `journal-school1.csv.txt`; `EV/inv-admin_finance_fees-school-1440.jpg`; phone sheet text in `EV/j10-phone.jsonl` (first run, `EV/j/j10-a-collection-390.jpg`).
- **Severity:** P2 (the crawl and parent audits both flagged it as "money unexplained"; a governor reading the page would too).
- **Root cause:** verified.
- **Impact:** Confusion and mistrust of the figures; bursary cost invisible to the head.
- **Recommended fix:** Add `waived_minor` to `/finance/summary/`; add a "Bursaries" stat (amount and % of billed) to the board, the home and `/fees`, on every platform (shared components).
- **Acceptance test:** Unit test: collected + waived + outstanding = billed in `feesOverview` and the API summary; the board shows all three for the seeded school (3,060,000 / 970,000 / 5,950,000).

### SC-004 · P1 · School attendance counts marks per class, not learners: wrong totals and "registers taken"

- **Portal / route:** School · `/admin/attendance`.
- **Component / file:** `features/school/live/LiveAttendanceMonitor.tsx:18–21` (one `classDayMarks` per class) and `lib/school/attendance-day.ts:36` `schoolDay` (flattens every class's marks and treats any class with marks as registered); interacts with TC-005 (`api/db/queries/school.sql:114–120`, one mark per learner per day).
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Description:** The API returns a learner's single daily mark for every class the learner belongs to. The page sums them per class: one learner marked late is counted once per class they're in, and every class containing a marked learner is shown as "register taken".
- **Steps:** As INSTITUTION open `/admin/attendance` on 8 Nov (after the teacher's register for O-Level Mathematics).
- **Expected:** Present 3, Late 1, Registers taken 1/9 (and the other 8 classes listed as not taken).
- **Actual:** Present **9**, Late **7**, Registers taken **7/9**, "Registers not taken: Primary 1B, Primary 1C"; "Take the register now" on 1B opens a register already showing "1 present".
- **Evidence:** `EV/inv-admin_attendance-school-1440.jpg`; raw marks `EV/api-before/att_c1…c10_2026-11-08.json` (records 55, 57–59 returned for classes 1, 2, 4; record 55 for 5, 8, 9, 10); journey 4 table.
- **Severity:** P1 (the school-wide attendance view, a primary safeguarding and compliance tool, reports invented figures).
- **Root cause:** verified.
- **Impact:** A head can't trust who was in school or which teachers took their register; absences could be missed or double counted.
- **Recommended fix:** Fix TC-005 first (store marks per class register, or per school-day with the register that recorded them). Then compute the school day from distinct learners (`new Set(student)`) and mark a class "taken" only when a register was saved for that class (`recorded_for_class` or a register table). Shared code, all platforms.
- **Acceptance test:** Unit test for `schoolDay` with one learner in three classes and one register → totals 1, taken 1/3. Playwright on the seeded day: Present 3 / Late 1 / 1 of 9.

### SC-005 · P2 · The head of two schools can't work on the second one in Academics, School Network, Plans or phone Fees

- **Portal / route:** School · `/admin/academics`, `/network/school`, `/plans`, `/admin/finance/fees` (phone), `/` (home).
- **Component / file:** `features/school/live/LiveAcademics.tsx:112` and `lib/network/live-spaces-hook.ts:76` (`leaderSchools(...)[0]`); `lib/access/access-context.tsx:154` (first staff membership); `LiveFees.tsx:301` (phone header gets only the term box); `features/home/HomeStats.tsx:38` (fees for the first school) while `useClasses()` counts every school's classes. The Academics header button is labelled "Kampala Hill School. Switch school" but opens the role sheet.
- **Platforms:** seen D (Academics, network, plans, home) and P (Fees, Academics, network, plans). Not checked: PWA, iOS, Android.
- **Description:** Rosters, Timetable, Attendance, Report cards and the Ledger have a school picker, and desktop Fees has a "Campus" box. Academics, the school's network space, the plan page and the phone Fees page silently use the first school. "Switch school" lists School Mode / Teacher Mode / Add Another Account / Sign out, no schools. Home shows Kampala Hill's fees next to "Classes 10", which includes Lakeview's class.
- **Steps:** As INSTITUTION open `/admin/academics` and press "Kampala Hill School ▾"; open `/admin/finance/fees` on a phone.
- **Expected:** A school picker on every school page (or one global "current school" in the header) that includes Lakeview.
- **Actual:** No way to reach Lakeview's academic set-up, network space, plan or (on a phone) fees; Academics "Campus 1".
- **Evidence:** `EV/j/j6-b-picker-1440.jpg`; `EV/inv-admin_finance_fees-school-390.jpg`; `EV/inventory.json` (`390 /admin/finance/fees` has no "Campus" control); `EV/inv-home-school-1440.jpg`.
- **Severity:** P2.
- **Root cause:** verified.
- **Impact:** A multi-campus head (a stated target customer: institutions with several schools) can only administer half his schools in these areas.
- **Recommended fix:** One "current school" in the shell header (persisted per account), used by every school page and the home figures; remove per-page `[0]`. The header control is shared, so desktop, phone, PWA and native get it together.
- **Acceptance test:** Playwright as a two-school head: switch to Lakeview in the header → Academics shows Lakeview's terms/classes, network space is Lakeview's, phone Fees shows Lakeview's figures, plan names Lakeview.

### SC-006 · P2 · A teacher can be double-booked across the head's two schools

- **Portal / route:** School · `/admin/timetable`.
- **Component / file:** `api/db/queries/timetable.sql:53–66` `SlotClashes` filters `s.term_id = term_id`; each school has its own term, so lessons in another school are never compared.
- **Platforms:** seen D (API rule; P uses the same call). Not checked: PWA, iOS, Android.
- **Description:** Inside one school a teacher clash is refused with a clear reason. The same teacher at the same hour in the other school is accepted.
- **Steps:** Kampala Hill: AUDIT class (Sarah N.) Saturday 07:00–07:40. Lakeview tab: Form 3 Advanced Maths (Sarah N.) Saturday 07:00–07:40 › Add lesson.
- **Expected:** 409 "the teacher is already teaching then (Kampala Hill School)".
- **Actual:** 201, lesson 45 created (I removed it).
- **Evidence:** `EV/j3-timetable.jsonl` ("Lakeview: Sarah N. Form 3 Sat 07:00 …"); `EV/j/j3-e-lakeview-added-1440.jpg`.
- **Severity:** P2.
- **Root cause:** verified.
- **Impact:** Impossible timetables for teachers shared between schools (common in Uganda), and two live classes at once.
- **Recommended fix:** For the teacher (and only the teacher) compare overlapping dates across all active slots whose term dates overlap, regardless of school; name the other school in the message.
- **Acceptance test:** API test: slot for teacher T at school A; slot for T at school B, overlapping term dates and time → 409 naming school A.

### SC-007 · P2 · Suspending a member shows "… has access again."

- **Portal / route:** School · `/admin/rosters` › Suspend.
- **Component / file:** `features/school/live/LiveRosters.tsx:27` reads `u.status` from the PATCH reply; `api/internal/institutions/handler.go:300` replies `{"id": m.ID}` only.
- **Platforms:** seen D. Not checked: P (same component), PWA, iOS, Android.
- **Description:** The screen builds its message from the API reply, which lacks the new status, so every suspension is announced as a reactivation.
- **Steps:** Learners › Peter Opio › Suspend › Tap again to suspend.
- **Expected:** "Peter Opio can no longer sign in to this school."
- **Actual:** Saved (API `suspended`, row "Learner · suspended" after reload) but the toast says **"Peter Opio has access again."**
- **Evidence:** `EV/j2-rosters.jsonl` (steps "suspend", "API membership 20", "after reload"); `EV/j/j2-e-suspended-1440.jpg`.
- **Severity:** P2 (a safety action reports the opposite; a head may suspend again, or assume a dismissed staff member still has access).
- **Root cause:** verified.
- **Impact:** A head may suspend again or believe a removed staff member or learner still has access (or that a suspension failed).
- **Recommended fix:** Return the full membership from the PATCH (as the OpenAPI type `SchoolMember` says) and/or build the message from the requested status.
- **Acceptance test:** Component test with a reply of `{id}` and with a full member: suspend → "can no longer sign in"; reactivate → "has access again". API contract test: PATCH returns `status`.

### SC-008 · P2 · Two fee pages with different forms, date formats and totals; billing a class hides behind "Options for row N"; the phone board can't record a payment

- **Portal / route:** School · `/fees` (menu "Fees", home "School fees") and `/admin/finance/fees` (Fees & Finance).
- **Component / file:** `app/(app)/fees.tsx` + `features/finance/FeesCards.tsx` (forms, "Due date (YYYY-MM-DD, optional)"); `features/school/live/LiveFees.tsx` + `features/finance/FeeSheets.tsx` ("Due day (DD/MM/YYYY, optional)"); desktop billing only via `onMenu` in `FeesBoard.tsx:218` (⋮ labelled "Options for row N"); the phone menu (`LiveFees.tsx:303–310`) has no "Record payment".
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Description:** The school has two fee pages. `/fees` shows the API summary (Billed 9,981,000; Outstanding 5,950,500 after my writes) and its own add/invoice/payment forms with ISO dates; Fees & Finance shows 9,980,000 / 5,950,000 with sheets that take DD/MM/YYYY. On desktop Fees & Finance the only way to invoice a class is the ⋮ at the end of a fee row, announced as "Options for row 9"; the tick boxes beside it do nothing. On a phone the Fees & Finance board offers no way to record cash (only `/fees` does).
- **Steps:** Open both pages after recording a payment; on desktop look for "Invoice a class"; on a phone look for "Record payment" on Fees & Finance.
- **Expected:** One fees workspace, one set of figures and forms, visible "Invoice a class" and "Record payment" on every platform.
- **Actual:** As described.
- **Evidence:** `EV/j/j7-t-institution-fees-1440.jpg` vs `EV/j/j7-i-board-after-payment-1440.jpg`; `EV/inventory.json` (`1440 /fees`, `1440 /admin/finance/fees`, `390 /admin/finance/fees`); `EV/j7-finance.jsonl` ("structure rows with ⋮").
- **Severity:** P2.
- **Root cause:** verified.
- **Impact:** Bursars learn two tools, see two answers, and can't find the main action; phone users must know the other page exists.
- **Recommended fix:** Keep one page (Fees & Finance) with the summary from the API; give "Invoice a class" and "Record payment" their own buttons on desktop and phone; name the row menu "Invoice a class with {fee}"; one date format (the app's DD/MM/YYYY with a date picker on native). Remove the duplicate forms from `/fees` (keep the family view there).
- **Acceptance test:** Playwright at 1440 and 390: "Invoice a class" and "Record payment" visible by name on Fees & Finance; `/fees` for a school redirects there; the board's totals equal `GET /finance/summary/`.

### SC-009 · P2 · Three different desktop menus inside the school portal; the design-frame menus lead to "Coming soon" or the wrong page

- **Portal / route:** School · `/admin/academics` and `/admin/finance/fees` (design frames with their own sidebars) vs every other page (shell sidebar).
- **Component / file:** `features/school/kit/AdminKit.tsx` `AdminDesk` sidebar (Fees) and the Academics design frame, versus `components/shell` `navFor('school')`.
- **Platforms:** seen D. The phone equivalent (tab bars change per page) is RT-012. Not checked: PWA, iOS, Android.
- **Description:** On desktop, the shell menu (Dashboard, Set-up, Fees, Lessons, Library, Messages, Curriculum, Rosters, Timetable, Attendance, Report cards, Academic year, Student ledger) is replaced on Academics by "Dashboard, Students, Teachers, Classes, Academics, Attendance, Fees & Billing, Reports, Communication, Settings" and on Fees & Finance by "Dashboard, Students, Admissions, Academics, …, Accounting, School Growth, School Network, Rosters, Communication, School Profile, Settings, Subscription & Billing". In those menus Students, Teachers and Classes all open Rosters; "Reports" opens Attendance; "Fees & Billing", "Admissions", "Accounting", "School Growth", "School Profile", "Settings", "Subscription & Billing" open "Coming soon" (9 such entries).
- **Steps:** Open `/admin/academics` and `/admin/finance/fees` at 1440 and compare the left menus; click each entry.
- **Expected:** The same school menu on every page, listing only pages that work.
- **Actual:** Three menus; 9 entries to "Coming soon", 4 to a page other than their label.
- **Evidence:** `EV/exercise-1440.jsonl` (`/admin/academics#3–11`, `/admin/finance/fees#6–22`); `EV/inv-admin_academics-school-1440.jpg`, `EV/inv-admin_finance_fees-school-1440.jpg`, `EV/inv-home-school-1440.jpg`.
- **Severity:** P2.
- **Root cause:** verified (design frames ship their own sidebars).
- **Impact:** The head loses his place, and 9 of the extra entries end in "Coming soon"; the portal feels like three products.
- **Recommended fix:** Render designed pages inside the shell (no own sidebar), or feed the frames `navFor(role)` filtered by served pages. Shared code, all platforms.
- **Acceptance test:** Playwright: the set of left-menu labels is identical on every school page at 1440, and no entry leads to "Coming soon".

### SC-010 · P2 · The school can't post on the School Network, and isn't told why

- **Portal / route:** School · `/network/school` (Create Post, Publish Event, Add Job (Vacancy), School Profile) → `/network` composer.
- **Component / file:** `lib/network/live-feed.ts:95` (`as_school: leads[0]`, scope public); `api/internal/netfeed/rules.go:80–85` `CanPost` (school must be verified and published: `db/queries/netfeed.sql:26–27`); `db/queries/network.sql:2–16` (directory lists only verified + published schools).
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Description:** "Create Post", "Publish Event" and "Add Job" all leave the school space for the general feed. Posting there as the school returns 403 with a generic message. Neither Kampala Hill (1) nor Lakeview (2) has a verified, published network profile: the directory lists six schools, and its "Lakeview International School" is another institution (id 3). No screen says the school is unverified or how to apply; "School Profile" opens a learners' page "This page isn't part of your account", "Update Admissions" opens "Coming soon". The school's own posts offer it "Follow", "Report this post" and "Apply Now".
- **Steps:** As INSTITUTION: `/network/school` › Create Post › type › Post.
- **Expected:** Either the post is published as Kampala Hill School, or the composer says "Your school isn't verified yet — apply here" before the head writes anything.
- **Actual:** 403 "You can't do that here. School Network keeps each level, class and school to its own people."
- **Evidence:** `EV/j8-network.jsonl`; `EV/j/j8-a-composer-1440.jpg`, `EV/j/j8-e-after-post-1440.jpg`; `EV/api-before/network_schools.json`.
- **Severity:** P2 (a headline school feature — "Showcase · Enrol · Partner · Grow" — can't be used, and the message misleads). The verification rule itself is right (brief: only verified schools may post publicly).
- **Root cause:** verified.
- **Impact:** The school can't showcase itself, advertise admissions or post vacancies — the purpose of its network space — and the head is told something unrelated.
- **Recommended fix:** Show the school's verification status in its network space; disable the composer with "Apply for verification" (a real request) until verified; keep the composer inside the school space; hide Follow/Report/Apply on the school's own posts. Seed data: give Kampala Hill a profile or stop seeding posts "as" unverified schools.
- **Acceptance test:** Playwright as an unverified school: the composer is replaced by the verification notice; as a verified school: a post appears in the school feed with `school.id` = the head's school.

### SC-011 · P2 · Set-up and Rosters manage almost nothing beyond invitations

- **Portal / route:** School · `/admin/onboarding`, `/admin/rosters`.
- **Component / file:** `features/school/LiveSetup.tsx` (steps: read-only school list, static curriculum banner, `InvitePeopleCard`, `FamilyLinksCard`; `finish` toasts "Set-up saved" with no request); `features/school/live/LiveRosters.tsx` (enrol only).
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Description:** The set-up wizard can't change the school's name, logo, colours, level, contacts, terms, classes, subjects or fees; "Finish" says "Set-up saved." without saving anything. Rosters can invite (works) and add a learner to a class (works) but can't move or remove a learner from a class, import a spreadsheet (the route is documented as the "Smart CSV/Excel Bulk Roster Manager"), resend or cancel an invitation, or link a parent to a learner.
- **Steps:** Open Set-up and step through it; in Rosters look for a way to remove Daniel from the AUDIT class, import a list, or withdraw the pending invitation.
- **Expected:** Editable school profile and terms in Set-up; move/remove, bulk import and invitation management in Rosters.
- **Actual:** None of these controls exist; "Finish" says "Set-up saved." with no request.
- **Evidence:** `EV/j1-setup.jsonl`, `EV/j/j1-a-step1-1440.jpg`, `EV/j/j1-c-step4-1440.jpg`; `EV/j2-rosters.jsonl`; `app/(app)/admin/rosters.tsx:5` comment.
- **Severity:** P2 (onboarding a real school needs these; a wrong enrolment can't be undone).
- **Root cause:** verified (controls absent).
- **Impact:** A real school can't finish onboarding in the app (no profile, terms or bulk learners), and a mistaken enrolment stays forever.
- **Recommended fix:** Add an editable school profile step (name, logo, colours, level, contacts) and a "Terms" step; in Rosters add "Move to class / Remove from class", bulk CSV import with a preview, and invitation resend/withdraw; change "Finish" to "Done" with no "saved" claim.
- **Acceptance test:** Playwright: change the school colour in Set-up → `GET /institutions/1/` shows it; remove Daniel from the AUDIT class → roster no longer lists him.

### SC-012 · P3 · Records can't be corrected: lessons, terms, rooms, classes, fee items, bursaries

- **Portal / route:** School · `/admin/timetable`, `/admin/academics`, `/admin/finance/fees`.
- **Component / file:** Academics row menus drawn disabled (`LiveAcademics.tsx` `isAvailable`); timetable offers only "Remove"; no edit for terms/rooms/fee items/bursaries anywhere.
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Description:** A typo in a term's dates, a room's seats, a fee's amount or a bursary's percent can't be fixed; a lesson can only be removed and re-added; every "Options for …" in Academics is greyed out.
- **Steps:** Try to change Term 3 2026's end date, the AUDIT room's seats, the AUDIT fee's amount or a lesson's time.
- **Expected:** An edit action for each.
- **Actual:** No edit anywhere; Academics "Options for …" greyed out; lessons only "Remove".
- **Evidence:** `EV/exercise-1440.jsonl` `/admin/academics#26–34` (disabled), `EV/keyboard.jsonl` (8 greyed-out controls not reachable), timetable inventory.
- **Severity:** P3 (P2 for fee items: a wrong fee can only be replaced by a new one and invoices already issued must be cancelled one by one).
- **Root cause:** verified (no edit endpoints/controls).
- **Impact:** Every typo becomes permanent or needs a delete-and-recreate that breaks history (lessons) or isn't possible at all (terms, streams, fees).
- **Recommended fix:** Edit sheets for term, room, lesson, stream, fee item and bursary, with the API refusing changes that would rewrite issued invoices (create a new fee version instead).
- **Acceptance test:** Edit a room's seats → API shows the new value; editing a fee already invoiced is refused with an explanation.

### SC-013 · P2 · Publishing report cards doesn't notify families; the one-learner publish has no confirmation or feedback

- **Portal / route:** School · `/admin/report-cards` (Publish N drafts), `/report/{id}` (Save remarks, Publish to the family).
- **Component / file:** `api/internal/reports/handler.go:297–337` `updateReport` and `store.go:273` (no `inbox.NotifyFamily`, unlike finance); `app/(app)/report/[id].tsx` (Save remarks / Publish with no confirmation and no success message).
- **Platforms:** seen D. Not checked: P (same screens), PWA, iOS, Android.
- **Description:** Report cards are published without telling the family, and the per-learner publish has no safety step or feedback.
- **Steps:** `/report/6` › Head teacher remark › Save remarks; › Publish to the family. Then `/admin/report-cards` › O-Level Mathematics › Publish 1 draft › Tap again.
- **Expected:** A confirmation before a family-visible publish, a success message, and a note in the family's inbox ("Samuel's Term 3 report card is ready").
- **Actual:** Both saved (PATCH 200; parent API list 2 → 4); "Save remarks" and "Publish to the family" show nothing; the class button's toast says "Families can see it now." but the parent's inbox gains nothing. The API also lets a leader **un-publish** (`is_published: false`) silently — I used it to restore — and no screen offers or records it.
- **Evidence:** `EV/j5-reports.jsonl`; `EV/j/j5-e-report6-published-1440.jpg`, `EV/j/j5-g-parent-report6-1440.jpg`; `EV/api-after/parent-inbox.json` (19 notes after all my writes: invoice 6, payment 5, message 3, fee_reminder 2, teacher_message 2, bursary 1 — **none** for a report card, although two were published).
- **Severity:** P2.
- **Root cause:** verified.
- **Impact:** Families don't learn that a report card exists; a mis-tap publishes a learner's card with no undo in the app.
- **Recommended fix:** Notify the family on publish (and on any withdrawal, which should be an explicit, logged "withdraw" action, not a silent PATCH); confirm the single-learner publish like the class one; show "Remarks saved".
- **Acceptance test:** API test: publish → one inbox note per linked parent and the learner; Playwright: "Publish to the family" asks to confirm and then shows "Published".

### SC-014 · P2 · Academics figures: grade "Students" counts class places, "Subjects 48" is the national list, "Add Academic Year" makes a term

- **Portal / route:** School · `/admin/academics`.
- **Component / file:** `lib/school/academics-live.ts:111` (sums each class's roster length per level); `subjectRows`/`matrixCount` read the national programme; `features/school/academics/academicsShape.ts:223` maps "Add Academic Year" to the term sheet.
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Description / recomputation:** see journey 6: P1 "15" is 15 enrolments of 12 learners; S2 "8" is 8 enrolments of 4; the column sums to 27 in a 15-learner school. "48 Subjects" and the subject matrix are Uganda's curriculum, not subjects the school offers. "Add Academic Year" / "New Academic Year" open "Create Term".
- **Steps:** Open `/admin/academics`; compare the Grade Streams "Students" column with the class lists (`GET /classes/{id}/roster/`).
- **Expected:** Learners per level (P1 12, P6 4, S2 4), the school's own subjects, and "Add Academic Year" creating a year.
- **Actual:** P1 15, P6 4, S2 8; "48 Subjects" from the national programme; "Add Academic Year" opens "Create Term".
- **Evidence:** `EV/inv-admin_academics-school-1440.jpg`; rosters `EV/api-before/roster_{1..10}.json`; `EV/j6-academics.jsonl`.
- **Severity:** P2 (wrong numbers on a figures page).
- **Root cause:** verified.
- **Impact:** Enrolment figures a head would report to a board or ministry are inflated (27 "students" in a 15-learner school).
- **Recommended fix:** Count distinct learners per level; label subjects "National curriculum subjects" until schools choose theirs; rename "Add Academic Year" or add a real year record.
- **Acceptance test:** Unit test for `academicsData` with one learner in two P1 classes → P1 shows 1.

### SC-015 · P2 · The head can't write to anyone

- **Portal / route:** School · `/messages`, `/messages/new`, `/network/school` (Invite Partner).
- **Component / file:** `/messages/new` "Start from a learner …" with no learner list for a leader; no broadcast/announcement endpoint; Messages folders (TC-011).
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Description:** The head reads every teacher–family conversation (read-only, honestly labelled) but can't start a conversation with a parent, a teacher, a class's families or the whole school. "New conversation" says to start from a learner and offers none; "Invite Partner" opens this same dead end. This extends TC-013 (teacher) to the school leader, for whom whole-school communication is a core job.
- **Steps:** As INSTITUTION: Messages › New conversation; `/messages/5` (reply box?); network › Invite Partner.
- **Expected:** A way to write to a family, a teacher, a class's families or the school.
- **Actual:** "Start from a learner…" with nothing to choose; threads read-only; Invite Partner lands on the same dead end.
- **Evidence:** `EV/j9-messages.jsonl`; `EV/j/j9-b-thread5-1440.jpg`, `EV/j/j9-c-new-1440.jpg`.
- **Severity:** P2.
- **Root cause:** probable (no leader contact list or announcement API found in `lib/messages`).
- **Impact:** The school can't send a closure notice, a fee message or a safeguarding alert through Maple.
- **Recommended fix:** For leaders: a contact picker (staff, a learner's family, a class's families) and an "Announcement" to a class, level or the school, delivered to inboxes; allow the head to join an existing thread when needed.
- **Acceptance test:** As INSTITUTION send an announcement to Kampala Hill families → each parent's inbox has it.

### SC-016 · P3 · Ledger statement calls a cancelled invoice "paid", shows raw method codes, and cancelling doesn't tell the family

- **Portal / route:** School · `/admin/finance/ledger` (learner statement, Cancel invoice).
- **Component / file:** `features/school/live/LiveLedger.tsx` statement row (`debit_minor > 0 ? "billed" : "paid"`); the memo "Fee payment (mtn_momo)" is written by `api/internal/finance/store.go` `settle` (`"Fee payment (" + p.Method + ")"`); `store.go:262` `VoidInvoice` sends no family note.
- **Platforms:** seen D. Not checked: P (same component), PWA, iOS, Android.
- **Description:** The learner statement mislabels cancellations as payments and shows raw method codes, and the family is never told a bill was cancelled.
- **Steps:** Cancel INV-000017 and open Daniel's statement.
- **Expected:** "Invoice cancelled · INV-000017 · reversed UGX 1,000"; "Fee payment (MTN Mobile Money)"; a note to the family that INV-000017 was cancelled.
- **Actual:** "Invoice cancelled · INV-000017 · **paid** UGX 1,000"; "Fee payment (mtn_momo)"; the family keeps only "New invoice INV-000017".
- **Evidence:** `EV/j/j7-g-after-void-1440.jpg`; `EV/j7-finance.jsonl` ("after void"); parent inbox in `EV/j7-finance.jsonl`.
- **Severity:** P3.
- **Root cause:** verified.
- **Impact:** A bursar reading the statement sees a payment that never happened; the family still believes it owes the cancelled invoice.
- **Recommended fix:** Label credit lines by journal kind (payment / bursary / cancellation); map method codes with `paymentMethodLabel`; notify the family on cancellation.
- **Acceptance test:** Component test: a `void` line renders "reversed"; API test: void → a family note.

### SC-017 · P3 · Fees pickers look like drop-downs but step to the next value on each tap

- **Portal / route:** School · `/admin/finance/fees` (Academic Year, Term, Campus, Filter, Grade Level).
- **Component / file:** `features/school/kit/AdminKit.tsx:101–131` `SelectBox` (`onPress={next}` with a chevron-down icon).
- **Platforms:** seen D + P. Not checked: PWA, iOS, Android.
- **Description:** Each box shows a ▾ but a tap silently moves to the next option (e.g. Campus: Kampala Hill → Lakeview → Kampala Hill); with one term, Year and Term do nothing. With many schools or terms the user must cycle blindly; screen readers hear "Tap to change".
- **Steps:** On `/admin/finance/fees` (1440) tap "Campus" twice, then "Term".
- **Expected:** A list of campuses or terms to choose from.
- **Actual:** Each tap jumps to the next value; "Term" does nothing with one term.
- **Evidence:** `EV/exercise-1440.jsonl` `/admin/finance/fees#23–25, 32–33, 40`; `EV/j7-finance.jsonl` ("campus picker", "after one tap").
- **Severity:** P3.
- **Root cause:** verified.
- **Impact:** Choosing a campus or term is blind cycling; with several schools or terms it is slow and error-prone, and screen-reader users don't hear the choices.
- **Recommended fix:** A real menu/sheet listing the options (native: action sheet), with the selected value announced.
- **Acceptance test:** Tapping "Campus" opens a list naming both schools; choosing one updates the board.

## 6. Suspected but not confirmed, and smaller observations

- **Recording a payment larger than the balance through the API.** `api/internal/finance/handler.go` `recordPayment` checks a positive amount and a non-void invoice but **not** `amount ≤ balance`; only the screen checks it. I didn't send an over-balance payment to prove it (it would put a credit on a seeded or test learner). For Agent 7 together with PC-001.
- **Voiding an invoice that carries a bursary.** `VoidInvoice` refuses only when `paid_minor > 0`; an invoice with a bursary award and no payment can be cancelled, which would leave the bursary journal crediting a receivable that no longer exists. The screen hides "Cancel invoice" for part-paid invoices (status `partially_paid`), so it is API-only. Not executed. For Agent 7.
- **The bursary list shows the budget as a bare amount.** Scholarships tab rows read "Bright Futures Bursary · 50% tuition • 2 learners · UGX 5,400,000" with no label; the award form says "UGX 4,950,000 of UGX 5,400,000 left". Easy to read the figure as "awarded". Observation (P3).
- **A new bursary may not appear in the open sheet until reload.** Right after "Create the bursary" the award chips still listed the three old bursaries; after a reload the new one was there. I didn't repeat it with a longer wait, so it may be a timing artefact of my script.
- **After a successful payment on `/fees` (phone) the form showed "Enter an amount up to UGX 400."** next to the success line: probably the second tap of my double-tap being processed after the amount was cleared (only one POST left). Not investigated further.
- **"Reminded" status on the Arrears tab is local**: it disappears after a reload while the API remembers the day's reminders. Minor.
- **Reminders count families with no parent account.** "Reminded 11 families" while only one parent account exists at Kampala Hill; `NotifyFamily` probably also writes to the learner. Not traced.
- **Home "Upcoming lessons 10"** counts live lessons (`useLessons`), while "Today" uses the timetable: two different notions of "lessons" side by side. Not verified against the API figures.
- **Design data oddities (not product defects):** Daniel is enrolled in P1, P6, S2 and S3 classes at once; Grace N. and Samuel N. are both P6 (invoices under class 4) and S2 (report cards from O-Level Science); the seed posted on the network "as" Kampala Hill, Riverside, Greenhill and the directory's Lakeview, bypassing verification. They make several figures look odder than real data would.
- **Keyboard:** 845 of 856 controls on 12 school pages are reached by Tab; the 11 not reached are all greyed out. Tabs fire on Enter but not Space (TC-021). "School Profile" in the network menu ignores Enter (LC-004). "Export the journal" by keyboard: a download isn't observable by my keyboard script, so not tested.
- **Native apps, PWA, 320 px:** not checked (not in my task). SC-001, SC-002, SC-004–SC-007, SC-010, SC-013 sit in the API or shared code and will reach them; SC-009 and SC-017 are design-frame code that the native build also renders (unconfirmed).

## 7. Writes made (all on `maple_design`, through the product, as INSTITUTION; `EV/writes.jsonl`, 32 lines)

API snapshots: before `EV/api-before/` (finance per school, invoices, payments, bursaries, fee items, installments, journals, classes, rosters 1–10, memberships, rooms, terms, timetable, reports 5 and 6, attendance for 8 Nov, network directory); after `EV/api-after/`.

| # | Screen action | Record (before → after) |
|---|---|---|
| 1 | Academics › Add Grade | class 11 "AUDIT TEST stream (SC-J6)", Kampala Hill, S6, class teacher Sarah N. (new) |
| 2 | Rosters › Class lists › Add to class (double-click) | enrolment 33: Daniel Okello in class 11 (new; second request returned the same record) |
| 3 | Rosters › Invite people | membership: `audit-test-learner-sc@example.invalid`, student, Kampala Hill, pending (new) |
| 4 | Timetable › Add a lesson | lesson 44: class 11, Saturday 07:00–07:40, term 1 (new; kept) |
| 5 | Timetable › Rooms › Add room | room 9 "AUDIT TEST room (SC-J3)", 12 seats, Kampala Hill (new) |
| 6 | Timetable (Lakeview) › Add a lesson | lesson 45: Lakeview class 3, Saturday 07:00–07:40 — the cross-school double booking (new; **removed** in #9) |
| 7 | Timetable (Lakeview) › Remove ×2 | **Accident:** seeded lesson 3 (Lakeview class 3, Monday 15:00–16:00, room Live Studio B, term 2) deleted by my script |
| 8 | Timetable (Lakeview) › Add a lesson | **Restore** of #7 as lesson 46 with the same class, day, time, room and term (a new id) |
| 9 | Timetable (Lakeview) › Remove ×2 | lesson 45 deleted |
| 10 | Report cards › Prepare (AUDIT class) | nothing created (`generated 0, already_published 1`) |
| 11 | /report/6 › Save remarks | report 6 (Agent 3's draft, Samuel N.): `headteacher_remarks` null → "AUDIT TEST head remark (SC-J5): keep practising." |
| 12 | /report/6 › Publish to the family | report 6 draft → published |
| 13 | Report cards › Publish 1 draft ×2 | report 5 (Agent 3's draft, Grace N.) draft → published |
| 14–15 | API PATCH (restore) | reports 5 and 6 back to draft; report 6 head remark "" (was null) |
| 16 | Fees › Add Fee Item | fee item 9 "AUDIT TEST fee (SC-J7)", UGX 1,000, S6, term 1, Kampala Hill (new) |
| 17 | Fees › ⋮ › Invoice a class | INV-000016, Daniel, UGX 1,000, due 2026-11-30, term null (new; kept) |
| 18 | same again | INV-000017, Daniel, UGX 1,000 (duplicate; cancelled in #19) |
| 19 | Ledger › Cancel invoice ×2 | INV-000017 → void, reversing journal 29 |
| 20 | Fees › Record Manual Payment | payment 8, RCT-000008, cash UGX 400 on INV-000016 |
| 21 | Fees › Scholarships › New Bursary | bursary 4 "AUDIT TEST bursary (SC-J7)", 10% all fees, budget UGX 1,000 (new) |
| 22 | Award the bursary | award 5 / BUR-000005: UGX 100 off INV-000016 |
| 23 | Fees (Campus Lakeview) › Set Installment Deadlines | Lakeview term 2 plan: none → instalments 5 (90%, 1 Dec) and 6 (10%, 15 Dec) |
| 24–25 | Fees › Send Arrears Reminders ×2 | 11 "School fees reminder" notes to Kampala Hill families; second run sent none |
| 26 | Set-up › Invite people (Lakeview) | membership 38: `audit-test-teacher-sc@example.invalid`, subject teacher, Lakeview, pending (new) |
| 27–28 | Rosters › Suspend ×2, then Reactivate | membership 20 (Peter Opio): active → suspended → active |
| 29 | `/fees` (phone) › Record payment | payment 9, RCT-000009, cash UGX 100 on INV-000016 |
| — | Side effects created by the API | family notes: "New invoice INV-000016" and "…17" (parent and learner), "Payment received · RCT-000008" and "…09", the bursary note; journals 27–31 (+ RCT-000009's) in Kampala Hill's ledger |

Final state of my test records: INV-000016 UGX 1,000, paid 500, bursary 100, **owes 400** (Daniel, visible to Grace and Daniel); lesson 44 on Saturdays; Lakeview has my instalment plan; the two pending invitations; class 11 with Daniel. Refused attempts (no record): clash lessons ×2, 90% plan, out-of-order plan, back-dated payment, repeat bursary award, tuition bursary on a non-tuition invoice, school network post (403), invalid inputs. The database can be rebuilt with `npm run db:design` after the audit, with Edwin's agreement.
