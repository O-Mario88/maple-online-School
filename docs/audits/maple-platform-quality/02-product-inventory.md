# 02 · Product inventory

What Maple is made of today, in the real build a customer gets (`localhost:8098` on the design API), compared with what was designed (the sample build, `:8083`). Built from:
- the route crawl (`evidence/route-crawl/crawl.json`, 164 route files × owning role × desktop 1440 and phone 390, recounted by the Principal);
- the real menus (`evidence/menus.json`);
- the sample comparison (`evidence/route-crawl/raw/sample.jsonl`);
- the six control inventories (`specialist/04b`–`04f` and their `control-inventory.md` files);
- the API read (`specialist/04g`, `09`).

Scores in the last column of §5 are from `03-page-scorecard.md`.

## 1. Portals

| Portal | Who | Route files (judged as owner) | Real content | "Coming soon" | Broken (error/crash) | Redirect | Real menu items | Sample-only menu items (hidden in real builds) | Distinct controls, desktop / phone | Desktop controls that work or are honestly disabled |
|---|---|---|---|---|---|---|---|---|---|---|
| Learner | Daniel Okello (STUDENT) | 32 | 8 (+1 empty) | 21 | 1 (+1 phone crash) | 1 | 7 | 16 | 438 / 312 | 310 (70.8 %) |
| Teacher | Sarah N. (TEACHER) | 25 | 7 | 17 | 1 | 0 | 6 | 13 | 353 / 287 | 232 (65.7 %) |
| Parent | Grace Namukasa (PARENT) | 4 | 2 | 2 | 0 | 0 | 7 | 1 | 210 / 178 | 115 (54.8 %) |
| School | Dr. James Mukasa (INSTITUTION; head of two schools) | 21 | 9 | 9 | 0 | 3 | 13 | 11 | 415 / 332 | 325 (78.3 %) |
| Maple staff (Command) | Amina Kato (ADMIN) | 33 | 0 | 31 | 0 | 2 | 3 | 30 | 68 / 65 | 38 (55.9 %) |
| Shared signed-in | every role (`/`, `/fees`, `/messages*`, `/inbox`, `/more`, `/plans`, `/report/[id]`, `/curriculum`, …) | 14 | 11 | 3 | 0 | 0 | (in each portal's menu) | 3 (Ask Maple, Report a concern, Checkout) | (counted in the portals above) | — |
| Public | signed out | 35 | 6 | 29 | 0 | 0 | header + footer | header previews | 108 / 75 | 43 (39.8 %) |
| **All** | | **164** | **43 (+1 empty)** | **112** | **2 (+1 phone crash)** | **6** | **36** | **74** | **1,592 / 1,249** | **1,063 (66.8 %)** |

- **Desktop control classes, all portals (1,592):**
  - works 1,038;
  - honestly disabled 25;
  - "Coming soon" 237;
  - misleading 155;
  - dead 80;
  - works but not kept 34;
  - broken 10;
  - not verifiable 13.
- **Phone (1,249):**
  - works 869;
  - honestly disabled 21;
  - "Coming soon" 171;
  - misleading 98;
  - dead 44;
  - not kept 24;
  - broken 14;
  - not verifiable 8.
- Sources: the class tables in `specialist/04b`–`04f` §2.1.
- **Run modes of the same code (DS §3.1):**
  - real;
  - sample (fixtures and a fake API);
  - design data (real API, sample pages);
  - design database (sample pages from `maple_design`).

  Only the first is what customers get.
- **Accounts not used as a portal:** ACCOUNTANT is a school registrar membership on a `teacher` user; it has no portal of its own.

## 2. Navigation paths

All 36 real menu items land on their own page at both widths, without a reload, and Back returns correctly (`specialist/04a` §5; re-checked by the Principal on 25 hops, 0 document loads). The only menu failure is the learner Library on phones, which crashes (RT-001).

| Portal | Desktop | Phone bottom tabs | Phone "More" sheet | Installed web app / native |
|---|---|---|---|---|
| Learner | Top bar: Home · Classes · Assignments · Library · Network · More (Fees, Curriculum) | Home · Classes · Assignments · More | Library (crashes), School Network, Fees, Curriculum, Home | Installed web app at desktop width: left sidebar instead of the top bar (`navMode`). iOS: More drawer under the Dynamic Island (XP-002) |
| Teacher | Sidebar: Home · Lessons · Messages · Marking · Library · Curriculum | Home · Lessons · Messages · Marking | Library, Curriculum | On `/network/teaching` the tabs change to Home / Classes / Students / Assignments (RT-012) |
| Parent | Sidebar: Family · Messages · Fees · Lessons · Library · Attendance · Settings | Family · Messages · Fees · Lessons | Library, Attendance, Settings | On `/network` the tabs change to Home / Academics ("Coming soon") / Messages "3" (hard-coded) / Calendar (PC-004) |
| School | Sidebar: Dashboard · Set-up · Fees · Lessons · Library · Messages · Curriculum · Rosters · Timetable · Attendance · Report cards · Academic year · Student ledger | Dashboard · Set-up · Fees · Lessons | the other nine | Two more desktop menus inside the portal: the Fees & Finance frame (18 items) and the Academics frame (SC-009). Phone tab sets change on finance and network pages |
| Maple staff | Sidebar: Overview · Curriculum · Library | Overview · Curriculum · Library (no More) | — | — |
| Public | Header: logo, Home, Subjects, Live Classes, Curriculums, For Schools, For Teachers, Pricing, About, Search, language, Sign in, Get started. Footer: about 30 links | Menu sheet with 10 items | — | 9 of 10 phone-menu items and every header item except Curriculums, Sign in and Get started open "Coming soon" (SP-001) |

**Where the dead ends come from.** The menus are filtered (`navFor`); nothing else is:
- the signed-in footer (RT-007);
- the School Network side rails and buttons (RT-008, RT-018);
- the designed school frames' menus (SC-009);
- in-page buttons ("School Profile" → a learner page);
- redirects;
- the public header.

The link pass reached 71 distinct in-app destinations; 32 were dead ends (`specialist/04a` §7).

## 3. Features by module

Status: **Working** = works end to end in the real build with defects at most P2; **Defective** = works but a P1/P0 stands; **Partial** = some parts work; **Placeholder** = designed, "Coming soon" in real builds; **Missing** = not designed or no API.

| Module | Feature | Status | Evidence |
|---|---|---|---|
| Accounts and sign-in | Email + password sign-in, sign-out, session survives refresh | Working | 04f B2; 04a §9 |
| | Sign-up (learner, teacher, school) | **Defective** (P0: SP-003 under-18 cosmetic; P1: SP-004 unverified roles) | 04f B1, B1c |
| | Parent sign-up | Placeholder ("Claim your child" → "Coming soon") | SP-005 / PC-002 |
| | WhatsApp, phone + PIN, Google, Apple, passkey, magic link | Placeholder (shown as the main options) | SP-011 |
| | Forgot / reset password, activation | Partial (works; reset keeps old sessions; failures claim success) | SP-007, SP-010, SP-015 |
| | Remember me / installed-app session | Missing (refresh token in `sessionStorage`) | SP-011, XP-005 |
| Assignments | Learner submit, list, feedback | Working (with defects) | 04b J1 |
| | Teacher create and publish | **Defective** (no class target TC-007; duplicates TC-002; no edit/delete TC-008) | 04c J1 |
| | Marking | Working (blind to non-essay answers, TC-023; no correction, TC-018) | 04c J2 |
| | Teacher assignments page, new-assignment wizard (designed) | Placeholder | RT-002 |
| Marks and report cards | Term marks entry | **Defective** (one published report locks the class, TC-001) | 04c J4 |
| | Prepare, publish, view report cards | Partial (empty cards TC-010; no family notice SC-013; parent sees only own children) | 04e J5, 04d J3 |
| Attendance | Teacher register | **Defective** (one mark per learner per day overwrites other classes, TC-005) | 04c J3 |
| | School-wide view | **Defective** (invented totals, SC-004) | 04e J4 |
| | Parent view | Working (wrong day outside East Africa, PC-009) | 04d J2 |
| Timetable | Lessons, rooms, terms within a school | Working (no edit, SC-012) | 04e J3 |
| | Across a head's two schools | Defective (double-booking, SC-006) | SC-006 |
| Fees and accounting | Invoices, bursaries, instalments, reminders, ledger | **Defective** (P0 PV-001 / LP-001; LP-003; SC-001; SC-002) | 04e J7, 04g §4 |
| | Parent / learner pay by mobile money | **Defective at go-live** (P0 PC-001 / LP-002); sandbox only | 04d J4 |
| | Payment reversal, refunds, expenses, income statement | Missing | PV-002, LP-012, 04g §4.3 |
| | School accounting, chart of accounts, journals (designed) | Placeholder | RT-002 |
| Library | Browse, open, add, share to class | Partial (no reading progress LC-005; search fixed to "Primary 6" LC-008; phone crash RT-001) | 04b J4 |
| | Staff review of items | Missing on screen (API only) | SP-002, SP-008 |
| Live classes and tutoring | Teacher plans and publishes a lesson with a link; learner sees it | Working | 04c J7 |
| | Tutor booking (wallet charged once) | Working | 04b J3 |
| | Bootcamp enrolment | Missing (no control, LC-011) | LC-011 |
| | Join a live session / class room, host tools, attendance (designed) | Placeholder (`/classroom`, `/teach/host`, `/teach/live-host`) | RT-002 |
| | Who may receive a room link | **Defective (P0, LP-008)** | 04g §3 |
| School Network | Feed, like, save, follow, report from feed, learner ask/answer, school directory, 4-step application | Working (saved list missing LC-014, search dead LC-007) | 04b J2, J5 |
| | Teacher asks learners / sets a project | Placeholder (TC-003) | TC-003 |
| | Learner sees teacher feedback | Missing on screen (TC-006); leaked to classmates by the API (LP-005) | TC-006, LP-005 |
| | School posts | Refused, without saying why (SC-010) | SC-010 |
| | Moderation | API only; comments can't be moderated | SP-002, LP-007 |
| Messaging | Teacher ↔ family threads, reply, start a conversation (parent) | Working | 04d J5, 04c J6 |
| | Head writes to anyone; teacher starts a conversation | Missing (SC-015, TC-013) | |
| | Folders, unread, stars | Defective (TC-011) | |
| Notifications | Inbox, mark read, mark all read | Working | 04b J7, 04d J9 |
| | Bell count, phone badge | Defective (hard-coded, LC-006, PC-004) | |
| Plans and subscriptions | Trial strip, plan page | **Defective** (nothing can be bought; false message, LC-003); parents "Coming soon" | 04b J6 |
| | Server-side entitlements | Missing (LP-006) | |
| Staff back office | Overview, Curriculum (accurate), Library (add only) | Partial: 3 pages | 04f A1–A3 |
| | Moderation, verification, users, schools, payments, plans, ops, finance (designed: 30 Command pages) | Placeholder on screen; **no API** (SP-017) | 04f §2.3 |
| Public site | `/curriculums`, sign-in, sign-up, recovery | Partial (AX-001 on phones; SP-006 claims) | 04f B5 |
| | Home, About, Pricing, For Schools, For Teachers, Help, Terms, Privacy, Explore, Verify, etc. | Placeholder (29 of 35 public routes) | RT-002, RT-003, SP-001 |
| Higher-education network | Universities, programmes, scholarships, counsellors (Career Compass) | **Missing**: no API model; `/universities*` "Coming soon"; Career Compass sample-only | `04g` §9 |
| Safeguarding | Report a concern | Placeholder (V1-001) | |
| | Guardian consent, child linking | Placeholder / missing (SP-003, PC-002) | |

## 4. Important controls and their status

A curated list of the controls that carry the product's main jobs. Classes come from the control inventories (`specialist/04b`–`04f` and their `control-inventory.md` files).

| Portal | Control | Where | Status | ID |
|---|---|---|---|---|
| Learner | Submit assignment | `/learn/assignments/[id]` | Works; one submission on double-click; text kept on failure | 04b J1 |
| Learner | Send Inquiry / Apply (vacancy) | `/learn/schools` | **Misleading**: toast only, nothing sent (re-tested) | LC-001 |
| Learner | Choose Basic / Pro / Premium; Pay to Continue; Request a short extension | `/plans` | **Misleading**: false toast, nothing sent (re-tested) | LC-003 |
| Learner | School application (4 steps) | `/learn/apply?school=` | Works; saved and submitted | 04b J5 |
| Learner | Book a tutor | `/learn/live` | Works; charged once | 04b J3 |
| Learner | Library search / subject filter | `/learn/library` | Misleading (searches "Primary 6" only) | LC-008 |
| Learner | Notification bell | top bar | Misleading (dot always on) | LC-006 |
| Learner | Search (top bar and network) | all | Dead / "Coming soon" | LC-007 |
| Learner | Save post / Saved | `/network` | Saves; "Saved" leads nowhere | LC-014 |
| Teacher | Publish assignment | `/new-assignment` | **Defective**: no class; duplicates on double-click | TC-007, TC-002 |
| Teacher | Save and next (marking) | `/teach/grading` | Works | 04c J2 |
| Teacher | Save register | `/register/[id]` | Saves, but overwrites other classes' marks | TC-005 |
| Teacher | Save marks | `/marks/[id]` | **Broken** on O-Level Mathematics (409) | TC-001 |
| Teacher | Prepare report cards | `/marks/[id]` | Misleading (empty cards, skips unreported) | TC-010 |
| Teacher | Ask My Learners / Create Project | `/network/teaching` | "Coming soon" | TC-003 |
| Teacher | Answer (on a learner's question) | `/network` | Broken (always 403) | TC-004 |
| Teacher | Plan a Lesson / publish | `/learn/live` | Works (accepts past dates) | TC-012 |
| Teacher | Set catch-up work | `/learners/[id]` | Misleading (sets nothing) | TC-014 |
| Parent | Send payment prompt | `/fees` | **P0 at go-live**: two charges on a double tap (re-tested) | PC-001 |
| Parent | Add a child (3 entry points) | Home, Settings | "Coming soon" | PC-002 |
| Parent | Active child switcher | Home, Settings | Misleading (changes one row) | PC-003 |
| Parent | Join Class | `/learn/live` at class time | Works, but it is a safeguarding decision | PC-012 / LP-008 |
| Parent | Reply to a teacher | `/messages/[id]` | Works | 04d J5 |
| School | Record Manual Payment → Record payment | `/admin/finance/fees` | **P0**: double receipt on a double-click (Principal) | PV-001 |
| School | Create invoices / Invoice a class | `/fees`, `/admin/finance/fees` | Defective (no term; duplicates) | SC-001, SC-002 |
| School | Award bursary / void invoice | `/admin/finance/fees` | Void with a bursary corrupts the ledger | LP-003 |
| School | Invite / Suspend member | `/admin/rosters` | Works; "Suspend" toast says the opposite | SC-007 |
| School | Add lesson / room / term | `/admin/timetable` | Works; can't edit | SC-012 |
| School | Publish report cards | `/admin/report-cards` | Works; families not notified | SC-013 |
| School | Create Post / Publish Event / Add Job | `/network/school` | Misleading (refused, no reason) | SC-010 |
| School | Switch school | Academics, Network, phone Fees | Misleading (no schools listed) | SC-005 |
| Staff | Library moderation (quick action) | `/` | Misleading (no approve/reject) | SP-002 |
| Staff | Add library item "All Maple learners (after review)" | `/learn/library` | Misleading (published at once) | SP-008 |
| Public | Continue with WhatsApp / Phone / Google / Apple / Passkey | `/sign-in` | "Coming soon" | SP-011 |
| Public | Continue with Email (magic link) | `/sign-in` | Misleading (opens a password form) | SP-011 |
| Public | Date of birth, class (learner sign-up) | `/sign-up` | Works but not kept (dropped) | SP-003 |
| Public | Ask a parent to confirm | `/sign-up` done screen | Misleading ("Coming soon") | SP-003 |
| Public | Forgot password → Send | `/forgot-password` | Misleading on failure ("we have sent a link") | SP-010 |
| All | Footer links (about 30) | every signed-in page | Mostly "Coming soon" or wrong role | RT-007 |
| All | Report (post) | network feed | Works | 04b J2 |
| All | Report (school profile, live class) | `/network/schools/[slug]`, classroom | "Coming soon" | LC-016, V1-001 |

## 5. Every route (164)

- **Real build:** classification at desktop / phone, judged as the owning role with a real id.
- **In real menu:** which portal menu links to it.
- **Sample-only menu:** the menu entry that exists only in sample builds.
- **Sample build:** "designed" means the sample build shows a full page (≥ 400 characters, not "Coming soon"); "thin" means it was opened with an API id the sample doesn't know. The 114 + 3 match Agent 1's 117 comparisons.
- **Score:** the overall route score from `03` (placeholders are capped at 10).

### Learner (32 routes)

| Route | Judged as | Real build desktop / phone | In real menu | Sample-only menu | Sample build | Score (03) |
|---|---|---|---|---|---|---|
| `/classroom/[slug]` | STUDENT | Coming soon | — | — | designed | 10 |
| `/counseling/[session]` | STUDENT | Coming soon | — | — | thin | 10 |
| `/learn/account` | STUDENT | Coming soon | — | learner:My Account | designed | 10 |
| `/learn/apply` | STUDENT | Error | — | — | — (served) | 15 |
| `/learn/assignments` | STUDENT | Works | learner:Assignments | — | — (served) | 65 |
| `/learn/assignments/[id]` | STUDENT | Works | — | — | — (served) | 72 |
| `/learn/assignments/[id]/feedback` | STUDENT | Empty | — | — | — (served) | 64 |
| `/learn/billing` | STUDENT | Coming soon | — | learner:Billing | designed | 10 |
| `/learn/careers` | STUDENT | Coming soon | — | learner:Career Compass | designed | 10 |
| `/learn/course` | STUDENT | Coming soon | — | learner:Subjects | designed | 10 |
| `/learn/explore` | STUDENT | Coming soon | — | learner:Explore | designed | 10 |
| `/learn/lesson` | STUDENT | Coming soon | — | — | designed | 10 |
| `/learn/lessons` | STUDENT | Coming soon | — | learner:Video Lessons | designed | 10 |
| `/learn/library` | STUDENT | Works / **Crash** | learner:Library, teacher:Library, parent:Library, school:Library, command:Library | — | — (served) | 29 |
| `/learn/library/[id]` | STUDENT | Coming soon | — | — | thin | 10 |
| `/learn/library/read` | STUDENT | Redirect → /learn/library/our-environment (Coming soon) | — | — | designed | 10 |
| `/learn/live` | STUDENT | Works | learner:Live Classes, teacher:Lessons, parent:Lessons, school:Lessons | — | — (served) | 36 |
| `/learn/live-room` | STUDENT | Coming soon | — | — | designed | 10 |
| `/learn/offline` | STUDENT | Coming soon | — | learner:Offline | designed | 10 |
| `/learn/paper` | STUDENT | Coming soon | — | learner:Exam Practice | designed | 10 |
| `/learn/passport` | STUDENT | Coming soon | — | learner:Achievements | designed | 10 |
| `/learn/past-papers` | STUDENT | Coming soon | — | learner:Past Papers | designed | 10 |
| `/learn/plan` | STUDENT | Coming soon | — | learner:My Plan | designed | 10 |
| `/learn/progress` | STUDENT | Coming soon | — | learner:Progress | designed | 10 |
| `/learn/projects` | STUDENT | Coming soon | — | learner:Projects | designed | 10 |
| `/learn/schools` | STUDENT | Works | — | — | — (served) | 48 |
| `/learn/shorts` | STUDENT | Coming soon | — | learner:Shorts | designed | 10 |
| `/learn/squads` | STUDENT | Coming soon | — | learner:Study Squads | designed | 10 |
| `/learn/squads/[id]` | STUDENT | Coming soon | — | — | thin | 10 |
| `/network` | STUDENT | Works | learner:School Network | — | — (served) | 33 |
| `/network/learning` | STUDENT | Works | — | — | — (served) | 50 |
| `/network/schools/[slug]` | STUDENT | Works | — | — | — (served) | 62 |

### Teacher (25 routes)

| Route | Judged as | Real build desktop / phone | In real menu | Sample-only menu | Sample build | Score (03) |
|---|---|---|---|---|---|---|
| `/learners/[id]` | TEACHER | Works | — | — | — (served) | 58 |
| `/marks/[id]` | TEACHER | Works | — | — | — (served) | 58 |
| `/network/questions/[id]` | STUDENT | Error | — | — | — (served) | 15 |
| `/network/teaching` | TEACHER | Works | — | — | — (served) | 46 |
| `/new-assignment` | TEACHER | Works | — | — | — (served) | 53 |
| `/register/[id]` | TEACHER | Works | — | — | — (served) | 62 |
| `/teach/assignments` | TEACHER | Coming soon | — | — | designed | 10 |
| `/teach/assignments/new` | TEACHER | Coming soon | — | teacher:Create assignment | designed | 10 |
| `/teach/attendance` | TEACHER | Coming soon | — | teacher:Attendance register | designed | 10 |
| `/teach/attendance/[sessionId]` | TEACHER | Coming soon | — | — | designed | 10 |
| `/teach/calendar` | TEACHER | Coming soon | — | teacher:Calendar | designed | 10 |
| `/teach/class-spaces` | TEACHER | Coming soon | — | teacher:Class spaces | designed | 10 |
| `/teach/course-editor` | TEACHER | Coming soon | — | teacher:Subject builder | designed | 10 |
| `/teach/earnings` | TEACHER | Coming soon | — | teacher:Earnings | designed | 10 |
| `/teach/grading` | TEACHER | Works | teacher:Marking | — | — (served) | 61 |
| `/teach/grading/[assignmentId]` | TEACHER | Works | — | — | — (served) | 65 |
| `/teach/host` | TEACHER | Coming soon | — | teacher:Live host | designed | 10 |
| `/teach/learners` | TEACHER | Coming soon | — | teacher:Mastery heatmap | designed | 10 |
| `/teach/library` | TEACHER | Coming soon | — | — | designed | 10 |
| `/teach/live-host/[sessionId]` | TEACHER | Coming soon | — | — | designed | 10 |
| `/teach/new-session` | TEACHER | Coming soon | — | — | designed | 10 |
| `/teach/shorts` | TEACHER | Coming soon | — | teacher:Shorts creator | designed | 10 |
| `/teach/storefront` | TEACHER | Coming soon | — | teacher:Storefront | designed | 10 |
| `/teach/studio` | TEACHER | Coming soon | — | teacher:AI studio | designed | 10 |
| `/teach/verification` | TEACHER | Coming soon | — | teacher:Verification | designed | 10 |

### Parent (4 routes)

| Route | Judged as | Real build desktop / phone | In real menu | Sample-only menu | Sample build | Score (03) |
|---|---|---|---|---|---|---|
| `/family/academics` | PARENT | Coming soon | — | — | designed | 10 |
| `/family/approvals` | PARENT | Coming soon | — | parent:Approvals | designed | 10 |
| `/family/attendance` | PARENT | Works | parent:Attendance | — | — (served) | 59 |
| `/family/settings` | PARENT | Works | parent:Settings | — | — (served) | 57 |

### School (21 routes)

| Route | Judged as | Real build desktop / phone | In real menu | Sample-only menu | Sample build | Score (03) |
|---|---|---|---|---|---|---|
| `/admin/academics` | INSTITUTION | Works | school:Academic year | — | — (served) | 58 |
| `/admin/accounting` | INSTITUTION | Redirect → /admin/finance/accounting (Coming soon) | — | — | designed | 10 |
| `/admin/admissions` | INSTITUTION | Coming soon | — | school:Admissions | designed | 10 |
| `/admin/attendance` | INSTITUTION | Works | school:Attendance | — | — (served) | 57 |
| `/admin/community` | INSTITUTION | Redirect → /network/school (works) | — | — | — (served) | 66 |
| `/admin/finance/accounting` | INSTITUTION | Coming soon | — | school:Accounting | designed | 10 |
| `/admin/finance/chart-of-accounts` | INSTITUTION | Coming soon | — | school:Chart of accounts | designed | 10 |
| `/admin/finance/fees` | INSTITUTION | Works | — | — | — (served) | 34 |
| `/admin/finance/journal-entries` | INSTITUTION | Coming soon | — | school:Journal entries | designed | 10 |
| `/admin/finance/ledger` | INSTITUTION | Works | school:Student ledger | — | — (served) | 62 |
| `/admin/growth` | INSTITUTION | Coming soon | — | school:School growth | designed | 10 |
| `/admin/library` | INSTITUTION | Redirect → /learn/library (works) | — | — | — (served) | 70 |
| `/admin/onboarding` | INSTITUTION | Works | school:Set-up | — | — (served) | 39 |
| `/admin/report-cards` | INSTITUTION | Works | school:Report cards | — | — (served) | 64 |
| `/admin/rosters` | INSTITUTION | Works | school:Rosters | — | — (served) | 39 |
| `/admin/scan` | INSTITUTION | Coming soon | — | school:QR scanner | designed | 10 |
| `/admin/school-profile` | INSTITUTION | Coming soon | — | school:School profile | designed | 10 |
| `/admin/settings` | INSTITUTION | Coming soon | — | school:Roles and audit | designed | 10 |
| `/admin/subscription` | INSTITUTION | Coming soon | — | school:Subscription & billing | designed | 10 |
| `/admin/timetable` | INSTITUTION | Works | school:Timetable | — | — (served) | 65 |
| `/network/school` | INSTITUTION | Works | — | school:School Network | — (served) | 49 |

### Command (33 routes)

| Route | Judged as | Real build desktop / phone | In real menu | Sample-only menu | Sample build | Score (03) |
|---|---|---|---|---|---|---|
| `/command/communications` | ADMIN | Coming soon | — | command:Communications | designed | 10 |
| `/command/communications/announcements` | ADMIN | Coming soon | — | command:Announcements | designed | 10 |
| `/command/communications/broadcasts` | ADMIN | Coming soon | — | command:Broadcasts | designed | 10 |
| `/command/curricula` | ADMIN | Coming soon | — | — | designed | 10 |
| `/command/finance/accounting` | ADMIN | Coming soon | — | command:General ledger | designed | 10 |
| `/command/finance/contracts` | ADMIN | Coming soon | — | command:Contracts | designed | 10 |
| `/command/finance/expenses` | ADMIN | Coming soon | — | command:Corporate expenses | designed | 10 |
| `/command/finance/forecast` | ADMIN | Coming soon | — | command:Forecasting | designed | 10 |
| `/command/finance/integrations` | ADMIN | Coming soon | — | command:Integrations | designed | 10 |
| `/command/finance/invoices` | ADMIN | Coming soon | — | command:Invoices | designed | 10 |
| `/command/finance/payouts` | ADMIN | Coming soon | — | command:Payouts | designed | 10 |
| `/command/finance/payroll` | ADMIN | Coming soon | — | command:Corporate payroll | designed | 10 |
| `/command/finance/profitability` | ADMIN | Coming soon | — | command:Profitability | designed | 10 |
| `/command/finance/receivables` | ADMIN | Coming soon | — | command:Receivables | designed | 10 |
| `/command/finance/reports` | ADMIN | Coming soon | — | command:Financial reports | designed | 10 |
| `/command/finance/revenue` | ADMIN | Coming soon | — | command:Revenue | designed | 10 |
| `/command/finance/revenue-recognition` | ADMIN | Coming soon | — | command:Revenue recognition | designed | 10 |
| `/command/finance/settlements` | ADMIN | Coming soon | — | command:Settlements | designed | 10 |
| `/command/finance/subscriptions` | ADMIN | Coming soon | — | command:Subscriptions | designed | 10 |
| `/command/finance/tax` | ADMIN | Coming soon | — | command:Tax and compliance | designed | 10 |
| `/command/finance/teacher-payables` | ADMIN | Coming soon | — | command:Teacher payables | designed | 10 |
| `/command/finance/transactions` | ADMIN | Coming soon | — | command:Payment transactions | designed | 10 |
| `/command/institutions` | ADMIN | Coming soon | — | command:Schools | designed | 10 |
| `/command/ops` | ADMIN | Coming soon | — | command:Operations | designed | 10 |
| `/command/overview` | ADMIN | Coming soon | — | command:Executive overview | designed | 10 |
| `/command/payouts` | ADMIN | Redirect → Finance page (Coming soon) | — | — | designed | 10 |
| `/command/revenue` | ADMIN | Redirect → Finance page (Coming soon) | — | — | designed | 10 |
| `/command/security` | ADMIN | Coming soon | — | command:Security | designed | 10 |
| `/command/security/audit-logs` | ADMIN | Coming soon | — | command:Audit logs | designed | 10 |
| `/command/security/data-requests` | ADMIN | Coming soon | — | command:Data requests | designed | 10 |
| `/command/security/support` | ADMIN | Coming soon | — | command:Support | designed | 10 |
| `/command/trust` | ADMIN | Coming soon | — | command:Trust and safety | designed | 10 |
| `/command/trust-queue` | ADMIN | Coming soon | — | command:Verification queue | designed | 10 |

### Shared signed-in (14 routes)

| Route | Judged as | Real build desktop / phone | In real menu | Sample-only menu | Sample build | Score (03) |
|---|---|---|---|---|---|---|
| `/` | STUDENT | Works | learner:Home, teacher:Home, parent:Family, school:Dashboard, command:Overview | — | — (served) | 54 |
| `/checkout` | STUDENT | Coming soon | — | shared:Checkout | designed | 10 |
| `/copilot` | STUDENT | Coming soon | — | shared:Ask Maple | designed | 10 |
| `/curriculum` | STUDENT | Works | learner:Curriculum, teacher:Curriculum, school:Curriculum, command:Curriculum | — | — (served) | 71 |
| `/design-system` | STUDENT | Works | — | — | — (served) | 67 |
| `/fees` | STUDENT | Works | learner:Fees, parent:Fees, school:Fees | — | — (served) | 33 |
| `/inbox` | STUDENT | Works | — | — | — (served) | 62 |
| `/messages` | TEACHER | Works | teacher:Messages, parent:Messages, school:Messages | — | — (served) | 62 |
| `/messages/[id]` | TEACHER | Works | — | — | — (served) | 72 |
| `/messages/new` | TEACHER | Works | — | — | — (served) | 55 |
| `/more` | STUDENT | Works | — | — | — (served) | 62 |
| `/plans` | STUDENT | Works | — | learner:Pricing, teacher:Pricing, school:Pricing | designed | 41 |
| `/report-concern` | STUDENT | Coming soon | — | shared:Report a concern | designed | 10 |
| `/report/[id]` | STUDENT | Works | — | — | — (served) | 66 |

### Public (35 routes)

| Route | Judged as | Real build desktop / phone | In real menu | Sample-only menu | Sample build | Score (03) |
|---|---|---|---|---|---|---|
| `/[handle]` | NONE | Coming soon | — | — | designed | 10 |
| `/about` | NONE | Coming soon | — | public:About Maple | designed | 10 |
| `/activate` | NONE | Works | — | — | — (served) | 68 |
| `/claim-child` | NONE | Coming soon | — | public:Link your child | designed | 10 |
| `/consent` | NONE | Coming soon | — | public:Parent consent | designed | 10 |
| `/courses/[slug]` | NONE | Coming soon | — | — | designed | 10 |
| `/curriculums` | NONE | Works | — | public:Curriculums | — (served) | 47 |
| `/digest` | NONE | Coming soon | — | public:Weekly digest | designed | 10 |
| `/event` | NONE | Coming soon | — | public:Live event | designed | 10 |
| `/explore` | NONE | Coming soon | — | public:Catalogue | designed | 10 |
| `/forgot-password` | NONE | Works | — | — | — (served) | 64 |
| `/get-started` | NONE | Coming soon | — | public:Get-started wizard | designed | 10 |
| `/guardian-consent` | NONE | Coming soon | — | public:Ask a guardian (age gate) | designed | 10 |
| `/help` | NONE | Coming soon | — | public:Help and status | designed | 10 |
| `/live/[slug]` | NONE | Coming soon | — | — | designed | 10 |
| `/p/digest/[token]` | NONE | Coming soon | — | — | designed | 10 |
| `/past-papers/[board]/[subject]/[year]` | NONE | Coming soon | — | — | designed | 10 |
| `/pay` | NONE | Coming soon | — | public:Fee payment link | designed | 10 |
| `/pay/[token]` | NONE | Coming soon | — | — | designed | 10 |
| `/pricing` | NONE | Coming soon | — | public:Pricing | designed | 10 |
| `/privacy` | NONE | Coming soon | — | public:Privacy Policy | designed | 10 |
| `/qr-login` | NONE | Coming soon | — | public:Classroom QR badge login | designed | 10 |
| `/qr-sign-in` | NONE | Coming soon | — | public:Sign in with a QR code | designed | 10 |
| `/reset-password` | NONE | Works | — | — | — (served) | 67 |
| `/schools` | NONE | Coming soon | — | public:For schools | designed | 10 |
| `/schools/pricing` | NONE | Coming soon | — | — | designed | 10 |
| `/shorts` | NONE | Coming soon | — | public:Maple Shorts | designed | 10 |
| `/sign-in` | NONE | Works | — | — | — (served) | 53 |
| `/sign-up` | NONE | Works | — | — | — (served) | 39 |
| `/teachers` | NONE | Coming soon | — | public:For teachers | designed | 10 |
| `/terms` | NONE | Coming soon | — | public:Terms of Service | designed | 10 |
| `/universities` | NONE | Coming soon | — | — | designed | 10 |
| `/universities/[slug]` | NONE | Coming soon | — | — | designed | 10 |
| `/verify` | NONE | Coming soon | — | public:Certificate check | designed | 10 |
| `/welcome` | NONE | Coming soon | — | public:Home page | designed | 10 |
