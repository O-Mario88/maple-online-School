# 07 · Accessibility and responsive layout on the web (Audit Agent 9)

Benchmark: **WCAG 2.2 AA**. Build audited: the **real build** `http://localhost:8098` on the design API, branch
`app-mock-screens` (HEAD `33cd6fb` plus uncommitted work), 2026-11-08. I made **no writes**: no forms were submitted,
and the only control I pressed that claims an action was "Send Inquiry", which is toast-only (LC-001). I logged its
network traffic: 0 non-GET requests. "AUDIT TEST" records in screenshots are residue from earlier agents.

Evidence folder: `evidence/accessibility-responsive/` (`EV/` below).
`EV/raw/` holds the raw JSON, `EV/shots/` the screenshots (JPEG) and `EV/scripts/` the scripts that produced them.

---

## 1. Coverage

### 1.1 What was covered

| Check | Pages × widths | Method |
|---|---|---|
| axe-core 4.10.3 (tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`) | **85 page/role pairs × 2 widths = 170 runs** (1440×900 desktop; 390×844 phone with `isMobile` and touch) | `EV/scripts/sweep.mjs` → `EV/raw/sweep-{desktop,mobile}.jsonl`, aggregated in `EV/raw/summary.json` |
| Responsive, first pass (overflow, truncation, rendered text size) | 85 × 6 widths: 320, 375, 768 (touch) and 1024, 1440, 1920 | same sweep |
| Responsive, refined pass (only what is actually visible: overlap, cover, cut-off) | **85 × 7 widths** (320, 375, 390, 768, 1024, 1440, 1920) **× 3 scroll positions** = 1,785 probes | `EV/scripts/resp.mjs` → `EV/raw/resp-*.jsonl` |
| Keyboard Tab walk | **85 pages at 1440: 7,288 Tab stops** (up to 220 per page) | sweep (`keyboard`) |
| Focus-ring contrast against the surface around the control | 16 pages, 1,745 stops | `manual4.mjs` |
| Screen-reader semantics (accessibility tree: headings, landmarks, names, states, live regions, inputs) | 85 pages × 2 widths | sweep (`sem`) |
| Manual keyboard and screen-reader checks: menus, dialogs, tabs, toast, forbidden page, crash screen, 404 | Learner header **More** menu and profile menu, **/learn/schools** tabs, "How it works" sheet, school sidebar menu, `/teach/grading` as STUDENT, phone Library crash, 404 | `manual1.mjs`, `manual3.mjs` |
| Zoom 125–200 % (on 1440 and 1920 screens), 400 % reflow (320×256), WCAG 1.4.12 text spacing, forced colours | 13 pages, all roles | `manual2.mjs` → `EV/raw/manual2-zoom-reflow-spacing.json` |
| Touch targets (2.5.8) | 85 phone pages, **3,139 controls**, raw size plus a hit-test of the effective area | sweep (`touch`) |
| Reduced motion | `/curriculums` "How it works", global CSS, `document.getAnimations()` | `manual1.mjs` |
| Palette contrast | 41 token pairs from `constants/maple.ts` | `EV/raw/palette-contrast.md` |

**Pages (85 page/role pairs)**
- **Public, signed out (7):** `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/activate`, `/curriculums`, 404 (`/not-a-real-page`).
- **STUDENT (22):** `/`, `/curriculum`, `/fees`, `/inbox`, `/learn/assignments`, `/learn/assignments/1`, `/learn/assignments/1/feedback`, `/learn/library` (the phone crash, RT-001), `/learn/library/our-environment`, `/learn/live`, `/learn/schools`, `/more`, `/network`, `/network/learning`, `/network/schools/greenhill`, `/plans`, `/report/2`.
  - Error states: `/learn/apply`, `/network/questions/1`.
  - One "Coming soon" page: `/checkout`.
  - Not found: `/learn/assignments/999999`.
  - Forbidden page: `/teach/grading`.
- **TEACHER (18), PARENT (13), INSTITUTION (20), ADMIN (5):** every real-content route in `evidence/route-crawl/crawl.json` for that role, including `/messages/1`, `/marks/1`, `/register/1`, `/learners/1`, `/teach/grading/1`, `/report/1`, `/new-assignment`, `/network/teaching`, `/network/school` and all nine `/admin/*` real pages.

### 1.2 What I could not cover

| Not covered | Why |
|---|---|
| A real screen reader (VoiceOver, NVDA, TalkBack) | Not available to the harness. I used the browser accessibility tree and DOM ARIA. Announcement behaviour (live regions) is inferred from the DOM timing, which I measured. |
| iOS, Android, installed web app (PWA) | Agent 10's lane. Each defect says whether its fix carries to native. |
| Error messages after **submitting** sign-in, sign-up or reset | Forbidden (no form submission). Code-read only (AX-020). |
| ACCOUNTANT role; the 112 "Coming soon" routes (one sampled) | Out of scope / identical component. |
| 1.2.x media, 1.4.13 hover content, 2.5.1/2.5.7 gestures, 3.2.4/3.2.6, 3.3.3/3.3.4/3.3.7 | Not exercised; marked "not tested" in section 9. |
| School Network breakage at 960–1100 px for roles other than STUDENT | Confirmed visually for the learner only. Same frame component, so likely shared. |

---

## 2. axe summary by rule (170 runs)

**Totals: critical 3 rules / 185 nodes; serious 6 rules / 95 nodes; moderate and minor 0.** axe also left
783 colour-contrast nodes "incomplete": text on images, gradients and translucent overlays. Those need a human
check and are partly covered in section 6.

| Rule (WCAG) | Impact | Nodes | Page loads | Example | Root component |
|---|---|---|---|---|---|
| `aria-required-attr` (4.1.2) | critical | 135 | 16 | `<div role="radio" aria-label="Learner: Student account">` with no `aria-checked`. `role=checkbox` "Select row 1" on `/admin/finance/fees` | **React Native Web 0.21 ignores `accessibilityState`** (AX-002). Sign-up role cards, `DesignForm` chips, fee-table row checkboxes |
| `color-contrast` (1.4.3) | serious | 73 | 57 | `#617089` on `#E2E9F2` = 4.10:1, the signed-in email under the sidebar (49 loads) | `components/shell/Sidebar.tsx` `accountEmail` (AX-012) |
| `aria-required-children` (1.3.1) | critical | 30 | 27 | `role="menubar"` holding `role=link` (public header); `role="tablist"` holding `role=button` "More pages"; `role="menu"` holding links (School Network rail) | Misused roles in the navigation (AX-005): `HomeNav`, `LearnerChrome.TopTabs`, network rails |
| `aria-required-parent` (1.3.1) | critical | 20 | 3 | `role="tab"` with no tablist parent (`/learn/library` shelf filters ×14, `/learn/schools`) | hand-built tabs (AX-006) |
| `aria-prohibited-attr` (4.1.2) | serious | 12 | 2 | `<div aria-label="Greenhill Academy campus photo not added yet">` with no role | `/learn/schools` card placeholder (AX-023) |
| `target-size` (2.5.8) | serious | 4 | 2 | Public header "Search" `<button>` 19×19 px; a header link partly covered (38×20) | `features/public/HomeNav.tsx` (AX-022; overlap is SP-014) |
| `aria-progressbar-name` (1.1.1) | serious | 2 | 2 | `/admin/onboarding` step bar | onboarding view (AX-023) |
| `nested-interactive` (4.1.2) | serious | 2 | 2 | the same progress bar contains focusable steps | onboarding view (AX-023) |
| `scrollable-region-focusable` (2.1.1) | serious | 2 | 2 | phone `/messages/1` thread scroll box can't be reached by keyboard | Messages thread (AX-023) |

Automated checks pass where Maple's own guard work shows: 0 images without `alt`, 0 heading-level skips, `lang="en"`
everywhere. Most of the defects below are **not** visible to axe (titles, landmarks, state, focus contrast on dark
surfaces, zoom, reflow, live regions, label-in-name).

---

## 3. Responsive matrix

Each row counts **distinct pages that failed** at that width in the refined pass, after removing false positives (listed under the table).

| Width | Pages failing | What fails (defect) |
|---|---|---|
| **320** | **8** | `/curriculums` whole body one letter per line on a fresh load (**AX-001**). School Network post actions cut off, "Save" 73–81 px past the edge, on `/network` (learner, parent), `/network/teaching`, `/network/school`, `/network/schools/greenhill` (**AX-010**). `/plans` text drawn at 5.7–10 px for learner, teacher and school (**AX-008**) |
| 375 | 5 | `/curriculums` collapse (AX-001; also at 360). "Save" cut by 18–26 px on 4 network pages (AX-010). `/plans` at 375 not measured |
| 390 | 9 | `/curriculums` collapse (AX-001; it is in Agent 1's own crawl screenshot `route-crawl/curriculums-none-390.jpg`, unreported). "Save" cut by 3–11 px on 5 network pages. `/plans` text 7–10 px ×3 |
| 768 | 0 | — |
| **1024** | **14** | Public header overlaps on `/curriculums` and the 404: "Live Classes" under Search, "Curriculums" under Language, "For Schools" under Sign in, "For Teachers" under Get started. This is SP-014 extended below 1280. School Network home and school profile broken (**AX-009**). Scaled frames render text at p10 7.3–9.8 px, min 6 px, on `/sign-in`, `/sign-up`, `/learn/schools`, `/learn/library`, `/learn/live`, `/plans` ×3, `/admin/academics`, `/admin/finance/fees` (**AX-008**) |
| 1440 | 2 | Public header overlap on `/curriculums` and the 404 (SP-014, already reported: "About" under Language, "Pricing" under Search) |
| 1920 | 0 | — |

**Not counted:**
- **STUDENT `/teach/grading`:** 31–93 "covered" hits at every width are the "This page isn't part of your account" cover lying over the hidden page (RT-006; keyboard effect in AX-015).
- **`/sign-up` "Terms of Service" / "Privacy Policy":** the wrapped inline link's bounding box overlaps the other link. A word-by-word hit test (`manual6.mjs`) shows both links work; only the word "and" belongs to the Privacy link's hit area. Not a defect.
- **Controls briefly under the phone trial strip or the parent tab bar at mid-scroll:** they scroll clear at the bottom, so no control is unreachable.

**400 % reflow (320×256), 13 pages:** no horizontal scrolling, no content clipped by the viewport, no fixed bars eating
the short viewport (`EV/raw/manual2-zoom-reflow-spacing.json`). Phone layouts reflow well. The failures are the
specific components above.

**Worst-case screenshots**
- `EV/shots/curriculums-fresh-320.jpg`, `route-crawl/curriculums-none-390.jpg` (AX-001)
- `EV/shots/network-student-1024.jpg`, `_network-student-960-fresh.jpg`, `network_schools_greenhill-student-1024.jpg`, `_network_schools_greenhill-student-1100-fresh.jpg` (AX-009)
- `EV/shots/r-network_teaching-teacher-320.jpg` (AX-010)
- `EV/shots/plans-student-320.jpg`, `learn_schools-student-1024-scaled.jpg`, `admin_finance_fees-institution-1024-scaled.jpg`, `sign-in-1366x768.jpg` (AX-008)
- `EV/shots/curriculums-header-1024.jpg` (SP-014 at 1024)

---

## 4. Keyboard findings

| Check | Result | Evidence |
|---|---|---|
| Keyboard traps | **None.** 0 of 85 pages stuck. Dialogs trap focus on purpose and release it with Escape | sweep `keyboard`; `manual1.json` |
| Focus indicator present | **Every one of 7,288 stops changes appearance.** Global `:focus-visible` 2 px `#2D4A6E` ring; Pressables add the same ring inline | `global.css:15–21`, `components/ui/controls.tsx` `focusRing` |
| Focus indicator contrast | **Fails on dark and blue surfaces.** 66 of 1,745 sampled stops are under 3:1: 1.0:1 on the blue hero ("Continue Learning", learner home), 1.28:1 on `#223A58` (`/curriculums` hero), **1.79:1 on the navy School Network rail** (every role) | AX-007; `EV/shots/focusring-*.jpg` |
| Skip link | **None on any page** (0/85). First stop is the logo, then 5–13 menu items before page content | AX-004 |
| Focus order | Logical on the pages sampled (header → menu → page → footer), **except** on pages behind a cover: STUDENT `/teach/grading` puts 29 of its first 40 stops behind "This page isn't part of your account" | AX-015 |
| Focus obscured (2.4.11) | 62 stops on `/teach/grading` (cover); "About" under Language on `/curriculums` and the 404 (SP-014) | sweep |
| Links: Enter | Fails (LC-004, already reported; root cause RT-011). 1,733 `role=link` without `href` on 85 desktop pages, 4 real links | `summary.json` `sem_desktop` |
| Tabs: arrow keys, Space | **Fail.** `/learn/schools`: ArrowRight ×2 and Space change nothing; every tab is its own Tab stop. 84 of 85 files that build `role="tab"` have no key handling; only the shared `Tabs` (used in 11 files) has arrows | AX-006; `manual3.json` |
| Menus (More, profile, school sidebar) | Open with Enter. Focus moves inside and is trapped. **Escape closes and focus returns to the opener (pass).** But arrow keys do nothing in any `role=menu`, the opener exposes no `aria-expanded`, and the dialog has no name | AX-016, AX-005 |
| Dialog (`Sheet`, "How it works") | Focus moves in, is trapped, Escape closes, focus returns to "Watch how it works" (pass). Dialog unnamed | AX-016 |
| Long pages | `/network`, `/admin/finance/fees` and `/admin/timetable` need more than 220 Tab presses to cross (every post action, every table cell control). No skip link or landmarks to jump | AX-004 |

## 5. Screen-reader semantics findings

| Check | Desktop (85) | Phone (85) | Defect |
|---|---|---|---|
| Page title changes per route (2.4.2) | **0**: all 170 loads, and in-app navigation, read "Maple Online School" | same | AX-003 |
| `lang` | `en` everywhere (pass) | — | — |
| One h1 | 77 pass, **8 missing**, 0 multiple | 73 pass, **12 missing** | RT-017 plus AX-019 |
| Heading order | 0 skipped levels | 0 | pass |
| `main` landmark | **0/85** | 0/85 | AX-004 |
| `navigation` landmark | **0/85** | 0/85 | AX-004 |
| `banner` | 2/85 (public header only) | 1/85 | AX-004 |
| Tabs exposing `aria-selected` | **0 of 270** | **0 of 490** | AX-002 |
| Radios, checkboxes, switches exposing `aria-checked` | **0 of 74** (except native `<input type=checkbox>`) | 0 of 63 | AX-002 |
| `aria-expanded` on any control | **0** | 0 | AX-002, AX-016 |
| Current page in menus (`aria-current` / selected) | 0 | 0 | AX-002, AX-005 |
| Visible label in accessible name (2.5.3) | **37 mismatches on 16 sampled pages** (refined check) | — | AX-014 |
| Icon-only buttons named | Pass: axe `button-name` 0; IconButton requires `label` | pass | — |
| Images | 0 `<img>` without `alt`; decorative images marked | pass | — |
| Live regions present at load | 2 of 85 pages | 4 of 85 | AX-011 |
| Toast announced | Live region is **created together with the message** (0 regions before; `newRegion: true`) | — | AX-011 |
| Content behind covers hidden from the tree | **No.** Hidden page stays in the tree and the Tab order | — | AX-015 |
| Search inputs | `role="search"` placed on the `<input>` itself (`/network*`, `/messages`), so it is not announced as an edit field | — | AX-020 |

## 6. Contrast

**In use (axe, measured):**

| Pair | Ratio | Needs | Where |
|---|---|---|---|
| `#617089` secondary on `#E2E9F2` blueSelected | **4.10:1** | 4.5 | Sidebar account email (49 loads); `/learners/1` labels; theme `sidebarMuted` on `sidebarElement` (also hover rows) |
| `#617089` on `#FBF1DC` goldTint | **4.47:1** | 4.5 | Message time in the open conversation row (`/messages`, 3 roles) |
| `#FFFFFF` on `#D97706` warning | **3.18:1** | 4.5 | "Most Popular" badge, `/plans` (all roles, both widths) |
| `#DC3545` error on `#FDECEE` errorSoft | **3.96:1** | 4.5 | "Needs you now", danger `Badge` tone (`primitives.tsx` `badgeColors` → `t.danger` = `Maple.error`) |
| `#DC3545` on `#EEF2F7` blueSoft | **4.02:1** | 4.5 | `/learn/apply` error |
| `#98A2B3` faint on white | **2.58:1** | 4.5 | **All sign-up placeholders**, including the only date-format hint "DD / MM / YYYY" (`SignUpCard.tsx:170–211`, `placeholderTextColor={Maple.faint}`). axe does not check placeholders |
| Focus ring `#2D4A6E` on `#2D4A6E` / `#223A58` / `#101E45` | **1.0 / 1.28 / 1.79:1** | 3 | Blue hero buttons, curriculums hero, School Network rail (AX-007) |
| Input border `#CBD5E1` on white | **1.48:1** | 3 | `Field`, `SearchField` (`#E2E8F0`, 1.23:1), Sheet outline buttons `#B8C6D8` (1.73:1) (AX-013) |

**Palette pairs that fail if used for text** (`EV/raw/palette-contrast.md`):
- `secondary` on `blueSoft` 4.46:1, on `blueSelected` 4.10:1
- `muted` on `disabledSurface` 4.23:1
- `success #159947` on white 3.70:1, on `successSoft` 3.31:1
- `warning #D97706` on white 3.19:1, on `warningSoft` 2.90:1
- `error` on `errorSoft` 3.97:1
- `gold` on white 2.68:1

The `*Text` variants (`successText`, `warningText`, `errorText`) all pass. **The comment in `constants/theme.ts:12`
("Text on every background meets WCAG AA") is untrue for `textMuted` on `backgroundSelected`.**

## 7. Zoom, reflow and text spacing

**Zoom (1.4.4).** On-screen median text size relative to 100 % zoom (`manual2-zoom-reflow-spacing.json`):

| Page | 1440 screen: 125 / 150 / 200 % | 1920 screen: 125 / 150 / 200 % |
|---|---|---|
| `/sign-in` (FitScale) | 1.01 / **1.00** / 1.97 (phone layout from 175 %) | **1.00 / 1.00 / 0.99**: zoom does nothing |
| `/learn/schools` (LightFrame) | 1.05 / **1.08** / 1.95 | 1.30 / 1.43 / **1.54** |
| `/admin/finance/fees` (designed frame) | **0.99 / 0.99** / 2.05 | 1.30 / 1.39 / **1.39** |
| `/learn/assignments`, teacher, parent and school homes, `/admin/rosters`, `/messages` | 1.25 / 1.50 / 1.86–2.00 | 1.25 / 1.50 / 2.00 (pass) |

**Text spacing (1.4.12)** with the standard overrides:
- `/admin/finance/fees`: truncated labels **17 → 44** (filter pickers "Term 3 2026", "All Grades").
- Learner top menu: "Assignments" truncates.
- `/learn/schools`: sort label and school names truncate.
- No overlaps were added (AX-018).

**Forced colours:** the selected tab, the selected sign-up role card and the custom "Create Account" button's edge disappear (AX-021). Screenshots: `EV/shots/forced-colors-*.jpg`.

## 8. Touch targets, motion, forms

**Touch (2.5.8)**
- Phone controls: 3,139. 1,313 are under 24 px raw, but `global.css:47–73` adds an invisible `::after` hit layer (24 px with a mouse, 44 px on touch).
- My hit-test confirms only **2** controls are still under 24 px effective: "See All" on `/learn/live` (51×14) and the "Publish now" switch track (TC-021).
- axe flags the public header search icon (19×19) at 1440.
- 2,275 are under 44 px raw (AAA, not required).
- **Pass, with 3 exceptions (AX-022).**

**Motion**
- Global CSS cuts animation and transition durations under `prefers-reduced-motion` (pass).
- No running CSS animations on `/curriculums` (0).
- The "How it works" walkthrough **auto-advances even with reduced motion** (Step 1 → 2 → 3 in 13 s). It has a Pause button, so 2.2.2 passes (AX-017).

**Forms**
- Autocomplete is right on sign-in and sign-up email, password and name fields.
- Date of birth: `autocomplete="on"` (should be `bday`).
- **0 fields** carry `required`/`aria-required`, `aria-invalid` or `aria-describedby` across all 85 pages.
- Sign-up errors are one text line, not linked to a field, and inserted together with their live region (AX-020, AX-011).

---

## 9. WCAG 2.2 A/AA success criteria

**Fail 19 · Pass 13 · Not tested 23** (55 criteria; 4.1.1 is obsolete in 2.2).

| SC | Result | Evidence |
|---|---|---|
| 1.1.1 Non-text content | **Fail** (minor) | Unnamed onboarding progress bar; campus-placeholder `aria-label` on a role-less div is dropped (AX-023) |
| 1.2.1–1.2.5 Media | Not tested | No media in the audited real pages |
| 1.3.1 Info and relationships | **Fail** | No landmarks (AX-004); roles without required parents/children (AX-005/006); states missing (AX-002); content behind covers in the tree (AX-015) |
| 1.3.2 Meaningful sequence | Pass (sampled) | Tab and DOM order follow the visual order on sampled pages |
| 1.3.3 Sensory characteristics | Not tested | — |
| 1.3.4 Orientation | Pass | 768×1024 and 1024×768 both render |
| 1.3.5 Identify input purpose | **Fail** (one field) | Sign-up date of birth `autocomplete="on"` (AX-020) |
| 1.4.1 Use of colour | Not tested | — |
| 1.4.2 Audio control | Not tested | No audio |
| 1.4.3 Contrast (minimum) | **Fail** | 73 axe nodes; placeholders 2.58:1 (AX-012) |
| 1.4.4 Resize text | **Fail** | FitScale / RefScale frames cancel zoom (AX-008) |
| 1.4.5 Images of text | Not tested | — |
| 1.4.10 Reflow | **Fail** | `/curriculums` on phones (AX-001); network "Save" cut at 320 (AX-010). 400 % sample otherwise passes |
| 1.4.11 Non-text contrast | **Fail** | Focus ring on dark surfaces (AX-007); input borders 1.48:1 (AX-013) |
| 1.4.12 Text spacing | **Fail** | Labels lost to ellipsis (AX-018) |
| 1.4.13 Content on hover or focus | Not tested | — |
| 2.1.1 Keyboard | **Fail** | Links ignore Enter (LC-004); tabs ignore arrows and Space (AX-006); phone thread scroll box (AX-023) |
| 2.1.2 No keyboard trap | Pass | 0/85 stuck; dialogs release with Escape |
| 2.1.4 Character key shortcuts | Pass | The "/" shortcut exists only on the `/design-system` gallery |
| 2.2.1 Timing adjustable | Not tested | — |
| 2.2.2 Pause, stop, hide | Pass | "How it works" has Pause |
| 2.3.1 Three flashes | Not tested | — |
| 2.4.1 Bypass blocks | **Fail** | No skip link, no landmarks (AX-004) |
| 2.4.2 Page titled | **Fail** | 170/170 "Maple Online School" (AX-003) |
| 2.4.3 Focus order | **Fail** | Focus enters the covered page (AX-015) |
| 2.4.4 Link purpose (in context) | Pass | Names present and descriptive |
| 2.4.5 Multiple ways | Not tested | — |
| 2.4.6 Headings and labels | Pass | Headings and labels descriptive |
| 2.4.7 Focus visible | **Fail** | 1.0:1 ring on blue hero buttons (AX-007) |
| 2.4.11 Focus not obscured (minimum) | **Fail** | Covered page (AX-015); "About" under Language (SP-014) |
| 2.5.1 Pointer gestures | Not tested | — |
| 2.5.2 Pointer cancellation | Not tested | — |
| 2.5.3 Label in name | **Fail** | 37 on 16 pages (AX-014) |
| 2.5.4 Motion actuation | Not tested | — |
| 2.5.7 Dragging movements | Not tested | — |
| 2.5.8 Target size (minimum) | **Fail** (3 controls) | AX-022; otherwise the `::after` layer passes |
| 3.1.1 Language of page | Pass | `lang="en"` |
| 3.1.2 Language of parts | Not tested | — |
| 3.2.1 On focus | Pass (sampled) | No context change on focus |
| 3.2.2 On input | Pass (sampled) | — |
| 3.2.3 Consistent navigation | **Fail** (cited) | RT-012 (phone tab bar changes within a portal), SC-009 |
| 3.2.4 Consistent identification | Not tested | — |
| 3.2.6 Consistent help | Not tested | — |
| 3.3.1 Error identification | Pass (code-read only) | Errors described in text; not executed |
| 3.3.2 Labels or instructions | Pass | Visible labels; format hint is a low-contrast placeholder (AX-012) |
| 3.3.3 Error suggestion | Not tested | — |
| 3.3.4 Error prevention (legal, financial) | Not tested | Payments are other agents' lane |
| 3.3.7 Redundant entry | Not tested | — |
| 3.3.8 Accessible authentication | Pass | Password managers supported (`current-password`) |
| 4.1.2 Name, role, value | **Fail** | AX-002, AX-005, AX-016, AX-020 |
| 4.1.3 Status messages | **Fail** | AX-011 |

---

## 10. Defects

Platform tags:
- **Seen**: where I observed it.
- **Not checked**: iOS and Android (Agent 10), and the PWA unless stated.
- **Native fix?**: whether the recommended fix also works in the iOS and Android apps.

**Shared-component root causes** (one fix covers many pages) are marked **[SHARED]**.

### AX-001 · P1 · The public Curriculums page collapses to one letter per line on every phone (fresh load)
- **Portal / route:** public `/curriculums`, the only public marketing page with real content in this build (RT-002 / SP-001).
- **Component:** `mobile/src/features/public/curriculums/CurriculumsPage.tsx:45–48, 79` (`column = { width: Math.min(width, COLUMN) }` from `useWindowDimensions`).
- **Platforms:**
  - Seen: phone web at 320, 360, 375 and 390, touch.
  - Not affected: desktop (≥ 900 uses a different branch).
  - Not checked: PWA. Native: not applicable (no server rendering).
- **Description:** On a fresh load the hero h1 has **width 0** and sits at x = viewport/2. It renders "L / e / s / s / o / n / s …" one letter per line, 1,360 px tall. Every section that uses `column` does the same: 12 text blocks collapsed. A resize repairs it, which is why the earlier resize-based checks missed it. Agent 1's crawl screenshot shows it at 390, unreported.
- **Steps:** Open `http://localhost:8098/curriculums` in a 375×812 touch viewport. Wait 12 s.
- **Expected:** a readable hero ("Lessons mapped to the curriculum you sit").
- **Actual:** h1 `{x:188, w:0, h:1360}`. After a resize: `{x:16, w:343, h:120}`.
- **Evidence:** `EV/scripts/manual7.mjs` output; `EV/shots/curriculums-fresh-{320,360,375}.jpg`; `evidence/route-crawl/curriculums-none-390.jpg`; `manual8.mjs` (12 collapsed blocks on `/curriculums`, 0 on 11 other public pages).
- **Root cause (probable):** The server renders with `Dimensions` 0×0 (FP-004), so `column.width` is serialised as 0. Hydration keeps the server's inline style, and nothing re-renders until the window size changes. FP-004 covers the ≥ 900 px #418 symptom; this phone symptom throws no error.
- **Impact:** Every phone visitor's first view of Maple's main public page is unreadable. Reflow (1.4.10) failure.
- **Fix:** Don't size from window width in the first render. Use `width: '100%', maxWidth: COLUMN` (pure styles, same on native), or render width-dependent layout only after mount.
- **Native fix?** Yes: the style change is platform-neutral.
- **Acceptance test:** A Playwright fresh load at 320/360/375/390 shows no text element under 30 px wide and taller than 150 px on any public page.

### AX-002 · P2 · [SHARED] Selected, checked and expanded states never reach screen readers on the web
- **Portal / route:** all portals. 270 tabs (desktop) and 490 (phone) without `aria-selected`; 74 / 63 radios, checkboxes and switches without `aria-checked`; 0 `aria-expanded` in the app; menus never mark the current page.
- **Component:** every `accessibilityState={{ selected | checked | expanded | busy }}`: **358 uses** in `mobile/src` (221 selected, 66 checked, 53 expanded, 6 busy). The shared `Tap`, `Tabs`, `IconButton`, `Button` (`busy`), `Sidebar`, `TabBar`, `PortalFrame`, `SignUpCard`, `DesignForm` chips and fee-table row checkboxes.
- **Root cause (verified):** `react-native-web@0.21.4` `modules/createDOMProps/index.js` maps only `aria-*` props and the flat `accessibilityChecked`/`accessibilityExpanded`/`accessibilitySelected` props. It has no `accessibilityState` handling: `isDisabled.js` reads `disabled`, not the state object. `Pressable disabled` still produces `aria-disabled`.
- **Platforms:**
  - Seen: desktop and phone web.
  - Correct on iOS and Android (native honours `accessibilityState`), not checked.
- **Description:** A screen reader hears "Learner: Student account, radio button" with no checked state, five "tab" items with no "selected", "Classes, tab", and the bottom tab bar with no current page. This explains TC-021, PC-003 (`aria-selected`) and the axe `aria-required-attr` result (135 critical nodes).
- **Steps:** `/sign-up`, then inspect the role cards (`role="radio"`, no `aria-checked`). Or `/learn/schools`: `document.querySelectorAll('[role=tab][aria-selected]').length === 0`.
- **Expected:** state exposed. **Actual:** absent (`summary.json` `sem_*`).
- **Evidence:** `EV/raw/summary.json` (`tabsNoSelected 270/270`, `radiosNoChecked 74/74`, `expandedAttr 0`); axe `aria-required-attr`.
- **Impact:** Blind users can't tell which tab, plan, role, class chip, row or menu item is chosen. 4.1.2 failure across the product.
- **Fix:** Replace `accessibilityState` with the cross-platform ARIA props React Native supports since 0.71 (`aria-selected`, `aria-checked`, `aria-expanded`, `aria-busy`, `aria-disabled`). Start in `Tap`, `Tabs`, `IconButton`, `Button`, `Sidebar`, `TabBar` and `PortalFrame`, then codemod the rest. Add a guard to `lib/design-system/design-system.test.ts` that rejects `accessibilityState=` in `src/`.
- **Native fix?** Yes: these props work on iOS and Android too.
- **Acceptance test:** axe `aria-required-attr` = 0. Every `role=tab` has `aria-selected` and every radio, checkbox and switch has `aria-checked`, on the 85 pages.

### AX-003 · P2 · [SHARED] Every page has the same title, "Maple Online School"
- **Portal / route:** all 170 page loads, and after in-app navigation (Assignments, Library, Marking, Messages, Fees, Rosters, Timetable).
- **Component:** `mobile/src/app/+html.tsx:18` (static `<title>`). Only `app/schools.tsx` and `app/pay/[token].tsx` set their own `<Head><title>`.
- **Platforms:** seen on desktop and phone web. PWA: same code. Native: not applicable.
- **Steps:** Open any two pages and compare `document.title`.
- **Expected:** "Assignments · Maple" etc. **Actual:** identical titles (`summary.json` `titles`; `manual4` `titles`).
- **Root cause:** verified.
- **Impact:** Screen-reader users get no page-change announcement. Tabs, history and bookmarks are indistinguishable. 2.4.2 failure.
- **Fix:** A small `PageTitle` (expo-router `Head`) rendered by `PortalScreen` / `PageScroll` from the page's `PAGE_TITLE` text or the menu label. It is web-only and inert on native.
- **Acceptance test:** Every route in `ROUTES` (`EV/scripts/routes.mjs`) has a unique, route-specific `document.title`, including after client navigation.

### AX-004 · P2 · [SHARED] No skip link and no landmarks: keyboard and screen-reader users must cross the whole menu on every page
- **Portal / route:** all 85 pages. Skip link 0/85; `main` 0/85; `navigation` 0/85; `banner` 2/85.
- **Component:** `components/shell/AppShell.tsx` (page container), `LearnerChrome.tsx` (header, `TopTabs`), `Sidebar.tsx`, `features/portal/PortalFrame.tsx`, the School Network frame, `features/public/HomeNav.tsx`.
- **Platforms:** seen on desktop and phone web. Native: landmarks are not a concept; nothing to fix there.
- **Steps:** Load `/` as STUDENT and press Tab. The first stops are "Maple home", Home, Classes, Assignments, Library, Network, More pages, Search, Notifications, profile, Choose a plan, and only then the page. School pages add 13 sidebar items.
- **Expected:** a "Skip to main content" first stop, plus `main` and `nav` regions to jump between.
- **Actual:** neither (`summary.json` `keyboard.skipLinkPages 0`, `sem_desktop.noMain 85`).
- **Root cause:** verified.
- **Impact:** 2.4.1 and 1.3.1 failures. Long pages (`/network`, `/admin/finance/fees`, `/admin/timetable`) need more than 220 Tab presses to cross.
- **Fix:**
  - `role="main"` on the page container, and `role="navigation"` with an `aria-label` on each menu. RN `role` props work on native (no-op).
  - A web-only skip link as the first child of `AppShell` and of the public frames, focusing the main region.
- **Acceptance test:** On every page the first Tab stop is a visible-on-focus "Skip to main content" that moves focus into `main`. axe `region` (best-practice) is clean.

### AX-005 · P2 · [SHARED] Navigation is built from the wrong roles (tabs, menus, menubar)
- **Portal / route:**
  - Learner desktop top menu: `role=tablist`, with the "More pages" button inside.
  - Every phone bottom tab bar: `role=tablist/tab`.
  - School, parent and staff sidebars: `role=menu/menuitem`.
  - School Network rails: `role=menu` holding `role=link`.
  - Public header: `role=menubar` holding links.
- **Component:**
  - `components/shell/LearnerChrome.tsx:296`
  - `components/shell/TabBar.tsx:34`
  - `components/shell/Sidebar.tsx:44–53`
  - `features/portal/PortalFrame.tsx:76–87`
  - `features/teacher/frame/TeacherTabBar`
  - `features/public/HomeNav.tsx`
  - network rails (`features/network/*`)
- **Platforms:** seen on desktop and phone web. Native: `accessibilityRole="tab"` on a bottom bar is appropriate on iOS/Android, so keep it native-only.
- **Description:**
  - Screen readers announce pages as "tab 3 of 5" with no tab panel.
  - In a menu they switch to menu mode, where arrow keys do nothing: measured ArrowDown on the school sidebar, focus stays on "Dashboard".
  - axe `aria-required-children` fires 30 times on 27 page loads.
- **Evidence:** `manual1.json` `topNavSemantics`; `manual3.json` `school.menuSemantics` / `menuArrowDown`; axe table.
- **Root cause:** verified.
- **Impact:** Misleading roles and missing keyboard behaviour for the role announced (4.1.2, 1.3.1).
- **Fix:** On web, render menus as `nav` > list > links with `aria-current="page"` (this also answers RT-011 and LC-004). Use a `Platform.OS === 'web'` role switch so native keeps `tab`.
- **Acceptance test:** axe `aria-required-children`/`aria-required-parent` = 0. The current page in each menu has `aria-current="page"`.

### AX-006 · P2 · [SHARED] Hand-built tab bars don't work with arrow keys or Space
- **Portal / route:** `/learn/schools` (main and list tabs), `/learn/library` filter tabs, network feed tabs, parent child pills and others: **84 of 85 files** that set `accessibilityRole="tab"`. Only the shared `Tabs` (`components/ui/controls.tsx:37`, used in 11 files) handles arrows.
- **Platforms:** seen on desktop web. Native: not applicable (no arrow keys).
- **Steps:** `/learn/schools`, focus "Discover Schools", press ArrowRight twice, then Space.
- **Expected:** selection moves (or focus moves and Space selects).
- **Actual:** nothing changes. Every tab is a separate Tab stop.
- **Evidence:** `EV/raw/manual3.json` `schools.*`.
- **Root cause:** verified (`SchoolNetworkViews.tsx:49–53`, no key handler).
- **Impact:** 2.1.1 (Space) and the expected tab pattern. Cites LC-004 (Enter on links) and TC-021 (Space on chips).
- **Fix:** Replace hand-built tabs with the shared `Tabs`. Add roving `tabIndex` and Space/Enter to it. `aria-selected` comes via AX-002.
- **Acceptance test:** On each tablist, Arrow keys move between tabs and Space/Enter selects. Only the selected tab is in the Tab order.

### AX-007 · P2 · [SHARED] The keyboard focus ring is invisible on blue hero buttons and faint on the navy School Network rail
- **Portal / route:** learner home "Continue Learning" (ring `#2D4A6E` on hero `#2D4A6E` = **1.0:1**); `/curriculums` "Find your subject", "Watch how it works" (1.28:1); every School Network page for every role, left rail (**1.79:1**: 40 stops on `/network`, 22 on `/network/teaching`). 66 of 1,745 sampled stops.
- **Component:** `mobile/src/global.css:18–21` (`:focus-visible { outline: 2px solid #2D4A6E }`); `controls.tsx` `focusRing`; `primitives.tsx` `buttonFocus`: one colour for every surface.
- **Platforms:** seen on desktop web. Phone web: keyboard rare, not checked. Native: not applicable (platform focus).
- **Evidence:** `EV/raw/manual4-ring-label-title.json`; `EV/shots/focusring-student-_.jpg` (no ring visible around "Continue Learning"); `focusring-student-_network.jpg`; `focusring-none-_curriculums.jpg`.
- **Root cause:** verified.
- **Impact:** Keyboard users lose their place on the main call-to-action. 2.4.7 and 1.4.11 failures.
- **Fix:** A two-tone ring that works on any surface, for example `outline: 2px solid #fff; box-shadow: 0 0 0 4px #2D4A6E`. Or a `focusOnDark` token (`Maple.goldSoft`, 12:1 on navy) applied inside dark frames.
- **Acceptance test:** Every focus stop on the 16 pages in `manual4.mjs` has a ring of at least 3:1 against the surface around it.

### AX-008 · P2 · [SHARED] Scaled "reference" frames shrink text (to 6 px) and cancel browser zoom
- **Portal / route:**
  - `/sign-in`, `/sign-up`: `FitScale`, `features/auth/AuthChrome.tsx:63–75`; scale = `min(width/1158, height/1020)`.
  - `/learn/schools`, `/learn/library`, `/learn/live`: `LightFrame` / `RefScale`, 1536 px reference.
  - `/admin/academics`, `/admin/finance/fees`: designed school frame.
  - `/plans`: `PricingDesk` 1672 / **`PricingPhone` 863 px reference**.
- **Platforms:**
  - Seen: desktop web (1024–1920) and phone web (`/plans`).
  - Not checked: PWA.
  - Native: `RefScale` uses an RN transform, so text likely shrinks on small native screens too; not checked.
- **Description:**
  - At a 1920 screen, zooming `/sign-in` from 100 % to 200 % leaves on-screen text at **15.9 → 15.8 px**, because the frame re-fits the smaller window.
  - At 1440, 150 % zoom grows `/learn/schools` text by 8 % and `/admin/finance/fees` by −1 %.
  - At 1024 these pages draw text at p10 7.3–9.8 px, min **6 px**.
  - `/sign-in` on a 1366×768 laptop: min 7.5, p10 10 px.
  - `/plans` on a 320 phone: plan names and prices at **5.7–10 px** (scale 0.37).
- **Evidence:** `EV/raw/manual2-zoom-reflow-spacing.json`; `sweep-desktop.jsonl` `textPx`; `EV/shots/plans-student-320.jpg`, `learn_schools-student-1024-scaled.jpg`, `admin_finance_fees-institution-1024-scaled.jpg`, `admin_academics-institution-1024-scaled.jpg`, `sign-in-1366x768.jpg`.
- **Root cause:** verified (transform-scaled layouts).
- **Impact:** Low-vision users can't enlarge text on these pages (1.4.4 failure). Everyone on a small laptop or phone gets 6–10 px text on pricing, finance and school search.
- **Fix:**
  - Lay these pages out with flex/`maxWidth`, no transform.
  - As an interim step, never scale below 1 (`Math.max(1, …)`) and let the page reflow.
  - Remove the height term from `FitScale`.
- **Native fix?** Yes: removing the transforms helps all platforms.
- **Acceptance test:**
  - At 1440 and 1920, the median on-screen text at 200 % zoom is ≥ 1.9× the 100 % size on every page.
  - No text renders under 12 px at 1024 or on a 320 phone.

### AX-009 · P2 · The School Network desktop frame breaks between 960 and about 1100 px
- **Portal / route:**
  - `/network`: hero action tiles overlap the hero copy and clip their labels ("Follow Schools & Institutions" → "Follow / schools / stitutio", "Opportuni…"); the post composer is crushed; feed tabs are cut off.
  - `/network/schools/greenhill`: "Apply Now" covers the school name; the subtitle "O-Level & A-Level · Jinja, Uganda" stacks one letter per line.
- **Component:** the School Network frame and hero, profile header (`features/network/*`, `NetworkProfilePage.tsx`).
- **Platforms:** seen on desktop web as STUDENT (960, 1024 and 1100 fresh loads). 1440: fine. 1180/1280: not checked. Other roles: not checked (same frame).
- **Evidence:** `EV/shots/network-student-1024.jpg`, `_network-student-960-fresh.jpg`, `network_schools_greenhill-student-1024.jpg`, `_network_schools_greenhill-student-1100-fresh.jpg`.
- **Root cause:** unknown. Fixed-width columns beside a 248 px rail; layout depends on resize order, which suggests measured widths.
- **Impact:** Tablets in landscape and small laptops get an unreadable network.
- **Fix:** Let the hero tiles wrap under the copy below about 1200 px. Let profile actions wrap under the name. Size the composer flexibly.
- **Acceptance test:** Fresh loads at 960, 1024, 1100, 1180 and 1280 show no overlapping or stacked text (screenshot review plus a check that no text box is under 24 px wide and over 80 px tall).

### AX-010 · P2 · Phone: School Network post actions run off the screen ("Save" cut off)
- **Portal / route:**
  - `/network` (learner, parent), `/network/teaching`, `/network/school`, `/network/schools/[slug]`.
  - "Save" / "Saved" is 73–81 px past the card edge at 320, 18–26 px at 375, and 3–11 px at 390.
- **Component:** post action row in the network feed cards (`features/network/feed/*`).
- **Platforms:** seen on phone web. Native: not checked (same component, likely).
- **Evidence:** `EV/raw/resp-mobile.jsonl` (`cutOffSamples`); `EV/shots/r-network_teaching-teacher-320.jpg` (row ends at "Share").
- **Root cause:** verified (row doesn't wrap; parent clips with `overflow: hidden`).
- **Impact:** Touch users can't save posts on small phones (1.4.10).
- **Fix:** `flexWrap: 'wrap'` on the action row, or icon-only actions under 360 px.
- **Native fix?** Yes.
- **Acceptance test:** At 320, every action in a post card is fully inside the card.

### AX-011 · P2 · [SHARED] Toasts and inline status messages aren't reliably announced
- **Portal / route:** every toast (e.g. `/learn/schools` "Inquiry sent to …"); sign-up `problem` and `soon` texts.
- **Component:**
  - `components/ui/ToastHost.tsx:10–12`: `if (!text) return null`, so the `aria-live` region appears together with its text.
  - `features/auth/SignUpCard.tsx:216–242`: same pattern.
- **Platforms:**
  - Seen: desktop web (DOM timing).
  - Native: `accessibilityLiveRegion` is Android-only. iOS VoiceOver gets nothing without `AccessibilityInfo.announceForAccessibility`; not checked.
- **Steps:** `/learn/schools` → Exam Centres → "Send Inquiry" (toast-only; 0 non-GET requests recorded).
- **Expected:** text added to a live region that already existed.
- **Actual:** 0 live regions before; region and text inserted together (`newRegion: true`).
- **Evidence:** `EV/raw/manual1.json` `toast`; `EV/shots/toast-send-inquiry.jpg`.
- **Root cause:** verified. **Impact:** 4.1.3 failure. Screen-reader users miss confirmations and errors.
- **Fix:** Mount an always-present, visually empty `role="status"` region in `ToastHost` and put the text into it. On native, call `AccessibilityInfo.announceForAccessibility(text)` in `toast()`.
- **Acceptance test:** A live region exists at page load. After a toast, its text changes inside that same node.

### AX-012 · P2 · [SHARED] Text contrast failures in tokens used across portals
- **Pairs and locations:** see section 6.
  - Sidebar email (`Sidebar.tsx`, `accountEmail` style) 4.10:1 on 49 page loads.
  - Danger badge 3.96:1 (`primitives.tsx` `badgeColors` danger → `t.danger`).
  - "Most Popular" 3.18:1 (`/plans`).
  - Open-conversation time 4.47:1.
  - `/learn/apply` error 4.02:1.
  - Sign-up placeholders 2.58:1, including the date format (`SignUpCard.tsx:170–211`).
- **Platforms:** seen on desktop and phone web. Same tokens on native, so likely there too; not checked.
- **Evidence:** axe `color-contrast` nodes in `sweep-*.jsonl`; `EV/raw/palette-contrast.md`.
- **Root cause:** verified.
- **Impact:** 1.4.3 failure; hard to read for low-vision users.
- **Fix:**
  - `sidebarMuted` → `Maple.body` on `sidebarElement`.
  - Badge danger → `errorText`.
  - "Most Popular" on `warningText`.
  - Placeholders → `Maple.muted`, and show the date format as a visible hint.
  - Correct the "meets AA" comment in `theme.ts`.
  - Add a token-pair contrast test to `design-system.test.ts`.
- **Native fix?** Yes (shared tokens).
- **Acceptance test:** axe `color-contrast` = 0 on the 85 pages. The token test passes for every text/background pair in use.

### AX-013 · P3 · Field and control borders are too faint (1.4.11)
- **Where:**
  - `Field` input border `#CBD5E1` (1.48:1), `primitives.tsx` `input`.
  - `SearchField` border `#E2E8F0` (1.23:1), `controls.tsx` `search`.
  - Sheet outline buttons `#B8C6D8` (1.73:1), `Sheet.tsx` `outline`.
  - Sign-up inputs.
- **Platforms:** web seen; tokens shared with native.
- **Fix:** A `borderControl` token of at least 3:1 (about `#8792A6`).
- **Acceptance test:** palette test.

### AX-014 · P3 · Accessible names don't contain the visible label (2.5.3)
- **Where (37 on 16 sampled pages):**
  - "View Profile" → "View Greenhill Academy profile", "Apply Now" → "Apply to Greenhill Academy" (`/learn/schools`).
  - "Join Class" → "Join Reading Comprehension" (learner home).
  - Footer and header language button "English (Global)" → "Language: English. Change language" (every page).
  - Logo text "Learning Without Borders" → "Maple home".
  - Sign-up "Select your class/grade" → "Class or grade: not chosen".
- **Platforms:** web seen. Voice Control on iOS uses the same names, so likely there too; not checked.
- **Evidence:** `EV/raw/manual4-ring-label-title.json` `label`.
- **Impact:** Voice-control users saying what they see get no match.
- **Fix:** Start the name with the visible words ("View Profile, Greenhill Academy").
- **Native fix?** Yes.
- **Acceptance test:** the refined check in `manual4.mjs` returns 0.

### AX-015 · P2 · Keyboard and screen readers reach the hidden page behind "This page isn't part of your account"
- **Portal / route:** any page outside the role (e.g. `/teach/grading` as STUDENT), and the paywall cover.
- **Component:** `components/shell/AppShell.tsx:143–146`. `importantForAccessibility="no-hide-descendants"` and `accessibilityElementsHidden` are **not mapped by React Native Web** (verified in `createDOMProps`), so the wrapper is neither `aria-hidden` nor `inert`.
- **Platforms:** seen on desktop web. Native honours those props: probably fine there; not checked.
- **Evidence:**
  - `EV/raw/manual1.json` `forbiddenPageTabStops`: 29 of the first 40 stops are behind the cover, including the "Learner Mode" switcher, footer links and the newsletter field.
  - `EV/shots/teach_grading-student-forbidden-focus.jpg`.
  - Sweep: 62 obscured stops.
- **Root cause:** verified. Extends RT-006 (data loaded behind the cover).
- **Impact:** 2.4.3, 2.4.11 and 1.3.1 failures. Users are confused, and hidden content is read out.
- **Fix:** Add `aria-hidden` (RN prop, cross-platform) and, on web, `inert` to the wrapper. Better, don't render the forbidden page at all (RT-006).
- **Acceptance test:** On a forbidden route, Tab reaches only the shell and "Go home". No covered element is focusable.

### AX-016 · P3 · [SHARED] Menus and dialogs: no name, no expanded state, nested buttons, no arrow keys
- **Description:**
  - Opening and closing work well: focus trap, Escape and focus return all pass. But every `role="dialog"` (learner More menu, profile menu, "How it works") has **no accessible name**.
  - Openers expose no `aria-expanded`/`aria-haspopup` (AX-002).
  - The learner More menu puts the menu items **inside** a full-screen "Close menu" button (`LearnerChrome.tsx:327–345`; 2 interactive elements nested in a button).
  - Arrow keys do nothing.
- **Platforms:** desktop web seen. Native: not checked.
- **Evidence:** `EV/raw/manual1.json` `moreMenu`, `profileMenu`, `howItWorks-*`; `EV/shots/menu-learner-more-open.jpg`.
- **Fix:**
  - `Sheet` passes `aria-labelledby` to its title.
  - The scrim becomes a sibling of the menu, not its parent.
  - Openers get `aria-expanded` and `aria-haspopup`.
- **Acceptance test:** each dialog has a name. No `nested-interactive`. Opener state toggles.

### AX-017 · P3 · "How it works" plays itself even when the device asks for reduced motion
- **Portal / route:** `/curriculums` → "Watch how it works".
- **Component:** `features/public/curriculums/HowItWorksSheet.tsx:18–20`. `useState(!still)` takes its value on the first render, before `lib/motion.ts` has read the setting (it starts `false`).
- **Platforms:** seen on desktop web with `prefers-reduced-motion: reduce`. Native: same code, likely; not checked.
- **Evidence:** `EV/raw/manual1.json` `howItWorks-reduced` (Step 1 → 2 → 3, Pause shown).
- **Impact:** The product promises motion-sensitive users a still walkthrough and doesn't deliver. 2.2.2 still passes (Pause exists).
- **Fix:** Make `playing` default to `null` and derive `playing ?? !still`. Or subscribe and reset when `still` changes.
- **Acceptance test:** With reduce on, the step stays at "Step 1 of 3" for 15 s and the button reads "Play".

### AX-018 · P3 · Text spacing (1.4.12) hides labels behind ellipses
- **Where:**
  - `/admin/finance/fees`: truncated labels 17 → 44 (term and grade pickers).
  - Learner top menu "Assignments".
  - `/learn/schools`: sort label and school names.
  - `/messages`: subjects at 390.
- **Component:** `numberOfLines={1}` inside fixed-width designed frames.
- **Platforms:** web seen.
- **Evidence:** `EV/raw/manual2-zoom-reflow-spacing.json` `spacing`; `EV/shots/spacing-*.jpg`.
- **Fix:** Allow two lines or flexible widths for labels that carry meaning.
- **Acceptance test:** No meaningful label gains an ellipsis with the WCAG spacing overrides applied.

### AX-019 · P3 · More pages without an h1 (adds to RT-017)
- **Where (new):**
  - The **404** page (desktop and phone): "Page not found" is not a heading; there are no headings at all.
  - `/learn/assignments/999999`.
  - The phone Library crash screen (only an h2, "This page couldn't load").
  - PARENT phone `/learn/library`.
- RT-017's list (Messages thread, school profile, sign-in, sign-up, `/learn/apply`, phone `/admin/academics` and `/curriculums`) is re-confirmed.
- **Evidence:** `summary.json` `h1_missing_pages`; `manual3.json` `phone404`, `phoneLibraryCrash`.
- **Fix:** `PAGE_TITLE` on the shared not-found, error-boundary (`ScreenBoundary.tsx`) and empty-state headings.
- **Native fix?** Yes (`accessibilityRole="header"`).

### AX-020 · P3 · Forms: required fields, errors and input semantics aren't exposed
- **Description:**
  - Across all inputs on 85 pages: 0 `required`/`aria-required`, 0 `aria-invalid`, 0 `aria-describedby`.
  - Sign-up shows one error line not tied to the field and doesn't move focus (code-read `SignUpCard.tsx:88–101, 216`; not executed, as submitting is forbidden).
  - Date of birth `autocomplete="on"` instead of `bday` (1.3.5).
  - `SearchField` puts `role="search"` on the `<input>` (`controls.tsx` `accessibilityRole="search"`), so it is announced as a landmark rather than an edit field (`/network*`, `/messages`).
  - `Field hint` uses `accessibilityHint`, which React Native Web drops (7 uses).
  - Correct: autocomplete on sign-in and sign-up email, password and names; `type=email`/`password`/`url`; `inputmode=numeric` on marks.
- **Platforms:** web seen.
- **Evidence:** `EV/raw/detail.json` `semantics[].inputs`.
- **Fix:**
  - `aria-required`, `aria-invalid` and `aria-describedby` (RN `aria-*` / `accessibilityDescribedBy`) on `Field` and sign-up fields.
  - Focus the first invalid field.
  - `autoComplete="birthdate-full"` (RN), which RNW maps to `bday`.
  - Wrap `SearchField` in `role="search"` and leave the input as a textbox.
- **Native fix?** Mostly yes; `aria-describedby` is web-only, so use `accessibilityHint` on native.

### AX-021 · P3 · Forced colours (Windows High Contrast) lose selected states and a button edge
- **Where:** the selected tab underline (`/learn/schools`, learner top menu) and the selected sign-up role card vanish, so nothing shows which is chosen. "Create Account" (custom Pressable without a border) loses its outline.
- **Platforms:** desktop web (Chromium `forced-colors: active`).
- **Evidence:** `EV/shots/forced-colors-learn_schools-student.jpg`, `forced-colors-sign-up-none.jpg`.
- **Fix:** Draw the indicator as a border, not a background View. Give buttons a `transparent` border, or use `@media (forced-colors: active)` with `Highlight`.
- **Note:** Not an AA criterion; quality.

### AX-022 · P3 · Three touch or click targets under 24 px
- **Where:**
  - Public header search button 19×19 (`/curriculums`, 404; axe `target-size`).
  - "See All" on `/learn/live` (51×14; the hit layer doesn't reach 24 px because a neighbouring section covers it).
  - "Publish now" switch track 40×20 (`/new-assignment`; TC-021).
- **Note:** Everything else passes thanks to `global.css:47–73`. That global `::after` layer is web-only. On native, rely on `hitSlop`, not checked.
- **Fix:** Use `IconButton` (40 px) in the header; give "See All" `minHeight: 24`.

### AX-023 · P3 · Smaller axe items
- `/admin/onboarding` step bar: `role=progressbar` with no name, containing focusable steps (`aria-progressbar-name`, `nested-interactive`).
- `/learn/schools` campus placeholder: `aria-label` on a role-less div (`aria-prohibited-attr` ×6), so its name is dropped.
- Phone `/messages/1` thread: the scroll box is not keyboard-reachable (`scrollable-region-focusable`).
- **Fix:**
  - `role="img"` on the placeholder.
  - Name the progress bar and move the steps out of it.
  - Make the thread scroller focusable (`tabIndex={0}` on web).

### Existing IDs confirmed in this lane (not re-reported)
- **LC-004 / RT-011:** 1,733 `role=link` without `href` (desktop), 4 real links.
- **RT-017:** headings.
- **SP-014:** header overlap. **Also at 1024** ("Live Classes" under Search, "Curriculums" under Language, "For Schools" under Sign in, "For Teachers" under Get started) and on the 404 page, which uses the same header: `EV/shots/curriculums-header-1024.jpg`.
- **TC-021:** chips and switch. The root cause is AX-002.
- **RT-006:** the keyboard effect is AX-015.
- **FP-004:** the phone effect is AX-001.
- **RT-001:** the crash screen has an alert, "Try again" and "Go to Home". It lacks an h1 (AX-019).
- **RT-012 / SC-009:** cited for 3.2.3.

---

## 11. Unconfirmed observations

1. **School Network at 960–1100 for teacher, parent and school leader:** the frame is shared, but I confirmed only the learner's pages visually. My probe missed even the learner case (overlap with plain text), so the refined-pass zeros for other roles at 1024 don't clear them.
2. **Whether AX-001 also affects other public pages after slow hydration:** 11 other public routes showed no collapse at 375 after 7 s. Slower networks were not tried.
3. **Content briefly under the phone trial strip** ("Choose a plan") at scroll 0/0.5 on `/network`, `/network/learning`, `/messages`, `/admin/academics`. It scrolls clear at the bottom. It may be a measurement during the strip's arrival (FP-006), so I did not grade it.
4. **Native behaviour** of every [SHARED] fix: inferred from React Native's documented prop support. Agent 10 should verify on iOS and Android, especially AX-002 (should already be correct on native), AX-008 (`RefScale` transforms on small tablets) and AX-011 (iOS announcements).
5. **The first-pass keyboard aggregate counted 637 low-contrast ring stops.** It measured against the control's own background (wrong for offset rings), so I discarded it and used the corrected 16-page sample (66 / 1,745). The full-site count is unknown, but the failing surfaces (blue heroes, navy network rail) are fully listed.
