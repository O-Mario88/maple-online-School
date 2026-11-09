# 09c · Defect register: visual, performance, accessibility, cross-platform, architecture (VD, FP, AX, XP, DS)

Index, totals and the status key: [`09-defect-register.md`](09-defect-register.md). Field text is condensed from the source report; the source report has the full steps to reproduce.

### VD-001 · P1 · The product is six visual languages, not one design system

- **Portal / route:** all portals. Learner `/`, `/learn/live`, `/network`, `/plans`; school `/admin/finance/fees` and `/admin/academics` vs other school pages.
- **Component:** `components/shell/AppShell.tsx` / `PortalScreen.tsx` vs `RefScale`/`LightFrame` frames, `features/network/*` frame, `features/school/kit/AdminKit.tsx` `AdminDesk`, `features/learner/plan/*` pricing shell.
- **Description:** see section 4 and I-1. Headers, navigation, page width, title size (20–56 px) and tab style change between pages of one portal.
- **Severity (final):** P1
- **Root cause:** RC-3, RC-10, RC-16
- **Platforms:** seen D, P, And (`cross-platform/sheet-school.jpg`, `sheet-parent.jpg`), iOS (`sheet-learner-home.jpg` vs Library). PWA same as P.
- **Status:** Confirmed — Principal re-test: screenshots: /, /learn/live, /network, /plans in four frames
- **Evidence:** `evidence/visual-design/real/home-student-1440.jpg`, `learn_live-student-1440.jpg`, `network-student-1440.jpg`, `plans-student-1440.jpg`; `evidence/visual-design/sheets/real-school-desk-b.jpg`/`-c.jpg`. (source: `specialist/05-visual-design.md`)
- **Fix:** one `PortalShell` per role with `navFor(role)`; frames lose their sidebars and top bars; retire transform scaling (AX-008); School Network renders in the portal shell with a secondary in-page nav. Same RN components on all four platforms.
- **Effort:** XL
- **Acceptance test:** Playwright at 1440 and 390 for every working route per role: identical header/nav DOM signature within a portal; h1 font-size ∈ {28 (signed-in), 34/56 (public)}.
- **Related:** DS-003, RT-012, SC-009, FP-005

### VD-002 · P1 · Pricing page: a separate shell, cards off the edge, and 7 px text on phones

- **Portal / route:** `/plans` (learner, teacher, school).
- **Component:** `features/learner/plan/*` (`PricingDesk`, `PricingPhone`).
- **Description:** W2. Old "Maple · Global Online School" lockup, its own sidebar, no trial strip, empty "We Accept", the third card flush to the viewport edge at 1440, and transform-scaled text at 7–8.3 px on a 390 phone (11 nodes under 10 px).
- **Severity (final):** P1
- **Root cause:** RC-3, RC-7
- **Platforms:** seen D, P. Not checked: iOS, And (RefScale likely shrinks there too, per AX-008), PWA.
- **Status:** Confirmed — Principal re-test: screenshot: old "Maple Global Online School" lockup, own sidebar
- **Evidence:** `evidence/visual-design/real/plans-student-1440.jpg`, `plans-student-390.jpg`, `plans-teacher-390.jpg`, `plans-institution-390.jpg`; metrics `minPx 7`, `p10 8.3`. (source: `specialist/05-visual-design.md`)
- **Fix:** W2 spec; no text < 12 px at 320–1920; header identical to the portal's other pages. Cite LC-003 for the purchase flow.
- **Effort:** M
- **Acceptance test:** see source report

### VD-003 · P1 · Invented and seeded figures styled as verified facts

- **Portal / route:** `/sign-in`, `/sign-up`, `/curriculums`, `/learn/library`, `/learn/schools`, `/network/schools/[slug]`, `/learn/live`.
- **Component:** `/sign-in`, `/sign-up`, `/curriculums`, `/learn/library`, `/learn/schools`, `/network/schools/[slug]`, `/learn/live`.
- **Description:** section 6, H1–H6. Stat strips, an anonymous testimonial, a "Thousands of e-books" hero over 4 items, "Verified" badges with pass rates, tutor ratings. The design has no visual state for "unverified" or "self-reported".
- **Severity (final):** P1
- **Root cause:** RC-2
- **Platforms:** seen D, P; iOS and And (Agent 10's network and curriculums shots). Copy is platform-neutral.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/sign-in-none-1440-top.jpg` (bottom-left stats, testimonial); `learn_library-student-1440.jpg` (hero vs "All Resources 4 items"); `learn_schools-student-1440.jpg` (card stats); `learn_live-student-1440.jpg` (tutor cards). (source: `specialist/05-visual-design.md`)
- **Fix:** delete invented figures or feed them from real counts; give school figures a "Self-reported" or "Verified by Maple on <date>" label; hide tutor marketplace cards until bookable. Cite SP-006.
- **Effort:** M
- **Acceptance test:** every number on public pages and school cards matches the database or carries a provenance label.
- **Merged:** duplicate of **SP-006**; tracked there.

### VD-004 · P2 · The marketing website footer sits under working tools, inconsistently

- **Portal / route:** 43 of 67 signed-in desktop views and 39 of 67 phone views (`evidence/visual-design/real-layout.jsonl`).
- **Component:** `components/shell/PageScroll.tsx` + `features/public/SiteFooter.tsx`.
- **Description:** newsletter signup, app-store badges, "Secure · Global" badges and about 30 links appear under the timetable, ledger and marking pages. The footer takes ≥ 40% of the page on 13 desktop and 24 phone views. It is missing on 24 desktop views: learner Home, every assignment detail and feedback page, all School Network pages…
- **Severity (final):** P2
- **Root cause:** RC-3
- **Platforms:** seen D, P, PWA (Agent 10). Not on iOS/And (the footer is web-only by design).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/more-student-390.jpg`, `teach_grading-teacher-1440.jpg`, `learn_billing-student-390.jpg`. (source: `specialist/05-visual-design.md`)
- **Fix:** no website footer in signed-in shells; a single 40 px legal line (© · Privacy · Terms) at the end of the content. Keep the footer on public pages only. Cite RT-007 for its dead links.
- **Effort:** S
- **Acceptance test:** no "Stay in the Loop" text on any signed-in route.

### VD-005 · P2 · Form-dump pages for finance and teaching

- **Portal / route:** school `/fees`; teacher `/learn/live` and `/learn/library`; staff `/learn/library`.
- **Component:** school `/fees`; teacher `/learn/live` and `/learn/library`; staff `/learn/library`.
- **Description:** W4 and W9. Label/value stacks instead of tables; 130–230 px dead gaps below single-line inputs; full-width (1,000–1,340 px) bars; dozens of full-width centred outline buttons used as a picker; `YYYY-MM-DD` text fields with past-date defaults.
- **Severity (final):** P2
- **Root cause:** RC-6
- **Platforms:** seen D, P. Not checked iOS, And (same components).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/fees-institution-1440.jpg`, `learn_live-teacher-1440-top.jpg`, `learn_library-teacher-1440.jpg`, `learn_library-teacher-390.jpg`. (source: `specialist/05-visual-design.md`)
- **Fix:** W4/W9 specs (`Table`, `Sheet`, `Select`, date pickers).
- **Effort:** M
- **Acceptance test:** no input box taller than 48 px unless it is a description field; no list of more than 6 full-width buttons on any page.

### VD-006 · P2 · Imagery that is off-market, upscaled or placeholder

- **Portal / route:** `/curriculums`, all four School Network homes, `/network/schools/[slug]`, `/learn/live`, `/learn/library`, `/learn/schools`, `/sign-in`, `/sign-up`.
- **Component:** `/curriculums`, all four School Network homes, `/network/schools/[slug]`, `/learn/live`, `/learn/library`, `/learn/schools`, `/sign-in`, `/sign-up`.
- **Description:** P14 and P15. One North American campus photo reused as a Ugandan school and as Maple's own hero; glossy uniformed-student and headset portraits; a 141 px image shown at 324–346 px; identical "EXAM TIPS" thumbnails; identical icon covers; blank testimonial avatars.
- **Severity (final):** P2
- **Root cause:** local (no shared cause)
- **Platforms:** seen D, P, iOS, And (`cross-platform/sheet-curriculums-ax001.jpg`, `sheet-parent.jpg`).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/curriculums-none-1440.jpg`, `network_schools_greenhill-student-1440.jpg`, `network_learning-student-1440.jpg` (third post), `learn_live-student-1440.jpg`; `evidence/visual-design/real-metrics.jsonl` `imgs` (`up2x` 4.6–4.9). (source: `specialist/05-visual-design.md`)
- **Fix:** an image policy (I-10); licensed, market-representative photography ≥ 2× display size; server-side image sizing for user uploads; generated typographic covers; no avatar circle without a photo or initials.
- **Effort:** M
- **Acceptance test:** no image displayed above 1.25× its natural width at DPR 2; no single photo used for more than one subject.

### VD-007 · P2 · Two type scales, 78 literal sizes, and content text under 12 px

- **Portal / route:** `/learn/schools`, `/learn/live`, `/plans`, `/sign-up`, `/admin/academics`, `/admin/finance/fees` (sizes below 10 px); every page for the scale split.
- **Component:** `/learn/schools`, `/learn/live`, `/plans`, `/sign-up`, `/admin/academics`, `/admin/finance/fees` (sizes below 10 px); every page for the scale split.
- **Description:** P7 and P8. h1 at 18 sizes; `TypeScale` (28) vs `theme.ts Type` (32); 1,275 literal sizes under 12 px in code; 13 nodes under 10 px on `/learn/schools`.
- **Severity (final):** P2
- **Root cause:** RC-7
- **Platforms:** seen D, P. iOS and And: font scale breaks layouts (XP-003); sizes are not checked there.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real-metrics.jsonl` (`minPx`, `under10`, `h1px`); grep counts in section 5. (source: `specialist/05-visual-design.md`)
- **Fix:** I-4; delete `theme.ts Type` or alias it to `TypeScale`; ratchet the `fontSize` ceiling in `design-system.test.ts` down per release; minimum 12 px content, 11 px only for badges.
- **Effort:** L
- **Acceptance test:** `e2e/quality-limits.json` text-under-12 count = 0 for content on every working route.

### VD-008 · P2 · Sign-in and sign-up visual defects

- **Portal / route:** `/sign-in`, `/sign-up`.
- **Component:** `features/auth/SignInPanel.tsx`, `SignUpPanel.tsx`, `SignUpCard.tsx`.
- **Description:** The second word of the headline ("Maple") is set in a navy close to the panel's navy and is nearly invisible. - Sign-up's stats strip is ghosted to near-invisibility and partly covered by the testimonial card. - Google, Apple and Microsoft are shown with a globe and a plain circle, not their marks (reads as fake). - Pi…
- **Severity (final):** P2
- **Root cause:** RC-2
- **Platforms:** seen D, P. Not checked: iOS, And (Agent 10's `sign-in-android.jpg` shows the same provider list).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/sign-in-none-1440-top.jpg` (headline, y≈225), `sign-up-none-1440-top.jpg` (headline; bottom-left strip; provider row; role tiles). (source: `specialist/05-visual-design.md`)
- **Fix:** Headline accent in `Maple.goldSoft` or white. - Remove the stat strip and testimonial (VD-003). - Show only the sign-in methods that exist (SP-011), with the official provider marks per brand guidelines. - Role tiles neutral with blue selection. - Remove FitScale (AX-008).
- **Effort:** M
- **Acceptance test:** contrast of every headline word ≥ 4.5:1; axe colour-contrast 0.

### VD-009 · P2 · Clipping and truncation on working pages

- **Portal / route:** `/learn/library`: the hero search field is cut by the hero's bottom edge, and the tag wraps as "Genera / l". - Public header overlap at 1440 (SP-014). - `/plans`: cards touch the edge. - School ledger phone: "UGX 5,942,6…". - Timetable: "Room / 1" orphan lines. - School Network post actions on phone (AX-010).
- **Component:** `/learn/library`: the hero search field is cut by the hero's bottom edge, and the tag wraps as "Genera / l". - Public header overlap at 1440 (SP-014). - `/plans`: cards touch the edge. - School ledger phone: "UGX 5,942,6…". - Timetable: "Room / 1" orphan lines. - School Network post actions on phone (AX-010).
- **Description:** `/learn/library`: the hero search field is cut by the hero's bottom edge, and the tag wraps as "Genera / l". - Public header overlap at 1440 (SP-014). - `/plans`: cards touch the edge. - School ledger phone: "UGX 5,942,6…". - Timetable: "Room / 1" orphan lines…
- **Severity (final):** P2
- **Root cause:** RC-7
- **Platforms:** seen D, P. Not checked: iOS, And.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/learn_library-student-1440.jpg`, `curriculums-none-1440.jpg` header, `admin_finance_ledger-institution-390.jpg`, `admin_timetable-institution-1440.jpg`. (source: `specialist/05-visual-design.md`)
- **Fix:** layout by flex wrap and `maxWidth`; `numberOfLines` on tags; KPI values auto-fit or abbreviate ("UGX 5.94M"); no absolutely-positioned search inside a fixed-height hero.
- **Effort:** M
- **Acceptance test:** Playwright clipped-text probe (scrollWidth > clientWidth on text nodes) = 0 at 390 and 1440.

### VD-010 · P2 · Duplicate component styles: tabs, KPI tiles, buttons, radii

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** P3–P6, I-5, I-6. Five tab styles; decorative KPI tints with 3+1 orphan wraps on phone; at least 10 button fills, including gold primaries on white; 14 card radii.
- **Severity (final):** P2
- **Root cause:** RC-6
- **Platforms:** seen D, P, iOS, And (`sheet-learner-home.jpg` shows the 3+1 KPI wrap on all three).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/learn_schools-student-1440.jpg`, `home-student-390.jpg` (orphan "Coming up" tile), `admin_attendance-institution-1440.jpg`; code counts (shared `Tabs` used by 2 files, 41 hand-rolled). (source: `specialist/05-visual-design.md`)
- **Fix:** `Tabs`, `KpiCard`, `Button` and `Radii` only; migrate per page; guard test fails on new hand-rolled tab styles.
- **Effort:** L
- **Acceptance test:** design-system test counts drop each release; KPI rows are 4 / 2 / 1 columns with no orphan.

### VD-011 · P2 · Placeholder, empty and error states are the product's weakest surfaces

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** I-3, P13. "Coming soon" on 112 routes under a footer three times its size; a bare red error; a blank staff More card; 404 in a void; "This page isn't part of your account" flashes (RT-005).
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** seen D, P; the shared error card is seen on iOS and And (`sheet-library-rt001.jpg`).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/learn_billing-student-1440.jpg`, `learn_apply-student-1440.jpg`, `more-admin-390.jpg`, `not-a-real-page-none-1440.jpg`. (source: `specialist/05-visual-design.md`)
- **Fix:** W1, W6, W8 specs and I-3; one `EmptyState` / `ErrorState` / `NotFound` set.
- **Effort:** M
- **Acceptance test:** every state has a title, one sentence and a way back; no bare text states.

### VD-012 · P2 · An internal developer page is served to customers

- **Portal / route:** `/design-system` (real build, any signed-in user).
- **Component:** `/design-system` (real build, any signed-in user).
- **Description:** `/design-system` (real build, any signed-in user). `evidence/visual-design/real/design-system-student-1440.jpg`. - seen D, P. Native not checked (route exists in the same router). - register the route only when `__DEV__` or the design data flag is on; return the 404 otherwise. - …
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** seen D, P. Native not checked (route exists in the same router).
- **Status:** Confirmed — Principal re-test: browser: /design-system served to a learner
- **Evidence:** `evidence/visual-design/real/design-system-student-1440.jpg`. (source: `specialist/05-visual-design.md`)
- **Fix:** register the route only when `__DEV__` or the design data flag is on; return the 404 otherwise.
- **Effort:** M
- **Acceptance test:** `/design-system` on the real build returns the 404 page.

### VD-013 · P3 · Content width and title alignment change from page to page

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** I-8, P11. Centred 672 px columns, full-width pages and 340 px columns in one portal; the h1 left edge takes 16 different positions on signed-in desktop pages.
- **Severity (final):** P3
- **Root cause:** RC-3, RC-7
- **Platforms:** D. P is unaffected (full width).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real-layout.jsonl` (`h1Left`); compare `learn_assignments-student-1440.jpg` with `fees-student-1440.jpg`. (source: `specialist/05-visual-design.md`)
- **Fix:** `Screen` width presets by page type, left-aligned to one content edge.
- **Effort:** S
- **Acceptance test:** h1 left edge identical on all pages of a portal at 1440.

### VD-014 · P3 · Phone headers appear on some pages and not others

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** P20. 14 of 67 phone views show a logo bar with bell and avatar, and 53 of 67 start straight with the h1. On native the plain pages then draw under the status bar (XP-001).
- **Severity (final):** P3
- **Root cause:** RC-3
- **Platforms:** seen P, PWA, iOS, And.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/home-student-390.jpg` vs `learn_live-student-390.jpg`; `cross-platform/sheet-safe-areas.jpg`. (source: `specialist/05-visual-design.md`)
- **Fix:** one phone top bar per portal (logo or page title, bell, avatar) inside `SafeAreaView edges={['top']}`.
- **Effort:** S
- **Acceptance test:** every phone route shows the same top bar.

### VD-015 · P3 · The report card does not look like an official document

- **Portal / route:** `/report/[id]`.
- **Component:** `/report/[id]`.
- **Description:** a stack of web cards with no school name, crest, learner details block, term dates, signatures or print layout; class titles listed as subjects (PC-014).
- **Severity (final):** P3
- **Root cause:** local (no shared cause)
- **Platforms:** seen D, P.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/report_2-student-1440.jpg`. (source: `specialist/05-visual-design.md`)
- **Fix:** a document layout: - letterhead with school logo, name and address; - learner block (name, class, term, dates); - a subjects table (Subject, CA /20, Exam /80, Total, Grade, Remark) in tabular figures; - an overall row; teacher and head remarks with names; - "Print / Download PDF".
- **Effort:** S
- **Acceptance test:** a printed A4 page with no app chrome.

### VD-016 · P3 · Raw data formatting in tools that handle money and marks

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** P22. "37.57/100", "balance UGX -4,000", ISO dates, `YYYY-MM-DD` inputs, "UGX 10,000,000,000" in designs.
- **Severity (final):** P3
- **Root cause:** RC-11
- **Platforms:** seen D, P, iOS, And (`sheet-learner-assignment1.jpg`).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/fees-student-1440.jpg`, `register_1-teacher-1440.jpg`, `learn_assignments-student-1440.jpg`. (source: `specialist/05-visual-design.md`)
- **Fix:** shared `formatMark` (one decimal, or an integer when whole), `formatMoney` (credit shown as "UGX 4,000 credit" in success colour), `formatDate` ("Mon 30 Nov"); native date pickers.
- **Effort:** S
- **Acceptance test:** no `-` money or ISO date strings rendered on any working route.

### VD-017 · P3 · Navigation labels and icons that don't match

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** P21. Teacher nav "Lessons" → page "Classes"; school "Curriculum" and "Academic year" share an icon, as do "Fees" and "Student ledger"; "More · Everything in Learner".
- **Severity (final):** P3
- **Root cause:** RC-3
- **Platforms:** seen D, P.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/visual-design/real/learn_live-teacher-1440-top.jpg`, `fees-institution-1440-top.jpg`, `more-student-1440.jpg`. (source: `specialist/05-visual-design.md`)
- **Fix:** one label per destination; unique Lucide icons (`calendar-range` for Academic year, `book-open-check` for Student ledger); subtitle "Everything else".
- **Effort:** S
- **Acceptance test:** see source report

### FP-001 · P1 · Signed-in pages are sent empty and stay white for ~11 s on a phone (~21 s as served today)

- **Portal / route:** Every signed-in page, all roles, on every cold open or refresh. Examples: `/`, `/learn/assignments`, `/teach/grading`, `/admin/attendance`.
- **Component:** `app/_layout.tsx:94–96` (`RootNavigator` returns `null` while `status === 'restoring'`) - `lib/auth/auth-context.tsx:50,55–67` (restore = refresh call, then status) - `app.json` `web.output: "server"` - `+html.tsx` (no shell markup) - Fonts: FP-007. JS weight: FP-008.
- **Description:** Every signed-in page, all roles, on every cold open or refresh. Examples: `/`, `/learn/assignments`, `/teach/grading`, `/admin/attendance`. - - `app/_layout.tsx:94–96` (`RootNavigator` returns `null` while `status === 'restoring'`) - `lib/auth/auth-context.tsx…
- **Severity (final):** P1
- **Root cause:** RC-10, RC-14
- **Platforms:** Seen on phone web (11.1–12.4 s gzipped, 20.1–22.3 s as served) and desktop web (0.13–0.22 s on this machine, white until then). PWA not checked. Native not checked: the native apps have no server HTML; they show the splash screen while restoring.
- **Status:** Confirmed — Principal re-test: curl: empty #root; 5 TTF preloads
- **Evidence:** `coldload-phone-gz.jsonl`, `coldload-phone-raw.jsonl`, `film/grading-teacher-390-slow4g-gz-sheet.jpg`, `curl http://localhost:8098/learn/assignments` (`#root` is 74 bytes). (source: `specialist/06-frontend-performance.md`)
- **Fix:** 1. Fix the fonts (FP-007). 2. While `restoring`, render the
- **Effort:** L
- **Acceptance test:** On the Lighthouse mobile profile, a cold load of `/learn/assignments` reaches FCP ≤ 1.8 s and LCP ≤ 2.5 s (median of 3), and no frame after 1 s is white.
- **Related:** FP-007, XP-005

### FP-007 · P1 · Fonts: 1.68 MB of TTF preloaded on every page (part of FP-001)

- **Portal / route:** All pages. The HTML has 5 × `<link rel="preload" as="font">` and `@font-face` rules with no `font-display`.
- **Component:** `lib/fonts/inter.ts` (5 faces: 400, 400 italic, 500, 600, 700, TTF from `@expo-google-fonts/inter`), loaded via `useFonts` in `app/_layout.tsx:39`.
- **Description:** All pages. The HTML has 5 × `<link rel="preload" as="font">` and `@font-face` rules with no `font-display`. - `lib/fonts/inter.ts` (5 faces: 400, 400 italic, 500, 600, 700, TTF from `@expo-google-fonts/inter`), loaded via `useFonts` in `app/_layout.tsx:39`. - …
- **Severity (final):** P1
- **Root cause:** RC-10, RC-14
- **Platforms:** Seen on desktop web and phone web. Native bundles the fonts locally (not a network cost; not checked).
- **Status:** Confirmed — Principal re-test: curl: 5 TTF preloads on a signed-in page
- **Evidence:** `coldload-phone-gz.jsonl` vs `coldload-phone-gz-nofonts.jsonl`; `curl /learn/assignments / grep preload`. (source: `specialist/06-frontend-performance.md`)
- **Fix:** On the web: WOFF2, a Latin subset, `font-display: swap`, at most 2–3 weights. - Drop the italic, or synthesize it. - Preload only the 400 weight. - Set a sans-serif fallback stack (not the browser's serif default). - Native keeps the TTFs.
- **Effort:** S
- **Acceptance test:** Total font bytes ≤ 150 KB on a cold load, and FCP on the phone profile no worse than with fonts blocked +0.3 s.
- **Merged:** duplicate of **FP-001**; tracked there.

### FP-002 · P2 · The first visit to every page blanks the page area for ≥ 300 ms ("navigation blanks the screen")

- **Portal / route:** All portals, every menu destination not yet opened in the session:
- **Component:** Expo Router lazy screens: `node_modules/expo-router/build/useScreens.js:311` and `views/SuspenseFallback.js` (fallback `null` in production) - React 19 `FALLBACK_THROTTLE_MS = 300` (`react-dom-client.development.js:30031`) - Menus navigate with `router.push` outside a transition (`lib/menu-nav.ts:22–24`)
- **Description:** All portals, every menu destination not yet opened in the session: first-visit hops. - - Expo Router lazy screens: `node_modules/expo-router/build/useScreens.js:311` and `views/SuspenseFallback.js` (fallback `null` in production) - React 19 `FALLBACK_THROTTLE_…
- **Severity (final):** P2
- **Root cause:** RC-14
- **Platforms:** Seen on desktop web (median 300 ms white) and phone web (unthrottled 117 ms median as scored; throttled 333 ms median, up to ~600 ms). PWA not checked. Native probably not affected (one bundle, no lazy chunks); unconfirmed.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `nav-desktop.jsonl`, `nav-phone*.jsonl`, `nav-film/desktop-STUDENT-02.jpg`, `nav-film/phone-throttled-TEACHER-03.jpg`; probe output in section 5 (chunks done at +75 ms, screen mounted at +367 ms). (source: `specialist/06-frontend-performance.md`)
- **Fix:** Wrap menu navigation in `startTransition`, so React keeps the old screen visible while the new one suspends. - Prefetch each menu destination's route chunk when the shell mounts or on idle (Expo Router `router.prefetch(href)`, or import the menu routes' modules on idle). - Give the root layout a real `SuspenseFallback`…
- **Effort:** M
- **Acceptance test:** In the navigation loop (`scripts/nav.mjs`), **0** hops have a page-region frame ≥ 98.5% uniform, and first-visit click→content is ≤ 300 ms on desktop.

### FP-003 · P2 · Staff see the learner's shell, and often "This page isn't part of your account", on every cold load and refresh (RT-005, widened)

- **Portal / route:** Teacher, parent, school and Maple staff, on every cold load and refresh, including `/`. The notice appears on pages outside the learner area (`/teach/grading`, `/admin/*`):
- **Component:** `lib/portal-context.tsx:44` and `lib/access/use-role.ts:13` (fall back to `['learner']` until `/me` loads) - `AppShell.tsx:43–44,110,131` (draws the learner chrome and `NotForRole`) - `access-context.tsx:70–72,152–163` (asks `payer=learner` and gets a 403)
- **Description:** Teacher, parent, school and Maple staff, on every cold load and refresh, including `/`. The notice appears on pages outside the learner area (`/teach/grading`, `/admin/*`): each. - - `lib/portal-context.tsx:44` and `lib/access/use-role.ts:13` (fall back to `['…
- **Severity (final):** P2
- **Root cause:** RC-4
- **Platforms:** Seen on desktop web (learner top bar labelled "Learner" plus the notice, ~80 ms: `film/attendance-inst-1440-fast-sheet.jpg`, frame `002-321ms.jpg`; teacher home `film/home-teacher-1440-fast-sheet.jpg`) and phone web (learner tab bar plus the notice, 11.20 → 11.42 s: `film/grading-teacher-390-slow4g-gz-sheet.jpg`). Refr…
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** as listed above; `coldload-desktop.jsonl` `notices`, `apis`. (source: `specialist/06-frontend-performance.md`)
- **Fix:** Have `usePortal` / `useWho` return `pending` while `me` is loading. - `AppShell` then renders a neutral frame with no menu, and `forbidden = false`. - `useLiveAccess` stays disabled until the portal is known. - Works the same on all platforms.
- **Effort:** S
- **Acceptance test:** On a throttled refresh of `/admin/attendance`, no frame shows "Learner" or the lock notice, and the load makes 0 4xx requests and one `/auth/me/` call.

### FP-004 · P2 · Public pages throw #418 at ≥ 900 px: the server renders the phone layout and the browser throws it away

- **Portal / route:** Every public page at ≥ 900 px (`/sign-in`, `/welcome`, `/sign-up`, `/forgot-password`, `/curriculums`, `/about`, `/help` …).
- **Component:** react-native-web `Dimensions` is 0×0 on the server (`dist/exports/Dimensions/index.js:14–27`). Width branches in `app/sign-in.tsx:25–28` (`DESKTOP_MIN = 900`), `features/auth/AuthPage.tsx:17`, `AuthChrome.tsx:67`, `features/public/*`.
- **Description:** Every public page at ≥ 900 px (`/sign-in`, `/welcome`, `/sign-up`, `/forgot-password`, `/curriculums`, `/about`, `/help` …). - react-native-web `Dimensions` is 0×0 on the server (`dist/exports/Dimensions/index.js:14–27`). Width branches in `app/sign-in.tsx:25–…
- **Severity (final):** P2
- **Root cause:** RC-8
- **Platforms:** Seen on desktop web, from 900 px up. Not on phone web (≤ 899 px: 0 errors). PWA not checked. Native not applicable (no server rendering).
- **Status:** Confirmed — Principal re-test: browser: #418 at 900 and 1440 px, none at 390 and 899
- **Evidence:** `film/signin-none-1440-slow4g-gz-sheet.jpg`, `film/signin-none-1440-slow4g-sheet.jpg`, `hydration-418-widths.json` (threshold exactly 900), probe table in section 4. (source: `specialist/06-frontend-performance.md`)
- **Fix:** Don't branch the first render on window width. Use CSS media queries (react-native-web `StyleSheet` with `@media` via a responsive style helper), or render both layouts and hide one with CSS. - Alternatively, render a width-neutral server output and switch only after mount (`useEffect`), accepting one swap. - Native is…
- **Effort:** M
- **Acceptance test:** No `pageerror` on any public page at 1440 or 390; at 1440 the first painted frame already shows the desktop layout.

### FP-005 · P2 · Designed-frame pages tear down and rebuild the whole shell ("the interface rebuilds")

- **Portal / route:** On desktop: - learner, teacher and parent `/network*` - school `/admin/academics` and `/admin/finance/fees` - also `/learn/schools` and `/learn/apply` (from the code; not navigated)
- **Component:** `lib/live-designs.ts:6–9` - `AppShell.tsx:74–78,91,108–110,133` (`ownFrame` drops the shell) - `AppShell.tsx:94,101`: `PortalScreen`'s shared frame is limited to design builds (`if (!design) return null`) - Each designed page draws its own frame (`features/portal/PortalFrame.tsx`, network frame)
- **Description:** On desktop: - learner, teacher and parent `/network*` - school `/admin/academics` and `/admin/finance/fees` - also `/learn/schools` and `/learn/apply` (from the code; not navigated) - - `lib/live-designs.ts:6–9` - `AppShell.tsx:74–78,91,108–110,133` (`ownFrame…
- **Severity (final):** P2
- **Root cause:** RC-3
- **Platforms:** Seen on desktop web. Phone web shows the tab-bar variant (RT-012: the parent's network tab bar and the school fees tabs differ). PWA not checked. Native likely (shared shell logic), not checked.
- **Status:** Confirmed — Principal re-test: browser: learner menu gone after opening /network (no reload)
- **Evidence:** `nav-film/desktop-STUDENT-04.jpg`, `nav-film/desktop-INSTITUTION-11.jpg`, `peek-STUDENT-_network-desktop.jpg`; "NOT ON /network" / "NOT ON /admin/academics" lines in `nav-desktop.jsonl`. (source: `specialist/06-frontend-performance.md`)
- **Fix:** One frame per portal at the layout level in real builds too: enable `layoutFrame` / `PortalScreen` for real builds. - Let designed pages render content only, or make the network frame include the portal's menu. - The same structure works on native.
- **Effort:** L
- **Acceptance test:** Clicking every menu item twice round, the visible sidebar or top bar DOM node is identical on every hop, and every portal menu item is reachable from every page.

### FP-006 · P2 · Large layout shifts: the free-trial strip and the site footer

- **Portal / route:** Teacher `/`: CLS 0.65 desktop, 0.23 phone. - Parent `/`: 0.54 / 0.14. - School `/admin/attendance`:
- **Component:** `features/access/TrialStrip.tsx:17` (`if (!access) return null`): the strip appears above everything once `/access/` answers. - `components/shell/PageScroll.tsx:38–40`: the lazy site footer renders directly under a page that is still a spinner, and is pushed off-screen when the data arrives. The comment at `:8–9` assum…
- **Description:** Teacher `/`: CLS 0.65 desktop, 0.23 phone. - Parent `/`: 0.54 / 0.14. - School `/admin/attendance`: / 0.32. - Teacher `/teach/grading`: 0.20. - - `features/access/TrialStrip.tsx:17` (`if (!access) return null`): the strip appears above everything once `/access…
- **Severity (final):** P2
- **Root cause:** RC-4
- **Platforms:** Seen on desktop web and phone web. PWA not checked. The trial strip is shared code (native likely); the footer is web-only.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `coldload-desktop.jsonl`, `film/home-teacher-1440-fast-sheet.jpg` (frame `011-884ms.jpg`), `film/attendance-inst-1440-fast-sheet.jpg` (frames at 404–521 ms: the navy footer under the spinner, then pushed down). (source: `specialist/06-frontend-performance.md`)
- **Fix:** Reserve the strip's height while `access` loads, or overlay it. - Don't render the footer until the page's primary query has settled. Alternatively, give the page a minimum height of one viewport so the footer starts below the fold.
- **Effort:** M
- **Acceptance test:** CLS ≤ 0.1 on all 12 routes in `scripts/coldload.mjs`, at both profiles.

### FP-008 · P2 · Every signed-in route is over the 445 KB JS budget; the budget check doesn't look at them

- **Portal / route:** All 24 signed-in routes measured: 505–652 KB gzipped, 45–75 files (`route-js.json`).
- **Component:** `scripts/check-bundle.mjs:21` (`PAGES = ['/sign-in', '/welcome', '/schools/pricing']`) - `app/(app)/index.tsx` route chunk: carries several portals' home views - Design-only code behind "Coming soon" (`/learn/careers` 652 KB, `/learn/plan` 596 KB) - Hard-coded sample schedule in `features/teacher/calendar/ScheduleLiveM…
- **Description:** All 24 signed-in routes measured: 505–652 KB gzipped, 45–75 files (`route-js.json`). - - `scripts/check-bundle.mjs:21` (`PAGES = ['/sign-in', '/welcome', '/schools/pricing']`) - `app/(app)/index.tsx` route chunk: carries several portals' home views - Design-on…
- **Severity (final):** P2
- **Root cause:** RC-1, RC-10
- **Platforms:** Seen on desktop web and phone web. Native ships one bundle (not checked).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `check-bundle.txt`, `route-js.json`, section 8. (source: `specialist/06-frontend-performance.md`)
- **Fix:** Add signed-in routes to `check-bundle.mjs`. - Split `/` by portal (lazy-import the active portal's home). - Don't import design views on routes that render "Coming soon" in real builds. - Move sample constants out of components. - Serve with brotli, HTTP/2 and immutable caching.
- **Effort:** M
- **Acceptance test:** `check:bundle` covers `/`, `/learn/assignments`, `/teach/grading`, `/admin/finance/fees` and `/network`, and each is ≤ 445 KB.

### FP-010 · P2 · Main-thread blocking on phones

- **Portal / route:** `/admin/finance/fees`, `/network`, teacher `/` at 4× CPU: TBT 372 / 423 / 263 ms; longest tasks 257 / 252 / 177 ms (`longtasks-phone.jsonl`, `traces/phone-*`).
- **Component:** `/admin/finance/fees`, `/network`, teacher `/` at 4× CPU: TBT 372 / 423 / 263 ms; longest tasks 257 / 252 / 177 ms (`longtasks-phone.jsonl`, `traces/phone-*`).
- **Description:** `/admin/finance/fees`, `/network`, teacher `/` at 4× CPU: TBT 372 / 423 / 263 ms; longest tasks 257 / 252 / 177 ms (`longtasks-phone.jsonl`, `traces/phone-*`). - Seen on phone web (emulated CPU). Desktop is fine (TBT 0–37 ms). Native not checked. - Parsing and…
- **Severity (final):** P2
- **Root cause:** RC-7
- **Platforms:** Seen on phone web (emulated CPU). Desktop is fine (TBT 0–37 ms). Native not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/06-frontend-performance.md`)
- **Fix:** Reduce JS (FP-008), and split heavy design views so they render below the fold after first paint.
- **Effort:** M
- **Acceptance test:** TBT ≤ 200 ms at 4× CPU on these three pages.

### FP-009 · P3 · Refetching and request waterfalls

- **Portal / route:** see source report
- **Component:** `app/_layout.tsx:36` (`QueryClient` with default `staleTime: 0`) - `useMe()` in `auth-context.tsx:127–139` is used by many components, so each new mount refetches. - `access-context.tsx:152–163` - `/admin/attendance`: one `attendance/daily/?class=N` per class (×10) - Teacher pages: `classes/{id}/roster/` ×3 - Mode swit…
- **Description:** `app/_layout.tsx:36` (`QueryClient` with default `staleTime: 0`) - `useMe()` in `auth-context.tsx:127–139` is used by many components, so each new mount refetches. - `access-context.tsx:152–163` - `/admin/attendance`: one `attendance/daily/?class=N` per class …
- **Severity (final):** P3
- **Root cause:** RC-4, RC-11
- **Platforms:** Seen on desktop web and phone web. Native likely (shared code), not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `nav-*.jsonl` (`meRefetch`, `dupApi`, `api`), `modeswitch-*.jsonl`, `coldload-desktop.jsonl`, `api-timings.tsv`. (source: `specialist/06-frontend-performance.md`)
- **Fix:** `staleTime` of a few minutes for `me` and `access`, with no refetch on mount for them. - A batched school attendance endpoint (`attendance/daily/?school=…&date=…`). - On a mode switch, invalidate only portal-scoped keys.
- **Effort:** S
- **Acceptance test:** A full menu loop makes exactly one `/auth/me/` call, and `/admin/attendance` loads with ≤ 3 attendance calls.

### FP-011 · P3 · Oversized, unoptimised and lazy above-the-fold images

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** Section 10. Logos at 466×411 / 1021×118 PNG (119 + 94 KB) shown at 34×30 / 104×12 on every signed-in page; a 165 KB photo at 96×96; PNG used for photo-like heroes and thumbnails; no WebP/AVIF; all images `loading=lazy`, including LCP candidates. - Seen on desk…
- **Severity (final):** P3
- **Root cause:** RC-14
- **Platforms:** Seen on desktop web and phone web. Native resizes differently (not checked).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/06-frontend-performance.md`)
- **Fix:** SVG for the logo. - `srcset`-sized WebP/AVIF for photos. - `loading="eager"` + `fetchpriority="high"` for the hero/LCP image. - Thumbnails at 2× their display size.
- **Effort:** S
- **Acceptance test:** No image over 2× its displayed pixels at the device DPR, and brand images ≤ 10 KB in total.

### FP-012 · P3 · History details: scroll lost on Back for designed pages, reset on refresh; Forward refetches

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** Back from Attendance to `/admin/finance/fees` (desktop) returned to the top (900 → 0) although the same DOM node was kept. - The parent's phone `/family/attendance` came back at 734 instead of 900. - Every refresh lands at the top. - Forward remounts the poppe…
- **Severity (final):** P3
- **Root cause:** RC-3
- **Platforms:** Seen on desktop web and phone web. Native not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `backfwd-desktop.jsonl`, `backfwd-phone.jsonl`. (source: `specialist/06-frontend-performance.md`)
- **Fix:** Persist and restore the page scroller's offset per route key; keep popped screens' query data fresh (`staleTime`).
- **Effort:** S
- **Acceptance test:** Back to any page restores its scroll within 10 px.

### AX-001 · P1 · The public Curriculums page collapses to one letter per line on every phone (fresh load)

- **Portal / route:** public `/curriculums`, the only public marketing page with real content in this build (RT-002 / SP-001).
- **Component:** `mobile/src/features/public/curriculums/CurriculumsPage.tsx:45–48, 79` (`column = { width: Math.min(width, COLUMN) }` from `useWindowDimensions`).
- **Description:** On a fresh load the hero h1 has
- **Severity (final):** P1
- **Root cause:** RC-8, RC-10
- **Platforms:** Seen: phone web at 320, 360, 375 and 390, touch. - Not affected: desktop (≥ 900 uses a different branch). - Not checked: PWA. Native: not applicable (no server rendering).
- **Status:** Confirmed — Principal re-test: browser fresh load 320/375/390: h1 width 0, height 1,360
- **Evidence:** `evidence/accessibility-responsive/scripts/manual7.mjs` output; `evidence/accessibility-responsive/shots/curriculums-fresh-{320,360,375}.jpg`; `evidence/route-crawl/curriculums-none-390.jpg`; `manual8.mjs` (12 collapsed blocks on `/curriculums`, 0 on 11 other public pages). (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Don't size from window width in the first render. Use `width: '100%', maxWidth: COLUMN` (pure styles, same on native), or render width-dependent layout only after mount.
- **Effort:** S
- **Acceptance test:** A Playwright fresh load at 320/360/375/390 shows no text element under 30 px wide and taller than 150 px on any public page.
- **Related:** FP-004

### AX-002 · P2 · [SHARED] Selected, checked and expanded states never reach screen readers on the web

- **Portal / route:** all portals. 270 tabs (desktop) and 490 (phone) without `aria-selected`; 74 / 63 radios, checkboxes and switches without `aria-checked`; 0 `aria-expanded` in the app; menus never mark the current page.
- **Component:** every `accessibilityState={{ selected / checked / expanded / busy }}`:
- **Description:** A screen reader hears "Learner: Student account, radio button" with no checked state, five "tab" items with no "selected", "Classes, tab", and the bottom tab bar with no current page. This explains TC-021, PC-003 (`aria-selected`) and the axe `aria-required-attr` result (135 critical nodes).
- **Severity (final):** P2
- **Root cause:** RC-6
- **Platforms:** Seen: desktop and phone web. - Correct on iOS and Android (native honours `accessibilityState`), not checked.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/accessibility-responsive/raw/summary.json` (`tabsNoSelected 270/270`, `radiosNoChecked 74/74`, `expandedAttr 0`); axe `aria-required-attr`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Replace `accessibilityState` with the cross-platform ARIA props React Native supports since 0.71 (`aria-selected`, `aria-checked`, `aria-expanded`, `aria-busy`, `aria-disabled`). Start in `Tap`, `Tabs`, `IconButton`, `Button`, `Sidebar`, `TabBar` and `PortalFrame`, then codemod the rest. Add a guard to `lib/design-syst…
- **Effort:** M
- **Acceptance test:** axe `aria-required-attr` = 0. Every `role=tab` has `aria-selected` and every radio, checkbox and switch has `aria-checked`, on the 85 pages.

### AX-003 · P2 · [SHARED] Every page has the same title, "Maple Online School"

- **Portal / route:** all 170 page loads, and after in-app navigation (Assignments, Library, Marking, Messages, Fees, Rosters, Timetable).
- **Component:** `mobile/src/app/+html.tsx:18` (static `<title>`). Only `app/schools.tsx` and `app/pay/[token].tsx` set their own `<Head><title>`.
- **Description:** all 170 page loads, and after in-app navigation (Assignments, Library, Marking, Messages, Fees, Rosters, Timetable). - `mobile/src/app/+html.tsx:18` (static `<title>`). Only `app/schools.tsx` and `app/pay/[token].tsx` set their own `<Head><title>`. - seen on d…
- **Severity (final):** P2
- **Root cause:** RC-3
- **Platforms:** seen on desktop and phone web. PWA: same code. Native: not applicable.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** see source report (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** A small `PageTitle` (expo-router `Head`) rendered by `PortalScreen` / `PageScroll` from the page's `PAGE_TITLE` text or the menu label. It is web-only and inert on native.
- **Effort:** S
- **Acceptance test:** Every route in `ROUTES` (`evidence/accessibility-responsive/scripts/routes.mjs`) has a unique, route-specific `document.title`, including after client navigation.

### AX-004 · P2 · [SHARED] No skip link and no landmarks: keyboard and screen-reader users must cross the whole menu on every page

- **Portal / route:** all 85 pages. Skip link 0/85; `main` 0/85; `navigation` 0/85; `banner` 2/85.
- **Component:** `components/shell/AppShell.tsx` (page container), `LearnerChrome.tsx` (header, `TopTabs`), `Sidebar.tsx`, `features/portal/PortalFrame.tsx`, the School Network frame, `features/public/HomeNav.tsx`.
- **Description:** all 85 pages. Skip link 0/85; `main` 0/85; `navigation` 0/85; `banner` 2/85. - `components/shell/AppShell.tsx` (page container), `LearnerChrome.tsx` (header, `TopTabs`), `Sidebar.tsx`, `features/portal/PortalFrame.tsx`, the School Network frame, `features/publ…
- **Severity (final):** P2
- **Root cause:** RC-3
- **Platforms:** seen on desktop and phone web. Native: landmarks are not a concept; nothing to fix there.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** see source report (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** `role="main"` on the page container, and `role="navigation"` with an `aria-label` on each menu. RN `role` props work on native (no-op). - A web-only skip link as the first child of `AppShell` and of the public frames, focusing the main region.
- **Effort:** S
- **Acceptance test:** On every page the first Tab stop is a visible-on-focus "Skip to main content" that moves focus into `main`. axe `region` (best-practice) is clean.

### AX-005 · P2 · [SHARED] Navigation is built from the wrong roles (tabs, menus, menubar)

- **Portal / route:** Learner desktop top menu: `role=tablist`, with the "More pages" button inside. - Every phone bottom tab bar: `role=tablist/tab`. - School, parent and staff sidebars: `role=menu/menuitem`. - School Network rails: `role=menu` holding `role=link`. - Public header: `role=menubar` holding links.
- **Component:** `components/shell/LearnerChrome.tsx:296` - `components/shell/TabBar.tsx:34` - `components/shell/Sidebar.tsx:44–53` - `features/portal/PortalFrame.tsx:76–87` - `features/teacher/frame/TeacherTabBar` - `features/public/HomeNav.tsx` - network rails (`features/network/*`)
- **Description:** Screen readers announce pages as "tab 3 of 5" with no tab panel. - In a menu they switch to menu mode, where arrow keys do nothing: measured ArrowDown on the school sidebar, focus stays on "Dashboard". - axe `aria-required-children` fires 30 times on 27 page loads.
- **Severity (final):** P2
- **Root cause:** RC-6
- **Platforms:** seen on desktop and phone web. Native: `accessibilityRole="tab"` on a bottom bar is appropriate on iOS/Android, so keep it native-only.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `manual1.json` `topNavSemantics`; `manual3.json` `school.menuSemantics` / `menuArrowDown`; axe table. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** On web, render menus as `nav` > list > links with `aria-current="page"` (this also answers RT-011 and LC-004). Use a `Platform.OS === 'web'` role switch so native keeps `tab`.
- **Effort:** M
- **Acceptance test:** axe `aria-required-children`/`aria-required-parent` = 0. The current page in each menu has `aria-current="page"`.

### AX-006 · P2 · [SHARED] Hand-built tab bars don't work with arrow keys or Space

- **Portal / route:** `/learn/schools` (main and list tabs), `/learn/library` filter tabs, network feed tabs, parent child pills and others:
- **Component:** `/learn/schools` (main and list tabs), `/learn/library` filter tabs, network feed tabs, parent child pills and others:
- **Description:** `/learn/schools` (main and list tabs), `/learn/library` filter tabs, network feed tabs, parent child pills and others: that set `accessibilityRole="tab"`. Only the shared `Tabs` (`components/ui/controls.tsx:37`, used in 11 files) handles arrows. - seen on desk…
- **Severity (final):** P2
- **Root cause:** RC-6
- **Platforms:** seen on desktop web. Native: not applicable (no arrow keys).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/raw/manual3.json` `schools.*`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Replace hand-built tabs with the shared `Tabs`. Add roving `tabIndex` and Space/Enter to it. `aria-selected` comes via AX-002.
- **Effort:** M
- **Acceptance test:** On each tablist, Arrow keys move between tabs and Space/Enter selects. Only the selected tab is in the Tab order.

### AX-007 · P2 · [SHARED] The keyboard focus ring is invisible on blue hero buttons and faint on the navy School Network rail

- **Portal / route:** learner home "Continue Learning" (ring `#2D4A6E` on hero `#2D4A6E` =
- **Component:** `mobile/src/global.css:18–21` (`:focus-visible { outline: 2px solid #2D4A6E }`); `controls.tsx` `focusRing`; `primitives.tsx` `buttonFocus`: one colour for every surface.
- **Description:** learner home "Continue Learning" (ring `#2D4A6E` on hero `#2D4A6E` = ); `/curriculums` "Find your subject", "Watch how it works" (1.28:1); every School Network page for every role, left rail (: 40 stops on `/network`, 22 on `/network/teaching`). 66 of 1,745 sa…
- **Severity (final):** P2
- **Root cause:** RC-6
- **Platforms:** seen on desktop web. Phone web: keyboard rare, not checked. Native: not applicable (platform focus).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/raw/manual4-ring-label-title.json`; `evidence/accessibility-responsive/shots/focusring-student-_.jpg` (no ring visible around "Continue Learning"); `focusring-student-_network.jpg`; `focusring-none-_curriculums.jpg`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** A two-tone ring that works on any surface, for example `outline: 2px solid #fff; box-shadow: 0 0 0 4px #2D4A6E`. Or a `focusOnDark` token (`Maple.goldSoft`, 12:1 on navy) applied inside dark frames.
- **Effort:** M
- **Acceptance test:** Every focus stop on the 16 pages in `manual4.mjs` has a ring of at least 3:1 against the surface around it.

### AX-008 · P2 · [SHARED] Scaled "reference" frames shrink text (to 6 px) and cancel browser zoom

- **Portal / route:** `/sign-in`, `/sign-up`: `FitScale`, `features/auth/AuthChrome.tsx:63–75`; scale = `min(width/1158, height/1020)`. - `/learn/schools`, `/learn/library`, `/learn/live`: `LightFrame` / `RefScale`, 1536 px reference. - `/admin/academics`, `/admin/finance/fees`: designed school frame. - `/plans`: `PricingDesk` 1672 /
- **Component:** `/sign-in`, `/sign-up`: `FitScale`, `features/auth/AuthChrome.tsx:63–75`; scale = `min(width/1158, height/1020)`. - `/learn/schools`, `/learn/library`, `/learn/live`: `LightFrame` / `RefScale`, 1536 px reference. - `/admin/academics`, `/admin/finance/fees`: designed school frame. - `/plans`: `PricingDesk` 1672 /
- **Description:** At a 1920 screen, zooming `/sign-in` from 100 % to 200 % leaves on-screen text at
- **Severity (final):** P2
- **Root cause:** RC-7
- **Platforms:** Seen: desktop web (1024–1920) and phone web (`/plans`). - Not checked: PWA. - Native: `RefScale` uses an RN transform, so text likely shrinks on small native screens too; not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/raw/manual2-zoom-reflow-spacing.json`; `sweep-desktop.jsonl` `textPx`; `evidence/accessibility-responsive/shots/plans-student-320.jpg`, `learn_schools-student-1024-scaled.jpg`, `admin_finance_fees-institution-1024-scaled.jpg`, `admin_academics-institution-1024-scaled.jpg`, `sign-in-1366x768.jpg`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Lay these pages out with flex/`maxWidth`, no transform. - As an interim step, never scale below 1 (`Math.max(1, …)`) and let the page reflow. - Remove the height term from `FitScale`.
- **Effort:** L
- **Acceptance test:** At 1440 and 1920, the median on-screen text at 200 % zoom is ≥ 1.9× the 100 % size on every page. - No text renders under 12 px at 1024 or on a 320 phone.

### AX-009 · P2 · The School Network desktop frame breaks between 960 and about 1100 px

- **Portal / route:** `/network`: hero action tiles overlap the hero copy and clip their labels ("Follow Schools & Institutions" → "Follow / schools / stitutio", "Opportuni…"); the post composer is crushed; feed tabs are cut off. - `/network/schools/greenhill`: "Apply Now" covers the school name; the subtitle "O-Level & A-Level · Jinja, Uga…
- **Component:** the School Network frame and hero, profile header (`features/network/*`, `NetworkProfilePage.tsx`).
- **Description:** `/network`: hero action tiles overlap the hero copy and clip their labels ("Follow Schools & Institutions" → "Follow / schools / stitutio", "Opportuni…"); the post composer is crushed; feed tabs are cut off. - `/network/schools/greenhill`: "Apply Now" covers t…
- **Severity (final):** P2
- **Root cause:** RC-8
- **Platforms:** seen on desktop web as STUDENT (960, 1024 and 1100 fresh loads). 1440: fine. 1180/1280: not checked. Other roles: not checked (same frame).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/shots/network-student-1024.jpg`, `_network-student-960-fresh.jpg`, `network_schools_greenhill-student-1024.jpg`, `_network_schools_greenhill-student-1100-fresh.jpg`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Let the hero tiles wrap under the copy below about 1200 px. Let profile actions wrap under the name. Size the composer flexibly.
- **Effort:** M
- **Acceptance test:** Fresh loads at 960, 1024, 1100, 1180 and 1280 show no overlapping or stacked text (screenshot review plus a check that no text box is under 24 px wide and over 80 px tall).

### AX-010 · P2 · Phone: School Network post actions run off the screen ("Save" cut off)

- **Portal / route:** `/network` (learner, parent), `/network/teaching`, `/network/school`, `/network/schools/[slug]`. - "Save" / "Saved" is 73–81 px past the card edge at 320, 18–26 px at 375, and 3–11 px at 390.
- **Component:** post action row in the network feed cards (`features/network/feed/*`).
- **Description:** `/network` (learner, parent), `/network/teaching`, `/network/school`, `/network/schools/[slug]`. - "Save" / "Saved" is 73–81 px past the card edge at 320, 18–26 px at 375, and 3–11 px at 390. - post action row in the network feed cards (`features/network/feed/…
- **Severity (final):** P2
- **Root cause:** RC-8
- **Platforms:** seen on phone web. Native: not checked (same component, likely).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/raw/resp-mobile.jsonl` (`cutOffSamples`); `evidence/accessibility-responsive/shots/r-network_teaching-teacher-320.jpg` (row ends at "Share"). (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** `flexWrap: 'wrap'` on the action row, or icon-only actions under 360 px.
- **Effort:** M
- **Acceptance test:** At 320, every action in a post card is fully inside the card.

### AX-011 · P2 · [SHARED] Toasts and inline status messages aren't reliably announced

- **Portal / route:** every toast (e.g. `/learn/schools` "Inquiry sent to …"); sign-up `problem` and `soon` texts.
- **Component:** `components/ui/ToastHost.tsx:10–12`: `if (!text) return null`, so the `aria-live` region appears together with its text. - `features/auth/SignUpCard.tsx:216–242`: same pattern.
- **Description:** every toast (e.g. `/learn/schools` "Inquiry sent to …"); sign-up `problem` and `soon` texts. - - `components/ui/ToastHost.tsx:10–12`: `if (!text) return null`, so the `aria-live` region appears together with its text. - `features/auth/SignUpCard.tsx:216–242`: …
- **Severity (final):** P2
- **Root cause:** RC-6
- **Platforms:** Seen: desktop web (DOM timing). - Native: `accessibilityLiveRegion` is Android-only. iOS VoiceOver gets nothing without `AccessibilityInfo.announceForAccessibility`; not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/raw/manual1.json` `toast`; `evidence/accessibility-responsive/shots/toast-send-inquiry.jpg`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Mount an always-present, visually empty `role="status"` region in `ToastHost` and put the text into it. On native, call `AccessibilityInfo.announceForAccessibility(text)` in `toast()`.
- **Effort:** M
- **Acceptance test:** A live region exists at page load. After a toast, its text changes inside that same node.

### AX-012 · P2 · [SHARED] Text contrast failures in tokens used across portals

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** see section 6. - Sidebar email (`Sidebar.tsx`, `accountEmail` style) 4.10:1 on 49 page loads. - Danger badge 3.96:1 (`primitives.tsx` `badgeColors` danger → `t.danger`). - "Most Popular" 3.18:1 (`/plans`). - Open-conversation time 4.47:1. - `/learn/apply` erro…
- **Severity (final):** P2
- **Root cause:** RC-7
- **Platforms:** seen on desktop and phone web. Same tokens on native, so likely there too; not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** axe `color-contrast` nodes in `sweep-*.jsonl`; `evidence/accessibility-responsive/raw/palette-contrast.md`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** `sidebarMuted` → `Maple.body` on `sidebarElement`. - Badge danger → `errorText`. - "Most Popular" on `warningText`. - Placeholders → `Maple.muted`, and show the date format as a visible hint. - Correct the "meets AA" comment in `theme.ts`. - Add a token-pair contrast test to `design-system.test.ts`.
- **Effort:** M
- **Acceptance test:** axe `color-contrast` = 0 on the 85 pages. The token test passes for every text/background pair in use.

### AX-015 · P2 · Keyboard and screen readers reach the hidden page behind "This page isn't part of your account"

- **Portal / route:** any page outside the role (e.g. `/teach/grading` as STUDENT), and the paywall cover.
- **Component:** `components/shell/AppShell.tsx:143–146`. `importantForAccessibility="no-hide-descendants"` and `accessibilityElementsHidden` are
- **Description:** any page outside the role (e.g. `/teach/grading` as STUDENT), and the paywall cover. - `components/shell/AppShell.tsx:143–146`. `importantForAccessibility="no-hide-descendants"` and `accessibilityElementsHidden` are (verified in `createDOMProps`), so the wrapp…
- **Severity (final):** P2
- **Root cause:** RC-4, RC-5
- **Platforms:** seen on desktop web. Native honours those props: probably fine there; not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/raw/manual1.json` `forbiddenPageTabStops`: 29 of the first 40 stops are behind the cover, including the "Learner Mode" switcher, footer links and the newsletter field. - `evidence/accessibility-responsive/shots/teach_grading-student-forbidden-focus.jpg`. - Sweep: 62 obscured stops. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Add `aria-hidden` (RN prop, cross-platform) and, on web, `inert` to the wrapper. Better, don't render the forbidden page at all (RT-006).
- **Effort:** M
- **Acceptance test:** On a forbidden route, Tab reaches only the shell and "Go home". No covered element is focusable.

### AX-013 · P3 · Field and control borders are too faint (1.4.11)

- **Portal / route:** `Field` input border `#CBD5E1` (1.48:1), `primitives.tsx` `input`. - `SearchField` border `#E2E8F0` (1.23:1), `controls.tsx` `search`. - Sheet outline buttons `#B8C6D8` (1.73:1), `Sheet.tsx` `outline`. - Sign-up inputs.
- **Component:** `Field` input border `#CBD5E1` (1.48:1), `primitives.tsx` `input`. - `SearchField` border `#E2E8F0` (1.23:1), `controls.tsx` `search`. - Sheet outline buttons `#B8C6D8` (1.73:1), `Sheet.tsx` `outline`. - Sign-up inputs.
- **Description:** `Field` input border `#CBD5E1` (1.48:1), `primitives.tsx` `input`. - `SearchField` border `#E2E8F0` (1.23:1), `controls.tsx` `search`. - Sheet outline buttons `#B8C6D8` (1.73:1), `Sheet.tsx` `outline`. - Sign-up inputs. - web seen; tokens shared with native. -…
- **Severity (final):** P3
- **Root cause:** RC-6
- **Platforms:** web seen; tokens shared with native.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** A `borderControl` token of at least 3:1 (about `#8792A6`).
- **Effort:** S
- **Acceptance test:** palette test.

### AX-014 · P3 · Accessible names don't contain the visible label (2.5.3)

- **Portal / route:** "View Profile" → "View Greenhill Academy profile", "Apply Now" → "Apply to Greenhill Academy" (`/learn/schools`). - "Join Class" → "Join Reading Comprehension" (learner home). - Footer and header language button "English (Global)" → "Language: English. Change language" (every page). - Logo text "Learning Without Border…
- **Component:** "View Profile" → "View Greenhill Academy profile", "Apply Now" → "Apply to Greenhill Academy" (`/learn/schools`). - "Join Class" → "Join Reading Comprehension" (learner home). - Footer and header language button "English (Global)" → "Language: English. Change language" (every page). - Logo text "Learning Without Border…
- **Description:** "View Profile" → "View Greenhill Academy profile", "Apply Now" → "Apply to Greenhill Academy" (`/learn/schools`). - "Join Class" → "Join Reading Comprehension" (learner home). - Footer and header language button "English (Global)" → "Language: English. Change …
- **Severity (final):** P3
- **Root cause:** RC-6
- **Platforms:** web seen. Voice Control on iOS uses the same names, so likely there too; not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/raw/manual4-ring-label-title.json` `label`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Start the name with the visible words ("View Profile, Greenhill Academy").
- **Effort:** S
- **Acceptance test:** the refined check in `manual4.mjs` returns 0.

### AX-016 · P3 · [SHARED] Menus and dialogs: no name, no expanded state, nested buttons, no arrow keys

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** Opening and closing work well: focus trap, Escape and focus return all pass. But every `role="dialog"` (learner More menu, profile menu, "How it works") has
- **Severity (final):** P3
- **Root cause:** RC-6
- **Platforms:** desktop web seen. Native: not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/raw/manual1.json` `moreMenu`, `profileMenu`, `howItWorks-*`; `evidence/accessibility-responsive/shots/menu-learner-more-open.jpg`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** `Sheet` passes `aria-labelledby` to its title. - The scrim becomes a sibling of the menu, not its parent. - Openers get `aria-expanded` and `aria-haspopup`.
- **Effort:** S
- **Acceptance test:** each dialog has a name. No `nested-interactive`. Opener state toggles.

### AX-017 · P3 · "How it works" plays itself even when the device asks for reduced motion

- **Portal / route:** `/curriculums` → "Watch how it works".
- **Component:** `features/public/curriculums/HowItWorksSheet.tsx:18–20`. `useState(!still)` takes its value on the first render, before `lib/motion.ts` has read the setting (it starts `false`).
- **Description:** `/curriculums` → "Watch how it works". - `features/public/curriculums/HowItWorksSheet.tsx:18–20`. `useState(!still)` takes its value on the first render, before `lib/motion.ts` has read the setting (it starts `false`). - seen on desktop web with `prefers-reduc…
- **Severity (final):** P3
- **Root cause:** local (no shared cause)
- **Platforms:** seen on desktop web with `prefers-reduced-motion: reduce`. Native: same code, likely; not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/raw/manual1.json` `howItWorks-reduced` (Step 1 → 2 → 3, Pause shown). (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Make `playing` default to `null` and derive `playing ?? !still`. Or subscribe and reset when `still` changes.
- **Effort:** S
- **Acceptance test:** With reduce on, the step stays at "Step 1 of 3" for 15 s and the button reads "Play".

### AX-018 · P3 · Text spacing (1.4.12) hides labels behind ellipses

- **Portal / route:** `/admin/finance/fees`: truncated labels 17 → 44 (term and grade pickers). - Learner top menu "Assignments". - `/learn/schools`: sort label and school names. - `/messages`: subjects at 390.
- **Component:** `numberOfLines={1}` inside fixed-width designed frames.
- **Description:** `/admin/finance/fees`: truncated labels 17 → 44 (term and grade pickers). - Learner top menu "Assignments". - `/learn/schools`: sort label and school names. - `/messages`: subjects at 390. - `numberOfLines={1}` inside fixed-width designed frames. - web seen. -…
- **Severity (final):** P3
- **Root cause:** RC-7
- **Platforms:** web seen.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/raw/manual2-zoom-reflow-spacing.json` `spacing`; `evidence/accessibility-responsive/shots/spacing-*.jpg`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Allow two lines or flexible widths for labels that carry meaning.
- **Effort:** S
- **Acceptance test:** No meaningful label gains an ellipsis with the WCAG spacing overrides applied.

### AX-019 · P3 · More pages without an h1 (adds to RT-017)

- **Portal / route:** The
- **Component:** The
- **Description:** The page (desktop and phone): "Page not found" is not a heading; there are no headings at all. - `/learn/assignments/999999`. - The phone Library crash screen (only an h2, "This page couldn't load"). - PARENT phone `/learn/library`. - RT-017's list (Messages t…
- **Severity (final):** P3
- **Root cause:** RC-3
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `summary.json` `h1_missing_pages`; `manual3.json` `phone404`, `phoneLibraryCrash`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** `PAGE_TITLE` on the shared not-found, error-boundary (`ScreenBoundary.tsx`) and empty-state headings.
- **Effort:** S
- **Acceptance test:** see source report
- **Merged:** duplicate of **RT-017**; tracked there.

### AX-020 · P3 · Forms: required fields, errors and input semantics aren't exposed

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** Across all inputs on 85 pages: 0 `required`/`aria-required`, 0 `aria-invalid`, 0 `aria-describedby`. - Sign-up shows one error line not tied to the field and doesn't move focus (code-read `SignUpCard.tsx:88–101, 216`; not executed, as submitting is forbidden). - Date of birth `autocomplete="on"` instead of `bday` (1.3.…
- **Severity (final):** P3
- **Root cause:** RC-6
- **Platforms:** web seen.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/raw/detail.json` `semantics[].inputs`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** `aria-required`, `aria-invalid` and `aria-describedby` (RN `aria-*` / `accessibilityDescribedBy`) on `Field` and sign-up fields. - Focus the first invalid field. - `autoComplete="birthdate-full"` (RN), which RNW maps to `bday`. - Wrap `SearchField` in `role="search"` and leave the input as a textbox.
- **Effort:** S
- **Acceptance test:** see source report

### AX-021 · P3 · Forced colours (Windows High Contrast) lose selected states and a button edge

- **Portal / route:** the selected tab underline (`/learn/schools`, learner top menu) and the selected sign-up role card vanish, so nothing shows which is chosen. "Create Account" (custom Pressable without a border) loses its outline.
- **Component:** the selected tab underline (`/learn/schools`, learner top menu) and the selected sign-up role card vanish, so nothing shows which is chosen. "Create Account" (custom Pressable without a border) loses its outline.
- **Description:** the selected tab underline (`/learn/schools`, learner top menu) and the selected sign-up role card vanish, so nothing shows which is chosen. "Create Account" (custom Pressable without a border) loses its outline. - desktop web (Chromium `forced-colors: active`…
- **Severity (final):** P3
- **Root cause:** RC-6
- **Platforms:** desktop web (Chromium `forced-colors: active`).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/accessibility-responsive/shots/forced-colors-learn_schools-student.jpg`, `forced-colors-sign-up-none.jpg`. (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Draw the indicator as a border, not a background View. Give buttons a `transparent` border, or use `@media (forced-colors: active)` with `Highlight`.
- **Effort:** S
- **Acceptance test:** see source report

### AX-022 · P3 · Three touch or click targets under 24 px

- **Portal / route:** Public header search button 19×19 (`/curriculums`, 404; axe `target-size`). - "See All" on `/learn/live` (51×14; the hit layer doesn't reach 24 px because a neighbouring section covers it). - "Publish now" switch track 40×20 (`/new-assignment`; TC-021).
- **Component:** Public header search button 19×19 (`/curriculums`, 404; axe `target-size`). - "See All" on `/learn/live` (51×14; the hit layer doesn't reach 24 px because a neighbouring section covers it). - "Publish now" switch track 40×20 (`/new-assignment`; TC-021).
- **Description:** Public header search button 19×19 (`/curriculums`, 404; axe `target-size`). - "See All" on `/learn/live` (51×14; the hit layer doesn't reach 24 px because a neighbouring section covers it). - "Publish now" switch track 40×20 (`/new-assignment`; TC-021). - Ever…
- **Severity (final):** P3
- **Root cause:** RC-6, RC-7
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** Use `IconButton` (40 px) in the header; give "See All" `minHeight: 24`.
- **Effort:** S
- **Acceptance test:** see source report

### AX-023 · P3 · Smaller axe items

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** `/admin/onboarding` step bar: `role=progressbar` with no name, containing focusable steps (`aria-progressbar-name`, `nested-interactive`). - `/learn/schools` campus placeholder: `aria-label` on a role-less div (`aria-prohibited-attr` ×6), so its name is droppe…
- **Severity (final):** P3
- **Root cause:** local (no shared cause)
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/07-accessibility-responsive.md`)
- **Fix:** `role="img"` on the placeholder. - Name the progress bar and move the steps out of it. - Make the thread scroller focusable (`tabIndex={0}` on web).
- **Effort:** S
- **Acceptance test:** see source report

### XP-001 · P2 · Native phone pages draw under the status bar and Dynamic Island; the feedback page's only back link is hidden

- **Portal / route:** Learner. - `/` (home hero). - `/learn/assignments/[id]` and `/learn/assignments/[id]/feedback`: the breadcrumb "← Assignments › … › Feedback". - Likely more; see the root cause.
- **Component:** `components/shell/AppShell.tsx` applies no top inset; each page must. - `features/learner/home/LiveHome.tsx:104` and `features/learner/work/LiveWork.tsx:38-39` use a plain `<ScrollView>` with no inset. - The status bar is set to `style="dark"` at `app/_layout.tsx:45` and `AppShell.tsx:130`. - The correct pattern exists…
- **Description:** On iOS, the hero's "SUNDAY 8 NOVEMBER" line sits under the clock and Dynamic Island. The dark status-bar icons are drawn on the navy hero. - On Android, the hero starts under the 0–142 px status bar. - On the assignment detail and feedback pages, the breadcrumb (y 42–85 px on Android, inside the status bar) is covered …
- **Severity (final):** P2
- **Root cause:** RC-3
- **Platforms:** Seen on the iOS app, the Android app, and the real iOS installed web app (home). - Not seen on the web browser or the emulated installed mode (no status bar there).
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** see source report (source: `specialist/08-cross-platform.md`)
- **Fix:** Make the phone frame own the top inset. In `AppShell`, wrap the page area in `SafeAreaView edges={['top']}` from `react-native-safe-area-context`. Let a page that deliberately draws under the status bar (navy heroes) opt out and pad its own content with `useSafeAreaInsets().top`. - Set the status-bar style from the pag…
- **Effort:** S
- **Acceptance test:** On the iOS simulator (notch/island) and the Android emulator, every phone route in the real menus has its first text below the status-bar inset. A Detox or Maestro check can compare the top element's y with `initialWindowMetrics.insets.top`. - The breadcrumb is tappable. - In the iOS home-screen web app, the home date …

### XP-002 · P2 · iOS: the learner's More drawer puts its logo and Close button under the clock and Dynamic Island

- **Portal / route:** Learner, phone. The More tab opens `NavDrawer`.
- **Component:** `components/shell/LearnerChrome.tsx:352-366`: `<Modal>` containing `<SafeAreaView edges={['top','bottom','left']}>`.
- **Description:** On iOS, the drawer's "Maple Online School" logo overlaps the clock. - The Close (X) button sits at about 207–229 pt across, exactly where the Dynamic Island is (about 154–248 pt), and is not visible. - The drawer can still be closed by tapping the dimmed area.
- **Severity (final):** P2
- **Root cause:** RC-3
- **Platforms:** Seen on the iOS app. - Android is fine: the header starts at y 179 px, below the 142 px status bar. - Web: no status bar. - Installed web app: nc.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/08-cross-platform.md`)
- **Fix:** Read `useSafeAreaInsets()` in `NavDrawer` before the `Modal`, and pass `paddingTop: insets.top` / `paddingBottom: insets.bottom` into the drawer, as `paper.tsx` does. - Or wrap the Modal content in its own `SafeAreaProvider` with `initialMetrics={initialWindowMetrics}`. - Apply the same treatment to every `Modal` sheet…
- **Effort:** M
- **Acceptance test:** On the iOS simulator with a Dynamic Island, the drawer's logo and Close button are fully below `insets.top`, and Close dismisses the drawer. The same holds on Android and at 390 px web.

### XP-003 · P2 · Large text breaks the learner home, Live Classes and the tab bar on iOS and Android

- **Portal / route:** Learner `/` and `/learn/live`, checked. - Assignments and School Network wrap acceptably. - Likely any dense row of chips, tabs or badges.
- **Component:** There is no font-scaling policy anywhere in `src`: 0 uses of `allowFontScaling` or `maxFontSizeMultiplier`, and no `fontScale` handling. - The shared text shim `src/lib/fonts/react-native.js` is where one could live.
- **Description:** 
- **Severity (final):** P2
- **Root cause:** RC-7
- **Platforms:** Seen on the iOS app (content size `accessibility-extra-extra-large`) and the Android app (font scale 2.0; 1.3 is acceptable). - Web: browser zoom is covered by Agent 9 (AX-018 text spacing). - Installed web app: nc.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/08-cross-platform.md`)
- **Fix:** Keep scaling on (don't disable it). - Cap only dense chrome with `maxFontSizeMultiplier` (about 1.5) in the shared `Text` shim for tab-bar labels, badges and segmented tabs. - Make the segmented tabs a horizontally scrollable row when `useWindowDimensions().fontScale > 1.3`. - Let time and day columns grow to their con…
- **Effort:** M
- **Acceptance test:** On iOS AX-XXL and Android 2.0, Home, Live Classes, Assignments, School Network and the tab bar show no word broken mid-word, no overlapping text and no label cut without an ellipsis, and every control stays reachable.

### XP-004 · P2 · iOS: opening the app from a link lands on Home instead of the linked page

- **Portal / route:** Any. Seen with `/learn/assignments` and `/learn/live` as STUDENT.
- **Component:** Root start-up, probable: - `app/_layout.tsx:37` returns `null` until fonts load on native. - `RootNavigator` returns `null` while the session is `restoring` (`_layout.tsx:84-86`). - So the navigator mounts only after the initial URL has been delivered.
- **Description:** With the app closed, `xcrun simctl openurl booted exp://localhost:8090/--/learn/live` opens the app on the learner Home, not Live Classes. With the app already open (warm), the same link works.
- **Severity (final):** P2
- **Root cause:** RC-12
- **Platforms:** Seen on the iOS app, twice, on cold start. - Android kept the path both times (`/network`, `/teach/grading` on cold start). - Web: direct URLs work. - Installed web app: start URL `/` only.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/08-cross-platform.md`)
- **Fix:** Don't unmount the navigator while starting. Keep the splash screen up with `SplashScreen.preventAutoHideAsync()` (already called) and render the `Stack` with a neutral state instead of returning `null`. - Or capture `Linking.getInitialURL()` and replay it after the session restores. Expo Router's `+native-intent.ts` `r…
- **Effort:** M
- **Acceptance test:** In an iOS and an Android development build, with the app closed, `npx uri-scheme open maple://learn/live --ios` (and `--android`) opens Live Classes for a signed-in learner, and the sign-in page and then Live Classes for a signed-out one.

### XP-005 · P2 · The installed web app signs the user out every time it is closed (native apps stay signed in)

- **Portal / route:** All, in the installed web app.
- **Component:** `src/lib/auth/token-store.web.ts:5-24`: the refresh token is kept in `sessionStorage` ("gone when the tab closes"). Native uses `expo-secure-store` (`token-store.ts`) and survives restarts.
- **Description:** I signed in as STUDENT inside the home-screen Maple web app (`evidence/cross-platform/ios/pwa-after-signin.jpg`), closed it (`simctl terminate com.apple.webapp`) and reopened it from the home screen. It showed the sign-in chooser again (`evidence/cross-platform/ios/pwa-relaunch-*.jpg`). An app a learner "installs" asks for the password on every launch. On iOS …
- **Severity (final):** P2
- **Root cause:** RC-14
- **Platforms:** Seen in the real iOS installed web app. - The same code runs in every installed web app and browser tab. - Native is not affected.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** see source report (source: `specialist/08-cross-platform.md`)
- **Fix:** Move the web refresh token into an
- **Effort:** S
- **Acceptance test:** In the iOS home-screen web app and a Chrome-installed app, sign in, close and reopen: still signed in. Sign out: the cookie is cleared and reopening shows sign-in.

### XP-006 · P3 · Web-app install metadata is incomplete: no install tags in the server HTML, no `viewport-fit=cover`, no touch or maskable icon, no offline start

- **Portal / route:** see source report
- **Component:** `app/+html.tsx:17`: viewport without `viewport-fit=cover`; no `apple-touch-icon`, `theme-color` or `manifest` link in the server HTML. - `app/_layout.tsx:47-50`: `<link rel="manifest">` and `theme-color` are added by `expo-router/head` only after hydration. - `public/manifest.json`: one icon, `purpose: "any"`, no `mask…
- **Description:** Chrome 157 reports
- **Severity (final):** P3
- **Root cause:** RC-14
- **Platforms:** Seen on the iOS installed web app and in Chrome desktop (CDP). - Android installed: not tested (Chrome first-run terms).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/08-cross-platform.md`)
- **Fix:** In `+html.tsx` (server HTML) add `<link rel="manifest">`, `<meta name="theme-color">`, `<link rel="apple-touch-icon" href="/apple-touch-icon.png">` (180×180) and `viewport-fit=cover`. - Add a 512×512 `maskable` icon and an `id` to the manifest. - Add a minimal service worker that caches the app shell and an offline pag…
- **Effort:** S
- **Acceptance test:** `curl /` contains the manifest, theme-color and apple-touch-icon tags. - Lighthouse's PWA "installable" checks pass. - In the iOS home-screen app, the status bar and home indicator don't overlap content. - With the network off, the installed app shows an offline page.

### XP-007 · P3 · Sign-in offers platform-wrong options: "Continue with Apple" on Android, "Face ID, Touch ID, Windows Hello" everywhere

- **Portal / route:** see source report
- **Component:** `features/auth/SignInCard.tsx:35-36`.
- **Description:** Android users are offered Apple sign-in and a passkey described with Apple and Windows biometrics. SP-011 already notes these ways don't exist yet. This adds that, even once they exist, the copy should match the device.
- **Severity (final):** P3
- **Root cause:** RC-2
- **Platforms:** Seen on Android and the iOS installed web app. - The same list renders on every platform.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/08-cross-platform.md`)
- **Fix:** Choose the list by `Platform.OS`, and on the web by user agent: Apple on iOS and web, Google on Android and web. - Describe passkeys generically ("your fingerprint, face or screen lock"). - Or hide the unbuilt options (SP-011).
- **Effort:** S
- **Acceptance test:** Android shows no Apple option, and passkey copy names no other platform's biometrics.

### XP-008 · P3 · Android: sheets don't dim the status bar

- **Portal / route:** see source report
- **Component:** `components/shell/ContextSwitcher.tsx:151` (and other `Modal` sheets): `Modal` without `statusBarTranslucent`. Only `ShortsViewer.tsx:230` sets it.
- **Description:** `components/shell/ContextSwitcher.tsx:151` (and other `Modal` sheets): `Modal` without `statusBarTranslucent`. Only `ShortsViewer.tsx:230` sets it. - - Seen on Android (the "Switch Your Role & School" sheet: the dimmed backdrop stops below a bright white statu…
- **Severity (final):** P3
- **Root cause:** RC-6
- **Platforms:** Seen on Android (the "Switch Your Role & School" sheet: the dimmed backdrop stops below a bright white status bar, `XP/android/mode-switcher-parent.jpg`). - iOS: Modal covers the status bar. - Web: n/a.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/08-cross-platform.md`)
- **Fix:** Add `statusBarTranslucent` (and `navigationBarTranslucent` on Android 15+) to the shared `Sheet` and modal wrappers, and pad with `useSafeAreaInsets()` read outside the Modal (see XP-002). This has no effect on iOS or web.
- **Effort:** S
- **Acceptance test:** On Android, any open sheet dims the whole screen, including the status bar.

### XP-009 · P3 · Native touch targets are below the iOS (44 pt) and Android (48 dp) minimums

- **Portal / route:** see source report
- **Component:** Shared controls. - The learner and portal bell is 22×22 dp plus `hitSlop={8}`, about 38 dp (`LearnerChrome.tsx:103-110`, `PortalFrame.tsx:42`). - The public header Menu, language and Sign-in icons are 21–22 dp plus 6–8 (`features/public/PhoneBar.tsx:34-44`, `HomeNav.tsx:139`). - The sheet Close is 22×27 dp plus 10. - F…
- **Description:** All pass WCAG 2.5.8's 24 px minimum once `hitSlop` is counted. Many fall short of the platform guidelines that native users expect. The bell, Close and chips are the ones most used on a phone.
- **Severity (final):** P3
- **Root cause:** RC-6
- **Platforms:** Measured on Android from the `uiautomator` bounds in `XP/android/*.xml` (e.g. `learn_live-student.xml`: 26 targets, 15 under 48 dp, 3 under 24 dp before `hitSlop`). - iOS uses the same styles. - Web: Agent 9 found only 3 targets under 24 px, thanks to a web-only `::after` hit-area rule in `global.css`, which native lac…
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/08-cross-platform.md`)
- **Fix:** Give the shared `Tap`/`IconButton` a minimum hit area: compute `hitSlop` so `size + 2×slop ≥ 48`, or set `minHeight/minWidth: 44` with centred content. - Raise chips to 44 pt tall on phones. - On the web, the existing `::after` rule keeps working, and the `minHeight` helps too.
- **Effort:** S
- **Acceptance test:** In the Android UI dump, no clickable node plus its hit slop is under 48×48 dp on the learner and parent pages. The iOS accessibility inspector shows 44×44 pt.

### DS-001 · P1 · Every designed page exists twice, and 139 of 164 routes branch on sample data at run time

- **Portal / route:** all; 139 route files (`evidence/design-system-architecture/route-branching.tsv`).
- **Component:** `lib/mock.ts` `mockData()`; `features/preview/PreviewScreen.tsx`; `features/command/kit/CommandRoute.tsx`; `features/school/kit/AdminRoute.tsx`; `lib/navigation.ts:221–224`; `lib/live-designs.ts`.
- **Description:** each page is a sample view on fixtures plus, sometimes, a real view or adapter. Real builds render "Coming soon" for 108 route files but keep them routed, linked and bundled. Views are written against fixtures that are always full, so real empty or `null` data breaks them.
- **Severity (final):** P1
- **Root cause:** RC-1
- **Platforms:** all four (shared code). Measured statically; web chunk sizes confirmed by FP-008. Native bundle size not measured.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/design-system-architecture/route-branching.tsv`, `evidence/design-system-architecture/design-only-code.txt`. (source: `specialist/09-design-system-architecture.md`)
- **Fix:** make the API contract the only data shape. Generate sample data
- **Effort:** XL
- **Acceptance test:** `rg "mockData\(" src -g '!lib/mock.ts'` returns 0. A real-build crawl finds 0 "Coming soon" and 0 links to unserved routes. The sample build differs from the real build only in the transport.

### DS-002 · P1 · Product content is stored as sample data, so real builds lose it

- **Portal / route:** public `/terms`, `/privacy`, `/about`, `/pricing`, `/teachers`.
- **Component:** `features/public/info/InfoPage.tsx:28–33` (`mock.publicPages.infoPages`); `app/terms.tsx`, `app/privacy.tsx`.
- **Description:** the legal and about copy lives in `src/mock`, which Metro strips from deployment builds, so those pages show "Coming soon".
- **Severity (final):** P1
- **Root cause:** RC-1
- **Platforms:** all four.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** file references above. (source: `specialist/09-design-system-architecture.md`)
- **Fix:** move real content to `src/content/` (typed, reviewed, versioned) and keep `mock/` for records only. Add a test that every public route renders without mock data.
- **Effort:** L
- **Acceptance test:** `/terms` and `/privacy` render their full text in a deployment export (web) and in Expo Go (iOS, Android), with no mock switch.

### DS-003 · P1 · The shell picks frames from 24 flags; designs carry their own menus; the one-frame layout is off in real builds

- **Portal / route:** all signed-in pages; live-design paths (`/network*`, `/admin/academics`, `/admin/finance/fees`, `/learn/schools`, `/learn/apply`).
- **Component:** `components/shell/AppShell.tsx:59–118`; `lib/live-designs.ts`; `lib/portal-frame.ts`; frames and menus listed in §2.5.
- **Description:** real builds switch a page to its design frame when it is added to `LIVE_DESIGN_PATHS`. `PortalScreen` (one frame per portal) runs only when `design` is true (`:85`). The phone tab bar becomes the design's hard-coded tabs (`:118`). At least 10 menu definitions exist.
- **Severity (final):** P1
- **Root cause:** RC-3
- **Platforms:** seen on web desktop and phone (earlier agents); Android shows the school tab-bar swap (Agent 10). iOS: same code path, not checked.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** code above; FP-005, SC-009 and RT-012 evidence. (source: `specialist/09-design-system-architecture.md`)
- **Fix:** one `PortalShell` per portal, drawn in the Expo Router `(app)/_layout.tsx` group layout, with header, sidebar or tab bar from `navFor(portal)` filtered by served routes and role. Delete the menus inside frames. Designed pages export content only. School Network gets a secondary in-page nav. Remove `isLiveDesign` and `o…
- **Effort:** L
- **Acceptance test:** for every route of each portal, the shell's DOM signature (web) and accessibility tree (native) are identical. Every `navFor` item is reachable from every page. A real-build version of `navigation.spec.ts` passes.

### DS-009 · P1 · Quality gates guard the sample build and freeze today's numbers

- **Portal / route:** see source report
- **Component:** `scripts/test-pages.mjs:18`; `e2e/parity.spec.ts` (skips without `PARITY_LIVE_URL`); `scripts/check-no-mock.mjs:15`; `scripts/check-bundle.mjs:22`; `design-system.test.ts:157–196`; `e2e/*-limits.json`; `.github/workflows/ci.yml` triggers.
- **Description:** Every browser test exports with `EXPO_PUBLIC_MOCK_DATA=true`. - `check:no-mock` looks for one sentinel. - The bundle budget covers three public pages. - Ratchets equal current counts and can be re-recorded with an environment variable. - The toast guard's scope excludes the shipped feature files. - CI runs only for `ma…
- **Severity (final):** P1
- **Root cause:** RC-10
- **Platforms:** process (all).
- **Status:** Confirmed — Principal re-test: code: CEILING equals current counts
- **Evidence:** §6. (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Add a
- **Effort:** M
- **Acceptance test:** CI fails on a branch that adds a toast-only button in any reachable file, a "Coming soon" link, or a new literal font size.

### DS-010 · P1 · No component is ever rendered in a test; reported coverage hides it

- **Portal / route:** see source report
- **Component:** `mobile/package.json` `jest` (no `collectCoverageFrom`); 160 test files.
- **Description:** tests exercise pure helpers on hand-made fixtures. The default coverage report (94%) covers only loaded files, mostly image stubs. True statement coverage is 16.8%, and 0% for routes, the shell and the shared components.
- **Severity (final):** P1
- **Root cause:** RC-10
- **Platforms:** all.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/design-system-architecture/coverage-by-area.tsv`. (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Add `@testing-library/react-native` (via `npx expo install`). - Set `collectCoverageFrom` to all of `src`, so the number is honest. - Write state-matrix tests per real screen, using fixtures
- **Effort:** L
- **Acceptance test:** every route file that renders real content has a render test for empty and error data; `components/ui` ≥ 80% statements; RT-001's case is a failing-then-passing test.

### DS-011 · P1 · Writes aren't designed for double submits or for ledger and attendance invariants

- **Portal / route:** see source report
- **Component:** `lib/finance/queries.ts:150–160`; 93 write operations in `openapi/maple.yaml` (3 with `Idempotency-Key`); `db/migrations/00003_school_finance.sql`; `db/baseline/legacy_schema.sql:1195`.
- **Description:** The client makes a new key per call, so every tap is a new request. - There is no shared "submit once" button state. - The server doesn't de-duplicate creates. - There is no `paid ≤ total` or uniqueness constraint on invoices. - Attendance inherits the Django unique key.
- **Severity (final):** P1
- **Root cause:** RC-9
- **Platforms:** all four, and the API.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** A `useSubmit` hook in `components/ui`: it disables and busies the button and holds one idempotency key per form instance until settled. - API middleware that stores (user, key) → response for all POSTs. - DB constraints: `CHECK (paid_minor <= total_minor)` via ledger triggers or a serialisable check in the store; a `UN…
- **Effort:** L
- **Acceptance test:** a Playwright double-click on every create form on the real build makes exactly one record; Go tests prove that overpayment, a duplicate bill and a voided bursary are refused.

### DS-012 · P1 · Authorisation is reimplemented per API module; entitlements aren't enforced; there's no admin module

- **Portal / route:** see source report
- **Component:** 9 `Viewer` types (`api/internal/{family,library,finance,school,reports,timetable,netfeed,lessons,livesessions}`); `internal/access` (imported only by `main.go`); inline role strings.
- **Description:** every module decides on its own who may see or do what. The safeguarding rules (who gets meeting links, whose comments are moderated, whose feedback is private) live in separate stores, so they diverge.
- **Severity (final):** P1
- **Root cause:** RC-5
- **Platforms:** API (all clients).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Introduce `policy.Can(viewer, action, resource)` with the role groups and entitlements, used by every handler. - Return the viewer's capabilities in `/auth/me/` for the client (DS-005). - Add an `admin` module for moderation and verification.
- **Effort:** L
- **Acceptance test:** a Go table test over all roles × actions; the client role tables are generated from it.

### DS-014 · P1 · "Exact replica of the sample" is the acceptance bar, so non-working controls are required

- **Portal / route:** see source report
- **Component:** `e2e/parity.spec.ts` (labels on the sample must exist live); `memory/maple-real-pages-use-designs.md`; `memory/maple-ten-plan.md` ("exact replica", "every sample section stays on live").
- **Description:** A page passes parity when it shows the same headings, buttons and links as the screenshot-derived sample, whether or not they work. - Sample-only details are carried over as constants or toasts (badges, dots, figures, "Send Inquiry", provider sign-ins). - The parity limits list "sample-only names" as acceptable gaps bu…
- **Severity (final):** P1
- **Root cause:** RC-2
- **Platforms:** process (all).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Replace label parity with a
- **Effort:** S
- **Acceptance test:** a static check finds 0 `toast(` as the sole effect of an `onPress` in any file reachable from a real route. A crawl finds 0 controls that do nothing.

### DS-004 · P2 · The signed-in identity has no "pending" state

- **Portal / route:** teacher, parent, school and staff pages on cold load or refresh.
- **Component:** `lib/portal-context.tsx:44`, `lib/access/use-role.ts:13`.
- **Description:** both fall back to the learner until `/auth/me/` loads, so the shell draws learner chrome, refuses the page and asks for the learner's plan.
- **Severity (final):** P2
- **Root cause:** RC-4
- **Platforms:** web confirmed (earlier agents); native shares the code (unconfirmed).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** as cited. (source: `specialist/09-design-system-architecture.md`)
- **Fix:** a single `useSession()` returning `{status:'pending'/'signed-out'/'ready', me}`. Every consumer (`usePortal`, `useWho`, `useAccess`, `AppShell`) gates on it.
- **Effort:** S
- **Acceptance test:** throttled refresh of `/admin/attendance`: no "Learner" label, no lock notice, 0 4xx requests, one `/auth/me/`.

### DS-005 · P2 · The client role guard allows by default, keeps forbidden pages mounted, and copies role groups by hand

- **Portal / route:** see source report
- **Component:** `lib/access/roles.ts:27–52`; `AppShell.tsx:146–155`; the role sets in §4.3.
- **Description:** paths outside the five area prefixes are open to everyone. The forbidden overlay sits over a mounted page that keeps fetching. Six hand-kept copies of the role groups.
- **Severity (final):** P2
- **Root cause:** RC-5
- **Platforms:** all four.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Put every route under its portal's segment (`/teach/network`, `/teach/assignments/new` …) or annotate each route file with its required capability, and deny by default. - Don't render the page's children while forbidden. - Have the API return the caller's capabilities in `/auth/me/` (`can: ['assignments.create', …]`) a…
- **Effort:** M
- **Acceptance test:** a table-driven unit test over every route file × every role. RT-004's routes show the notice and make 0 API calls on web, iOS and Android.

### DS-006 · P2 · Four component kits; the shared library is a minority

- **Portal / route:** see source report
- **Component:** §2.2.
- **Description:** 1,576 raw `Pressable` against 30 `Tap`. - 86 files hand-build tabs against 2 importing `Tabs`. - 141 of 144 files with inline buttons never import `Button`. - 163 local cards and 67 local stat tiles. - Parallel kits in `PortalParts`, `AdminKit`, `CmdParts`/`FinKit`.
- **Severity (final):** P2
- **Root cause:** RC-6
- **Platforms:** all four.
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/design-system-architecture/handrolled-components.json`. (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Promote one `Button`, `Tabs` (roving focus; `aria-selected`), `Card`, `KpiCard`, `Select`, `Field`, `Table` and `ListRow` into `components/ui`, built on `Tap`, using RN ≥0.71 `aria-*` props (they work on RNW, iOS and Android). - Codemod `PortalParts`, `AdminKit` and `CmdParts` to re-export or wrap them, then delete the…
- **Effort:** XL
- **Acceptance test:** `Pressable` imports outside `components/ui` = 0. `role="tab"` set outside `Tabs` = 0. axe `aria-required-attr` = 0 on the real build.

### DS-007 · P2 · Two type, spacing and radius scales; a laundered palette; spacing ungoverned

- **Portal / route:** see source report
- **Component:** `constants/maple.ts`, `constants/theme.ts`, `constants/palette.ts`, `features/*/tokens.ts`.
- **Description:** §2.1. `Palette` (121) and `Overlay` (93) are literal colours given names. 8,541 literal spacings against 386 token uses. `Colors.dark` is unused.
- **Severity (final):** P2
- **Root cause:** RC-7
- **Platforms:** all four.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/design-system-architecture/ds-counts.json`. (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Delete `theme.ts Type`, `Spacing` and `Radius` (alias them to `TypeScale`, `Space` and `Radii` first). - Collapse `Palette` to the semantic colours the screens need (each entry used ≥3 times or justified) and map the rest to `Maple`. - Add ESLint rules (`no-restricted-syntax` on numeric `fontSize`/`borderRadius`/paddin…
- **Effort:** L
- **Acceptance test:** literal `fontSize` = 0 outside `components/ui` and token files; `Palette` ≤ 20 entries; the design-system test asserts that one scale per dimension exists.

### DS-008 · P2 · Transform-scaled screenshot canvases (43 `RefScale`, 6 `FitScale`, `PortalScreen`, pricing)

- **Portal / route:** see source report
- **Component:** `features/public/home/RefScale.tsx`, `features/auth/AuthChrome.tsx:66`, `components/shell/PortalScreen.tsx`, `features/access/PricingDesk.tsx`, `features/learner/frame/LightFrame.tsx`.
- **Description:** layouts are drawn at the screenshot's width and shrunk with a transform (§2.4).
- **Severity (final):** P2
- **Root cause:** RC-7
- **Platforms:** web confirmed (Agents 9 and 11). Native `RefScale` uses an RN transform, so text likely shrinks there too (not checked).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Interim: `Math.max(1, scale)`, and drop `FitScale`'s height term. - Then rebuild each canvas on `components/ui` layout primitives (a `PageGrid` with 12/8/4 columns at the three breakpoints). - Remove `--ui-scale`.
- **Effort:** L
- **Acceptance test:** `<RefScale` and `<FitScale` count = 0; `page-quality` tinyText = 0 on all real routes at 320, 1024 and 1440; text grows ≥1.9× at 200% zoom.

### DS-013 · P2 · One generic in-memory per-IP limiter that counts successes

- **Portal / route:** see source report
- **Component:** `api/internal/httpx/ratelimit.go`; 14 `RateLimit(` call sites.
- **Description:** a fixed window per IP and per instance; successful requests count; most writes have no limit.
- **Severity (final):** P2
- **Root cause:** RC-15
- **Platforms:** API.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** A `limiter` interface with keys (`ip`, `account`, `ip+account`) and a Postgres or Redis backend. - Login: 5 failures per account per 15 min, 100 per IP per minute. - Writes: per-account budgets. - Test the semantics.
- **Effort:** L
- **Acceptance test:** 30 learners on one IP can all sign in within a minute; 6 wrong passwords lock only that account.

### DS-015 · P2 · Data-layer conventions are per module

- **Portal / route:** see source report
- **Component:** 16 `fail()` copies in `lib/*/queries.ts`; `lib/api/pages.ts` used by 6 of ~40 list queries; `app/_layout.tsx:33`.
- **Description:** §4.4.
- **Severity (final):** P2
- **Root cause:** RC-11
- **Platforms:** all four.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Add `lib/api/call.ts`, used by all queries, with a `MapleError` type and `errorCopy()`. - Add `useList` with `collectPages` (or infinite queries). - Add `queryKeys` per domain. - Set `staleTime: 30_000` globally. - Add a test per helper.
- **Effort:** L
- **Acceptance test:** `rg "^function fail" src/lib` = 0; offline mode shows "You're offline…" with retry on every real screen; list views show all records past 20.

### DS-016 · P2 · Links are imperative pushes with casts that disable typed routes

- **Portal / route:** see source report
- **Component:** 363 `router.push/replace` calls, 10 `<Link>`, 127 `as Href`, `as never` on hrefs.
- **Description:** §4.5.
- **Severity (final):** P2
- **Root cause:** RC-12
- **Platforms:** web (keyboard, middle-click, link semantics); native (typed targets).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Give `Tap` an `href` prop that renders an anchor on the web and `router.push` on native. - Ban `as Href` and `as never` with `no-restricted-syntax`. - Generate a route manifest from `app/` for links built at run time.
- **Effort:** L
- **Acceptance test:** `tsc` passes with 0 route casts; every `role=link` on the web has an `href` and opens on Enter.

### DS-017 · P2 · An orphaned data layer and dead views

- **Portal / route:** see source report
- **Component:** `lib/network/feed-queries.ts` (`useModerate`, `useModeration`), `lib/bootcamps/queries.ts` (`useEnrolBootcamp`), `lib/insights/queries.ts` (`useInterventions`); `features/school/community/CommunityViews.tsx` (470 lines, unreachable, edited in the uncommitted set); `features/learner/library/ReaderPage.tsx`, `ReaderSide.…
- **Description:** hooks for features users need exist but no screen calls them, while dead screens are still maintained.
- **Severity (final):** P2
- **Root cause:** RC-13
- **Platforms:** all.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/design-system-architecture/unused-exports.txt`, `evidence/design-system-architecture/unreachable-files.txt`. (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Wire `useModeration`/`useModerate` into a staff moderation page and `useEnrolBootcamp` into the bootcamp card. - Delete `CommunityViews.tsx`, `community.ts`, `mock/school-community.ts` and the Reader files (or route them). - Add a CI job with `knip` configured for Expo Router entry points and the Metro swaps.
- **Effort:** L
- **Acceptance test:** `knip` reports 0 unused files and 0 unused exports outside an allow-list.

### DS-018 · P2 · ~27,000 lines of uncommitted work, including 9 migrations and 7 API modules, never run by CI

- **Portal / route:** see source report
- **Component:** the working tree (§7).
- **Description:** 208 modified files and 191 untracked files since `33cd6fb` (7 Nov). Several memory notes say "nothing committed".
- **Severity (final):** P2
- **Root cause:** RC-10, RC-16
- **Platforms:** process.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** After Edwin's review, commit in slices: migrations plus their API module plus tests, then the app wiring, then the e2e changes. - Open PRs to `main` so CI runs; follow the project's auto-merge practice.
- **Effort:** M
- **Acceptance test:** `git status` is clean; each slice has a green CI run.

### DS-019 · P2 · Internal docs and memory misstate the system

- **Portal / route:** see source report
- **Component:** `STATUS.md`, `docs/KNOWN_ISSUES.md`, `docs/PILOT.md`, `docs/design-database.md:24`, `docs/school-network.md:201–203`, project memory (`maple-design-system.md`, `maple-ten-plan.md`).
- **Description:** §8.
- **Severity (final):** P2
- **Root cause:** RC-16
- **Platforms:** n/a.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** Delete or archive `STATUS.md`, `KNOWN_ISSUES.md` and `PILOT.md` to `docs/archive/`. - Generate a status page from code (the route manifest with real or design-only per route, the API ops, the test results). - Correct the memory notes.
- **Effort:** S
- **Acceptance test:** every "done" claim in `docs/` links to a test or CI job.

### DS-021 · P2 · Data hard-coded in components

- **Portal / route:** see source report
- **Component:** `PortalFrame.tsx:392` (`badge: 3`), `TeacherHomeViews.tsx:22` (`badge: 3`), `CommandFrame.tsx:354` (`badge: 47`), `LearnerChrome.tsx:110` (bell dot), `SignInPanel.tsx:21–23`, `SignUpPanel.tsx:21–23` (figures), `ScheduleLiveModal.tsx` (sample schedule), `HomeCards.tsx:248`.
- **Description:** values that must come from the API or content are literals.
- **Severity (final):** P2
- **Root cause:** RC-2
- **Platforms:** all four.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** replace with query values; add a lint rule rejecting `badge: <number literal>` and numeric-looking strings with "+" in UI code.
- **Effort:** L
- **Acceptance test:** `rg "badge: [0-9]" src -g '!mock/**'` = 0; the bell dot appears only when the unread count is > 0.

### DS-022 · P2 · First render branches on JavaScript width, across seven breakpoint systems

- **Portal / route:** see source report
- **Component:** 57 files using `useWindowDimensions`; `DESKTOP_MIN = 900` (10 files), `Breakpoints.wide 960`, `PUBLIC_WIDE 1024`, 1100, 1200, 1536.
- **Description:** the server renders at width 0, so public desktop pages hydrate as phone layouts. Different pages switch at different widths.
- **Severity (final):** P2
- **Root cause:** RC-8
- **Platforms:** web (SSR); native uses the same breakpoints.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** `Breakpoints = { phone: 0, tablet: 768, desktop: 1024, wide: 1440 }` in `maple.ts`. - A `useBreakpoint()` that returns `'unknown'` during SSR, with layouts that render neutrally until known. - Retire the per-file constants.
- **Effort:** L
- **Acceptance test:** 0 `pageerror` (#418) at 1440; one breakpoint import site.

### DS-020 · P3 · Very long view functions; styles split out to meet the 800-line rule

- **Portal / route:** see source report
- **Component:** §7: 328 functions over 50 lines, 20 over 200, the largest 679; 5 `.styles.ts` files over 900 lines; view code in route files.
- **Description:** §7: 328 functions over 50 lines, 20 over 200, the largest 679; 5 `.styles.ts` files over 900 lines; view code in route files. - screens composed from small components; route files that only wire. - untestable monoliths (which feeds DS-010). - all. - verified (…
- **Severity (final):** P3
- **Root cause:** RC-6
- **Platforms:** all.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** split as part of the DS-006 migration; keep route files under ~40 lines.
- **Effort:** L
- **Acceptance test:** functions over 200 lines = 0; route files contain no `StyleSheet.create`.

### DS-023 · P3 · Small contract drift, and no CI check for it

- **Portal / route:** see source report
- **Component:** `openapi/maple.yaml` against `api/internal/*` routes; `mock/shared.ts mockApiFetch`.
- **Description:** 5 Go operations are undocumented (§5). Nothing in CI compares the routes, regenerates the TS types or validates the sample API against the schema.
- **Severity (final):** P3
- **Root cause:** RC-10
- **Platforms:** API and all clients.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/09-design-system-architecture.md`)
- **Fix:** a Go test that walks the router and compares with the parsed OpenAPI; `npm run api:types && git diff --exit-code` in CI; validate mock responses with the schema (or remove the mock API per DS-001).
- **Effort:** L
- **Acceptance test:** adding an undocumented route fails CI.

## Found during the fixes (after the audit)

These were found while fixing, not by the audit, and are not in the audit's totals.

### XP-010 · P3 · A failed request on a phone shows the raw network error

- **Portal / route:** any form, seen on `/fees` (Record payment) in Expo Go on Android.
- **Component:** the client's error path passes the transport message through (`fail()` in `lib/*/queries.ts`, openapi-fetch's thrown `TypeError`).
- **Description:** When the request can't reach the API, the form shows "fetch failed: java.io.IOException …" instead of saying the connection failed and what to do.
- **Severity (final):** P3
- **Root cause:** RC-11
- **Platforms:** Android and iOS. Web not checked.
- **Status:** Found 2026-11-09 by the T-01 agent on Android (dropped request through a test proxy). Seen again the same day by the reviewer on iOS, on the lesson form: "fetch failed: Could not connect to the server."
- **Fix:** One mapping for network failures: "Couldn't reach Maple. Check your connection and try again." (T-07, "honest recovery errors").
- **Effort:** S
- **Acceptance test:** With the API unreachable, a form shows that sentence on web, iOS and Android, and no engine or exception text.
