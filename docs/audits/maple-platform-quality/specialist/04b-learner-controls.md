# 04b · Learner controls (functional QA): does every control a learner can reach work, and is the result saved?

Audit Agent 2 · 8 Nov 2026 · real build `http://localhost:8098` on the design API `http://localhost:8088` (`maple_design`), as STUDENT (Daniel Okello). Branch `app-mock-screens` @ `33cd6fb` plus uncommitted work. I changed no app code, tests, migrations or seed data, and never touched `maple_dev`. I made 30 logged writes through the product as the learner (section 6, `evidence/learner-controls/writes.jsonl`). Evidence for everything below is in `evidence/learner-controls/` (called `EV/` below).

Known findings from Agent 1 (`04a-route-crawl.md`) and the lead's approval are referred to by ID (RT-001 Library phone crash, RT-002 "Coming soon", RT-007 footer, RT-018 wrong/dead network links, V1-001 report-a-concern) and not re-reported.

## Most important things I found

| # | ID | Sev | Finding | Seen on |
|---|---|---|---|---|
| 1 | LC-001 | **P1** | **Fake confirmations on the Schools page.** Exam Centres "Send Inquiry" says *"Inquiry sent to Greenhill Academy. They see only what you sent."* and Teaching Vacancies "Apply" says *"Application started…"*. Neither makes any API call; nothing is sent or saved. | desktop + phone web |
| 2 | LC-003 | **P1** | **A learner cannot buy a plan, and the plan buttons contradict themselves.** "Choose Basic / Pro / Premium" and phone "Pay to Continue" make no API call and say *"…Nothing has been charged. Everything is open again. (Sample payment.)"*; "Request a short extension" says *"We've asked for a short extension…"* and sends nothing. | desktop + phone web |
| 3 | LC-005 | P2 | **The Library never records reading.** Books open as an external PDF in a new tab; no progress call is ever made, so "Continue Reading" and "Completed" (Library and Home) stay at 0 forever. | desktop web (phone: RT-001 crash) |
| 4 | LC-008 | P2 | **Library search and subject filters silently search "Primary 6" only** (hard-coded default) for an S3 learner: searching "algebra" finds 0 results although "Basic Algebra" is on the shelf. | desktop web |
| 5 | LC-004 | P2 | **Keyboard users can't follow any in-app link.** Every `role=link` control (home cards, breadcrumbs, library books, network sidebar, footer) ignores Enter. Tabs ignore Space. Buttons work. | desktop web |
| 6 | LC-021 | P2 | **After asking a question the learner is not shown it is waiting for a moderator** on their learning space: it appears as a normal open question with "Answer Question" and "Be the first to answer". (The feed does show "Waiting for a moderator".) | desktop + phone web |
| 7 | LC-016 | P2 | **On a school's profile, a post's report menu goes to "Report a concern", which is "Coming soon"**, and Comment/Share just open the feed. The working report sheet exists only in the feed. | desktop + phone web |
| 8 | LC-006 | P2 | **The notification bell's red dot is hard-coded.** It stays after every notification is read (API unread = 0) and never shows a count. | desktop web (code: phone and network frames too) |
| 9 | LC-014 | P2 | **Saved posts can't be found again.** "Save" is stored (API `saved=true`) but the "Saved" link does nothing and no screen lists saved items. | desktop + phone web |
| 10 | LC-007 | P2 | **Search is dead everywhere.** The top-bar search opens "Coming soon"; the three School Network search boxes ignore typing and Enter. | desktop + phone web |

What works well: assignment submission (one submission on double-click, text kept on failure), School Network answer / ask / join / helpful / like / follow / report-from-feed (all saved, survive reload and re-navigation, checked through the API), reminders, "Add to Calendar" (Maple schedule), tutor booking (wallet charged exactly once on a double-click thanks to an idempotency key), school search / filters / save, the full 4-step school application (saved and submitted), mark-read / mark-all-read, and sign-out. Failed writes roll the on-page state back and keep typed text.

## 1. Coverage

| Item | Desktop 1440×900 | Phone 390×844 (`isMobile`, touch) |
|---|---|---|
| Learner pages inventoried (real build) | **21** | **21** |
| Interactive elements found (DOM + accessibility roles; all visible) | **901** (33 on `/design-system`) | **644** (27 on `/design-system`) |
| Pointer-only elements with no role | **0** found by the `cursor:pointer` scan | **0** |
| First-level clicks (fresh page load per click; shell/footer controls clicked once, on the first page they appear) | **411** | **291** |
| Menus, sheets, filters and tabs opened (second level) | **36** opened, **195** controls inside clicked | **29** opened, **88** controls inside clicked |
| Distinct controls in the inventory table (identical repeats on a page merged, e.g. 10 × "Like") | **438** | **312** |
| Keyboard: Tab reachability | 15 pages, **764/764** visible controls reached | not applicable |
| Keyboard: activation | 13 controls × Enter and Space, plus 9 link controls Enter vs click | not applicable |
| End-to-end journeys with real writes | 8 (section 3) | persistence re-checked on phone, 2 phone writes, application form run to submit with writes blocked |
| Failure simulation (Playwright `page.route` abort) | every write in the click pass (all non-GET calls aborted), plus targeted: submit, react, report, ask, reminder, booking, application, 5 page loads | every write in the click pass |

Pages: `/`, `/curriculum`, `/fees`, `/inbox`, `/more`, `/plans`, `/learn/assignments`, `/learn/assignments/1`, `/2`, `/3`, `/learn/assignments/1/feedback`, `/learn/library` (phone crash = RT-001), `/learn/library/read` (redirects to a "Coming soon" book page), `/learn/live`, `/learn/schools` (with its 5 tabs, filters, profile panel), `/learn/apply?school=5` (opened from a school's Apply button), `/network`, `/network/learning`, `/network/schools/greenhill`, `/report/2`, `/messages` (the learner has it: an empty inbox with no way to start a conversation), `/design-system`. Plus the top bar (search, bell, avatar/account menu, "More pages"), the trial strip, the phone tab bar and its More drawer, and the footer.

**Method.** For each control: fresh load, click (desktop) or tap (phone), then record the URL, whether the page reloaded, "Coming soon" / "not part of your account" / crash text, sheets opened, toasts (`aria-live`), text added or removed, every API call, popups and console errors (`EV/exercise-{1440,390}.jsonl`, `EV/exercise2-*.jsonl`, screenshots `EV/ex/`, `EV/ex2/`). In this pass every non-GET API call was **aborted**, so it wrote nothing and doubled as the failure test for each write control. Persistence was then tested on purpose in the journeys (real writes, checked through `$K/api.sh STUDENT GET …`, a reload, and navigating away and back). Classifications were reviewed by hand: the script's "nothing happened" was overridden where the control was already selected, or where only the order changed (`lc/table.py` holds every override with its reason).

**Not covered, and why**
- **iOS app, Android app, installed web app (PWA), 320 px and 1024/1920 widths:** not in my task. Every defect says "native not checked".
- **`/design-system`:** an internal component gallery. A learner can open it by URL (not from any learner menu I saw). I didn't exercise its demo buttons. See section 5.
- **Joining a live session:** nothing was live during the run (05:20–05:45 local); the next session started at 09:00. "Join Now" on an enrolled bootcamp only said when the next session is. Not tested.
- **Bootcamp enrolment and a second paid booking:** the brief allows one booking; there is also no enrol control (LC-011).
- **Card numbers / payments:** not entered. No control asked for them.
- **"Share" on posts:** it calls the browser's share sheet. Automated Chrome shows nothing to observe, so I mark it `not-verifiable`.
- **Phone "Sign out" button on the phone home:** not clicked (sign-out was tested once, on desktop, at the end).
- **Teacher-side effects** (does the teacher see my answer, does a moderator see my report?): checked only that the teacher's feed does **not** show my pending posts (correct). Grading my submissions as the teacher was out of scope.

## 2. Results

### 2.1 Classification counts (distinct controls; repeats on a page merged)

| Class | Meaning | Desktop | Phone |
|---|---|---|---|
| works | Right action; saved where it should be | **306** | **227** |
| works-no-persist | Says or shows it worked, but nothing is saved, or it can't be seen again | **12** | **12** |
| dead | Does nothing | **13** | **6** |
| misleading | Does something other than its label says | **33** | **19** |
| coming-soon | Goes to a "Coming soon" page or says so honestly | **58** | **33** |
| disabled-ok | Honestly greyed out until valid (Send buttons) | **4** | **4** |
| broken | Errors or crashes | **3** | **9** |
| not-verifiable | Nothing observable in this environment (filters on an empty inbox, share sheet) | **9** | **2** |
| **Total** | | **438** | **312** |

"coming-soon" is mostly the footer (RT-007) and the School Network side links (RT-002); "broken" on phone is the Library crash reached from 9 different controls (RT-001). Persisted = **yes** was verified through the API for every write type listed in section 3; the same code path serves the repeated controls (e.g. all "Like" buttons).

### 2.2 Control inventory

Columns: page or place (a `›` means "inside the sheet/tab opened by"), control label (`×N` = N identical controls on the page), type (ARIA role), result at each width, whether the effect is saved (verified through the API: yes / no / n-a), keyboard (desktop: `yes` = Tab reaches it and Enter/Space activate it; `no (Enter ignored)` = role=link controls, LC-004; `not tested` = page outside the keyboard sample), what it does with the evidence row, and the defect ID.

| # | Page / place | Control | Type | Desktop 1440 | Phone 390 | Persisted | Keyboard (desktop) | What it does / evidence | Defect |
|---|---|---|---|---|---|---|---|---|---|
| 1 | /learn/assignments/2 | Your answer | textarea | works | works | yes | not tested | Answer box; text kept after a failed submit · `EV/exercise-1440.jsonl #/learn/assignments/2#12` |  |
| 2 | /learn/assignments/2 | Submit Assignment | button | works | works | yes | not tested | POST /assessments/submission/ (verified ids 3, 4); empty → "Write your answer first."; failure → raw "Failed to fetch", text kept; double-click → one POST · `EV/exercise-1440.jsonl #/learn/assignments/2#13` | LC-010 |
| 3 | (every page: shell/footer) | Maple home | link | works | — (not on phone) | n-a | no (Enter ignored) | Goes home (already home in the test) · `EV/exercise-1440.jsonl #/#0` |  |
| 4 | / | Home | tab | works | works | n-a | Enter yes, Space no | Top/bottom tab navigates · `EV/exercise-1440.jsonl #/#1` |  |
| 5 | / | Classes | tab | works | works | n-a | Enter yes, Space no | Top/bottom tab navigates · `EV/exercise-1440.jsonl #/#2` |  |
| 6 | (every page: shell/footer) | Assignments | tab | works | works | n-a | Enter yes, Space no | Top/bottom tab navigates · `EV/exercise-1440.jsonl #/#3` |  |
| 7 | (every page: shell/footer) | Library | tab | works | — (not on phone) | n-a | Enter yes, Space no | Opens /learn/library (crashes on phone, RT-001) · `EV/exercise-1440.jsonl #/#4` | RT-001 |
| 8 | / | Network | tab | works | — (not on phone) | n-a | Enter yes, Space no | Top/bottom tab navigates · `EV/exercise-1440.jsonl #/#5` |  |
| 9 | (every page: shell/footer) | More pages | button | works | — (not on phone) | n-a | yes | Opens a menu with Fees and Curriculum · `EV/exercise-1440.jsonl #/#6` |  |
| 10 | (every page: shell/footer) | Search subjects, lessons, past papers | search | coming-soon | — (not on phone) | n-a | yes | Top-bar search opens /learn/explore ("Coming soon"); typing is not possible · `EV/exercise-1440.jsonl #/#7` | LC-007 |
| 11 | (every page: shell/footer) | Notifications | button | works | works | n-a | yes | Opens /inbox; red dot is hard-coded and never clears · `EV/exercise-1440.jsonl #/#8` | LC-006 |
| 12 | (every page: shell/footer) | Daniel Okello, Learner Mode. Switch mode | button | works | — (not on phone) | n-a | yes | Opens "Switch Your Role & School" (Learner Mode, Add Another Account, Sign out) · `EV/exercise-1440.jsonl #/#9` |  |
| 13 | (every page: shell/footer) | Choose a plan | button | works | works | n-a | yes | Opens /plans · `EV/exercise-1440.jsonl #/#10` |  |
| 14 | / | Continue Learning | button | works | works | n-a | yes | Opens the next assignment (later "See my classes") · `EV/exercise-1440.jsonl #/#11` |  |
| 15 | / | View all → | link | works | works | n-a | no (Enter ignored) | Opens /learn/assignments (mouse); Enter does nothing (role=link) · `EV/exercise-1440.jsonl #/#12` | LC-004 |
| 16 | / | Algebra Worksheet Due tomorrow, 17:00 To do | link | works | works | n-a | no (Enter ignored) | Opens /learn/assignments/2 · `EV/exercise-1440.jsonl #/#13` |  |
| 17 | / | Science Lab Report Due Tue 10 Nov To do | link | works | works | n-a | no (Enter ignored) | Opens /learn/assignments/3 · `EV/exercise-1440.jsonl #/#14` |  |
| 18 | / | Quadratic Equations – Problem Set 2 Submitted | link | works | works | n-a | no (Enter ignored) | Opens /learn/assignments/1 · `EV/exercise-1440.jsonl #/#15` |  |
| 19 | / | Library → | link | works | broken | n-a | no (Enter ignored) | Opens /learn/library (crashes on phone, RT-001) · `EV/exercise-1440.jsonl #/#16` | RT-001 |
| 20 | / | Classes → | link | works | works | n-a | no (Enter ignored) | Opens /learn/live · `EV/exercise-1440.jsonl #/#17` |  |
| 21 | / | Report card → | link | works | works | n-a | no (Enter ignored) | Opens /report/2 · `EV/exercise-1440.jsonl #/#18` |  |
| 22 | / | Classes | link | works | works | n-a | no (Enter ignored) | Top/bottom tab navigates · `EV/exercise-1440.jsonl #/#19` |  |
| 23 | (every page: shell/footer) | Assignments | link | works | works | n-a | no (Enter ignored) | Top/bottom tab navigates · `EV/exercise-1440.jsonl #/#20` |  |
| 24 | (every page: shell/footer) | Library | link | works | broken | n-a | no (Enter ignored) | Opens /learn/library (crashes on phone, RT-001) · `EV/exercise-1440.jsonl #/#21` | RT-001 |
| 25 | / | Fees | link | works | works | n-a | no (Enter ignored) | Opens /fees · `EV/exercise-1440.jsonl #/#22` |  |
| 26 | (every page: shell/footer) | Learner Mode. Switch mode | button | works | works | n-a | yes | Opens "Switch Your Role & School" (Learner Mode, Add Another Account, Sign out) · `EV/exercise-1440.jsonl #/curriculum#11` |  |
| 27 | /curriculum | Nursery | tab | works | works | n-a | Enter yes, Space no | Switches level/class (P1–P3 show the same thematic curriculum) · `EV/exercise-1440.jsonl #/curriculum#12` |  |
| 28 | /curriculum | Primary | tab | works | works | n-a | Enter yes, Space no | Switches level/class (P1–P3 show the same thematic curriculum) · `EV/exercise-1440.jsonl #/curriculum#13` |  |
| 29 | /curriculum | Lower Secondary | tab | works | works | n-a | Enter yes, Space no | Switches level/class (P1–P3 show the same thematic curriculum) · `EV/exercise-1440.jsonl #/curriculum#14` |  |
| 30 | /curriculum | Advanced Secondary | tab | works | works | n-a | Enter yes, Space no | Switches level/class (P1–P3 show the same thematic curriculum) · `EV/exercise-1440.jsonl #/curriculum#15` |  |
| 31 | /curriculum | P1 | tab | works | works | n-a | Enter yes, Space no | Switches level/class (P1–P3 show the same thematic curriculum) · `EV/exercise-1440.jsonl #/curriculum#16` |  |
| 32 | /curriculum | P2 | tab | works | works | n-a | Enter yes, Space no | Switches level/class (P1–P3 show the same thematic curriculum) · `EV/exercise-1440.jsonl #/curriculum#17` |  |
| 33 | /curriculum | P3 | tab | works | works | n-a | Enter yes, Space no | Switches level/class (P1–P3 show the same thematic curriculum) · `EV/exercise-1440.jsonl #/curriculum#18` |  |
| 34 | /curriculum | P4 | tab | works | works | n-a | Enter yes, Space no | Switches level/class (P1–P3 show the same thematic curriculum) · `EV/exercise-1440.jsonl #/curriculum#19` |  |
| 35 | /curriculum | P5 | tab | works | works | n-a | Enter yes, Space no | Switches level/class (P1–P3 show the same thematic curriculum) · `EV/exercise-1440.jsonl #/curriculum#20` |  |
| 36 | /curriculum | P6 | tab | works | works | n-a | Enter yes, Space no | Switches level/class (P1–P3 show the same thematic curriculum) · `EV/exercise-1440.jsonl #/curriculum#21` |  |
| 37 | /curriculum | P7 | tab | works | works | n-a | Enter yes, Space no | Switches level/class (P1–P3 show the same thematic curriculum) · `EV/exercise-1440.jsonl #/curriculum#22` |  |
| 38 | /curriculum | Maple Online School Learning Without Borders, home | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer logo goes to /welcome ("Coming soon") · `EV/exercise-1440.jsonl #/curriculum#23` | RT-007 |
| 39 | (every page: shell/footer) | My Plan | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#24` | RT-007 |
| 40 | (every page: shell/footer) | Subjects | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#25` | RT-007 |
| 41 | (every page: shell/footer) | Videos | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#26` | RT-007 |
| 42 | (every page: shell/footer) | Progress | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#28` | RT-007 |
| 43 | (every page: shell/footer) | Help Center | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#30` | RT-007 |
| 44 | (every page: shell/footer) | Contact Support | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#31` | RT-007 |
| 45 | (every page: shell/footer) | FAQs | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#32` | RT-007 |
| 46 | (every page: shell/footer) | Student Guides | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#33` | RT-007 |
| 47 | (every page: shell/footer) | Parent Guides | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#34` | RT-007 |
| 48 | (every page: shell/footer) | Learning Resources | link | works | broken | n-a | no (Enter ignored) | Footer link to /learn/library (crashes on phone, RT-001); "Downloads" is mislabelled · `EV/exercise-1440.jsonl #/curriculum#35` | RT-001 |
| 49 | (every page: shell/footer) | Study Tips | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#36` | RT-007 |
| 50 | (every page: shell/footer) | Policies | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#37` | RT-007 |
| 51 | (every page: shell/footer) | Downloads | link | works | broken | n-a | no (Enter ignored) | Footer link to /learn/library (crashes on phone, RT-001); "Downloads" is mislabelled · `EV/exercise-1440.jsonl #/curriculum#38` | RT-001 |
| 52 | (every page: shell/footer) | Announcements | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#39` | RT-007 |
| 53 | (every page: shell/footer) | About Maple | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#40` | RT-007 |
| 54 | (every page: shell/footer) | Our Educators | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#41` | RT-007 |
| 55 | (every page: shell/footer) | Careers | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#42` | RT-007 |
| 56 | (every page: shell/footer) | News & Updates | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#43` | RT-007 |
| 57 | (every page: shell/footer) | Email address for the newsletter | input:email | coming-soon | coming-soon | no | yes | Validates the address, then says "Newsletter sign-up opens soon. We haven't saved your address." (code: SiteFooter.tsx:184-190): honest · `EV/exercise-1440.jsonl #/curriculum#44` |  |
| 58 | (every page: shell/footer) | Subscribe | button | coming-soon | coming-soon | no | yes | Validates the address, then says "Newsletter sign-up opens soon. We haven't saved your address." (code: SiteFooter.tsx:184-190): honest · `EV/exercise-1440.jsonl #/curriculum#45` |  |
| 59 | (every page: shell/footer) | Get it on Google Play | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Toast "The Maple app is coming to … soon": honest · `EV/exercise-1440.jsonl #/curriculum#46` |  |
| 60 | (every page: shell/footer) | Download on the App Store | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Toast "The Maple app is coming to … soon": honest · `EV/exercise-1440.jsonl #/curriculum#47` |  |
| 61 | (every page: shell/footer) | Privacy Policy | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#48` | RT-007 |
| 62 | (every page: shell/footer) | Terms of Service | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#49` | RT-007 |
| 63 | (every page: shell/footer) | Cookie Settings | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#50` | RT-007 |
| 64 | (every page: shell/footer) | Accessibility | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/curriculum#51` | RT-007 |
| 65 | (every page: shell/footer) | Language: English. Change language | button | works | works | n-a | yes | Opens a language menu; every language but English is "Coming soon" · `EV/exercise-1440.jsonl #/curriculum#52` |  |
| 66 | /inbox | Back | link | works | works | n-a | no (Enter ignored) | Goes back · `EV/exercise-1440.jsonl #/inbox#11` |  |
| 67 | /inbox | Mark all read | button | works | works | yes | yes | POST /inbox/read-all/ → unread 0; button disappears; double-click sends 2 harmless POSTs · `EV/exercise-1440.jsonl #/inbox#13` |  |
| 68 | /inbox | Unread: Payment received · RCT-000003. UGX 170,000 by MTN Mobile Money | button | works | works | yes | yes | Marks it read (POST /inbox/{id}/read/, verified id 24) and opens the linked page · `EV/exercise-1440.jsonl #/inbox#14` |  |
| 69 | /inbox | Unread: Payment received · RCT-000002. UGX 400,000 by bank transfer. T | button | works | works | yes | yes | Marks it read (POST /inbox/{id}/read/, verified id 24) and opens the linked page · `EV/exercise-1440.jsonl #/inbox#15` |  |
| 70 | /inbox | Unread: New invoice INV-000002. UGX 570,000 for school fees. | button | works | works | yes | yes | Marks it read (POST /inbox/{id}/read/, verified id 24) and opens the linked page · `EV/exercise-1440.jsonl #/inbox#16` |  |
| 71 | /inbox | Unread: Mathematics live class in 2 hours. Ms. Sarah N. scheduled O-Le | button | works | works | yes | yes | Marks it read (POST /inbox/{id}/read/, verified id 24) and opens the linked page · `EV/exercise-1440.jsonl #/inbox#17` |  |
| 72 | /inbox | Unread: Assignment graded: Fractions test. You scored 92% on End of To | button | misleading | misleading | yes | yes | Marks read, opens /learn/assignments, where no "Fractions test" exists · `EV/exercise-1440.jsonl #/inbox#18` | LC-012 |
| 73 | /inbox | Voice note from your teacher. Ms. Sarah N. shared a 20-second progress | button | misleading | misleading | n-a | yes | Opens /messages, which is empty for the learner · `EV/exercise-1440.jsonl #/inbox#19` | LC-012 |
| 74 | (every page: shell/footer) | Library | button | works | broken | n-a | yes | Opens the page (Library crashes on phone) · `EV/exercise-1440.jsonl #/more#12` |  |
| 75 | /more | School Network | button | works | works | n-a | yes | Opens the page (Library crashes on phone) · `EV/exercise-1440.jsonl #/more#13` |  |
| 76 | /more | Fees | button | works | works | n-a | yes | Opens the page (Library crashes on phone) · `EV/exercise-1440.jsonl #/more#14` |  |
| 77 | /more | Curriculum | button | works | works | n-a | yes | Opens the page (Library crashes on phone) · `EV/exercise-1440.jsonl #/more#15` |  |
| 78 | /plans | Search subjects, lessons, past papers, and more... | search | coming-soon | — (not on phone) | n-a | yes | Top-bar search opens /learn/explore ("Coming soon"); typing is not possible · `EV/exercise-1440.jsonl #/plans#1` | LC-007 |
| 79 | /plans | Home | link | works | — (not on phone) | n-a | no (Enter ignored) | Top/bottom tab navigates · `EV/exercise-1440.jsonl #/plans#2` |  |
| 80 | /plans | Live Classes | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens /learn/live · `EV/exercise-1440.jsonl #/plans#3` |  |
| 81 | /plans | School Network | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens /network · `EV/exercise-1440.jsonl #/plans#6` |  |
| 82 | /plans | Fees | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens /fees · `EV/exercise-1440.jsonl #/plans#7` |  |
| 83 | /plans | Curriculum | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens /curriculum · `EV/exercise-1440.jsonl #/plans#8` |  |
| 84 | /plans | Choose Basic | button | misleading | — (not on phone) | no | yes | No API call; toast "…Nothing has been charged. Everything is open again. (Sample payment.)" · `EV/exercise-1440.jsonl #/plans#9` | LC-003 |
| 85 | /plans | Choose Pro Study Pass | button | misleading | — (not on phone) | no | yes | No API call; toast "…Nothing has been charged. Everything is open again. (Sample payment.)" · `EV/exercise-1440.jsonl #/plans#10` | LC-003 |
| 86 | /plans | Choose Premium | button | misleading | — (not on phone) | no | yes | No API call; toast "…Nothing has been charged. Everything is open again. (Sample payment.)" · `EV/exercise-1440.jsonl #/plans#11` | LC-003 |
| 87 | /plans | Continue in Learner Mode Browse, explore and use free resources while  | button | coming-soon | — (not on phone) | n-a | yes | Opens /learn/explore ("Coming soon") · `EV/exercise-1440.jsonl #/plans#12` | RT-002 |
| 88 | /plans | Need more time? Request a short extension | button | misleading | — (not on phone) | no | yes | No API call; toast "We've asked for a short extension. You'll hear back by email within a day. (Sample.)" · `EV/exercise-1440.jsonl #/plans#13` | LC-003 |
| 89 | /learn/assignments | All | button | works | works | n-a | yes | Already selected · `EV/exercise-1440.jsonl #/learn/assignments#12` |  |
| 90 | /learn/assignments | To do | button | works | works | n-a | yes | Filters the list (verified after submitting) · `EV/exercise-1440.jsonl #/learn/assignments#13` |  |
| 91 | /learn/assignments | Submitted | button | works | works | n-a | yes | Filters the list (verified after submitting) · `EV/exercise-1440.jsonl #/learn/assignments#14` |  |
| 92 | /learn/assignments | Marked | button | works | works | n-a | yes | Filters the list (verified after submitting) · `EV/exercise-1440.jsonl #/learn/assignments#15` |  |
| 93 | /learn/assignments | Algebra Worksheet, Due tomorrow, 17:00 · Out of 100 marks | button | works | works | n-a | yes | Opens the assignment · `EV/exercise-1440.jsonl #/learn/assignments#16` |  |
| 94 | /learn/assignments | Science Lab Report, Due Tue 10 Nov · Out of 100 marks | button | works | works | n-a | yes | Opens the assignment · `EV/exercise-1440.jsonl #/learn/assignments#17` |  |
| 95 | /learn/assignments | Quadratic Equations – Problem Set 2, Out of 100 marks | button | works | works | n-a | yes | Opens the assignment · `EV/exercise-1440.jsonl #/learn/assignments#18` |  |
| 96 | /learn/assignments/3 | Your answer | textarea | works | works | yes | not tested | Answer box; text kept after a failed submit · `EV/exercise-1440.jsonl #/learn/assignments/3#12` |  |
| 97 | /learn/assignments/3 | Submit Assignment | button | works | works | yes | not tested | POST /assessments/submission/ (verified ids 3, 4); empty → "Write your answer first."; failure → raw "Failed to fetch", text kept; double-click → one POST · `EV/exercise-1440.jsonl #/learn/assignments/3#13` | LC-010 |
| 98 | /learn/library | Filters | button | works | — (not on phone) | n-a | yes | Opens the filter panel · `EV/exercise-1440.jsonl #/learn/library#11` |  |
| 99 | /learn/library | Search the library | input:text | broken | — (not on phone) | n-a | yes | Search is silently limited to a pre-selected "Primary 6" level: "algebra" finds 0 of the 1 matching book · `EV/exercise-1440.jsonl #/learn/library#12` | LC-008 |
| 100 | /learn/library | Mathematics, 2 resources | button | broken | — (not on phone) | n-a | yes | Subject filter shows 1 result for "2 resources" (hidden Primary 6 level) · `EV/exercise-1440.jsonl #/learn/library#13` | LC-008 |
| 101 | /learn/library | Social Studies, 1 resource | button | broken | — (not on phone) | n-a | yes | Subject filter shows 1 result for "2 resources" (hidden Primary 6 level) · `EV/exercise-1440.jsonl #/learn/library#14` | LC-008 |
| 102 | /learn/library | View All 2 Subjects | button | dead | — (not on phone) | n-a | yes | Nothing happens · `EV/exercise-1440.jsonl #/learn/library#15` | LC-009 |
| 103 | /learn/library | Nursery | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#16` | LC-008 |
| 104 | /learn/library | Primary 1 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#17` | LC-008 |
| 105 | /learn/library | Primary 2 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#18` | LC-008 |
| 106 | /learn/library | Primary 3 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#19` | LC-008 |
| 107 | /learn/library | Primary 4 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#20` | LC-008 |
| 108 | /learn/library | Primary 5 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#21` | LC-008 |
| 109 | /learn/library | Primary 6 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#22` | LC-008 |
| 110 | /learn/library | Primary 7 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#23` | LC-008 |
| 111 | /learn/library | Senior 1 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#24` | LC-008 |
| 112 | /learn/library | Senior 2 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#25` | LC-008 |
| 113 | /learn/library | Senior 3 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#26` | LC-008 |
| 114 | /learn/library | Senior 4 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#27` | LC-008 |
| 115 | /learn/library | Senior 5 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#28` | LC-008 |
| 116 | /learn/library | Senior 6 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Level tab filters the shelves; Primary 6 pre-selected for an S3 learner · `EV/exercise-1440.jsonl #/learn/library#29` | LC-008 |
| 117 | /learn/library | View All ×6 | link | dead | — (not on phone) | n-a | no (Enter ignored) | Shelf/side "View All": nothing happens, or "Coming soon" (My Library → /learn/library/fractions) · `EV/exercise-1440.jsonl #/learn/library#30` | LC-009 |
| 118 | /learn/library | Basic Algebra, Mathematics, eBook. Uploaded by Sarah N. | link | works | — (not on phone) | no | no (Enter ignored) | Opens the external PDF (https://maple.school/library/…pdf) in a new tab; no reading progress is recorded (GET /library/continue/ stays empty) · `EV/exercise-1440.jsonl #/learn/library#31` | LC-005 |
| 119 | /learn/library | Fractions and Decimals, Mathematics, eBook. Uploaded by Sarah N. | link | works | — (not on phone) | no | no (Enter ignored) | Opens the external PDF (https://maple.school/library/…pdf) in a new tab; no reading progress is recorded (GET /library/continue/ stays empty) · `EV/exercise-1440.jsonl #/learn/library#32` | LC-005 |
| 120 | /learn/library | Our Environment, Social Studies, eBook. Uploaded by Sarah N. | link | works | — (not on phone) | no | no (Enter ignored) | Opens the external PDF (https://maple.school/library/…pdf) in a new tab; no reading progress is recorded (GET /library/continue/ stays empty) · `EV/exercise-1440.jsonl #/learn/library#33` | LC-005 |
| 121 | /learn/library | More in Recommended for You | button | works | — (not on phone) | n-a | yes | Scrolls the shelf (only 3 books, so no visible change) · `EV/exercise-1440.jsonl #/learn/library#34` |  |
| 122 | /learn/library | More in New Arrivals | button | works | — (not on phone) | n-a | yes | Scrolls the shelf (only 3 books, so no visible change) · `EV/exercise-1440.jsonl #/learn/library#39` |  |
| 123 | /learn/library | All Resources, 3 items | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens /learn/library/fractions ("Coming soon") · `EV/exercise-1440.jsonl #/learn/library#41` | LC-009 |
| 124 | /learn/library | Assigned Reading, 0 to read | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens /learn/library/fractions ("Coming soon") · `EV/exercise-1440.jsonl #/learn/library#42` | LC-009 |
| 125 | /learn/library | Continue Reading, 0 in progress | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens /learn/library/fractions ("Coming soon") · `EV/exercise-1440.jsonl #/learn/library#43` | LC-009 |
| 126 | /learn/library | Completed, 0 finished | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens /learn/library/fractions ("Coming soon") · `EV/exercise-1440.jsonl #/learn/library#44` | LC-009 |
| 127 | /learn/library/read | Back | link | works | works | n-a | not tested | Page redirected to /learn/library/our-environment ("Coming soon") · `EV/exercise-1440.jsonl #/learn/library/read#11` | RT-002 |
| 128 | /learn/live | My Schedule | tab | works | works | n-a | Enter yes, Space no | Already selected · `EV/exercise-1440.jsonl #/learn/live#11` |  |
| 129 | /learn/live | School Classes | tab | works | — (not on phone) | n-a | Enter yes, Space no | In-page change · `EV/exercise-1440.jsonl #/learn/live#12` |  |
| 130 | /learn/live | My Bootcamps | tab | works | — (not on phone) | n-a | Enter yes, Space no | In-page change · `EV/exercise-1440.jsonl #/learn/live#13` |  |
| 131 | /learn/live | Instant Tutors | tab | works | — (not on phone) | n-a | Enter yes, Space no | In-page change · `EV/exercise-1440.jsonl #/learn/live#14` |  |
| 132 | /learn/live | Recordings | tab | works | — (not on phone) | n-a | Enter yes, Space no | In-page change · `EV/exercise-1440.jsonl #/learn/live#15` |  |
| 133 | /learn/live | Available now: get 1-on-1 help in 15 minutes | button | works | — (not on phone) | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#16` |  |
| 134 | /learn/live | Today | button | works | — (not on phone) | n-a | yes | Already selected · `EV/exercise-1440.jsonl #/learn/live#17` |  |
| 135 | /learn/live | Previous week | button | works | — (not on phone) | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#18` |  |
| 136 | /learn/live | Next week | button | works | — (not on phone) | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#19` |  |
| 137 | /learn/live | Week | tab | works | — (not on phone) | n-a | Enter yes, Space no | Already selected · `EV/exercise-1440.jsonl #/learn/live#20` |  |
| 138 | /learn/live | Month | tab | works | — (not on phone) | n-a | Enter yes, Space no | In-page change · `EV/exercise-1440.jsonl #/learn/live#21` |  |
| 139 | /learn/live | Filter | button | works | — (not on phone) | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#22` |  |
| 140 | /learn/live | Mon 2 Nov | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#23` |  |
| 141 | /learn/live | Tue 3 Nov | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#24` |  |
| 142 | /learn/live | Wed 4 Nov | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#25` |  |
| 143 | /learn/live | Thu 5 Nov | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#26` |  |
| 144 | /learn/live | Fri 6 Nov | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#27` |  |
| 145 | /learn/live | Sat 7 Nov | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#28` |  |
| 146 | /learn/live | Sun 8 Nov | button | works | works | n-a | yes | Already selected · `EV/exercise-1440.jsonl #/learn/live#29` |  |
| 147 | /learn/live | Remind Me ×10 | button | works | works | yes | yes | POST /reminders/ (verified live:5, open:1, open:4 on phone); toast; failure reverts with raw "Failed to fetch"; double-click = on then off, UI and API agree · `EV/exercise-1440.jsonl #/learn/live#30` | LC-010 |
| 148 | /learn/live | View All | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | "Upcoming Live Classes → View All" opens /learn/explore ("Coming soon") · `EV/exercise-1440.jsonl #/learn/live#35` | RT-002 |
| 149 | /learn/live | Remind me about Fractions in Real Life | button | works | works | yes | yes | POST /reminders/ (verified live:5, open:1, open:4 on phone); toast; failure reverts with raw "Failed to fetch"; double-click = on then off, UI and API agree · `EV/exercise-1440.jsonl #/learn/live#36` | LC-010 |
| 150 | /learn/live | Remind me about Reading Strategies | button | works | works | yes | yes | POST /reminders/ (verified live:5, open:1, open:4 on phone); toast; failure reverts with raw "Failed to fetch"; double-click = on then off, UI and API agree · `EV/exercise-1440.jsonl #/learn/live#37` | LC-010 |
| 151 | /learn/live | Remind me about The Human Body | button | works | works | yes | yes | POST /reminders/ (verified live:5, open:1, open:4 on phone); toast; failure reverts with raw "Failed to fetch"; double-click = on then off, UI and API agree · `EV/exercise-1440.jsonl #/learn/live#38` | LC-010 |
| 152 | /learn/live | Remind me about Time Management | button | works | works | yes | yes | POST /reminders/ (verified live:5, open:1, open:4 on phone); toast; failure reverts with raw "Failed to fetch"; double-click = on then off, UI and API agree · `EV/exercise-1440.jsonl #/learn/live#39` | LC-010 |
| 153 | /learn/live | See All ×5 | link | dead | dead | n-a | no (Enter ignored) | Bootcamps "See All": nothing happens (the other "See All" scrolls/switches tab) · `EV/exercise-1440.jsonl #/learn/live#40` | LC-009 |
| 154 | /learn/live | Book Ms. Achieng, UGX 8,000 | button | works | works | n-a | yes | Opens the booking sheet · `EV/exercise-1440.jsonl #/learn/live#41` |  |
| 155 | /learn/live | Book Mr. Okello, UGX 8,000 | button | works | works | n-a | yes | Opens the booking sheet · `EV/exercise-1440.jsonl #/learn/live#42` |  |
| 156 | /learn/live | Book Ms. Nambasa, UGX 8,000 | button | works | works | n-a | yes | Opens the booking sheet · `EV/exercise-1440.jsonl #/learn/live#43` |  |
| 157 | /learn/live | More tutors | button | works | — (not on phone) | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#44` |  |
| 158 | /learn/live | Join UCE Mathematics Exam Prep | button | works | works | n-a | yes | No live session: toast "The next session is Wed 11 Nov at 10:00 AM." · `EV/exercise-1440.jsonl #/learn/live#46` |  |
| 159 | /learn/live | View details for Science Practical Skills Bootcamp | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Opens /live/science-practical-skills-bootcamp ("Coming soon"); there is no way to enrol · `EV/exercise-1440.jsonl #/learn/live#47` | LC-011 |
| 160 | /learn/live | Show Mon 9 Nov | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#49` |  |
| 161 | /learn/live | Add to Calendar | button | works | — (not on phone) | yes | yes | PUT /open-classes/{id}/save/ (verified id 5) → "Added"; it adds to Maple's schedule, not a device calendar · `EV/exercise-1440.jsonl #/learn/live#50` |  |
| 162 | /learn/live | Show Tue 10 Nov | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/live#51` |  |
| 163 | /learn/schools | Discover Schools | tab | works | works | n-a | Enter yes, Space no | Already selected · `EV/exercise-1440.jsonl #/learn/schools#11` |  |
| 164 | /learn/schools | Recommendations | tab | works | works | n-a | Enter yes, Space no | In-page change · `EV/exercise-1440.jsonl #/learn/schools#12` |  |
| 165 | /learn/schools | Exam Centres | tab | works | works | n-a | Enter yes, Space no | In-page change · `EV/exercise-1440.jsonl #/learn/schools#13` |  |
| 166 | /learn/schools | Teaching Vacancies | tab | works | works | n-a | Enter yes, Space no | Switches to that tab · `EV/exercise-1440.jsonl #/learn/schools#14` |  |
| 167 | /learn/schools | For Institutions | tab | works | works | n-a | Enter yes, Space no | In-page change · `EV/exercise-1440.jsonl #/learn/schools#15` |  |
| 168 | /learn/schools | Search schools | input:text | works | works | n-a | yes | Search by name/town works ("green" → Greenhill; "Kampala" → 2) · `EV/exercise-1440.jsonl #/learn/schools#16` |  |
| 169 | /learn/schools | Location: Location | button | works | works | n-a | yes | Opens/closes a sheet · `EV/exercise-1440.jsonl #/learn/schools#17` |  |
| 170 | /learn/schools | Curriculum: Curriculum | button | works | works | n-a | yes | Opens/closes a sheet · `EV/exercise-1440.jsonl #/learn/schools#18` |  |
| 171 | /learn/schools | Level: Level | button | works | works | n-a | yes | Opens/closes a sheet · `EV/exercise-1440.jsonl #/learn/schools#19` |  |
| 172 | /learn/schools | More Filters | button | works | works | n-a | yes | Opens/closes a sheet · `EV/exercise-1440.jsonl #/learn/schools#20` |  |
| 173 | /learn/schools | Search | button | works | works | n-a | yes | Runs the search (empty field: no change) · `EV/exercise-1440.jsonl #/learn/schools#21` |  |
| 174 | /learn/schools | All Schools 6 schools | button | works | works | n-a | yes | Already selected · `EV/exercise-1440.jsonl #/learn/schools#22` |  |
| 175 | /learn/schools | Near Me 0 schools | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/schools#23` |  |
| 176 | /learn/schools | Top Performing 4 schools | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/schools#24` |  |
| 177 | /learn/schools | Online Schools 2 schools | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/schools#25` |  |
| 178 | /learn/schools | Boarding Schools 3 schools | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/schools#26` |  |
| 179 | /learn/schools | Scholarships 3 schools | button | works | works | n-a | yes | In-page change · `EV/exercise-1440.jsonl #/learn/schools#27` |  |
| 180 | /learn/schools | Recommended for You | tab | works | works | n-a | Enter yes, Space no | Already selected · `EV/exercise-1440.jsonl #/learn/schools#28` |  |
| 181 | /learn/schools | Popular Schools | tab | works | works | n-a | Enter yes, Space no | Selected; order identical to the default (alphabetical): unconfirmed whether it sorts · `EV/exercise-1440.jsonl #/learn/schools#29` |  |
| 182 | /learn/schools | Recently Added | tab | works | works | n-a | Enter yes, Space no | Re-orders the list (verified) · `EV/exercise-1440.jsonl #/learn/schools#30` |  |
| 183 | /learn/schools | Sort: Relevance | button | works | works | n-a | yes | Opens/closes a sheet · `EV/exercise-1440.jsonl #/learn/schools#31` |  |
| 184 | /learn/schools | Save Greenhill Academy | button | works | works | yes | yes | PUT /network/schools/5/save/ (verified) → "Remove … from saved"; double-click = save then unsave · `EV/exercise-1440.jsonl #/learn/schools#32` |  |
| 185 | /learn/schools | View Greenhill Academy profile | button | works | works | n-a | yes | Opens the profile panel · `EV/exercise-1440.jsonl #/learn/schools#33` |  |
| 186 | /learn/schools | Apply to Greenhill Academy | button | works | works | yes | yes | Opens /learn/apply?school=N; full form verified end to end (application id 1) · `EV/exercise-1440.jsonl #/learn/schools#34` |  |
| 187 | /learn/schools | Save Kigezi Hills College | button | works | works | yes | yes | PUT /network/schools/5/save/ (verified) → "Remove … from saved"; double-click = save then unsave · `EV/exercise-1440.jsonl #/learn/schools#35` |  |
| 188 | /learn/schools | View Kigezi Hills College profile | button | works | works | n-a | yes | Opens the profile panel · `EV/exercise-1440.jsonl #/learn/schools#36` |  |
| 189 | /learn/schools | Apply to Kigezi Hills College | button | works | works | yes | yes | Opens /learn/apply?school=N; full form verified end to end (application id 1) · `EV/exercise-1440.jsonl #/learn/schools#37` |  |
| 190 | /learn/schools | Save Lakeview International School | button | works | works | yes | yes | PUT /network/schools/5/save/ (verified) → "Remove … from saved"; double-click = save then unsave · `EV/exercise-1440.jsonl #/learn/schools#38` |  |
| 191 | /learn/schools | View Lakeview International School profile | button | works | works | n-a | yes | Opens the profile panel · `EV/exercise-1440.jsonl #/learn/schools#39` |  |
| 192 | /learn/schools | Apply to Lakeview International School | button | works | works | yes | yes | Opens /learn/apply?school=N; full form verified end to end (application id 1) · `EV/exercise-1440.jsonl #/learn/schools#40` |  |
| 193 | /learn/schools | Save Maple Online Academy | button | works | works | yes | yes | PUT /network/schools/5/save/ (verified) → "Remove … from saved"; double-click = save then unsave · `EV/exercise-1440.jsonl #/learn/schools#41` |  |
| 194 | /learn/schools | View Maple Online Academy profile | button | works | works | n-a | yes | Opens the profile panel · `EV/exercise-1440.jsonl #/learn/schools#42` |  |
| 195 | /learn/schools | Apply to Maple Online Academy | button | works | works | yes | yes | Opens /learn/apply?school=N; full form verified end to end (application id 1) · `EV/exercise-1440.jsonl #/learn/schools#43` |  |
| 196 | /learn/schools | Save Riverside High School | button | works | works | yes | yes | PUT /network/schools/5/save/ (verified) → "Remove … from saved"; double-click = save then unsave · `EV/exercise-1440.jsonl #/learn/schools#44` |  |
| 197 | /learn/schools | View Riverside High School profile | button | works | works | n-a | yes | Opens the profile panel · `EV/exercise-1440.jsonl #/learn/schools#45` |  |
| 198 | /learn/schools | Apply to Riverside High School | button | works | works | yes | yes | Opens /learn/apply?school=N; full form verified end to end (application id 1) · `EV/exercise-1440.jsonl #/learn/schools#46` |  |
| 199 | /learn/schools | Save St. Mary’s Girls’ School | button | works | works | yes | yes | PUT /network/schools/5/save/ (verified) → "Remove … from saved"; double-click = save then unsave · `EV/exercise-1440.jsonl #/learn/schools#47` |  |
| 200 | /learn/schools | View St. Mary’s Girls’ School profile | button | works | works | n-a | yes | Opens the profile panel · `EV/exercise-1440.jsonl #/learn/schools#48` |  |
| 201 | /learn/schools | Apply to St. Mary’s Girls’ School | button | works | works | yes | yes | Opens /learn/apply?school=N; full form verified end to end (application id 1) · `EV/exercise-1440.jsonl #/learn/schools#49` |  |
| 202 | /learn/schools | Find Exam Centres | button | works | works | n-a | yes | Switches to that tab · `EV/exercise-1440.jsonl #/learn/schools#50` |  |
| 203 | /learn/schools | Teaching Vacancies | button | works | works | n-a | yes | Switches to that tab · `EV/exercise-1440.jsonl #/learn/schools#51` |  |
| 204 | /network | Home Feed | link | works | — (not on phone) | n-a | no (Enter ignored) | Already selected · `EV/exercise-1440.jsonl #/network#1` |  |
| 205 | /network | My Network | link | misleading | — (not on phone) | n-a | no (Enter ignored) | Opens the learner space /network/learning, not a list of teachers/connections · `EV/exercise-1440.jsonl #/network#2` | RT-018 |
| 206 | /network | Messages | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens /messages (empty for the learner; no way to start a conversation) · `EV/exercise-1440.jsonl #/network#3` |  |
| 207 | /network | Groups | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network#4` | RT-002 |
| 208 | /network | Discussions | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network#5` | RT-002 |
| 209 | /network | Events | link | works | — (not on phone) | n-a | no (Enter ignored) | Tab filters the feed · `EV/exercise-1440.jsonl #/network#6` |  |
| 210 | /network | Opportunities | link | works | — (not on phone) | n-a | no (Enter ignored) | Tab filters the feed · `EV/exercise-1440.jsonl #/network#7` |  |
| 211 | /network | Explore Schools | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens the school directory (/learn/schools); "My School" and "Opportunities" land there too (RT-018) · `EV/exercise-1440.jsonl #/network#8` | RT-018 |
| 212 | /network | Saved | link | dead | — (not on phone) | n-a | no (Enter ignored) | Does nothing · `EV/exercise-1440.jsonl #/network#9` | LC-014 |
| 213 | /network | My School | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens the school directory (/learn/schools); "My School" and "Opportunities" land there too (RT-018) · `EV/exercise-1440.jsonl #/network#10` | RT-018 |
| 214 | /network | My Teachers | link | misleading | — (not on phone) | n-a | no (Enter ignored) | Opens the learner space /network/learning, not a list of teachers/connections · `EV/exercise-1440.jsonl #/network#11` | RT-018 |
| 215 | /network | My Classmates | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network#12` | RT-002 |
| 216 | /network | My Groups | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network#13` | RT-002 |
| 217 | /network | Explore Now | button | dead | — (not on phone) | n-a | yes | Does nothing (RT-018) · `EV/exercise-1440.jsonl #/network#14` | RT-018 |
| 218 | /network | Search for schools, people, posts, groups, events, or opportunities... | search | dead | — (not on phone) | n-a | yes | Typing + Enter does nothing · `EV/exercise-1440.jsonl #/network#15` | LC-007 |
| 219 | /network | Messages | button | works | — (not on phone) | n-a | yes | Opens /messages (empty for the learner; no way to start a conversation) · `EV/exercise-1440.jsonl #/network#17` |  |
| 220 | /network | Create | button | works | — (not on phone) | yes | yes | Opens "Create a post"; Post → POST /network/posts/ (verified id 16, pending, "Waiting for a moderator" shown to the author) · `EV/exercise-1440.jsonl #/network#18` |  |
| 221 | /network | Follow Schools & Institutions | button | works | — (not on phone) | n-a | yes | Opens the school directory (/learn/schools); "My School" and "Opportunities" land there too (RT-018) · `EV/exercise-1440.jsonl #/network#19` | RT-018 |
| 222 | /network | Join Discussions | button | coming-soon | — (not on phone) | n-a | yes | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network#20` | RT-002 |
| 223 | /network | Study Groups | button | coming-soon | — (not on phone) | n-a | yes | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network#21` | RT-002 |
| 224 | /network | Ask a Teacher | button | works | — (not on phone) | n-a | yes | Opens /network/learning · `EV/exercise-1440.jsonl #/network#22` |  |
| 225 | /network | Events & Webinars | button | works | — (not on phone) | n-a | yes | Opens /learn/live · `EV/exercise-1440.jsonl #/network#23` |  |
| 226 | /network | Opportunities | button | works | — (not on phone) | n-a | yes | Tab filters the feed · `EV/exercise-1440.jsonl #/network#24` |  |
| 227 | /network | Share a question, idea, achievement or learning resource... | button | works | works | yes | yes | Opens "Create a post"; Post → POST /network/posts/ (verified id 16, pending, "Waiting for a moderator" shown to the author) · `EV/exercise-1440.jsonl #/network#25` |  |
| 228 | /network | Add image | button | misleading | — (not on phone) | n-a | yes | All four media tools just open the text-only composer · `EV/exercise-1440.jsonl #/network#26` | LC-017 |
| 229 | /network | Add play | button | misleading | — (not on phone) | n-a | yes | All four media tools just open the text-only composer · `EV/exercise-1440.jsonl #/network#27` | LC-017 |
| 230 | /network | Add edit | button | misleading | — (not on phone) | n-a | yes | All four media tools just open the text-only composer · `EV/exercise-1440.jsonl #/network#28` | LC-017 |
| 231 | /network | Add chart | button | misleading | — (not on phone) | n-a | yes | All four media tools just open the text-only composer · `EV/exercise-1440.jsonl #/network#29` | LC-017 |
| 232 | /network | Post | button | works | works | yes | yes | Opens "Create a post"; Post → POST /network/posts/ (verified id 16, pending, "Waiting for a moderator" shown to the author) · `EV/exercise-1440.jsonl #/network#30` |  |
| 233 | /network | For You | tab | works | works | n-a | Enter yes, Space no | Already selected · `EV/exercise-1440.jsonl #/network#31` |  |
| 234 | /network | Following | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed · `EV/exercise-1440.jsonl #/network#32` |  |
| 235 | /network | Schools | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed · `EV/exercise-1440.jsonl #/network#33` |  |
| 236 | /network | Teachers | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed · `EV/exercise-1440.jsonl #/network#34` |  |
| 237 | /network | Learners | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed · `EV/exercise-1440.jsonl #/network#35` |  |
| 238 | /network | Events | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed · `EV/exercise-1440.jsonl #/network#36` |  |
| 239 | /network | Opportunities | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed · `EV/exercise-1440.jsonl #/network#37` |  |
| 240 | /network | More for this post by Sarah N. ×6 | button | works | works | yes | yes | Opens "Report this post"; a reason → POST report (verified post 10, which then leaves the feed) · `EV/exercise-1440.jsonl #/network#38` |  |
| 241 | /network | Like ×20 | button | works | works | yes | yes | PUT/DELETE reactions/like (verified post 13; double-click on/off consistent); failure reverts with raw "Failed to fetch" · `EV/exercise-1440.jsonl #/network#39` | LC-010 |
| 242 | /network | Comment ×20 | button | works | works | yes | yes | Opens "Add a comment"; Send → POST comments (verified id 1, status pending) with no feedback and count unchanged · `EV/exercise-1440.jsonl #/network#40` | LC-015 |
| 243 | /network | Share ×20 | button | not-verifiable | not-verifiable | n-a | yes | Calls the browser share sheet; nothing observable in automated Chrome, no fallback (copy link) · `EV/exercise-1440.jsonl #/network#41` |  |
| 244 | /network | Save ×20 | button | works-no-persist | works-no-persist | yes | yes | PUT reactions/save (verified posts 12, 13) but no screen lists saved posts ("Saved" link is dead) · `EV/exercise-1440.jsonl #/network#42` | LC-014 |
| 245 | /network | More for this post by Mary N. | button | works | works | yes | yes | Opens "Report this post"; a reason → POST report (verified post 10, which then leaves the feed) · `EV/exercise-1440.jsonl #/network#48` |  |
| 246 | /network | Download The Water Cycle – Simple Notes (PDF), 850 KB | button | misleading | broken | n-a | yes | Opens /learn/library, not the file (and the Library crashes on phone, RT-001) · `EV/exercise-1440.jsonl #/network#49` | LC-013 |
| 247 | /network | Download Ecosystems: Revision Notes (PDF), 1.2 MB | button | misleading | broken | n-a | yes | Opens /learn/library, not the file (and the Library crashes on phone, RT-001) · `EV/exercise-1440.jsonl #/network#55` | LC-013 |
| 248 | /network | More for this post by Grace N. | button | works | works | yes | yes | Opens "Report this post"; a reason → POST report (verified post 10, which then leaves the feed) · `EV/exercise-1440.jsonl #/network#60` |  |
| 249 | /network | Answer | button | works | works | n-a | yes | Opens "Your answer" sheet (same path as /network/learning answer) · `EV/exercise-1440.jsonl #/network#61` |  |
| 250 | /network | Follow ×14 | button | works | works | yes | yes | PUT /network/schools/{id}/follow/ (verified schools 1, 3); on a learner's post it has no school, so it resolves false silently · `EV/exercise-1440.jsonl #/network#62` | LC-017 |
| 251 | /network | More for this post by Kampala Hill School ×6 | button | works | works | yes | yes | Opens "Report this post"; a reason → POST report (verified post 10, which then leaves the feed) · `EV/exercise-1440.jsonl #/network#63` |  |
| 252 | /network | More for this post by Riverside High School | button | works | works | yes | yes | Opens "Report this post"; a reason → POST report (verified post 10, which then leaves the feed) · `EV/exercise-1440.jsonl #/network#69` |  |
| 253 | /network | Apply Now ×4 | button | misleading | misleading | n-a | yes | On the school event post: opens /learn/apply?school=5 (works); on the teacher-vacancy post: opens /messages, which is empty for learners · `EV/exercise-1440.jsonl #/network#82` | LC-013 |
| 254 | /network | More for this post by Lakeview International School | button | works | works | yes | yes | Opens "Report this post"; a reason → POST report (verified post 10, which then leaves the feed) · `EV/exercise-1440.jsonl #/network#88` |  |
| 255 | /network | More for this post by Greenhill Academy | button | works | works | yes | yes | Opens "Report this post"; a reason → POST report (verified post 10, which then leaves the feed) · `EV/exercise-1440.jsonl #/network#94` |  |
| 256 | /network | View Profile | link | works | works | n-a | no (Enter ignored) | Opens the rail card school's profile (/network/schools/greenhill) · `EV/exercise-1440.jsonl #/network#101` |  |
| 257 | /network | Admissions Info | link | works | works | n-a | no (Enter ignored) | Opens the rail card school's profile (/network/schools/greenhill) · `EV/exercise-1440.jsonl #/network#102` |  |
| 258 | /network | See all: People to Connect With | link | misleading | misleading | n-a | no (Enter ignored) | Every "See all" opens the school directory (RT-018) · `EV/exercise-1440.jsonl #/network#103` | RT-018 |
| 259 | /network | Connect ×6 | button | misleading | misleading | n-a | yes | Opens /learn/squads ("Coming soon") instead of connecting · `EV/exercise-1440.jsonl #/network#104` | LC-013 |
| 260 | /network | See all: Upcoming Events | link | misleading | misleading | n-a | no (Enter ignored) | Every "See all" opens the school directory (RT-018) · `EV/exercise-1440.jsonl #/network#107` | RT-018 |
| 261 | /network | Add Open Day to your calendar | button | misleading | misleading | no | yes | Label flips to "… is in your calendar" on the page only; nothing saved, lost on reload · `EV/exercise-1440.jsonl #/network#108` | LC-002 |
| 262 | /network | Add Inter-School Science Fair to your calendar | button | misleading | misleading | no | yes | Label flips to "… is in your calendar" on the page only; nothing saved, lost on reload · `EV/exercise-1440.jsonl #/network#109` | LC-002 |
| 263 | /network | See all: Trending in Education | link | misleading | misleading | n-a | no (Enter ignored) | Every "See all" opens the school directory (RT-018) · `EV/exercise-1440.jsonl #/network#110` | RT-018 |
| 264 | /network | #STEMEducation, 3 posts | link | dead | dead | n-a | no (Enter ignored) | Trending hashtags do nothing (RT-018) · `EV/exercise-1440.jsonl #/network#111` | RT-018 |
| 265 | /network | #SchoolInnovation, 1 post | link | dead | dead | n-a | no (Enter ignored) | Trending hashtags do nothing (RT-018) · `EV/exercise-1440.jsonl #/network#112` | RT-018 |
| 266 | /network | #LearnerLeadership, 1 post | link | dead | dead | n-a | no (Enter ignored) | Trending hashtags do nothing (RT-018) · `EV/exercise-1440.jsonl #/network#113` | RT-018 |
| 267 | /network | #UniversityPathways, 1 post | link | dead | dead | n-a | no (Enter ignored) | Trending hashtags do nothing (RT-018) · `EV/exercise-1440.jsonl #/network#114` | RT-018 |
| 268 | /network/learning | Home | link | works | — (not on phone) | n-a | no (Enter ignored) | Navigates (Home → /; Network Feed → /network; Explore Resources → Library, which crashes on phone) · `EV/exercise-1440.jsonl #/network/learning#1` |  |
| 269 | /network/learning | Network Feed | link | works | — (not on phone) | n-a | no (Enter ignored) | Navigates (Home → /; Network Feed → /network; Explore Resources → Library, which crashes on phone) · `EV/exercise-1440.jsonl #/network/learning#2` |  |
| 270 | /network/learning | My Learning | link | works | — (not on phone) | n-a | no (Enter ignored) | Navigates (Home → /; Network Feed → /network; Explore Resources → Library, which crashes on phone) · `EV/exercise-1440.jsonl #/network/learning#3` |  |
| 271 | /network/learning | Questions, 2 new | link | works | — (not on phone) | n-a | no (Enter ignored) | Navigates (Home → /; Network Feed → /network; Explore Resources → Library, which crashes on phone) · `EV/exercise-1440.jsonl #/network/learning#4` |  |
| 272 | /network/learning | Projects | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/learning#5` | RT-002 |
| 273 | /network/learning | My Class | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/learning#6` | RT-002 |
| 274 | /network/learning | Study Groups | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/learning#7` | RT-002 |
| 275 | /network/learning | Resources | link | works | — (not on phone) | n-a | no (Enter ignored) | Navigates (Home → /; Network Feed → /network; Explore Resources → Library, which crashes on phone) · `EV/exercise-1440.jsonl #/network/learning#8` |  |
| 276 | /network/learning | Events | link | works | — (not on phone) | n-a | no (Enter ignored) | Navigates (Home → /; Network Feed → /network; Explore Resources → Library, which crashes on phone) · `EV/exercise-1440.jsonl #/network/learning#9` |  |
| 277 | /network/learning | Explore Schools | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens the school directory (/learn/schools); "My School" and "Opportunities" land there too (RT-018) · `EV/exercise-1440.jsonl #/network/learning#10` | RT-018 |
| 278 | /network/learning | Achievements | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/learning#11` | RT-002 |
| 279 | /network/learning | Search lessons, questions, resources… | search | dead | — (not on phone) | n-a | yes | Typing + Enter does nothing · `EV/exercise-1440.jsonl #/network/learning#12` | LC-007 |
| 280 | /network/learning | Messages | button | works | — (not on phone) | n-a | yes | Opens /messages (empty for the learner; no way to start a conversation) · `EV/exercise-1440.jsonl #/network/learning#14` |  |
| 281 | /network/learning | Answer a Question | button | works | works | yes | yes | Opens "Your answer"; Send answer → POST answers (verified answer id 4; answered=true, count 3→4) · `EV/exercise-1440.jsonl #/network/learning#15` |  |
| 282 | /network/learning | Ask a Question | button | works | works | yes | yes | Send question → POST posts (verified id 15, pending); toast "A moderator checks…"; the learner sees it with "Waiting for a moderator"; double-click → one POST; failure keeps the draft · `EV/exercise-1440.jsonl #/network/learning#16` |  |
| 283 | /network/learning | My Projects | button | coming-soon | coming-soon | n-a | yes | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/learning#17` | RT-002 |
| 284 | /network/learning | Study Group | button | coming-soon | coming-soon | n-a | yes | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/learning#18` | RT-002 |
| 285 | /network/learning | Explore Resources | button | works | broken | n-a | yes | Navigates (Home → /; Network Feed → /network; Explore Resources → Library, which crashes on phone) · `EV/exercise-1440.jsonl #/network/learning#19` |  |
| 286 | /network/learning | Go to Class | button | coming-soon | coming-soon | n-a | yes | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/learning#20` | RT-002 |
| 287 | /network/learning | For Me | tab | works | works | n-a | Enter yes, Space no | Tab filters the cards · `EV/exercise-1440.jsonl #/network/learning#21` |  |
| 288 | /network/learning | Questions, 1 | tab | works | works | n-a | Enter yes, Space no | Tab filters the cards · `EV/exercise-1440.jsonl #/network/learning#22` |  |
| 289 | /network/learning | Projects | tab | coming-soon | coming-soon | n-a | Enter yes, Space no | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/learning#23` | RT-002 |
| 290 | /network/learning | Resources | tab | works | works | n-a | Enter yes, Space no | Navigates (Home → /; Network Feed → /network; Explore Resources → Library, which crashes on phone) · `EV/exercise-1440.jsonl #/network/learning#24` |  |
| 291 | /network/learning | Report this post by Sarah N. ×6 | button | works | works | yes | yes | Opens report sheet; same API as the feed (verified on post 10); failure keeps the sheet open · `EV/exercise-1440.jsonl #/network/learning#25` |  |
| 292 | /network/learning | Answer Question ×4 | button | works | works | yes | yes | Opens "Your answer"; Send answer → POST answers (verified answer id 4; answered=true, count 3→4) · `EV/exercise-1440.jsonl #/network/learning#26` |  |
| 293 | /network/learning | Join Project | button | works | works | yes | yes | PUT reactions/join (verified post 2) → "Joined"; double-click → one PUT · `EV/exercise-1440.jsonl #/network/learning#28` |  |
| 294 | /network/learning | Report this post by Mary N. | button | works | works | yes | yes | Opens report sheet; same API as the feed (verified on post 10); failure keeps the sheet open · `EV/exercise-1440.jsonl #/network/learning#29` |  |
| 295 | /network/learning | Mark as helpful ×4 | button | works | works | yes | yes | PUT reactions/helpful (verified posts 3, 13); failure reverts · `EV/exercise-1440.jsonl #/network/learning#30` |  |
| 296 | /network/learning | Save ×4 | button | works-no-persist | works-no-persist | yes | yes | PUT reactions/save (verified post 13) → "Saved", but no screen lists saved items · `EV/exercise-1440.jsonl #/network/learning#31` | LC-014 |
| 297 | /network/learning | Report this post by Grace N. | button | works | works | yes | yes | Opens report sheet; same API as the feed (verified on post 10); failure keeps the sheet open · `EV/exercise-1440.jsonl #/network/learning#35` |  |
| 298 | /network/learning | See All | button | coming-soon | coming-soon | n-a | yes | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/learning#37` | RT-002 |
| 299 | /network/schools/greenhill | Home Feed | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens /network · `EV/exercise-1440.jsonl #/network/schools/greenhill#1` |  |
| 300 | /network/schools/greenhill | My Network | link | misleading | — (not on phone) | n-a | no (Enter ignored) | Opens the learner space /network/learning, not a list of teachers/connections · `EV/exercise-1440.jsonl #/network/schools/greenhill#2` | RT-018 |
| 301 | /network/schools/greenhill | Messages | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens /messages (empty for the learner; no way to start a conversation) · `EV/exercise-1440.jsonl #/network/schools/greenhill#3` |  |
| 302 | /network/schools/greenhill | Groups | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/schools/greenhill#4` | RT-002 |
| 303 | /network/schools/greenhill | Discussions | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/schools/greenhill#5` | RT-002 |
| 304 | /network/schools/greenhill | Events | link | works | — (not on phone) | n-a | no (Enter ignored) | Switches the profile tab · `EV/exercise-1440.jsonl #/network/schools/greenhill#6` |  |
| 305 | /network/schools/greenhill | Opportunities | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens the school directory (/learn/schools); "My School" and "Opportunities" land there too (RT-018) · `EV/exercise-1440.jsonl #/network/schools/greenhill#7` | RT-018 |
| 306 | /network/schools/greenhill | Explore Schools | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens the school directory (/learn/schools); "My School" and "Opportunities" land there too (RT-018) · `EV/exercise-1440.jsonl #/network/schools/greenhill#8` | RT-018 |
| 307 | /network/schools/greenhill | Saved | link | misleading | — (not on phone) | n-a | no (Enter ignored) | On a profile page "Saved" just opens the /network feed · `EV/exercise-1440.jsonl #/network/schools/greenhill#9` | LC-014 |
| 308 | /network/schools/greenhill | My School | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens the school directory (/learn/schools); "My School" and "Opportunities" land there too (RT-018) · `EV/exercise-1440.jsonl #/network/schools/greenhill#10` | RT-018 |
| 309 | /network/schools/greenhill | My Teachers | link | misleading | — (not on phone) | n-a | no (Enter ignored) | Opens the learner space /network/learning, not a list of teachers/connections · `EV/exercise-1440.jsonl #/network/schools/greenhill#11` | RT-018 |
| 310 | /network/schools/greenhill | My Classmates | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/schools/greenhill#12` | RT-002 |
| 311 | /network/schools/greenhill | My Groups | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Goes to a "Coming soon" page (/learn/squads, /learn/course, /learn/projects, /learn/passport) · `EV/exercise-1440.jsonl #/network/schools/greenhill#13` | RT-002 |
| 312 | /network/schools/greenhill | Search for schools, people, posts, groups, events, or opportunities... | search | dead | — (not on phone) | n-a | yes | Typing + Enter does nothing · `EV/exercise-1440.jsonl #/network/schools/greenhill#14` | LC-007 |
| 313 | /network/schools/greenhill | Messages | button | works | — (not on phone) | n-a | yes | Opens /messages (empty for the learner; no way to start a conversation) · `EV/exercise-1440.jsonl #/network/schools/greenhill#16` |  |
| 314 | /network/schools/greenhill | Apply Now | button | works | works | n-a | yes | Opens /learn/apply?school=5 · `EV/exercise-1440.jsonl #/network/schools/greenhill#17` |  |
| 315 | /network/schools/greenhill | Follow ×4 | button | works | works | yes | yes | Same API path as the feed · `EV/exercise-1440.jsonl #/network/schools/greenhill#18` |  |
| 316 | /network/schools/greenhill | Report this school | button | coming-soon | coming-soon | n-a | yes | Opens /report-concern ("Coming soon", V1-001) · `EV/exercise-1440.jsonl #/network/schools/greenhill#19` | V1-001 |
| 317 | /network/schools/greenhill | Overview | tab | works | works | n-a | Enter yes, Space no | Switches the profile tab · `EV/exercise-1440.jsonl #/network/schools/greenhill#20` |  |
| 318 | /network/schools/greenhill | Posts | tab | works | works | yes | Enter yes, Space no | Opens "Create a post"; Post → POST /network/posts/ (verified id 16, pending, "Waiting for a moderator" shown to the author) · `EV/exercise-1440.jsonl #/network/schools/greenhill#21` |  |
| 319 | /network/schools/greenhill | Programs | tab | works | works | n-a | Enter yes, Space no | Switches the profile tab · `EV/exercise-1440.jsonl #/network/schools/greenhill#22` |  |
| 320 | /network/schools/greenhill | Admissions | tab | works | works | n-a | Enter yes, Space no | Switches the profile tab · `EV/exercise-1440.jsonl #/network/schools/greenhill#23` |  |
| 321 | /network/schools/greenhill | Teaching Opportunities | tab | works | works | n-a | Enter yes, Space no | Switches the profile tab · `EV/exercise-1440.jsonl #/network/schools/greenhill#24` |  |
| 322 | /network/schools/greenhill | Events | tab | works | works | n-a | Enter yes, Space no | Switches the profile tab · `EV/exercise-1440.jsonl #/network/schools/greenhill#25` |  |
| 323 | /network/schools/greenhill | Gallery | tab | works | works | n-a | Enter yes, Space no | Switches the profile tab · `EV/exercise-1440.jsonl #/network/schools/greenhill#26` |  |
| 324 | /network/schools/greenhill | More for this post by Greenhill Academy | button | misleading | misleading | n-a | yes | On a school profile the post menu opens /report-concern ("Coming soon") instead of the report sheet the feed uses · `EV/exercise-1440.jsonl #/network/schools/greenhill#28` | LC-016 |
| 325 | /network/schools/greenhill | Like | button | works | works | yes | yes | Same API path as the feed · `EV/exercise-1440.jsonl #/network/schools/greenhill#29` |  |
| 326 | /network/schools/greenhill | Comment | button | misleading | misleading | n-a | yes | Opens the /network feed instead of a comment box / share (NetworkProfilePage.tsx:63-64) · `EV/exercise-1440.jsonl #/network/schools/greenhill#30` | LC-016 |
| 327 | /network/schools/greenhill | Share | button | misleading | misleading | n-a | yes | Opens the /network feed instead of a comment box / share (NetworkProfilePage.tsx:63-64) · `EV/exercise-1440.jsonl #/network/schools/greenhill#31` | LC-016 |
| 328 | /network/schools/greenhill | Save | button | works | works | yes | yes | Same API path as the feed · `EV/exercise-1440.jsonl #/network/schools/greenhill#32` |  |
| 329 | /report/2 | Back | link | works | works | n-a | no (Enter ignored) | Goes back · `EV/exercise-1440.jsonl #/report/2#11` |  |
| 330 | /messages | All Messages | tab | not-verifiable | — (not on phone) | n-a | not tested | Filter on an empty inbox: no visible change possible · `EV/exercise-1440.jsonl #/messages#12` |  |
| 331 | /messages | Unread | tab | not-verifiable | — (not on phone) | n-a | not tested | Filter on an empty inbox: no visible change possible · `EV/exercise-1440.jsonl #/messages#13` |  |
| 332 | /messages | Starred | tab | not-verifiable | — (not on phone) | n-a | not tested | Filter on an empty inbox: no visible change possible · `EV/exercise-1440.jsonl #/messages#14` |  |
| 333 | /messages | Academic | tab | not-verifiable | — (not on phone) | n-a | not tested | Filter on an empty inbox: no visible change possible · `EV/exercise-1440.jsonl #/messages#15` |  |
| 334 | /messages | Admissions | tab | not-verifiable | — (not on phone) | n-a | not tested | Filter on an empty inbox: no visible change possible · `EV/exercise-1440.jsonl #/messages#16` |  |
| 335 | /messages | Events | tab | not-verifiable | — (not on phone) | n-a | not tested | Filter on an empty inbox: no visible change possible · `EV/exercise-1440.jsonl #/messages#17` |  |
| 336 | (every page: shell/footer) | Announcements | tab | coming-soon | — (not on phone) | n-a | Enter yes, Space no | Footer link to a "Coming soon" page · `EV/exercise-1440.jsonl #/messages#18` | RT-007 |
| 337 | /messages | Archived | tab | not-verifiable | — (not on phone) | n-a | not tested | Filter on an empty inbox: no visible change possible · `EV/exercise-1440.jsonl #/messages#19` |  |
| 338 | /messages | Search conversations | search | not-verifiable | not-verifiable | n-a | not tested | No conversations to search · `EV/exercise-1440.jsonl #/messages#20` |  |
| 339 | / › Notifications | Maple Online School Learning Without Borders, home | link | coming-soon | — (not on phone) | n-a | not tested | Footer logo goes to /welcome ("Coming soon") · `exercise2-1440.jsonl` | RT-007 |
| 340 | Account menu (avatar / Switch mode) | Close ×4 | button | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 341 | Account menu (avatar / Switch mode) | Learner Mode | radio | works | works | n-a | not tested | Current mode (closes the sheet) · `exercise2-1440.jsonl` |  |
| 342 | Account menu (avatar / Switch mode) | Add Another Account | button | dead | dead | n-a | not tested | Only closes the sheet (ContextSwitcher.tsx:172) · `exercise2-1440.jsonl` | LC-019 |
| 343 | /network › Share a question | Close | button | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 344 | /network › Share a question | Create a post | textarea | works | works | n-a | not tested | Text box in the sheet · `exercise2-1440.jsonl` |  |
| 345 | /network › Share a question | Cancel | button | works | works | n-a | not tested | Closes the sheet · `exercise2-1440.jsonl` |  |
| 346 | /network › More for this post by Sarah N. | Close | button | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 347 | /network › More for this post by Sarah N. | Unkind or bullying | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified on post 10); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 348 | /network › More for this post by Sarah N. | Not safe or not appropriate | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified on post 10); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 349 | /network › More for this post by Sarah N. | Shares personal details | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified on post 10); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 350 | /network › More for this post by Sarah N. | Spam or not about learning | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified on post 10); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 351 | /network › Comment | Close | button | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 352 | /network › Comment | Add a comment | textarea | works | works | n-a | not tested | Text box in the sheet · `exercise2-1440.jsonl` |  |
| 353 | /network › Comment | Cancel | button | works | works | n-a | not tested | Closes the sheet · `exercise2-1440.jsonl` |  |
| 354 | /network › Comment | Send | button | disabled-ok | disabled-ok | n-a | not tested | Disabled until 3+ characters · `exercise2-1440.jsonl` |  |
| 355 | /network › Answer | Close | button | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 356 | /network › Answer | Your answer | textarea | works | works | n-a | not tested | Text box in the sheet · `exercise2-1440.jsonl` |  |
| 357 | /network › Answer | Cancel | button | works | works | n-a | not tested | Closes the sheet · `exercise2-1440.jsonl` |  |
| 358 | /network › Answer | Send | button | disabled-ok | disabled-ok | n-a | not tested | Disabled until 3+ characters · `exercise2-1440.jsonl` |  |
| 359 | /network/learning › Ask a Question | Close | button | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 360 | /network/learning › Ask a Question | Your question | textarea | works | works | n-a | not tested | Text box in the sheet · `exercise2-1440.jsonl` |  |
| 361 | /network/learning › Ask a Question | Cancel | button | works | works | n-a | not tested | Closes the sheet · `exercise2-1440.jsonl` |  |
| 362 | /network/learning › Ask a Question | Send question | button | disabled-ok | disabled-ok | n-a | not tested | Disabled until 10+ characters; real send verified · `exercise2-1440.jsonl` |  |
| 363 | /network/learning › Answer Question | Close | button | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 364 | /network/learning › Answer Question | Your answer | textarea | works | works | n-a | not tested | Text box in the sheet · `exercise2-1440.jsonl` |  |
| 365 | /network/learning › Answer Question | Cancel | button | works | works | n-a | not tested | Closes the sheet · `exercise2-1440.jsonl` |  |
| 366 | /network/learning › Answer Question | Send answer | button | disabled-ok | disabled-ok | n-a | not tested | Disabled until 10+ characters; real send verified · `exercise2-1440.jsonl` |  |
| 367 | /network/learning › Report this post by Sarah N. | Close | button | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 368 | /network/learning › Report this post by Sarah N. | Unkind or bullying | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified on post 10); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 369 | /network/learning › Report this post by Sarah N. | Not safe or not appropriate | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified on post 10); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 370 | /network/learning › Report this post by Sarah N. | Shares personal details | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified on post 10); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 371 | /network/learning › Report this post by Sarah N. | Spam or not about learning | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified on post 10); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 372 | /learn/live › Book Ms. Achieng | Close booking | div | works | works | n-a | not tested | Closes the booking sheet (Close booking is the backdrop; Escape also closes) · `exercise2-1440.jsonl` |  |
| 373 | /learn/live › Book Ms. Achieng | Book a 15-min Homework Rescue Ms. Achieng Mathematics • Primary – O-Le | presentation | works | works | n-a | not tested | Opens the booking sheet · `exercise2-1440.jsonl` |  |
| 374 | /learn/live › Book Ms. Achieng | Confirm and pay UGX 8,000 | button | works | works | yes | not tested | POST /tutoring/bookings/ (verified id 949), wallet 42,000 → 34,000 once; double-click charged once (idempotency key) · `exercise2-1440.jsonl` |  |
| 375 | /learn/live › Book Ms. Achieng | Not now | button | works | works | n-a | not tested | Closes the booking sheet (Close booking is the backdrop; Escape also closes) · `exercise2-1440.jsonl` |  |
| 376 | /learn/schools › Location | Close | div | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 377 | /learn/schools › Location | Location | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 378 | /learn/schools › Location | Jinja | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 379 | /learn/schools › Location | Kabale | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 380 | /learn/schools › Location | Kampala | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 381 | /learn/schools › Location | Mbarara | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 382 | /learn/schools › Location | Wakiso | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 383 | /learn/schools › Curriculum:  | Close | div | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 384 | /learn/schools › Curriculum:  | Curriculum | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 385 | /learn/schools › Curriculum:  | Cambridge | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 386 | /learn/schools › Curriculum:  | UNEB | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 387 | /learn/schools › Level | Close | div | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 388 | /learn/schools › Level | Level | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 389 | /learn/schools › Level | A-Level | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 390 | /learn/schools › Level | O-Level | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 391 | /learn/schools › More Filters | Close | button | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 392 | /learn/schools › More Filters | Day | checkbox | works-no-persist | works-no-persist | no | not tested | Toggles a preference that changes Recommendations, lost on reload; no checked state exposed · `exercise2-1440.jsonl` | LC-018 |
| 393 | /learn/schools › More Filters | Boarding | checkbox | works-no-persist | works-no-persist | no | not tested | Toggles a preference that changes Recommendations, lost on reload; no checked state exposed · `exercise2-1440.jsonl` | LC-018 |
| 394 | /learn/schools › More Filters | Day & Boarding | checkbox | works-no-persist | works-no-persist | no | not tested | Toggles a preference that changes Recommendations, lost on reload; no checked state exposed · `exercise2-1440.jsonl` | LC-018 |
| 395 | /learn/schools › More Filters | STEM | checkbox | works-no-persist | works-no-persist | no | not tested | Toggles a preference that changes Recommendations, lost on reload; no checked state exposed · `exercise2-1440.jsonl` | LC-018 |
| 396 | /learn/schools › More Filters | Sciences | checkbox | works-no-persist | works-no-persist | no | not tested | Toggles a preference that changes Recommendations, lost on reload; no checked state exposed · `exercise2-1440.jsonl` | LC-018 |
| 397 | /learn/schools › More Filters | Arts | checkbox | works-no-persist | works-no-persist | no | not tested | Toggles a preference that changes Recommendations, lost on reload; no checked state exposed · `exercise2-1440.jsonl` | LC-018 |
| 398 | /learn/schools › More Filters | Business | checkbox | works-no-persist | works-no-persist | no | not tested | Toggles a preference that changes Recommendations, lost on reload; no checked state exposed · `exercise2-1440.jsonl` | LC-018 |
| 399 | /learn/schools › More Filters | Agriculture | checkbox | works-no-persist | works-no-persist | no | not tested | Toggles a preference that changes Recommendations, lost on reload; no checked state exposed · `exercise2-1440.jsonl` | LC-018 |
| 400 | /learn/schools › More Filters | Music | checkbox | works-no-persist | works-no-persist | no | not tested | Toggles a preference that changes Recommendations, lost on reload; no checked state exposed · `exercise2-1440.jsonl` | LC-018 |
| 401 | /learn/schools › More Filters | ICT | checkbox | works-no-persist | works-no-persist | no | not tested | Toggles a preference that changes Recommendations, lost on reload; no checked state exposed · `exercise2-1440.jsonl` | LC-018 |
| 402 | /learn/schools › More Filters | Clear all | button | works | works | no | not tested | Clears choices (not saved) · `exercise2-1440.jsonl` |  |
| 403 | /learn/schools › More Filters | Done | button | works | works | n-a | not tested | Applies and closes · `exercise2-1440.jsonl` |  |
| 404 | /learn/schools › Sort | Close | div | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 405 | /learn/schools › Sort | Relevance | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 406 | /learn/schools › Sort | Rating | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 407 | /learn/schools › Sort | Distance | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 408 | /learn/schools › Sort | Pass rate | radio | works | works | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 409 | /learn/schools › View Greenhill Academy profile | Close | button | works | works | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 410 | /learn/schools › View Greenhill Academy profile | Save school | button | works | works | yes | not tested | Same API as "Save <school>" · `exercise2-1440.jsonl` |  |
| 411 | /learn/schools › View Greenhill Academy profile | Apply Now | button | works | works | n-a | not tested | Opens /learn/apply?school=5 · `exercise2-1440.jsonl` |  |
| 412 | /learn/schools › Recommendations | Change my preferences | button | works | works | n-a | not tested | Opens More filters · `exercise2-1440.jsonl` |  |
| 413 | /learn/schools › Exam Centres | Ask Greenhill Academy about sitting exams | button | misleading | misleading | no | not tested | No API call; toast "Inquiry sent to <school>. They see only what you sent." · `exercise2-1440.jsonl` | LC-001 |
| 414 | /learn/schools › Exam Centres | Ask Lakeview International School about sitting exams | button | misleading | misleading | no | not tested | No API call; toast "Inquiry sent to <school>. They see only what you sent." · `exercise2-1440.jsonl` | LC-001 |
| 415 | /learn/schools › Teaching Vacancies | Apply for Mathematics Teacher (O-Level) | button | misleading | misleading | no | not tested | No API call; toast "Application started for <job>. Nothing is shared…"; nothing to continue · `exercise2-1440.jsonl` | LC-001 |
| 416 | /learn/schools › Teaching Vacancies | Apply for Online Chemistry Tutor | button | misleading | misleading | no | not tested | No API call; toast "Application started for <job>. Nothing is shared…"; nothing to continue · `exercise2-1440.jsonl` | LC-001 |
| 417 | /learn/schools › Teaching Vacancies | Apply for Physics & Robotics Teacher | button | misleading | misleading | no | not tested | No API call; toast "Application started for <job>. Nothing is shared…"; nothing to continue · `exercise2-1440.jsonl` | LC-001 |
| 418 | /learn/schools › Teaching Vacancies | Apply for Music Teacher | button | misleading | misleading | no | not tested | No API call; toast "Application started for <job>. Nothing is shared…"; nothing to continue · `exercise2-1440.jsonl` | LC-001 |
| 419 | /learn/live › Recordings | Watch Recording ×7 | button | works | — (not on phone) | n-a | not tested | Opens the replay URL in a new tab (design data URL https://recordings.design.maple.test/… does not resolve) · `exercise2-1440.jsonl` |  |
| 420 | / › More pages | Close menu | button | works | — (not on phone) | n-a | not tested | Closes · `exercise2-1440.jsonl` |  |
| 421 | / › More pages | Curriculum | link | works | — (not on phone) | n-a | not tested | Filters / sorts the directory · `exercise2-1440.jsonl` |  |
| 422 | /learn/library › Filters | Close filters | button | works | — (not on phone) | n-a | not tested | Closes · `exercise2-1440.jsonl` |  |
| 423 | /learn/library › Filters | Reset | button | works | — (not on phone) | n-a | not tested | Library filter (results limited by the hidden Primary 6 level, LC-008) · `exercise2-1440.jsonl` | LC-008 |
| 424 | /learn/library › Filters | All Types | checkbox | works | — (not on phone) | n-a | not tested | Library filter (results limited by the hidden Primary 6 level, LC-008) · `exercise2-1440.jsonl` | LC-008 |
| 425 | /learn/library › Filters | E-books (3) | checkbox | works | — (not on phone) | n-a | not tested | Library filter (results limited by the hidden Primary 6 level, LC-008) · `exercise2-1440.jsonl` | LC-008 |
| 426 | /learn/library › Filters | English | checkbox | works | — (not on phone) | n-a | not tested | Library filter (results limited by the hidden Primary 6 level, LC-008) · `exercise2-1440.jsonl` | LC-008 |
| 427 | /learn/library › Filters | Your school | checkbox | works | — (not on phone) | n-a | not tested | Library filter (results limited by the hidden Primary 6 level, LC-008) · `exercise2-1440.jsonl` | LC-008 |
| 428 | /learn/library › Filters | Show all resources | button | works | — (not on phone) | n-a | not tested | Library filter (results limited by the hidden Primary 6 level, LC-008) · `exercise2-1440.jsonl` | LC-008 |
| 429 | /learn/live › Filter | Everything | menuitem | works | — (not on phone) | n-a | not tested | Calendar filter · `exercise2-1440.jsonl` |  |
| 430 | /learn/live › Filter | School Classes | menuitem | works | — (not on phone) | n-a | not tested | Calendar filter · `exercise2-1440.jsonl` |  |
| 431 | /learn/live › Filter | My Bootcamps | menuitem | works | — (not on phone) | n-a | not tested | Calendar filter · `exercise2-1440.jsonl` |  |
| 432 | /learn/live › Filter | Instant Tutors | menuitem | works | — (not on phone) | n-a | not tested | Calendar filter · `exercise2-1440.jsonl` |  |
| 433 | /network › Create | Close | button | works | — (not on phone) | n-a | not tested | Closes (the first "Close" is the full-screen backdrop) · `exercise2-1440.jsonl` |  |
| 434 | /network › Create | Create a post | textarea | works | — (not on phone) | n-a | not tested | Text box in the sheet · `exercise2-1440.jsonl` |  |
| 435 | /network › Create | Cancel | button | works | — (not on phone) | n-a | not tested | Closes the sheet · `exercise2-1440.jsonl` |  |
| 436 | /network/schools/greenhill › Report this school | Search subjects, lessons, past papers | search | coming-soon | — (not on phone) | n-a | not tested | Top-bar search opens /learn/explore ("Coming soon"); typing is not possible · `exercise2-1440.jsonl` | LC-007 |
| 437 | /network/schools/greenhill › Report this school | Maple Online School Learning Without Borders, home | link | coming-soon | — (not on phone) | n-a | not tested | Footer logo goes to /welcome ("Coming soon") · `exercise2-1440.jsonl` | RT-007 |
| 438 | /network/schools/greenhill › Admissions | Apply to Greenhill | button | works | — (not on phone) | n-a | not tested | Opens /learn/apply?school=5 · `exercise2-1440.jsonl` |  |
| 439 | / | More | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Top/bottom tab navigates · `EV/exercise-390.jsonl #/#17` |  |
| 440 | /plans | Continue in Learner Mode Free plan: 5 lessons, 1 live class and 10 pap | button | — (not on desktop) | coming-soon | n-a | yes | Opens /learn/explore ("Coming soon") · `EV/exercise-390.jsonl #/plans#0` | RT-002 |
| 441 | /plans | Basic, UGX 60,000 / month | radio | — (not on desktop) | works | n-a | yes | Selects the plan (visual only; no checked state exposed) · `EV/exercise-390.jsonl #/plans#1` |  |
| 442 | /plans | Pro Study Pass, UGX 90,000 / month | radio | — (not on desktop) | works | n-a | yes | Selects the plan (visual only; no checked state exposed) · `EV/exercise-390.jsonl #/plans#2` |  |
| 443 | /plans | Premium + Tutoring, UGX 150,000 / month | radio | — (not on desktop) | works | n-a | yes | Selects the plan (visual only; no checked state exposed) · `EV/exercise-390.jsonl #/plans#3` |  |
| 444 | /plans | Pay to Continue | button | — (not on desktop) | misleading | no | yes | No API call; toast "…Nothing has been charged. Everything is open again. (Sample payment.)" · `EV/exercise-390.jsonl #/plans#4` | LC-003 |
| 445 | /learn/library | Try again | button | — (not on desktop) | broken | n-a | yes | Phone crash card (RT-001); Try again crashes again — crashes here (RT-001) · `EV/exercise-390.jsonl #/learn/library#0` | RT-001 |
| 446 | /learn/library | Go to Home | button | — (not on desktop) | works | n-a | yes | Phone crash card (RT-001); Try again crashes again · `EV/exercise-390.jsonl #/learn/library#1` | RT-001 |
| 447 | (every page: shell/footer) | Switch mode | button | — (not on desktop) | works | n-a | yes | Opens "Switch Your Role & School" (Learner Mode, Add Another Account, Sign out) · `EV/exercise-390.jsonl #/learn/live#1` |  |
| 448 | /learn/live | School | tab | — (not on desktop) | works | n-a | Enter yes, Space no | In-page change · `EV/exercise-390.jsonl #/learn/live#3` |  |
| 449 | /learn/live | Bootcamps | tab | — (not on desktop) | works | n-a | Enter yes, Space no | In-page change · `EV/exercise-390.jsonl #/learn/live#4` |  |
| 450 | /learn/live | Tutors | tab | — (not on desktop) | works | n-a | Enter yes, Space no | In-page change · `EV/exercise-390.jsonl #/learn/live#5` |  |
| 451 | /learn/live | Book Mr. Mugisha, UGX 10,000 | button | — (not on desktop) | works | n-a | yes | Opens the booking sheet · `EV/exercise-390.jsonl #/learn/live#23` |  |
| 452 | /learn/live | Add | button | — (not on desktop) | works | yes | yes | PUT /open-classes/{id}/save/ (verified id 5) → "Added"; it adds to Maple's schedule, not a device calendar · `EV/exercise-390.jsonl #/learn/live#32` |  |
| 453 | / › More | Close menu | button | — (not on desktop) | works | n-a | not tested | Closes · `exercise2-390.jsonl` |  |
| 454 | / › More | Live Classes | link | — (not on desktop) | works | n-a | not tested | Opens /learn/live · `exercise2-390.jsonl` |  |
| 455 | / › More | School Network | link | — (not on desktop) | works | n-a | not tested | Opens /network · `exercise2-390.jsonl` |  |
| 456 | / › More | Upgrade Now | button | — (not on desktop) | works | n-a | not tested | Opens /plans?need=premium · `exercise2-390.jsonl` |  |

The same table is in `EV/control-inventory.md`; counts in `EV/control-counts.json`.

## 3. Journey results

Every write below was made through the product's own screens as STUDENT and logged in `EV/writes.jsonl`. "API" means I read it back with `$K/api.sh STUDENT GET …`.

### Journey 1: assignment → submit → list → feedback · **PASS** (with LC-010)
Evidence: `EV/j1-assignment.jsonl`, `EV/j1-*.jpg`.

| Step | Result | Evidence |
|---|---|---|
| Open `/learn/assignments/3`, Tab to "Your answer", type, Tab to "Submit Assignment", press Enter, with the POST aborted | PASS: keyboard reaches and fires Submit; the error shows; the typed text is kept | `j1-a3-failure.jpg` (shows the raw "Failed to fetch", LC-010) |
| Retry with the network back | PASS: `201` submission id 3 | `j1-b3-after-submit.jpg` |
| `/learn/assignments/2`: type, **double-click** Submit | PASS: exactly **one** POST (`201`, id 4) | `j1-c2-after-dblclick.jpg` |
| API, reload, list, filters, home | PASS: API has 3 submissions; reload shows "Submitted · Waiting for your teacher" with my text; list shows all three "Submitted"; To do = "Nothing here"; Home "To do 0" | `j1-d2-reload.jpg`, `j1-d-list.jpg`, `j1-d-home.jpg` |
| Feedback page | PASS (honest): "Not marked yet. Your teacher hasn't marked this assignment yet." There is no link to it until it's marked | `j1-d-feedback-a2.jpg` |
| Empty submit | PASS: "Write your answer first." | `exercise-1440.jsonl` |

### Journey 2: School Network · **PARTIAL** (LC-014, LC-015, LC-016, LC-021)
Evidence: `EV/j2-network.jsonl`, `EV/j2-feed-before.json` / `j2-feed-after.json` (API diff), `EV/j2-*.jpg`.

| Step | Result | Evidence |
|---|---|---|
| Answer the teacher's question (post 1) | PASS: `201` answer id 4; API `answered: false→true`, answers 3→4; after reload the card shows answered and the other learners' answers (by design: `answers_visible: after_answer`) | `j2-1-after-answer.jpg` |
| Ask a question (double-clicked Send) | PASS for saving: **one** POST, `201` id 15 `status: pending`, toast "Sent. A moderator checks learners' questions before your level sees them." The teacher's feed doesn't show it (correct). **FAIL for what the learner sees after asking:** on `/network/learning` it shows as a normal question with "Answer Question" and "Be the first to answer", with no "waiting for a moderator" label (LC-021). The `/network` feed does show "Waiting for a moderator". | `j2-2-after-ask.jpg`, `j2-8b-questions-tab.jpg`, `j2-17-network-reloaded.jpg` |
| Join a project (double-clicked) | PASS: one PUT; API `joined: true`, joins 0→1; "Joined" after reload | `j2-3-after-join.jpg` |
| Mark a resource helpful | PASS: API `helpful: true` (post 3), "Marked helpful" after reload. Phone tap on post 13 also saved | `j2-8-learning-reloaded.jpg`, `phone-verify.jsonl` |
| Save | PASS for saving (API `saved: true`, posts 12 and 13, "Saved" after reload). **FAIL for use:** the "Saved" link is dead and no screen lists saved posts (LC-014) | `j2-feed-after.json` |
| Report a post (feed) | PASS: `204` on post 10 ("Spam or not about learning"); it leaves my feed and stays gone after reload | `j2-15-after-report.jpg` |
| Report a post (school profile) | **FAIL:** the post's menu opens "Report a concern" ("Coming soon") (LC-016) | `exercise-1440.jsonl` `/network/schools/greenhill#28` |
| Like (and double-click Like) | PASS: like saved (post 13); double-click sends PUT then DELETE and the page and API agree (off) | `j2-network.jsonl` step 16 |
| Follow a school | PASS: schools 1 and 3 followed; every post by that school flips to "Following" | `j2-feed-after.json` |
| Comment | Saved but **silent**: `201` comment id 1 `pending`; no toast, count unchanged, the learner can't see it anywhere (LC-015) | `j2-13-after-comment.jpg`, `GET /network/posts/13/comments/` |
| Create a post | PASS: `201` id 16 `pending`, toast "Posted. A moderator will check it…", shown to me with "Waiting for a moderator" | `j2-14-after-post.jpg` |
| Failures (helpful, report, ask aborted) | PASS: the helpful state reverts; the report sheet stays open; the ask draft is kept. Message is the raw "Failed to fetch" (LC-010) | `j2-network.jsonl` steps 6–7, `probe3.jsonl` |
| Re-navigation (away to Home, back) | PASS: same states (`j2-network.jsonl` step 18) | |

### Journey 3: Live classes · **PARTIAL** (LC-011)
Evidence: `EV/j3-live.jsonl`, `EV/j3-*.jpg`.

| Step | Result |
|---|---|
| Remind Me (schedule) and "Remind me about …" (open class) | PASS: `201` reminders `live:5`, `open:1` (and `open:4` from the phone); toast "Reminder set: we'll notify you 15 minutes before it starts."; "Reminder Set" after reload |
| Double-click a reminder | PASS: POST then DELETE; page and API agree (off) |
| Reminder with the POST aborted | PASS: the label reverts; toast "Failed to fetch" (LC-010) |
| Add to Calendar | PASS: `PUT /open-classes/5/save/` → "Added", still there after reload. It adds to Maple's own schedule, not to a device calendar (no .ics) |
| Join | NOT TESTED: no session was live. "Join Now" on the enrolled UCE bootcamp says "The next session is Wed 11 Nov at 10:00 AM." |
| Book a tutor (once; Confirm double-clicked) | PASS: **one** `201` booking (id 949); wallet 42,000 → 34,000 (`RESCUE-000949`); the session appears on today's schedule ("Homework Rescue: Science · Mr. Okello") after reload |
| Booking with the POST aborted | PASS: the sheet stays open with "Failed to fetch"; nothing charged |
| Enrol in a bootcamp | **FAIL:** no enrol control exists. The only not-enrolled bootcamp offers "View details", which opens "Coming soon" (LC-011) |
| Watch Recording | Opens the replay URL in a new tab. The design data's URLs (`recordings.design.maple.test`) don't resolve: a data issue, not a product one |

### Journey 4: Library · **FAIL** (LC-005, LC-008, LC-009, RT-001)
Evidence: `EV/j4-library.jsonl`, `EV/library-search-algebra-1440.jpg`, `EV/library-subject-maths-1440.jpg`.

| Step | Result |
|---|---|
| Open a book | PASS (desktop): a new tab to `https://maple.school/library/basic-algebra.pdf` (external; whether that file exists was not checked). In-app reader: none in the real build (`/learn/library/[id]` is "Coming soon") |
| Track progress | **FAIL:** no write at all; `GET /library/continue/` stays empty; "Continue Reading · 0 in progress" on Library and Home after opening two books (LC-005) |
| Search / filter | **FAIL:** "algebra" → "Results (0) · Primary 6 • 'algebra'"; "Mathematics, 2 resources" → 1 result (LC-008) |
| View All / My Library rows | **FAIL:** dead, or "Coming soon" (LC-009) |
| Phone | **FAIL:** crash (RT-001), reached from 9 controls including "Download …(PDF)" on network posts |

### Journey 5: Schools · **PASS with defects** (LC-001, LC-018, LC-020)
Evidence: `EV/j5a-schools.jsonl`, `EV/j5-apply-real-1440.jsonl`, `EV/j5-apply-blocked-{1440,390}.jsonl`, `EV/j5-*.jpg`.

| Step | Result |
|---|---|
| Search | PASS: "green" → Greenhill (Search button); "Kampala" → 2 schools (Enter) |
| Filter (Location, Curriculum, Level, categories, Sort) | PASS. "More filters" preferences change Recommendations but are lost on reload (LC-018) |
| Save a school (double-click, then click) | PASS: double-click = save then unsave (`PUT`, `DELETE`, both `200`); a single click saves; API `GET /network/saves/` has school 5; "Remove Greenhill Academy from saved" after reload and on the phone |
| Start an application | PASS: step 1 validation lists every missing field; "Next" starts it (`201`, application id 1, `status: started`) |
| Fill and submit (fake data: "AUDIT TEST Learner", +256 700000000, `audit.test@example.invalid`, a 1-line AUDIT PDF) | PASS: double-clicked Submit → one submit (`200`, `status: submitted`); toast "Application submitted to Greenhill Academy."; after reload "Application submitted"; Schools shows "Submitted to Greenhill Academy · View Application" (also on phone). Only the document *file names* are sent, and the form says so honestly |
| Reference shown | "Reference: MAPLE-5-20261108", made up in the browser from school id + date, not from the API (LC-020) |
| Failure (all writes aborted) | PASS: start fails silently and is retried on the next step; Submit shows "Failed to fetch" and stays on the review step; desktop and phone |
| Exam centre "Send Inquiry", vacancy "Apply" | **FAIL:** fake confirmations (LC-001) |

### Journey 6: Fees and plans · **FAIL** (LC-003, LC-022)
| Step | Result |
|---|---|
| `/fees` | Shows INV-000002, UGX 570,000, balance 0, "Paid". No controls at all: no invoice detail and no receipts, although notifications mention RCT-000002/3 (LC-022) |
| "Choose a plan" (trial strip, every page) | PASS: opens `/plans` |
| "Choose Basic / Pro Study Pass / Premium" (desktop), plan radio + "Pay to Continue" (phone) | **FAIL:** no API call; the toast is contradictory (LC-003). Nothing is charged, and it says so ("Nothing has been charged"); nothing pretends to have charged money, but it then says "Everything is open again. (Sample payment.)" |
| "Need more time? Request a short extension" | **FAIL:** claims the request was made; nothing was sent (LC-003) |
| "Continue in Learner Mode" | Opens `/learn/explore` ("Coming soon", RT-002) |

### Journey 7: Notifications / inbox · **PARTIAL** (LC-006, LC-012)
Evidence: `EV/j7-inbox.jsonl`, `EV/j7-*.jpg`. Before: 5 unread (ids 24, 11, 3, 34, 35).

| Step | Result |
|---|---|
| Open one (id 24) | PASS: `POST /inbox/24/read/` `204` → unread 4, opens `/fees`; back in the inbox it shows as read |
| Mark all read (double-clicked) | PASS: two harmless POSTs; unread 0; the button disappears; it survives a reload |
| Badge matches? | **FAIL:** the bell's red dot is unchanged before and after (unread 5 → 0) and never shows a number (`j7-bell-before.jpg` vs `j7-bell-after.jpg`, LC-006) |
| Targets | "Assignment graded: Fractions test" opens Assignments, where that test doesn't exist; "Voice note from your teacher" opens an empty Messages (LC-012) |
| Failure (mark read aborted) | Navigation still happens; toast "Failed to fetch" |

### Journey 8: Profile / account menu · **PARTIAL** (LC-019)
| Control | Result |
|---|---|
| Avatar "Daniel Okello ⌄" (desktop), avatar (phone), "Learner Mode ⇆" (page headers) | Open "Switch Your Role & School" |
| Learner Mode | The only mode; closes the sheet |
| Add Another Account | **Dead:** only closes the sheet (`ContextSwitcher.tsx:172`, LC-019) |
| Sign out | PASS: `/sign-in`; session token cleared; Back stays on sign-in |
| ✕, backdrop, Escape | Close the sheet |
| School Network header "Daniel O. · S3 ⌄" chip and sidebar chip | Not interactive (no role, `cursor:auto`, clicking does nothing) despite the dropdown chevron (P3, section 5) |
| Profile / account settings | None reachable: `/learn/account` is "Coming soon" (RT-002) |

## 4. Defects

Platforms for every defect: **seen** on desktop web 1440 and/or phone web 390 as stated; **not checked** on the installed web app (PWA), iOS app, Android app, or 320 px / 1024 / 1920 widths. Most sit in shared React Native code, so native is *likely* affected (unconfirmed until the native auditor checks). Each fix below is plain data/handler code and works the same on all four platforms unless noted.

### LC-001 · P1 · Schools: "Send Inquiry" and vacancy "Apply" confirm actions that never happen
- **Portal / route:** Learner · `/learn/schools` → Exam Centres tab ("Send Inquiry", accessible name "Ask <school> about sitting exams") and Teaching Vacancies tab ("Apply", "Apply for <job>").
- **Component:** `mobile/src/features/learner/schools/SchoolPanels.tsx:150` and `:182`: `onPress={() => toast(...)}` with no API call.
- **Platforms:** seen on desktop and phone web.
- **Description:** "Send Inquiry" toasts *"Inquiry sent to Greenhill Academy. They see only what you sent."* "Apply" toasts *"Application started for Mathematics Teacher (O-Level). Nothing is shared until you send it."* No request is made, nothing is stored, and there is nothing to continue. A learner is also offered teacher job applications.
- **Steps:** STUDENT → `/learn/schools` → Exam Centres → Send Inquiry. Or → Teaching Vacancies → Apply.
- **Expected:** a real inquiry to the school (or the control hidden in real builds); vacancies not offered to learners.
- **Actual:** a success toast; zero API calls (`exercise2-1440.jsonl` and `-390.jsonl` "api": []).
- **Evidence:** `EV/ex2/1440-learn_schools-_Exam_Centres_.jpg`, `EV/ex2/1440-learn_schools-_Teaching_Vacancies_.jpg`, `exercise2-*.jsonl`.
- **Root cause:** verified (code).
- **Impact:** A learner believes a school was asked about exam registration and waits for a reply that will never come. That's a missed exam-registration deadline for a child.
- **Fix:** In real builds, hide both buttons until an inquiry API exists (or send through the existing messages API to the school's admissions contact), and hide the Teaching Vacancies tab for learners.
- **Acceptance test:** Clicking "Send Inquiry" either creates a record visible to the school (API check) or the button isn't there; a learner sees no vacancies tab. Repeat on iOS and Android.

### LC-002 · P2 · School Network "Add <event> to your calendar" says it's added, but nothing is saved
- **Portal / route:** `/network` right column "Upcoming Events" (also on the parent and teacher feeds per RT-018).
- **Component:** `features/network/feed/FeedPage.tsx:93,153-154` (`remembered` is page state only); `RailCards.tsx:169`.
- **Platforms:** desktop and phone web.
- **Description:** The control's name changes to "Open Day is in your calendar". Nothing is sent to the API, no calendar file is offered, and after a reload it is "Add Open Day to your calendar" again.
- **Steps:** `/network` → "Add Open Day to your calendar" → reload.
- **Expected:** saved (e.g. reminders API, like "Remind Me" on Classes) or an .ics download.
- **Actual:** local state only (`probe5.jsonl`: `calAfter: "Open Day is in your calendar"`, `calAfterReload: "Add Open Day to your calendar"`).
- **Root cause:** verified.
- **Impact:** Learners and parents miss events they think they saved.
- **Fix:** Use the reminders API (`POST /api/v1/reminders/` with an `event:<post id>` item) and read the state back from it.
- **Acceptance test:** Add, reload, and the event still shows as added; `GET /reminders/` lists it.

### LC-003 · P1 · Plans: no way to buy, contradictory "Sample payment" message, fake extension request
- **Portal / route:** `/plans` (from "Choose a plan" on every page, "Upgrade Now" in the phone drawer).
- **Component:** `features/access/pricing-parts.tsx:75` (`toast(\`${a.pay(planId)} Everything is open again. (Sample payment.)\`)`) and `:77` (extension); `lib/access/access-context.tsx:84-89` (real builds return "Paying for a plan opens once mobile money is connected. Nothing has been charged.").
- **Platforms:** desktop ("Choose Basic/Pro Study Pass/Premium") and phone (plan radio + "Pay to Continue").
- **Description:** In the real build the toast reads *"Paying for a plan opens once mobile money is connected. Nothing has been charged. Everything is open again. (Sample payment.)"*: the sample build's ending is appended to the real message. "Request a short extension" toasts *"We've asked for a short extension. You'll hear back by email within a day. (Sample.)"* with no request. No API call for either.
- **Steps:** STUDENT → Choose a plan → Choose Pro Study Pass. Then "Need more time? Request a short extension".
- **Expected:** a working checkout through the finance sandbox, or an honest disabled state ("Payments open soon"); no claim that a request was sent.
- **Actual:** see above. Nothing was charged (good, and the copy says so), but the learner is told access is "open again" and that an extension was requested.
- **Evidence:** `exercise-1440.jsonl` `/plans#9-13`, `exercise-390.jsonl` `/plans#4`, `EV/inv-plans-student-{1440,390}.jpg`.
- **Root cause:** verified.
- **Impact:** The subscription journey can't be completed, and when the trial ends a learner who "requested an extension" gets nothing.
- **Fix:** Drop the sample suffix in real builds; show the plan buttons as disabled with "Payments open soon" until the payments connector exists; remove the extension link or back it with an API.
- **Acceptance test:** Real build: no toast mentions "Sample"; no control claims an action without a matching API call (network log); sample build unchanged.

### LC-004 · P2 · In-app links can't be opened with the keyboard
- **Portal / route:** Every learner page: home cards ("View all →", "Report card →", assignment rows), breadcrumbs ("Assignments"), library book cards and "View All", School Network sidebars ("Explore Schools"…), footer links.
- **Component:** Pressables with `accessibilityRole="link"` and no `href` (e.g. `features/learner/library/ShelfParts.tsx:170`, the shared `Tap` with `role="link"`). React Native Web activates `role=button` on Enter/Space, but not a link without `href`.
- **Platforms:** desktop web (keyboard). Phone and native: n/a.
- **Description:** Tab reaches all 764 controls on the 15 sampled pages, but on every `role=link` control Enter does nothing (9/9 tested). The same controls work with a mouse. Tabs (`role=tab`) work with Enter but ignore Space.
- **Steps:** `/` → Tab to "View all →" → Enter.
- **Expected:** opens `/learn/assignments`, as a click does.
- **Actual:** nothing (`keyboard.jsonl` `linkCase` rows: Enter stays, click navigates).
- **Root cause:** verified by test; mechanism probable (no `href`, see RT-011).
- **Impact:** Keyboard and switch users can't open books, follow breadcrumbs or use most in-page navigation. An accessibility failure (WCAG 2.1.1).
- **Fix:** Render navigation as real links (`<Link href>` / `href` on Pressable, as RT-011 recommends). That gives Enter for free on web and is a no-op on native. Add Space handling to the shared tab component.
- **Acceptance test:** On each page, Tab to every link and press Enter: the same destination as a click.

### LC-005 · P2 · Library never records reading, so "Continue Reading" and "Completed" can never fill
- **Portal / route:** `/learn/library` (desktop), Home "Continue Reading" card.
- **Component:** `app/(app)/learn/library/index.tsx` uses `ShelfParts.openShelfBook` (`ShelfParts.tsx:39-53`), which only calls `Linking.openURL`; `useRecordProgress` is used only by `LiveLibrary`'s assigned-reading list (`LiveLibrary.tsx:108`), which this page doesn't render for a learner with nothing assigned.
- **Platforms:** desktop web (phone crashes first, RT-001).
- **Description:** Opening "Basic Algebra" and "Our Environment" opened the external PDFs in new tabs and made **no** API write; `GET /library/continue/` stayed `count: 0`; the Library and Home still say "Nothing in progress yet. Open a book to start." / "Books and notes you open appear here…"
- **Evidence:** `EV/j4-library.jsonl` (before/after), `exercise-1440.jsonl` `/learn/library#31-38` popups.
- **Root cause:** verified.
- **Impact:** The promise on Home and in the Library is never kept; teachers and parents can't see reading.
- **Fix:** On open, call `POST /api/v1/library/progress/ {item, completion: 0, new_visit: true}` (as `LiveLibrary` already does) and offer "Mark as done"; read the shelves from `/library/continue/`.
- **Acceptance test:** Open a book, reload: it appears under Continue Reading on Library and Home, on all platforms.

### LC-006 · P2 · Notification bell dot is hard-coded
- **Component:** `components/shell/LearnerChrome.tsx:103-111` (`<View style={s.bellDot} />` always), `features/learner/dashboard/DashPhone.tsx:32-34` (`redDot` always), `features/network/NetworkFrame.tsx:185` (`dot` always). A correct component exists: `components/shell/InboxBell.tsx` (count from the API).
- **Platforms:** seen on desktop web; phone and network frames verified in code only.
- **Description:** With 5 unread and with 0 unread the bell looks identical (red dot, no number, accessible name "Notifications").
- **Evidence:** `EV/j7-bell-before.jpg`, `EV/j7-bell-after.jpg`, `j7-inbox.jsonl` (`summary` 5 → 0).
- **Root cause:** verified.
- **Impact:** The learner can't tell when something new arrives; the dot trains them to ignore it.
- **Fix:** Use `InboxBell` (unread count from `/inbox/summary/`) in all three places.
- **Acceptance test:** Unread 0 → no dot; unread N → dot/number and the name "Notifications, N unread", on all platforms.

### LC-007 · P2 · Search is dead everywhere for the learner
- **Routes:** top bar "Search subjects, lessons, past papers" (every page) → `/learn/explore` ("Coming soon"); `/network`, `/network/learning`, `/network/schools/*` search boxes ignore typing + Enter.
- **Component:** `LearnerChrome.tsx:80-95` (`openMenuPage('/learn/explore')`); `NetworkFrame.tsx:181-182` (`SearchField` with no handler).
- **Platforms:** desktop and phone web.
- **Expected:** results, or no search box.
- **Evidence:** `exercise-1440.jsonl` `/#7`, `/network#15`, `/network/learning#12`, `/network/schools/greenhill#14`.
- **Root cause:** verified.
- **Fix:** Hide the search boxes in real builds until search exists, or route them to the working searches (schools → `/learn/schools?q=`, library → Library search).
- **Acceptance test:** Every visible search box returns results or isn't shown.

### LC-008 · P2 · Library search and subject filters silently search "Primary 6" only
- **Component:** `features/learner/library/useShelf.ts:12,20` (`DEFAULT_LEVEL = 'Primary 6'`, used whatever the learner's class).
- **Platforms:** desktop web (phone crashes, RT-001).
- **Description:** For Daniel (S3) the "Primary 6" level is pre-selected (its selected state isn't exposed to assistive tech). Search "algebra" → "Results (0) · Primary 6 • 'algebra'", although "Basic Algebra" (Senior 2) is on the shelf. "Mathematics, 2 resources" → 1 result. "Senior 3" → 0.
- **Evidence:** `EV/library-search-algebra-1440.jpg`, `EV/library-subject-maths-1440.jpg`, `EV/j4-library.jsonl`, `probe4.jsonl`.
- **Root cause:** verified.
- **Fix:** Default to "all levels" (or the learner's own class from `/auth/me`), show the level as a removable chip, and say "0 in Primary 6, N in all levels".
- **Acceptance test:** S3 learner searches "algebra": Basic Algebra is found.

### LC-009 · P3 · Dead "View All" / "See All" and My Library rows
- **Routes:** `/learn/library` "View All" ×5 and "View All 2 Subjects" ×2 (nothing happens); My Library rows "All Resources / Assigned / Continue / Completed" and the panel "View All" → `/learn/library/fractions` ("Coming soon"); `/learn/live` bootcamps "See All" (nothing).
- **Component:** `ShelfParts.tsx:336-347` (`openBook(CURRENT_BOOK)` with `CURRENT_BOOK = 'fractions'`, a sample book id).
- **Evidence:** `exercise-1440.jsonl` `/learn/library#15,30,35,40-47,50`, `/learn/live#48`, `probe5.jsonl`.
- **Fix:** Point each to a filtered shelf, or hide until it exists.
- **Acceptance test:** Every View All/See All shows the matching list.

### LC-010 · P3 · Failures show the browser's raw "Failed to fetch", and failed page loads have no retry
- **Where:** every write (submit, react, reminder, booking, report, ask, mark read, apply) and page loads of Assignments, Network learning, Classes, Schools, Fees.
- **Description:** The state handling is good (rollback, text kept), but the only message is the raw network error text. A failed page load leaves a single red "Failed to fetch" line with no "Try again".
- **Evidence:** `EV/j1-a3-failure.jpg`, `EV/fail-_learn_assignments.jpg` (and four more `fail-*.jpg`), `probe3.jsonl`.
- **Fix:** Map network errors to "You're offline or Maple can't be reached. Try again." with a retry button (TanStack `refetch`); keep API `detail` messages.
- **Acceptance test:** With the API blocked, each page shows a plain-language message and a working "Try again".

### LC-011 · P2 · A learner can't enrol in a bootcamp
- **Route:** `/learn/live` (Bootcamps tab, "Upcoming Bootcamps").
- **Description:** The not-enrolled "Science Practical Skills Bootcamp" (UGX 25,000, `enrolled: false`) offers only "View details", which opens `/live/science-practical-skills-bootcamp` ("Coming soon"). The API has `POST /bootcamps/{id}/enrol/`, but no control calls it.
- **Evidence:** `exercise-1440.jsonl` `/learn/live#47`, `EV/j3-8-bootcamps.jpg`, `api-before/bootcamps_.txt`.
- **Root cause:** verified: `useEnrolBootcamp()` exists (`lib/bootcamps/queries.ts:35-48`, wallet payment included) but nothing in `mobile/src` calls it.
- **Fix:** Add "Enrol · UGX 25,000" (wallet, same idempotent pattern as the tutor booking) on the bootcamp card.
- **Acceptance test:** Enrol once with a double-click: one wallet debit; the bootcamp moves to "My Enrolled Bootcamps".

### LC-012 · P3 · Notifications open pages that don't contain the item
- **Description:** "Assignment graded: Fractions test · You scored 92%…" opens `/learn/assignments`, which has no Fractions test (Marked = "Nothing here"; Home "Marked 0"). "Voice note from your teacher" opens `/messages`, empty for the learner.
- **Evidence:** `exercise2-1440.jsonl` (Notifications sheet), `api-before/inbox_.txt`, `assessments_assessment_.txt`.
- **Root cause:** probable (notification links point at list pages; the graded item isn't one of the learner's assessments: a design-data/logic question for Agent 7).
- **Fix:** Link notifications to the item (`/learn/assignments/{id}/feedback`, `/messages/{thread}`) and don't create ones whose target the learner can't see.
- **Acceptance test:** Every notification opens a page that shows the item.

### LC-013 · P2 · School Network buttons that go somewhere other than their label
(Beyond RT-018's "See all"/"Events"/hashtags.)
- **"Download <file> (PDF)"** on resource posts opens `/learn/library` (not the file). On phone that is the RT-001 crash. `FeedPage.tsx:170` (`onOpen: () => router.push('/learn/library')`).
- **"Apply Now"** on the teacher-vacancy post opens `/messages`, which is empty and has no compose for a learner (`FeedPage.tsx:28-30`). On the school post it correctly opens `/learn/apply?school=5`.
- **"Connect"** (People to Connect With) opens `/learn/squads` ("Coming soon") (`FeedPage.tsx:152`).
- **"My Teachers" / "My Network"** open the learner space `/network/learning`.
- **Evidence:** `exercise-{1440,390}.jsonl` `/network#49,55,82,104-106,2,11`.
- **Fix:** Download → the resource's own file URL (the API has `resource.url`); vacancy Apply → hide for learners; Connect → hide until connections exist.
- **Acceptance test:** Each control's destination matches its label, at both widths.

### LC-014 · P2 · Saved posts can't be found again
- **Description:** "Save" on posts is stored (`saved: true` for posts 12 and 13) and shows "Saved" after reload, but the sidebar "Saved" link does nothing on `/network` (on a profile page it just opens `/network`), and no screen lists saved posts or resources. `GET /network/saves/` covers saved **schools** only.
- **Evidence:** `j2-feed-after.json`, `exercise-1440.jsonl` `/network#9`, `/network/schools/greenhill` "Saved".
- **Fix:** A Saved tab (`/network/feed/?tab=saved` or a filter on `saved`), with the sidebar link going to it.
- **Acceptance test:** Save a post → Saved → it's listed; unsave → gone.

### LC-015 · P3 · Comments go to moderation silently
- **Description:** "Send" on a comment returns `201 status: pending`, but the sheet just closes: no toast (unlike posts and questions), the comment count doesn't change, and the learner can't see their pending comment anywhere.
- **Evidence:** `j2-network.jsonl` step 13; `GET /network/posts/13/comments/` shows id 1 pending.
- **Fix:** Toast "Sent. A moderator checks comments before others see them." and show it to its author marked "Waiting for a moderator", as posts are.
- **Acceptance test:** After commenting, the learner sees the comment with its pending state.

### LC-016 · P2 · On a school profile, a post's report, Comment and Share don't work (report goes to "Coming soon")
- **Route:** `/network/schools/<slug>` (e.g. greenhill): the post's "More for this post by <school>" button.
- **Component:** `features/network/NetworkProfilePage.tsx:63-65` (`onComment` and `onShare: () => router.push('/network')`, `onReport: () => router.push('/report-concern')`), while the feed uses the working report and comment sheets (`POST /network/posts/{id}/report/`, `/comments/`).
- **Platforms:** desktop and phone web.
- **Description:** A learner who wants to report a school's post from its profile lands on "Report a concern · Coming soon" (V1-001's page) and can't report it. The same post can be reported from the feed. On the same cards, "Comment" and "Share" just open the `/network` feed, and the sidebar "Saved" opens the feed too.
- **Evidence:** `exercise-{1440,390}.jsonl` `/network/schools/greenhill` "More for this post…" (`to: /report-concern`, `comingSoon: true`), "Comment" and "Share" (`to: /network`).
- **Root cause:** verified.
- **Impact:** A safeguarding report path that dead-ends on a children's platform.
- **Fix:** Reuse the feed's report and comment sheets and share handler (`useFeedOps`) on profile posts; point "Report this school" to a real report too (V1-001).
- **Acceptance test:** From a profile, report a post: `204`, and it leaves the learner's view.

### LC-017 · P3 · Composer tools and Follow on a learner's post do nothing useful
- **Description:** On `/network` desktop the composer's "Add image / play / edit / chart" all just open the text-only "Create a post" sheet (`FeedTop.tsx:114`: every tool calls `onOpen`). "Follow" on a learner's post (Grace N.'s question) has no school to follow: `live-feed-hook.ts:67` resolves `false` without a request or a message, so the button flips and flips back.
- **Evidence:** `exercise-1440.jsonl` `/network#26-29`, code.
- **Fix:** Hide media tools until uploads exist; don't show Follow on posts by people.
- **Acceptance test:** No visible tool or Follow button without an effect.

### LC-018 · P3 · "More filters" school preferences aren't kept
- **Route:** `/learn/schools` → More Filters (Day/Boarding, programmes) and Recommendations → "Change my preferences".
- **Description:** Choosing STEM changes Recommendations ("Has the STEM programs you are exploring"). After a reload it's back to "No school matches your choices yet". The checkboxes also expose no checked state.
- **Evidence:** `j5a-schools.jsonl`, `probe2.jsonl` (`recsAfterReload`).
- **Fix:** Persist the preferences (per learner, server-side or at least local storage) and set `accessibilityState.checked`.
- **Acceptance test:** Set STEM, reload: Recommendations still matched on STEM.

### LC-019 · P3 · "Add Another Account" in the account menu does nothing
- **Component:** `components/shell/ContextSwitcher.tsx:172` (`onPress={() => setVisible(false)}`).
- **Platforms:** desktop and phone web (`probe1.jsonl`).
- **Fix:** Hide it until multi-account exists, or route to sign-in with "add account".
- **Acceptance test:** The control is absent or opens a sign-in for a second account.

### LC-020 · P3 · The application "Reference" is made up in the browser
- **Component:** `features/learner/schools/useApply.ts` (`reference: MAPLE-${school.id.slice(0,3)}-${today}`).
- **Description:** "Reference: MAPLE-5-20261108" is built from the school id and today's date, so every applicant to that school on that day gets the same "reference", and the school's record (application id 1) doesn't carry it.
- **Evidence:** `j5-apply-real-1440.jsonl` (`reload` text vs `api-applications`).
- **Fix:** Show a reference returned by the API (e.g. the application id or a server-made code).
- **Acceptance test:** Two applications get different references that the school can look up.

### LC-021 · P2 · After asking, the learner's own question looks like an open question waiting for answers
- **Route:** `/network/learning` (For Me and Questions tabs).
- **Component:** `features/network/FeedCards.tsx` `QuestionCard` shows no status; `lib/network/live-learning.ts` maps the learner's own `status: pending` post like any other question.
- **Platforms:** desktop web (screenshot) and phone web (`phone-verify.jsonl` lists it).
- **Description:** The toast said a moderator checks it, but the card then reads "Question (S3) · AUDIT TEST question… · Answer Question · Be the first to answer", with no "Waiting for a moderator". It offers the learner an answer button on their own question. The sidebar shows "Questions 2" while the tab shows "Questions 0".
- **Evidence:** `EV/j2-8b-questions-tab.jpg`; API `status: pending` (`j2-feed-after.json`, post 15).
- **Root cause:** probable.
- **Fix:** Show the amber "Waiting for a moderator" chip (as `/network` already does) and no Answer button on the learner's own pending question.
- **Acceptance test:** Ask → the card says it's waiting for a moderator, with no answer button, until it's published.

### LC-022 · P3 · Fees page has no actions: no invoice detail, no receipts
- **Route:** `/fees` (learner).
- **Description:** One row "INV-000002 · UGX 570,000 · balance UGX 0 · Paid" that isn't clickable. Notifications announce receipts RCT-000002 and RCT-000003, but they can't be viewed or downloaded anywhere.
- **Evidence:** `EV/inv-fees-student-1440.jpg`, `inventory.json` (`/fees`: only shell and footer controls).
- **Fix:** Invoice detail with lines and payments, and receipt download (the finance API has the data).
- **Acceptance test:** Open the invoice → see lines, payments and receipts.

## 5. Suspected but not confirmed

- **"Popular Schools" may not sort by popularity:** its order is identical to the default (alphabetical); "Recently Added" does reorder. With 6 schools I can't tell what "popular" should be (`probe5.jsonl`).
- **Can a learner answer their own pending question?** The button is offered (LC-021); I didn't submit, to avoid another write. The API rule is untested.
- **Share** on posts uses the browser share sheet with no fallback. On browsers without the Web Share API (e.g. Firefox desktop) it would do nothing, and the rejected promise is ignored (`FeedPage.tsx` `void Share.share`). Not observable in automated Chrome.
- **Questions badge "2 new" vs tab "Questions, 1"/"0":** they count different things (all open questions vs teacher-set ones, `live-learning.ts:46-47`); the labels don't say so.
- **School Network header chip "Daniel O. · S3 ⌄"** has a dropdown chevron but no role and does nothing when clicked; there is no account menu or sign-out on School Network pages (desktop). P3 if confirmed as intended design.
- **`/design-system` is reachable by URL for a learner** (internal gallery with "Delete", "Pay Now", etc.). I found no learner menu link to it. Probably should 404 in real builds.
- **The desktop "More pages" menu opens at the far right**, under the avatar, not under the "More" tab (`EV/ex2/1440-home-_More_pages_.jpg`). That's the layout auditor's lane.
- **Phone `/plans` shows an empty white card** under the hero (`EV/inv-plans-student-390.jpg`). Design lane.
- **Seed data:** library PDFs point at `https://maple.school/library/*.pdf` and replays at `recordings.design.maple.test`. Not product defects, but every "open" in the design database leads off-site or to an error page.

## 6. Writes made (all as STUDENT on `maple_design` through the product; `EV/writes.jsonl`)

| # | Time (UTC) | What | Record |
|---|---|---|---|
| 1 | 02:26:41 | Submitted assignment 3 "Science Lab Report" ("AUDIT TEST answer (failure simulation)…") | submission id 3 |
| 2 | 02:26:44 | Submitted assignment 2 "Algebra Worksheet" by double-click ("AUDIT TEST answer (double-click test)…") | submission id 4 |
| 3 | 02:28:23 | Reminder "Fractions and Decimals" | reminder `live:5` |
| 4 | 02:28:25 | Reminder open class "Fractions in Real Life" | `open:1` |
| 5 | 02:28:28 | Reminder "The Human Body" on then off (double-click) | `open:3`, net none |
| 6 | 02:28:32 | Add to Calendar, open class 5 | `open-classes/5` saved |
| 7 | 02:28:41 | Tutor booking, Mr. Okello, UGX 8,000 from the sample wallet (42,000 → 34,000) | booking id 949, wallet entry `RESCUE-000949` |
| 8 | 02:31:31 | Opened notification 24 (marks read) | inbox 24 read |
| 9 | 02:31:34 | Mark all read (before: ids 11, 3, 34, 35 unread) | unread 0 |
| 10 | 02:37:04 | Answer on post 1 ("AUDIT TEST answer: plants use sunlight…") | answer id 4 |
| 11 | 02:37:07 | Question post ("AUDIT TEST question: how do I balance a chemical equation?") | post id 15, pending |
| 12 | 02:37:09 | Joined project post 2 | reaction |
| 13 | 02:37:11 | Helpful on post 3 | reaction |
| 14 | 02:37:13 | Saved post 13 | reaction |
| 15 | 02:37:25 | Liked post **13** (the log line says 7; corrected in a later log entry) | reaction |
| 16 | 02:37:27 | Saved post 12 | reaction |
| 17 | 02:37:3x | Followed school 1 (Kampala Hill) and school 3 (Lakeview) | follows |
| 18 | 02:37:34 | Comment on post **13** ("AUDIT TEST comment: congratulations…") | comment id 1, pending |
| 19 | 02:37:36 | Feed post ("AUDIT TEST post: sharing my revision timetable idea.") | post id 16, pending |
| 20 | 02:37:39 | Reported post 10 ("Spam or not about learning") | report |
| 21 | 02:37:41 | Like on post 11 on then off (double-click) | net none |
| 22 | 02:40:41 | Saved Greenhill Academy (double-click = save+unsave, then save) | `network/saves`: school 5 |
| 23 | 02:41:40 | Application to Greenhill Academy, "AUDIT TEST Learner", fake guardian `audit.test@example.invalid`, +256 700000000, AUDIT PDF names | application id 1, submitted |
| 24 | 02:42:41 | Phone: helpful on post 13 | reaction |
| 25 | 02:42:44 | Phone: reminder "Time Management" | `open:4` |
| 26 | 02:44:00 | Sign out (one browser session) | logout |

To rebuild: re-run `npm run db:design` (it reseeds `maple_design`), or remove the records above. Before/after API snapshots: `EV/api-before/`, `EV/api-after/`. All browser scripts are in `EV/scripts/` (copied from the kit folder `$K/lc/`; run from there) (`inventory.mjs`, `exercise.mjs`, `exercise2.mjs`, `j1`–`j7`, `keyboard.mjs`, `probe1`–`5`, `phone-verify.mjs`, `table.py`).
