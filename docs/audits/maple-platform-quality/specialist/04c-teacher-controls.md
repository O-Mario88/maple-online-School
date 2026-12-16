# 04c · Teacher controls (functional QA): does every control a teacher can reach work, and is the result saved and seen by the right people?

Audit Agent 3 · 8 Nov 2026 · real build `http://localhost:8098` on the design API `http://localhost:8088` (`maple_design`), as TEACHER (Sarah N., class teacher at Kampala Hill School and Lakeview International School). Cross-checks as STUDENT (Daniel Okello) and PARENT (Grace Namukasa). Branch `app-mock-screens` @ `33cd6fb` plus uncommitted work. I changed no app code, tests, migrations or seed data, and never touched `maple_dev`. I made 25 groups of writes through the product, logged as 47 entries (including refused attempts and side effects) (section 6, `evidence/teacher-controls/writes.jsonl`). Evidence is in `evidence/teacher-controls/` (called `EV/` below); scripts are copied to `EV/scripts/`.

Known findings are cited by ID and not re-reported: RT-002 ("Coming soon"), RT-004 (role guard), RT-005 (role flash), RT-007 (footer), RT-008 / RT-018 (wrong or dead network links), RT-012 (phone tab bar changes), RT-013 (403 on `/access/`), RT-014 (`/teach/grading/[id]` ignores the id), RT-016 (desktop Messages URL), LC-003 (plan buttons pretend), LC-004 (links ignore Enter), LC-007 (search dead), LC-010 ("Failed to fetch"), LC-013 (Download opens the Library), LC-014 (Saved posts), LC-015 (silent comments), LC-017 (fake media tools), LC-019 (Add Another Account), LC-002 (fake "Add to calendar"), V1-001.

## Most important things I found

| # | ID | Sev | Finding | Seen on |
|---|---|---|---|---|
| 1 | TC-007 | **P1** | **An assignment can't be set for a class.** The form has no class field; the API stores no class and shows the work to **every learner in every school the teacher belongs to** (both schools, all classes). "AUDIT TEST assignment (J1)" reached Daniel; the parent's API lists it too. | desktop + phone web |
| 2 | TC-001 | **P1** | **Term marks can't be saved for anyone in O-Level Mathematics.** Every "Save marks" returns 409 "A report card for this term is already published, so its marks are locked." The screen always re-sends Daniel's stored row, and Daniel's term report is published, so the whole class is blocked (Grace's new 15/60 was refused). | desktop + phone web |
| 3 | TC-002 | **P1** | **Double-clicking duplicates real records sent to people:** 2 identical assignments to every learner, 2 conversations plus 2 inbox notes to a parent, 2 "Message the family" notes, 2 draft lessons. Marking, register, marks, library and feedback are safe (one request or an upsert). | desktop web (phone uses the same handlers) |
| 4 | TC-006 | **P1** | **Learners never see the teacher's School Network feedback.** The review page promises "Each learner sees your feedback on their own answer." The API returns it to the learner, but no learner screen reads it; the card says "Answer sent. Your teacher will give feedback." forever. | desktop + phone web |
| 5 | TC-003 | **P1** | **A teacher has no way to ask learners a question or set a project.** "Ask My Learners" and "Create Project" open "Coming soon"; "Ask a Question: Get input from learners", "Find a Collaborator" and "Discover PD" do nothing. I had to post the question through the API. | desktop + phone web |
| 6 | TC-005 | P2 | **One attendance mark per learner per day across every class and school.** Saving the Lakeview register overwrote the Kampala Hill mark (Late → Absent, institution 1 → 2), and each class's register shows the others' marks as its own. | desktop web |
| 7 | TC-023 | P2 | **The marking page hides answers not stored under `essay`.** Submission 1 says "No written answer." although the API holds "Solved all 5 quadratic equations." The teacher marks blind. | desktop + phone web |
| 8 | TC-004 | P2 | **Teachers are offered "Answer" on a learner's question, and it fails** with 403 "You can't do that here. School Network keeps each level, class and school to its own people." | desktop + phone web |
| 9 | TC-008 | P2 | **Assignments can't be opened, edited, published later or deleted.** A draft can never be published. Home rows are inert and show no class or due date. | desktop + phone web |
| 10 | TC-010 | P2 | **"Prepare report cards" creates empty report cards** for learners with no marks (Grace, Samuel), says "Prepared 2 draft report cards", and doesn't mention the 2 it skipped. | desktop web |

What works well: the marking flow end to end (learner and parent see the mark and comment, 37.5 / 100 and 100 / 100 shown correctly, and a double-click updates one record), the register (persists; the parent sees "Sunday, Nov 8 · Late"), marks on a class with no published report (15 + 60 = 75 B, 12.5 + 50 = 62.5 C), report-card remarks, Library add and share (the learner sees the item), lesson plan → publish → meeting link (the learner sees it on Thu 12 Nov), messages to families (the parent sees them and their reply comes back with an inbox badge), answer feedback and edits (saved in the API), like / save / comment / follow / report, and every failure tested keeps the typed text.

## 1. Coverage

| Item | Desktop 1440×900 | Phone 390×844 (`isMobile`, touch) |
|---|---|---|
| Teacher routes from the brief, opened as TEACHER on the real build | **20 / 20** (21 URLs: `/messages/new` with and without a learner) | **20 / 20** |
| Interactive elements found (DOM + ARIA roles, visible) | **988** | **878** |
| Pointer-only elements with no role | 1 (the 40×20 visible track of the "Publish now" switch, `/new-assignment`) | 1 |
| First-level clicks (fresh load each; shell/footer clicked once; **every non-GET call aborted**, which doubles as the failure test) | **409** | **357** |
| Menus, sheets and tabs opened (second level) / controls inside clicked | **24** opened (1 trigger not found) / **49** | **22** opened (2 not found) / **53** |
| Distinct controls classified (identical repeats on a page merged) | **353** | **287** (372 table rows in all) |
| Keyboard: Tab reachability | 14 pages, **628 / 634** reached (the 6 not reached are disabled Send/Publish buttons and the switch's pointer-only track) | not applicable |
| Keyboard: activation | 14 controls × Enter and Space, then a state-based re-check of 8 (`kb2`, `kb3`) | not applicable |
| End-to-end journeys with real writes | 8 (section 3), with cross-role checks as STUDENT and PARENT at both widths | marks lock and messages re-checked on phone; cross-role at 390 |
| Failure simulation (`page.route` abort) | every write in the click pass, plus targeted: publish assignment, mark, register, marks, messages, feedback, lesson, family message | every write in the click pass |

Extra ids opened in the journeys: `/register/2`, `/register/3`, `/marks/2`, `/report/5` (draft), `/report/1`, `/learners/2`, `/learners/3`, `/network/questions/17`, `/messages/3`, `/messages/4`.

**Method.** Same as Agent 2, with the kit's Playwright and the system Chrome. For each control: fresh load, click (desktop) or tap (phone), record URL, reload, "Coming soon" / "not part of your account" text, sheets, toasts (`aria-live`), text added or removed, API calls, popups and errors (`EV/exercise-{1440,390}.jsonl`, `EV/exercise2-*.jsonl`). Persistence was then tested on purpose in the journeys: real writes, read back with `$K/api.sh TEACHER|STUDENT|PARENT GET …`, after a reload and after leaving and returning. Classification is automatic, then overridden by hand where a journey showed the truth (`EV/scripts/table.py` holds every override with its reason).

**Not covered, and why**
- **Installed web app (PWA), iOS, Android, 320 px and 1024/1920 widths:** not in my task. Every defect says "native not checked".
- **A learner outside the class (journey 1):** there is only one learner account, and all four seeded learners are in all three of Sarah's classes, so a negative check with a second learner was impossible. I settled it from the API rules and the data instead (TC-007).
- **Joining or hosting a live class:** nothing was live during the run (05:50–06:35 local); the next was 18:00. Only what the page offers was checked (TC-026).
- **Paying for a plan:** no card numbers; the buttons make no call anyway (LC-003).
- **Share** on posts: browser share sheet, not observable in automated Chrome (`not-verifiable`).
- **Sign out** as a teacher: not clicked (Agent 2 verified it; same component).
- **`/report/[id]` "Publish to the family":** leader-only; Sarah is a class teacher, so it isn't shown (correct).
- **Moderation of learners' posts by a teacher:** `GET /network/moderation/` is 403 for the teacher (Agent 1); no teacher control exists.

## 2. Results

### 2.1 Classification counts (distinct controls; repeats on a page merged)

| Class | Meaning | Desktop | Phone |
|---|---|---|---|
| works | Right action; saved where it should be | **225** | **192** |
| works-no-persist | Says or shows it worked, but it isn't kept or can't be seen again | **8** | **5** |
| dead | Does nothing | **28** | **19** |
| misleading | Does something other than its label says | **37** | **26** |
| coming-soon | Goes to a "Coming soon" page or says so honestly | **43** | **34** |
| disabled-ok | Honestly greyed out until valid | **7** | **6** |
| broken | Errors or refuses its main action | **3** | **3** |
| not-verifiable | Nothing observable here (share sheet) | **2** | **2** |
| **Total** | | **353** | **287** |

"broken" = `/marks/1` "Save marks" (TC-001) and "Answer" on learners' questions on `/network` and `/network/teaching` (TC-004). Most "coming-soon" rows are the footer (RT-007) and the School Network's teacher links (RT-008). Most "dead" rows are the network frame (hashtags, "Saved", "Explore PD", search, composer cards, "Add … to your calendar"). Persisted = **yes** was verified through the API for each write type in section 3; repeated controls share one code path (e.g. every "Like").

### 2.2 Control inventory

Columns: page or place (`›` = inside the sheet or tab opened by), control (`×N` = N identical controls), type (ARIA role), result at each width, whether the effect is saved (verified through the API: yes / no / n-a), keyboard (desktop: `yes (Tab reaches)` = reached by Tab and fired by Enter in the sample; `no (Enter ignored)` = role=link, LC-004; `Enter yes, Space no` for tabs and radio chips; `Space yes, Enter no` for the switch; `not tested` = page outside the keyboard sample), what it does with the evidence row, and the defect ID.

| # | Page / place | Control | Type | Desktop 1440 | Phone 390 | Persisted | Keyboard (desktop) | What it does / evidence | Defect |
|---|---|---|---|---|---|---|---|---|---|
| 1 | (every page: shell/footer) | Notifications ×5 | button | works | works | n-a | yes (Tab reaches) | Opens /inbox; shows a numeric badge when unread (1 after the parent replied) · `exercise-1440.jsonl #/#0` |  |
| 2 | (every page: shell/footer) | Teacher Mode. Switch mode ×3 | button | works | works | n-a | yes (Tab reaches) | Opens "Switch Your Role & School" (Teacher Mode, Add Another Account, Sign out) · `exercise-1440.jsonl #/#1` |  |
| 3 | (every page: shell/footer) | Home | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates · `exercise-1440.jsonl #/#2` |  |
| 4 | (every page: shell/footer) | Lessons | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates · `exercise-1440.jsonl #/#3` |  |
| 5 | (every page: shell/footer) | Messages | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates · `exercise-1440.jsonl #/#4` |  |
| 6 | (every page: shell/footer) | Marking | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates · `exercise-1440.jsonl #/#5` |  |
| 7 | (every page: shell/footer) | Library | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates · `exercise-1440.jsonl #/#6` |  |
| 8 | (every page: shell/footer) | Curriculum | menuitem | works | — (not on phone) | n-a | yes (Tab reaches) | Sidebar (desktop) / tab bar (phone) navigates · `exercise-1440.jsonl #/#7` |  |
| 9 | (every page: shell/footer) | Choose a plan | button | works | works | n-a | yes (Tab reaches) | Opens /plans · `exercise-1440.jsonl #/#9` |  |
| 10 | / | Form 3 Advanced Maths, See who needs you | button | works | works | n-a | yes (Tab reaches) | Opens /learners/{class} · `exercise-1440.jsonl #/#11` |  |
| 11 | / | O-Level Mathematics, See who needs you | button | works | works | n-a | yes (Tab reaches) | Opens /learners/{class} · `exercise-1440.jsonl #/#12` |  |
| 12 | / | O-Level Science, See who needs you | button | works | works | n-a | yes (Tab reaches) | Opens /learners/{class} · `exercise-1440.jsonl #/#13` |  |
| 13 | / | Form 3 Advanced Maths, S3 | button | works | works | n-a | yes (Tab reaches) | Opens /register/{class} · `exercise-1440.jsonl #/#14` |  |
| 14 | / | O-Level Mathematics, S2 | button | works | works | n-a | yes (Tab reaches) | Opens /register/{class} · `exercise-1440.jsonl #/#15` |  |
| 15 | / | O-Level Science, S2 | button | works | works | n-a | yes (Tab reaches) | Opens /register/{class} · `exercise-1440.jsonl #/#16` |  |
| 16 | / | Daniel Okello, Quadratic Equations – Problem Set 2 | button | works | works | n-a | yes (Tab reaches) | Opens /teach/grading?id={submission} on that submission (Enter and Space work) · `exercise-1440.jsonl #/#17` |  |
| 17 | / | Daniel Okello, Science Lab Report | button | works | works | n-a | yes (Tab reaches) | Opens /teach/grading?id={submission} on that submission (Enter and Space work) · `exercise-1440.jsonl #/#18` |  |
| 18 | / | Daniel Okello, Algebra Worksheet | button | works | works | n-a | yes (Tab reaches) | Opens /teach/grading?id={submission} on that submission (Enter and Space work) · `exercise-1440.jsonl #/#19` |  |
| 19 | / | New | button | works | works | n-a | yes (Tab reaches) | Opens /new-assignment (the only way in; assignment rows below it can't be opened) · `exercise-1440.jsonl #/#20` | TC-008 |
| 20 | / | Daniel Okello, Term 3 2026 · Published | button | works | works | n-a | yes (Tab reaches) | Opens /report/{id} · `exercise-1440.jsonl #/#21` |  |
| 21 | / | Mary N., Term 3 2026 · Published | button | works | works | n-a | yes (Tab reaches) | Opens /report/{id} · `exercise-1440.jsonl #/#22` |  |
| 22 | (every page: shell/footer) | Maple Online School Learning Without Borders, home | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#23` | RT-007 |
| 23 | (every page: shell/footer) | My Plan | link | misleading | misleading | n-a | no (Enter ignored) | Footer link to a learner page: "This page isn't part of your account" for a teacher (and "Coming soon" behind it) · `exercise-1440.jsonl #/#24` | RT-007 |
| 24 | (every page: shell/footer) | Subjects | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#25` | RT-007 |
| 25 | (every page: shell/footer) | Videos | link | misleading | misleading | n-a | no (Enter ignored) | Footer link to a learner page: "This page isn't part of your account" for a teacher (and "Coming soon" behind it) · `exercise-1440.jsonl #/#26` | RT-007 |
| 26 | (every page: shell/footer) | Assignments | link | misleading | misleading | n-a | no (Enter ignored) | Footer link to a learner page: "This page isn't part of your account" for a teacher (and "Coming soon" behind it) · `exercise-1440.jsonl #/#27` | RT-007 |
| 27 | (every page: shell/footer) | Progress | link | misleading | misleading | n-a | no (Enter ignored) | Footer link to a learner page: "This page isn't part of your account" for a teacher (and "Coming soon" behind it) · `exercise-1440.jsonl #/#28` | RT-007 |
| 28 | / | Library | link | works | works | n-a | no (Enter ignored) | Opens /learn/library · `exercise-1440.jsonl #/#29` |  |
| 29 | (every page: shell/footer) | Help Center | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#30` | RT-007 |
| 30 | (every page: shell/footer) | Contact Support | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#31` | RT-007 |
| 31 | (every page: shell/footer) | FAQs | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#32` | RT-007 |
| 32 | (every page: shell/footer) | Student Guides | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#33` | RT-007 |
| 33 | (every page: shell/footer) | Parent Guides | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#34` | RT-007 |
| 34 | (every page: shell/footer) | Learning Resources | link | works | works | n-a | no (Enter ignored) | Footer link to /learn/library ("Downloads" is mislabelled) · `exercise-1440.jsonl #/#35` | RT-007 |
| 35 | (every page: shell/footer) | Study Tips | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#36` | RT-007 |
| 36 | (every page: shell/footer) | Policies | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#37` | RT-007 |
| 37 | (every page: shell/footer) | Downloads | link | works | works | n-a | no (Enter ignored) | Footer link to /learn/library ("Downloads" is mislabelled) · `exercise-1440.jsonl #/#38` | RT-007 |
| 38 | (every page: shell/footer) | Announcements | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#39` | RT-007 |
| 39 | (every page: shell/footer) | About Maple | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#40` | RT-007 |
| 40 | (every page: shell/footer) | Our Educators | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#41` | RT-007 |
| 41 | (every page: shell/footer) | Careers | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#42` | RT-007 |
| 42 | (every page: shell/footer) | News & Updates | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#43` | RT-007 |
| 43 | (every page: shell/footer) | Email address for the newsletter | input:email | coming-soon | coming-soon | no | yes (Tab reaches) | Validates the address; says sign-up opens soon and nothing is saved (honest) · `exercise-1440.jsonl #/#44` |  |
| 44 | (every page: shell/footer) | Subscribe | button | coming-soon | coming-soon | no | yes (Tab reaches) | Validates the address; says sign-up opens soon and nothing is saved (honest) · `exercise-1440.jsonl #/#45` |  |
| 45 | (every page: shell/footer) | Get it on Google Play | link | coming-soon | coming-soon | n-a | no (Enter ignored) | "The Maple app is coming … soon" (honest) · `exercise-1440.jsonl #/#46` |  |
| 46 | (every page: shell/footer) | Download on the App Store | link | coming-soon | coming-soon | n-a | no (Enter ignored) | "The Maple app is coming … soon" (honest) · `exercise-1440.jsonl #/#47` |  |
| 47 | (every page: shell/footer) | Privacy Policy | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#48` | RT-007 |
| 48 | (every page: shell/footer) | Terms of Service | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#49` | RT-007 |
| 49 | (every page: shell/footer) | Cookie Settings | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#50` | RT-007 |
| 50 | (every page: shell/footer) | Accessibility | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/#51` | RT-007 |
| 51 | (every page: shell/footer) | Language: English. Change language | button | works | works | n-a | yes (Tab reaches) | Opens the language menu; other languages "Coming soon" · `exercise-1440.jsonl #/#52` |  |
| 52 | /curriculum | Nursery | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise-1440.jsonl #/curriculum#11` |  |
| 53 | /curriculum | Primary | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise-1440.jsonl #/curriculum#12` |  |
| 54 | /curriculum | Lower Secondary | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise-1440.jsonl #/curriculum#13` |  |
| 55 | /curriculum | Advanced Secondary | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise-1440.jsonl #/curriculum#14` |  |
| 56 | /curriculum | P1 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise-1440.jsonl #/curriculum#15` |  |
| 57 | /curriculum | P2 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise-1440.jsonl #/curriculum#16` |  |
| 58 | /curriculum | P3 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise-1440.jsonl #/curriculum#17` |  |
| 59 | /curriculum | P4 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise-1440.jsonl #/curriculum#18` |  |
| 60 | /curriculum | P5 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise-1440.jsonl #/curriculum#19` |  |
| 61 | /curriculum | P6 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise-1440.jsonl #/curriculum#20` |  |
| 62 | /curriculum | P7 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise-1440.jsonl #/curriculum#21` |  |
| 63 | (every page: shell/footer) | Back | link | works | works | n-a | no (Enter ignored) | Goes back · `exercise-1440.jsonl #/inbox#10` |  |
| 64 | /more | Library | button | works | works | n-a | not tested | Opens the page · `exercise-1440.jsonl #/more#11` |  |
| 65 | /more | Curriculum | button | works | works | n-a | not tested | Opens the page · `exercise-1440.jsonl #/more#12` |  |
| 66 | /plans | Maple home | link | works | — (not on phone) | n-a | no (Enter ignored) | Plans page has its own top bar; navigates (role=link: Enter ignored) · `exercise-1440.jsonl #/plans#0` | LC-004 |
| 67 | /plans | Search subjects, lessons, past papers, and more... | search | coming-soon | — (not on phone) | n-a | yes (Tab reaches) | Top-bar search opens /learn/explore: "Coming soon" under "not part of your account" · `exercise-1440.jsonl #/plans#1` | LC-007 |
| 68 | /plans | Home | link | works | — (not on phone) | n-a | no (Enter ignored) | Plans page has its own top bar; navigates (role=link: Enter ignored) · `exercise-1440.jsonl #/plans#2` | LC-004 |
| 69 | /plans | Lessons | link | works | — (not on phone) | n-a | no (Enter ignored) | Plans page has its own top bar; navigates (role=link: Enter ignored) · `exercise-1440.jsonl #/plans#3` | LC-004 |
| 70 | /plans | Messages | link | works | — (not on phone) | n-a | no (Enter ignored) | Plans page has its own top bar; navigates (role=link: Enter ignored) · `exercise-1440.jsonl #/plans#4` | LC-004 |
| 71 | /plans | Marking | link | works | — (not on phone) | n-a | no (Enter ignored) | Plans page has its own top bar; navigates (role=link: Enter ignored) · `exercise-1440.jsonl #/plans#5` | LC-004 |
| 72 | /plans | Curriculum | link | works | — (not on phone) | n-a | no (Enter ignored) | Plans page has its own top bar; navigates (role=link: Enter ignored) · `exercise-1440.jsonl #/plans#7` | LC-004 |
| 73 | /plans | Choose Teacher Pro | button | misleading | — (not on phone) | no | yes (Tab reaches) | No API call; toast "Paying for a plan opens once mobile money is connected. Nothing has been charged. Everything is open again. (Sample payment.)" · `exercise-1440.jsonl #/plans#8` | LC-003 |
| 74 | /plans | Choose Studio Plus | button | misleading | — (not on phone) | no | yes (Tab reaches) | No API call; toast "Paying for a plan opens once mobile money is connected. Nothing has been charged. Everything is open again. (Sample payment.)" · `exercise-1440.jsonl #/plans#9` | LC-003 |
| 75 | /plans | Continue in Teacher Mode Browse, explore and use free resources while  | button | works | — (not on phone) | n-a | yes (Tab reaches) | Goes to the teacher home · `exercise-1440.jsonl #/plans#10` |  |
| 76 | /plans | Need more time? Request a short extension | button | misleading | — (not on phone) | no | yes (Tab reaches) | No API call; toast "We've asked for a short extension… (Sample.)" · `exercise-1440.jsonl #/plans#11` | LC-003 |
| 77 | /learn/library | Search the library | input:text | works | works | n-a | yes (Tab reaches) | Searches ("AUDIT TEST library item" found after it was added) · `exercise-1440.jsonl #/learn/library#10` |  |
| 78 | /learn/library | Open Basic Algebra | button | works | works | no | yes (Tab reaches) | Opens the item's external link in a new tab (design data: maple.school PDFs) · `exercise-1440.jsonl #/learn/library#11` |  |
| 79 | /learn/library | Open Fractions and Decimals | button | works | works | no | yes (Tab reaches) | Opens the item's external link in a new tab (design data: maple.school PDFs) · `exercise-1440.jsonl #/learn/library#12` |  |
| 80 | /learn/library | Open Our Environment | button | works | works | no | yes (Tab reaches) | Opens the item's external link in a new tab (design data: maple.school PDFs) · `exercise-1440.jsonl #/learn/library#13` |  |
| 81 | /learn/library | Title | input:text | works | works | yes | yes (Tab reaches) | Add-item fields; "Give the item a title." / "Enter a web address starting with http:// or https://." · `exercise-1440.jsonl #/learn/library#14` |  |
| 82 | /learn/library | Web address | input:url | works | works | yes | yes (Tab reaches) | Add-item fields; "Give the item a title." / "Enter a web address starting with http:// or https://." · `exercise-1440.jsonl #/learn/library#15` |  |
| 83 | /learn/library | Notes | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#16` | TC-021 |
| 84 | /learn/library | Video | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#17` | TC-021 |
| 85 | /learn/library | Past paper | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#18` | TC-021 |
| 86 | /learn/library | Textbook | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#19` | TC-021 |
| 87 | /learn/library | Worksheet | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#20` | TC-021 |
| 88 | /learn/library | Kampala Hill School library | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#21` | TC-021 |
| 89 | /learn/library | Lakeview International School library | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#22` | TC-021 |
| 90 | /learn/library | Only me | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#23` | TC-021 |
| 91 | /learn/library | All Maple learners (after review) | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#24` | TC-021 |
| 92 | /learn/library | Add | button | works | works | yes | yes (Tab reaches) | POST /library/items/ (verified item dab8abf5…, published to Kampala Hill library); double-click → one POST; "Added “…”." · `exercise-1440.jsonl #/learn/library#25` |  |
| 93 | /learn/library | Basic Algebra | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#26` | TC-021 |
| 94 | /learn/library | Fractions and Decimals | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#27` | TC-021 |
| 95 | /learn/library | Our Environment | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#28` | TC-021 |
| 96 | /learn/library | Form 3 Advanced Maths | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#29` | TC-021 |
| 97 | /learn/library | O-Level Mathematics | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#30` | TC-021 |
| 98 | /learn/library | O-Level Science | radio | works | works | yes | Enter yes, Space no | Choice chip; selection used by Add/Share (no aria-checked; Space ignored) · `exercise-1440.jsonl #/learn/library#31` | TC-021 |
| 99 | /learn/library | Due date (YYYY-MM-DD, optional) | input:text | works | works | yes | yes (Tab reaches) | YYYY-MM-DD only ("20/11/2026" → "Write the date as YYYY-MM-DD.") · `exercise-1440.jsonl #/learn/library#32` | TC-020 |
| 100 | /learn/library | Share | button | works | works | yes | yes (Tab reaches) | POST /library/items/{id}/share/ → "Shared with 4 students."; learner API /library/assigned/ and learner Library show it · `exercise-1440.jsonl #/learn/library#33` |  |
| 101 | /learn/live | Form 3 Advanced Maths | radio | works | works | yes | Enter yes, Space no | Class chip for the lesson (Enter selects, Space doesn't; no aria-checked) · `exercise-1440.jsonl #/learn/live#10` | TC-021 |
| 102 | /learn/live | O-Level Mathematics | radio | works | works | yes | Enter yes, Space no | Class chip for the lesson (Enter selects, Space doesn't; no aria-checked) · `exercise-1440.jsonl #/learn/live#11` | TC-021 |
| 103 | /learn/live | O-Level Science | radio | works | works | yes | Enter yes, Space no | Class chip for the lesson (Enter selects, Space doesn't; no aria-checked) · `exercise-1440.jsonl #/learn/live#12` | TC-021 |
| 104 | /learn/live | Title | input:text | works | works | yes | yes (Tab reaches) | Lesson fields; bad date/time rejected, but a PAST date is accepted · `exercise-1440.jsonl #/learn/live#13` | TC-012 |
| 105 | /learn/live | Date (YYYY-MM-DD) | input:text | works | works | yes | yes (Tab reaches) | Lesson fields; bad date/time rejected, but a PAST date is accepted · `exercise-1440.jsonl #/learn/live#14` | TC-012 |
| 106 | /learn/live | Time (HH:MM) | input:text | works | works | yes | yes (Tab reaches) | Lesson fields; bad date/time rejected, but a PAST date is accepted · `exercise-1440.jsonl #/learn/live#15` | TC-012 |
| 107 | /learn/live | Save as draft | button | works | works | yes | yes (Tab reaches) | POST /lessons/lesson/ (verified 12, 13); double-click → TWO drafts; past date (2026-11-01) saved as lesson 11, which then appears nowhere · `exercise-1440.jsonl #/learn/live#16` | TC-002, TC-012 |
| 108 | /learners/1 | Start a conversation ×8 | button | works | works | n-a | yes (Tab reaches) | Opens /messages/new?student=… · `exercise-1440.jsonl #/learners/1#12` |  |
| 109 | /learners/1 | Message the family ×8 | button | works | works | yes | yes (Tab reaches) | Opens the box; Send → POST /insights/interventions/ + a note in the parent's inbox (verified 42, 43); double-click sends it TWICE · `exercise-1440.jsonl #/learners/1#13` | TC-002 |
| 110 | /learners/1 | Log a meeting ×8 | button | works | works | yes | yes (Tab reaches) | Opens a box; Save → same intervention API (failure shows "Failed to fetch") · `exercise-1440.jsonl #/learners/1#14` | LC-010 |
| 111 | /learners/1 | Set catch-up work ×8 | button | misleading | misleading | yes | yes (Tab reaches) | Saves a log entry (intervention 3, "Saved."); no work is set: the learner gets no assignment and no notification · `exercise-1440.jsonl #/learners/1#15` | TC-014 |
| 112 | /learners/1 | Add a note ×8 | button | works | works | yes | yes (Tab reaches) | Opens a box; Save → same intervention API (failure shows "Failed to fetch") · `exercise-1440.jsonl #/learners/1#16` | LC-010 |
| 113 | /marks/1 | Classwork /20 ×8 | input:text | works | works | no | yes (Tab reaches) | Mark fields; range check works ("Classwork must be 0–20…") · `exercise-1440.jsonl #/marks/1#12` | TC-001 |
| 114 | /marks/1 | Exam /80 ×8 | input:text | works | works | no | yes (Tab reaches) | Mark fields; range check works ("Classwork must be 0–20…") · `exercise-1440.jsonl #/marks/1#13` | TC-001 |
| 115 | /marks/1 | Save marks | button | broken | broken | no | yes (Tab reaches) | Always 409 "A report card for this term is already published, so its marks are locked." for this class: the screen re-sends Daniel's locked row, so no learner's mark can be saved (works on /marks/2) · `exercise-1440.jsonl #/marks/1#20` | TC-001 |
| 116 | /marks/1 | Prepare report cards | button | misleading | misleading | yes | yes (Tab reaches) | POST generate: made 2 EMPTY draft report cards (Grace, Samuel: no marks); message ignores the 2 skipped published ones · `exercise-1440.jsonl #/marks/1#21` | TC-010 |
| 117 | /register/1 | Daniel Okello | button | works | works | yes | yes (Tab reaches) | Cycles Present → Late → Absent → Absent (excused); Enter and Space work · `exercise-1440.jsonl #/register/1#12` |  |
| 118 | /register/1 | Grace N. | button | works | works | yes | yes (Tab reaches) | Cycles Present → Late → Absent → Absent (excused); Enter and Space work · `exercise-1440.jsonl #/register/1#13` |  |
| 119 | /register/1 | Mary N. | button | works | works | yes | yes (Tab reaches) | Cycles Present → Late → Absent → Absent (excused); Enter and Space work · `exercise-1440.jsonl #/register/1#14` |  |
| 120 | /register/1 | Samuel N. | button | works | works | yes | yes (Tab reaches) | Cycles Present → Late → Absent → Absent (excused); Enter and Space work · `exercise-1440.jsonl #/register/1#15` |  |
| 121 | /register/1 | Save register | button | works | works | yes | yes (Tab reaches) | POST /attendance/daily/ saves every learner (verified 55–59); persists on reload; parent sees it; BUT one mark per learner per day across all classes and schools: another class's register overwrites it · `exercise-1440.jsonl #/register/1#16` | TC-005 |
| 122 | /register/1 | Term marks and report cards | button | works | works | n-a | yes (Tab reaches) | Opens /marks/1 · `exercise-1440.jsonl #/register/1#17` |  |
| 123 | /messages | New conversation | button | misleading | misleading | n-a | yes (Tab reaches) | Opens /messages/new: "Start from a learner" with no way to pick one (no link to a class) · `exercise-1440.jsonl #/messages#11` | TC-013 |
| 124 | /messages | All Messages, 1 | tab | works | — (not on phone) | n-a | Enter yes, Space no | Already selected · `exercise-1440.jsonl #/messages#12` |  |
| 125 | /messages | Unread | tab | works-no-persist | — (not on phone) | no | Enter yes, Space no | Folder works, but read state and stars live in memory only (lost on reload); desktop auto-opens the newest thread so Unread never counts it · `exercise-1440.jsonl #/messages#13` | TC-011 |
| 126 | /messages | Starred | tab | works-no-persist | — (not on phone) | no | Enter yes, Space no | Folder works, but read state and stars live in memory only (lost on reload); desktop auto-opens the newest thread so Unread never counts it · `exercise-1440.jsonl #/messages#14` | TC-011 |
| 127 | /messages | Academic | tab | dead | — (not on phone) | n-a | Enter yes, Space no | Always "Nothing in … yet.": the API sends no topic or archive field (view.ts:48) · `exercise-1440.jsonl #/messages#15` | TC-011 |
| 128 | /messages | Admissions | tab | dead | — (not on phone) | n-a | Enter yes, Space no | Always "Nothing in … yet.": the API sends no topic or archive field (view.ts:48) · `exercise-1440.jsonl #/messages#16` | TC-011 |
| 129 | /messages | Events | tab | dead | — (not on phone) | n-a | Enter yes, Space no | Always "Nothing in … yet.": the API sends no topic or archive field (view.ts:48) · `exercise-1440.jsonl #/messages#17` | TC-011 |
| 130 | (every page: shell/footer) | Announcements | tab | coming-soon | — (not on phone) | n-a | Enter yes, Space no | Footer link to a "Coming soon" page · `exercise-1440.jsonl #/messages#18` | RT-007 |
| 131 | /messages | Archived | tab | dead | — (not on phone) | n-a | Enter yes, Space no | Always "Nothing in … yet.": the API sends no topic or archive field (view.ts:48) · `exercise-1440.jsonl #/messages#19` | TC-011 |
| 132 | /messages | Search conversations | search | works | works | n-a | yes (Tab reaches) | Filters ("weekly" → Mary's thread; none → "No conversations match …") · `exercise-1440.jsonl #/messages#20` |  |
| 133 | /messages | Mary’s weekly progress. Grace Namukasa: Thank you! We are practising 1 | button | works | — (not on phone) | n-a | yes (Tab reaches) | Opens the conversation (desktop: in the pane, URL unchanged, RT-016; phone: /messages/{id}) · `exercise-1440.jsonl #/messages#21` | RT-016 |
| 134 | /messages | Star this conversation | button | works-no-persist | — (not on phone) | no | yes (Tab reaches) | Toggles the star for this visit only (marks.ts: "Kept for this visit only") · `exercise-1440.jsonl #/messages#22` | TC-011 |
| 135 | /messages | Reply | input:text | works | — (not on phone) | yes | yes (Tab reaches) | Enter sends; POST threads/1/messages/ (verified, parent sees it); failure shows "Failed to fetch" · `exercise-1440.jsonl #/messages#23` | LC-010 |
| 136 | /messages | Send | button | disabled-ok | — (not on phone) | yes | yes (Tab reaches) | Disabled until text is typed; sends (verified) · `exercise-1440.jsonl #/messages#24` |  |
| 137 | /messages/1 | Back to messages | button | works | works | n-a | not tested | Back to the list · `exercise-1440.jsonl #/messages/1#10` |  |
| 138 | /messages/1 | Star this conversation | button | works-no-persist | works-no-persist | no | not tested | Toggles the star for this visit only (marks.ts: "Kept for this visit only") · `exercise-1440.jsonl #/messages/1#11` | TC-011 |
| 139 | /messages/1 | Reply | input:text | works | works | yes | not tested | Enter sends; POST threads/1/messages/ (verified, parent sees it); failure shows "Failed to fetch" · `exercise-1440.jsonl #/messages/1#12` | LC-010 |
| 140 | /messages/1 | Send | button | disabled-ok | disabled-ok | yes | not tested | Disabled until text is typed; sends (verified) · `exercise-1440.jsonl #/messages/1#13` |  |
| 141 | /messages/new?student=1&name=Daniel%20Okello | Subject | input:text | works | works | yes | yes (Tab reaches) | Compose fields; kept after a failed send · `exercise-1440.jsonl #/messages/new?student=1&name=Daniel%20Okello#12` |  |
| 142 | /messages/new?student=1&name=Daniel%20Okello | Message | textarea | works | works | yes | yes (Tab reaches) | Compose fields; kept after a failed send · `exercise-1440.jsonl #/messages/new?student=1&name=Daniel%20Okello#13` |  |
| 143 | /messages/new?student=1&name=Daniel%20Okello | Send | button | disabled-ok | disabled-ok | yes | yes (Tab reaches) | Disabled until text is typed; sends (verified) · `exercise-1440.jsonl #/messages/new?student=1&name=Daniel%20Okello#14` |  |
| 144 | /network | Home Feed | link | works | — (not on phone) | n-a | not tested | Already selected · `exercise-1440.jsonl #/network#1` |  |
| 145 | /network | My Network | link | works | — (not on phone) | n-a | not tested | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network#2` | LC-004 |
| 146 | /network | Q&A with Learners | link | works | — (not on phone) | n-a | not tested | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network#3` | LC-004 |
| 147 | /network | Resources | link | coming-soon | — (not on phone) | n-a | not tested | Opens a "Coming soon" teacher page (/teach/assignments/new, /teach/library, /teach/calendar) · `exercise-1440.jsonl #/network#4` | RT-008 |
| 148 | /network | Teaching Ideas | link | works | — (not on phone) | n-a | not tested | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network#5` | LC-004 |
| 149 | /network | Collaborations | link | works | — (not on phone) | n-a | not tested | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network#6` | LC-004 |
| 150 | /network | Professional Development | link | works | — (not on phone) | n-a | not tested | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network#7` | LC-004 |
| 151 | /network | Events & Webinars | link | coming-soon | — (not on phone) | n-a | not tested | Opens a "Coming soon" teacher page (/teach/assignments/new, /teach/library, /teach/calendar) · `exercise-1440.jsonl #/network#8` | RT-008 |
| 152 | /network | Opportunities | link | misleading | — (not on phone) | n-a | not tested | Opens /learn/schools: "This page isn't part of your account" for a teacher · `exercise-1440.jsonl #/network#9` | RT-018 |
| 153 | /network | My School | link | misleading | — (not on phone) | n-a | not tested | Opens /learn/schools: "This page isn't part of your account" for a teacher · `exercise-1440.jsonl #/network#10` | RT-018 |
| 154 | /network | My Classes | link | coming-soon | — (not on phone) | n-a | not tested | Opens /teach/learners ("Coming soon") · `exercise-1440.jsonl #/network#11` | RT-008 |
| 155 | /network | Learning Analytics | link | misleading | — (not on phone) | n-a | not tested | Opens Marking (/teach/grading), not analytics · `exercise-1440.jsonl #/network#13` | RT-018 |
| 156 | /network | Saved | link | dead | — (not on phone) | n-a | not tested | Does nothing · `exercise-1440.jsonl #/network#14` | LC-014 |
| 157 | /network | Explore PD | button | dead | — (not on phone) | n-a | not tested | Nothing happens · `exercise-1440.jsonl #/network#15` | RT-018 |
| 158 | /network | Search for schools, teachers, resources, posts, or opportunities... | search | dead | — (not on phone) | n-a | not tested | Typing + Enter does nothing · `exercise-1440.jsonl #/network#16` | LC-007 |
| 159 | /network | Messages | button | works | — (not on phone) | n-a | not tested | Opens /messages · `exercise-1440.jsonl #/network#18` |  |
| 160 | /network | Create | button | works | — (not on phone) | yes | not tested | Opens "Create a post"; Post → POST /network/posts/ kind=post scope=teachers (verified 18, published); double-click → one POST; not shown under "Teaching Ideas" · `exercise-1440.jsonl #/network#19` | TC-017 |
| 161 | /network | Ask a Question: Get input from learners | button | dead | dead | n-a | not tested | Composer cards: nothing happens (they route to /network, the page itself) · `exercise-1440.jsonl #/network#20` | TC-003 |
| 162 | /network | Share a Resource: Notes, plans, tools & more | button | coming-soon | coming-soon | n-a | not tested | Opens /teach/library ("Coming soon") · `exercise-1440.jsonl #/network#21` | TC-003 |
| 163 | /network | Post a Teaching Idea: Strategies, classroom tips | button | dead | dead | n-a | not tested | Composer cards: nothing happens (they route to /network, the page itself) · `exercise-1440.jsonl #/network#22` | TC-003 |
| 164 | /network | Find a Collaborator: Co-teach, research, projects | button | dead | dead | n-a | not tested | Composer cards: nothing happens (they route to /network, the page itself) · `exercise-1440.jsonl #/network#23` | TC-003 |
| 165 | /network | Discover PD: Webinars, courses, insights | button | dead | dead | n-a | not tested | Composer cards: nothing happens (they route to /network, the page itself) · `exercise-1440.jsonl #/network#24` | TC-003 |
| 166 | /network | Share a tip, resource, question or classroom idea... | button | works | works | yes | not tested | Opens "Create a post"; Post → POST /network/posts/ kind=post scope=teachers (verified 18, published); double-click → one POST; not shown under "Teaching Ideas" · `exercise-1440.jsonl #/network#25` | TC-017 |
| 167 | /network | Add image | button | misleading | — (not on phone) | n-a | not tested | All four media tools just open the text-only composer · `exercise-1440.jsonl #/network#26` | LC-017 |
| 168 | /network | Add play | button | misleading | — (not on phone) | n-a | not tested | All four media tools just open the text-only composer · `exercise-1440.jsonl #/network#27` | LC-017 |
| 169 | /network | Add calendar | button | misleading | — (not on phone) | n-a | not tested | All four media tools just open the text-only composer · `exercise-1440.jsonl #/network#28` | LC-017 |
| 170 | /network | Add chart | button | misleading | — (not on phone) | n-a | not tested | All four media tools just open the text-only composer · `exercise-1440.jsonl #/network#29` | LC-017 |
| 171 | /network | Post | button | works | works | yes | not tested | Opens "Create a post"; Post → POST /network/posts/ kind=post scope=teachers (verified 18, published); double-click → one POST; not shown under "Teaching Ideas" · `exercise-1440.jsonl #/network#30` | TC-017 |
| 172 | /network | For You | tab | works | works | n-a | not tested | Already selected · `exercise-1440.jsonl #/network#31` |  |
| 173 | /network | From Learners | tab | works | works | n-a | not tested | Tab filters the feed · `exercise-1440.jsonl #/network#32` |  |
| 174 | /network | Teaching Ideas | tab | works | works | n-a | not tested | Tab filters the feed · `exercise-1440.jsonl #/network#33` |  |
| 175 | /network | Resources | tab | works | works | n-a | not tested | Tab filters the feed · `exercise-1440.jsonl #/network#34` |  |
| 176 | /network | Collaborations | tab | works | works | n-a | not tested | Tab filters the feed · `exercise-1440.jsonl #/network#35` |  |
| 177 | /network | My School | tab | misleading | misleading | n-a | not tested | Opens /learn/schools: "This page isn't part of your account" for a teacher · `exercise-1440.jsonl #/network#36` | RT-018 |
| 178 | /network | Show: All Posts | button | dead | dead | n-a | not tested | Nothing happens · `exercise-1440.jsonl #/network#37` | RT-018 |
| 179 | /network | More for this post by Sarah N. ×10 | button | works | works | yes | not tested | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network#38` | TC-019 |
| 180 | /network | View & Give Feedback | button | works | works | n-a | not tested | Opens /network/questions/{id} (Enter and Space work) · `exercise-1440.jsonl #/network#39` |  |
| 181 | /network | Like ×20 | button | works | works | yes | not tested | PUT/DELETE reactions/like (verified post 14); double-click on→off consistent; failure reverts · `exercise-1440.jsonl #/network#40` | LC-010 |
| 182 | /network | Comment ×26 | button | works | works | yes | not tested | Opens "Add a comment"; Send → POST comments (verified id 2, published) with no confirmation or count change · `exercise-1440.jsonl #/network#41` | LC-015 |
| 183 | /network | Share ×26 | button | not-verifiable | not-verifiable | n-a | not tested | Browser share sheet; nothing observable in automated Chrome · `exercise-1440.jsonl #/network#42` |  |
| 184 | /network | Save ×26 | button | works-no-persist | works-no-persist | yes | not tested | PUT reactions/save (verified post 14), but no screen lists saved posts ("Saved" link dead) · `exercise-1440.jsonl #/network#43` | LC-014 |
| 185 | /network | Download Think-Pair-Share: Classroom Guide (PDF), 1.4 MB | button | misleading | misleading | n-a | not tested | Opens /learn/library, not the file · `exercise-1440.jsonl #/network#45` | LC-013 |
| 186 | /network | Liked ×6 | button | works | works | yes | not tested | PUT/DELETE reactions/like (verified post 14); double-click on→off consistent; failure reverts · `exercise-1440.jsonl #/network#46` | LC-010 |
| 187 | /network | More for this post by Mary N. | button | works | works | yes | not tested | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network#55` | TC-019 |
| 188 | /network | Download The Water Cycle – Simple Notes (PDF), 850 KB | button | misleading | misleading | n-a | not tested | Opens /learn/library, not the file · `exercise-1440.jsonl #/network#56` | LC-013 |
| 189 | /network | Download Ecosystems: Revision Notes (PDF), 1.2 MB | button | misleading | misleading | n-a | not tested | Opens /learn/library, not the file · `exercise-1440.jsonl #/network#62` | LC-013 |
| 190 | /network | Download Fractions Activity Guide (PDF), 1.2 MB | button | misleading | misleading | n-a | not tested | Opens /learn/library, not the file · `exercise-1440.jsonl #/network#68` | LC-013 |
| 191 | /network | More for this post by Grace N. | button | works | works | yes | not tested | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network#73` | TC-019 |
| 192 | /network | Answer | button | broken | broken | no | not tested | Offered on a learner's question; Send → 403 "You can't do that here. School Network keeps each level, class and school to its own people." Teachers can't answer learners · `exercise-1440.jsonl #/network#74` | TC-004 |
| 193 | /network | Follow ×12 | button | works | works | yes | not tested | PUT /network/schools/{id}/follow/ (verified school 5) · `exercise-1440.jsonl #/network#75` |  |
| 194 | /network | More for this post by Kampala Hill School ×6 | button | works | works | yes | not tested | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network#76` | TC-019 |
| 195 | /network | More for this post by Riverside High School | button | works | works | yes | not tested | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network#82` | TC-019 |
| 196 | /network | Apply Now | button | misleading | misleading | n-a | not tested | Vacancy "Apply Now" opens Messages, where a teacher can only write to a learner's family: no way to apply · `exercise-1440.jsonl #/network#95` | TC-016 |
| 197 | /network | More for this post by Lakeview International School | button | works | works | yes | not tested | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network#101` | TC-019 |
| 198 | /network | More for this post by Greenhill Academy | button | works | works | yes | not tested | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network#107` | TC-019 |
| 199 | /network | More for this post by Amina Kato | button | works | works | yes | not tested | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network#112` | TC-019 |
| 200 | /network | See all: Upcoming Events | link | misleading | misleading | n-a | not tested | Opens /learn/schools: "This page isn't part of your account" for a teacher · `exercise-1440.jsonl #/network#117` | RT-018 |
| 201 | /network | Add Open Day to your calendar | button | dead | dead | no | not tested | Nothing happens for the teacher (learner sees a fake "added", LC-002) · `exercise-1440.jsonl #/network#118` | LC-002 |
| 202 | /network | Add Inter-School Science Fair to your calendar | button | dead | dead | no | not tested | Nothing happens for the teacher (learner sees a fake "added", LC-002) · `exercise-1440.jsonl #/network#119` | LC-002 |
| 203 | /network | Add Using Projects to Build Problem-Solving Skills to your calendar | button | dead | dead | no | not tested | Nothing happens for the teacher (learner sees a fake "added", LC-002) · `exercise-1440.jsonl #/network#120` | LC-002 |
| 204 | /network | See all: Teaching Opportunities | link | misleading | misleading | n-a | not tested | Opens /learn/schools: "This page isn't part of your account" for a teacher · `exercise-1440.jsonl #/network#121` | RT-018 |
| 205 | /network | Mathematics Teacher (Secondary), Kampala Hill School | link | dead | dead | n-a | not tested | Rail vacancy: nothing on /network, opens /network on /network/teaching · `exercise-1440.jsonl #/network#122` | TC-016 |
| 206 | /network | See all: Popular in Teaching | link | misleading | misleading | n-a | not tested | Opens /learn/schools: "This page isn't part of your account" for a teacher · `exercise-1440.jsonl #/network#123` | RT-018 |
| 207 | /network | #STEMEducation, 3 posts | link | dead | dead | n-a | not tested | Hashtags do nothing · `exercise-1440.jsonl #/network#124` | RT-018 |
| 208 | /network | #LearnerEngagement, 1 post | link | dead | dead | n-a | not tested | Hashtags do nothing · `exercise-1440.jsonl #/network#125` | RT-018 |
| 209 | /network | #ClassroomManagement, 1 post | link | dead | dead | n-a | not tested | Hashtags do nothing · `exercise-1440.jsonl #/network#126` | RT-018 |
| 210 | /network | #SchoolInnovation, 1 post | link | dead | dead | n-a | not tested | Hashtags do nothing · `exercise-1440.jsonl #/network#127` | RT-018 |
| 211 | /network | #LearnerLeadership, 1 post | link | dead | dead | n-a | not tested | Hashtags do nothing · `exercise-1440.jsonl #/network#128` | RT-018 |
| 212 | /network/teaching | Home | link | works | — (not on phone) | n-a | no (Enter ignored) | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network/teaching#1` | LC-004 |
| 213 | /network/teaching | My Classes | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens /teach/learners ("Coming soon") · `exercise-1440.jsonl #/network/teaching#2` | RT-008 |
| 214 | /network/teaching | Q&A with Learners, 1 new | link | works | — (not on phone) | n-a | no (Enter ignored) | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network/teaching#3` | LC-004 |
| 215 | /network/teaching | Projects & Assignments | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens a "Coming soon" teacher page (/teach/assignments/new, /teach/library, /teach/calendar) · `exercise-1440.jsonl #/network/teaching#4` | RT-008 |
| 216 | /network/teaching | Teaching Ideas | link | works | — (not on phone) | n-a | no (Enter ignored) | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network/teaching#5` | LC-004 |
| 217 | /network/teaching | Resources Library | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens a "Coming soon" teacher page (/teach/assignments/new, /teach/library, /teach/calendar) · `exercise-1440.jsonl #/network/teaching#6` | RT-008 |
| 218 | /network/teaching | Collaborations | link | works | — (not on phone) | n-a | no (Enter ignored) | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network/teaching#7` | LC-004 |
| 219 | /network/teaching | Professional Development | link | works | — (not on phone) | n-a | no (Enter ignored) | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network/teaching#8` | LC-004 |
| 220 | /network/teaching | Teaching Opportunities | link | misleading | — (not on phone) | n-a | no (Enter ignored) | Opens /learn/schools: "This page isn't part of your account" for a teacher · `exercise-1440.jsonl #/network/teaching#9` | RT-018 |
| 221 | /network/teaching | Events | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens a "Coming soon" teacher page (/teach/assignments/new, /teach/library, /teach/calendar) · `exercise-1440.jsonl #/network/teaching#10` | RT-008 |
| 222 | /network/teaching | Messages, 1 new | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens /messages · `exercise-1440.jsonl #/network/teaching#11` |  |
| 223 | /network/teaching | Search learners, teachers, resources... | search | dead | — (not on phone) | n-a | yes (Tab reaches) | Typing + Enter does nothing · `exercise-1440.jsonl #/network/teaching#12` | LC-007 |
| 224 | /network/teaching | Messages | button | works | — (not on phone) | n-a | yes (Tab reaches) | Opens /messages · `exercise-1440.jsonl #/network/teaching#14` |  |
| 225 | /network/teaching | Ask My Learners: (Question / Quiz) | button | coming-soon | coming-soon | n-a | yes (Tab reaches) | Opens /teach/assignments/new ("Coming soon"): there is no way to ask learners a question or set a project · `exercise-1440.jsonl #/network/teaching#15` | TC-003 |
| 226 | /network/teaching | Create Project: (Class or Level) | button | coming-soon | coming-soon | n-a | yes (Tab reaches) | Opens /teach/assignments/new ("Coming soon"): there is no way to ask learners a question or set a project · `exercise-1440.jsonl #/network/teaching#16` | TC-003 |
| 227 | /network/teaching | Share a Resource: (Notes, Worksheets, Video) | button | coming-soon | coming-soon | n-a | yes (Tab reaches) | Opens /teach/library ("Coming soon") · `exercise-1440.jsonl #/network/teaching#17` | TC-003 |
| 228 | /network/teaching | Post a Teaching Idea: (Method, Tip, Strategy) | button | misleading | misleading | n-a | yes (Tab reaches) | Opens the /network feed; no idea/collaboration form · `exercise-1440.jsonl #/network/teaching#18` | TC-003 |
| 229 | /network/teaching | Collaborate: (With Teachers) | button | misleading | misleading | n-a | yes (Tab reaches) | Opens the /network feed; no idea/collaboration form · `exercise-1440.jsonl #/network/teaching#19` | TC-003 |
| 230 | /network/teaching | View All: My Classes | link | coming-soon | coming-soon | n-a | no (Enter ignored) | Opens /teach/learners ("Coming soon") · `exercise-1440.jsonl #/network/teaching#20` | RT-008 |
| 231 | /network/teaching | Form 3 Advanced Maths, 4 learners | button | coming-soon | coming-soon | n-a | yes (Tab reaches) | Opens /teach/learners ("Coming soon") · `exercise-1440.jsonl #/network/teaching#21` | RT-008 |
| 232 | /network/teaching | O-Level Mathematics, 4 learners | button | coming-soon | coming-soon | n-a | yes (Tab reaches) | Opens /teach/learners ("Coming soon") · `exercise-1440.jsonl #/network/teaching#22` | RT-008 |
| 233 | /network/teaching | O-Level Science, 4 learners | button | coming-soon | coming-soon | n-a | yes (Tab reaches) | Opens /teach/learners ("Coming soon") · `exercise-1440.jsonl #/network/teaching#23` | RT-008 |
| 234 | /network/teaching | Feed | tab | works | works | n-a | Enter yes, Space no | Already selected · `exercise-1440.jsonl #/network/teaching#24` |  |
| 235 | /network/teaching | Questions | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed · `exercise-1440.jsonl #/network/teaching#25` |  |
| 236 | /network/teaching | Projects | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed · `exercise-1440.jsonl #/network/teaching#26` |  |
| 237 | /network/teaching | Ideas | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed · `exercise-1440.jsonl #/network/teaching#27` |  |
| 238 | /network/teaching | Resources | tab | works | works | n-a | Enter yes, Space no | Tab filters the feed · `exercise-1440.jsonl #/network/teaching#28` |  |
| 239 | /network/teaching | More for this post by Sarah N. ×10 | button | works | works | yes | yes (Tab reaches) | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network/teaching#29` | TC-019 |
| 240 | /network/teaching | View & Give Feedback | button | works | works | n-a | yes (Tab reaches) | Opens /network/questions/{id} (Enter and Space work) · `exercise-1440.jsonl #/network/teaching#30` |  |
| 241 | /network/teaching | Like ×12 | button | works | works | yes | yes (Tab reaches) | PUT/DELETE reactions/like (verified post 14); double-click on→off consistent; failure reverts · `exercise-1440.jsonl #/network/teaching#31` | LC-010 |
| 242 | /network/teaching | Comment ×14 | button | works | works | yes | yes (Tab reaches) | Opens "Add a comment"; Send → POST comments (verified id 2, published) with no confirmation or count change · `exercise-1440.jsonl #/network/teaching#32` | LC-015 |
| 243 | /network/teaching | Share ×14 | button | not-verifiable | not-verifiable | n-a | yes (Tab reaches) | Browser share sheet; nothing observable in automated Chrome · `exercise-1440.jsonl #/network/teaching#33` |  |
| 244 | /network/teaching | Save ×14 | button | works-no-persist | works-no-persist | yes | yes (Tab reaches) | PUT reactions/save (verified post 14), but no screen lists saved posts ("Saved" link dead) · `exercise-1440.jsonl #/network/teaching#34` | LC-014 |
| 245 | /network/teaching | Download Think-Pair-Share: Classroom Guide (PDF), 1.4 MB | button | misleading | misleading | n-a | yes (Tab reaches) | Opens /learn/library, not the file · `exercise-1440.jsonl #/network/teaching#36` | LC-013 |
| 246 | /network/teaching | Liked | button | works | works | yes | yes (Tab reaches) | PUT/DELETE reactions/like (verified post 14); double-click on→off consistent; failure reverts · `exercise-1440.jsonl #/network/teaching#37` | LC-010 |
| 247 | /network/teaching | More for this post by Mary N. | button | works | works | yes | yes (Tab reaches) | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network/teaching#46` | TC-019 |
| 248 | /network/teaching | Download The Water Cycle – Simple Notes (PDF), 850 KB | button | misleading | misleading | n-a | yes (Tab reaches) | Opens /learn/library, not the file · `exercise-1440.jsonl #/network/teaching#47` | LC-013 |
| 249 | /network/teaching | Download Ecosystems: Revision Notes (PDF), 1.2 MB | button | misleading | misleading | n-a | yes (Tab reaches) | Opens /learn/library, not the file · `exercise-1440.jsonl #/network/teaching#53` | LC-013 |
| 250 | /network/teaching | Download Fractions Activity Guide (PDF), 1.2 MB | button | misleading | misleading | n-a | yes (Tab reaches) | Opens /learn/library, not the file · `exercise-1440.jsonl #/network/teaching#59` | LC-013 |
| 251 | /network/teaching | More for this post by Grace N. | button | works | works | yes | yes (Tab reaches) | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network/teaching#64` | TC-019 |
| 252 | /network/teaching | Answer | button | broken | broken | no | yes (Tab reaches) | Offered on a learner's question; Send → 403 "You can't do that here. School Network keeps each level, class and school to its own people." Teachers can't answer learners · `exercise-1440.jsonl #/network/teaching#65` | TC-004 |
| 253 | /network/teaching | More for this post by Amina Kato | button | works | works | yes | yes (Tab reaches) | Report sheet; a reason → POST report (verified post 14, which leaves the feed); also offered on the teacher's OWN posts · `exercise-1440.jsonl #/network/teaching#66` | TC-019 |
| 254 | /network/teaching | See all: Upcoming PD & Events | link | misleading | misleading | n-a | no (Enter ignored) | Opens /learn/schools: "This page isn't part of your account" for a teacher · `exercise-1440.jsonl #/network/teaching#71` | RT-018 |
| 255 | /network/teaching | Add Open Day to your calendar | button | dead | dead | no | yes (Tab reaches) | Nothing happens for the teacher (learner sees a fake "added", LC-002) · `exercise-1440.jsonl #/network/teaching#72` | LC-002 |
| 256 | /network/teaching | Add Inter-School Science Fair to your calendar | button | dead | dead | no | yes (Tab reaches) | Nothing happens for the teacher (learner sees a fake "added", LC-002) · `exercise-1440.jsonl #/network/teaching#73` | LC-002 |
| 257 | /network/teaching | Add Using Projects to Build Problem-Solving Skills to your calendar | button | dead | dead | no | yes (Tab reaches) | Nothing happens for the teacher (learner sees a fake "added", LC-002) · `exercise-1440.jsonl #/network/teaching#74` | LC-002 |
| 258 | /network/teaching | See all: Teaching Opportunities | link | misleading | misleading | n-a | no (Enter ignored) | Opens /learn/schools: "This page isn't part of your account" for a teacher · `exercise-1440.jsonl #/network/teaching#75` | RT-018 |
| 259 | /network/teaching | Mathematics Teacher (Secondary), Kampala Hill School | link | dead | dead | n-a | no (Enter ignored) | Rail vacancy: nothing on /network, opens /network on /network/teaching · `exercise-1440.jsonl #/network/teaching#76` | TC-016 |
| 260 | /network/questions/1 | Home | link | works | — (not on phone) | n-a | no (Enter ignored) | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network/questions/1#1` | LC-004 |
| 261 | /network/questions/1 | My Classes | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens /teach/learners ("Coming soon") · `exercise-1440.jsonl #/network/questions/1#2` | RT-008 |
| 262 | /network/questions/1 | Q&A with Learners, 1 new | link | works | — (not on phone) | n-a | no (Enter ignored) | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network/questions/1#3` | LC-004 |
| 263 | /network/questions/1 | Projects & Assignments | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens a "Coming soon" teacher page (/teach/assignments/new, /teach/library, /teach/calendar) · `exercise-1440.jsonl #/network/questions/1#4` | RT-008 |
| 264 | /network/questions/1 | Teaching Ideas | link | works | — (not on phone) | n-a | no (Enter ignored) | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network/questions/1#5` | LC-004 |
| 265 | /network/questions/1 | Resources Library | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens a "Coming soon" teacher page (/teach/assignments/new, /teach/library, /teach/calendar) · `exercise-1440.jsonl #/network/questions/1#6` | RT-008 |
| 266 | /network/questions/1 | Collaborations | link | works | — (not on phone) | n-a | no (Enter ignored) | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network/questions/1#7` | LC-004 |
| 267 | /network/questions/1 | Professional Development | link | works | — (not on phone) | n-a | no (Enter ignored) | Switches between the two teacher network pages (/network ↔ /network/teaching); labels promise sections that don't exist; role=link ignores Enter · `exercise-1440.jsonl #/network/questions/1#8` | LC-004 |
| 268 | /network/questions/1 | Teaching Opportunities | link | misleading | — (not on phone) | n-a | no (Enter ignored) | Opens /learn/schools: "This page isn't part of your account" for a teacher · `exercise-1440.jsonl #/network/questions/1#9` | RT-018 |
| 269 | /network/questions/1 | Events | link | coming-soon | — (not on phone) | n-a | no (Enter ignored) | Opens a "Coming soon" teacher page (/teach/assignments/new, /teach/library, /teach/calendar) · `exercise-1440.jsonl #/network/questions/1#10` | RT-008 |
| 270 | /network/questions/1 | Messages, 1 new | link | works | — (not on phone) | n-a | no (Enter ignored) | Opens /messages · `exercise-1440.jsonl #/network/questions/1#11` |  |
| 271 | /network/questions/1 | Search learners, teachers, resources... | search | dead | — (not on phone) | n-a | yes (Tab reaches) | Typing + Enter does nothing · `exercise-1440.jsonl #/network/questions/1#12` | LC-007 |
| 272 | /network/questions/1 | Messages | button | works | — (not on phone) | n-a | yes (Tab reaches) | Opens /messages · `exercise-1440.jsonl #/network/questions/1#14` |  |
| 273 | /network/questions/1 | Marked helpful | button | works-no-persist | works-no-persist | yes | yes (Tab reaches) | Toggles a draft only; saved only with "Send Feedback" (verified: helpful alone is lost on reload). Enter and Space work · `exercise-1440.jsonl #/network/questions/1#15` | TC-015 |
| 274 | /network/questions/1 | Edit Feedback | button | works | works | yes | yes (Tab reaches) | Reopens the box; resend updates (verified answer 4) · `exercise-1440.jsonl #/network/questions/1#16` |  |
| 275 | /network/questions/1 | Mark as helpful ×6 | button | works-no-persist | works-no-persist | yes | yes (Tab reaches) | Toggles a draft only; saved only with "Send Feedback" (verified: helpful alone is lost on reload). Enter and Space work · `exercise-1440.jsonl #/network/questions/1#17` | TC-015 |
| 276 | /network/questions/1 | Feedback for Grace N. | textarea | works | works | yes | yes (Tab reaches) | Feedback box; kept after a failed send · `exercise-1440.jsonl #/network/questions/1#18` |  |
| 277 | /network/questions/1 | Send Feedback ×6 | button | works | works | yes | yes (Tab reaches) | Disabled until edited; POST answers/{id}/feedback/ (verified 4, 5); learner API gets it, but NO learner screen shows it · `exercise-1440.jsonl #/network/questions/1#19` | TC-006 |
| 278 | /network/questions/1 | Feedback for Samuel N. | textarea | works | works | yes | yes (Tab reaches) | Feedback box; kept after a failed send · `exercise-1440.jsonl #/network/questions/1#21` |  |
| 279 | /network/questions/1 | Feedback for Daniel Okello | textarea | works | works | yes | yes (Tab reaches) | Feedback box; kept after a failed send · `exercise-1440.jsonl #/network/questions/1#24` |  |
| 280 | /new-assignment | Title | input:text | works | works | yes | yes (Tab reaches) | Fields; Publish disabled until filled · `exercise-1440.jsonl #/new-assignment#12` | TC-007 |
| 281 | /new-assignment | Instructions | textarea | works | works | yes | yes (Tab reaches) | Fields; Publish disabled until filled · `exercise-1440.jsonl #/new-assignment#13` | TC-007 |
| 282 | /new-assignment | Out of (marks) | input:text | works | works | yes | yes (Tab reaches) | "Marks must be a number from 1 to 999." · `exercise-1440.jsonl #/new-assignment#14` |  |
| 283 | /new-assignment | Tomorrow | button | works | works | yes | yes (Tab reaches) | Due chips (Enter and Space work); "Choose a day" checks DD/MM/YYYY, past and impossible dates · `exercise-1440.jsonl #/new-assignment#15` |  |
| 284 | /new-assignment | In 3 days | button | works | works | yes | yes (Tab reaches) | Due chips (Enter and Space work); "Choose a day" checks DD/MM/YYYY, past and impossible dates · `exercise-1440.jsonl #/new-assignment#16` |  |
| 285 | /new-assignment | In a week | button | works | works | yes | yes (Tab reaches) | Due chips (Enter and Space work); "Choose a day" checks DD/MM/YYYY, past and impossible dates · `exercise-1440.jsonl #/new-assignment#17` |  |
| 286 | /new-assignment | Choose a day | button | works | works | yes | yes (Tab reaches) | Due chips (Enter and Space work); "Choose a day" checks DD/MM/YYYY, past and impossible dates · `exercise-1440.jsonl #/new-assignment#18` |  |
| 287 | /new-assignment | No due date | button | works | works | yes | yes (Tab reaches) | Due chips (Enter and Space work); "Choose a day" checks DD/MM/YYYY, past and impossible dates · `exercise-1440.jsonl #/new-assignment#19` |  |
| 288 | /new-assignment | Publish now | switch | works | works | yes | Space yes, Enter no | Switch Publish/Draft (Space toggles, Enter doesn't). A draft can never be published later · `exercise-1440.jsonl #/new-assignment#20` | TC-008 |
| 289 | /new-assignment | Publish assignment | button | works | works | yes | yes (Tab reaches) | POST /assessments/assessment/ (verified 4, 5, 6) to EVERY learner in the teacher's schools (no class field); double-click → TWO assignments; opened directly, success leaves the filled form · `exercise-1440.jsonl #/new-assignment#21` | TC-002, TC-007, TC-009 |
| 290 | /new-assignment | (no name) | div | works | works | n-a | no (not focusable) | Pointer-only visible track of the Publish switch: no role, no name, not focusable (clicking it toggles the switch) · `exercise-1440.jsonl #/new-assignment#52` | TC-021 |
| 291 | /teach/grading | Score | input:text | works | works | yes | yes (Tab reaches) | "Enter a mark." / range check; "1e2" accepted as 100 · `exercise-1440.jsonl #/teach/grading#11` | TC-022 |
| 292 | /teach/grading | Comment | textarea | works | works | yes | yes (Tab reaches) | Feedback box; learner sees it on the feedback page · `exercise-1440.jsonl #/teach/grading#12` |  |
| 293 | /teach/grading | Save and next | button | works | works | yes | yes (Tab reaches) | POST /grading/records/ (verified 2, 3); double-click → one record (upsert); learner and parent see mark and comment. No way back to change a mark · `exercise-1440.jsonl #/teach/grading#13` | TC-018 |
| 294 | /teach/grading | Skip to the next one | button | works | works | n-a | yes (Tab reaches) | Moves to the next submission (journey 2); missing in this run because the queue had shrunk to 1 · `exercise-1440.jsonl #/teach/grading#14` |  |
| 295 | /teach/grading/1 | Score | input:text | works | works | yes | not tested | "Enter a mark." / range check; "1e2" accepted as 100 · `exercise-1440.jsonl #/teach/grading/1#11` | TC-022 |
| 296 | /teach/grading/1 | Comment | textarea | works | works | yes | not tested | Feedback box; learner sees it on the feedback page · `exercise-1440.jsonl #/teach/grading/1#12` |  |
| 297 | /teach/grading/1 | Save and next | button | works | works | yes | not tested | POST /grading/records/ (verified 2, 3); double-click → one record (upsert); learner and parent see mark and comment. No way back to change a mark · `exercise-1440.jsonl #/teach/grading/1#13` | TC-018 |
| 298 | /teach/grading/1 | Skip to the next one | button | works | works | n-a | not tested | Moves to the next submission (journey 2); missing in this run because the queue had shrunk to 1 · `exercise-1440.jsonl #/teach/grading/1#14` |  |
| 299 | / › Notifications | Mark all read | button | works | works | yes | not tested | POST /inbox/read-all/ (failure: "Failed to fetch") · `exercise2-1440.jsonl` | LC-010 |
| 300 | / › Notifications | Unread: Grace Namukasa wrote about Grace N.: AUDIT TEST message (J6).  | button | works | works | yes | not tested | Marks read and opens the conversation (/messages/3) · `exercise2-1440.jsonl` |  |
| 301 | Account menu (Teacher Mode / Switch mode) | Close ×4 | button | works | works | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 302 | Account menu (Teacher Mode / Switch mode) | Teacher Mode | radio | works | works | n-a | not tested | Current mode (closes the sheet) · `exercise2-1440.jsonl` |  |
| 303 | Account menu (Teacher Mode / Switch mode) | Add Another Account | button | dead | dead | n-a | not tested | Only closes the sheet · `exercise2-1440.jsonl` | LC-019 |
| 304 | /network › Create | Close | button | works | — (not on phone) | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 305 | /network › Create | Create a post | textarea | works | — (not on phone) | n-a | not tested | Text box in the sheet · `exercise2-1440.jsonl` |  |
| 306 | /network › Create | Cancel | button | works | — (not on phone) | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 307 | /network › Share a tip, resource | Close | button | works | works | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 308 | /network › Share a tip, resource | Create a post | textarea | works | works | n-a | not tested | Text box in the sheet · `exercise2-1440.jsonl` |  |
| 309 | /network › Share a tip, resource | Cancel | button | works | works | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 310 | /network › More for this post by Sarah N. | Close | button | works | works | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 311 | /network › More for this post by Sarah N. | Unkind or bullying | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified post 14); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 312 | /network › More for this post by Sarah N. | Not safe or not appropriate | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified post 14); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 313 | /network › More for this post by Sarah N. | Shares personal details | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified post 14); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 314 | /network › More for this post by Sarah N. | Spam or not about learning | button | works | works | yes | not tested | POST /network/posts/{id}/report/ (verified post 14); failure keeps the sheet open · `exercise2-1440.jsonl` |  |
| 315 | /network › Comment | Close | button | works | works | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 316 | /network › Comment | Add a comment | textarea | works | works | n-a | not tested | Text box in the sheet · `exercise2-1440.jsonl` |  |
| 317 | /network › Comment | Cancel | button | works | works | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 318 | /network › Comment | Send | button | disabled-ok | disabled-ok | n-a | not tested | Disabled until text is typed; real send verified · `exercise2-1440.jsonl` |  |
| 319 | /network › Answer | Close | button | works | works | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 320 | /network › Answer | Your answer | textarea | works | works | n-a | not tested | Text box in the sheet (sending as a teacher fails, TC-004) · `exercise2-1440.jsonl` | TC-004 |
| 321 | /network › Answer | Cancel | button | works | works | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 322 | /network › Answer | Send | button | disabled-ok | disabled-ok | n-a | not tested | Disabled until text is typed; real send verified · `exercise2-1440.jsonl` |  |
| 323 | /network/teaching › Comment | Close | button | works | works | n-a | not tested | Closes (backdrop / ✕) · `exercise2-1440.jsonl` |  |
| 324 | /network/teaching › Comment | Add a comment | textarea | works | works | n-a | not tested | Text box in the sheet · `exercise2-1440.jsonl` |  |
| 325 | /network/teaching › Comment | Cancel | button | works | works | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 326 | /network/teaching › Comment | Send | button | disabled-ok | disabled-ok | n-a | not tested | Disabled until text is typed; real send verified · `exercise2-1440.jsonl` |  |
| 327 | /network/questions/1 › Edit Feedback | Feedback for Mary N. | textarea | works | works | yes | not tested | Feedback box; kept after a failed send · `exercise2-1440.jsonl` |  |
| 328 | /learners/1 › Message the family | Message the family | textarea | works | works | yes | not tested | Text box for the action · `exercise2-1440.jsonl` |  |
| 329 | /learners/1 › Message the family | Send | button | disabled-ok | disabled-ok | n-a | not tested | Disabled until text is typed; real send verified · `exercise2-1440.jsonl` |  |
| 330 | /learners/1 › Message the family | Cancel | button | works | works | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 331 | /learners/1 › Log a meeting | Log a meeting | textarea | works | works | yes | not tested | Text box for the action · `exercise2-1440.jsonl` |  |
| 332 | /learners/1 › Log a meeting | Save | button | works | works | yes | not tested | POST /insights/interventions/ (verified kind remedial_work); failure "Failed to fetch" · `exercise2-1440.jsonl` | LC-010 |
| 333 | /learners/1 › Log a meeting | Cancel | button | works | works | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 334 | /learners/1 › Set catch-up work | Set catch-up work | textarea | works | works | yes | not tested | Text box for the action · `exercise2-1440.jsonl` |  |
| 335 | /learners/1 › Set catch-up work | Save | button | misleading | misleading | yes | not tested | Saves a log entry only; no work reaches the learner (verified) · `exercise2-1440.jsonl` | TC-014 |
| 336 | /learners/1 › Set catch-up work | Cancel | button | works | works | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 337 | /learners/1 › Add a note | Add a note | textarea | works | works | yes | not tested | Text box for the action · `exercise2-1440.jsonl` |  |
| 338 | /learners/1 › Add a note | Save | button | works | works | yes | not tested | POST /insights/interventions/ (verified kind remedial_work); failure "Failed to fetch" · `exercise2-1440.jsonl` | LC-010 |
| 339 | /learners/1 › Add a note | Cancel | button | works | works | n-a | not tested | Closes the box · `exercise2-1440.jsonl` |  |
| 340 | /curriculum › Lower Secondary | S1 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise2-1440.jsonl` |  |
| 341 | /curriculum › Lower Secondary | S2 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise2-1440.jsonl` |  |
| 342 | /curriculum › Lower Secondary | S3 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise2-1440.jsonl` |  |
| 343 | /curriculum › Lower Secondary | S4 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise2-1440.jsonl` |  |
| 344 | /curriculum › Advanced Secondary | S5 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise2-1440.jsonl` |  |
| 345 | /curriculum › Advanced Secondary | S6 | tab | works | works | n-a | not tested | Switches level/class (P1–P3 and S1–S2 share content, so no visible change) · `exercise2-1440.jsonl` |  |
| 346 | (every page: shell/footer) | Home | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Sidebar (desktop) / tab bar (phone) navigates · `exercise-390.jsonl #/#46` |  |
| 347 | (every page: shell/footer) | Lessons | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Sidebar (desktop) / tab bar (phone) navigates · `exercise-390.jsonl #/#47` |  |
| 348 | (every page: shell/footer) | Messages | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Sidebar (desktop) / tab bar (phone) navigates · `exercise-390.jsonl #/#48` |  |
| 349 | (every page: shell/footer) | Marking | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Sidebar (desktop) / tab bar (phone) navigates · `exercise-390.jsonl #/#49` |  |
| 350 | (every page: shell/footer) | More | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Phone: opens the More sheet (Library, Curriculum) · `exercise-390.jsonl #/#50` |  |
| 351 | /plans | Continue in Teacher Mode Free plan: 5 lessons, 1 live class and 10 pap | button | — (not on desktop) | works | n-a | yes (Tab reaches) | Goes to the teacher home · `exercise-390.jsonl #/plans#0` |  |
| 352 | /plans | Teacher Pro, UGX 35,000 / month | radio | — (not on desktop) | works | n-a | Enter yes, Space no | Selects the plan (phone); no checked state exposed · `exercise-390.jsonl #/plans#1` |  |
| 353 | /plans | Studio Plus, UGX 60,000 / month | radio | — (not on desktop) | works | n-a | Enter yes, Space no | Selects the plan (phone); no checked state exposed · `exercise-390.jsonl #/plans#2` |  |
| 354 | /plans | Pay to Continue | button | — (not on desktop) | misleading | no | yes (Tab reaches) | No API call; toast "Paying for a plan opens once mobile money is connected. Nothing has been charged. Everything is open again. (Sample payment.)" · `exercise-390.jsonl #/plans#3` | LC-003 |
| 355 | /messages | Mary’s weekly progress, unread. Grace Namukasa: Thank you! We are prac | button | — (not on desktop) | works | n-a | yes (Tab reaches) | Opens the conversation (desktop: in the pane, URL unchanged, RT-016; phone: /messages/{id}) · `exercise-390.jsonl #/messages#3` | RT-016 |
| 356 | (every page: shell/footer) | Switch mode ×3 | button | — (not on desktop) | works | n-a | yes (Tab reaches) | Opens "Switch Your Role & School" (Teacher Mode, Add Another Account, Sign out) · `exercise-390.jsonl #/network#1` |  |
| 357 | /network | Classes | tab | — (not on desktop) | works | n-a | not tested | Phone network tab bar: Classes → /learn/live · `exercise-390.jsonl #/network#109` | RT-012 |
| 358 | /network | Students | tab | — (not on desktop) | coming-soon | n-a | not tested | Phone network tab bar: "Coming soon" pages (/teach/learners, /teach/assignments/new) · `exercise-390.jsonl #/network#110` | RT-012 |
| 359 | (every page: shell/footer) | Assignments ×3 | tab | — (not on desktop) | coming-soon | n-a | Enter yes, Space no | Phone network tab bar: "Coming soon" pages (/teach/learners, /teach/assignments/new) · `exercise-390.jsonl #/network#111` | RT-012 |
| 360 | /network/teaching | Classes | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Phone network tab bar: Classes → /learn/live · `exercise-390.jsonl #/network/teaching#66` | RT-012 |
| 361 | /network/teaching | Students | tab | — (not on desktop) | coming-soon | n-a | Enter yes, Space no | Phone network tab bar: "Coming soon" pages (/teach/learners, /teach/assignments/new) · `exercise-390.jsonl #/network/teaching#67` | RT-012 |
| 362 | /network/questions/1 | Classes | tab | — (not on desktop) | works | n-a | Enter yes, Space no | Phone network tab bar: Classes → /learn/live · `exercise-390.jsonl #/network/questions/1#15` | RT-012 |
| 363 | /network/questions/1 | Students | tab | — (not on desktop) | coming-soon | n-a | Enter yes, Space no | Phone network tab bar: "Coming soon" pages (/teach/learners, /teach/assignments/new) · `exercise-390.jsonl #/network/questions/1#16` | RT-012 |
| 364 | / › More | Close menu | button | — (not on desktop) | works | n-a | not tested | Closes the More sheet · `exercise2-390.jsonl` |  |
| 365 | /learn/live › Drafts | Publish <draft lesson> | button | works | works | yes | not tested | PATCH → published (verified lesson 12) · `j7-lessons-library.jsonl` |  |
| 366 | /learn/live › Add a Meeting Link | <lesson> · <time> | radio | works | not tested | yes | not tested | Choice of lesson; also offers DRAFT lessons · `j7-lessons-library.jsonl` |  |
| 367 | /learn/live › Add a Meeting Link | Meeting link | input | works | not tested | yes | not tested | Only Meet/Zoom accepted · `j7-lessons-library.jsonl` |  |
| 368 | /learn/live › Add a Meeting Link | Add live session | button | works | not tested | yes | not tested | POST live session (verified 10); double-click → one POST; learner sees it · `j7-lessons-library.jsonl` |  |
| 369 | /report/[id] (draft) | Class teacher | textarea | works | not tested | yes | not tested | Remark box on a draft report card · `j4-marks.jsonl` |  |
| 370 | /report/[id] (draft) | Save remarks | button | works | not tested | yes | not tested | PATCH report (verified report 5) but NO confirmation of any kind · `j4-marks.jsonl` | TC-020 |
| 371 | /messages › desktop pane | Type a message… | input | works | — (not on phone) | yes | not tested | Reply in the open pane · `j6-messages.jsonl` |  |
| 372 | /inbox | Unread: <parent reply> | button | works | works | yes | not tested | Opens /messages/3 · `exercise2` |  |

## 3. Journey results

Every write was made through the product's screens as TEACHER, except where marked "API". All are logged in `EV/writes.jsonl`. "API" in the results means I read it back with `$K/api.sh ROLE GET …`.

### Journey 1: create an assignment for a class · **FAIL** (TC-007, TC-002, TC-008, TC-009)
Evidence: `EV/j1-assignment.jsonl`, `EV/p1-newassign.jsonl`, `EV/j1-*.jpg`, `EV/p1-after-save-direct-*.jpg`, API snapshots `EV/j1-api-*.json`.

| Step | Result |
|---|---|
| Reach the form | Home → Assignments → "New" (`/new-assignment`). It is the only way in; there is no teacher assignments page (`/teach/assignments` is "Coming soon", RT-002) |
| Choose the class | **FAIL: there is no class field.** Fields: Title, Instructions, Out of, Due, Publish now (TC-007) |
| Validation | PASS: empty → Publish disabled; marks 0 / abc / 1000 / -5 → "Marks must be a number from 1 to 999."; due "01/11/2026" → "That day has passed…"; "31/02/2026" → "That day doesn't exist…"; "2026-11-20" → "Write the day as DD/MM/YYYY…"; "20/11/2026" → "Due Fri 20 Nov, 17:00, school time." |
| Failure (POST aborted) | PASS: "Failed to fetch" (LC-010), everything typed kept |
| Publish, double-click | **FAIL: two POSTs, two identical assignments (ids 4 and 5)**, both 201 (TC-002). Lands on Home |
| Opened directly (reload/bookmark), save succeeds | **FAIL:** the filled form stays with no confirmation (probe with a faked 201, no write) (TC-009) |
| Teacher sees it | Home "Assignments 3 → 5", both copies listed "Out of 50 · Published". Rows can't be opened; no class or due date shown (TC-008) |
| Draft (Publish now off, Enter on "Save draft") | Saved (id 6, `is_published: false`), hidden from the learner (404). **No control anywhere publishes it** (TC-008) |
| Enrolled learner sees it (API + UI) | PASS: API lists 4 and 5; `/learn/assignments` shows "AUDIT TEST assignment (J1) · Due Fri 20 Nov · Out of 50 marks · To do" twice; Home "Next up: AUDIT TEST assignment (J1)" (`x-student-assignments-1440.jpg`) |
| Learner outside the class can't | **Not testable with a second learner; FAIL by rule.** The API shows an assignment to anyone with an active membership in a school where its author is a member (`api/db/queries/learning.sql:30-40`); the record has `target_group: null`, `term: null`. The parent's API lists it too |

### Journey 2: mark a submission · **PASS with defects** (TC-018, TC-022, TC-023, TC-024)
Evidence: `EV/j2-marking.jsonl`, `EV/j2-*.jpg`, `EV/j2-api-*.json`, `EV/x-roles.jsonl`, `EV/x-student-feedback-*.jpg`.

| Step | Result |
|---|---|
| Queue | "Marking · Work waiting for you, oldest first", 3 waiting; first is submission 1 (Quadratic Equations) showing **"No written answer."** while the API holds `answers_data.text` "Solved all 5 quadratic equations." (TC-023) |
| Validation | Empty → "Enter a mark."; 150, -1, abc → range message; nothing sent. **"1e2" was accepted and saved as 100** on submission 3 (my probe; TC-022) |
| Failure (POST aborted) | PASS: "Failed to fetch", score and comment kept |
| Save, double-click (37.5 + comment, submission 1) | PASS: POST 201 then POST 200: one grade record (id 3) updated, no duplicate; toast "Marked Daniel Okello's work."; queue 3 → 1 |
| Learner (API) | PASS: grade 3 = 37.50 / 100 with the comment; grade 2 = 100 / 100, no comment |
| Learner (UI) `/learn/assignments/1/feedback` | PASS: "Your mark 37.5 / 100 · Teacher's feedback: AUDIT TEST feedback…"; `/3/feedback` "100 / 100 · Your teacher marked this without a comment." Arithmetic correct at both widths. The assignment page says "Marked · 37.5 / 100 · See your feedback" |
| Parent | PASS: Home "Latest results" shows "Quadratic Equations… 37.5/100" with the comment |
| Notification to the learner | **None.** No inbox item for either new mark (`x-api-student.json`) (section 5) |
| Change a mark later | **FAIL:** marked work leaves the queue and no screen lists it; `/teach/grading?id=1` opens a different submission (TC-018) |
| Submission record | `status: graded` but `total_score` stays null (API) (section 5) |

### Journey 3: attendance register · **PASS with a serious defect** (TC-005)
Evidence: `EV/j3-register.jsonl`, `EV/j3-*.jpg`, `EV/j3-api-*.json`, `EV/x-parent-attendance-*.jpg`.

| Step | Result |
|---|---|
| Open | Home → My classes → "O-Level Mathematics · Register" → `/register/1`: "2026-11-08 · 4 present · 0 late · 0 absent" before anything is saved (unsaved rows show "Present") |
| Change Daniel | Click cycles Present → Late → Absent → Absent (excused) → Present; Enter and Space work too |
| Failure (POST aborted) | PASS: "Failed to fetch", Daniel still "Late" |
| Save, double-click | PASS: two POSTs, both 200 (upsert); "Register saved. Parents can see today's marks now."; API has 4 records (ids 55, 57–59), one per learner |
| Persistence | PASS after reload and after leaving and returning |
| Parent | PASS: `/family/attendance` "Sunday, Nov 8 · Late", "Late 1" (both widths) |
| Learner | API returns "Daniel Okello late"; **no learner screen shows attendance** (Home, Classes) (section 5) |
| Other classes | **FAIL:** `/register/2` (Science, same school) and `/register/3` (Lakeview) show Daniel "Late" from the Maths register; saving `/register/3` with Daniel Absent changed record 55 to `unauthorized_absent`, institution 2, and `/register/1` then showed "Absent". Restored afterwards (TC-005) |

### Journey 4: term marks and report cards · **FAIL on class 1, PASS on class 2** (TC-001, TC-010, TC-020)
Evidence: `EV/j4-marks.jsonl`, `EV/j4-*.jpg`, `EV/j4-api-before.json`.

| Step | Result |
|---|---|
| Open | Register → "Term marks and report cards" → `/marks/1`: Daniel 18/74, the others empty |
| Validation | Classwork 25, or one field only → "Classwork must be 0–20 and the exam 0–80, and each student needs both." and Save disabled; 60.5 accepted |
| Save (Daniel 18 → 17 and Grace 15/60), double-click | **FAIL:** 409 ×2 "A report card for this term is already published, so its marks are locked." Nothing saved, Grace included |
| Save with only Grace changed (1440 and 390) | **FAIL:** 409 again; the screen re-sends Daniel's untouched row (TC-001) |
| Report card follows the mark? | Daniel's published report 2 (Maths 92, average 89%) can't go stale, because the API refuses the change. Correct, but the teacher isn't told which learner is locked or how to proceed |
| Class 2 (no stored marks) | PASS: Grace 15 + 60 = 75 B "Very Good", Samuel 12.5 + 50 = 62.5 C "Good"; double-click is an upsert; reload shows them ("12.50/50", TC-020) |
| Prepare report cards | API `{generated: 2, already_published: 2}`; message "Prepared 2 draft report cards. A school leader can publish them." On class 1 it created **empty drafts** for Grace and Samuel ("No marks entered yet.") (TC-010). After class 2 they filled (Grace B 75%) |
| Draft report remarks | Saved (PATCH 200, survives reload) with **no confirmation at all** (TC-020); "Publish to the family" hidden from a class teacher (correct) |
| Learner and parent | Learner API marks unchanged (92, 86); parent sees published reports only |

### Journey 5: School Network Q&A · **FAIL** (TC-003, TC-006, TC-004, TC-015, TC-017, TC-016, TC-019, TC-025)
Evidence: `EV/j5-network.jsonl`, `EV/j5-*.jpg`, `EV/j5-api-*.json`, `EV/x-roles.jsonl`, `EV/x-student_network*-*.jpg`.

| Step | Result |
|---|---|
| Get there | **No teacher menu item and no link from any non-network teacher page** reaches `/network` or `/network/teaching` (0 of the 348 first-level clicks made on non-network teacher pages, both widths) (TC-025). Opened by URL |
| Ask my learners | **FAIL in the UI:** "Ask My Learners" → `/teach/assignments/new` ("Coming soon"); on `/network`, "Ask a Question: Get input from learners" does nothing (TC-003). **Posted by API** as TEACHER: question 17 to class 1, `teacher_only`, due in 7 days → 201 published; the learner's feed has it |
| Learner answers (API as STUDENT) | answer 5 created, so there was something to review |
| Teacher space | Shows question 17 with "View & Give Feedback" (Enter and Space work) |
| Mark helpful + feedback (answer 4, question 1) | Helpful toggles with click, Enter and Space. Send disabled until edited. POST aborted → "Failed to fetch", draft kept. Double-click Send → **one** POST 200; API `helpful: true`, feedback saved; page shows "Your feedback" |
| Edit feedback | PASS: "Edit Feedback" → resend → API updated |
| Helpful without Send | **Lost on reload** (API `helpful: false`) (TC-015) |
| Learner sees the feedback | API: yes (`mine: true`, feedback and helpful). **UI: nowhere.** `/network/learning` and `/network` show "Answer sent. Your teacher will give feedback." at both widths (TC-006) |
| Teacher idea from the composer | `/network` → "Share a tip…" → Post (double-click → one POST): post 18 `kind: post`, `scope: teachers`, published; shows in "For You", **not** in "Teaching Ideas" (TC-017); the learner can't see it (correct) |
| React / comment / save / follow / report | Like PUT/DELETE consistent on double-click; Save PUT (no saved list, LC-014); comment 201 `published` with no confirmation (LC-015); follow school 5; report post 14 → 204, the post leaves the teacher's feed with no message |
| Answer a learner's question as the teacher | **FAIL:** 403 "You can't do that here. School Network keeps each level, class and school to its own people." (TC-004) |
| Space cards | "Create Project" and "Share a Resource" → "Coming soon"; "Post a Teaching Idea" and "Collaborate" → the `/network` feed; class cards and "View All" → `/teach/learners` ("Coming soon"); "Teaching Opportunities" / "See all" → `/learn/schools` "not part of your account" (RT-008, RT-018); "Apply Now" on a vacancy → Messages, where a teacher can't write to a school (TC-016) |

### Journey 6: messages · **PARTIAL** (TC-002, TC-011, TC-013)
Evidence: `EV/j6-messages.jsonl`, `EV/j6-*.jpg`, `EV/x-parent-messages-*.jpg`.

| Step | Result |
|---|---|
| Who can a teacher write to? | Only a learner's confirmed parents, and only from `/learners/[class]` → "Start a conversation". `/messages` → "New conversation" opens "Start from a learner" with no way to pick one (TC-013). No learner, colleague or school contact |
| Compose (Grace N.'s family) | "Write to Grace N.'s family"; Send disabled until filled; POST aborted → "Failed to fetch", text kept |
| Send, double-click | **FAIL: two conversations (3 and 4) and two parent inbox notes (38, 39)** (TC-002). Lands on `/messages/4` |
| Parent sees it | PASS: threads 3 and 4 listed; inbox notes "Sarah N. wrote about Grace N.…" |
| Learner sees it | No (by design: conversations are between staff and families) |
| Reply in thread 1 | PASS: Enter sends one POST; the parent's API has the reply |
| Parent replies (API) → teacher | PASS: teacher bell "Notifications, 1 unread"; inbox item opens `/messages/3`; phone list shows the thread "unread" |
| Unread and star | **Desktop never counts the newest thread as unread** (it auto-opens it); read state and stars are memory-only, lost on reload; Academic / Admissions / Events / Announcements / Archived are always empty (TC-011) |
| Search | PASS: "weekly" → Mary's thread; nonsense → "No conversations match …" |

### Journey 7: lessons and library as a teacher · **PARTIAL** (TC-002, TC-012, TC-026)
Evidence: `EV/j7-lessons-library.jsonl`, `EV/j7-*.jpg`, `EV/x-live.mjs` output in `EV/x-roles.jsonl`, `EV/x-student-live-*.jpg`, `EV/x-student-library-1440.jpg`.

| Step | Result |
|---|---|
| What the page is | The learner "Classes" page ("Join your live classes, see what's coming up, and catch up on replays.") with a "Teach" panel on top. The teacher's own live class (today 18:00) shows only "Opens 15 min before", the learners' rule. **No host, start, end, edit, cancel or delete** for any lesson or session (TC-026) |
| Plan a lesson: validation | Empty → "Give the lesson a title."; 2026-13-40 / 25:99 → "That date or time does not exist."; 12/11/2026 → "Write the date as YYYY-MM-DD." **A past date (2026-11-01) is accepted**: lesson 11, a draft that no screen lists (TC-012) |
| Save as draft, double-click | **Two drafts (12, 13)** (TC-002); toast "Lesson saved as a draft. Publish it when you're ready." |
| Publish | PASS: lesson 12 published; toast "…Learners can see it now." |
| Add a meeting link | Non-Meet/Zoom link refused; Meet link → session 10 (double-click → one POST); the choice list also offers the **draft** lesson 13 |
| Learner sees it | PASS: learner Classes, Thu 12 Nov "General - AUDIT TEST lesson (J7) · Sarah N. • School Class · Remind Me" |
| Library: add | "Give the item a title."; bad link refused; Add (double-click → one POST) → item published to Kampala Hill's library: "Added “AUDIT TEST library item (J7)”." |
| Library: share with a class | 20/11/2026 refused ("Write the date as YYYY-MM-DD."); 2026-11-20 → "Shared with 4 students."; learner API `/library/assigned/` and the learner Library show it. The due date isn't shown to the learner (section 5) |
| Booking, buying | Nothing to book as a teacher (good); no tutor booking controls shown |

### Journey 8: "Learners who need you" actions · **PARTIAL** (TC-002, TC-014)
Evidence: `EV/j8-learners.jsonl`, `EV/j8-*.jpg`.

| Step | Result |
|---|---|
| Open | Home → "O-Level Mathematics · See who needs you" → `/learners/1`: Daniel "Keep an eye · 2 assignments not handed in · Attendance 7 of 7 days · Work handed in 3 of 5 · Average 69%" (counts include the duplicate J1 assignments) |
| Message the family | "Goes to the parents your school has confirmed, in their Maple inbox."; failure → "Failed to fetch", text kept; double-click → **two POSTs, two identical parent inbox notes (42, 43)** (TC-002); "Sent to the family." The note links to `/`, so the parent can't reply to it |
| Set catch-up work | "Saved." → intervention 3 (`remedial_work`). **The learner gets no work and no notification** (assignments 5 → 5) (TC-014) |
| Who can read it | STUDENT and PARENT `GET /insights/interventions/?student=1` → 200, empty list: no leak |

### Plans (`/plans`) · **FAIL** (LC-003)
"Choose Teacher Pro" / "Choose Studio Plus" (desktop) and "Pay to Continue" (phone) make no API call and toast "Paying for a plan opens once mobile money is connected. Nothing has been charged. Everything is open again. (Sample payment.)". "Request a short extension" says it asked; nothing is sent. Same component and defect as the learner (LC-003). "Continue in Teacher Mode" goes home. No card fields appear.

## 4. Defects

Platforms for every defect: **seen** as stated (desktop web 1440 and/or phone web 390). **Not checked** on the installed web app (PWA), the iOS app, the Android app, or 320 / 1024 / 1920 widths. Unless noted, the cause is in shared React Native or API code, so native apps are *likely* affected (unconfirmed). Each fix is data, handler or API code that works the same on all four platforms unless noted.

### TC-001 · P1 · Term marks can't be saved for anyone in a class once one learner's term report is published
- **Portal / route:** Teacher · `/marks/1` (reached from Register → "Term marks and report cards").
- **Component:** `mobile/src/app/(app)/marks/[id].tsx:47-52` (`touched` includes every row with stored values; `handleSave` sends them all) with `api/internal/reports/store.go:151-161` (`SaveMarks` aborts the whole transaction if any entry's learner has a published report) and `handler.go:184`.
- **Platforms:** seen on desktop and phone web.
- **Description:** Daniel's Term 3 report is published, so his row is locked. The screen pre-fills his stored 18/74 and re-sends it on every save, and the API refuses the whole batch. No other learner in the class can get a mark saved, and the message doesn't say whose report is the problem.
- **Steps:** TEACHER → `/marks/1` → enter Grace N. 15 and 60 (leave Daniel unchanged) → Save marks.
- **Expected:** Grace's mark saved; Daniel's row shown read-only ("Report published, locked").
- **Actual:** 409 "A report card for this term is already published, so its marks are locked."; nothing saved (`GET /grading/subjects/?class=1` still has only Daniel).
- **Evidence:** `EV/j4-marks.jsonl` (save-double-click 409 ×2, 4b at 1440 and 390), `EV/j4-e-locked-1440.jpg`, `EV/j4-e-locked-390.jpg`. Class 2 works: `j4-f-class2.jpg`.
- **Root cause:** verified (code + API).
- **Impact:** Term marks can't be entered for a class as soon as any learner's report is out (common: leaders publish as marks arrive). Report cards for the rest of the class can't be prepared.
- **Fix:** Client: send only rows the teacher changed, and render locked rows read-only (the API could expose `locked` per learner). API: skip locked learners and return `{saved, locked: [ids]}` instead of failing the batch. Test both.
- **Acceptance test:** With Daniel's report published, saving Grace's marks on `/marks/1` returns 200 and `GET /grading/subjects/?class=1` lists Grace; Daniel's row is read-only with a reason. On web, iOS and Android.

### TC-002 · P1 · Double-clicking creates duplicate assignments, conversations, family messages and lessons
- **Portal / route:** Teacher · `/new-assignment` "Publish assignment"; `/messages/new` "Send"; `/learners/[id]` "Message the family" → "Send"; `/learn/live` "Save as draft".
- **Component:** `app/(app)/new-assignment.tsx:37-47` (`handleSave` with `disabled={!canSave}` only; `busy` comes too late for a second click), `app/(app)/messages/new.tsx` (Send), `features/insights/ClassInsightView.tsx:53-58`, `features/learner/live/TeachPanel.tsx:46-56`. The API has no idempotency key for these POSTs (the tutor booking does: LC journey 3).
- **Platforms:** seen on desktop web (double-click). Phone taps call the same handlers; a double tap or a slow network retap is likely to do the same (not checked). Native not checked.
- **Description:** Two quick clicks send two POSTs, both 201: assignments 4 and 5 (both "To do" for every learner), conversations 3 and 4 plus parent inbox notes 38 and 39, family notes 42 and 43, lessons 12 and 13. Controls with a guarded `busy` state sent one request (Library Add/Share, Add live session, composer Post, Send Feedback), and marking, register and marks are upserts.
- **Steps:** e.g. TEACHER → `/new-assignment` → fill → double-click "Publish assignment".
- **Expected:** one record.
- **Actual:** two identical records, both seen by learners or parents.
- **Evidence:** `EV/j1-assignment.jsonl` (publish-double-click, ids 4 and 5), `EV/x-student-assignments-1440.jpg` (listed twice), `EV/j6-messages.jsonl` (send-double-click, threads 3 and 4; parent inbox 38, 39), `EV/j8-learners.jsonl` (notes 42, 43), `EV/j7-lessons-library.jsonl` (lessons 12, 13).
- **Root cause:** verified (no in-flight guard; no idempotency key).
- **Impact:** Learners get duplicate homework; parents get duplicate messages and notifications. With TC-008 the teacher can't delete the extra copy.
- **Fix:** Disable the control synchronously on press (a ref guard, not only `isPending`), and send an `Idempotency-Key` header on these POSTs, deduplicated by the API as the tutoring booking already does. Platform-neutral.
- **Acceptance test:** Double-click (web) or double-tap (iOS/Android) each control above → exactly one record in the API.

### TC-003 · P1 · A teacher can't ask learners a question or set a project from the School Network
- **Portal / route:** Teacher · `/network/teaching` "Ask My Learners: (Question / Quiz)", "Create Project: (Class or Level)", "Share a Resource"; `/network` "Ask a Question: Get input from learners", "Find a Collaborator", "Discover PD", "Post a Teaching Idea".
- **Component:** `features/network/feed/FeedPage.tsx:51-55` (`GO` map: Ask My Learners / Create Project → `/teach/assignments/new`, Share a Resource → `/teach/library`, Post a Teaching Idea / Collaborate → `/network`); `lib/network/live-feed.ts:94` (the teacher composer always posts `kind: post, scope: teachers`).
- **Platforms:** seen on desktop and phone web.
- **Description:** The teacher space is built around asking learners questions and reviewing their answers ("Q&A with Learners", "View & Give Feedback"), but nothing in the UI creates a question or project. The API supports it: as TEACHER, `POST /network/posts/ {kind:'question', scope:'class', class:1,…}` → 201 published, and the learner saw it.
- **Steps:** TEACHER → `/network/teaching` → "Ask My Learners".
- **Expected:** a question composer (class or level, prompt, due date, who sees answers).
- **Actual:** "Coming soon". On `/network`, "Ask a Question", "Post a Teaching Idea", "Find a Collaborator" and "Discover PD" do nothing, and "Share a Resource" opens "Coming soon".
- **Evidence:** `EV/exercise-1440.jsonl` / `-390.jsonl` rows on `/network` and `/network/teaching`; `EV/j5-network.jsonl` step 5a (API post, id 17).
- **Root cause:** verified.
- **Impact:** The teacher half of School Network Q&A can't start; the review page only works for seeded questions.
- **Fix:** A question/project sheet on the teacher space that posts `kind: question|project`, `scope: class|school_level|maple_level`, with `answers_visible` and `due_at` (all already in `NetPostInput`). Hide the cards that have no destination. Platform-neutral.
- **Acceptance test:** From `/network/teaching`, ask class 1 a question → it appears for an enrolled learner, on web, iOS and Android.

### TC-004 · P2 · Teachers are offered "Answer" on a learner's question, and it always fails
- **Portal / route:** Teacher · `/network`, `/network/teaching` (Grace N.'s question, post 4).
- **Component:** `features/network/feed/PostCard.tsx` (Answer shown for any question card); `api/internal/netfeed/rules.go` `CanAnswer` ("learners answer questions"); the error copy is the generic `ErrForbidden` message.
- **Platforms:** seen on desktop web (sheet also opens on phone).
- **Description:** "Answer" opens "Your answer"; Send → `POST /network/posts/4/answers/` 403 with "You can't do that here. School Network keeps each level, class and school to its own people." The sheet stays open. A teacher can't reply to a learner's question at all (comments are the only route).
- **Steps:** TEACHER → `/network/teaching` → Grace N.'s question → Answer → type → Send.
- **Expected:** Either the teacher can answer (a teacher reply to a learner's question is the obvious use), or no Answer button for teachers.
- **Actual:** 403 and a misleading reason.
- **Evidence:** `EV/j5-network.jsonl` ("5f teacher answers learner question (post 4)"), `EV/j5-g-teacher-answer.jpg`.
- **Root cause:** verified.
- **Fix:** Product decision: allow teachers to answer learner questions in their scope (rules + test), or hide the button for non-learners and offer "Comment".
- **Acceptance test:** As a teacher, a learner's question shows either a working answer box (API 201, the learner sees it) or no Answer button.

### TC-005 · P2 · Attendance is one mark per learner per day across every class and school; registers overwrite each other
- **Portal / route:** Teacher · `/register/[classId]`; Parent `/family/attendance`.
- **Component:** `api/db/queries/school.sql:114-120` (`UpsertDailyRegister … ON CONFLICT (student_id, record_date) DO UPDATE SET … institution_id = EXCLUDED.institution_id`); `api/internal/school/store.go:194-234`; the screen title is the class (`app/(app)/register/[id].tsx`).
- **Platforms:** seen on desktop web.
- **Description:** The screen is a class register, but storage is one daily mark per learner, regardless of class or school. `/register/2` (Science) and `/register/3` (Lakeview) showed Daniel "Late" from the Maths register. Saving `/register/3` with Daniel Absent changed record 55 to `unauthorized_absent`, institution 2, and `/register/1` then showed "Absent". Each save also writes every learner on the roster, defaulting unmarked ones to "Present".
- **Steps:** Save `/register/1` with Daniel Late; open `/register/3`, set Daniel Absent, Save; reopen `/register/1`.
- **Expected:** per-class (per-lesson) marks, or a clearly school-day register owned by one school that another school's teacher can't overwrite.
- **Actual:** silent overwrite across classes and schools.
- **Evidence:** `EV/j3-register.jsonl` (steps "other-class…", "3b …"), `EV/j3-c-register3.jpg`, `EV/j3-d-overwritten.jpg`. Restored to Late afterwards (writes log).
- **Root cause:** verified (unique key on student + date).
- **Impact:** Lost attendance: a learner absent in period 1 and marked present in period 3 is "present". Parents see whichever save was last. For a child-safety product, attendance is a safeguarding record.
- **Fix:** Key marks by (student, date, class) or (student, date, institution) with a per-lesson table; show "Already marked by … at …" on other registers; never change `institution_id` on conflict. Migration plus API test.
- **Acceptance test:** Save Maths (Late) and Science (Present) for the same learner and day → both kept; the parent sees both; Lakeview's register can't change Kampala Hill's mark.

### TC-006 · P1 · Learners never see the teacher's School Network feedback
- **Portal / route:** Teacher `/network/questions/[id]` → Learner `/network/learning`, `/network`.
- **Component:** `lib/network/feed-queries.ts:67` `useAnswers` is used only by the teacher review (`lib/network/review-hook.ts`); `features/network/FeedCards.tsx:65` always shows "Answer sent. Your teacher will give feedback."
- **Platforms:** seen on desktop and phone web.
- **Description:** The review page says "Only you see every answer. Each learner sees your feedback on their own answer." Feedback and helpful are saved, and the learner's API returns them (`GET /network/posts/1/answers/` as STUDENT → `mine: true`, `helpful: true`, `feedback: "AUDIT TEST feedback (J5, edited)…"`). No learner screen reads them.
- **Steps:** TEACHER: send feedback on Daniel's answer. STUDENT: open `/network/learning`, Questions tab, and `/network`.
- **Expected:** "Your teacher's feedback: … ★ Helpful" under the learner's answer.
- **Actual:** "Answer sent. Your teacher will give feedback." for questions 1 and 17, after feedback was given.
- **Evidence:** `EV/j5-network.jsonl` (5c, 5d), `EV/x-roles.jsonl` (`teacherFeedbackShown: false` at 1440 and 390), `EV/x-student_network_learning-1440.jpg`, `EV/x-student_network-390.jpg`.
- **Root cause:** verified (no consumer).
- **Impact:** The Q&A loop ends at the teacher. Learners never learn from feedback, and the promise on the teacher's page is false.
- **Fix:** For an answered question, fetch `posts/{id}/answers/` (own answer) and show feedback and helpful on the learner card; add an inbox note when feedback arrives. Test with `live-learning.test.ts`.
- **Acceptance test:** After feedback, the learner's card shows it at both widths and in the apps.

### TC-007 · P1 · An assignment can't be set for a class; it goes to every learner in all the teacher's schools
- **Portal / route:** Teacher `/new-assignment` → Learner `/learn/assignments`.
- **Component:** `app/(app)/new-assignment.tsx` (no class field); `api/internal/learning/handler.go:125-189` (request has no class; `target_group` never set); `api/db/queries/learning.sql:21-51` (visible to anyone with an active membership in a school where the author is a member).
- **Platforms:** seen on desktop and phone web (learner list at both widths).
- **Description:** A teacher of S2 Maths at Kampala Hill and S3 Maths at Lakeview publishes once, and every learner at both schools, in any class, gets it as "To do". Also `term: null`, unlike seeded work. In the API, any other teacher's assignments in the same schools would show in Sarah's "Assignments" list too (same rule; not observable with this data).
- **Steps:** TEACHER → New assignment → Publish. STUDENT → `/learn/assignments`.
- **Expected:** choose a class (or several); only enrolled learners see it.
- **Actual:** no choice; school-wide across both schools.
- **Evidence:** `EV/j1-assignment.jsonl` (form-fields: no class; api-teacher-after `target_group: null`), `EV/j1-api-after-student.json`, `EV/x-student-assignments-1440.jpg`. Negative test with a learner outside the class: **not possible** (one learner account; all seeded learners in all classes). The scope is proven from the SQL.
- **Root cause:** verified (code).
- **Impact:** Wrong homework for whole schools; learners in other classes see and can submit it; teachers' "Assignments" lists and "To mark" queues mix classes.
- **Fix:** Require `class` (or `target_group`) on create; scope learner visibility by enrolment; set the term. API test: a learner not enrolled gets 404.
- **Acceptance test:** Publish to class 2 → an enrolled learner sees it; a learner in another class or school gets 404 and doesn't see it.

### TC-008 · P2 · Assignments can't be opened, edited, published later or deleted; drafts are stranded
- **Portal / route:** Teacher · Home "Assignments" card.
- **Component:** `features/teacher/TeacherWorkSection.tsx:52-62` (rows without `onPress`); no PATCH/DELETE routes in `api/internal/learning/handler.go:55-64`.
- **Platforms:** seen on desktop and phone web.
- **Description:** Rows show only "title · Out of N · Published/Draft": no class, no due date, nothing clickable. "Save draft" (switch off) creates a draft (id 6) that no control can ever publish, edit or delete. The duplicate from TC-002 can't be removed.
- **Steps:** Save a draft; return Home; click its row.
- **Expected:** open the assignment; publish, edit, close or delete it; see submissions per assignment.
- **Actual:** nothing happens.
- **Evidence:** `EV/j1-assignment.jsonl` (click-assignment-row-on-home, draft-on-home), `EV/j1-e-home-draft.jpg`.
- **Root cause:** verified.
- **Fix:** An assignment detail screen (`/teach/assignments/[id]`) with publish/unpublish, edit and delete, backed by PATCH/DELETE; or hide "Save draft" until it exists.
- **Acceptance test:** Create a draft → open it from Home → Publish → the learner sees it.

### TC-009 · P2 · Opened directly, a successful "Publish assignment" leaves the filled form with no confirmation
- **Portal / route:** Teacher · `/new-assignment` opened by URL, reload or bookmark.
- **Component:** `app/(app)/new-assignment.tsx:46` (`router.back()` with no history does nothing; no toast or reset).
- **Platforms:** seen on desktop and phone web (POST answered by a faked 201, no write).
- **Description:** With no history, success does nothing visible: the title stays filled, no message. The teacher presses again and gets a second assignment.
- **Evidence:** `EV/p1-newassign.jsonl`, `EV/p1-after-save-direct-1440.jpg`, `EV/p1-after-save-direct-390.jpg`.
- **Root cause:** verified.
- **Fix:** On success, toast "Published to …" and `router.replace('/')` (or to the assignment), not `back()`.
- **Acceptance test:** Open `/new-assignment` directly, publish → a confirmation and a different page; one record.

### TC-010 · P2 · "Prepare report cards" creates empty report cards and hides what it skipped
- **Portal / route:** Teacher · `/marks/[id]` "Prepare report cards"; `/report/[id]`.
- **Component:** `api/internal/reports/store.go:177+` (`Generate` writes a draft for every learner in the class, marks or not); `app/(app)/marks/[id].tsx:72-75` (message ignores `already_published`).
- **Platforms:** seen on desktop web.
- **Description:** On class 1, where only Daniel has a mark (and his report is published), it created drafts 5 and 6 for Grace and Samuel showing "Overall — · No marks entered yet." The message said "Prepared 2 draft report cards. A school leader can publish them.", ignoring `already_published: 2`.
- **Evidence:** `EV/j4-marks.jsonl` (prepare-report-cards, api-reports-after, open-draft-report), `EV/j4-b-prepared.jpg`, `EV/j4-c-draft-remarks.jpg`.
- **Root cause:** verified.
- **Impact:** A leader can publish an empty report card to a family.
- **Fix:** Skip learners with no marks (return `skipped_no_marks`), and show all three numbers. Block publishing a report with no subjects.
- **Acceptance test:** Prepare on a class where only one learner has marks → one draft; message "1 prepared, 2 have no marks yet, 1 already published".

### TC-011 · P2 · Messages: unread and stars aren't kept, the desktop hides unread, and five folders are always empty
- **Portal / route:** Teacher (all roles) · `/messages`.
- **Component:** `lib/messages/marks.ts:1-4` ("Kept for this visit only until the API stores them"); `lib/messages/view.ts:46-49` (topics and archive return false); desktop `MessagesPage` auto-opens the first thread.
- **Platforms:** seen on desktop and phone web.
- **Description:** After the parent replied, the phone list showed the thread "unread", but the desktop "Unread" folder was empty, because the newest thread is opened automatically and marked seen. Stars vanish on reload; read state resets on reload (every thread whose last message isn't yours becomes unread again). "Academic", "Admissions", "Events", "Announcements", "Archived" always say "Nothing in … yet."
- **Evidence:** `EV/j6-messages.jsonl` (p6 steps), `EV/j6-f-unread.jpg`, `EV/j6-h-archived-1440.jpg`.
- **Root cause:** verified (code comment and `view.ts`).
- **Fix:** Store read and star per user in the API (`PUT threads/{id}/read|star`); don't auto-open on desktop (or don't mark read until viewed for a moment); hide topic folders until threads carry a topic.
- **Acceptance test:** Star, reload → still starred; an unread reply counts in "Unread" on desktop and phone; no permanently empty folders.

### TC-012 · P2 · "Plan a Lesson" accepts a past date, and the past draft vanishes
- **Portal / route:** Teacher · `/learn/live` "Plan a Lesson".
- **Component:** `features/learner/live/TeachPanel.tsx:46-56` (`parseLessonTime` doesn't refuse the past); `Drafts` lists only `upcomingLessons` (`TeachPanel.tsx:15`).
- **Platforms:** seen on desktop web.
- **Description:** Date 2026-11-01 (a week ago) saved lesson 11 as a draft. No screen lists it, so it can't be published, fixed or deleted.
- **Evidence:** `EV/j7-lessons-library.jsonl` (first run: "plan date=2026-11-01 … posts: 1"; lesson 11 in the API).
- **Root cause:** verified.
- **Fix:** Refuse past times (client and API, like assignments' `parseDue`), and list every draft.
- **Acceptance test:** A past date shows an error and sends nothing.

### TC-013 · P2 · "New conversation" leads nowhere, and a teacher can only write to families
- **Portal / route:** Teacher · `/messages` → "New conversation" → `/messages/new`.
- **Component:** `app/(app)/messages/new.tsx` (staff without `?student=` get "Start from a learner" with no link); `api/internal/messages/messages.go` (staff ↔ a learner's parents only).
- **Platforms:** seen on desktop and phone web.
- **Description:** The primary button opens an empty state: "Open a class from “Learners who need you” and choose a learner…", with no button to do so. A teacher can't write to a colleague, a school leader, a learner, or a school (which also breaks vacancy "Apply Now", TC-016).
- **Evidence:** `EV/j6-messages.jsonl` (new-conversation-from-messages), `EV/j6-b-new-empty.jpg`.
- **Root cause:** verified.
- **Fix:** Put a learner picker (classes → learners) on `/messages/new` for staff; product decision on staff-to-staff messaging.
- **Acceptance test:** From Messages → New conversation, a teacher can choose a class and a learner and send.

### TC-014 · P2 · "Set catch-up work" sets no work
- **Portal / route:** Teacher · `/learners/[id]` "Set catch-up work".
- **Component:** `features/insights/ClassInsightView.tsx:20, 53-58`; `api/internal/insights/insights.go:38` (`remedial_work` is a log kind).
- **Platforms:** seen on desktop web.
- **Description:** "Saved." and "Last action just now", but only a note is stored (intervention 3). The learner's assignments stay at 5 and no notification arrives.
- **Evidence:** `EV/j8-learners.jsonl` ("learner after catch-up").
- **Root cause:** verified.
- **Fix:** Rename to "Note catch-up work set" or create a real assignment for that learner (needs TC-007's class/learner targeting).
- **Acceptance test:** The label matches the effect; if it sets work, the learner sees it.

### TC-015 · P3 · Answers review: "Mark as helpful" alone isn't saved
- **Portal / route:** Teacher · `/network/questions/[id]`.
- **Component:** `features/network/AnswersReview.tsx:30-56` (helpful is part of the feedback draft; saved only by "Send Feedback").
- **Platforms:** seen on desktop web.
- **Description:** The star turns on ("Marked helpful") but reloading shows "Mark as helpful" and the API has `helpful: false`. Nothing says it needs "Send Feedback".
- **Evidence:** `EV/j5-network.jsonl` ("5c helpful without Send (Samuel)").
- **Fix:** Save helpful immediately (PUT), or label the button "Send" state clearly.
- **Acceptance test:** Mark helpful, reload → still marked.

### TC-016 · P2 · A teacher can't apply for a teaching vacancy
- **Portal / route:** Teacher · `/network` vacancy post "Apply Now"; rail "Mathematics Teacher (Secondary), Kampala Hill School"; "Teaching Opportunities".
- **Component:** `features/network/feed/FeedPage.tsx:28-35, 171` (vacancy → `VACANCY_CONTACT` = `/messages`).
- **Platforms:** seen on desktop and phone web.
- **Description:** "Apply Now" opens Messages, where a teacher can only write to a learner's family (TC-013). The rail vacancy does nothing on `/network` and opens `/network` from `/network/teaching`. "Teaching Opportunities" opens `/learn/schools`: "not part of your account".
- **Evidence:** `EV/exercise-1440.jsonl` / `-390.jsonl` (`/network` "Apply Now" → `/messages`; vacancy link `nothing`).
- **Root cause:** verified.
- **Fix:** A vacancy application (or at least a message to the school's admissions contact), or hide vacancy actions for now.
- **Acceptance test:** "Apply Now" creates something the school can see, or isn't shown.

### TC-017 · P3 · The teacher composer can't post a teaching idea, resource or question
- **Portal / route:** Teacher · `/network` composer ("Share a tip, resource, question or classroom idea…").
- **Component:** `lib/network/live-feed.ts:94` (`kind: 'post'` always).
- **Platforms:** seen on desktop web.
- **Description:** The placeholder invites "a tip, resource, question or classroom idea", but everything posts as `kind: post` to teachers. Post 18 shows in "For You" only, not "Teaching Ideas" / "Ideas"; the media tools are fake (LC-017).
- **Evidence:** `EV/j5-network.jsonl` (5e).
- **Fix:** A kind picker (idea / resource / question) in the composer.
- **Acceptance test:** Posting an idea shows it under "Teaching Ideas".

### TC-018 · P2 · Marked work can't be reopened or corrected
- **Portal / route:** Teacher · `/teach/grading`, Home "To mark".
- **Component:** `features/teacher/LiveMarking.tsx` (queue = unmarked only; `?id=` of a marked submission falls back to the first in the queue).
- **Platforms:** seen on desktop web.
- **Description:** Once saved, a mark disappears from every teacher screen. `/teach/grading?id=1` (marked) silently opened another learner's submission. A mistyped mark (like my "1e2" → 100, TC-022) can't be fixed in the UI, although the API would accept an update (it upserts).
- **Evidence:** `EV/j2-marking.jsonl` (queue-after-reload, open-marked-by-link).
- **Fix:** A "Marked" list with "Change mark"; `?id=` of a marked submission opens it pre-filled.
- **Acceptance test:** Open a marked submission, change its score → the learner sees the new mark.

### TC-019 · P3 · "Report this post" is offered on the teacher's own posts
- **Portal / route:** Teacher · `/network`, `/network/teaching` ("More for this post by Sarah N.").
- **Platforms:** seen on desktop and phone web.
- **Description:** The only item in a post's menu is "Report this post", including for the teacher's own posts; there's no edit or delete for one's own post.
- **Evidence:** `EV/exercise2-1440.jsonl` ("/network › More for this post by Sarah N."), `EV/j5-h-report-sheet.jpg`.
- **Fix:** Own posts: Edit / Delete; others: Report.
- **Acceptance test:** The menu on an own post has no Report.

### TC-020 · P3 · Missing confirmations and inconsistent formats on teacher forms
- **Portal / route:** `/report/[id]` "Save remarks"; `/learn/library` and `/learn/live` dates; `/teach/grading`; `/marks/[id]`.
- **Platforms:** seen on desktop web (grading also on phone).
- **Description:** "Save remarks" saves (PATCH 200) with no message at all. Dates: assignments ask DD/MM/YYYY, while Library share and lessons demand YYYY-MM-DD (and refuse 20/11/2026). Marking shows "handed in 10/28/2026" (US order). Marks show "12.50/50" after reload.
- **Evidence:** `EV/j4-marks.jsonl` (save-remarks: no toast), `EV/j7-lessons-library.jsonl`, `EV/j2-a-queue.jpg`, `EV/inv-teach_grading-teacher-390.jpg`, `EV/j4-marks.jsonl` (4c after reload).
- **Fix:** One date input and display format (the school's locale), a "Remarks saved" confirmation, trim trailing zeros.

### TC-021 · P3 · Choice chips and the publish switch: state not exposed, keys inconsistent
- **Portal / route:** `/learn/live` and `/learn/library` chips (role `radio`); `/new-assignment` "Publish now".
- **Component:** `features/shared/DesignForm` `Choice`; RN `Switch`.
- **Platforms:** seen on desktop web.
- **Description:** Chips have `role=radio` but no `aria-checked`, so a screen reader can't tell which class is chosen; Enter selects, Space doesn't. The switch toggles with Space, not Enter; its visible track is a pointer-only `div` with no role or name (the real control is a hidden input). (Accessibility auditor's lane; listed because it affects whether these controls work by keyboard.)
- **Evidence:** `EV/keyboard.jsonl` (`kb2`, `kb3`).
- **Fix:** `accessibilityState={{ checked }}` on chips with Space support; hide the switch's duplicate element.

### TC-022 · P3 · Score accepts scientific notation
- **Portal / route:** `/teach/grading` "Score".
- **Component:** `lib/learning/work.ts` `scoreProblem` (`Number('1e2')` = 100).
- **Description:** "1e2" passes and is saved as 100 (grade 2 on submission 3, my probe).
- **Evidence:** `EV/j2-marking.jsonl` (`score="1e2"`, posts 1), `EV/writes.jsonl`.
- **Fix:** Accept only `^\d+(\.\d+)?$`.

### TC-023 · P2 · The marking page shows "No written answer." for answers not stored as `essay`
- **Portal / route:** Teacher · `/teach/grading`.
- **Component:** `lib/learning/work.ts` `submittedAnswer` (reads only `answers_data.essay`).
- **Platforms:** seen on desktop and phone web.
- **Description:** Submission 1's `answers_data` is `{"text": "Solved all 5 quadratic equations."}`, and the page says "No written answer." Any submission made another way (seeded or migrated data, quizzes, other clients) is invisible to the marker.
- **Evidence:** `EV/j2-a-queue.jpg`, `EV/inv-teach_grading-teacher-390.jpg`, `EV/api-before/T_assessments_submission_.json`.
- **Root cause:** verified.
- **Fix:** Render every answer field (essay, text, per-question answers), and say "No answer was sent" only when `answers_data` is empty.
- **Acceptance test:** Submission 1 shows its text.

### TC-024 · P2 · Marking queue and assignment lists read only the first 20 records (code-verified, not reproduced)
- **Portal / route:** Teacher · `/teach/grading`, Home "To mark", Home "Assignments".
- **Component:** `lib/learning/queries.ts:17-61` (`data.results` of page 1 only); `api/internal/httpx/page.go:10` (`PageSize = 20`); `lib/learning/work.ts` `toMark`.
- **Platforms:** all (logic).
- **Description:** "To mark" = first 20 submissions (newest first) minus first 20 grades. With more than 20 submissions in the teacher's schools, older unmarked work never appears ("oldest first" is false). With more than 20 grades, marked submissions whose grade is past page 1 reappear as "to mark".
- **Evidence:** code only. Not reproduced: it needs over 20 learner submissions (writes as a learner beyond this audit's scope). Passed to the logic auditor (Agent 7).
- **Fix:** A server-side "to mark" endpoint (`?graded=false&ordering=submitted_at`) with paging in the UI.
- **Acceptance test:** With 25 submissions and 22 grades, the queue holds exactly the 3 ungraded, oldest first.

### TC-025 · P2 · The teacher's School Network can't be reached from the teacher's menu or pages
- **Portal / route:** Teacher · `/network`, `/network/teaching`.
- **Component:** `lib/navigation.ts` teacher menu (Home, Lessons, Messages, Marking, Library, Curriculum: no School Network); `evidence/menus.json`.
- **Platforms:** seen on desktop and phone web.
- **Description:** Of the 348 first-level clicks made on non-network teacher pages (both widths), 0 lead to `/network*`. The only way in is typing the URL, so every network finding above is invisible to real teachers.
- **Evidence:** `EV/exercise-1440.jsonl`, `EV/exercise-390.jsonl` (query in section 1), `evidence/menus.json`.
- **Fix:** Add "School Network" (→ `/network/teaching`) to the teacher menu once TC-003/TC-006 make it useful, or keep the routes unreachable on purpose and say so.
- **Acceptance test:** A teacher reaches the network from the menu on every platform.

### TC-026 · P2 · Lessons page: a teacher can't host, edit, cancel or delete
- **Portal / route:** Teacher · `/learn/live` ("Lessons" in the menu).
- **Component:** `features/learner/live/LiveClasses.tsx:62-81` (`SessionRow`: "Opens 15 min before"; the live row has only "Join Class"); `TeachPanel.tsx`; `/teach/host` is "Coming soon" (RT-002).
- **Platforms:** seen on desktop and phone web.
- **Description:** It is the learners' page with a "Teach" panel: "Join your live classes… catch up on replays". The teacher's own 18:00 class shows "Opens 15 min before", so she can't open the room early to set up, and nothing starts, ends or records the session. No lesson or session can be edited, rescheduled, cancelled or deleted (duplicate lessons from TC-002 stay). Home "Today" said "No lessons on the timetable today" although she had a lesson at 15:00 and a live class at 18:00 (it reads only timetable slots, `features/shared/TodaySection.tsx`).
- **Evidence:** `EV/inv-learn_live-teacher-1440.jpg`, `EV/j7-lessons-library.jsonl` (live-page), `EV/inv-home-teacher-390.jpg`.
- **Fix:** For staff, a host row ("Open room" any time before start, "End"), edit/cancel actions, and Home "Today" built from lessons and sessions too.
- **Acceptance test:** A teacher opens her room 30 min early and can cancel a lesson; Home "Today" lists today's lessons.

## 5. Suspected but not confirmed, and smaller observations

- **No notification when work is marked.** Neither new grade produced a learner inbox item (`x-api-student.json`), unlike the seeded "Assignment graded: Fractions test". Possibly intended; the learner only finds out by visiting Assignments.
- **The learner never sees their own attendance.** API returns it; no learner screen shows it (parent does). Product decision.
- **`submission.total_score` stays null after marking** (`status: graded`). Nothing visible reads it in the real build; a report or export that does would show blanks.
- **The learner's Classes page didn't list Sarah's 18:00 class "today"** although the learner's API has session 1 (Today list in `x-roles.jsonl` ends with the 14:00/16:00 items; "Quadratic Equations" absent from the page text). The learner lane (Agent 2) should check whether the Today list is capped.
- **Library share due date isn't shown to the learner.** The shared item appears on a shelf as "General · Practice Paper" (I chose "Worksheet"), with no due date (`x-student-library-1440.jpg`).
- **"Add a Meeting Link" offers draft lessons** (lesson 13). A learner might then see a session for a lesson they can't see. Not tested.
- **The teacher's "Assignments" and "To mark" lists probably include other teachers' work** in the same schools (same SQL rule as TC-007); this data has a single teacher, so not observable.
- **Parent inbox note from "Message the family" links to `/`** and can't be replied to; the parent may expect a conversation.
- **Messages header copy for a teacher** reads "Conversations about your learning, your family, and the school." (learner/parent copy).
- **Phone `/network/questions/[id]` uses the learner's phone top bar and the design tab bar** (Classes / Students / Assignments, two of them "Coming soon"): RT-012.

## 6. Writes made (all on `maple_design` through the product, as the test accounts; `EV/writes.jsonl`)

| # | Role | What | Record |
|---|---|---|---|
| 1 | TEACHER | "AUDIT TEST assignment (J1)", published, due 20 Nov, out of 50, by double-click (duplicate) | assessments 4 and 5 |
| 2 | TEACHER | "AUDIT TEST draft assignment (J1)", draft (Enter key) | assessment 6 |
| 3 | TEACHER | Grade 100/100, no comment, on submission 3 (Agent 2's AUDIT submission): my "1e2" validation probe was accepted | grade record 2 |
| 4 | TEACHER | Grade 37.5/100 + "AUDIT TEST feedback…" on seeded submission 1 (previously unmarked); double-click updated the same record | grade record 3 |
| 5 | TEACHER | Register 2026-11-08 class 1: Daniel late, others present | attendance 55, 57, 58, 59 |
| 6 | TEACHER | Register class 3 (Daniel absent) overwrote 55/57/58/59 to institution 2; then restored via class 1 (Daniel late) | attendance 55, 57–59 (updated twice) |
| 7 | TEACHER | Save marks attempts on class 1 (Daniel 17, Grace 15/60): all 409, **nothing written**; Daniel's seeded 18/74 unchanged | none |
| 8 | TEACHER | Prepare report cards (class 1): empty drafts for Grace and Samuel | reports 5, 6 |
| 9 | TEACHER | Remark "AUDIT TEST remark: steady effort this term." on draft report 5 | report 5 |
| 10 | TEACHER | Marks class 2: Grace 15+60=75 B, Samuel 12.5+50=62.5 C; prepared again (drafts 5, 6 refreshed) | subject marks 11, 13; reports 5, 6 |
| 11 | TEACHER | "AUDIT TEST message (J6)" to Grace N.'s family by double-click (duplicate); parent inbox notes 38, 39 | threads 3 and 4 |
| 12 | TEACHER | Reply "AUDIT TEST reply (J6)…" in seeded thread 1; parent inbox note 40 | thread 1 message |
| 13 | PARENT | "AUDIT TEST parent reply (J6)…" in thread 3 (API), to test the teacher's unread badge; teacher inbox note | thread 3 message |
| 14 | TEACHER | Lesson "AUDIT TEST lesson (J7)" dated 2026-11-01 (past date accepted, then invisible) | lesson 11 |
| 15 | TEACHER | Same lesson, 12 Nov 10:00, double-click (duplicate); 12 published | lessons 12, 13 |
| 16 | TEACHER | Live session https://meet.google.com/aud-itte-stj for lesson 12 | live session 10 |
| 17 | TEACHER | Library item "AUDIT TEST library item (J7)" (worksheet, Kampala Hill library), shared with class 1, due 2026-11-20 | item dab8abf5-528e-46a5-bf49-9ffc1ccd87de |
| 18 | TEACHER | Question "AUDIT TEST question from the teacher (J5)" to class 1 (**API**, the UI has no way) | network post 17 |
| 19 | STUDENT | Answer "AUDIT TEST learner answer (J5)…" (**API**) | network answer 5 |
| 20 | TEACHER | Helpful + feedback, then edited feedback, on answer 4 (Agent 2's AUDIT answer); feedback on answer 5 | answers 4, 5 |
| 21 | TEACHER | Composer post "AUDIT TEST teaching idea (J5)…" (kind post, scope teachers) | network post 18 |
| 22 | TEACHER | Post 14 (Amina Kato webinar): like (double-click on/off, then on), save, comment "AUDIT TEST comment (J5)…", report "Spam or not about learning" | comment 2; post 14 reactions and report |
| 23 | TEACHER | Follow Greenhill Academy | school 5 follow |
| 24 | TEACHER | "Message the family" for Daniel, double-click (duplicate); parent inbox notes 42, 43 | interventions (parent_message) ×2 |
| 25 | TEACHER | "Set catch-up work" for Daniel | intervention 3 |

Refused attempts (no write): teacher answer on post 4 (403), the Save marks 409s above. To rebuild: `npm run db:design` (reseeds `maple_design`), or remove the records above. Before/after API snapshots: `EV/api-before/`, `EV/api-after/`, plus per-journey `EV/j*-api-*.json`. Scripts: `EV/scripts/` (run from the kit folder `$K/tc/`).
