# 13 · Before and after: redesign specifications for ten high-priority pages

## How to read this

Each page has three parts:
- **Before:** baselines, linked to existing evidence (paths are relative to this folder).
- **After:** the target, using only the components and tokens in `10-design-system-proposal.md`.
- **Platforms:** the rules that make it work on desktop (≥ 1024), on phones (< 600, web and installed web app), and in the native iOS and Android apps.

Every page sits inside `PortalShell` (or `PublicShell` / `AuthShell`). Every page uses `PageHeader` for its single h1 at `type.title` (28/36), with no transform scaling and no website footer in tools.

**Native, always:**
- `SafeAreaView` top and bottom;
- the status-bar style set for the surface;
- `Sheet` as a bottom sheet with Back to close;
- text that survives 200 % system size;
- targets 44 pt (iOS) / 48 dp (Android).

**Pages chosen by:**
- the money and safeguarding P0s (1, 2, 8);
- the lowest scores in `03` §7.1 (3, 4, 5, 6, 7);
- the most-visited surfaces (5, 9, 10).

---

## 1. School · Fees & Finance (`/admin/finance/fees`) and "Record payment"

**Before**
- **Screenshots:** `evidence/visual-design/real/admin_finance_fees-institution-1440.jpg`, `…-390.jpg`; `evidence/principal-verification/p0-record-payment-dblclick-1440.jpg` (the board still reads UGX 3,060,000 after two new receipts); `evidence/cross-platform/sheet-school.jpg` (Android tab set changes).
- **Scores:** design 60 / 59; overall 34 (P0 gate).
- **Problems:**
  - its own 18-item sidebar (SC-009);
  - 52 text nodes under 12 px (6 px at 1024);
  - a red-dominated chart;
  - the double-click double receipt (PV-001);
  - invoices with no term invisible (SC-001);
  - "Options for row N" as the only way to invoice a class (SC-008);
  - no bursary line (SC-003).

**After**
- **Frame:** `PortalShell` (school sidebar from the route manifest). `PageHeader` "Fees & Finance" with term and school pickers as `Select`s on the right; primary `Button` "Record payment"; secondary "Invoice a class".
- **`SubNav`:** Overview · Invoices · Payments · Bursaries · Instalments · Arrears · Reports (replaces the frame sidebar and the second fees page, SC-008).
- **KPI row:** `KpiRow` of 4 `KpiCard`s:
  - Billed;
  - Collected (% of billed);
  - **Waived by bursaries** (% of billed, closing the 9.7 % gap);
  - Outstanding.

  Neutral surfaces; status colour only on the arrears trend; values abbreviated ("UGX 5.94M") with the full value in the accessible name.
- **Content:**
  - "Collection trend": a bar chart with `data.cat` colours (collected `cat1`, outstanding `cat2`); never red-dominant.
  - "Payment status": a donut + legend.
  - "Recent payments": a `DataTable` with columns Receipt, Learner, Class, Method, Amount (tabular), Date, and a row menu with Reverse… (PV-002).
  - Invoices with no term appear under a "No term" filter chip (SC-001).
- **"Record payment" `Sheet`:**
  - learner or invoice `SearchField` with results as a list (not chips);
  - `MoneyField` (≤ remaining balance, shown under the field);
  - `Select` for method;
  - `DateField` for the day received;
  - the primary uses `useSubmit(intent)`, which locks on first press;
  - after a 2xx: inline success "Recorded UGX 400 · RCT-000014" with a "View receipt" link, and the KPI row and table refresh.
  - A second identical payment within 2 minutes asks "Record another UGX 400 for Daniel?".

**Platforms**
- **Desktop:** `page.wide` 1280; KPIs 4-up; table with sticky header.
- **Phone:** KPIs 2-up (no orphan); `DataList` rows (receipt, learner, amount, date); "Record payment" as a sticky bottom button above the tab bar.
- **Native:** the same; bottom sheet; `MoneyField` with the numeric keyboard; `DateField` with the native picker.
- **Acceptance:** PV-001 and SC-001 acceptance tests; no text under 12 px; axe 0; the phone tab set equals the school portal's on every page.

## 2. School · `/fees` (the form-dump page)

**Before**
- **Screenshots:** `evidence/visual-design/real/fees-institution-1440.jpg`, `fees-institution-390.jpg`.
- **Scores:** design 45 / 46.
- **Problems:** a label/value stack of 15 fee items, then about 40 full-width centred outline "buttons" used as a picker (VD-005, SC-017); a different total from Fees & Finance (SC-008).

**After**
- **Retire the route as a separate page.** The school's menu item "Fees" opens §1.
- **Fee structures:** become the "Fee structures" `SubNav` tab: a `DataTable` (Fee item, Grade/stream, Amount, Frequency, Term, Status) with "Add fee item" opening a `Sheet` form (`TextField`, `MoneyField`, `Select` for class level and term, `Switch` for active).
- **Pickers:** no list of more than 6 full-width buttons anywhere; pickers are `Select`.
- **Platforms:** desktop table / phone list; native bottom-sheet form.
- **Acceptance:** VD-005's acceptance; one fees surface per school; totals identical to the API summary.

## 3. Learner · Library (`/learn/library`)

**Before**
- **Screenshots:** `evidence/visual-design/real/learn_library-student-1440.jpg`; `evidence/principal-verification/rt001-learn_library-student-390.jpg` (crash); `evidence/cross-platform/sheet-library-rt001.jpg` (iOS and Android crash).
- **Scores:** design 52 / 43; overall 29.
- **Problems:**
  - a scaled frame with a 51.6 px title;
  - a clipped hero search;
  - "Thousands of e-books" above "4 items";
  - every cover the same icon;
  - "Genera/l";
  - crash on phones (RT-001);
  - search fixed to "Primary 6" (LC-008);
  - no reading progress (LC-005).

**After**
- **Header:** `PageHeader` "Library", subtitle "Books and resources for S3" (the learner's real class), `SearchField` in the header row (no hero photo).
- **`Tabs`:** All · Assigned to me · Continue reading · Completed.
- **Content:**
  - A grid of `Card`s with **generated typographic covers** (title on a token colour by subject), title, subject `Badge`, type ("PDF", "Worksheet") and progress bar when started.
  - Empty states per tab ("You haven't started a book yet. Books your teacher assigns appear here.").
- **Opening a book:** opens the in-app reader (`StageShell`) where available, so progress is recorded (LC-005). External PDFs say "Opens in a new tab".
- **Filters:** `FilterChip`s for subject; search uses the learner's level.
- **Platforms:** desktop grid 4-up in `page.standard`; phone 2-up cards; native the same with pull-to-refresh.
- **Acceptance:** RT-001's test (empty hub at 390, iOS, Android); search for "algebra" finds "Basic Algebra"; no text under 12 px.

## 4. Plans (`/plans`, learner, teacher, school)

**Before**
- **Screenshots:** `evidence/visual-design/real/plans-student-1440.jpg`, `plans-student-390.jpg`; `evidence/principal-verification/vd001-learner-plans-1440.jpg` and `lc003-plans-choose-basic-1440.jpg`.
- **Scores:** design 46 / 34; overall 41.
- **Problems:**
  - a separate shell with the old "Maple · Global Online School" lockup;
  - a cut-out photo;
  - cards flush to the edge;
  - an empty "We Accept";
  - 7 px text on phones;
  - every button pretends (LC-003);
  - an empty white box (V11-001).

**After**
- **Frame:** inside `PortalShell` with the trial `Banner`. `PageHeader` "Choose your plan", subtitle "Your free month ends 21 Nov 2026".
- **Plans:** three `Card` plan columns in `page.standard`: name, price per month (`type.kpi`), 4–5 included features with check icons, and one `Button` per card. The recommended plan has a `Badge` "Most chosen" and a `primaryLine` border (no gold fill on white).
- **Buttons:** until payments are live (T-46), the buttons are **not rendered**; the page states "Plans can be bought from <date>. Your access continues until then." No "Sample payment" text anywhere.
- **Removed:** "We Accept" until real methods exist; "Request a short extension" until it sends a request to staff (T-43).
- **Platforms:** desktop 3 columns; phone stacked cards with the recommended plan first; native the same; the paywall uses the native sheet only for checkout once live.
- **Acceptance:** VD-002's acceptance; no text under 12 px at 320–1920; header identical to the portal's other pages; 0 toast-only handlers.

## 5. School Network (`/network`, all roles) inside the shell

**Before**
- **Screenshots:** `evidence/principal-verification/vd001-learner-network-1440.jpg` (the navy rail replaces the learner's menu); `evidence/visual-design/real/network-student-390.jpg`; `evidence/cross-platform/sheet-parent.jpg` (hard-coded "Messages 3").
- **Scores:** design 56 / 54; overall 33.
- **Problems:**
  - a different product frame;
  - the learner menu unreachable on desktop (FP-005);
  - a 5,600 px feed;
  - 4.6× upscaled images;
  - a US campus photo as hero;
  - dead hashtags, "Saved", "Explore Now";
  - "Save" cut off on phones (AX-010);
  - changing tab sets (RT-012).

**After**
- **Frame:** `PortalShell` (the portal's own menu stays). `PageHeader` "School Network" with the role-appropriate primary action:
  - learner: "Ask a question";
  - teacher: "Ask my learners";
  - school: "Post an update", disabled with the reason "Your school is waiting for Maple verification" until verified (SC-010).
- **`SubNav`:** Feed · Questions · Schools · Events · Saved. Each tab is a real route; "Saved" lists saved posts (LC-014).
- **Feed:**
  - a single `page.narrow` column of post `Card`s: author `Avatar` (initials), role `Badge`, time, text, image at its natural size or smaller;
  - an action row of 4 `IconButton`s with labels that wrap to two lines on phones instead of overflowing.
  - Right rail on `expanded` only: "Your class" and "Upcoming events" (real data; "See all" goes to the matching tab).
- **Removed:** trending hashtags, the photo hero, "Explore Now", and the in-frame search until search exists (LC-007).
- **Learner answers:** show the teacher's feedback to their author only (TC-006, LP-005).
- **Platforms:** desktop with rail; phone single column and the portal's own tab bar (unchanged); native the same.
- **Acceptance:** FP-005 (the menu is still present after opening `/network`); RT-012 (tab sets identical); AX-010 (no action cut off at 320); 0 dead controls in the link pass.

## 6. Teacher · Classes (`/learn/live` as teacher)

**Before**
- **Screenshots:** `evidence/visual-design/real/learn_live-teacher-1440-top.jpg`, `learn_live-teacher-390.jpg`.
- **Scores:** design 54 / 52.
- **Problems:** a form dump with a 130 px dead gap; 1,080 px full-width bars; the menu says "Lessons" and the page says "Classes"; a past-date default (TC-012).

**After**
- **Naming:** one label, "Lessons", in the manifest and on the page.
- **Header:** `PageHeader` "Lessons", primary "Plan a lesson" (opens a `Sheet`).
- **Upcoming lessons:** a `DataList` grouped by day: time, class, room or link status, `Badge` (Draft / Published), and row actions (Edit, Publish, Cancel: TC-026).
- **"Plan a lesson" `Sheet`:**
  - `TextField` title;
  - `Select` class;
  - `DateField` + time (past dates refused);
  - duration `Segmented`;
  - "Online link": generated or pasted;
  - `Switch` for "Publish to learners now".
- **Platforms:** desktop list in `page.standard`; phone list with a sticky primary; native bottom sheet with native pickers.
- **Acceptance:** VD-005's acceptance; TC-012 (past date refused); one label per destination.

## 7. Public · home (`/welcome`) and Curriculums (`/curriculums`)

**Before**
- **Screenshots:** `evidence/visual-design/real/curriculums-none-1440.jpg`; `evidence/principal-verification/ax001-curriculums-fresh-375.jpg` (one letter per line); `evidence/cross-platform/sheet-curriculums-ax001.jpg`.
- **Scores:** design 61 / 20.
- **Problems:**
  - `/welcome` and `/about` are "Coming soon" (SP-001);
  - header items overlap at 1280–1440 (SP-014);
  - a US college photo;
  - four exam boards claimed, one served (SP-006);
  - #418 and a layout swap on desktop (FP-004).

**After**
- **`/welcome` (`PublicShell`):**
  - hero on `surface.hero` with `type.heroPublic` "Learning without borders", one sentence on what Maple is and for whom, primary `Button` "Get started" (`accent.gold` on the dark hero is allowed), secondary "Sign in";
  - three `Card`s: For learners · For parents · For schools, each with what it does today;
  - "How it works" (static, no autoplay);
  - a curriculum strip (UNEB only until others exist).
  - **No statistics** until a stats endpoint exists.
  - Photo: Ugandan, licensed, WebP, ≥ 2× its display size.
- **Header:** only served pages; it collapses to a menu when it doesn't fit (measured, not a fixed 1280 px).
- **`/curriculums`:** keep the editorial layout; column width by `maxWidth`; no width branch before mount.
- **Platforms:** desktop and phone server-rendered with no layout swap; native opens on sign-in (unchanged) with "About Maple" linking to the same static content.
- **Acceptance:** SP-001 and SP-014 acceptance; `pageerror` = 0 at 900 and 1440; AX-001's fresh-load test at 320–390.

## 8. Sign-up (`/sign-up`)

**Before**
- **Screenshots:** `evidence/visual-design/real/sign-up-none-1440-top.jpg`, `sign-up-none-390.jpg`; `evidence/principal-verification/rt003-sign-up-1440.jpg`.
- **Scores:** design 51 / 56; overall 39 (P0 gate).
- **Problems:**
  - "Maple" navy on navy;
  - a ghosted stats strip under the testimonial;
  - generic provider glyphs;
  - a pink "Parent" tile;
  - `FitScale` at 8.8 px;
  - the false guardian promise (SP-003);
  - Terms and Privacy "Coming soon" (RT-003).

**After**
- **Layout:** `AuthShell` split (brand panel left on `expanded`: logo, one line, one licensed photo; **no figures, no testimonial**).
- **Form:**
  - role `RadioGroup` (Learner · Parent · Teacher · School; neutral tiles with `primary` selection);
  - name, email, password with a strength hint;
  - learner: class `Select` and date of birth `DateField`, both **sent to the API**.
- **Under 18:**
  - Shows: "We'll ask a parent or guardian to confirm. Until then you can … ."
  - The guardian's email is collected.
  - The account is created as `guardian_pending` (T-14 / T-44), or, under Edwin's interim decision, school-invite only, with honest copy.
- **Teacher and school:** "Your account will be checked by Maple before you can post or create a school" (T-11).
- **Consent line:** links to the published Terms and Privacy.
- **Platforms:** desktop split; phone single column without the brand panel; native the same with the native date picker.
- **Acceptance:** SP-003's acceptance; RT-003's acceptance; VD-008's acceptance (contrast ≥ 4.5:1 for every headline word); no figures on the page.

## 9. Maple staff · Overview (`/` as ADMIN)

**Before**
- **Screenshots:** `evidence/visual-design/real/home-admin-1440.jpg`, `home-admin-390.jpg`.
- **Scores:** design 54 / 55.
- **Problems:** "Platform Command Centre" with two quick-action rows and 80 % blank; no figures (SP-012); "Library moderation" leads to a page with no moderation (SP-002).

**After** (needs T-43)
- **Header:** `PageHeader` "Overview".
- **`KpiRow`:**
  - Open reports (links to Moderation);
  - Teachers awaiting verification;
  - Schools awaiting verification;
  - API health (from `/api/health/`).
- **Cards:**
  - "Moderation queue" (5 newest items with Approve / Remove and a reason);
  - "Verification queue";
  - "Recent sign-ups" (users, with role and verification status).
- **Navigation:** sidebar from the manifest (Overview, Moderation, Verification, Users, Schools, Payments, Curriculum, Library). Phone with a More sheet.
- **Until T-43 ships:** only Curriculum and Library, and no promise of "platform health".
- **Platforms:** desktop 4-up KPIs; phone 2-up and lists; native the same.
- **Acceptance:** SP-012 and SP-002 acceptance.

## 10. Report card (`/report/[id]`)

**Before**
- **Screenshot:** `evidence/visual-design/real/report_2-student-1440.jpg`.
- **Scores:** design 66 / 67.
- **Problems:** a stack of web cards; no school name or crest; class titles listed as subjects ("Primary 1A" on an S3 learner's report, PC-014).

**After**
- **`DocumentLayout`:**
  - letterhead (school logo, name, address);
  - learner block (name, class, term, dates, attendance summary);
  - subjects `DataTable` (Subject · CA /20 · Exam /80 · Total · Grade · Teacher's remark, tabular figures);
  - an overall row (average, grade, position if the school uses it);
  - class teacher's and head's remarks with names;
  - "Print / Download PDF".
- **Platforms:**
  - **Screen:** inside `PortalShell` at `page.narrow`.
  - **Print:** an A4 stylesheet with no app chrome.
  - **Native:** share sheet → PDF.
- **Acceptance:** VD-015's acceptance (a printed A4 page with no chrome); subjects are subjects (PC-014).

---

## Shared states (apply to all 164 routes)

**Before:** `evidence/visual-design/real/learn_billing-student-1440.jpg` and `-390.jpg` ("Coming soon" under a footer three times its size); `evidence/visual-design/real/learn_apply-student-1440.jpg` (bare red text); `evidence/visual-design/real/not-a-real-page-none-1440.jpg` (404 in a white void).

**After:**
- No "Coming soon" in real builds; unbuilt routes return `NotFound`.
- `ErrorState` and `NotFound` render inside the shell, with an icon, a title, one sentence and "Back to <portal home>".
- `/learn/apply` without a school redirects to the school directory.
