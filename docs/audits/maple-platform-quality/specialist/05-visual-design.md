# 05 · Visual design and enterprise presentation (Audit Agent 11)

**Question:** does each page look like a credible, coherent, premium product that a school owner, university administrator, parent or institutional buyer would trust with important educational and financial work?

**Short answer:** not yet. The real build has a sound token base (Maple Blue, Inter, Lucide, no purple anywhere) and a handful of genuinely clean pages. But a customer moves between at least six visual languages, meets "Coming soon" on two-thirds of routes, sees a marketing footer bolted under working tools, and finds finance and teaching screens that are raw form dumps. Public pages show invented numbers and generic stock imagery. **Average design score: 58.9 / 100 on desktop and 56.6 on phone** (rubric below). No page scores 80 or more.

Evidence folder: `evidence/visual-design/` (`EV/` below).

---

## 1. Coverage

| What | Done | Notes |
|---|---|---|
| Real build `localhost:8098`, every working route from `route-crawl/crawl.json`, as its owning role | **76 routes × 2 widths = 152 page views**, each a full-page JPEG (q60) plus a first-viewport JPEG | `EV/real/<slug>-<role>-<width>.jpg` and `…-top.jpg`. Phone at 390×844, DPR 2, touch, `isMobile`. Desktop at 1440×900. Includes the "Coming soon" screen (`/learn/billing`, `/about`, `/welcome`), the 404, the crash and error states |
| Per-page DOM measurements | 152 rows | `EV/real-metrics.jsonl`: rendered text size after transforms (min / p10 / median, counts under 12 and 10 px), font families, distinct sizes, purple-hue elements, button fills and radii, card radii, upscaled images, dark heroes, h1 size |
| Layout measurements | 152 rows | `EV/real-layout.jsonl`: site footer present, page height, h1 left edge, logo in the phone header |
| Sample build `localhost:8083/<route>?as=<role>` | **Same 76 routes × 2 widths = 152 page views** | `EV/sample/`, `EV/sample-metrics.jsonl`. Eight side-by-side comparisons in `EV/sheets/compare-*.jpg` |
| Contact sheets I reviewed | 36 sheets | `EV/sheets/real-*-desk-*.jpg`, `real-*-phone*.jpg`, `real-public-*.jpg`, `real-staff.jpg`, `sample-learner-*.jpg`, `compare-*.jpg` |
| Native screenshots (Agent 10) | 12 sheets + individual iOS/Android shots reviewed | `cross-platform/sheet-*.jpg`, `cross-platform/android/*.jpg`, `cross-platform/ios/*.jpg` (iOS iPhone 18 Pro, Android Pixel 9, iOS PWA) |
| Code check of the design system | Tokens and usage counts | `constants/maple.ts`, `constants/palette.ts`, `constants/theme.ts`, `components/ui/*`, grep counts (section 5) |
| Scripts | `EV/scripts/` (capture, metrics, layout probe, contact sheets, score table) | Re-runnable with the test kit |

**Not covered, and why:**
- **Native iOS/Android: I did not capture new native screens.** The lead didn't start Metro for this task, so I judged Agent 10's captures, which cover home, assignments, feedback, Live, Library, Network, School pages, Messages and Curriculums. I scored each route on web desktop and web phone; native is described per portal and in the defects.
- **PWA:** judged from Agent 10's `sheet-ios-installed-web-app.jpg` and `sheet-learner-home.jpg` only. It renders the same as phone web.
- **Dark mode:** the app forces light (`LightOnly`; iOS dark-mode shot in `sheet-ios-text-and-dark.jpg` stays light). That is a product choice, not scored.
- **The 1024 and 1920 widths:** not re-shot. I used Agent 9's `accessibility-responsive/shots/*-1024*.jpg` for scaled-frame text.
- **Test residue:** "AUDIT TEST …" records from earlier agents appear in lists. I scored the design, not that copy, except where long or odd content broke a layout.
- **Full-page method caveat:** pages scroll inside an inner element, so I captured them by enlarging the viewport to the content height. Pages that size by window height (sign-in, sign-up) were judged from the 900 px first-viewport shot.

---

## 2. Scoring rubric

Each route gets five sub-scores, 0–100, at desktop (1440) and phone (390). The route score is their mean.

| Sub-score | What it measures |
|---|---|
| **H** Visual hierarchy and composition | One clear focal point and primary action; sensible reading order; balanced columns; use of the canvas (no 75%-empty pages, no endless stacks) |
| **C** Consistency with the design system | Same shell, header, tab, button, card and KPI patterns as the rest of the portal and product; tokens (Maple Blue, radii 8/10/12/16, TypeScale) used as intended |
| **T** Typography and readability | Type roles and sizes; nothing under 12 px for content; line lengths; no clipped or broken words |
| **V** Colour, iconography and imagery | On-palette colour with meaning; Lucide used consistently; imagery that is sharp, relevant to the market and not placeholder or generated-looking |
| **E** Enterprise credibility | Would a head teacher, bursar or parent trust this with money and children's records: honest numbers, finished-looking tools, no dead ends, no internal or test surfaces |

| Band | Meaning |
|---|---|
| **90–100** | Mature enterprise SaaS quality (think Stripe Dashboard, Linear). One clear focal point; strict tokens; purposeful, sharp imagery; no defects at either width. |
| **70–89** | Professional and coherent. Minor inconsistencies (a stray tint, uneven spacing). Nothing undermines trust. |
| **50–69** | Works, but looks unfinished or generic: form dumps, uneven widths, mixed component styles, an oversized footer, weak empty states. A buyer would read "prototype". |
| **< 50** | Undermines trust: broken or collapsed layout, illegible or clipped text, placeholder or fake content presented as real, a bare error or a dead end. |

I didn't inflate scores. A clean but sparse page with one card in a 1,440 px canvas tops out in the 60s, because composition and credibility suffer even when nothing is broken.

---

## 3. Per-route design scorecard

H/C/T/V/E = hierarchy, consistency, typography, colour/icon/imagery, enterprise credibility. **Desk** and **Phone** are the route scores. Screenshots: `EV/real/<route-slug>-<role>-{1440,390}.jpg`.

| # | Portal | Route | Desktop H/C/T/V/E | Desk | Phone H/C/T/V/E | Phone | Evidence |
|---|---|---|---|---|---|---|---|
| 1 | Learner | `/` | 78/72/74/70/70 | **73** | 72/68/70/68/64 | **68** | Clear navy hero + KPI row + two columns; KPI tiles in four tints inside a card (card-in-card); raw '37.57/100'; 'Primary 1A' listed as a subject. Phone: 3+1 orphan KPI tile, no logo/header, 'Sign out' button inline on Home. |
| 2 | Learner | `/learn/assignments` | 74/72/76/74/70 | **73** | 70/70/72/72/66 | **70** | Clean list in a 672 px column with ~380 px empty gutters; pill filters; site footer is 40% of the page (phone: 45%). |
| 3 | Learner | `/learn/assignments/[id]` | 58/70/72/70/56 | **65** | 64/70/72/70/60 | **67** | Two cards in the top fifth of the page, the rest empty; 1,100 px full-width primary bar; raw '37.57 / 100'. Sample build shows a rich 3-column workspace. |
| 4 | Learner | `/learn/assignments/[id]/feedback` | 56/70/72/68/52 | **64** | 62/70/72/68/56 | **66** | 'Your answer: Your work was sent.' instead of the answer; 75% empty canvas. Native: breadcrumb hidden under status bar (XP-001). |
| 5 | Learner | `/learn/live` | 66/52/66/52/50 | **57** | 56/50/48/52/46 | **50** | Scaled reference frame: 44.8 px h1 vs 32 px elsewhere; filled segmented tabs (not the 3 px underline); generated-looking hero portrait with handwritten overlay; one 'EXAM TIPS' thumbnail repeated 3x; seeded tutor ratings '4.9 (320)'. Phone: 62 text nodes under 12 px, min 9 px. |
| 6 | Learner | `/learn/library` | 56/50/62/50/44 | **52** | 30/55/60/50/20 | **43** | Hero search field clipped by the hero's bottom edge; 'Thousands of e-books' over 'All Resources 4 items'; every cover is the same book icon on navy; 'Genera/l' tag broken mid-word. Phone: page crashes to 'This page couldn't load' (RT-001). |
| 7 | Learner | `/learn/schools` | 62/52/56/56/52 | **56** | 54/50/44/52/46 | **49** | Header photo bleeds off the top-right edge; three tab styles on one page; school cards have a 100 px empty band holding one building icon; 45 text nodes <12 px (13 <10 px). Phone: min 8.4 px. |
| 8 | Learner | `/network` | 64/48/66/52/50 | **56** | 60/50/62/50/48 | **54** | Different product frame (navy 'Maple School Network' sidebar, own search, no top bar); 5,600 px feed; 141 px image upscaled to 324 px (blurry); North-American campus stock photo. Phone: post 'Save' clipped (AX-010). |
| 9 | Learner | `/network/learning` | 68/52/68/56/56 | **60** | 64/52/64/54/52 | **57** | Italic gold display line in hero; five pastel action tiles in five tints; blurry 'water cycle' image; otherwise well-structured cards. |
| 10 | Learner | `/network/schools/[slug]` | 70/56/72/56/54 | **62** | 66/56/66/56/52 | **59** | Good profile composition, but a Georgian US-college photo as a Ugandan school's cover; gold 'Apply Now' on a white surface (gold is reserved for dark heroes); no h1. |
| 11 | Learner | `/fees` | 50/62/66/64/40 | **56** | 56/64/66/64/44 | **59** | Unstructured invoice list stretched to 1,390 px; negative balances 'UGX -4,000' shown raw; a 1,340 px outlined 'Pay INV-000018' bar; no totals, no table. |
| 12 | Learner | `/plans` | 50/34/52/56/40 | **46** | 36/34/22/50/30 | **34** | Third learner shell (own left sidebar, old 'Maple Global Online School' lockup, no trial strip); cut-out photo; plan cards flush to the right edge; 'We Accept' with nothing after it. Phone: scaled to 7 px, 11 nodes <10 px (AX-008). |
| 13 | Learner | `/inbox` | 64/70/70/70/62 | **67** | 66/70/70/70/62 | **68** | Tidy list in a 660 px column; 20 near-identical finance rows; read/unread dots only. |
| 14 | Learner | `/more` | 54/68/70/66/52 | **62** | 56/66/70/66/52 | **62** | Four rows in a narrow card; the footer is taller than the page's content; subtitle 'Everything in Learner'. |
| 15 | Learner | `/curriculum` | 66/62/64/66/62 | **64** | 64/62/64/66/60 | **63** | Three-level segmented pickers, tinted KPI tiles (grey, green, peach); subject codes pushed to the far right edge (1,200 px eye travel). |
| 16 | Learner | `/report/[id]` | 62/72/72/68/58 | **66** | 64/72/72/68/58 | **67** | Clean but reads as a web card, not an official report: no school name/crest, no term dates, 'Primary 1A' as a subject (PC-014). |
| 17 | Learner | `/learn/apply` | 15/40/40/40/10 | **29** | 15/40/40/40/10 | **29** | One line of red text centred in an empty page: no heading, frame or way out (RT-009). |
| 18 | Learner | `/design-system` | 60/80/70/72/30 | **62** | 58/78/66/70/30 | **60** | Internal token gallery served to customers in the real build. |
| 19 | Learner | `Coming soon (e.g. /learn/billing)` | 50/72/70/66/30 | **58** | 52/72/70/66/30 | **58** | Tidy dashed card ('Coming soon. This part of Maple is on its way.') under a 'Learner Mode' switch; the marketing footer is three times its size. Met on 112 of 164 routes (RT-002). |
| 20 | Teacher | `/` | 64/66/70/64/58 | **64** | 62/66/70/64/56 | **64** | Generic stacked lists; 'Today' card mostly empty beside long lists; one of four KPI tiles tinted green for no reason. Far below the designed dashboard. |
| 21 | Teacher | `/teach/grading` | 56/70/70/66/56 | **64** | 58/70/70/66/56 | **64** | Good empty state, but a 150 px card in a 1,200 px canvas; footer dominates. |
| 22 | Teacher | `/teach/grading/[id]` | 50/70/70/66/50 | **61** | 52/70/70/66/52 | **62** | Same list as /teach/grading: no assignment title or context. |
| 23 | Teacher | `/new-assignment` | 66/66/70/66/60 | **66** | 66/66/70/66/60 | **66** | Compact form card; disabled primary correctly greyed; pill due-date chips. |
| 24 | Teacher | `/register/[id]` | 64/68/70/68/60 | **66** | 64/68/70/68/60 | **66** | Clear status pills; ISO date '2026-11-08' as the subtitle; secondary action full-width outline bar. |
| 25 | Teacher | `/marks/[id]` | 62/66/70/64/58 | **64** | 60/66/66/64/56 | **62** | Each learner a stacked block of two unlabeled inputs instead of a marks table; hard to scan for 40 learners. |
| 26 | Teacher | `/learners/[id]` | 66/62/68/60/58 | **63** | 60/60/64/60/54 | **60** | Red/peach/green KPI tiles; five actions per learner in two button styles plus a text link. |
| 27 | Teacher | `/learn/live (Classes)` | 46/58/64/60/44 | **54** | 44/56/60/58/42 | **52** | Form dump: a 130 px dead gap under 'Title'; 1,080 px full-width bars; nav says 'Lessons', page says 'Classes'; grey past-date default '2026-11-02'. |
| 28 | Teacher | `/learn/library` | 46/56/60/58/44 | **53** | 42/54/58/56/40 | **50** | Four covers then an admin form with 200 px empty gaps between fields; bright green 'WORKSHEET' cover against navy textbooks. |
| 29 | Teacher | `/network/teaching` | 64/48/64/54/52 | **56** | 60/48/60/52/48 | **54** | Separate navy frame; five tinted tiles; 141 px image upscaled to 346 px; phone tab bar swaps set (RT-012). |
| 30 | Teacher | `/network/questions/[id]` | 58/50/66/64/56 | **59** | 64/50/64/62/56 | **59** | Content in a 340 px column leaving the right 40% of the canvas blank; navy frame; phone tabs swap to Home/Classes/Students/Assignments. |
| 31 | Teacher | `/messages` | 70/50/70/66/62 | **64** | 64/50/66/64/58 | **60** | Editorial navy hero with gold rule and gold button (a language used nowhere else in the app); five always-empty folders. |
| 32 | Teacher | `/messages/[id]` | 70/66/70/68/64 | **68** | 70/66/70/68/64 | **68** | Clean thread view; good bubble contrast. |
| 33 | Teacher | `/messages/new` | 46/66/66/62/44 | **57** | 50/66/66/62/46 | **58** | A single small card telling you to go elsewhere; no composer. |
| 34 | Teacher | `/inbox` | 64/70/70/68/60 | **66** | 64/70/70/68/60 | **66** | Same tidy list as learner. |
| 35 | Teacher | `/plans` | 48/34/52/56/40 | **46** | 36/34/22/50/30 | **34** | Same separate pricing shell; two plan cards leave the right third empty; phone scaled to 7 px. |
| 36 | Parent | `/` | 68/68/72/66/62 | **67** | 66/66/70/64/60 | **65** | Two KPI tiles (one peach), segmented child switcher, four tidy cards; the most coherent real home. |
| 37 | Parent | `/family/attendance` | 64/68/72/66/60 | **66** | 64/66/70/66/60 | **65** | Three tinted KPI tiles and a clean list in a 300 px column; phone: 'Late' tile orphaned on its own row. |
| 38 | Parent | `/family/settings` | 56/68/70/64/48 | **61** | 56/66/70/64/48 | **61** | 'Settings' with no settings (PC-005); repeats the child switcher from Home. |
| 39 | Parent | `/fees` | 50/62/66/64/40 | **56** | 56/64/66/64/44 | **59** | Same unstructured invoice list as the learner; three full-width outlined Pay bars. |
| 40 | Parent | `/report/[id]` | 62/72/72/68/58 | **66** | 64/72/72/68/58 | **67** | As learner report card. |
| 41 | Parent | `/messages` | 70/50/70/66/62 | **64** | 64/50/66/64/58 | **60** | As teacher Messages. |
| 42 | Parent | `/network` | 62/46/64/50/48 | **54** | 58/46/60/50/46 | **52** | Navy frame; stock campus photo in hero and posts; five tinted tiles; phone tab bar becomes Home/Academics/Messages 3/Calendar (RT-012). |
| 43 | Parent | `/learn/live (Classes)` | 58/64/64/62/54 | **60** | 58/64/64/62/54 | **60** | Plain lists, no footer here (footer appears on some pages and not others). |
| 44 | Parent | `/learn/library` | 54/60/62/58/50 | **57** | 52/58/60/56/48 | **55** | Four identical progress rows; same placeholder covers. |
| 45 | School | `/` | 64/64/70/64/58 | **64** | 60/62/68/62/54 | **61** | Four KPI tiles; 11-row class list duplicated as an 11-row 'learners who need you' list; long and repetitive. |
| 46 | School | `/admin/onboarding` | 50/66/70/64/46 | **59** | 54/66/70/64/48 | **60** | Four-step stepper over one card with two lines; 75% of the canvas empty. |
| 47 | School | `/admin/rosters` | 62/66/68/64/58 | **64** | 60/64/66/62/54 | **61** | Readable roster; 14 right-aligned 'Suspend' text links with no destructive styling; invite form below. |
| 48 | School | `/admin/timetable` | 60/62/62/60/56 | **60** | 56/60/60/58/52 | **57** | Day cards wrap 'Room / 1' onto orphan lines; 'Remove' repeated ~50 times; creation forms below the fold. |
| 49 | School | `/admin/attendance` | 66/64/68/64/60 | **64** | 60/62/66/62/56 | **61** | Five KPI tiles in alternating green/grey/peach; three balanced columns. |
| 50 | School | `/admin/academics` | 70/40/54/60/58 | **56** | 62/44/62/60/56 | **57** | Designed frame with its own sidebar and menu (SC-009); globe stock photo hero; table text at 6-8.5 px; phone tab set changes. |
| 51 | School | `/admin/finance/fees` | 74/40/52/66/66 | **60** | 66/44/64/64/58 | **59** | Most enterprise-looking page (KPI row, trend chart, donut, tables) but its own 18-item sidebar, 52 text nodes <12 px, a red-dominated chart; phone has its own tab set. |
| 52 | School | `/admin/finance/ledger` | 64/64/68/62/58 | **63** | 58/60/60/60/52 | **58** | Three KPI tiles; orange owed-amount pills; phone KPI truncates 'UGX 5,942,6…'. |
| 53 | School | `/network/school` | 62/46/64/50/50 | **54** | 58/46/60/50/48 | **52** | Navy frame; campus stock photo; same feed as everyone else. |
| 54 | School | `/plans` | 48/34/52/56/40 | **46** | 36/34/22/50/30 | **34** | Same separate pricing shell; phone scaled to 7 px. |
| 55 | School | `/fees` | 30/56/60/56/24 | **45** | 34/56/58/56/26 | **46** | Form dump: plain label/value stack of 15 fee items, then ~40 full-width centred outline 'buttons' used as a picker; a finance page a bursar could not trust. |
| 56 | School | `/messages` | 70/50/70/66/62 | **64** | 64/50/66/64/58 | **60** | As teacher Messages. |
| 57 | Staff | `/` | 40/66/70/62/30 | **54** | 46/64/70/62/34 | **55** | 'Platform Command Centre' with two quick-action rows; 80% blank. |
| 58 | Staff | `/learn/library` | 42/56/60/58/38 | **51** | 42/54/58/56/36 | **49** | 'The library is empty' above an add-item form with large gaps. |
| 59 | Staff | `/learn/live` | 30/62/62/58/26 | **48** | 32/62/62/58/28 | **48** | A title and one line, 'Nothing scheduled yet'. |
| 60 | Staff | `/more` | 54/68/70/66/50 | **62** | 20/60/60/56/15 | **42** | Phone: an empty white card and nothing else. |
| 61 | Public | `/sign-in` | 66/54/56/56/40 | **54** | 64/58/60/58/44 | **57** | Strong split layout, but 'Maple' set navy-on-navy (invisible); five sign-in methods that don't exist; globe/circle glyphs for Google and Apple; invented '50,000+ learners' and anonymous testimonial with a blank avatar circle (SP-006, SP-011). |
| 62 | Public | `/sign-up` | 62/50/54/52/38 | **51** | 64/54/60/56/44 | **56** | Pink 'Parent' tile and pink heart (off-palette); stats strip ghosted to near-invisible and overlapped by the testimonial; generic provider glyphs; 29 text nodes <12 px. |
| 63 | Public | `/curriculums` | 74/62/72/52/46 | **61** | 10/40/5/40/5 | **20** | Best editorial composition, but header items overlap at 1440 (SP-014); a US college photo as hero; four boards claimed (SP-006). Phone: headline collapses one letter per line (AX-001). |
| 64 | Public | `/forgot-password, /reset-password, /activate` | 60/64/64/62/54 | **61** | 66/66/70/64/58 | **65** | Small, correct cards; at 1440 they float in a grey void under a shrunken header bar. |
| 65 | Public | `404 (/not-a-real-page)` | 36/60/60/56/30 | **48** | 50/60/60/56/40 | **53** | A small card at the top of a white void; copy about a 'teacher catalogue'; no footer, unlike every other page. |
| 66 | Public | `/about, /welcome (logo target)` | 40/66/66/60/15 | **49** | 42/66/66/60/15 | **50** | The brand's own home and About pages are 'Coming soon' (SP-001). |

### Score summary

| Portal | Routes scored | Desktop mean | Phone mean |
|---|---|---|---|
| Learner | 19 | **59.4** | **57.0** |
| Teacher | 16 | **60.7** | **59.1** |
| Parent | 9 | **61.2** | **60.4** |
| School | 12 | **58.2** | **55.5** |
| Staff (Maple Command) | 4 | **53.8** | **48.5** |
| Public | 6 | **54.0** | **50.2** |
| **All 66 rows** | 66 | **58.9** | **56.6** |

Sub-score means across all rows (desktop / phone): **H** 58.0 / 54.9 · **C** 59.7 / 59.0 · **T** 65.6 / 61.8 · **V** 61.5 / 60.3 · **E 49.8 / 47.1**. Enterprise credibility is the weakest dimension everywhere. Typography is the strongest, because Inter and the 32 px page title are applied consistently on the plain shell pages.

The highest-scoring pages are learner Home (73 / 68), learner Assignments (73 / 70), Messages thread (68 / 68), parent Home (67 / 65) and the school Fees & Finance design frame (60 / 59: strong composition, pulled down by its own sidebar and tiny text). None reaches the 80s.

---

## 4. Portal assessments

### Learner: three products in one portal
- **Plain shell:** Home, Assignments, Fees, Report, Inbox, More, Curriculum. A white top bar, a centred 672 px column on some pages and full width on others, and 32 px titles. It is calm and readable, and the closest thing to "the Maple design system".
- **Scaled reference frames:** Live, Library, Schools. Hero photography, filled segmented tabs, 44–52 px titles and 9–10 px body text on phones. They read like a consumer marketplace.
- **School Network:** a navy left-rail product with its own search, header, avatar menu and feed. It is visually a different app ("Maple School Network · The Global Education Community").
- **Pricing (`/plans`):** a fourth layout: its own left sidebar, the old "Maple / Global Online School" lockup, no trial strip, a cut-out photo.

The user switches language four times in the six-item top menu. Phone and native follow suit. The Android and iOS home is the plain shell; Live and Library are the scaled frames, and Library crashes on native (`cross-platform/sheet-library-rt001.jpg`).

### Teacher: a coherent but bare sidebar shell, then three outsiders
Home, Marking, Register, Marks, Learners, New assignment and Messages share a left sidebar and the same cards. But:
- **Classes (`/learn/live`) and Library** are raw admin forms with 130–230 px dead gaps.
- **School Network** pages switch to the navy rail, and on phones to a different tab bar (Home / Classes / Students / Assignments).
- **Messages** uses an editorial navy hero with a gold rule and a gold button found nowhere else in the app.

Against its own design (`EV/sheets/compare-home-teacher-1440.jpg`), the real teacher home has lost the action queue, the next-class card and all hierarchy: it is four stacked lists. The design itself uses two navigation systems at once (top bar and sidebar), which is a weakness of the design, not only of the port.

### Parent: the most consistent portal, because it is the smallest
Family, Attendance, Fees, Settings, Report and Messages are all plain shell, and Home is tidy (two KPI tiles, child switcher, four cards). The breaks:
- **School Network** jumps to the navy frame with hero photography and a different phone tab bar ("Messages 3", "Academics" → Coming soon).
- **Classes and Library** drop the site footer that the other parent pages carry.
- **Settings** has no settings.

The parent home design in the sample build is actually a learner dashboard ("Welcome back, Mary!"), so the real build is better than its design here.

### School: one convincing finance console, inside three different menus
`/admin/finance/fees` and `/admin/academics` are designed frames with KPI rows, charts and tables. They are the most "enterprise" screens in the product, but each draws its own sidebar with a different menu (SC-009) and sets table text at 6–8.5 px. Every other school page is the plain sidebar shell. `/fees` (the menu item "Fees") is the weakest finance screen in the product: a label/value stack and about 40 full-width centred outline buttons used as a picker (`EV/real/fees-institution-1440.jpg`). A bursar sees two unrelated Fees pages with different totals (SC-008). On Android the school tab bar changes on the finance page (`cross-platform/sheet-school.jpg`).

### Staff (Maple Command): a shell with nothing in it
Three pages: Overview (two link rows, 80% blank), Library (empty plus a form), Classes ("Nothing scheduled yet"). On a phone, More is a single empty white card (`EV/real/more-admin-390.jpg`). The sample build shows a 35-item command console. The real one is a placeholder that still says "Platform Command Centre".

### Public: a strong editorial page, a misleading sign-in, and no home
- **`/curriculums` desktop** is the best-composed page in the product: editorial type scale, gold eyebrow rule, balanced board cards. But its hero is a North American Georgian-college photo, it claims four exam boards (SP-006), the header items overlap at 1440 (SP-014), and on phones the headline collapses one letter per line (AX-001, re-confirmed in `EV/real/curriculums-none-390-top.jpg`).
- **Sign-in and sign-up** are attractive split layouts, but "Maple" in the headline is navy on navy and close to invisible. They advertise five sign-in methods with generic globe and circle glyphs in place of Google, Apple and Microsoft marks, and show invented "50,000+ learners / 500+ schools" figures and an anonymous testimonial with a blank grey avatar.
- **The brand home (`/welcome`, the logo's target) and `/about`** are "Coming soon".
- **The 404** is a small card at the top of a white void.

### Do the portals look like one product?
Only at the token level: the same blue, the same Inter, the same Lucide icons, the same logo (except on `/plans`). At the layout level they don't. I count **six distinct page languages** in the real build:

1. Learner top-bar shell.
2. Sidebar shell (teacher, parent, school, staff).
3. Scaled reference frames (Live, Library, Schools).
4. School Network navy rail.
5. Designed school-admin frames with their own sidebars (Academics, Fees & Finance).
6. Pricing shell.

There are also two "editorial" accents: the Messages hero, with a gold rule and gold button, and the public Curriculums page, with its italic gold display word. Phone tab bars change within a portal on 6 routes I captured (parent `/network`, school `/admin/academics` and `/admin/finance/fees`, school `/network/school`, teacher `/network/teaching` and `/network/questions/1`; RT-012).

---

## 5. Pattern findings (with counts)

Counts are from the 152 real-build page views unless stated. "Pages" means route × role at one width.

| # | Pattern | Count | Examples (screenshot, region) |
|---|---|---|---|
| P1 | **Purple or violet as a competing colour** | **0** elements with hue 250–335° on 152 page views (`EV/real-metrics.jsonl`, `purple` = 0 everywhere) | None. The ban holds. Off-palette **pink** appears on sign-up ("Parent" tile and a pink heart, `EV/real/sign-up-none-1440-top.jpg`, right card, top row and bottom-right), and `constants/palette.ts` still holds 8 pinks, referenced 18 times (mostly in sample-only Careers and Plan pages) |
| P2 | **Six page languages** (shells and frames) | 6 (section 4) | Learner: `home-student-1440` vs `plans-student-1440` vs `network-student-1440` vs `learn_live-student-1440` |
| P3 | **Duplicate tab styles** | 5 visual styles in use: 3 px underline (`/learn/schools` "Popular Schools"); underline with icons (`/learn/schools` top); filled navy segment ("My Schedule" on `/learn/live`); grey segmented control (`/curriculum`, school switchers); pill chips (`/learn/assignments`). Code: the shared `Tabs` is imported by **2** files while **41** files hand-roll tab styles | `learn_schools-student-1440.jpg` shows three styles on one page |
| P4 | **Duplicate KPI tile styles, tinted without meaning** | KPI rows on 14 real routes. Tints are decorative, not semantic: "Marked 3" green, "To do 2" peach, "Average" grey (learner home); "Upcoming lessons" green, the others grey (teacher home); "Late 8" peach next to "Registers taken" peach (school attendance). Code has about 55 hand-made Stat/KPI/Tile/Metric functions; the shared `Stat` is one of them | `home-teacher-1440.jpg` top row; `admin_attendance-institution-1440.jpg` top row |
| P5 | **Duplicate button styles** | 10 distinct button fills on real pages (`buttons` in metrics), including full-width (1,000–1,340 px) primary bars on 11 routes and full-width outline bars used as list options on 3 (school `/fees`, learner and parent `/fees` "Pay" bars). Gold primary on a white surface on 3 (`/network/schools/greenhill` "Apply Now", footer "Subscribe" on every page with footer, Messages "New conversation"), against the token rule "gold only for the one action on a dark hero" | `fees-institution-1440.jpg`; `learn_live-teacher-1440-top.jpg` "Save as draft" |
| P6 | **Mixed radii** | Card radii seen on real pages: 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 20, 24, 68 (metrics `cardRadii`). The tokens allow 8, 10, 12, 16. Code: 56 distinct `borderRadius` literals (2,568 uses) vs 165 uses of `Radii.*` | Scaled frames produce the odd values (7, 11, 13, 15) |
| P7 | **Mixed type sizes and two type scales** | h1 rendered at **18 different sizes** from 20 to 56 px (74 page views at 32, 14 at 28, the rest scattered). Code defines two scales: `TypeScale.pageTitle` 28 px and `theme.ts Type.display` 32 px. **78** distinct `fontSize` literals in pages, **4,027** uses, vs **175** uses of `TypeScale`, and half-point sizes (12.5, 13.5, 11.5 …) everywhere | `learn_live-student-1440` (44.8) vs `learn_assignments` (32) vs `messages` (28.1) vs `network_questions_1` (21) |
| P8 | **Text too small** | Content text under 10 px on 80 page views (the 9 px in many is the bell badge). **Material content** under 10 px on: `/learn/schools` (13 nodes desktop, 13 phone, min 8.4 px), `/plans` phone (11 nodes, min 7 px, 3 roles), `/sign-up` (8 nodes), `/admin/academics` and `/admin/finance/fees` (8.4–8.5 px; 6 px at 1024 per AX-008). `/learn/live` phone: 62 nodes under 12 px | `plans-student-390.jpg`; `learn_schools-student-390.jpg` card stats |
| P9 | **Oversized headings** | 44.8–56 px headings on functional pages: `/learn/live` (44.8), `/learn/library` (51.6), `/network/*` heroes (40), `/plans` (37). Fine on the public Curriculums page, oversized on a timetable-and-booking tool | `learn_library-student-1440.jpg` hero |
| P10 | **Marketing footer under working tools** | The full website footer (newsletter, app badges, 30 links, mostly to Coming soon per RT-007) appears on **43 of 67** signed-in desktop page views and **39 of 67** phone views. It is **≥ 40% of the page on 13 desktop and 24 phone views**, and ≥ 50% on 9 / 12. It is **absent** on 24 desktop views: learner Home, every assignment detail and feedback page, all School Network pages, `/plans`, the message threads, and the Classes and Library pages of teachers, parents and staff, so its presence is itself inconsistent | `more-student-390.jpg`, `learn_billing-student-390.jpg`, `teach_grading-teacher-1440.jpg` |
| P11 | **Excessive empty canvas** | 12 routes put their content in the top quarter of a 1440 × 900 view, or in a narrow column with the rest blank: assignment detail, feedback, `/more`, `/teach/grading`, `/messages/new`, `/admin/onboarding`, `/admin/report-cards`, staff home, staff Classes, 404, `/activate`, `/reset-password`. Content widths vary by page: h1 left edge at 16 different positions (from 24 to 516 px) px across signed-in desktop pages | `learn_assignments_2-student-1440.jpg`; `home-admin-1440.jpg` |
| P12 | **Crowding** | School home duplicates an 11-row class list as an 11-row "learners who need you" list; the timetable repeats "Remove" about 50 times; School Network feeds run to 5,600 px | `home-institution-1440.jpg`; `admin_timetable-institution-1440.jpg` |
| P13 | **Weak empty, error and loading states** | Coming soon on 112 of 164 routes (RT-002) with a footer three times its size; bare red text on `/learn/apply` (RT-009); blank card on staff phone More; "Nothing scheduled yet" as a whole page (staff Classes); 404 copy about a "teacher catalogue". Loading: the first visit blanks the page area (FP-002); teachers, parents, schools and staff see "This page isn't part of your account" flash on load (RT-005). One good one: the crash card "This page couldn't load", with Try again and Go to Home | `learn_apply-student-1440.jpg`, `more-admin-390.jpg`, `not-a-real-page-none-1440.jpg` |
| P14 | **Blurry or upscaled images** | 6 page views show raster images at ≥ 2× their natural width on a retina screen: a 141 px "water cycle" image shown at 324–346 px (4.6–4.9×) on `/network`, `/network/learning` and `/network/teaching`; the School Network hero 470 → 501 px (2.1×); the Academics hero 610 → 572 px at 2× DPR (1.9×) | `network_learning-student-1440.jpg`, third post thumbnail |
| P15 | **Stock or generated-looking imagery that undermines trust** | 9 routes: one photo of a North American Georgian college (cupola, white columns, autumn maples) is the Curriculums hero, the parent and school School Network hero, Greenhill Academy's cover and a Lakeview post. Uniformed students in glossy studio lighting; a "Learn / Ask / Practice / Grow" handwritten overlay on a headphone portrait; identical "EXAM TIPS" thumbnails 3× on one page; identical navy book-icon "covers" for every library item; a blank grey testimonial avatar on sign-in and sign-up | `curriculums-none-1440.jpg` hero; `network_schools_greenhill-student-1440.jpg` cover; `learn_live-student-1440.jpg` "Upcoming Live Classes" |
| P16 | **Misaligned or clipped elements** | Library hero search field cut off by the hero's bottom edge; "Genera / l" tag broken mid-word; header items overlap at 1440 on public pages (SP-014); `/plans` cards flush to the viewport edge; the Schools header photo bleeds off the top right; "UGX 5,942,6…" truncated KPI (ledger phone); "Room / 1" orphan wraps in the timetable; School Network post "Save" cut off on phones (AX-010) | `learn_library-student-1440.jpg` (top hero, y≈360); `curriculums-none-1440.jpg` header |
| P17 | **Unbalanced columns** | `/network/questions/1` uses 340 px of a 1,100 px canvas, with no right rail; the teacher home "Today" card is 450 px tall and empty beside long lists; teacher `/plans` shows two plan cards and leaves the right third empty | `network_questions_1-teacher-1440.jpg` |
| P18 | **Inconsistent action placement** | Page actions sit top-right as a "<Role> Mode ⇆" chip on plain pages (including on Coming soon and 404-like pages, where there is nothing to switch); in a hero on network pages; at the bottom as full-width bars on forms; inline "Sign out" at the end of phone Home. Primary "Pay" is a full-width outline bar under the row it pays | `learn_billing-student-1440.jpg`; `home-student-390.jpg` bottom |
| P19 | **Over-decoration (heroes on functional pages)** | Photo or navy heroes on 9 functional routes: Live, Library, Schools, all four School Network homes, Messages, Academics. Each pushes the working content below the first 300–400 px | `network-parent-1440.jpg`; `messages-teacher-1440.jpg` |
| P20 | **Phone header inconsistency** | Phone pages with the logo bar: **14 of 67**, without: **53 of 67**. Home, Assignments, Fees and every plain-shell page start straight with the h1; Live, School Network and Academics have a logo bar with bell and avatar | `home-student-390.jpg` vs `learn_live-student-390.jpg` |
| P21 | **Nav icon duplication** | In the school sidebar "Curriculum" and "Academic year" share the map icon, and "Fees" and "Student ledger" share the wallet icon. In the teacher sidebar, nav "Lessons" opens a page titled "Classes" | `fees-institution-1440-top.jpg` sidebar |
| P22 | **Raw data formatting** | "37.57/100" and "37.5/100" marks; "balance UGX -4,000" (negative balance as a raw figure); ISO dates ("2026-11-08 · 3 present"); "UGX 9,987,000" without a currency style; `Due date (YYYY-MM-DD)` inputs | `fees-student-1440.jpg`; `register_1-teacher-1440.jpg` |

---

## 6. Content honesty in the visual layer

| # | What a viewer sees | Where | Reality | Cite |
|---|---|---|---|---|
| H1 | "50,000+ Learners · 500+ Schools · 10,000+ Resources · Across Uganda & Beyond", "Join thousands of learners", "Used by schools across Uganda and beyond" | `/sign-in`, `/sign-up` (real build) | Hard-coded. The database had 16 learners and 8 schools | SP-006 |
| H2 | Testimonial "Maple has made learning so easy for my daughter… — Parent, Kampala" with a blank grey avatar circle | `/sign-in`, `/sign-up` | Invented; the empty avatar makes it look like a template | SP-006 |
| H3 | "Boards we teach: UNEB, KCSE and CBC, WAEC, Cambridge"; "Checked every year"; "taught by examiners" | `/curriculums` | Only Uganda is served | SP-006 |
| H4 | "Thousands of e-books, articles, videos and resources" | Learner `/learn/library` hero | The same page says "All Resources · 4 items" | new |
| H5 | "Verified" badges, "95% UCE Pass Rate · 780 Learners · Est. 2010", "16 Years" on school cards and profiles | `/learn/schools`, `/network/schools/greenhill` | Seeded sample figures presented as verified facts. A real school's empty profile would show none of this, so the design has no visual "unverified/self-reported" state | new (relates SP-004) |
| H6 | Tutor cards "Ms. Achieng · ★ 4.9 (320) · UGX 8,000 · Book Now", "Available Now: 15-Min Homework Rescue · Usually responds in under 2 minutes" | Learner `/learn/live` | Seeded marketplace data with stock or generated portraits; LC-011 shows booking/enrolment doesn't work | LC-011 |
| H7 | "Secure · Global" badges and "A world-class online school…" in the footer of every page | All signed-in pages | Unqualified marketing claims under operational tools | SP-006 |
| H8 | `/design-system`: "Maple Design System · One set of tokens… Values live in constants/maple.ts" | Real build, any signed-in learner | Internal developer gallery served to customers | new |
| H9 | "Coming soon · This part of Maple is on its way." | 112 routes, including Terms, Privacy, About and the brand home | A placeholder presented as a product page. Sign-up says you agree to Terms that are "Coming soon" | RT-002, RT-003 |
| H10 | "Design preview · sample data" badge | Sample build only | Not in the real build. I found no "Design preview" leftovers on the 152 real page views (`designPreview` false on all) | ok |
| H11 | "Sample payment" wording on Plans | Real `/plans` checkout | Contradictory copy | LC-003 |
| H12 | Placeholder art: identical navy book-icon "covers" on every library item; "EXAM TIPS" thumbnail 3×; grey initials avatars for every person; building icon in a 100 px blank band for every school | Library, Live, Schools, School Network | Reads as an unfinished catalogue | new |

---

## 7. The ten weakest pages, with redesign specifications

Ranked by the mean of desktop and phone scores; `/plans` counts once across roles. Each spec uses shared React Native components, so it holds on web, the PWA, iOS and Android:
- no transform scaling;
- layout by `maxWidth` and flex wrap;
- the shell's own header and tab bar;
- `SafeAreaView` edges on native.

### W1 · `/learn/apply` (error state): 29 / 29
**Before:** `EV/real/learn_apply-student-1440.jpg`, `-390.jpg`. A single red sentence, "This school isn't taking applications through the School Network", in the middle of an empty page, with no title, frame or exit (RT-009).
**Spec:**
- Render inside the learner shell with `Screen title="Apply to <School>"` and a back link to the school profile.
- Replace the text with `EmptyState`: Lucide `info` icon in a `Maple.blueSoft` circle; title "Applications are closed online"; body naming the school and how to contact it.
- Primary `Button` "Message the school" (if allowed) and secondary outline "Back to profile".
- Error copy in `Maple.errorText` only for real failures, never as the page.
- Use one shared `ErrorState` component for every load failure (RT-009), with the same card as the existing "This page couldn't load".

### W2 · `/plans` (learner, teacher, school): 46 / 34
**Before:** `EV/real/plans-student-1440.jpg`, `plans-student-390.jpg`, `plans-teacher-1440.jpg`. A separate shell with an old logo lockup; plan cards flush to the right edge; an empty "We Accept"; on phone the layout is transform-scaled to 7–8 px (AX-008).
**Spec:**
- Render inside the portal shell (learner top bar or sidebar) with the trial strip.
- **Remove:** the custom sidebar, the cut-out photo, and the "We Accept" row until payment methods are real.
- **Page header:** "Choose your plan" (`TypeScale.pageTitle`), with a subtitle naming the trial end date. One line, no hero.
- **Plan cards:** a row of equal cards (`flexBasis 0, flexGrow 1, minWidth 260`, wrapping to one column under 720 px). Each card: name (`cardTitle`), price (`kpi` 26 px) + "/ month" (`meta`), five ticks (`bodySecondary`), and a full-width card button.
  - The recommended card gets a 2 px `Maple.blue` border and a neutral "Recommended" badge (not orange).
  - Primary `Button` on the recommended card only; outline on the others.
- **Below the cards:** "Continue free" as a tertiary link, and "Need more time?" as a text link.
- **Acceptance:** no text under 12 px at 320–1920; the same component on native.

### W3 · `/curriculums` (public, phone): 61 / 20
**Before:** `EV/real/curriculums-none-390-top.jpg` (headline one letter per line, AX-001); `curriculums-none-1440.jpg` (header overlap; US-college hero).
**Spec:**
- Fix the hero text container with `flexShrink: 1` and a `width: '100%'` text block, so it never takes a zero-width flex child (AX-001).
- Use `heroTitlePhone` (34/40) under 600 px.
- Header: collapse the nav into the Menu sheet below 1280 px, not 1200 (SP-014).
- **Replace the hero photo** with a photograph that represents the market: an East African classroom or learners with devices, licensed, at least 2,400 px wide, with focal-point cropping (`contentPosition`).
- Cut the board cards to boards actually served (UNEB). Show the others as a muted "Coming in 2027" list, or remove them (SP-006).
- Keep the editorial type and the gold eyebrow rule. This page is the right home for the editorial language.

### W4 · School `/fees`: 45 / 46
**Before:** `EV/real/fees-institution-1440.jpg` and `-top.jpg`. Label/value stacks; about 40 full-width centred outline buttons used as pickers; no table; a second, unrelated Fees page beside `/admin/finance/fees` (SC-008).
**Spec:**
- **Remove** this page from the school menu and redirect it to `/admin/finance/fees`, so one finance console remains.
- If it stays, restructure it:
  - **KPI row:** four equal shared `Stat` cards — Billed, Collected (with % bar), Outstanding, Students in arrears. One tint rule: success-soft for collected, warning-soft for outstanding, neutral for counts.
  - **Fee items:** a `Table` (Name, Applies to, Amount right-aligned in tabular figures, Status badge, row menu), plus a single "Add fee item" primary at the top-right of the card that opens a `Sheet` form.
  - **Invoice a class** and **Record a payment** become two secondary buttons in the page header. Each opens a `Sheet` with a `Select` for class or learner, and checkboxes for the fees. No lists of full-width buttons.
  - Amounts formatted as "UGX 450,000" right-aligned; dates "Mon 30 Nov".
- On phone the table becomes stacked rows (name and amount on one line, status below) and the sheets are full-screen.

### W5 · Learner `/learn/library`: 52 / 43
**Before:** `EV/real/learn_library-student-1440.jpg` (clipped hero search, identical icon "covers", "Thousands of e-books" over 4 items, "Genera/l" tag); phone crashes (RT-001).
**Spec:**
- **Remove the photo hero.** Replace it with a page header: "Library" + subtitle, and a full-width `SearchField` (44 px) directly under it.
- **Filters:** one row of `Chip`s (level), plus a subject `Select`.
- **Sections:** "Assigned to you", "Continue reading", "New". Each is a grid of cover cards (`minWidth 160`, wrap), with a 3:4 cover image.
  - If an item has no cover, generate a typographic cover: title in white `cardTitle` on a subject `Categorical` colour, with the subject icon, so items are distinguishable.
  - One tag per card, never wrapping mid-word (`numberOfLines={1}`).
- **Right rail** (≥ 1100 px) holds the "My Library" counts. Under 1100 px it moves above the sections as a 2×2 `Stat` grid.
- **Empty states:** "Nothing in progress yet" with an "Open the first assigned book" button.
- Same component on native; the crash fix comes first (RT-001).

### W6 · Staff portal (`/`, `/learn/live`, `/learn/library`, phone `/more`): 48–52
**Before:** `EV/sheets/real-staff.jpg`. "Platform Command Centre" with two links; "Nothing scheduled yet" as a whole page; a blank More card on phone.
**Spec:**
- Don't show a "Command Centre" until it has content. Title the home "Maple staff".
- Header row: three `Stat` cards fed from existing endpoints (library items awaiting review, curricula, schools). If none exist, show only the two action rows as large cards in a two-column grid with icon, title, description and count.
- **Remove** "Classes" from the staff menu; a staff member has no classes.
- Library: a moderation queue `Table` first (Title, Submitted by, School, Date, Review button) and "Add to library" as a header button opening a `Sheet`.
- Phone More: list the same three destinations plus Sign out, never an empty card.

### W7 · `/about` and `/welcome` (the logo's target): 49 / 50
**Before:** `EV/real/about-none-1440.jpg`, `welcome-none-390.jpg`. "Coming soon" under the title "Maple Online School".
**Spec:** ship a static home (SP-001), sections in this order:
1. A one-sentence value statement in `displayTitle`, with two buttons ("Get started", "Sign in").
2. "Who it's for": four cards for learners, parents, teachers and schools, each with a Lucide icon, three ticks and a link to `/curriculums` or sign-up.
3. "How it works": three numbered steps.
4. Pricing summary, linking to sign-up.
5. A footer with only served links.

Use one licensed photo that represents the market, no invented numbers, and the same `HomeNav`. Remove About from the nav until it exists.

### W8 · 404: 48 / 53
**Before:** `EV/real/not-a-real-page-none-1440.jpg`. A small card at the top of a white void; copy about a "teacher catalogue"; "Explore" goes to Coming soon.
**Spec:**
- Inside the public layout with footer, a vertically centred `EmptyState` (min-height 60vh).
- Lucide `compass` icon; title "We can't find that page"; body "Check the address, or go back to Maple's home."
- Primary "Go to Maple home" (`/curriculums` until a home exists) and secondary "Sign in".
- Signed-in users get the same inside their shell, with "Go to my home".

### W9 · Teacher `/learn/live` (Classes) and `/learn/library`: 54 / 52 and 53 / 50
**Before:** `EV/real/learn_live-teacher-1440-top.jpg` (130 px dead gap under Title, 1,080 px bars, nav "Lessons" vs title "Classes"); `learn_library-teacher-1440.jpg` (200 px gaps between form fields).
**Spec:**
- Rename to one label in nav and title ("Lessons").
- **Lessons:** the list comes first — Drafts, Coming up, Planned, Replays — as a single `Table`/list with status badges and row actions. "Plan a lesson" is a primary button at the top-right, opening a `Sheet` with Class (`Select`), Title, Date and Time pickers (no `YYYY-MM-DD` text inputs), and Meeting link. Buttons sit at the form's foot, right-aligned on desktop and full-width on phone.
- Remove the dead gaps: these are multiline inputs with a fixed `minHeight`. Give `TextInput` `minHeight: ControlHeight.standard` unless it is a description field, which gets 96 px.
- **Library:** the same pattern. A grid of items with "Add to library" and "Share with a class" as header buttons opening sheets.

### W10 · Learner `/learn/schools`: 56 / 49
**Before:** `EV/real/learn_schools-student-1440.jpg`, `-390.jpg`. Header photo bleeding off the edge; three tab styles; 100 px empty card headers; 8.4–10 px stats; seeded "Verified" pass rates.
**Spec:**
- **Remove** the header photo and the "Find the right school" navy hero.
- Page header with h1 "Schools", a `SearchField`, and a filter row (Location, Curriculum, Level `Select`s).
- One `Tabs` (3 px underline): Discover / Exam centres / Vacancies.
- **School cards:** 3 columns ≥ 1100, 2 ≥ 720, 1 below.
  - A 16:9 photo of the school, or a neutral initial tile when there is none — no blank band.
  - Name (`cardTitle`) with a verification badge only when Maple has verified the school, and a muted "Self-reported" label for figures otherwise.
  - Location (`meta`); three facts in `bodySecondary` (not 9 px captions).
  - Primary "View school"; secondary "Apply" only when applications are open.
- Drop the five-step "From Discovery to Enrolment" diagram on this page.

**Also weak and covered by the same specs:** the "Coming soon" screen (score 51 / 51). Its spec is in inconsistency I-3 below.

---

## 8. The ten most serious design inconsistencies

| # | Inconsistency | Where (evidence) | Why it matters | Fix |
|---|---|---|---|---|
| I-1 | **Six page languages in one product** (learner top bar; sidebar shell; scaled reference frames; School Network navy rail; school-admin frames with their own sidebars; pricing shell) | `home-student-1440` vs `learn_live-student-1440` vs `network-student-1440` vs `admin_finance_fees-institution-1440` vs `plans-student-1440` | Users lose their place, and buyers see several products stitched together | One shell per portal. Frames render inside it, never with their own nav (SC-009). Retire `RefScale`/`FitScale` (AX-008) |
| I-2 | **Navigation changes within a portal**: three school desktop menus; six phone routes swap the tab set; teacher "Lessons" opens "Classes"; school nav reuses icons | SC-009, RT-012, `sheet-school.jpg`, `fees-institution-1440-top.jpg` | The bottom bar is the phone user's map; changing it breaks orientation | `navFor(role)` is the single source; frames receive it; test that labels are identical on every page |
| I-3 | **"Coming soon" and the marketing footer as the product's most common surface**: 112 placeholder routes, each under a 30-link footer; a "<Role> Mode" switch on placeholders | `learn_billing-student-1440.jpg`, `-390.jpg` | Every dead end is styled as a destination | Hide unserved links (RT-007/8). Return a real 404 for unserved routes. Remove the website footer from signed-in pages (keep a one-line legal footer). If a placeholder must exist: title, a one-line reason, and a "Back to <portal home>" primary, without the footer |
| I-4 | **Two type scales and 18 h1 sizes** | `TypeScale.pageTitle` 28 vs `theme.ts Type.display` 32; h1 20–56 px | No typographic rhythm between pages | One scale: `pageTitle` for every signed-in page title, `display`/`hero` only on public pages. A lint rule bans `fontSize` literals outside `components/ui` |
| I-5 | **Tabs in five styles** | `learn_schools-student-1440` (3 on one page), `learn_live` (filled segment), `curriculum` (grey segment), `assignments` (pills) | The brief demands one blue 3 px underline | Shared `Tabs` for navigation tabs, `Segmented` only for in-card mode switches, `Chip` only for filters. Migrate the 41 hand-rolled files |
| I-6 | **KPI tiles tinted decoratively** | Learner home (grey/peach/green/grey), teacher home (one green), school attendance (green/grey/peach/grey/peach) | Colour should mean status; here it's noise, and "Upcoming lessons" in success green reads as good news | One `KpiCard`: neutral surface, value in `kpi`, a coloured badge or trend only when the value has a status. Four equal columns, wrap to 2 on phone (no 3+1 orphans) |
| I-7 | **Gold used in three roles**: hero action (intended), primary on white ("Apply Now", "New conversation", "Subscribe"), editorial rule (Messages, Curriculums) | `network_schools_greenhill-student-1440`, `messages-teacher-1440` | Two primaries compete. Gold on white fails the token rule and dilutes Maple Blue | Gold only on dark heroes and the public site; Maple Blue primary everywhere in signed-in tools |
| I-8 | **Content width and alignment vary by page**: centred 672 px column (Assignments, Report, More, Inbox), full width (Fees, Curriculum), 1,130 px (Home), 340 px (Q&A) | h1 left edge varies (section 5, P11) | Pages jump left and right as you navigate | `Screen width` presets: `narrow` 720 for reading/detail, `wide` 1200 for dashboards and tables, applied by page type, both left-aligned to the same content edge |
| I-9 | **Forms in three idioms**: compact cards (New assignment), page-wide dumps with dead gaps (teacher Classes and Library, school Fees), sheets (none in real) | `learn_live-teacher-1440-top.jpg` | Data entry looks unfinished exactly where staff work | Forms in a `Sheet` or a 640 px card; labels above fields; date and time pickers; actions right-aligned at the foot |
| I-10 | **Imagery in two registers**: stock or generated photo heroes on network, library, live and public pages, against icon-only plain shells, with placeholders (identical covers, blank avatars) | P15, P14 | Polished photos next to grey placeholders read as a template; a US campus misrepresents the market | One image policy: photos only on public pages and school profiles (the school's own); generated typographic covers; initials avatars; no decorative heroes on tools |

---

## 9. Defects

Platform tags: **D** = web desktop 1440, **P** = web phone 390, **PWA** = installed web app, **iOS**, **And** = Android. "Seen" means I or Agent 10 saw it in a screenshot; "not checked" means no evidence either way.

### VD-001 · P1 · The product is six visual languages, not one design system
- **Portal / route:** all portals. Learner `/`, `/learn/live`, `/network`, `/plans`; school `/admin/finance/fees` and `/admin/academics` vs other school pages.
- **Component:** `components/shell/AppShell.tsx` / `PortalScreen.tsx` vs `RefScale`/`LightFrame` frames, `features/network/*` frame, `features/school/kit/AdminKit.tsx` `AdminDesk`, `features/learner/plan/*` pricing shell.
- **Description:** see section 4 and I-1. Headers, navigation, page width, title size (20–56 px) and tab style change between pages of one portal.
- **Steps:** as a learner at 1440, click Home → Classes → Library → Network → "Choose a plan".
- **Expected:** one shell, header and navigation per portal; designed pages rendered inside it.
- **Actual:** four different frames in five clicks; on `/plans` even the logo lockup changes.
- **Evidence:** `EV/real/home-student-1440.jpg`, `learn_live-student-1440.jpg`, `network-student-1440.jpg`, `plans-student-1440.jpg`; `EV/sheets/real-school-desk-b.jpg`/`-c.jpg`.
- **Platforms:** seen D, P, And (`cross-platform/sheet-school.jpg`, `sheet-parent.jpg`), iOS (`sheet-learner-home.jpg` vs Library). PWA same as P.
- **Severity reasoning:** P1, because it is the first impression for every institutional buyer and multiplies every other inconsistency.
- **Root cause:** verified. Pages ported screenshot-by-screenshot keep their own frames (project memory: "only 123 of 455 used the shared lib").
- **Fix:** one `PortalShell` per role with `navFor(role)`; frames lose their sidebars and top bars; retire transform scaling (AX-008); School Network renders in the portal shell with a secondary in-page nav. Same RN components on all four platforms.
- **Acceptance test:** Playwright at 1440 and 390 for every working route per role: identical header/nav DOM signature within a portal; h1 font-size ∈ {28 (signed-in), 34/56 (public)}.

### VD-002 · P1 · Pricing page: a separate shell, cards off the edge, and 7 px text on phones
- **Route:** `/plans` (learner, teacher, school). **Component:** `features/learner/plan/*` (`PricingDesk`, `PricingPhone`).
- **Description:** W2. Old "Maple · Global Online School" lockup, its own sidebar, no trial strip, empty "We Accept", the third card flush to the viewport edge at 1440, and transform-scaled text at 7–8.3 px on a 390 phone (11 nodes under 10 px).
- **Evidence:** `EV/real/plans-student-1440.jpg`, `plans-student-390.jpg`, `plans-teacher-390.jpg`, `plans-institution-390.jpg`; metrics `minPx 7`, `p10 8.3`.
- **Platforms:** seen D, P. Not checked: iOS, And (RefScale likely shrinks there too, per AX-008), PWA.
- **Root cause:** verified (reference-scaled layout; own shell).
- **Fix / acceptance:** W2 spec; no text < 12 px at 320–1920; header identical to the portal's other pages. Cite LC-003 for the purchase flow.

### VD-003 · P1 · Invented and seeded figures styled as verified facts
- **Routes:** `/sign-in`, `/sign-up`, `/curriculums`, `/learn/library`, `/learn/schools`, `/network/schools/[slug]`, `/learn/live`.
- **Description:** section 6, H1–H6. Stat strips, an anonymous testimonial, a "Thousands of e-books" hero over 4 items, "Verified" badges with pass rates, tutor ratings. The design has no visual state for "unverified" or "self-reported".
- **Evidence:** `EV/real/sign-in-none-1440-top.jpg` (bottom-left stats, testimonial); `learn_library-student-1440.jpg` (hero vs "All Resources 4 items"); `learn_schools-student-1440.jpg` (card stats); `learn_live-student-1440.jpg` (tutor cards).
- **Platforms:** seen D, P; iOS and And (Agent 10's network and curriculums shots). Copy is platform-neutral.
- **Root cause:** verified (hard-coded copy; seeded sample data drawn without provenance).
- **Fix:** delete invented figures or feed them from real counts; give school figures a "Self-reported" or "Verified by Maple on <date>" label; hide tutor marketplace cards until bookable. Cite SP-006.
- **Acceptance:** every number on public pages and school cards matches the database or carries a provenance label.

### VD-004 · P2 · The marketing website footer sits under working tools, inconsistently
- **Routes:** 43 of 67 signed-in desktop views and 39 of 67 phone views (`EV/real-layout.jsonl`). **Component:** `components/shell/PageScroll.tsx` + `features/public/SiteFooter.tsx`.
- **Description:** newsletter signup, app-store badges, "Secure · Global" badges and about 30 links appear under the timetable, ledger and marking pages. The footer takes ≥ 40% of the page on 13 desktop and 24 phone views. It is missing on 24 desktop views: learner Home, every assignment detail and feedback page, all School Network pages, `/plans`, the message threads, and the Classes and Library pages of teachers, parents and staff. On phone it is about 1,050 px tall: the phone "More" page is 55% footer.
- **Evidence:** `EV/real/more-student-390.jpg`, `teach_grading-teacher-1440.jpg`, `learn_billing-student-390.jpg`.
- **Platforms:** seen D, P, PWA (Agent 10). Not on iOS/And (the footer is web-only by design).
- **Root cause:** verified (`PageScroll` appends the footer to every scroll page except an exclusion list).
- **Fix:** no website footer in signed-in shells; a single 40 px legal line (© · Privacy · Terms) at the end of the content. Keep the footer on public pages only. Cite RT-007 for its dead links.
- **Acceptance:** no "Stay in the Loop" text on any signed-in route.

### VD-005 · P2 · Form-dump pages for finance and teaching
- **Routes:** school `/fees`; teacher `/learn/live` and `/learn/library`; staff `/learn/library`.
- **Description:** W4 and W9. Label/value stacks instead of tables; 130–230 px dead gaps below single-line inputs; full-width (1,000–1,340 px) bars; dozens of full-width centred outline buttons used as a picker; `YYYY-MM-DD` text fields with past-date defaults.
- **Evidence:** `EV/real/fees-institution-1440.jpg`, `learn_live-teacher-1440-top.jpg`, `learn_library-teacher-1440.jpg`, `learn_library-teacher-390.jpg`.
- **Platforms:** seen D, P. Not checked iOS, And (same components).
- **Root cause:** probable. Multiline `TextInput`s with fixed heights render empty boxes, and the option lists are `Pressable` rows styled as outline buttons.
- **Fix:** W4/W9 specs (`Table`, `Sheet`, `Select`, date pickers).
- **Acceptance:** no input box taller than 48 px unless it is a description field; no list of more than 6 full-width buttons on any page.

### VD-006 · P2 · Imagery that is off-market, upscaled or placeholder
- **Routes:** `/curriculums`, all four School Network homes, `/network/schools/[slug]`, `/learn/live`, `/learn/library`, `/learn/schools`, `/sign-in`, `/sign-up`.
- **Description:** P14 and P15. One North American campus photo reused as a Ugandan school and as Maple's own hero; glossy uniformed-student and headset portraits; a 141 px image shown at 324–346 px; identical "EXAM TIPS" thumbnails; identical icon covers; blank testimonial avatars.
- **Evidence:** `EV/real/curriculums-none-1440.jpg`, `network_schools_greenhill-student-1440.jpg`, `network_learning-student-1440.jpg` (third post), `learn_live-student-1440.jpg`; `EV/real-metrics.jsonl` `imgs` (`up2x` 4.6–4.9).
- **Platforms:** seen D, P, iOS, And (`cross-platform/sheet-curriculums-ax001.jpg`, `sheet-parent.jpg`).
- **Root cause:** verified (shared assets `network-campus.jpg`, `curriculums-hero.jpg`; seeded post images at 141 px).
- **Fix:** an image policy (I-10); licensed, market-representative photography ≥ 2× display size; server-side image sizing for user uploads; generated typographic covers; no avatar circle without a photo or initials.
- **Acceptance:** no image displayed above 1.25× its natural width at DPR 2; no single photo used for more than one subject.

### VD-007 · P2 · Two type scales, 78 literal sizes, and content text under 12 px
- **Routes:** `/learn/schools`, `/learn/live`, `/plans`, `/sign-up`, `/admin/academics`, `/admin/finance/fees` (sizes below 10 px); every page for the scale split.
- **Description:** P7 and P8. h1 at 18 sizes; `TypeScale` (28) vs `theme.ts Type` (32); 1,275 literal sizes under 12 px in code; 13 nodes under 10 px on `/learn/schools`.
- **Evidence:** `EV/real-metrics.jsonl` (`minPx`, `under10`, `h1px`); grep counts in section 5.
- **Platforms:** seen D, P. iOS and And: font scale breaks layouts (XP-003); sizes are not checked there.
- **Root cause:** verified.
- **Fix:** I-4; delete `theme.ts Type` or alias it to `TypeScale`; ratchet the `fontSize` ceiling in `design-system.test.ts` down per release; minimum 12 px content, 11 px only for badges.
- **Acceptance:** `e2e/quality-limits.json` text-under-12 count = 0 for content on every working route.

### VD-008 · P2 · Sign-in and sign-up visual defects
- **Routes:** `/sign-in`, `/sign-up`. **Component:** `features/auth/SignInPanel.tsx`, `SignUpPanel.tsx`, `SignUpCard.tsx`.
- **Description:**
  - The second word of the headline ("Maple") is set in a navy close to the panel's navy and is nearly invisible.
  - Sign-up's stats strip is ghosted to near-invisibility and partly covered by the testimonial card.
  - Google, Apple and Microsoft are shown with a globe and a plain circle, not their marks (reads as fake).
  - Pink "Parent" tile and pink heart are off-palette.
  - The testimonial avatar is an empty grey circle.
  - FitScale shrinks text to 8.8 px.
- **Evidence:** `EV/real/sign-in-none-1440-top.jpg` (headline, y≈225), `sign-up-none-1440-top.jpg` (headline; bottom-left strip; provider row; role tiles).
- **Platforms:** seen D, P. Not checked: iOS, And (Agent 10's `sign-in-android.jpg` shows the same provider list).
- **Root cause:** verified visually; colour source probable (the headline accent uses a navy tint on the navy panel).
- **Fix:**
  - Headline accent in `Maple.goldSoft` or white.
  - Remove the stat strip and testimonial (VD-003).
  - Show only the sign-in methods that exist (SP-011), with the official provider marks per brand guidelines.
  - Role tiles neutral with blue selection.
  - Remove FitScale (AX-008).
- **Acceptance:** contrast of every headline word ≥ 4.5:1; axe colour-contrast 0.

### VD-009 · P2 · Clipping and truncation on working pages
- **Routes:**
  - `/learn/library`: the hero search field is cut by the hero's bottom edge, and the tag wraps as "Genera / l".
  - Public header overlap at 1440 (SP-014).
  - `/plans`: cards touch the edge.
  - School ledger phone: "UGX 5,942,6…".
  - Timetable: "Room / 1" orphan lines.
  - School Network post actions on phone (AX-010).
- **Evidence:** `EV/real/learn_library-student-1440.jpg`, `curriculums-none-1440.jpg` header, `admin_finance_ledger-institution-390.jpg`, `admin_timetable-institution-1440.jpg`.
- **Platforms:** seen D, P. Not checked: iOS, And.
- **Fix:** layout by flex wrap and `maxWidth`; `numberOfLines` on tags; KPI values auto-fit or abbreviate ("UGX 5.94M"); no absolutely-positioned search inside a fixed-height hero.
- **Acceptance:** Playwright clipped-text probe (scrollWidth > clientWidth on text nodes) = 0 at 390 and 1440.

### VD-010 · P2 · Duplicate component styles: tabs, KPI tiles, buttons, radii
- **Description:** P3–P6, I-5, I-6. Five tab styles; decorative KPI tints with 3+1 orphan wraps on phone; at least 10 button fills, including gold primaries on white; 14 card radii.
- **Evidence:** `EV/real/learn_schools-student-1440.jpg`, `home-student-390.jpg` (orphan "Coming up" tile), `admin_attendance-institution-1440.jpg`; code counts (shared `Tabs` used by 2 files, 41 hand-rolled).
- **Platforms:** seen D, P, iOS, And (`sheet-learner-home.jpg` shows the 3+1 KPI wrap on all three).
- **Fix:** `Tabs`, `KpiCard`, `Button` and `Radii` only; migrate per page; guard test fails on new hand-rolled tab styles.
- **Acceptance:** design-system test counts drop each release; KPI rows are 4 / 2 / 1 columns with no orphan.

### VD-011 · P2 · Placeholder, empty and error states are the product's weakest surfaces
- **Description:** I-3, P13. "Coming soon" on 112 routes under a footer three times its size; a bare red error; a blank staff More card; 404 in a void; "This page isn't part of your account" flashes (RT-005).
- **Evidence:** `EV/real/learn_billing-student-1440.jpg`, `learn_apply-student-1440.jpg`, `more-admin-390.jpg`, `not-a-real-page-none-1440.jpg`.
- **Platforms:** seen D, P; the shared error card is seen on iOS and And (`sheet-library-rt001.jpg`).
- **Fix:** W1, W6, W8 specs and I-3; one `EmptyState` / `ErrorState` / `NotFound` set.
- **Acceptance:** every state has a title, one sentence and a way back; no bare text states.

### VD-012 · P2 · An internal developer page is served to customers
- **Route:** `/design-system` (real build, any signed-in user). **Evidence:** `EV/real/design-system-student-1440.jpg`.
- **Platforms:** seen D, P. Native not checked (route exists in the same router).
- **Fix:** register the route only when `__DEV__` or the design data flag is on; return the 404 otherwise.
- **Acceptance:** `/design-system` on the real build returns the 404 page.

### VD-013 · P3 · Content width and title alignment change from page to page
- **Description:** I-8, P11. Centred 672 px columns, full-width pages and 340 px columns in one portal; the h1 left edge takes 16 different positions on signed-in desktop pages.
- **Evidence:** `EV/real-layout.jsonl` (`h1Left`); compare `learn_assignments-student-1440.jpg` with `fees-student-1440.jpg`.
- **Platforms:** D. P is unaffected (full width).
- **Fix:** `Screen` width presets by page type, left-aligned to one content edge.
- **Acceptance:** h1 left edge identical on all pages of a portal at 1440.

### VD-014 · P3 · Phone headers appear on some pages and not others
- **Description:** P20. 14 of 67 phone views show a logo bar with bell and avatar, and 53 of 67 start straight with the h1. On native the plain pages then draw under the status bar (XP-001).
- **Evidence:** `EV/real/home-student-390.jpg` vs `learn_live-student-390.jpg`; `cross-platform/sheet-safe-areas.jpg`.
- **Platforms:** seen P, PWA, iOS, And.
- **Fix:** one phone top bar per portal (logo or page title, bell, avatar) inside `SafeAreaView edges={['top']}`.
- **Acceptance:** every phone route shows the same top bar.

### VD-015 · P3 · The report card does not look like an official document
- **Route:** `/report/[id]`. **Evidence:** `EV/real/report_2-student-1440.jpg`.
- **Description:** a stack of web cards with no school name, crest, learner details block, term dates, signatures or print layout; class titles listed as subjects (PC-014).
- **Platforms:** seen D, P.
- **Fix:** a document layout:
  - letterhead with school logo, name and address;
  - learner block (name, class, term, dates);
  - a subjects table (Subject, CA /20, Exam /80, Total, Grade, Remark) in tabular figures;
  - an overall row; teacher and head remarks with names;
  - "Print / Download PDF".
- **Acceptance:** a printed A4 page with no app chrome.

### VD-016 · P3 · Raw data formatting in tools that handle money and marks
- **Description:** P22. "37.57/100", "balance UGX -4,000", ISO dates, `YYYY-MM-DD` inputs, "UGX 10,000,000,000" in designs.
- **Evidence:** `EV/real/fees-student-1440.jpg`, `register_1-teacher-1440.jpg`, `learn_assignments-student-1440.jpg`.
- **Platforms:** seen D, P, iOS, And (`sheet-learner-assignment1.jpg`).
- **Fix:** shared `formatMark` (one decimal, or an integer when whole), `formatMoney` (credit shown as "UGX 4,000 credit" in success colour), `formatDate` ("Mon 30 Nov"); native date pickers.
- **Acceptance:** no `-` money or ISO date strings rendered on any working route.

### VD-017 · P3 · Navigation labels and icons that don't match
- **Description:** P21. Teacher nav "Lessons" → page "Classes"; school "Curriculum" and "Academic year" share an icon, as do "Fees" and "Student ledger"; "More · Everything in Learner".
- **Evidence:** `EV/real/learn_live-teacher-1440-top.jpg`, `fees-institution-1440-top.jpg`, `more-student-1440.jpg`.
- **Platforms:** seen D, P.
- **Fix:** one label per destination; unique Lucide icons (`calendar-range` for Academic year, `book-open-check` for Student ledger); subtitle "Everything else".

---

## 10. What is genuinely good

- **No purple anywhere.** 0 elements in the 250–335° hue range across 152 real page views. The Maple Blue primary (`#2D4A6E`) fills the main button on 184 button instances; nothing competes with it except gold (VD-010).
- **One typeface.** Inter on 11,874 of 11,890 text nodes. The rest are 16 `-apple-system` nodes.
- **One icon family.** Lucide at a consistent stroke in every shell, sidebar and card. No emoji-as-icons in navigation.
- **One logo.** `MapleLogo` is correct in every header, sidebar and footer except `/plans`.
- **No horizontal scroll** at 390 on any of the 76 phone page views (`hScroll` false on all 152).
- **Some pages are genuinely clean:**
  - Learner Assignments list (`learn_assignments-student-1440.jpg`): clear status badges, generous row height, correct disabled and selected states.
  - Messages thread (`messages_1-teacher-1440.jpg`).
  - Parent Home: two KPIs, a child switcher, four balanced cards.
  - School Rosters: readable, and the invite form is in context.
- **The shared crash card** ("This page couldn't load", Try again / Go to Home) is a good error state on web, PWA, iOS and Android (`cross-platform/sheet-library-rt001.jpg`).
- **Disabled actions are greyed, not hidden or toasted**, for example "Publish assignment" before a title, and "Create invoices" (`new-assignment-teacher-1440.jpg`).
- **The school Fees & Finance frame** shows what an enterprise Maple console can look like: KPI row with progress, collection trend, payment-status donut, fee-structure table, instalment schedule, arrears table (`EV/accessibility-responsive/shots/admin_finance_fees-institution-1024-scaled.jpg`). Re-housed in the shell at readable sizes, it is the template for the rest of the school portal.
- **The public Curriculums page on desktop** is a well-composed editorial page (type scale, eyebrow rule, board cards). With honest content and a local photo it would be a credible marketing page.
- **iOS, Android and the PWA render the plain-shell pages faithfully** to web phone (`sheet-learner-home.jpg`, `sheet-teacher.jpg`). The token base travels well; the problems are in layout, not in the tokens.

---

## 11. Suspected but not confirmed

- **Photographs may be AI-generated.** The glossy uniformed-student portraits (`network-hero-learners.jpg`, `network-hero-teacher.jpg`, `library-hero.jpg`, `paywall-student.png`) have the even lighting and idealised faces typical of generated stock. I can't confirm provenance or licence from the files; flag for a licence check before launch.
- **The `/learn/live` tutor portraits** may be generated; same caveat.
- **Native rendering of the scaled frames** (`/plans`, `/learn/schools`) at iPhone SE width is likely as small as web phone (RefScale is an RN transform). Not captured natively in this pass.
- **Dark mode:** the app forces light on iOS dark mode (`sheet-ios-text-and-dark.jpg`). Whether that is intended for launch is a product decision.
