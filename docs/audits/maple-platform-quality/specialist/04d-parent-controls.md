# 04d · Parent controls (functional QA): does every control a parent can reach work, is the result saved, and does the parent see the right child's true information and nothing else?

Audit Agent 4 · 8 Nov 2026 · real build `http://localhost:8098` on the design API `http://localhost:8088` (`maple_design`), as PARENT (Grace Namukasa, mother of **four** linked children at Kampala Hill School: Daniel Okello (1), Grace N. (7), Mary N. (6), Samuel N. (8)). Cross-checks as TEACHER (Sarah N.), STUDENT (Daniel Okello) and INSTITUTION. Branch `app-mock-screens` @ `33cd6fb` plus uncommitted work. I changed no app code, tests, migrations or seed data, and never touched `maple_dev`. I made 13 logged writes through the product as the parent (section 6, `evidence/parent-controls/writes.jsonl`, 20 lines with corrections, refused attempts and side effects). No payment was started: every checkout request was held and aborted, or answered by the test itself, except two that the API refused before recording anything. Evidence is in `evidence/parent-controls/` (called `EV/` below); scripts are copied to `EV/scripts/` (run from the kit folder `$K/pc/`).

Known findings are cited by ID and not re-reported: RT-002 ("Coming soon"), RT-003 (Terms/Privacy), RT-004 (role guard), RT-005 (role flash), RT-007 (footer), RT-008 / RT-018 (wrong or dead network links), RT-012 (phone tab bar changes), RT-014 (bad ids), RT-016 (desktop Messages URL), LC-002 (fake "Add to calendar"), LC-004 (links ignore Enter), LC-006 (hard-coded bell dot), LC-007 (search dead), LC-010 ("Failed to fetch"), LC-013, LC-014 (Saved posts), LC-015 (silent comments), LC-019 (Add Another Account), LC-022 (fees: no receipts), TC-002 (double-click duplicates), TC-011 (Messages unread/stars not kept), TC-021 (chips expose no state), V1-001.

## Most important things I found

| # | ID | Sev | Finding | Seen on |
|---|---|---|---|---|
| 1 | PC-001 | **P1** | **Paying a fee can start two mobile-money charges.** A double-click or double tap on "Send payment prompt" sends **two** checkout requests, each with a **new idempotency key** (`app-mw7b6eod-…`, `app-mw7b6eof-…`), so the API would treat them as two payments. The API checks each against the unpaid balance (pending payments don't count) and never re-checks when a payment is confirmed, so two full-balance prompts could both settle: UGX 1,140,000 paid on a UGX 570,000 invoice. Probed with the requests held and aborted; no payment was made. | desktop + phone web |
| 2 | PC-002 | **P1** | **A parent can't link a child.** All three entry points ("Add Child via QR Code or Claim Code" on Home and Settings, "Link a child" on Settings) open `/claim-child`, which is **"Coming soon"**. The API has no claim endpoint at all. | desktop + phone web |
| 3 | PC-006 | P2 | **A parent's School Network comment is published at once, unmoderated, and the API serves it to learners** (`GET /network/posts/8/comments/` as STUDENT returns my "AUDIT TEST parent comment", `status: published`, `author_role: parent`). Learners' own comments wait for a moderator; adults' don't. No screen shows comments at all, so the parent never sees it either. | API + desktop/phone web |
| 4 | PC-003 | P2 | **There is no real child switcher.** "Active child profile" (Home, Settings) changes only the one row under it; results, attendance, report cards, fees, library and classes stay mixed for all four children, and the choice is lost on reload. The Library's "Reading set for your children" lists the same worksheet **4 times** with no child's name; Classes never says which child a class is for. | desktop + phone web |
| 5 | PC-012 | P2 | **At class time a parent gets "Live Now · Join Class" into the children's live lessons.** The API gives the parent every meeting link of every child's class; the page (learner copy: "Join your live classes") offers the same Join button a learner gets. Shown by moving the page clock to 09:05. A safeguarding decision is needed. | desktop + phone web |
| 6 | PC-007 | P2 | **The School Network presents the parent as someone else.** "Learning Hub" opens the S3 learners' space as **"Grace N. · S3"** with "My Class – S3 · Kampala Hill School · Taught by Sarah N." and "Ask a Question"; the header's "Switch Role" relabels her **"Grace Namukasa, Teacher"** (or Learner, School, Institution) and changes nothing else. No parent page links to the network at all (0 of 286 clicks). | desktop web (phone has no role menu) |
| 7 | PC-004 | P2 | **The phone network tab bar shows a hard-coded "Messages 3".** `PortalFrame.tsx:392` sets `badge: 3`; the real unread count was 1. This resolves the crawl's "badge 3 vs 1 unread" suspicion. The same bar's "Academics" opens "Coming soon" and "Calendar" opens Attendance. | phone web |
| 8 | PC-005 | P2 | **Family Settings has nothing to set.** No notifications, consent, privacy, co-guardian or account controls exist in the real build (the design has all four sections), and no API stores any. The only privacy item opens "Coming soon". Nothing about consent is stored or enforced. | desktop + phone web |
| 9 | PC-010 | P2 | **A teacher's "Message the family" note can't be answered.** In the parent's notifications it opens Home (link `/`); it isn't in Messages and has no reply box. ("Daniel was late today; please help him arrive by 8:00.") | desktop + phone web |
| 10 | PC-009 | P2 | **Attendance shows the wrong day outside East Africa.** In New York the teacher's "Sunday, Nov 8 · Late" shows as **"Saturday, Nov 7 · Late"**, and every other day shifts too (`new Date('2026-11-08')` is read as UTC midnight). Home prints raw "2026-11-08". | desktop web (time zone emulated) |

What works well, with the parent seeing her own children's true information: every **Home figure** matches the API (4 children; fees UGX 1,140,000 = 2 × 570,000; three latest results; each child's attendance rate; report averages 89% = mean(92, 86) and 86%); **attendance** shows the teacher's "Late" ("Sunday, Nov 8 · Late", Late 1, In school 100%, 7 days) and is right for all four children; **report cards** show only her children's published ones, her children's **drafts** stay hidden (`/report/5`, `/6` → "Report card not found"), and another family's learner (Grace Akol, student 24, who has 5 attendance records and invoice INV-000007) is refused or filtered in every API I tried; **messages**: reading, replying (desktop and phone) and starting a conversation all reach the teacher (she sees them, with inbox notes 44–46), a second Enter doesn't double-send a reply, and failures keep the text; a parent can write only to her child's teachers and school leaders (contacts for other learners → 404); **notifications**: opening one marks it read (API `read_at` set, bell 12 → 11 → 10) and "Mark all read" persists (API unread 0, badge gone after reload); **network**: follow, like, save and report are saved and survive reload, and the composer refuses a parent (UI toast; API 403 for public, teachers and class scope); **fees**: the balances and invoices match the API exactly, amount validation stops 0 / over-balance / "abc" / "1,000.50" / "-5" before any request, and the pay panel's pending → "Paid … Receipt …" display works.

## 1. Coverage

| Item | Desktop 1440×900 | Phone 390×844 (`isMobile`, touch) |
|---|---|---|
| Parent routes from the brief, opened as PARENT on the real build | **21 / 21** (menu 7 + `/inbox`, `/more`, `/network`, `/messages/1`–`/3`, `/messages/new`, `/report/1`, `/report/2`, plus `/checkout`, `/family/academics`, `/family/approvals`, `/plans`, `/claim-child`) | **21 / 21** |
| Extra pages opened | `/report/3`, `/5`, `/6`, `/999`, `/abc`; `/messages/4`, `/5`; `/network/learning`, `/network/teaching`, `/network/schools/greenhill`, `/network/school`, `/learn/schools`; sample build `/family/settings`, `/`, `/family/academics`, `/family/attendance` (`?as=parent`) | `/report/*` as desktop; `/messages/4` |
| Interactive elements found (DOM + ARIA roles, visible) | **823** | **716** |
| Pointer-only elements with no role | **0** | **0** |
| First-level clicks (fresh load each; shell/footer clicked once; **every non-GET call aborted**, which doubles as the failure test) | **207** | **183** |
| Menus, sheets and panels opened (second level) / controls inside clicked | **18** opened (1 trigger not on the page) / **32** | **14** opened (2 not on phone) / **68** |
| Distinct controls classified (identical repeats on a page merged) | **210** | **178** (226 table rows in all) |
| Keyboard: Tab reachability | 12 pages, **510 / 513** reached (the 3 not reached are disabled Send buttons) | not applicable |
| Keyboard: activation | 13 controls × Enter and Space (`keyboard.jsonl`) | not applicable |
| End-to-end journeys with real writes | 9 (section 3), with cross-role checks as TEACHER, STUDENT and INSTITUTION | messages, fees, attendance, reports, live/library, notifications re-run on phone |
| Failure simulation (`page.route` abort) | every write in the click pass, plus targeted: reply, new conversation, pay | every write in the click pass, plus pay |
| Double-submit | reply (Enter ×2), new conversation (POST held 1.5 s), pay (POST held 1.5 s), like, follow | pay (double tap, POST held) |
| Other | Time zone `America/New_York` (attendance, home); page clock moved to 09:05 (live class); sample build compared | |

**Method.** Agent 3's kit, adapted (`EV/scripts/`): inventory (`inventory.json`, `inv-*.jpg`), first-level click pass with writes aborted (`exercise-{1440,390}.jsonl`, screenshots `ex/`), second-level pass for menus and sheets (`exercise2-*.jsonl`, `ex2/`), keyboard (`keyboard.jsonl`), and nine journeys with real writes (`j*.jsonl`, `j*.jpg`). Every write was read back through `$K/api.sh PARENT|TEACHER|STUDENT GET …`, after a reload, and where it matters as the other role. Classification is automatic, then overridden by hand where a journey showed the truth (`EV/scripts/table.py` holds every override with its reason).

**Harness note.** My journey writes (following Kampala Hill, reporting post 11) ran while the phone and desktop click passes were on `/network`. Some later network rows in `exercise-*.jsonl` fell back to the first control with the same label (e.g. a "Save" on the Lakeview post sent `posts/7/…/save`). Those requests were aborted, so nothing was written, and I classified the network controls from the journeys (`j8-network.jsonl`, `j8b`), not from those rows.

**Not covered, and why**
- **Installed web app (PWA), iOS, Android, 320 px and 1024/1920 widths:** not in my task. Every defect says "native not checked".
- **A real payment, even in the finance sandbox:** the brief forbids real payments; I didn't let a single checkout reach the provider. What happens after the provider confirms twice (PC-001) is code-verified, not executed.
- **Another family's report card in the UI:** no report card exists in the design data for a learner who isn't Grace's child (all four reports are her children's). I tested the rule through the API with another family's learner (student 24) instead (journey 3).
- **Joining a live class:** I didn't open the real meeting (the popup was stopped before it loaded). Nothing was live during the run; I moved the page clock to show the "Live Now" state.
- **Changing a setting:** the real build has no setting to change (PC-005).
- **Sign out:** not clicked (Agent 2 verified it; same component).
- **Share** on posts: browser share sheet, not observable in automated Chrome (`not-verifiable`).
- **Keyboard activation of "Unread, 3" and "Mark all read":** inconclusive. My messages and notifications journeys had already changed the label (Unread 1) and read every note by then, so there was nothing for the key to do.

## 2. Results

### 2.1 Classification counts (distinct controls; repeats on a page merged)

| Class | Meaning | Desktop | Phone |
|---|---|---|---|
| works | Right action; saved where it should be | **113** | **105** |
| works-no-persist | Says or shows it worked, but it isn't kept or can't be seen again | **8** | **4** |
| dead | Does nothing | **18** | **11** |
| misleading | Does something other than its label says | **37** | **23** |
| coming-soon | Goes to a "Coming soon" page or says so honestly | **30** | **28** |
| disabled-ok | Honestly greyed out until valid | **2** | **5** |
| broken | Errors or refuses its main action | **1** | **1** |
| not-verifiable | Nothing observable here (share sheet) | **1** | **1** |
| **Total** | | **210** | **178** |

"broken" is `/report/abc`, an empty page (RT-014). Most "coming-soon" rows are the footer (RT-007), the three claim-a-child buttons (PC-002) and the network's learner links (RT-008). Most "misleading" rows are the child switchers (PC-003), the parent composer (PC-008), the network's role and learner links (PC-007, RT-018) and the teacher's unanswerable notes (PC-010). Most "dead" rows are the network frame (hashtags, audience cards, "Saved", search) and the empty Messages folders (TC-011).

### 2.2 Control inventory

Columns: page or place (`›` = inside the sheet or panel opened by), control (`×N` = N identical controls), type (ARIA role), result at each width, whether the effect is saved (verified through the API: yes / no / n-a), keyboard (desktop: `yes (Tab reaches)` = reached by Tab and fired by Enter in the sample; `no (Enter ignored)` = role=link, LC-004; `Enter yes, Space no` for tabs; `not tested` = page outside the keyboard sample), what it does with the evidence row, and the defect ID.

| # | Page / place | Control | Type | Desktop 1440 | Phone 390 | Persisted | Keyboard (desktop) | What it does / evidence | Defect |
|---|---|---|---|---|---|---|---|---|---|
| 1 | (every page: shell/footer) | Notifications, 12 unread | button | works | works | n-a | yes (Tab reaches) | Opens /inbox; badge "9+" for 12 unread, updates to 11/10 as notes are read and disappears after Mark all read (j9) · `exercise-1440.jsonl #/#0` |  |
| 2 | (every page: shell/footer) | Parent Mode. Switch mode ×3 | button | works | works | n-a | yes (Tab reaches) | Opens "Switch Your Role & School" (Parent Mode, Add Another Account, Sign out on desktop) · `exercise-1440.jsonl #/#1` |  |
| 3 | (every page: shell/footer) | Family | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl #/#2` |  |
| 4 | (every page: shell/footer) | Messages | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl #/#3` |  |
| 5 | (every page: shell/footer) | Fees | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl #/#4` |  |
| 6 | (every page: shell/footer) | Lessons | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl #/#5` |  |
| 7 | (every page: shell/footer) | Library | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl #/#6` |  |
| 8 | (every page: shell/footer) | Attendance | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl #/#7` |  |
| 9 | (every page: shell/footer) | Settings | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates; "Lessons" opens a page titled "Classes" · `exercise-1440.jsonl #/#8` |  |
| 10 | / | Daniel Okello | tab | misleading | misleading | no | Enter yes, Space no | "Active child profile": changes only the row under it (name, "Mother · Active student profile"); results, attendance, report cards and fees stay mixed for all four; not kept on reload; no selected state exposed · `exercise-1440.jsonl #/#11` | PC-003 |
| 11 | / | Grace N. | tab | misleading | misleading | no | Enter yes, Space no | "Active child profile": changes only the row under it (name, "Mother · Active student profile"); results, attendance, report cards and fees stay mixed for all four; not kept on reload; no selected state exposed · `exercise-1440.jsonl #/#12` | PC-003 |
| 12 | / | Mary N. | tab | misleading | misleading | no | Enter yes, Space no | "Active child profile": changes only the row under it (name, "Mother · Active student profile"); results, attendance, report cards and fees stay mixed for all four; not kept on reload; no selected state exposed · `exercise-1440.jsonl #/#13` | PC-003 |
| 13 | / | Samuel N. | tab | misleading | misleading | no | Enter yes, Space no | "Active child profile": changes only the row under it (name, "Mother · Active student profile"); results, attendance, report cards and fees stay mixed for all four; not kept on reload; no selected state exposed · `exercise-1440.jsonl #/#14` | PC-003 |
| 14 | / | Add Child via QR Code or Claim Code | button | coming-soon | coming-soon | n-a | yes (Tab reaches) | Opens /claim-child: "Coming soon". No API to claim a child exists · `exercise-1440.jsonl #/#15` | PC-002 |
| 15 | / | Daniel Okello · Term 3 2026, Average 89% | button | works | works | n-a | yes (Tab reaches) | Opens /report/{id}; figures match the API (89% = mean 92, 86; 86%) · `exercise-1440.jsonl #/#16` |  |
| 16 | / | Mary N. · Term 3 2026, Average 86% | button | works | works | n-a | yes (Tab reaches) | Opens /report/{id}; figures match the API (89% = mean 92, 86; 86%) · `exercise-1440.jsonl #/#17` |  |
| 17 | (every page: shell/footer) | Maple Online School Learning Without Borders, home | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#18` | RT-007 |
| 18 | (every page: shell/footer) | My Plan | link | misleading | misleading | n-a | no (Enter ignored) | Footer link to a learner page: "This page isn't part of your account" for a parent · `exercise-1440.jsonl #/#19` | RT-007 |
| 19 | (every page: shell/footer) | Subjects | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#20` | RT-007 |
| 20 | (every page: shell/footer) | Videos | link | misleading | misleading | n-a | no (Enter ignored) | Footer link to a learner page: "This page isn't part of your account" for a parent · `exercise-1440.jsonl #/#21` | RT-007 |
| 21 | (every page: shell/footer) | Assignments | link | misleading | misleading | n-a | no (Enter ignored) | Footer link to a learner page: "This page isn't part of your account" for a parent · `exercise-1440.jsonl #/#22` | RT-007 |
| 22 | (every page: shell/footer) | Progress | link | misleading | misleading | n-a | no (Enter ignored) | Footer link to a learner page: "This page isn't part of your account" for a parent · `exercise-1440.jsonl #/#23` | RT-007 |
| 23 | (every page: shell/footer) | Library | link | works | works | n-a | no (Enter ignored) | Opens /learn/library · `exercise-1440.jsonl #/#24` |  |
| 24 | (every page: shell/footer) | Help Center | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#25` | RT-007 |
| 25 | (every page: shell/footer) | Contact Support | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#26` | RT-007 |
| 26 | (every page: shell/footer) | FAQs | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#27` | RT-007 |
| 27 | (every page: shell/footer) | Student Guides | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#28` | RT-007 |
| 28 | (every page: shell/footer) | Parent Guides | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#29` | RT-007 |
| 29 | (every page: shell/footer) | Learning Resources | link | works | works | n-a | no (Enter ignored) | Footer link to /learn/library · `exercise-1440.jsonl #/#30` | RT-007 |
| 30 | (every page: shell/footer) | Study Tips | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#31` | RT-007 |
| 31 | (every page: shell/footer) | Policies | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#32` | RT-007 |
| 32 | (every page: shell/footer) | Downloads | link | works | works | n-a | no (Enter ignored) | Footer link to /learn/library · `exercise-1440.jsonl #/#33` | RT-007 |
| 33 | (every page: shell/footer) | Announcements | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#34` | RT-007 |
| 34 | (every page: shell/footer) | About Maple | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#35` | RT-007 |
| 35 | (every page: shell/footer) | Our Educators | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#36` | RT-007 |
| 36 | (every page: shell/footer) | Careers | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#37` | RT-007 |
| 37 | (every page: shell/footer) | News & Updates | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#38` | RT-007 |
| 38 | (every page: shell/footer) | Email address for the newsletter | input:email | coming-soon | coming-soon | no | yes (Tab reaches) | Validates the address; nothing saved (honest) · `exercise-1440.jsonl #/#39` |  |
| 39 | (every page: shell/footer) | Subscribe | button | coming-soon | coming-soon | no | yes (Tab reaches) | Validates the address; nothing saved (honest) · `exercise-1440.jsonl #/#40` |  |
| 40 | (every page: shell/footer) | Get it on Google Play | link | coming-soon | coming-soon | n-a | no (Enter ignored) | "The Maple app is coming … soon" (honest) · `exercise-1440.jsonl #/#41` |  |
| 41 | (every page: shell/footer) | Download on the App Store | link | coming-soon | coming-soon | n-a | no (Enter ignored) | "The Maple app is coming … soon" (honest) · `exercise-1440.jsonl #/#42` |  |
| 42 | (every page: shell/footer) | Privacy Policy | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#43` | RT-007 |
| 43 | (every page: shell/footer) | Terms of Service | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#44` | RT-007 |
| 44 | (every page: shell/footer) | Cookie Settings | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#45` | RT-007 |
| 45 | (every page: shell/footer) | Accessibility | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#46` | RT-007 |
| 46 | (every page: shell/footer) | Language: English. Change language | button | coming-soon | coming-soon | n-a | yes (Tab reaches) | Language menu; other languages "Coming soon" · `exercise-1440.jsonl #/#47` |  |
| 47 | /messages | New conversation | button | works | works | n-a | yes (Tab reaches) | Opens /messages/new with the parent's children and their teachers/leaders · `exercise-1440.jsonl #/messages#11` |  |
| 48 | /messages | All Messages, 4 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Already selected · `exercise-1440.jsonl #/messages#12` |  |
| 49 | /messages | Unread, 3 | tab | works-no-persist | — (not on phone) | no | Enter yes, Space no | Folder filters, but read state and stars are memory-only: after reload Unread is back to 3 and Starred is empty (j5) · `exercise-1440.jsonl #/messages#13` | TC-011 |
| 50 | /messages | Starred | tab | works-no-persist | — (not on phone) | no | Enter yes, Space no | Folder filters, but read state and stars are memory-only: after reload Unread is back to 3 and Starred is empty (j5) · `exercise-1440.jsonl #/messages#14` | TC-011 |
| 51 | /messages | Academic | tab | dead | — (not on phone) | n-a | Enter yes, Space no | Always "Nothing in … yet." · `exercise-1440.jsonl #/messages#15` | TC-011 |
| 52 | /messages | Admissions | tab | dead | — (not on phone) | n-a | Enter yes, Space no | Always "Nothing in … yet." · `exercise-1440.jsonl #/messages#16` | TC-011 |
| 53 | /messages | Events | tab | dead | — (not on phone) | n-a | Enter yes, Space no | Always "Nothing in … yet." · `exercise-1440.jsonl #/messages#17` | TC-011 |
| 54 | /messages | Announcements | tab | dead | — (not on phone) | n-a | Enter yes, Space no | Always "Nothing in … yet." · `exercise-1440.jsonl #/messages#18` | TC-011 |
| 55 | /messages | Archived | tab | dead | — (not on phone) | n-a | Enter yes, Space no | Always "Nothing in … yet." · `exercise-1440.jsonl #/messages#19` | TC-011 |
| 56 | /messages | Search conversations | search | works | works | n-a | yes (Tab reaches) | Filters the list · `exercise-1440.jsonl #/messages#20` |  |
| 57 | /messages | AUDIT TEST message (J6). Grace Namukasa: AUDIT TEST parent reply (J6): | button | works | works | n-a | yes (Tab reaches) | Opens the conversation (desktop pane, URL unchanged, RT-016; phone /messages/{id}); Unread count drops for this visit only · `exercise-1440.jsonl #/messages#21` | RT-016 |
| 58 | /messages | Mary’s weekly progress, unread. Sarah N.: AUDIT TEST reply (J6) from t | button | works | works | n-a | yes (Tab reaches) | Opens the conversation (desktop pane, URL unchanged, RT-016; phone /messages/{id}); Unread count drops for this visit only · `exercise-1440.jsonl #/messages#22` | RT-016 |
| 59 | /messages | AUDIT TEST message (J6), unread. Sarah N.: AUDIT TEST: a test message  | button | works | works | n-a | yes (Tab reaches) | Opens the conversation (desktop pane, URL unchanged, RT-016; phone /messages/{id}); Unread count drops for this visit only · `exercise-1440.jsonl #/messages#23` | RT-016 |
| 60 | /messages | Science lab preparation, unread. Mr. Mugisha: Remember to review Chapt | button | works | works | n-a | yes (Tab reaches) | Opens the conversation (desktop pane, URL unchanged, RT-016; phone /messages/{id}); Unread count drops for this visit only · `exercise-1440.jsonl #/messages#24` | RT-016 |
| 61 | /messages | Star this conversation | button | works-no-persist | — (not on phone) | no | yes (Tab reaches) | Star shows in Starred for this visit; lost on reload (j5) · `exercise-1440.jsonl #/messages#25` | TC-011 |
| 62 | /messages | Reply | input:text | works | — (not on phone) | yes | yes (Tab reaches) | Enter sends one POST even when pressed twice (thread 1 msg 8, desktop; thread 4 msg 10, phone); teacher gets an inbox note; aborted POST → "Failed to fetch", text kept · `exercise-1440.jsonl #/messages#26` | LC-010 |
| 63 | /messages | Send | button | disabled-ok | — (not on phone) | yes | yes (Tab reaches) | Disabled until text is typed; sends (verified) · `exercise-1440.jsonl #/messages#27` |  |
| 64 | /messages/1 | Back to messages | button | works | works | n-a | yes (Tab reaches) | Back to the list · `exercise-1440.jsonl #/messages/1#10` |  |
| 65 | /messages/1 | Star this conversation | button | works-no-persist | works-no-persist | no | yes (Tab reaches) | Star shows in Starred for this visit; lost on reload (j5) · `exercise-1440.jsonl #/messages/1#11` | TC-011 |
| 66 | /messages/1 | Reply | input:text | works | works | yes | yes (Tab reaches) | Enter sends one POST even when pressed twice (thread 1 msg 8, desktop; thread 4 msg 10, phone); teacher gets an inbox note; aborted POST → "Failed to fetch", text kept · `exercise-1440.jsonl #/messages/1#12` | LC-010 |
| 67 | /messages/2 | Back to messages | button | works | works | n-a | not tested | Back to the list · `exercise-1440.jsonl #/messages/2#10` |  |
| 68 | /messages/2 | Star this conversation | button | works-no-persist | works-no-persist | no | not tested | Star shows in Starred for this visit; lost on reload (j5) · `exercise-1440.jsonl #/messages/2#11` | TC-011 |
| 69 | /messages/2 | Reply | input:text | works | works | yes | not tested | Enter sends one POST even when pressed twice (thread 1 msg 8, desktop; thread 4 msg 10, phone); teacher gets an inbox note; aborted POST → "Failed to fetch", text kept · `exercise-1440.jsonl #/messages/2#12` | LC-010 |
| 70 | /messages/3 | Back to messages | button | works | works | n-a | not tested | Back to the list · `exercise-1440.jsonl #/messages/3#10` |  |
| 71 | /messages/3 | Star this conversation | button | works-no-persist | works-no-persist | no | not tested | Star shows in Starred for this visit; lost on reload (j5) · `exercise-1440.jsonl #/messages/3#11` | TC-011 |
| 72 | /messages/3 | Reply | input:text | works | works | yes | not tested | Enter sends one POST even when pressed twice (thread 1 msg 8, desktop; thread 4 msg 10, phone); teacher gets an inbox note; aborted POST → "Failed to fetch", text kept · `exercise-1440.jsonl #/messages/3#12` | LC-010 |
| 73 | (every page: shell/footer) | Back | link | works | works | n-a | no (Enter ignored) | Goes back (to / when opened directly) · `exercise-1440.jsonl #/messages/new#10` |  |
| 74 | /messages/new | Daniel Okello | tab | works | works | n-a | Enter yes, Space no | Chooses the child; the "Write to" list reloads (Daniel 7 staff, the others 3) · `exercise-1440.jsonl #/messages/new#12` |  |
| 75 | /messages/new | Grace N. | tab | works | works | n-a | Enter yes, Space no | Chooses the child; the "Write to" list reloads (Daniel 7 staff, the others 3) · `exercise-1440.jsonl #/messages/new#13` |  |
| 76 | /messages/new | Mary N. | tab | works | works | n-a | Enter yes, Space no | Chooses the child; the "Write to" list reloads (Daniel 7 staff, the others 3) · `exercise-1440.jsonl #/messages/new#14` |  |
| 77 | /messages/new | Samuel N. | tab | works | works | n-a | Enter yes, Space no | Chooses the child; the "Write to" list reloads (Daniel 7 staff, the others 3) · `exercise-1440.jsonl #/messages/new#15` |  |
| 78 | /messages/new | Dr. James Mukasa · Headteacher | tab | works | works | yes | Enter yes, Space no | Chooses the staff member; default is the first (the headteacher), pre-selected without a choice; no selected state exposed · `exercise-1440.jsonl #/messages/new#16` | TC-021 |
| 79 | /messages/new | Mr. Kato · Teacher | tab | works | works | yes | Enter yes, Space no | Chooses the staff member; default is the first (the headteacher), pre-selected without a choice; no selected state exposed · `exercise-1440.jsonl #/messages/new#17` | TC-021 |
| 80 | /messages/new | Mr. Okello · Teacher | tab | works | works | yes | Enter yes, Space no | Chooses the staff member; default is the first (the headteacher), pre-selected without a choice; no selected state exposed · `exercise-1440.jsonl #/messages/new#18` | TC-021 |
| 81 | /messages/new | Mrs. A. Namaganda · Teacher | tab | works | works | yes | Enter yes, Space no | Chooses the staff member; default is the first (the headteacher), pre-selected without a choice; no selected state exposed · `exercise-1440.jsonl #/messages/new#19` | TC-021 |
| 82 | /messages/new | Ms. Achieng · Teacher | tab | works | works | yes | Enter yes, Space no | Chooses the staff member; default is the first (the headteacher), pre-selected without a choice; no selected state exposed · `exercise-1440.jsonl #/messages/new#20` | TC-021 |
| 83 | /messages/new | Ms. Nambasa · Teacher | tab | works | works | yes | Enter yes, Space no | Chooses the staff member; default is the first (the headteacher), pre-selected without a choice; no selected state exposed · `exercise-1440.jsonl #/messages/new#21` | TC-021 |
| 84 | /messages/new | Sarah N. · Teacher | tab | works | works | yes | Enter yes, Space no | Chooses the staff member; default is the first (the headteacher), pre-selected without a choice; no selected state exposed · `exercise-1440.jsonl #/messages/new#22` | TC-021 |
| 85 | /messages/new | Subject | input:text | works | works | yes | yes (Tab reaches) | Compose fields; Send disabled until both filled; kept after a failed send · `exercise-1440.jsonl #/messages/new#23` |  |
| 86 | /messages/new | Message | textarea | works | works | yes | yes (Tab reaches) | Compose fields; Send disabled until both filled; kept after a failed send · `exercise-1440.jsonl #/messages/new#24` |  |
| 87 | /fees | Pay INV-000004 | button | works | works | no | yes (Tab reaches) | Opens the mobile-money panel (below ALL invoices, not under the one chosen); validation works; double-submit sends TWO payment requests with different keys (held/aborted, no payment made) · `exercise-1440.jsonl #/fees#11` | PC-001, PC-013 |
| 88 | /fees | Pay INV-000003 | button | works | works | no | yes (Tab reaches) | Opens the mobile-money panel (below ALL invoices, not under the one chosen); validation works; double-submit sends TWO payment requests with different keys (held/aborted, no payment made) · `exercise-1440.jsonl #/fees#12` | PC-001, PC-013 |
| 89 | /learn/live | Watch the replay of Poetry and Imagery | button | works | works | n-a | yes (Tab reaches) | Opens the replay link in a new tab · `exercise-1440.jsonl #/learn/live#10` |  |
| 90 | /learn/live | Watch the replay of Ratios and Rates | button | works | works | n-a | yes (Tab reaches) | Opens the replay link in a new tab · `exercise-1440.jsonl #/learn/live#11` |  |
| 91 | /learn/library | Search the library | input:text | works | works | n-a | yes (Tab reaches) | Searches all levels for a parent ("algebra" → Basic Algebra) · `exercise-1440.jsonl #/learn/library#10` |  |
| 92 | /learn/library | Open AUDIT TEST library item (J7) ×10 | button | works | works | no | yes (Tab reaches) | Opens the item's external link in a new tab; the reading set lists the same item 4× with no child name · `exercise-1440.jsonl #/learn/library#11` | PC-003 |
| 93 | /learn/library | Open Basic Algebra | button | works | works | no | yes (Tab reaches) | Opens the item's external link in a new tab; the reading set lists the same item 4× with no child name · `exercise-1440.jsonl #/learn/library#16` | PC-003 |
| 94 | /learn/library | Open Fractions and Decimals | button | works | works | no | yes (Tab reaches) | Opens the item's external link in a new tab; the reading set lists the same item 4× with no child name · `exercise-1440.jsonl #/learn/library#17` | PC-003 |
| 95 | /learn/library | Open Our Environment | button | works | works | no | yes (Tab reaches) | Opens the item's external link in a new tab; the reading set lists the same item 4× with no child name · `exercise-1440.jsonl #/learn/library#18` | PC-003 |
| 96 | /family/attendance | Daniel Okello | tab | works | works | n-a | Enter yes, Space no | Switches child; In school / Absent / Late and recent days match the API for each child (j1-3). No selected state exposed; Space ignored · `exercise-1440.jsonl #/family/attendance#11` | TC-021 |
| 97 | /family/attendance | Grace N. | tab | works | works | n-a | Enter yes, Space no | Switches child; In school / Absent / Late and recent days match the API for each child (j1-3). No selected state exposed; Space ignored · `exercise-1440.jsonl #/family/attendance#12` | TC-021 |
| 98 | /family/attendance | Mary N. | tab | works | works | n-a | Enter yes, Space no | Switches child; In school / Absent / Late and recent days match the API for each child (j1-3). No selected state exposed; Space ignored · `exercise-1440.jsonl #/family/attendance#13` | TC-021 |
| 99 | /family/attendance | Samuel N. | tab | works | works | n-a | Enter yes, Space no | Switches child; In school / Absent / Late and recent days match the API for each child (j1-3). No selected state exposed; Space ignored · `exercise-1440.jsonl #/family/attendance#14` | TC-021 |
| 100 | /family/settings | Daniel Okello | tab | misleading | misleading | no | Enter yes, Space no | Same "Active child profile" switcher as Home: changes one row only · `exercise-1440.jsonl #/family/settings#11` | PC-003 |
| 101 | /family/settings | Grace N. | tab | misleading | misleading | no | Enter yes, Space no | Same "Active child profile" switcher as Home: changes one row only · `exercise-1440.jsonl #/family/settings#12` | PC-003 |
| 102 | /family/settings | Mary N. | tab | misleading | misleading | no | Enter yes, Space no | Same "Active child profile" switcher as Home: changes one row only · `exercise-1440.jsonl #/family/settings#13` | PC-003 |
| 103 | /family/settings | Samuel N. | tab | misleading | misleading | no | Enter yes, Space no | Same "Active child profile" switcher as Home: changes one row only · `exercise-1440.jsonl #/family/settings#14` | PC-003 |
| 104 | /family/settings | Add Child via QR Code or Claim Code | button | coming-soon | coming-soon | n-a | yes (Tab reaches) | Opens /claim-child: "Coming soon" · `exercise-1440.jsonl #/family/settings#15` | PC-002 |
| 105 | /family/settings | Link a child | button | coming-soon | coming-soon | n-a | yes (Tab reaches) | Opens /claim-child: "Coming soon" · `exercise-1440.jsonl #/family/settings#16` | PC-002 |
| 106 | /family/settings | Privacy Policy, What we keep about your family and why | button | coming-soon | coming-soon | n-a | yes (Tab reaches) | Opens /privacy: "Coming soon" (the only privacy control a parent has) · `exercise-1440.jsonl #/family/settings#17` | RT-003, PC-005 |
| 107 | /inbox | Mark all read | button | works | works | yes | yes (Tab reaches) | POST /inbox/read-all/ → API unread 0, bell badge gone (j9); failure → "Failed to fetch" · `exercise-1440.jsonl #/inbox#12` |  |
| 108 | /inbox | Unread: A message from Sarah N. (O-Level Mathematics). AUDIT TEST fami ×4 | button | misleading | misleading | yes | yes (Tab reaches) | Marks read (verified 42) but opens Home: the teacher's note can't be answered and isn't in Messages · `exercise-1440.jsonl #/inbox#13` | PC-010 |
| 109 | /inbox | Unread: Sarah N. wrote about Mary N.: Mary’s weekly progress. AUDIT TE | button | works | works | yes | yes (Tab reaches) | Marks read (verified 40) and opens that conversation · `exercise-1440.jsonl #/inbox#15` |  |
| 110 | /inbox | Unread: Sarah N. wrote about Grace N.: AUDIT TEST message (J6). AUDIT  ×4 | button | works | works | yes | yes (Tab reaches) | Marks read (verified 40) and opens that conversation · `exercise-1440.jsonl #/inbox#16` |  |
| 111 | /inbox | Unread: Payment received · RCT-000003. UGX 170,000 by MTN Mobile Money | button | works | works | yes | yes (Tab reaches) | Marks read and opens /fees, which shows no payments or receipts and doesn't say which child the payment was for · `exercise-1440.jsonl #/inbox#18` | LC-022 |
| 112 | /inbox | Unread: Payment received · RCT-000002. UGX 400,000 by bank transfer. T | button | works | works | yes | yes (Tab reaches) | Marks read and opens /fees, which shows no payments or receipts and doesn't say which child the payment was for · `exercise-1440.jsonl #/inbox#19` | LC-022 |
| 113 | /inbox | Unread: Payment received · RCT-000001. UGX 570,000 by bank transfer. T | button | works | works | yes | yes (Tab reaches) | Marks read and opens /fees, which shows no payments or receipts and doesn't say which child the payment was for · `exercise-1440.jsonl #/inbox#20` | LC-022 |
| 114 | /inbox | Unread: New invoice INV-000004. UGX 570,000 for school fees. | button | works | works | yes | yes (Tab reaches) | Marks read and opens /fees, which shows no payments or receipts and doesn't say which child the payment was for · `exercise-1440.jsonl #/inbox#21` | LC-022 |
| 115 | /inbox | Unread: New invoice INV-000003. UGX 570,000 for school fees. | button | works | works | yes | yes (Tab reaches) | Marks read and opens /fees, which shows no payments or receipts and doesn't say which child the payment was for · `exercise-1440.jsonl #/inbox#22` | LC-022 |
| 116 | /inbox | Unread: New invoice INV-000002. UGX 570,000 for school fees. | button | works | works | yes | yes (Tab reaches) | Marks read and opens /fees, which shows no payments or receipts and doesn't say which child the payment was for · `exercise-1440.jsonl #/inbox#23` | LC-022 |
| 117 | /inbox | Unread: New invoice INV-000001. UGX 570,000 for school fees. | button | works | works | yes | yes (Tab reaches) | Marks read and opens /fees, which shows no payments or receipts and doesn't say which child the payment was for · `exercise-1440.jsonl #/inbox#24` | LC-022 |
| 118 | /more | Library | button | works | works | n-a | not tested | Opens the page · `exercise-1440.jsonl #/more#11` |  |
| 119 | /more | Attendance | button | works | works | n-a | not tested | Opens the page · `exercise-1440.jsonl #/more#12` |  |
| 120 | /more | Settings | button | works | works | n-a | not tested | Opens the page · `exercise-1440.jsonl #/more#13` |  |
| 121 | /network | Grace Namukasa, Parent. Switch role | button | works | — (not on phone) | n-a | yes (Tab reaches) | Opens "Switch Role": Learner, Parent, Teacher, School, Institution; choosing one only relabels her · `exercise-1440.jsonl #/network#0` | PC-007 |
| 122 | /network | Home Feed | link | works | — (not on phone) | n-a | no (Enter ignored) | Already selected · `exercise-1440.jsonl #/network#1` |  |
| 123 | /network | Discover | link | misleading | — (not on phone) | n-a | no (Enter ignored) | Opens /learn/schools: "This page isn't part of your account" for a parent · `exercise-1440.jsonl #/network#2` | RT-018 |
| 124 | /network | Events | link | misleading | — (not on phone) | n-a | no (Enter ignored) | Opens /learn/live (Classes), not school events · `exercise-1440.jsonl #/network#3` | RT-018 |
| 125 | /network | Opportunities | link | misleading | — (not on phone) | n-a | no (Enter ignored) | Opens /learn/schools: "This page isn't part of your account" for a parent · `exercise-1440.jsonl #/network#4` | RT-018 |
| 126 | /network | Learning Hub | link | misleading | — (not on phone) | n-a | no (Enter ignored) | Opens the learners' space, presenting the parent as "Grace N. · S3" with "My Class – S3", "Ask a Question" · `exercise-1440.jsonl #/network#5` | PC-007, RT-004 |
| 127 | /network | Communities | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens a learner page: "not part of your account" over "Coming soon" · `exercise-1440.jsonl #/network#6` | RT-008 |
| 128 | /network | Messages, 3 new | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens /messages (desktop count follows the client rule: 3, then 1 after replies) · `exercise-1440.jsonl #/network#7` |  |
| 129 | /network | Kampala Hill School | link | misleading | — (not on phone) | n-a | no (Enter ignored) | Opens /learn/schools: "This page isn't part of your account" for a parent · `exercise-1440.jsonl #/network#8` | RT-018 |
| 130 | /network | My Classes | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens a learner page: "not part of your account" over "Coming soon" · `exercise-1440.jsonl #/network#9` | RT-008 |
| 131 | /network | My Groups | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens a learner page: "not part of your account" over "Coming soon" · `exercise-1440.jsonl #/network#10` | RT-008 |
| 132 | /network | Saved | link | dead | — (not on phone) | n-a | no (Enter ignored) | Does nothing · `exercise-1440.jsonl #/network#11` | LC-014 |
| 133 | /network | Search for schools, institutions, people, content, or opportunities... | search | dead | — (not on phone) | n-a | yes (Tab reaches) | Typing + Enter does nothing · `exercise-1440.jsonl #/network#12` | LC-007 |
| 134 | (every page: shell/footer) | Notifications | button | works | works | n-a | yes (Tab reaches) | Opens /inbox; badge "9+" for 12 unread, updates to 11/10 as notes are read and disappears after Mark all read (j9) · `exercise-1440.jsonl #/network#13` |  |
| 135 | /network | Messages | button | works | — (not on phone) | n-a | yes (Tab reaches) | Opens /messages (desktop count follows the client rule: 3, then 1 after replies) · `exercise-1440.jsonl #/network#14` |  |
| 136 | /network | Create | button | misleading | — (not on phone) | no | yes (Tab reaches) | Opens "Create a post"; Post makes no call and toasts "Parents follow schools, events and updates here. Posting is for learners, teachers and schools." (API also refuses: 403) · `exercise-1440.jsonl #/network#15` | PC-008 |
| 137 | /network | For Learners: Learn • Compete • Grow | button | dead | dead | n-a | yes (Tab reaches) | Audience cards: nothing happens · `exercise-1440.jsonl #/network#16` | RT-018 |
| 138 | /network | For Parents: Support • Engage • Guide | button | dead | dead | n-a | yes (Tab reaches) | Audience cards: nothing happens · `exercise-1440.jsonl #/network#17` | RT-018 |
| 139 | /network | For Teachers: Teach • Share • Inspire | button | dead | dead | n-a | yes (Tab reaches) | Audience cards: nothing happens · `exercise-1440.jsonl #/network#18` | RT-018 |
| 140 | /network | For Schools: Showcase • Enrol • Connect | button | dead | dead | n-a | yes (Tab reaches) | Audience cards: nothing happens · `exercise-1440.jsonl #/network#19` | RT-018 |
| 141 | /network | For Institutions: Recruit • Partner • Innovate | button | dead | dead | n-a | yes (Tab reaches) | Audience cards: nothing happens · `exercise-1440.jsonl #/network#20` | RT-018 |
| 142 | /network | Share a learning moment, achievement, event, or opportunity... | button | misleading | misleading | no | yes (Tab reaches) | Opens "Create a post"; Post makes no call and toasts "Parents follow schools, events and updates here. Posting is for learners, teachers and schools." (API also refuses: 403) · `exercise-1440.jsonl #/network#21` | PC-008 |
| 143 | /network | Add image | button | misleading | — (not on phone) | n-a | yes (Tab reaches) | All four media tools open the same text composer, which then refuses a parent · `exercise-1440.jsonl #/network#22` | PC-008 |
| 144 | /network | Add play | button | misleading | — (not on phone) | n-a | yes (Tab reaches) | All four media tools open the same text composer, which then refuses a parent · `exercise-1440.jsonl #/network#23` | PC-008 |
| 145 | /network | Add calendar | button | misleading | — (not on phone) | n-a | yes (Tab reaches) | All four media tools open the same text composer, which then refuses a parent · `exercise-1440.jsonl #/network#24` | PC-008 |
| 146 | /network | Add chart | button | misleading | — (not on phone) | n-a | yes (Tab reaches) | All four media tools open the same text composer, which then refuses a parent · `exercise-1440.jsonl #/network#25` | PC-008 |
| 147 | /network | Post | button | misleading | misleading | no | yes (Tab reaches) | Opens "Create a post"; Post makes no call and toasts "Parents follow schools, events and updates here. Posting is for learners, teachers and schools." (API also refuses: 403) · `exercise-1440.jsonl #/network#26` | PC-008 |
| 148 | /network | All | tab | works | works | n-a | Enter yes, Space no | Already selected · `exercise-1440.jsonl #/network#27` |  |
| 149 | /network | Following | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed (Following = the followed schools' posts) · `exercise-1440.jsonl #/network#28` |  |
| 150 | /network | Schools | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed (Following = the followed schools' posts) · `exercise-1440.jsonl #/network#29` |  |
| 151 | /network | Institutions | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed (Following = the followed schools' posts) · `exercise-1440.jsonl #/network#30` |  |
| 152 | /network | Learning | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed (Following = the followed schools' posts) · `exercise-1440.jsonl #/network#31` |  |
| 153 | /network | Events | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed (Following = the followed schools' posts) · `exercise-1440.jsonl #/network#32` |  |
| 154 | /network | Opportunities | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed (Following = the followed schools' posts) · `exercise-1440.jsonl #/network#33` |  |
| 155 | /network | Follow ×10 | button | works | works | yes | yes (Tab reaches) | PUT/DELETE schools/{id}/follow (verified school 1; every Kampala Hill post flips together; kept on reload) · `exercise-1440.jsonl #/network#34` |  |
| 156 | /network | More for this post by Kampala Hill School ×6 | button | works | works | yes | yes (Tab reaches) | Report sheet; a reason → POST report 204 (verified post 11, which leaves the parent's feed); no toast · `exercise-1440.jsonl #/network#35` |  |
| 157 | /network | Liked ×4 | button | works | works | yes | yes (Tab reaches) | PUT/DELETE reactions/like (verified post 8: liked, kept on reload, unliked); failure reverts with "Failed to fetch" · `exercise-1440.jsonl #/network#36` | LC-010 |
| 158 | /network | Comment ×12 | button | works | works | yes | yes (Tab reaches) | Opens "Add a comment"; Send → 201, PUBLISHED at once (comment 3 on post 8), no confirmation; the learner's API returns it; no screen shows comments · `exercise-1440.jsonl #/network#37` | PC-006, LC-015 |
| 159 | /network | Share ×12 | button | not-verifiable | not-verifiable | n-a | yes (Tab reaches) | Browser share sheet; nothing observable in automated Chrome · `exercise-1440.jsonl #/network#38` |  |
| 160 | /network | Save ×12 | button | works-no-persist | works-no-persist | yes | yes (Tab reaches) | PUT reactions/save (verified post 12, kept on reload), but no screen lists saved posts · `exercise-1440.jsonl #/network#39` | LC-014 |
| 161 | /network | Following | button | works | works | yes | yes (Tab reaches) | PUT/DELETE schools/{id}/follow (verified school 1; every Kampala Hill post flips together; kept on reload) · `exercise-1440.jsonl #/network#40` |  |
| 162 | /network | More for this post by Riverside High School | button | works | works | yes | yes (Tab reaches) | Report sheet; a reason → POST report 204 (verified post 11, which leaves the parent's feed); no toast · `exercise-1440.jsonl #/network#41` |  |
| 163 | /network | Like ×8 | button | works | works | yes | yes (Tab reaches) | PUT/DELETE reactions/like (verified post 8: liked, kept on reload, unliked); failure reverts with "Failed to fetch" · `exercise-1440.jsonl #/network#48` | LC-010 |
| 164 | /network | Apply Now | button | misleading | misleading | n-a | yes (Tab reaches) | Teaching-vacancy "Apply Now" shown to a parent; opens Messages · `exercise-1440.jsonl #/network#54` | LC-013 |
| 165 | /network | More for this post by Lakeview International School | button | works | works | yes | yes (Tab reaches) | Report sheet; a reason → POST report 204 (verified post 11, which leaves the parent's feed); no toast · `exercise-1440.jsonl #/network#60` |  |
| 166 | /network | More for this post by Greenhill Academy | button | works | works | yes | yes (Tab reaches) | Report sheet; a reason → POST report 204 (verified post 11, which leaves the parent's feed); no toast · `exercise-1440.jsonl #/network#66` |  |
| 167 | /network | Explore Stories | button | dead | dead | n-a | yes (Tab reaches) | Nothing happens · `exercise-1440.jsonl #/network#71` | RT-018 |
| 168 | /network | See all: Upcoming Events | link | misleading | misleading | n-a | no (Enter ignored) | Opens /learn/schools: "This page isn't part of your account" for a parent · `exercise-1440.jsonl #/network#72` | RT-018 |
| 169 | /network | Add Open Day to your calendar | button | misleading | misleading | no | yes (Tab reaches) | Relabels to "Open Day is in your calendar" with no API call; nothing is saved (x-roleswitch.jsonl) · `exercise-1440.jsonl #/network#73` | LC-002 |
| 170 | /network | Add Inter-School Science Fair to your calendar | button | misleading | misleading | no | yes (Tab reaches) | Relabels to "Open Day is in your calendar" with no API call; nothing is saved (x-roleswitch.jsonl) · `exercise-1440.jsonl #/network#74` | LC-002 |
| 171 | /network | See all: Trending in Education | link | misleading | misleading | n-a | no (Enter ignored) | Opens /learn/schools: "This page isn't part of your account" for a parent · `exercise-1440.jsonl #/network#75` | RT-018 |
| 172 | /network | #STEMEducation, 3 posts | link | dead | dead | n-a | no (Enter ignored) | Hashtags do nothing · `exercise-1440.jsonl #/network#76` | RT-018 |
| 173 | /network | #SchoolInnovation, 1 post | link | dead | dead | n-a | no (Enter ignored) | Hashtags do nothing · `exercise-1440.jsonl #/network#77` | RT-018 |
| 174 | /network | #LearnerLeadership, 1 post | link | dead | dead | n-a | no (Enter ignored) | Hashtags do nothing · `exercise-1440.jsonl #/network#78` | RT-018 |
| 175 | /network | #UniversityPathways, 1 post | link | dead | dead | n-a | no (Enter ignored) | Hashtags do nothing · `exercise-1440.jsonl #/network#79` | RT-018 |
| 176 | Account menu (Parent Mode / Switch mode) | Close ×4 | button | works | works | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 177 | Account menu (Parent Mode / Switch mode) | Parent Mode | radio | works | works | n-a | not tested | Current mode (closes the sheet) · `exercise2-1440.jsonl` |  |
| 178 | Account menu (Parent Mode / Switch mode) | Add Another Account | button | dead | dead | n-a | not tested | Only closes the sheet · `exercise2-1440.jsonl` | LC-019 |
| 179 | /network › Create | Close | button | works | — (not on phone) | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 180 | /network › Create | Create a post | textarea | misleading | — (not on phone) | no | not tested | Text box for a post a parent may not make (refused only on Post) · `exercise2-1440.jsonl` | PC-008 |
| 181 | /network › Create | Cancel | button | works | — (not on phone) | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 182 | /network › Share a learning moment | Close | button | works | works | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 183 | /network › Share a learning moment | Create a post | textarea | misleading | misleading | no | not tested | Text box for a post a parent may not make (refused only on Post) · `exercise2-1440.jsonl` | PC-008 |
| 184 | /network › Share a learning moment | Cancel | button | works | works | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 185 | /network › More for this post by Kampala Hill School | Close | button | works | works | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 186 | /network › More for this post by Kampala Hill School | Unkind or bullying | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified post 11 → 204, post leaves the feed); failure "Failed to fetch", sheet stays · `exercise2-1440.jsonl` |  |
| 187 | /network › More for this post by Kampala Hill School | Not safe or not appropriate | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified post 11 → 204, post leaves the feed); failure "Failed to fetch", sheet stays · `exercise2-1440.jsonl` |  |
| 188 | /network › More for this post by Kampala Hill School | Shares personal details | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified post 11 → 204, post leaves the feed); failure "Failed to fetch", sheet stays · `exercise2-1440.jsonl` |  |
| 189 | /network › More for this post by Kampala Hill School | Spam or not about learning | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified post 11 → 204, post leaves the feed); failure "Failed to fetch", sheet stays · `exercise2-1440.jsonl` |  |
| 190 | /network › Comment | Close | button | works | works | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 191 | /network › Comment | Add a comment | textarea | works | works | yes | not tested | Text box in the sheet · `exercise2-1440.jsonl` |  |
| 192 | /network › Comment | Cancel | button | works | works | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 193 | /network › Comment | Send | button | disabled-ok | disabled-ok | yes | not tested | Disabled until text is typed; real comment verified (PC-006) · `exercise2-1440.jsonl` | PC-006 |
| 194 | /network › Switch role | Switch to Learner | button | misleading | — (not on phone) | n-a | not tested | Network header role menu: only relabels the parent ("Grace Namukasa, Teacher"); no role, data or page changes · `exercise2-1440.jsonl` | PC-007 |
| 195 | /network › Switch role | Switch to Parent | button | misleading | — (not on phone) | n-a | not tested | Network header role menu: only relabels the parent ("Grace Namukasa, Teacher"); no role, data or page changes · `exercise2-1440.jsonl` | PC-007 |
| 196 | /network › Switch role | Switch to Teacher | button | misleading | — (not on phone) | n-a | not tested | Network header role menu: only relabels the parent ("Grace Namukasa, Teacher"); no role, data or page changes · `exercise2-1440.jsonl` | PC-007 |
| 197 | /network › Switch role | Switch to School | button | misleading | — (not on phone) | n-a | not tested | Network header role menu: only relabels the parent ("Grace Namukasa, Teacher"); no role, data or page changes · `exercise2-1440.jsonl` | PC-007 |
| 198 | /network › Switch role | Switch to Institution | button | misleading | — (not on phone) | n-a | not tested | Network header role menu: only relabels the parent ("Grace Namukasa, Teacher"); no role, data or page changes · `exercise2-1440.jsonl` | PC-007 |
| 199 | /fees › Pay INV-000004 | ✓ MTN Mobile Money | button | works | works | n-a | not tested | Method choice (already selected); shown by a tick in the label only · `exercise2-1440.jsonl` |  |
| 200 | /fees › Pay INV-000004 | Airtel Money | button | works | works | n-a | not tested | Method choice; tick moves · `exercise2-1440.jsonl` |  |
| 201 | /fees › Pay INV-000004 | Mobile money number | input:tel | works | works | n-a | not tested | Phone field; empty → API 400 "Enter the mobile money number, for example +256772000111." (no record) · `exercise2-1440.jsonl` |  |
| 202 | /fees › Pay INV-000004 | Amount (UGX) | input:text | works | works | n-a | not tested | Pre-filled "570000" (raw, no separators); 0 / 600000 / abc / 1,000.50 / -5 → "Enter an amount up to UGX 570,000." · `exercise2-1440.jsonl` | PC-013 |
| 203 | /fees › Pay INV-000004 | Send payment prompt | button | works | works | no | not tested | POST /finance/payments/checkout/ (never let through to a real payment); double-submit → TWO POSTs, two idempotency keys; aborted → "Failed to fetch", input kept; faked 202 → "Approve the payment prompt…", then "Paid UGX 1,000. Receipt …" · `exercise2-1440.jsonl` | PC-001 |
| 204 | /fees › Pay INV-000004 | Cancel | button | works | works | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 205 | /messages › Unread | Unread | tab | works-no-persist | — (not on phone) | no | not tested | Unread folder; memory only · `exercise2-1440.jsonl` | TC-011 |
| 206 | /messages › Unread | Science lab preparation. Mr. Mugisha: Remember to review Chapter 4 bef | button | works | — (not on phone) | n-a | not tested | Opens the conversation in the pane (it stays listed under Unread for this visit by design) · `exercise2-1440.jsonl` | TC-011 |
| 207 | (every page: shell/footer) | Family | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Sidebar (desktop) / tab bar (phone) navigates; "Lessons" opens a page titled "Classes" · `exercise-390.jsonl #/#40` |  |
| 208 | (every page: shell/footer) | Messages | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Sidebar (desktop) / tab bar (phone) navigates; "Lessons" opens a page titled "Classes" · `exercise-390.jsonl #/#41` |  |
| 209 | (every page: shell/footer) | Fees | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Sidebar (desktop) / tab bar (phone) navigates; "Lessons" opens a page titled "Classes" · `exercise-390.jsonl #/#42` |  |
| 210 | (every page: shell/footer) | Lessons | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Sidebar (desktop) / tab bar (phone) navigates; "Lessons" opens a page titled "Classes" · `exercise-390.jsonl #/#43` |  |
| 211 | (every page: shell/footer) | More | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Phone: opens the More sheet (Library, Attendance, Settings) · `exercise-390.jsonl #/#44` |  |
| 212 | /messages/1 | Send | button | — (not on desktop) | disabled-ok | yes | yes (Tab reaches) | Disabled until text is typed; sends (verified) · `exercise-390.jsonl #/messages/1#3` |  |
| 213 | /messages/2 | Send | button | — (not on desktop) | disabled-ok | yes | not tested | Disabled until text is typed; sends (verified) · `exercise-390.jsonl #/messages/2#3` |  |
| 214 | /messages/3 | Send | button | — (not on desktop) | disabled-ok | yes | not tested | Disabled until text is typed; sends (verified) · `exercise-390.jsonl #/messages/3#3` |  |
| 215 | /messages/new | Send | button | — (not on desktop) | disabled-ok | yes | yes (Tab reaches) | Disabled until text is typed; sends (verified) · `exercise-390.jsonl #/messages/new#15` |  |
| 216 | /network | Switch mode | button | — (not on desktop) | works | n-a | yes (Tab reaches) | Opens "Switch Your Role & School" (Parent Mode, Add Another Account, Sign out on desktop) · `exercise-390.jsonl #/network#1` |  |
| 217 | /network | Home | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Phone network tab bar: Home · `exercise-390.jsonl #/network#62` | RT-012 |
| 218 | /network | Academics | tab | — (not on desktop) | coming-soon | n-a | Enter yes, Space no | Phone network tab bar: /family/academics "Coming soon" · `exercise-390.jsonl #/network#63` | PC-004, RT-012 |
| 219 | /network | Messages, 3 unread | tab | — (not on desktop) | misleading | n-a | Enter yes, Space no | Phone network tab bar: badge "3" is hard-coded; real unread was 1 · `exercise-390.jsonl #/network#64` | PC-004 |
| 220 | /network | Calendar | tab | — (not on desktop) | misleading | n-a | Enter yes, Space no | Phone network tab bar: "Calendar" opens Attendance · `exercise-390.jsonl #/network#65` | PC-004, RT-012 |
| 221 | / › More | Close menu | button | — (not on desktop) | works | n-a | not tested | Closes the More sheet · `exercise2-390.jsonl` |  |
| 222 | /network › More | Parent Mode. Switch mode | button | — (not on desktop) | works | n-a | not tested | Phone network More sheet: opens the account sheet · `exercise2-390.jsonl` |  |
| 223 | /learn/live (simulated 09:05, page clock moved) | Join <live class> | button | works | works | n-a | not tested | At class time the PARENT gets "Live Now · Join Class", opening the children's meeting link (meet.google.com/…); page doesn't say which child · `j7-live-library.jsonl` | PC-012 |
| 224 | /messages › desktop pane | Type a message… | input | works | — (not on phone) | yes | not tested | Reply in the open pane (thread 1, message 8) · `j5-messages.jsonl` |  |
| 225 | /report/[id] | open /report/5, /report/6 (own children's DRAFTS), /report/3, /999 | page | works | works | n-a | not tested | "Report card not found · Not found." (API 404) — drafts stay hidden from the family · `j1-3-read.jsonl` |  |
| 226 | /report/[id] | open /report/abc | page | broken | broken | n-a | not tested | Empty page: no heading, no message, no way on · `j1-3-read.jsonl` | RT-014 |

### 2.3 "Coming soon" pages a parent meets, and where the links come from

| Route | What the parent sees | Linked from (found in 286 non-network + 104 network clicks, and in the code) |
|---|---|---|
| `/claim-child` | "Claim your child · Coming soon" (`inv-claim-child-parent-*.jpg`; React #418 on load, RT-015) | Home "Add Child via QR Code or Claim Code", Settings "Add Child via QR Code or Claim Code" and "Link a child" (6 clicks, both widths) (PC-002) |
| `/family/academics` | "Academics · Coming soon" | The phone `/network` tab bar "Academics" (`PortalFrame.tsx:391`); in the design frame also the sidebar (`PortalFrame.tsx:211`) (PC-004, PC-011) |
| `/family/approvals` | "Approvals · Coming soon" | No link in the real build: the menu item is `preview` (`lib/navigation.ts:152`) and hidden. By URL only |
| `/checkout` | "Checkout · Coming soon" | No link from any parent page (0 clicks). Code: the public tutor booking card (`features/public/teacher/BookingCard.tsx:100`) and live-event booking (`features/public/live/LiveBooking.tsx:35`) |
| `/plans` | "Pricing · Coming soon" for the parent only (learners and teachers get a plans page) | No link from any parent page (0 clicks). Code: the trial strip and ad banner (`TrialStrip.tsx:21`, `AdBanner.tsx:27`), which a parent never sees; `/api/v1/access/` answers 400 "payer is learner, teacher or school" for a parent |
| `/privacy` | "Coming soon" (RT-003) | Settings "Privacy Policy · What we keep about your family and why", footer "Privacy Policy" and "Cookie Settings" |

## 3. Journey results

Every write was made through the product's screens as PARENT unless marked "API". All are logged in `EV/writes.jsonl`. "API" in the results means I read it back with `$K/api.sh ROLE GET …`. Before/after snapshots: `EV/api-before/`, `EV/api-after/`.

### Journey 1: Home figures against the API · **PASS on the figures, FAIL on the child switcher** (PC-003, PC-011)
Evidence: `EV/j1-3-read.jsonl`, `EV/j1-home-*.jpg`, `EV/j1-home-switched-*.jpg`, `EV/api-before/*.txt`.

| Figure on Home | Shown | Recomputed from the API | Result |
|---|---|---|---|
| Children | 4 | `/auth/me/` `children`: Daniel, Grace N., Mary N., Samuel N. | PASS |
| Fees to pay | UGX 1,140,000 | `/finance/invoices/`: INV-000004 balance 570,000 + INV-000003 balance 570,000; INV-000001/2 paid (0) | PASS (recomputed) |
| Latest results | Daniel · Quadratic Equations 37.5/100 + the teacher's comment; Daniel · Science Lab Report 100/100; Mary · Algebra Worksheet 92/100 "Excellent factorization steps!" | `/grading/records/`: grades 3, 2, 1, same scores and feedback (37.5 is Agent 3's mark) | PASS |
| Attendance, Daniel | "Last: Late on 2026-11-08 · 0 absent, 1 late", 100% | `/attendance/daily/`: 7 records, 6 present + 1 late (55, teacher's "Late"); rate (6+1)/7 = 100% (late counts as in school) | PASS (recomputed) |
| Attendance, Samuel | "Last: Present on 2026-11-08 · 0 absent, 1 late", 100% | 2 records: present 8 Nov, late 26 Oct | PASS |
| Attendance, Grace N. / Mary N. | 100%, 0 absent, 0 late | 2 present each | PASS |
| Report cards | Daniel · Term 3 2026 · Average 89% · A; Mary · Term 3 2026 · Average 86% · A | Report 2: O-Level Mathematics 18+74 = 92, Primary 1A 17+69 = 86, mean 89 ✓; report 1: 17+69 = 86 ✓. Drafts 5 and 6 (Grace N., Samuel) not listed (correct) | PASS (recomputed) |
| Upcoming (work due, classes) | **Nothing on Home** | The API gives the parent 5 assignments (due 9, 10, 12 and 20 Nov) and 10 live sessions | **FAIL**: the parent sees no upcoming work anywhere (PC-011) |
| "Active child profile" switcher | Choosing Mary N. changes the row below to "Mary N. · Mother · Active student profile" | Nothing else on the page changes; reload returns to Daniel; no `aria-selected` | **FAIL** (PC-003) |

### Journey 2: attendance (`/family/attendance`) · **PASS, with a time-zone defect** (PC-009)
Evidence: `EV/j1-3-read.jsonl`, `EV/j2-attendance-*-{1440,390}.jpg`, `EV/j2-attendance-newyork-1440.jpg`.

| Step | Result |
|---|---|
| The teacher's "Late" (Agent 3, record 55) | PASS: Daniel "Sunday, Nov 8 · Late"; Late **1**; Absent 0; In school **100%**; "7 days recorded" (both widths) |
| Other children | PASS: Grace N. 2 days, 0 late; Mary N. 2 days, 0 late; Samuel 2 days, **1 late** (26 Oct); each matches the API exactly |
| Child picker | Works (Enter yes, Space no; no selected state exposed, TC-021) |
| Same parent in New York (`timezoneId: America/New_York`) | **FAIL:** "Saturday, Nov 7 · Late", "Thursday, Nov 5" for 6 Nov, "Sunday, Nov 1" for 2 Nov, "Sunday, Oct 25" for 26 Oct (PC-009). Home's greeting also moves to "SATURDAY, NOVEMBER 7 · Good evening" (correct for New York); the register date does not belong to the viewer's time zone |
| Tell the school about an absence | Not in the real build. The design has "Excuse an absence" (Sick / Offline / Family + note) (`sample-_family_attendance-parent-1440.jpg`); no API exists (PC-011) |

### Journey 3: report cards only for her children · **PASS** (RT-014 for a bad id)
Evidence: `EV/j1-3-read.jsonl`, `EV/j3-report-*-{1440,390}.jpg`, `EV/j3-other-learner-probes.txt`.

| Step | Result |
|---|---|
| Her children's published reports `/report/1` (Mary), `/report/2` (Daniel) | PASS: correct subjects, marks, remarks; read-only for a parent (no remark boxes) |
| Her own children's **drafts** `/report/5` (Grace N.), `/report/6` (Samuel) | PASS: "Report card not found · Not found." (API 404). Drafts stay hidden from the family |
| Ids that don't exist `/report/3`, `/999` (UI and API) | PASS: "Report card not found" / 404 |
| `/report/abc` | Empty page with no heading or message (RT-014) |
| Another family's learner, through the API (student 24 Grace Akol and 26 James Opio, both in Daniel's class 5) | PASS: `/messages/contacts/?student=24` 404, `/finance/students/24/statement/` 404, `/grading/records/?student=24` 403 "You can only see grades for your linked children.", `/attendance/daily/?student=24`, `/grading/reports/?student=24`, `/insights/interventions/?student=24`, `/finance/invoices/?student=24` → 200 **empty**. Control: as INSTITUTION, student 24 has 5 attendance records and INV-000007, so the empty lists are filtering, not missing data |
| Another family's report card in the UI | **Not testable:** none exists in the design data |

### Journey 4: fees (`/fees`) · **FAIL** (PC-001 P1, LC-022, PC-013)
Evidence: `EV/j4-fees.jsonl`, `EV/j4-*.jpg`, `EV/exercise2-*.jsonl`, `EV/api-after/finance_invoices_.txt`.

| Step | Result |
|---|---|
| Balance and invoices | PASS: INV-000004 Samuel 570,000 balance 570,000 Unpaid; INV-000003 Grace N. same; INV-000002 Daniel and INV-000001 Mary Paid, balance 0. Matches `/finance/invoices/` |
| Payment history and receipts | **None on the page**, although the parent is notified of each payment ("Payment received · RCT-000003 · UGX 170,000 by MTN Mobile Money", which also doesn't say which child) and `/finance/students/1/statement/?school=1` returns Daniel's statement (invoice, RCT-000002 400,000, RCT-000003 170,000) (LC-022, same component) |
| "Collected 31% + outstanding 60%" (crawl suspicion) | **Not on the parent's screens.** It's the school's summary: billed 9,980,000, collected 3,060,000 (30.7%), outstanding 5,950,000 (59.6%), so 970,000 (9.7%) is unexplained. For Agent 7 (finance logic) |
| "Pay INV-000004" | Opens a mobile-money panel **below all four invoices** (y 592 vs the invoice at y 200 on desktop) (PC-013) |
| Validation | PASS: amount 0, 600000, "abc", "1,000.50", "-5" → "Enter an amount up to UGX 570,000.", no request; the pre-filled amount is the raw "570000" (PC-013). Empty phone → the API answers 400 "Enter the mobile money number, for example +256772000111." before recording anything |
| Failure (POST aborted) | PASS: "Failed to fetch" (LC-010); phone and amount kept |
| Double-click (desktop) / double tap (phone), POST held 1.5 s then aborted | **FAIL: 2 POSTs leave, with 2 different `Idempotency-Key`s** (desktop `app-mw7b6eod-…`, `app-mw7b6eof-…`; phone the same) (PC-001) |
| Success display (checkout and status answered by the test) | PASS: "Approve the payment prompt on +256700000000. This updates by itself." then, after one poll, "Paid UGX 1,000. Receipt RCT-TEST." |
| Real payment | Not made (brief). Invoices unchanged afterwards |

### Journey 5: messages · **PARTIAL** (TC-011, TC-002, PC-004, RT-016)
Evidence: `EV/j5-messages.jsonl` (`j5-messages-run1-aborted.jsonl` = a first run that stopped on a selector before writing), `EV/j5-*.jpg`, `EV/api-after/thread_*.txt`, `EV/api-after/teacher_inbox.txt`.

| Step | Result |
|---|---|
| Read the teacher's messages | PASS: four threads (Mary's weekly progress; two "AUDIT TEST message (J6)" about Grace N.; Science lab preparation from Mr. Mugisha); the teacher's "AUDIT TEST reply (J6)" is there |
| Unread count | Desktop "Unread, 3" = the three threads whose last message isn't hers, by the client's rule. Opening two → 2 → 1. **Reload → 3 again** (TC-011). There is no unread state in the API |
| Star | Mary's thread starred → it shows under Starred; **reload → Starred empty** (TC-011) |
| Badge against the real count | Desktop network sidebar "Messages, 3 new" (client rule; it fell to 1 after my replies). **Phone network tab bar "Messages, 3 unread" is hard-coded** and stayed 3 when the rule gave 1 (PC-004). Parent menu tab "Messages" has no badge |
| Reply, desktop pane, POST aborted | PASS: "Failed to fetch", text kept |
| Reply, desktop pane, Enter pressed twice | PASS: **one** POST; message 8 in thread 1 (API); the teacher has inbox note 44 |
| Reply on phone (`/messages/4`) | PASS: one POST; message 10; teacher inbox note 46 |
| New conversation: who can a parent write to? | Each child's teachers and the school's leaders: Daniel 7 (Dr. James Mukasa, Mr. Kato, Mr. Okello, Mrs. A. Namaganda, Ms. Achieng, Ms. Nambasa, Sarah N.); Grace N., Mary N., Samuel N. 3 each. The headteacher is pre-chosen. Other learners → 404. No other parent, learner or Maple staff |
| New conversation, double-click with the POST held | **FAIL: 2 POSTs** (TC-002 on the parent's path) |
| New conversation, one real send (Samuel N. → Sarah N.) | PASS: thread 5, lands on `/messages/5`; TEACHER `GET /messages/threads/5/` has it; teacher inbox note 45 |
| Learner sees it | No (by design: conversations are between staff and families) |

### Journey 6: family settings (`/family/settings`) · **FAIL: nothing can be set** (PC-005, PC-002, PC-003)
Evidence: `EV/inv-family_settings-parent-*.jpg`, `EV/sample-_family_settings-parent-1440.jpg`, `EV/x-sample.jsonl`, `app/(app)/family/settings.tsx`.

| Setting | Real build | Stored / enforced |
|---|---|---|
| Linked children | "My Children" switcher (changes one row, PC-003) + "Add Child via QR Code or Claim Code" + "Link a child" → "Coming soon" (PC-002) | Links are read from `GET /family/links/` (4 approved, Kampala Hill). The API has no way for a parent to add or remove one (only staff approve/decline) |
| Notifications (digest, channels) | **Absent** (the design has a Notifications section) | No API |
| Consent / privacy & permissions | **Absent**; "Privacy Policy" → "Coming soon" (RT-003) | No API; nothing about parental consent is stored or enforced |
| Co-guardians ("Parent & Guardian Access") | **Absent** | No API |
| Account (name, phone, password) | **Absent** here and in the account menu (Parent Mode, Add Another Account, Sign out) | No parent-facing API |

### Journey 7: Classes and Library as a parent · **PARTIAL** (PC-012, PC-003)
Evidence: `EV/j7-live-library.jsonl`, `EV/j7-*.jpg`, `EV/api-before/live-sessions_live-session_.txt`, `EV/api-before/wallet_.txt`.

| Step | Result |
|---|---|
| What the parent gets | Menu "Lessons" opens a page titled **"Classes · Join your live classes, see what's coming up, and catch up on replays."** (learner copy). Coming Up (8), Planned Lessons, replays. No class says which child it is for (PC-003) |
| At class time (page clock 09:05) | "Live Now · ● LIVE · Fractions and Decimals · Ms. Achieng · 45 min · **Join Class**"; Join opens the meeting link in a new tab (stopped before loading). The API returns all 10 sessions with `meeting_link` to the parent (PC-012) |
| Replays | "Watch replay" opens the replay link |
| Booking or spending | **No booking, tutor or enrol control for a parent** (the tutor hub is learner-only, `learn/live.tsx:225`). The parent's own wallet is UGX 0 with no entries; no child's wallet is shown or reachable. So no, a parent can't spend from a child's wallet here |
| Library | "Reading set for your children": the same "AUDIT TEST library item (J7)" **4 times** (one per child, `student` 6, 1, 7, 8 in the API), no child's name (PC-003). "Open" opens the link in a new tab. Search covers all levels for a parent ("algebra" → Basic Algebra; LC-008 doesn't apply). No crash on the phone (RT-001 is the learner's view) |

### Journey 8: School Network as a parent · **PARTIAL** (PC-006, PC-007, PC-008, LC-002, LC-014, LC-015)
Evidence: `EV/j8-network.jsonl`, `EV/j8-*.jpg`, `EV/j8-api-probes.txt`, `EV/x-network-spaces.jsonl`, `EV/x-_network_learning-parent-1440.jpg`, `EV/x-roleswitch.jsonl`.

| Step | Result |
|---|---|
| Get there | **No parent page links to the network** (0 of 286 clicks on non-network parent pages, both widths). Opened by URL |
| Composer ("Share a learning moment…", "Create", the four media buttons) | Offered; opens "Create a post"; Post makes **no call** and toasts "Parents follow schools, events and updates here. Posting is for learners, teachers and schools." (PC-008) |
| Post through the API | PASS (refused): scope public, teachers, class 1 → **403** "You can't do that here…" |
| Comment on post 8 (Open Day) | **201, published at once**, no confirmation (LC-015). STUDENT and TEACHER `GET /posts/8/comments/` return it with `author_role: parent`, `status: published` (PC-006) |
| Comment / answer on a class post (post 1) through the API | PASS (refused): 404 "That isn't in your network." |
| Like / unlike | PASS: post 8 liked (API 1 like), **kept on reload**, unliked (0). (A too-broad selector first unliked the seeded like on post 7; restored through the UI, logged) |
| Save | PUT 204; post 12 `saved: true`, kept on reload; the "Saved" link does nothing (LC-014) |
| Follow | PASS: Kampala Hill (school 1) followed; every Kampala Hill post flips to "Following"; kept on reload; the "Following" tab shows the followed schools' posts |
| Report | PASS: post 11 → "Spam…" etc. → 204; the post leaves her feed; no toast (the sheet said "A Maple moderator will look at it. You won't see it again.") |
| "Add Open Day to your calendar" | Relabels to "Open Day is in your calendar" with **no API call** (LC-002) |
| "Apply Now" on a teaching vacancy | Shown to a parent; opens Messages (LC-013) |
| "Learning Hub" | Opens the learners' space as "Grace N. · S3", "My Class – S3 · Kampala Hill School · Taught by Sarah N.", "Ask a Question", "My Badges" (PC-007) |
| Header "Switch Role" | Learner / Parent / Teacher / School / Institution; choosing Teacher relabels her "Grace Namukasa, Teacher" and nothing else (PC-007) |
| Moderation queue | 403 (correct) |

### Journey 9: notifications · **PASS with defects** (PC-010, LC-006)
Evidence: `EV/j9-inbox.jsonl`, `EV/j9-*.jpg`, `EV/api-before/inbox_before_j9.txt`.

| Step | Result |
|---|---|
| Badge against the API | PASS: bell "Notifications, 12 unread" (shown "9+") = API `unread: 12` |
| Open "Sarah N. wrote about Mary N." (note 40) | PASS: opens `/messages/1`; API `read_at` set; bell 11 |
| Open "A message from Sarah N. (O-Level Mathematics)" (note 42) | Marked read (bell 10) but opens **Home**: no thread, no reply (PC-010) |
| Mark all read | PASS: `POST /inbox/read-all/` 204; API unread 0; badge gone; still 0 after reload (desktop and phone) |
| Red dot on the network bell | **Still shown with 0 unread** (LC-006, confirmed for the parent: `j9-c-network-bell-after-1440.jpg`) |

## 4. Defects

Platforms for every defect: **seen** as stated (desktop web 1440 and/or phone web 390). **Not checked** on the installed web app (PWA), the iOS app, the Android app, or 320 / 1024 / 1920 widths. Unless noted, the cause is in shared React Native or API code, so native apps are *likely* affected (unconfirmed). Each fix is data, handler or API code that works the same on all four platforms unless noted.

### PC-001 · P1 · Paying a fee can start two mobile-money charges, and the API can take more than the invoice
- **Portal / route:** Parent (and learner) · `/fees` → "Pay INV-…" → "Send payment prompt".
- **Component:** `mobile/src/lib/finance/queries.ts:152-160` (`useCheckout` makes a **new** `Idempotency-Key` on every call: "One idempotency key per tap"); `features/finance/FeesCards.tsx:59-68, :92` (`pay()` has no in-flight guard; `busy={checkout.isPending}` disables the button only after React re-renders); `api/internal/finance/handler.go:455` (`in.AmountMinor > inv.BalanceMinor`, where the balance ignores pending payments); `api/internal/finance/store.go:354-443` (`Confirm`/`settle` post any confirmed payment without re-checking the balance; `settleStatus` only sets "paid").
- **Platforms:** seen on desktop web (double-click) and phone web (double tap). Native not checked; a double tap or a retap on a slow network calls the same handler.
- **Description:** Two quick presses send two checkout requests with different idempotency keys, so the API records two pending payments and sends two prompts to the payer's phone. Each is checked only against the unpaid balance, so two full-balance prompts both pass, and if the parent approves both (likely when the first seems slow), both settle: UGX 1,140,000 paid against a UGX 570,000 invoice, two receipts, no refund path in the product.
- **Steps:** PARENT → `/fees` → "Pay INV-000004" → number +256700000000, amount 1,000 → double-click "Send payment prompt". (I held each POST 1.5 s and then aborted it, so nothing was charged.)
- **Expected:** one payment request per payment, and the API refusing more than the balance across pending payments.
- **Actual:** 2 POSTs, keys `app-mw7b6eod-qbkbm1pvl13rfkzwg4n7` and `app-mw7b6eof-yo8z45rp1urj2u73haq9` (desktop; phone the same pattern).
- **Evidence:** `EV/j4-fees.jsonl` (steps "double submit…", both widths); code above.
- **Root cause:** client verified (requests observed); API overpayment path code-verified, not executed (no real payment allowed).
- **Impact:** money taken twice from a family; refunds and reconciliation by hand. Severity could be P0 ("money wrong") if the provider prompts are approved; the lead and Agent 7 should decide.
- **Fix:** client: create the idempotency key once when the panel opens (or per amount + invoice), keep it for retries, and guard `pay()` with a ref so a second press is ignored. API: refuse a checkout whose amount exceeds the balance minus pending payments, and in `settle` refuse (or credit) any amount beyond the balance. Test both.
- **Acceptance test:** double-click and double tap send one request; two requests with different keys for the full balance → the second gets 400 "Pay up to the invoice's balance"; a confirmation beyond the balance never makes `paid_minor > total_minor`. On web, iOS and Android.

### PC-002 · P1 · A parent can't link a child: every "add a child" button opens "Coming soon"
- **Portal / route:** Parent · `/` "Add Child via QR Code or Claim Code", `/family/settings` same + "Link a child" → `/claim-child`.
- **Component:** `features/parent/ChildrenCard.tsx:56`, `app/(app)/family/settings.tsx:18`, `app/claim-child.tsx` (renders `PreviewScreen` without sample data); `openapi/maple.yaml:681-719` (family links: list, and approve/decline for admissions staff; **no claim or request endpoint**).
- **Platforms:** seen on desktop and phone web.
- **Description:** The Home card promises "Switch between your children across all Maple-powered schools or claim a profile via QR code"; Settings says "Scan the Parent Claim card from your child's school, or type its 8-character code. The school confirms the link." All three buttons lead to "Claim your child · Coming soon".
- **Steps:** PARENT → `/` → "Add Child via QR Code or Claim Code".
- **Expected:** a code/QR form that creates a pending link the school confirms (the links list already shows pending/declined states).
- **Actual:** "Coming soon" (`inv-claim-child-parent-*.jpg`); 6 of 6 clicks.
- **Evidence:** `EV/exercise-{1440,390}.jsonl` (`/claim-child`, CS), `EV/inv-claim-child-parent-1440.jpg`.
- **Root cause:** verified (no screen, no API).
- **Impact:** a parent whose child isn't already linked by the school can't use the parent portal at all; a parent with a second child at another school can't add them, although the product is built around "children across all Maple-powered schools".
- **Fix:** add `POST /family/links/claim/` (code or QR token → pending link), build the claim form, and show the pending row in "My Children". Or hide the buttons until it exists.
- **Acceptance test:** a parent enters a valid claim code → a pending link appears in My Children and for the school's registrar; approval makes the child appear on Home. On all four platforms.

### PC-003 · P2 · No real child switcher, and mixed-children lists don't say which child
- **Portal / route:** Parent · `/`, `/family/settings` ("Active child profile"); `/learn/library` ("Reading set for your children"); `/learn/live`; `/inbox` payment notes.
- **Component:** `features/parent/ChildrenCard.tsx:13` (`selectedId` is local state used only for the row below it); `features/learner/library/LiveLibrary.tsx:114-125` (renders `a.title` per assigned row; the API row has `student` but no name); `features/learner/live/LiveClasses.tsx` (no child on any row); `api/internal/finance/store.go:425-428` (payment note body without the learner's name).
- **Platforms:** seen on desktop and phone web.
- **Description:** Choosing Mary N. changes "Daniel Okello · Mother · Active student profile" to Mary and nothing else: results, attendance, report cards and fees still list all four; reload returns to Daniel; the tabs expose no selected state. The Library shows "AUDIT TEST library item (J7) · Worksheet · Due in 12 days · Open" four times; Classes shows 8 upcoming classes for four children in two levels without saying whose; "Payment received · RCT-000003 · UGX 170,000" doesn't name the child.
- **Steps:** PARENT → `/` → choose "Mary N." → compare the cards; open `/learn/library`.
- **Expected:** either a real switcher that filters the pages, or every row labelled with the child.
- **Actual:** as above (`j1-home-switched-1440.jpg`, `j7-b-library-1440.jpg`).
- **Evidence:** `EV/j1-3-read.jsonl`, `EV/j1-home-switched-*.jpg`, `EV/j7-b-library-*.jpg`, `EV/api-before/library_assigned_.txt`.
- **Root cause:** verified (code).
- **Impact:** a parent of several children can't tell whose homework, class or payment she is looking at; the "switch" control misleads.
- **Fix:** one family-wide selected child (context + stored per device) that filters Home, Library, Classes, Fees and Attendance, with "All children" as an option; add `student_name` to `/library/assigned/` and payment notes; expose `aria-selected`/`accessibilityState.selected`.
- **Acceptance test:** choosing Mary N. shows only Mary's results, attendance, reports, invoices, reading and classes, survives reload; with "All children" every row names its child. On all four platforms.

### PC-004 · P2 · Phone network tab bar: hard-coded "Messages 3", "Academics" to "Coming soon", "Calendar" to Attendance
- **Portal / route:** Parent · `/network` (phone).
- **Component:** `features/portal/PortalFrame.tsx:388-395` (`PARENT_TABS`: `{ label: 'Messages', href: '/messages', badge: 3 }`, Academics → `/family/academics`, Calendar → `/family/attendance`); rendered at `:453-456`.
- **Platforms:** seen on phone web. Desktop uses a sidebar whose count is computed. Native not checked (same component).
- **Description:** The badge reads "Messages, 3 unread" whatever the real state. After my replies the client's own rule gave 1 unread (only Mr. Mugisha's thread), and the bar still said 3. This is the crawl's "badge 3 vs 1 unread". The bar also differs from the parent's real tab bar (Family, Messages, Fees, Lessons, More: RT-012).
- **Steps:** PARENT, phone → `/messages` (note the unread rows) → `/network`.
- **Expected:** the parent's own tab bar, with the computed unread count.
- **Actual:** `j5-g-network-badge-390.jpg`: Home, Academics, Messages **3**, Calendar, More.
- **Evidence:** `EV/j5-messages.jsonl` (step "network badges"), `EV/exercise-390.jsonl` (`/network` #63–65).
- **Root cause:** verified.
- **Impact:** parents are told they have unread messages they don't have; the Academics tab is a dead end.
- **Fix:** use the portal's real phone tabs on network pages (RT-012) and `useUnreadMessages()` for any Messages badge; remove the sample constant.
- **Acceptance test:** with 1 unread conversation the phone network bar shows 1 (or no bar change at all), and every tab opens a real parent page.

### PC-005 · P2 · Family Settings has no settings: no notifications, consent, privacy, co-guardian or account controls
- **Portal / route:** Parent · `/family/settings`.
- **Component:** `app/(app)/family/settings.tsx:10-25` (`LiveFamilySettings`: "Digest and privacy switches wait for the API"); compare the design `features/parent/settings/SettingsParts.tsx` (Notifications, Privacy & permissions, Parent & Guardian Access, Account). `openapi/maple.yaml` has no parent preference, consent or guardian-invite endpoint.
- **Platforms:** seen on desktop and phone web.
- **Description:** The page contains the child switcher, two buttons to "Coming soon" (PC-002) and "Privacy Policy" to "Coming soon" (RT-003). A parent can't choose how she is notified, see or withdraw consent for what is shared about her child, invite or remove another guardian, or change her phone or password. Nothing is stored and nothing is enforced, so there is no safeguarding control a parent can use.
- **Steps:** PARENT → `/family/settings`; compare `http://localhost:8083/family/settings?as=parent`.
- **Expected:** at least: notification preferences, consent and privacy choices (with what each one enforces), co-guardians, account details.
- **Actual:** none (`inv-family_settings-parent-1440.jpg`; design `sample-_family_settings-parent-1440.jpg`).
- **Evidence:** above; `EV/x-sample.jsonl`.
- **Root cause:** verified (no screen, no API).
- **Impact:** for a children's platform, parents have no consent or privacy controls and can't read the privacy policy; families with two guardians can't share access.
- **Fix:** design the consent model first (what is shared with schools, other families, School Network), store it per child, enforce it in the API reads, then build the settings; publish the privacy policy (RT-003).
- **Acceptance test:** a parent changes a consent choice; it persists; an API read it governs changes accordingly (tested per platform).

### PC-006 · P2 · A parent's School Network comment is published at once, unmoderated, and served to learners
- **Portal / route:** Parent · `/network` → "Comment" → "Send"; API `POST /api/v1/network/posts/{id}/comments/`.
- **Component:** `api/internal/netfeed/store.go:246-260` (`Comment`: `status := statusPublished; if isLearner(v) { status = statusPending }`); no client reads comments (`lib/network/feed-queries.ts:96` only posts).
- **Platforms:** API (any client); written from desktop web.
- **Description:** My comment "AUDIT TEST parent comment (PC-J8): will the Open Day be streamed for parents abroad?" on Kampala Hill's Open Day post went live immediately (comment 3, `published`), and STUDENT and TEACHER read it through the API. Learners' comments wait for a moderator; an adult's don't. Parents can comment on any public post, including schools their children don't attend. No screen shows comments, so today the exposure is through the API; the first client that lists comments will show unmoderated adult text to children. The parent gets no confirmation and can't see her comment (LC-015).
- **Steps:** PARENT → `/network` → "Comment" on the Open Day post → type → Send; then `$K/api.sh STUDENT GET /api/v1/network/posts/8/comments/`.
- **Expected:** parent (and any non-staff adult) comments wait for moderation, or parents can't comment, per the safeguarding policy; the author sees "waiting for a moderator".
- **Actual:** 201, published, visible to the learner's API.
- **Evidence:** `EV/j8-network.jsonl` (steps "comment: send", "comment visible to learner?"), `EV/api-after/student_post8_comments.txt`.
- **Root cause:** verified (code + API).
- **Impact:** a safeguarding gap in a space learners use; whether parent accounts can be self-registered (which would make it worse) was not tested.
- **Fix:** moderate every comment from a non-staff account (or forbid parent comments), return `pending` to the author, and add a comments list that shows only published ones. Test the rule in `rules_test.go`.
- **Acceptance test:** a parent's comment is `pending`; STUDENT can't read it until a moderator publishes it; the parent sees "waiting for a moderator".

### PC-007 · P2 · The School Network presents the parent as a learner or a teacher, and no parent page leads there
- **Portal / route:** Parent · `/network` sidebar "Learning Hub" → `/network/learning`; header "Grace Namukasa, Parent. Switch role".
- **Component:** `lib/access/roles.ts` (guards only `/network/school`, RT-004); `features/network/NetworkFrame.tsx:84-101` (role menu: `onPress={() => setCurrent(r.label)}` only relabels); the learning space builds "My Class – S3" from the parent's `/classes/` list.
- **Platforms:** seen on desktop web (the phone network has no sidebar or role menu). Native not checked.
- **Description:** "Learning Hub" opens the learners' space with the header "Grace N. · S3", "A safe learning space for S3 learners…", "My Class – S3 · Kampala Hill School · Taught by Sarah N. · Go to Class", "Ask a Question", "My Badges". "Grace N." is also the name of one of her children. The "Switch Role" menu offers Learner, Parent, Teacher, School and Institution; choosing Teacher changes her label to "Grace Namukasa, Teacher" and nothing else. Separately, no parent page has a link to the network (0 of 286 clicks), as for teachers (TC-025).
- **Steps:** PARENT → `/network` → "Learning Hub"; back → header chip → "Switch to Teacher".
- **Expected:** parents see only the parent feed; no role menu for roles they don't have; a menu entry to reach the network.
- **Actual:** `x-_network_learning-parent-1440.jpg`, `x-roleswitch-teacher-1440.jpg`.
- **Evidence:** `EV/x-network-spaces.jsonl`, `EV/x-roleswitch.jsonl`, `EV/exercise2-1440.jsonl` ("Switch to …").
- **Root cause:** verified (code).
- **Impact:** a parent is shown as an S3 learner in a children's space (the "Ask a Question" there is refused by the API, as a parent can't post), and can relabel herself as a teacher on screen; confusing and, in screenshots, misleading.
- **Fix:** guard `/network/learning` and `/network/teaching` by role (RT-004); show the role menu only for roles in `me.memberships`; add "School Network" to the parent menu if parents are meant to use it.
- **Acceptance test:** as PARENT, `/network/learning` and `/network/teaching` show "not part of your account" (or redirect to `/network`); the header has no role menu; the network is reachable from the parent menu.

### PC-008 · P3 · The parent is offered a post composer that refuses only after she has written
- **Portal / route:** Parent · `/network` ("Share a learning moment…", "Create", the four media buttons, "Post").
- **Component:** `lib/network/live-feed-hook.ts:33, :57-62` (`draftFor` returns nothing for a parent → toast `NO_POST`); the composer is still drawn for the parent (`home.composer`).
- **Platforms:** seen on desktop and phone web.
- **Description:** The parent types a post in "Create a post", presses Post, and only then reads "Parents follow schools, events and updates here. Posting is for learners, teachers and schools." The API also refuses (403), which is correct.
- **Steps:** PARENT → `/network` → "Share a learning moment…" → type → Post.
- **Expected:** no composer or Create button for parents (or a disabled one with the reason).
- **Actual:** `j8-b-composer-post-1440.jpg`.
- **Evidence:** `EV/j8-network.jsonl`, `EV/j8-api-probes.txt`.
- **Root cause:** verified.
- **Impact:** wasted effort; looks broken.
- **Fix:** don't build `composer`/`create` for the parent feed.
- **Acceptance test:** as PARENT the feed has no composer or Create button on any platform.

### PC-009 · P2 · Attendance shows the wrong day for parents outside East Africa
- **Portal / route:** Parent · `/family/attendance` (Recent days); `/` (Attendance card).
- **Component:** `features/parent/LiveAttendance.tsx:42` (`new Date(m.record_date).toLocaleDateString(…)`: a `YYYY-MM-DD` string is read as UTC midnight and shown in local time); `features/learner/AttendanceSection.tsx:46` (prints the raw `record_date`).
- **Platforms:** seen on desktop web with `timezoneId: America/New_York`. Phone web and native: same code; Hermes and browsers both read date-only strings as UTC, so likely the same (not checked).
- **Description:** Every register day shows one day early west of UTC: Sunday 8 Nov "Late" shows as "Saturday, Nov 7 · Late"; Monday 26 Oct shows as "Sunday, Oct 25". Home prints "Last: Late on 2026-11-08".
- **Steps:** open `/family/attendance` as PARENT in a browser set to New York.
- **Expected:** the school day as recorded ("Sunday, Nov 8").
- **Actual:** `j2-attendance-newyork-1440.jpg`.
- **Evidence:** `EV/j1-3-read.jsonl` (step "attendance-new-york").
- **Root cause:** verified.
- **Impact:** diaspora parents (a stated Maple audience) see absences and lateness on the wrong days.
- **Fix:** format the date parts directly (split `YYYY-MM-DD`, or `new Date(y, m-1, d)`), and use the same formatter on Home. Add a unit test with a non-EAT time zone.
- **Acceptance test:** with TZ America/New_York and Asia/Tokyo the 8 Nov record shows "Sunday, Nov 8" on Attendance and Home.

### PC-010 · P2 · A teacher's "Message the family" note can't be answered: it opens Home
- **Portal / route:** Parent · `/inbox` → "A message from Sarah N. (O-Level Mathematics)".
- **Component:** `api/internal/insights/insights.go:180` (`inbox.Note{Kind: "teacher_message", …, Link: "/"}`); no thread is created.
- **Platforms:** seen on desktop and phone web.
- **Description:** "AUDIT TEST family message (J8): Daniel was late today; please help him arrive by 8:00." arrives as a notification only. Opening it marks it read and goes to Home; it isn't in Messages, and there is no way to reply.
- **Steps:** TEACHER sends "Message the family" from `/learners/1`; PARENT → `/inbox` → open the note.
- **Expected:** a conversation (or a link to one) the parent can answer, like the teacher's other messages.
- **Actual:** opens `/` (`j9-inbox.jsonl`, step "opened note 42").
- **Evidence:** `EV/j9-inbox.jsonl`, `EV/exercise-*.jsonl` (`/inbox` #13–14).
- **Root cause:** verified.
- **Impact:** the teacher's intervention reaches the family one-way; the parent can't ask "why?" or say "he was sick" in context.
- **Fix:** have "Message the family" start (or append to) a conversation about the learner and link the note to it.
- **Acceptance test:** the note opens a thread with a reply box; the parent's reply reaches the teacher.

### PC-011 · P2 · A parent can't see what work is due or what each child has coming up
- **Portal / route:** Parent · `/` (no upcoming section), `/family/academics` ("Coming soon"), `/family/attendance` (no "Excuse an absence").
- **Component:** `app/(app)/index.tsx` parent branch (`ChildrenCard`, `ParentResultsSection`, `AttendanceSection`, `ReportsSection` only); `app/(app)/family/academics.tsx` (`PreviewScreen` without sample data).
- **Platforms:** seen on desktop and phone web.
- **Description:** The API gives the parent 5 assignments (Algebra Worksheet due 9 Nov, Science Lab Report 10 Nov, Quadratic Equations 12 Nov, two J1 copies 20 Nov) and the children's classes, but no parent screen lists homework, due dates, missing work or each child's next class. Marks appear only after grading. The design's Academics page (Upcoming Assignments, Grades, Subject Performance) and attendance "Excuse an absence" are "Coming soon" or absent. RT-002 counts the route; this is the parent journey it breaks.
- **Steps:** PARENT → Home; `/family/academics`.
- **Expected:** per child: work due and overdue, recent marks, next classes; a way to tell the school about an absence.
- **Actual:** nothing.
- **Evidence:** `EV/api-before/assessments_assessment_.txt`, `EV/inv-family_academics-parent-*.jpg`, `EV/sample-_family_academics-parent-1440.jpg`.
- **Root cause:** verified.
- **Impact:** the parent portal's headline promise ("Progress, attendance and how to help at home") is half met: she can't help with homework she can't see.
- **Fix:** an "Upcoming" card on Home and the Academics page on the existing assignments/submissions APIs, per child (PC-003).
- **Acceptance test:** each child's due and missing work matches `/assessments/assessment/` and `/assessments/submission/` for that child.

### PC-012 · P2 · At class time the parent gets "Join Class" into the children's live lessons
- **Portal / route:** Parent · `/learn/live` (menu "Lessons").
- **Component:** `features/learner/live/LiveClasses.tsx:45-58` (`LiveNow` → `openLink(s.meeting_link)` for any non-student), `:104` (learner copy); the live-session API returns `meeting_link` for every session of every child's class to the parent (`EV/api-before/live-sessions_live-session_.txt`).
- **Platforms:** seen on desktop and phone web (page clock moved to 09:05). Native not checked.
- **Description:** At 09:05 the parent sees "Live Now · Fractions and Decimals · Ms. Achieng · 45 min · Join Class", which opens the class's meeting. Those classes include other families' children. The page doesn't say which child the class is for, and says "Join your live classes".
- **Steps:** PARENT → `/learn/live` during a class (or move the page clock).
- **Expected:** a decision on whether parents may enter live lessons; if not, no Join and no meeting link in the parent's API response; if yes, the teacher is told a parent is present.
- **Actual:** `j7-a-live-now-1440.jpg`.
- **Evidence:** `EV/j7-live-library.jsonl`.
- **Root cause:** verified (code + API).
- **Impact:** an adult can enter a class of other people's children unannounced; on a children's platform this needs an explicit safeguarding rule.
- **Fix:** for parents, omit `meeting_link` in the API and show a read-only timetable ("Daniel: Fractions and Decimals, 09:00, Ms. Achieng"); change the copy.
- **Acceptance test:** as PARENT the live-session response has no `meeting_link` and the page has no Join button at class time.

### PC-013 · P3 · The pay panel opens away from the invoice, with a raw amount and an unhelpful message
- **Portal / route:** Parent · `/fees` → "Pay INV-000004".
- **Component:** `features/finance/FeesCards.tsx:45` (one `PayPanel` after the whole list), `:54` (`useState(String(invoice.balance_minor))`), `:61-62`.
- **Platforms:** seen on desktop and phone web.
- **Description:** The panel appears under the last (paid) invoice, 392 px below the invoice being paid on desktop; the amount is pre-filled "570000" with no separators; "abc", "1,000.50" and "-5" all get "Enter an amount up to UGX 570,000." (the problem is the format).
- **Steps:** PARENT → `/fees` → "Pay INV-000004" → type "1,000.50" → Send.
- **Expected:** the panel under its invoice, the amount shown "570,000", and "Enter a whole number of shillings" for a bad format.
- **Actual:** `j4-a-pay-panel-1440.jpg`, `j4-fees.jsonl` (panel position, amount steps).
- **Root cause:** verified.
- **Impact:** a parent with several invoices may not notice which one she is paying.
- **Fix:** render the panel inside the chosen invoice's row; format the default; separate messages for format and limit.
- **Acceptance test:** the panel follows its invoice; "1,000.50" → a format message.

### PC-014 · P3 · Report cards list class titles as subjects ("Primary 1A" on an S3 learner's report)
- **Portal / route:** Parent · `/report/2`, `/report/1`.
- **Component:** `app/(app)/report/[id].tsx:64` (`title={s.class_title}`); seed data enrols Daniel (S3) in "Primary 1A" (class 5, P1).
- **Platforms:** seen on desktop and phone web.
- **Description:** Daniel's report lists "O-Level Mathematics" and "Primary 1A"; Mary's lists "Primary 6 Mathematics". "Primary 1A" is a class, not a subject, and for an S3 learner it looks like an error in his report. The arithmetic is right (the 86 is averaged in).
- **Steps:** PARENT → `/report/2`.
- **Expected:** subject names (Mathematics, English…), one row per subject.
- **Actual:** `j3-report-2-1440.jpg`.
- **Root cause:** verified for the label; the P1 enrolment is seed data (probable data issue).
- **Impact:** a parent questions the report card's accuracy.
- **Fix:** label rows with `subject_name` (fall back to the class title only when there is none); fix the seed enrolment.
- **Acceptance test:** each report row names a subject; no primary class on a secondary learner's report.

## 5. Suspected but not confirmed, and smaller observations

- **Parent self-registration.** If anyone can create a parent account without a school-confirmed link, PC-006 (unmoderated comments) and PC-012 (meeting links) get worse. I didn't create an account (not needed for this task); for Agent 7.
- **Library "Open" sometimes does nothing on the first click** (phone, "Open Basic Algebra": no popup in the click pass; the next run opened it). Same as the crawl's note; likely popup timing in the harness.
- **Payment notes and invoices lack the child's name in notifications** ("Payment received · RCT-000003"). Counted under PC-003.
- **The headteacher is pre-selected in "Write to"** on New conversation (first contact). A parent who doesn't notice writes to the headteacher. P3 if confirmed as unintended.
- **Messages header copy for a parent:** "Conversations about your learning, your family, and the school." (learner copy).
- **Two `h1` for a moment** after opening a notification that links to `/` ("Notifications" and "Good morning, Grace" both present in `j9-inbox.jsonl`). Transition artefact; Agent 8's lane.
- **React #418** on `/claim-child` load (inventory errors), as RT-015.
- **Fees 31% + 60%** is the school's summary (journey 4): 970,000 of 9,980,000 billed is neither collected nor outstanding (bursaries or voids?). For Agent 7.

## 6. Writes made (all on `maple_design` through the product, as PARENT; `EV/writes.jsonl`)

| # | What | Record |
|---|---|---|
| 1 | Reply "AUDIT TEST parent reply (PC-J5): thank you, we will practise at home." in thread 1 (desktop pane; Enter twice → one POST) | message 8; teacher inbox note 44 |
| 2 | New conversation "AUDIT TEST parent conversation (PC-J5)" about Samuel N. to Sarah N. | thread 5, message 9; teacher inbox note 45 |
| 3 | Phone reply "AUDIT TEST parent phone reply (PC-J5)." in thread 4 | message 10; teacher inbox note 46 |
| 4 | Comment "AUDIT TEST parent comment (PC-J8): will the Open Day be streamed for parents abroad?" on post 8 | comment 3 (published) |
| 5 | **Mistake, restored:** a too-broad selector removed the parent's seeded like on post 7 (likes 5 → 4); re-liked through the UI (5) | post 7 reaction, net as seeded |
| 6 | Like post 8, reload, unlike | net none |
| 7 | Save post 12 (Lakeview intake) | post 12 save |
| 8 | Follow Kampala Hill School | school 1 follow |
| 9 | Report post 11 (Greenhill science fair) with the first reason | post 11 report (post hidden from the parent) |
| 10 | Opened notification 40 (was unread) | inbox 40 read |
| 11 | Opened notification 42 (was unread) | inbox 42 read |
| 12 | Mark all read (before: 43, 39, 38, 25, 12, 9, 7, 5, 4, 1 unread) | parent inbox, unread 0 |

Refused or held attempts (no write): API posts as parent (public, teachers, class 1 → 403), comment and answer on class post 1 (404), two checkouts with an empty phone (400 before any record), every other checkout POST held and aborted or answered by the test, and every non-GET call in the click passes (aborted). Invoices are unchanged (INV-000003/4 balance 570,000). To rebuild: `npm run db:design` (reseeds `maple_design`), or remove the records above. Scripts: `EV/scripts/` (run from `$K/pc/`): `inventory.mjs`, `exercise.mjs`, `exercise2.mjs`, `keyboard.mjs`, `j1-read.mjs`, `j4-fees.mjs`, `j5-messages.mjs`, `j5b-messages.mjs`, `j7-live-library.mjs`, `j8-network.mjs`, `j8b-likes.mjs`, `j9-inbox.mjs`, `x-network-spaces.mjs`, `x-roleswitch.mjs`, `x-sample.mjs`, `table.py`.
