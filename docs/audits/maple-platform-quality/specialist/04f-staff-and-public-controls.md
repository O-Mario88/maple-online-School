# 04f · Maple staff and public site (functional QA): can Maple's team run the platform from the real build, and can a newcomer understand Maple, join, sign in and recover a password?

Audit Agent 6 · 8 Nov 2026 · real build `http://localhost:8098` on the design API `http://localhost:8088` (`maple_design`).

- **Roles:** Part A as ADMIN (Amina Kato, `is_staff`). Part B signed out, using three test accounts I created through `/sign-up`. Cross-checks as STUDENT, TEACHER and INSTITUTION through the API.
- **What I didn't touch:** no app code, tests, migrations, seed data or `maple_dev`.
- **Email:** none left the machine. With no SMTP, the API writes each email to its log, where I read the activation and reset links.
- **Writes:**
  - 25 logged write entries, all on records I created, plus the approval of post 16 that the brief allows (section 6).
  - Everything the product lets me remove was removed or archived.
  - Three accounts (users 38–40) and one school (institution 9) stay until the database is rebuilt.
- **Read-only SQL** (`default_transaction_read_only=on`), used only to:
  - count the rows behind the marketing claims;
  - confirm there is no date-of-birth column anywhere;
  - confirm one comment is still pending.

Known findings are cited by ID, not re-reported: RT-002, RT-003, RT-007, RT-010, RT-011, RT-013, RT-015, RT-017, RT-018, LC-003, LC-010, LC-011, LC-015, LC-019, PC-002, PC-006, PC-007, TC-002, TC-017, V1-001.

## Most important things I found

| # | ID | Sev | Finding | Seen on |
|---|---|---|---|---|
| 1 | SP-017 | **P1** | **Maple's team has no back office, not even in the API.** There is no endpoint to list users or schools, see payments, grant or extend a plan, verify a school or edit the curriculum. As ADMIN: `GET /institutions/` → 0 schools; `/finance/summary/?school=1` → 403; `/finance/invoices/` → 0. | API |
| 2 | SP-004 | **P1** | **Anyone can become a "teacher" or a "school" with one form, and Maple can't see it.** My never-activated self-registered teacher read the teachers-only posts and published post 19 to every teacher; Sarah N. saw it. My self-registered "school" created institution 9 on `/admin/onboarding` and became its headteacher. | desktop + phone web, API |
| 3 | SP-007 | **P1** | **Resetting a password signs no one out.** A pre-reset access token still read `/auth/me/`, and the pre-reset refresh token was exchanged for a new pair (each refresh starts a new 7 days). | API |
| 4 | SP-003 | **P1** | **The under-18 safeguard is only text on a screen.** Class and date of birth are required but never sent or stored. "Ask a parent to confirm" opens "Coming soon". The 14-year-old test account works with no parent. | desktop + phone web |
| 5 | SP-002 | **P1** | **Staff can moderate nothing from the product.** "Library moderation" opens a page with no approve or reject. School Network moderation exists only in the API (it works). Staff aren't told about reports and can't open a pending post. | desktop + phone web, API |
| 6 | SP-001 | **P1** | **A visitor can't find out what Maple is.** `/` is the sign-in form. The logo, Home, Help, About, Pricing, For Schools, For Teachers, Subjects, Live Classes and Explore all open "Coming soon", as do 9 of 10 phone-menu items. | desktop + phone web |
| 7 | SP-006 | **P1** | **The public claims are false.** "50,000+ Learners · 500+ Schools · 10,000+ Resources" are constants in the code; the data has 16 learner accounts, 8 schools and 4 library items. KCSE/CBC, WAEC and Cambridge are listed as "Boards we teach", but only Uganda exists. The testimonial is invented. I found no accreditation claim on the real public pages. | desktop + phone web |
| 8 | SP-009 | **P1** | **One person's typos lock a whole network out of sign-in.** The limit is 10 sign-ins a minute per IP, and successes count too. After 10 wrong passwords, my correct password and the seeded ADMIN's correct password both got 429. | API, desktop web |
| 9 | SP-016 | P2 | **A learner's comment can never be published.** There is no endpoint to list or decide comments; comment 1 on post 13 is still pending. | API |
| 10 | SP-010 | P2 | **Recovery forms say "sent" when nothing was sent.** On 429 or 500, forgot-password shows "we have sent a link". With no connection, forgot-password, sign-up and activation spin forever. | desktop web (simulated) |

**What works well**
- **Sign-up validation** is clear in all 15 cases, identical at 1440 and 390.
- **Double-clicks are safe:** double-clicking "Create Account" or "Create school" sends one request.
- **Activation and reset links** refuse garbage, a forged signature, another user's id and reuse.
- **No account enumeration on sign-in and recovery:** sign-in gives the same message for a wrong password and an unknown email, and forgot-password and resend don't reveal whether an account exists.
- **The staff Curriculum page** matches the API exactly: 4 headline figures and all 16 classes.
- **Network moderation via the API** is correctly scoped: a teacher gets 403, the head of a school sees only his schools, and a decision must be publish or remove.
- **Keyboard:** Tab reaches 104 of 104 staff controls.
- **Honest "coming soon" messages:** the newsletter, app-store buttons, languages and social sign-in say what they can't do yet, without pretending.

## 1. Coverage

| Item | Desktop 1440 | Phone 390 (`isMobile`, touch) |
|---|---|---|
| Staff pages as ADMIN | 6/6: `/`, `/curriculum`, `/learn/library`, `/learn/live`, `/inbox`, `/more` | 6/6 |
| Public pages signed out | 8/8: `/` (→ `/sign-in`), `/curriculums`, `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/activate`, `/not-a-real-page`, plus `?token=` variants | 8/8 |
| Extra pages as ADMIN | `/network`, `/network/school`, `/admin/onboarding`, `/report-concern`, `/command/trust-queue`, `/command/institutions`, `/command/ops`, `/fees`, `/messages` (`EV/admin-reach.jsonl`); sample build `/?as=command` for comparison | — |
| Visible interactive elements | staff 185, public 214 | staff 169, public 186 |
| First-level clicks (fresh load each, non-GET aborted, sign-in blocked) | staff 61, public 94 | staff 60, public 73 |
| Second level | Switch sheet, language list, How-it-works walkthrough, header, keyboard (`EV/exercise2-*.jsonl`) | Switch sheet, phone menu (10 items) |
| Distinct controls classified | staff 68, public 108 | staff 65, public 75 (**316 in all**) |
| Keyboard | Tab reach 104/104 on `/`, `/curriculum`, `/learn/library`; Enter on menus, quick actions, methods, tabs, links | n/a |
| Journeys with real writes | 9 (section 3) | school sign-up; validation re-run |
| Failure simulation | 429, 500 and dropped connection on all 5 public forms (`EV/jb-failures.jsonl`) | |
| Signed-out API sweep | all 173 operations in `openapi/maple.yaml` read; every GET called without a token (`EV/api/signed-out-sweep.txt`) | |
| Figures recomputed | Curriculum: 4 headline figures + 16 classes × (compulsory, electives) (`EV/curriculum-check.jsonl`) | |

**Not covered, and why**
- **PWA, iOS, Android, and 320 px or 1024 px widths:** not in my task. I checked only the header at 1280 and 1920, for SP-014.
- **The other 30 `/command/*` routes:** "Coming soon" (RT-002); section 2.3 maps each job to them.
- **The Overview's figures:** there are none in the real build (SP-012). I recomputed the Curriculum page's figures instead.
- **Phone sign-out and the sheet's "Sign out":** not pressed; the desktop sidebar sign-out was.
- **Comment approval, school verification, plan grants, and user/school/payment lists:** no screen or API exists to press.
- **Activating the teacher and school accounts:** left unactivated on purpose, to show it isn't needed (SP-015).
- **Real email delivery:** there is no SMTP.
- **The KCSE, WAEC and Cambridge board links at 390:** not exercised.
- **Deep API permissions:** Agent 7.

## 2. Results

### 2.1 Classification counts

| Class | Staff 1440 | Staff 390 | Public 1440 | Public 390 |
|---|---|---|---|---|
| works | 38 | 34 | 40 | 29 |
| works-no-persist | 0 | 0 | 2 | 2 |
| dead | 1 | 1 | 7 | 7 |
| misleading | 7 | 6 | 5 | 1 |
| coming-soon | 22 | 22 | 49 | 34 |
| disabled-ok | 0 | 0 | 3 | 2 |
| broken | 0 | 0 | 2 | 0 |
| not-verifiable | 0 | 2 | 0 | 0 |
| **Total** | **68** | **65** | **108** | **75** |

What sits in each class:
- **Staff misleading:**
  - "Library moderation" (SP-002);
  - "All Maple learners (after review)" (SP-008);
  - the "Waiting for review" card with no action (SP-002);
  - the 4 learner footer links (RT-007).
- **Staff dead:** "Add Another Account" (LC-019).
- **Public misleading:**
  - "Continue with Email" (SP-011);
  - the KCSE, WAEC and Cambridge links (SP-006);
  - "Ask a parent to confirm" (SP-003).
- **Public dead:** 7 footer links into signed-in pages, which bounce silently back to sign-in (SP-013).
- **Public works-no-persist:** Class/Grade and Date of birth (SP-003).
- **Public broken:** the desktop header "About" on `/curriculums` and the 404 page (SP-014).

### 2.2 Control inventory (summary; the 316 rows are in `EV/control-inventory.md`)

| Area | Controls | Result |
|---|---|---|
| Staff shell | Notifications, Switch mode, Overview/Curriculum/Library menu or phone tabs, Sign out | works. The bell's subtitle is a family line (SP-012). Phone has no More tab. |
| Switch sheet | Maple Command Mode, ✕ | works |
| Switch sheet | Add Another Account | dead (LC-019) |
| Overview quick actions | Curriculum | works |
| Overview quick actions | Library moderation | misleading (SP-002) |
| Curriculum | 4 level tabs, 16 class tabs | works; every class matches the API |
| Library (staff) | search, Title, Web address, type chips, Only me, Add | works; Add saves (201) and the item shows after reload |
| Library (staff) | "All Maple learners (after review)" | misleading: published at once (SP-008) |
| Library (staff) | item cards | open the link; a waiting item has no review action (SP-002) |
| `/inbox`, `/learn/live`, `/more` (staff) | Back | works. These pages are empty or aimed at learners (SP-012). |
| Footer (staff and public) | logo | coming-soon (`/welcome`) |
| Footer | My Plan, Videos, Assignments, Progress | misleading for staff ("not part of your account"); dead for visitors (SP-013) |
| Footer | Library, Learning Resources, Downloads | work for staff; dead for visitors |
| Footer | Help ×5, Study Tips, Policies, Announcements, About, Educators, Careers, News, Privacy, Terms, Cookie Settings, Accessibility | coming-soon (RT-003, RT-007) |
| Footer | newsletter, app stores | honest coming-soon |
| Footer | language | works (others greyed) |
| Sign-in | Maple home, Help | coming-soon |
| Sign-in | Sign In / Create Account tabs | work |
| Sign-in | WhatsApp, Phone + PIN, Google, Apple, Passkey | coming-soon (SP-011) |
| Sign-in | Continue with Email | misleading (SP-011) |
| Sign-in | email form, Sign in, ← Other ways, Forgot password? | work |
| Sign-up | 4 role cards, names, email, password, show password, Create Account, Already have an account | work |
| Sign-up | Class/Grade, Date of birth | works-no-persist (SP-003) |
| Sign-up | Google, Apple, Microsoft | coming-soon |
| Sign-up | Terms, Privacy | coming-soon (RT-003) |
| Sign-up | Claim your child | coming-soon (SP-005) |
| Sign-up | Ask a parent to confirm | misleading (SP-003) |
| Forgot / reset / activate | all fields and buttons | work. Empty send buttons are honestly greyed. On failure they mislead (SP-010). |
| `/curriculums` | Curriculums, Sign in, Get started | work |
| `/curriculums` | How it works (Previous/Pause/Next/Close/Escape) | works |
| `/curriculums` | phone Menu | works, but leads to 9 coming-soon pages |
| `/curriculums` | Home, Subjects, Live Classes, For Schools, For Teachers, Pricing, Search, Find your subject, UNEB link | coming-soon |
| `/curriculums` | KCSE, WAEC, Cambridge links | misleading (SP-006) |
| `/curriculums` | desktop About | broken (SP-014) |
| 404 | header as above; Explore | coming-soon. The page has no h1 (RT-017). |

### 2.3 Operating jobs a platform team must be able to do

| Job | From the real build | API only | Verdict and evidence |
|---|---|---|---|
| Moderate School Network reports and pending posts | No: no screen calls `/network/moderation/`; ADMIN sees `/network` labelled "School Admin" with no moderation tools | Yes: `GET /network/moderation/` (5 items: 3 reported, 2 pending). I published post 16 (200) and removed my post 19 (200). TEACHER → 403; INSTITUTION sees only his 2 learner posts | **API only, partial.** Comments can't be moderated at all (SP-016). A pending post can't be opened (404). The reporter isn't shown, and nobody is notified (SP-002). `EV/api/admin-moderate16-*.txt` |
| Verify a school's network profile | No (`/command/trust-queue` "Coming soon") | No: `verified_at` is written only by `internal/network/sample/sample.sql` | **Not at all** (SP-017) |
| Manage the curriculum | View only: `/curriculum` is correct | No: curriculum routes are GET only | **Not at all** for edits |
| Manage library content | Add only (instant publish, SP-008); no review, reject or remove | `POST /library/items/{id}/moderate/` (approve, or reject with a reason), `DELETE` (archive). Worked in J-A3 | **API only** for review and removal (SP-002) |
| See users | No | No endpoint | **Not at all** |
| See schools | No (`/command/institutions` "Coming soon") | `GET /institutions/` returns only the caller's own schools (0 for ADMIN). The network directory lists only 6 verified schools; my school 9 is invisible | **Not at all** (SP-017, SP-004) |
| See payments | No (finance Command pages "Coming soon") | `/finance/summary/?school=1` and `/payments/` → 403; invoices → 0 | **Not at all** |
| Handle a safeguarding report | No (`/report-concern` "Coming soon", V1-001) | Network post reports appear in the moderation queue as a count and reasons only; there is no case record and no reporter | **API only, partial** (SP-002) |
| Grant or extend a plan | No | No: the access module is GET only. The learner's "Request a short extension" sends nothing (LC-003) | **Not at all** |
| See platform health | No: the Overview says "platform health" and shows nothing; `/command/ops` "Coming soon" | `GET /api/health/` (public): `{"database":"ok","status":"ok"}` | **API only, minimal** (SP-012) |
| Extra: career requests | No | `GET /career-requests/all/` (staff) → 0; `POST /{id}/status/` | API only |
| Extra: onboard a school | No: `/admin/onboarding` tells ADMIN "This page isn't part of your account" | `POST /institutions/` is allowed for ADMIN | API only, while any self-registered "school" can do it on a screen (SP-004) |
| Extra: verify teachers | No (trust-queue "Coming soon") | No endpoint | **Not at all** (SP-004) |

### 2.4 Figures recomputed from raw API data

- **Overview:** there are **no figures** in the real build.
  - Root cause (verified): `HomeStats` returns null for `command` (`features/home/HomeStats.tsx:19-30`), and the command cards render only from `mockData()` (`app/(app)/index.tsx:255-292`).
  - The sample build shows four headline figures from mock data, including conversion 18.4%, "Live classes right now 37" and "GMV UGX 148M" (`EV/j/sample-overview-command-1440.jpg`).
  - None of them can be computed by staff, because no admin-wide endpoint exists.
- **Staff Curriculum page**, from `GET /curriculum/programmes/UG/`:

  | Figure | Page | API | Match |
  |---|---|---|---|
  | Levels | 4 | 4 | yes |
  | Classes | 16 | 16 | yes |
  | Subjects | 48 | 48 | yes |
  | National exams | 3 | 3 (PLE, UCE, UACE rules) | yes |

  All 16 classes' "N compulsory · M electives" match too (`EV/curriculum-check.jsonl`).
- **Marketing figures vs read-only counts:** 50,000+ learners vs 16 student accounts; 500+ schools vs 8; 10,000+ resources vs 4 published items (SP-006).

## 3. Journey results

- **A1. Staff Overview: FAIL** (SP-012). No figures. The quick actions are "Curriculum" and "Library moderation", and the latter is misleading.
- **A2. Curriculum: PASS** (read-only and accurate).
- **A3. Library: PARTIAL** (SP-008, SP-002, SP-018).
  - Validation works ("Give the item a title.", the web-address rule).
  - "Only me" saves privately.
  - "After review" publishes at once to learners.
  - A teacher's item shows "Waiting for review" to ADMIN, with no action.
  - The API reject works, but the author sees only "Not approved", never the reason.
- **A4. Network moderation: FAIL on a screen, PASS by API** (SP-002, SP-016).
- **B1. Learner sign-up: PASS on mechanics, FAIL on safeguarding** (SP-003).
  - 15 validation cases work.
  - User 38 was created; double-click sent one request.
  - The account signed in before activation; the session lasts only for that tab.
- **B1b. Parent sign-up: FAIL** (SP-005). Claim your child → "Coming soon".
- **B1c/B1d. Teacher and school sign-up: PASS on mechanics, FAIL on trust** (SP-004).
- **B2. Sign-in: PARTIAL** (SP-011, SP-009).
  - Email and password work.
  - Wrong password and unknown email give the same message.
  - 5 of 6 methods are "coming soon".
  - There is no remember-me, and a second tab is signed out.
  - The 11th try gets 429 for everyone on the same IP.
- **B3. Forgot and reset: PASS on core, FAIL on security and failure handling** (SP-007, SP-010).
  - The email is in the log, with the link pointing to `:8081`.
  - Mismatched, short and email-containing passwords are refused.
  - Reuse is refused.
  - The old password fails and the new one works.
  - The old session survives.
- **B4. Activate: PASS**, but it isn't required, and reuse says "invalid or has expired" (SP-015).
- **B5. Public home and `/curriculums`: FAIL** (SP-001, SP-006, SP-014). Only Sign in, Get started and the walkthrough lead anywhere real.
- **B6. Signed-out API: PASS.**
  - Only `/api/health/`, `/curriculum/full-tree/` and `/curriculum/programmes/{country}/` answer without a token.
  - Public pages call nothing but the auth POSTs.
  - `/api/v1/design/pages/` (local design API only) returns 1.8 MB of sample data unauthenticated; see section 5.

## 4. Defects

Every defect was **seen on web or API only**. **Not checked:** installed PWA, iOS app, Android app. For defects in shared code or in the API, native is *likely* affected, and that is unconfirmed.

### SP-001 · P1 · A visitor can't find out what Maple is
- **Where:** Public: `/`, the header, the phone menu. `lib/landing.ts:8-10` (`signedOutLanding` sends web visitors to `welcome` only when design data exists, otherwise to `sign-in`); `features/auth/AuthChrome.tsx:18` (logo → `/welcome`) and `:42` (Help → `/help`); `features/public/HomeNav.tsx` links.
- **Description:** A signed-out `/` shows the sign-in form. Every link that would explain Maple opens "Coming soon": the logo, Home, Help, About, Pricing, For Schools, For Teachers, Subjects, Live Classes, Explore and Find your subject, plus 9 of the 10 phone-menu items. The only content page is `/curriculums`. (RT-002/RT-003 count the routes; this is the journey consequence.)
- **Steps:** Open `/` signed out; click the logo, Help, then each header or menu item.
- **Expected:** a home page saying what Maple offers, for whom, and at what price.
- **Actual:** sign-in, then "Coming soon".
- **Evidence:** `EV/inv-home-none-{1440,390}.jpg`; `EV/exercise-public-*.jsonl`; `EV/exercise2-public.jsonl` (phone menu).
- **Root cause:** verified (the code above).
- **Impact:** no self-serve acquisition; parents can't evaluate Maple before handing over a child's data.
- **Fix:** ship a real `/welcome` built from static copy (no API needed). Have the header and phone menu show only pages that are served. The same screens work on all four platforms; the native apps keep opening on sign-in.
- **Acceptance:** signed out, `/` and the logo open a page explaining Maple; no header or menu link opens "Coming soon"; checked at 1440, 390 and in the PWA.
- **Platforms:** seen desktop and phone web. Not checked: PWA, iOS, Android (native opens on sign-in by design).

### SP-002 · P1 · Maple staff can't moderate anything from the product
- **Where:** Command `/` quick action "Library moderation" (`app/(app)/index.tsx:288`) → `/learn/library` (`features/learner/library/LiveLibrary.tsx:178,206`, `LibraryStaff.tsx:129` heading "For Teachers"). `lib/network/feed-queries.ts:118-135` defines `useModeration`/`useModerate`, but no screen imports them (searched). API: `netfeed/handler.go:64,74`; `netfeed/store.go:284-324`.
- **Description:**
  - Staff see a teacher's platform-wide item as "Waiting for review" with no approve or reject.
  - The School Network queue (reported and pending posts) exists only in the API.
  - No notification reaches staff when a learner reports a post: ADMIN's `/inbox` was empty.
  - The moderator can't open a pending post: `GET /network/posts/16/` as ADMIN → 404 before approval.
  - The queue doesn't show who reported.
  - Authors aren't told the outcome; nothing was in the STUDENT inbox after the approval.
  - On `/network`, ADMIN is labelled "School Admin".
- **Steps:** As TEACHER, add an item for "All Maple learners (after review)". As ADMIN, click "Library moderation". Then call `GET /api/v1/network/moderation/`.
- **Expected:** a queue screen with approve or reject (and a reason), a link to the full item, the reporter, and notifications.
- **Actual:** no screen. Approving post 16 and removing my post 19 by API worked.
- **Evidence:** `EV/j/ja-7-admin-sees-pending-1440.jpg`; `EV/ja-library.jsonl`; `EV/api/admin-GET-network_moderation_.txt`; `EV/api/admin-moderate16-publish.txt`; `EV/admin-reach.jsonl`.
- **Root cause:** verified (hooks exist, no screen uses them).
- **Severity reasoning:** P1, because on a children's platform reports wait for someone to call an API.
- **Fix:** add a Command "Moderation" page built from the existing hooks (posts, library items, and comments once SP-016 lands), with notifications to staff on reports. Plain list and buttons, so it works the same on all four platforms.
- **Acceptance:** as ADMIN on 1440 and 390, a reported post and a waiting library item appear, can be approved or removed with a reason, and the author is notified.

### SP-003 · P1 · The under-18 safeguard is cosmetic: date of birth and class are collected, then thrown away
- **Where:** `/sign-up`, `features/auth/SignUpCard.tsx:95-96` (register body: email, full_name, country_code, password, role); `lib/auth/signup.ts:83-91` (client-only checks); API `signup/handler.go:64-70` (no DOB field). `accounts_user` has no date-of-birth column, and no table does.
- **Description:** A learner must give a class and a date of birth. Both are validated (impossible and future dates are refused), then dropped. A 14-year-old is told a parent "also needs to confirm your account". "Ask a parent to confirm" → `/guardian-consent` "Coming soon". The account signs in and works with no parent; nothing records the age.
- **Steps:** Sign up as Learner with DOB 15/03/2012. Read the done screen. Click "Ask a parent to confirm". Sign in.
- **Expected:** the DOB is stored; under-18 accounts are held, or limited, until a guardian confirms; the guardian flow works.
- **Actual:** user 38 was created with no age data and is fully usable.
- **Evidence:** `EV/jb-signup.jsonl`; `EV/j/jb1-done-learner-1440.jpg`; `EV/j/jb1-guardian-consent-1440.jpg`; read-only SQL in the session (no DOB column); `EV/jb-signin.jsonl` (signed in).
- **Root cause:** verified.
- **Impact:** a likely children's-data compliance gap; the message misleads families. The Principal may grade this P0 as a safeguarding breach.
- **Fix:** send and store `date_of_birth` (API and migration). When under 18, create the account in a "guardian pending" state that limits what it can do, and make `/guardian-consent` real. The rule lives on the server, so it holds on all four platforms.
- **Acceptance:** a 14-year-old sign-up stores the DOB, can't use the account beyond what is allowed until a guardian confirms, and the guardian link works; on web and both apps.

### SP-004 · P1 · Anyone can self-register as a teacher or a school, with no checks, and Maple can't see them
- **Where:** `signup/handler.go:29` (`selfServiceRoles` = student, teacher, institution); `netfeed/rules.go:74` (`IsTeacher` = role teacher) and `:81-97` (`CanPost`: the teachers scope is published at once); `institutions/handler.go:123-128` (any institution-role user may create a school); `features/school/LiveSetup.tsx:24-64`.
- **Description:**
  - **Teacher:** never-activated, school-less user 39 read all 3 teachers-only posts and **published** post 19 to the teachers' space. Seeded TEACHER Sarah N. saw it at the top of her feed. I removed it afterwards.
  - **School:** user 40 created "AUDIT TEST School (self-registered, Agent 6)" (institution 9) and became its headteacher, able to invite staff and bill families.
  - **Staff can't see either:** `GET /institutions/` as ADMIN → 0; `/command/trust-queue` and `/command/institutions` are "Coming soon"; there is no user list.
- **Steps:** Sign up as Teacher and as School. Sign in. As the teacher, `GET /network/feed/?tab=teachers` and post with scope `teachers`. As the school, use Set-up → Create school.
- **Expected:** teacher and school accounts stay unverified, without network or school powers, until Maple verifies them; staff see a verification queue.
- **Actual:** instant powers; nobody sees.
- **Evidence:** `EV/api/selfreg-teacher-post.txt`; `EV/api/selfreg-teacher-post-seen-by-teacher.txt`; `EV/jb-school.jsonl`; `EV/j/jb1c-*.jpg`; `EV/writes.jsonl`.
- **Root cause:** verified.
- **Impact:** a stranger can pose as a teacher in Maple's professional space, or run a "school" that collects families' data and fees. Learners can't see teachers-scope posts, so this is not P0.
- **Fix:** add a `verified` state for teacher and institution accounts (server-side), gate `IsTeacher`, `CanPost` and `createSchool` on it, and add a staff verification queue (screen and API). This is server-enforced, so it holds on all platforms.
- **Acceptance:** a new self-registered teacher's post → 403 until verified; a new school account can't create a school until verified; the request appears in the staff queue.

### SP-005 · P2 · Parents can't sign up
- **Where:** `/sign-up` Parent card → "Claim your child" → `/claim-child` "Coming soon" (`SignUpCard.tsx` parent panel; `lib/auth/signup.ts` `apiRole` returns null for parent). Same root as PC-002, here at the public front door.
- **Steps:** Choose Parent, then press Claim your child.
- **Expected:** a working claim, or a parent sign-up.
- **Actual:** "Coming soon".
- **Evidence:** `EV/j/jb1-parent-card-1440.jpg`; `EV/j/jb1-claim-child-1440.jpg`.
- **Root cause:** verified.
- **Fix and acceptance:** as for PC-002 (ship the claim-code flow). Acceptance: a parent with a claim code reaches their child's dashboard from `/sign-up` on all platforms.
- **Platforms:** seen desktop and phone web.

### SP-006 · P1 · Public claims with no basis (content truth)
- **Where:**
  - `features/auth/SignInPanel.tsx:21-23` and `SignUpPanel.tsx:21-23` (50,000+ / 500+ / 10,000+);
  - testimonials at `SignInPanel.tsx:53` and `SignUpPanel.tsx:60-61` ("— Parent, Kampala");
  - `SignUpCard.tsx:36` ("Trusted by Schools · Used by schools across Uganda and beyond") and `:133` ("Join thousands of learners");
  - `features/public/curriculums/content.ts:27-37` (boards), `:42-44` ("Checked every year"), `:36` ("taught by examiners");
  - footer "A world-class online school".
- **Description:** The figures are hard-coded and ship in the real build. The data has 16 student accounts, 8 schools and 4 published library items (read-only counts, before my test accounts). `/curriculums` says Maple teaches KCSE/CBC, WAEC and Cambridge, but `GET /curriculum/countries/` returns Uganda only, and KE, RW, NG and GB → 404. I found no accreditation claim on the real-build public pages. ("Verified by Maple" pass rates appear on learner network pages, which are outside my scope.)
- **Expected:** figures computed from real data or removed; only offered curricula listed; no invented testimonials.
- **Actual:** see above.
- **Evidence:** `EV/inventory.json` (page text); `EV/api/admin-GET-curriculum_countries_.txt`; the counts.
- **Root cause:** verified.
- **Severity reasoning:** P1, because it misleads families' sign-up decisions (Kenyan, West African and Cambridge families especially) and is a likely consumer-protection exposure.
- **Fix:** delete the stat strips and testimonials, or feed them from a public stats endpoint. Cut the board list to UNEB until others exist. Static copy, the same on all platforms.
- **Acceptance:** every number on public pages matches the database or is gone; only seeded curricula are listed.

### SP-007 · P1 · A password reset doesn't end existing sessions
- **Where:** API. `signup/handler.go:242-279` (`resetPassword` only sets the hash); `signup/store.go:159-164`; `identity/handler.go` (`consumeRefresh` + `issue`: every refresh issues a new pair with a fresh 7-day expiry).
- **Steps:** Sign in (keep the tokens). Reset the password through `/forgot-password` and the emailed link. Then use the old access token on `/auth/me/` and the old refresh token on `/auth/token/refresh/`.
- **Expected:** both refused.
- **Actual:** 200 and 200 (a new pair was issued). The old password correctly fails (401) and the new one works.
- **Evidence:** `EV/jb-reset.jsonl` (last line).
- **Root cause:** verified.
- **Impact:** recovery doesn't evict an attacker; the session lives on as long as it keeps refreshing.
- **Fix:** add a per-user token version (or `password_changed_at`) checked on refresh and on access-token validation; revoke all refresh tokens on reset and on sign-out-everywhere. This is in the API, so it covers every platform.
- **Acceptance:** after a reset, pre-reset access and refresh tokens → 401.
- **Note:** I signed the surviving chain out afterwards (`EV/writes.jsonl`).

### SP-008 · P2 · Staff library items skip the review the screen promises, and staff can't remove them on a screen
- **Where:** `LibraryStaff.tsx:62` ("All Maple learners (after review)"); `api/internal/library/model.go:261-266` (admin global items → published + approved); `LiveLibrary.tsx` (cards have no remove action).
- **Steps:** As ADMIN on `/learn/library`, add an item with "All Maple learners (after review)". Then `GET /library/items/` as STUDENT.
- **Expected:** the label matches the behaviour, and there is an undo.
- **Actual:** the item was visible to the learner immediately; the only removal is `DELETE` by API (which I used).
- **Evidence:** `EV/ja-library.jsonl`; `EV/j/ja-4-after-global-1440.jpg`.
- **Root cause:** verified.
- **Fix:** label it "All Maple learners (published now)" for staff, add Remove/Unpublish to item cards for owners and admins, and add a confirmation step for platform-wide publishing.
- **Acceptance:** the label matches the outcome; staff can unpublish on screen at both widths and in the apps.

### SP-009 · P1 · The sign-in limit is per IP and counts successes: one person locks out a whole school or network
- **Where:** `api/internal/httpx/ratelimit.go:12-43` (fixed window, keyed by `clientIP`, in memory); `identity/handler.go:18-19,38` (10 a minute on `/auth/token/`).
- **Steps:** Make 10 wrong-password sign-ins on one account within a minute, then sign in correctly, as that person and as someone else on the same machine.
- **Actual:** 401 ×10, then 429 for my correct password and for the seeded ADMIN (`EV/jb-signin.jsonl`; `EV/j/jb2-rate-limited-1440.jpg`).
  - The UI shows "Too many requests. Try again shortly."
  - `Retry-After: 55s` is not a valid delay-seconds value.
  - There is no per-account limit, so password guessing spread across IPs isn't slowed per account.
- **Impact:** a class of 30 behind one school router, or a mobile carrier's shared address, gets 10 sign-ins a minute between them.
- **Fix:** limit failed attempts per account plus per IP (failures only), add a backoff, return integer `Retry-After`, and use a shared store (for example Postgres or Redis) so limits survive restarts and multiple instances.
- **Acceptance:** 30 different users from one IP sign in within a minute. Ten wrong passwords on one account slow that account only.
- **Platforms:** seen API and desktop web; all clients are affected.

### SP-010 · P2 · Recovery forms claim success when the request failed, and hang with no connection
- **Where:** `app/forgot-password.tsx:16-18` (`data?.message ?? 'If an account … we have sent a link'`); `app/activate.tsx:56-57` (same pattern); no try/catch around `api.POST` in `SignUpCard.tsx:95`, `forgot-password.tsx:16` or `activate.tsx:22`, so `busy` never resets.
- **Steps:** Simulate 429 or 500 and a dropped connection on each form.
- **Actual:**
  - Forgot-password on 429 or 500 → "we have sent a link".
  - Activate resend on error → the error plus "we have sent a new link".
  - Offline:
    - forgot-password spins forever;
    - sign-up stays "Creating your account…";
    - activation shows "Verifying" forever;
    - sign-in shows a raw "Failed to fetch" (LC-010).
- **Evidence:** `EV/jb-failures.jsonl`; `EV/j/fail-*.jpg`; `EV/j/jb3-forgot-network-failure-1440.jpg`.
- **Root cause:** verified.
- **Fix:** show the success text only on a 200; otherwise show the API detail, or "Couldn't reach Maple, check your connection", and reset busy in `finally`. Shared code, so it works on all platforms.
- **Acceptance:** with simulated 429, 500 and offline, each form shows a correct error and becomes usable again.

### SP-011 · P2 · Sign-in leads with five ways that don't exist; "Continue with Email" promises a magic link; no remember-me
- **Where:** `features/auth/SignInCard.tsx` (`PRIMARY`/`OTHERS`, `choose`, the subtitle); `lib/auth/token-store.web.ts` (refresh token in `sessionStorage`).
- **Description:**
  - WhatsApp, Phone + PIN, Google, Apple and Passkey are presented as the main options and each answers "coming soon".
  - "Continue with Email · Get a magic link in your email" opens an email + password form ("Magic links are coming soon.").
  - There is no "Keep me signed in": a second tab, or reopening the browser, is signed out (`EV/jb-signin.jsonl`, "second tab").
- **Fix:** show only Email + password ("Sign in with email") in real builds; add an explicit "Keep me signed in" that uses persistent storage only when ticked.
- **Acceptance:** every sign-in option shown works; the remember-me choice is honoured across tabs and restarts on web; native keeps its secure store.

### SP-012 · P2 · The staff portal is three thin pages that speak to someone else
- **Where:** Command `/`, `/more`, `/inbox`, `/learn/live`; `HomeStats.tsx:19-30`, `app/(app)/index.tsx:255-292`.
- **Description:**
  - The Overview ("Schools, adoption and platform health") shows no figures, just two quick actions.
  - `/more` ("Everything in Maple Command") is an empty card, and the phone has no More tab.
  - The bell opens "Invoices, payments and what your school has confirmed".
  - `/learn/live` says "Join your live classes".
  - `/network` labels Amina "School Admin".
- **Evidence:** `EV/inv-home-admin-*.jpg`, `EV/inv-more-admin-*.jpg`, `EV/inv-inbox-admin-1440.jpg`, `EV/j/admin-reach-_network-1440.jpg`.
- **Root cause:** verified.
- **Fix:** give staff real figures once SP-017's endpoints exist (schools, learners, open reports, health). Until then, remove the empty More page and the family copy. Shared layout on all platforms.
- **Acceptance:** each staff page states only true, staff-relevant facts, with at least health and the open-report count on the Overview.

### SP-013 · P3 · Signed-out footer links bounce silently back to sign-in
- **Where:** the footer on public pages (My Plan, Videos, Assignments, Progress, Library, Learning Resources, Downloads).
- **Actual:** the click goes to a signed-in route, then back to `/sign-in` with no message; on the sign-in page it looks dead. Extends RT-007.
- **Evidence:** `EV/exercise-public-*.jsonl`.
- **Fix:** hide signed-in links for visitors, or label them "Sign in to see…".
- **Acceptance:** no footer link a visitor sees ends without an explanation.

### SP-014 · P2 · The desktop public header overlaps at 1280–1440; "About" can't be clicked
- **Where:** `features/public/HomeNav.tsx:23-24` (`ALL_LINKS_WIDTH = 1280`: all 8 links show from 1280 up, but they only fit at about 1920).
- **Actual:** at 1440, "Pricing" is under the search icon and "About" is under "English", so a click on "About" hits the language button. At 1280, "About" is under "Sign in". 1920 is fine.
- **Evidence:** `EV/j/curriculums-header-{1280,1440,1920}.jpg`; `EV/exercise2-public.jsonl`.
- **Root cause:** verified.
- **Fix:** raise the breakpoint (or measure the bar and wrap links into the menu).
- **Acceptance:** from 1024 to 1920 no header items overlap, and every link is clickable.
- **Platforms:** desktop web only; native not affected.

### SP-015 · P2 · Email verification is optional (off by default), and emailed links point to the wrong site
- **Where:** `api/internal/config/config.go:59` (`REQUIRE_EMAIL_VERIFICATION` defaults to false) and `:62` (`APP_URL` defaults to `http://localhost:8081`); `identity/handler.go:79`.
- **Actual:**
  - User 38 signed in before activating.
  - The activation and reset emails linked to `:8081`, not the `:8098` site that was used.
  - Opening the activation link a second time says "This link is invalid or has expired" although the account is verified.
- **Evidence:** `EV/j/activation-email-learner1.txt`; `EV/jb-activate.jsonl`.
- **Root cause:** verified locally. Production values are unknown.
- **Fix:** make `REQUIRE_EMAIL_VERIFICATION` and `APP_URL` required when `APP_ENV=production` (fail closed, like `FINANCE_SANDBOX`); answer a re-used activation for a verified account with "Already verified, sign in".
- **Acceptance:** the production config refuses to start without them; a second click says "already verified".

### SP-016 · P2 · A learner's comment can never be published
- **Where:** `api/db/queries/netfeed.sql:128-155` (comments are inserted with a status; the queue selects posts only; no statement updates `net_comments.status`); `netfeed/store.go:246-260`.
- **Actual:** Agent 2's comment 1 on post 13 is `pending` (read-only SQL); no endpoint or role can approve it.
- **Fix:** include comments in `ModerationQueue` and add `POST /network/comments/{id}/moderate/`, with the screen from SP-002.
- **Acceptance:** a learner's comment appears in the queue, and after approval it is visible to others.

### SP-017 · P1 · No staff back office in the API: users, schools, payments, plans, verification, curriculum
- **Where:** all `api/internal/*/handler.go` (searched for role checks: admin powers exist only in netfeed moderation, library moderation, career requests and `createSchool`); `institutions/handler.go:106-108` (`listSchools` = `MySchools`); finance (`Only the school's headteacher, deputy or registrar…`); the access module is GET only; curriculum is GET only.
- **Actual:** see the table in 2.3 and `EV/api/admin-GET-*.txt`.
- **Impact:** even after the Command pages are built (RT-002), they have nothing to call. Maple can't support a school, refund a family, extend a trial, verify a teacher or school, or know who is on the platform.
- **Fix:** design the staff API (users, schools, payments read-only to start, plan grants, school/teacher verification, curriculum edits), each with an audit log, then build the pages.
- **Acceptance:** an ADMIN can list and search users and schools, see a school's payments, verify a school and grant a 7-day extension, each from a Command screen on desktop and phone, with an audit-log entry.

### SP-018 · P3 · A rejected library item's reason never reaches the author
- **Where:** `lib/library/library.ts:51-52` shows "Not approved" only; the API reply promises "a reason the author will see".
- **Evidence:** `EV/api/admin-library-reject.txt`; TEACHER `?mine=1` holds `rejection_reason` but the screen doesn't show it.
- **Fix:** show the reason on the author's card.
- **Acceptance:** the author sees "Not approved: <reason>".

### SP-019 · P3 · Sign-up reveals whether an email has an account
- **Where:** `signup/handler.go:110-112`. Register answers "An account with this email already exists. Sign in or reset your password.", while forgot-password and resend are careful not to reveal this.
- **Evidence:** `EV/api/register-existing-email.txt`.
- **Fix:** accept the sign-up silently and email the existing owner instead, or accept the risk explicitly.
- **Acceptance:** the register reply doesn't differ by whether the account exists.

## 5. Suspected but not confirmed

- **Production email and logs:** with no `SMTP_HOST`, `main.go:151-158` falls back to `LogMailer` with only a warning, in production too. Live 2-hour reset links would then sit in server logs. Code-verified, not tested in production.
- **Rate limiter scope:** it is in memory per process, so limits reset on restart and multiply across instances. Code only.
- **Design pages:** `/api/v1/design/pages/` serves 1.8 MB of sample data with no token. This is the design API only; config refuses it in production (`config.go:146-151`). The real build's public pages don't call it.
- **A new learner with no school:**
  - the home says "No live classes scheduled yet", while the API returns 7 open classes and 3 bootcamps for them;
  - the 30-day trial counts down on an almost empty product.
  - This is the learner lane (Agent 2); not verified on screen beyond the home page.
- **"Create school" offers Kenya and Rwanda**, but there is no curriculum for them. Not tested.
- **Self-moderation:** one reported post in the queue (post 14) was written by Amina, so the ADMIN moderates her own post.
- **Phone board links:** the KCSE, WAEC and Cambridge links on `/curriculums` at 390 weren't exercised (not counted visible).
- **The `/network` "⋯" menu for ADMIN** was not opened.
- **For Agent 7:** what else a self-registered teacher can do (answer or feedback, messaging) beyond the teachers' post I proved.

## 6. Writes made (`EV/writes.jsonl`, 25 lines; times UTC, from the API log)

| Time | As | Request | What | Record |
|---|---|---|---|---|
| 05:30:45 | ADMIN | POST `/network/posts/16/moderate/` publish | Approved Agent 2's pending AUDIT TEST post (pending → published), as the brief allows | net_posts 16 |
| 05:32:21 | ADMIN | POST `/library/items/` (screen) | "AUDIT TEST staff private item (A3)" | 316f3a66… (archived 05:33:52) |
| 05:32:34 | ADMIN | POST `/library/items/` (screen) | "AUDIT TEST staff platform item (A3)", published at once | 3146a8f9… (archived 05:33:52) |
| 05:33:06 | TEACHER | POST `/library/items/` (screen) | "AUDIT TEST teacher platform item (A3b)", under review | d1cef24f… |
| 05:33:21 | ADMIN | POST `/library/items/d1cef24f…/moderate/` | Rejected with a reason (an earlier teacher approve → 403 and a reject with no reason → 400 changed nothing) | d1cef24f… (archived 05:33:52) |
| 05:33:34 | — | 3 × DELETE | Sent with no token (a shell mistake): 401, nothing changed | — |
| 05:33:52 | ADMIN / TEACHER | 3 × DELETE `/library/items/{id}/` | Cleanup of my 3 items by id | — |
| 05:36:06 | signed out | POST `/auth/register/` (screen) | AUDIT TEST Learner, `audit.learner+1@example.invalid` | user 38 |
| 05:36:49–05:37:08 | signed out | POST `/auth/token/` ×3 | Wrong password, unknown email, right password | — |
| 05:37:45–05:38:00 | signed out | POST `/auth/activate/` ×5, `/resend-activation/` ×2 | Real token verified user 38; 4 refused | user 38 |
| 05:38:33 | user 38 | POST `/auth/token/` | Held a pre-reset session | — |
| 05:38:40–42 | signed out | POST `/auth/forgot-password/` ×2 | Unknown address, my account | — |
| 05:38:48–05:39:23 | signed out | POST `/auth/reset-password/` ×4 | Password changed once; 3 refused | user 38 |
| 05:39:36 | user 38 | refresh + 2 sign-ins | SP-007 proof | — |
| 05:44:01 | ADMIN | POST `/auth/logout/` | Sidebar sign-out | — |
| 05:44:56 | signed out | POST `/auth/register/` (screen) | AUDIT TEST Teacher, `audit.teacher+1@example.invalid` | user 39 |
| 05:45:04 | signed out | POST `/auth/register/` (screen, 390) | AUDIT TEST School, `audit.school+1@example.invalid` | user 40 |
| 05:45:32 | user 39 | POST `/network/posts/` (teachers) | Self-registered teacher post, published at once | net_posts 19 |
| 05:45:44 | ADMIN | POST `/network/posts/19/moderate/` remove | Cleanup of my post | net_posts 19 |
| 05:46:09 | user 40 | POST `/institutions/` (screen) | "AUDIT TEST School (self-registered, Agent 6)" + headteacher membership | institution 9 |
| 05:58:30 | signed out | POST `/auth/register/` ×2 | Existing email → 400; role admin → 400 | — |
| 06:05:10 | signed out | POST `/auth/token/` ×12 + ADMIN ×1 | Rate-limit test | — |
| ~06:08 | user 38 | POST `/auth/logout/` | Cleanup: revoked the session chain that survived the reset | — |

**Left in the database:**
- **Users:** 38–40, with no delete endpoint.
- **School:** institution 9 and its membership, with no delete endpoint.
- **Post 19:** status `removed`.
- **Post 16:** now `published`; it was pending before.
- **Library:** 3 items archived.
