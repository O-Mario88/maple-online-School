# 05 · Visual design and enterprise presentation (consolidated)

**Sources:**
- [`specialist/05-visual-design.md`](specialist/05-visual-design.md) (Agent 11, VD-001–017);
- [`specialist/09-design-system-architecture.md`](specialist/09-design-system-architecture.md) §2 (the code behind the look);
- [`specialist/08-cross-platform.md`](specialist/08-cross-platform.md) (native and installed-web-app screenshots);
- `approvals/11`;
- my own captures in `evidence/principal-verification/vd001-*.jpg`.

## 1. Scores

| Measure | Desktop | Phone | Source |
|---|---|---|---|
| Mean route design score (66 scored rows covering the 76 working routes) | **58.9** | **56.6** | VD §3, recomputed by the lead, 0 mismatches |
| Hierarchy (H) | 58.0 | 54.9 | |
| Consistency (C) | 59.7 | 59.0 | |
| Typography (T) | 65.6 | 61.8 | strongest: Inter and the 32 px title on the plain shell |
| Colour, icons, imagery (V) | 61.5 | 60.3 | |
| **Enterprise credibility (E)** | **49.8** | **47.1** | weakest on every portal |
| Pages at 80 or above | 0 | 0 | best: learner Home 73/68, learner Assignments 73/70 |

My dimension scores (method in `01` §2):

| Dimension | Score |
|---|---|
| Visual design and enterprise presentation | **57.7** |
| Visual design alone (H, C, T, V) | 60.1 |
| Enterprise presentation (E) | 48.4 |
| Design-system consistency | **36.3** (visual consistency 59.4, code adoption of tokens and components 13.4 %) |

**How far I trust Agent 11's numbers.** The rubric was fixed before scoring, every route score is the mean of its sub-scores, and the lead re-computed them. I re-captured four learner frames, `/plans` and `/design-system`; all match the descriptions. Two cautions:

1. **The scorecard has 66 rows for 76 routes.** Some roles are grouped, for example one `/plans` row for three roles.
2. **One row stands for 112 routes.** The "Coming soon" page scores 58/58 as a tidy card. That is fair as *design*, but it describes a dead end that 32 of 71 in-app destinations lead to.

So the design mean flatters the product as a customer meets it. My route scorecard (`03`) caps placeholders at 10 overall.

## 2. What a customer sees

1. **Six visual languages in one product** (VD-001, re-checked):
   1. learner top-bar shell;
   2. sidebar shell (teacher, parent, school, staff);
   3. transform-scaled reference frames (Live, Library, Schools);
   4. the School Network navy rail, a different app with its own search and avatar menu;
   5. school-admin frames with their own 18-item menus (Fees & Finance, Academics);
   6. the pricing shell with the old "Maple · Global Online School" lockup.

   A learner crosses four of them in five clicks. On top sit two editorial accents: the Messages navy hero with gold rule, and Curriculums.
2. **"Coming soon" is the most common surface.** 112 routes, each under a marketing footer three times its size (VD-011, VD-004).
3. **A marketing footer under working tools.** It appears on 43 of 67 signed-in desktop views and is ≥ 40 % of the page on 13 desktop and 24 phone views. It is absent on 24 views, so even its presence is inconsistent.
4. **Form dumps where money and teaching happen.** The school's `/fees` is a label/value stack with about 40 full-width outline buttons used as a picker. The teacher's Classes and Library pages have 130–230 px dead gaps under single-line fields (VD-005).
5. **Invented figures styled as fact** (VD-003, merged into SP-006):
   - "50,000+ learners · 500+ schools · 10,000+ resources" against 16, 8 and 4;
   - an anonymous testimonial with a blank avatar;
   - "Thousands of e-books" above "All Resources · 4 items";
   - "Verified" schools with pass rates nobody verified;
   - tutor ratings on a marketplace you can't buy from.
6. **Off-market and placeholder imagery** (VD-006). One North American Georgian-college photo is Maple's own Curriculums hero, Greenhill Academy's cover and the parent and school network heroes. A 141 px image is shown 4.6× upscaled. Every library cover is the same book icon.
7. **Tiny text from scaled canvases** (VD-002, VD-007, AX-008): 7 px on `/plans` phone, 8.4 px on `/learn/schools`, 6 px in the school frames at 1024. 62 nodes under 12 px on `/learn/live` phone.
8. **Unprofessional details:**
   - "Maple" navy on navy on sign-in;
   - a globe and a circle instead of the Google and Apple marks;
   - a pink "Parent" tile;
   - a broken "Genera/l" tag;
   - a clipped hero search;
   - "UGX 5,942,6…";
   - raw "37.57/100" and "UGX -4,000";
   - ISO dates;
   - a report card that doesn't look official;
   - an internal design-system page served to learners (VD-008, VD-009, VD-012, VD-015, VD-016).

## 3. Portals

| Portal | Desktop / phone | Verdict |
|---|---|---|
| Parent | 61.2 / 60.4 | The most consistent, because it is the smallest. It breaks only on the School Network (navy frame, hard-coded "Messages 3" tab) |
| Teacher | 60.7 / 59.1 | A coherent sidebar shell. Classes and Library are form dumps; Messages uses an editorial style found nowhere else; the real Home lost the design's action queue |
| Learner | 59.4 / 57.0 | Three products in one portal, plus a fourth (pricing) |
| School | 58.2 / 55.5 | One convincing finance console (the template for the portal), inside three different menus. `/fees` is the weakest finance screen in the product |
| Public | 54.0 / 50.2 | A strong editorial Curriculums page on desktop, which collapses on phones (AX-001). Sign-in shows fake methods and figures; there is no home page |
| Staff | 53.8 / 48.5 | A shell with nothing in it: "Platform Command Centre", 80 % blank |

Native and installed web app (Agent 10's screenshots, reviewed by Agent 11):
- The plain-shell pages render faithfully on iOS, Android and the installed web app.
- The problems are layout, not tokens: content under the status bar (XP-001), large text breaking layouts (XP-003), tab sets swapping (RT-012).

## 4. What is genuinely good

- No purple anywhere (0 elements on 152 page views); the Maple Blue primary is consistent.
- One typeface (Inter, 99.9 % of text nodes), one icon family (Lucide), one logo (except `/plans`).
- No horizontal scroll at 390 on any working page.
- Some clean pages: learner Assignments, the Messages thread, parent Home, school Rosters.
- A good crash card ("This page couldn't load" with Try again / Go to Home).
- Disabled actions are greyed out, not hidden.
- The school Fees & Finance frame shows what an enterprise Maple console can look like. Re-housed in the shell at readable sizes, it is the template for the school portal.

## 5. Defects (final severities)

| ID | Sev | Defect | Root cause |
|---|---|---|---|
| VD-001 | P1 | Six visual languages, not one design system | RC-3, RC-6, RC-7 |
| VD-002 (+V11-001) | P1 | Pricing page: separate shell, cards off the edge, 7 px text on phones | RC-3, RC-7 |
| VD-003 → SP-006 | P1 | Invented and seeded figures styled as verified facts | RC-2 |
| VD-004 | P2 | Marketing footer under working tools, inconsistently | RC-3 |
| VD-005 | P2 | Form-dump pages for finance and teaching | RC-6 |
| VD-006 | P2 | Off-market, upscaled or placeholder imagery | local |
| VD-007 | P2 | Two type scales, 78 literal sizes, content under 12 px | RC-7 |
| VD-008 | P2 | Sign-in and sign-up visual defects | RC-2 |
| VD-009 | P2 | Clipping and truncation | RC-7, RC-8 |
| VD-010 | P2 | Duplicate tabs, KPI tiles, buttons, radii | RC-6 |
| VD-011 | P2 | Weak placeholder, empty and error states | RC-1 |
| VD-012 | P2 | Internal developer page served to customers (re-tested) | RC-1 |
| VD-013 | P3 | Content width and title alignment change per page | RC-3 |
| VD-014 | P3 | Phone headers on some pages, not others | RC-3 |
| VD-015 | P3 | Report card isn't an official document | local |
| VD-016 | P3 | Raw data formatting for money, marks and dates | RC-11 |
| VD-017 | P3 | Navigation labels and icons that don't match | RC-3 |

Full entries: `09c-register-experience-architecture.md`. The proposed system that fixes these is in `10`; the page redesigns are in `13`.
