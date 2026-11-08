# 09 · Design system and implementation architecture (Audit Agent 12)

**Question:** is the codebase built so that Maple can become, and stay, one coherent, reliable product on the web, the installed web app, iOS and Android?

**Short answer:** not as it stands. The foundations under the screens are better than the screens: a typed API client generated from `openapi/maple.yaml` with no drift, data fetching kept in `lib/`, a consistent Go error envelope, real migrations with down steps, and type checking, lint, unit tests and `go vet` all clean. But the product is assembled from **two implementations of most pages** (a sample view on fixtures and a separate real view) that the code picks between at run time on every route. There are **four parallel component kits**, **about ten hard-coded menus**, and a shell that chooses the frame from **24 derived flags**. The quality gates run against the **sample build only**: the build a customer gets is never opened by a test, and **no test renders a single component**. Most of the 150-plus defects from Agents 1–11 come from about a dozen causes, mapped in section 9. Fix those causes and the symptoms go with them.

Evidence folder: `evidence/design-system-architecture/` (`EV/` below). Scripts in `EV/scripts/`. All counts are from the working tree at HEAD `33cd6fb` plus the uncommitted changes, on 2026-11-08.

---

## 1. Coverage

| What | Done | Evidence |
|---|---|---|
| Earlier reports' defect lists (04a–04g, 05–08) and every note in `approvals/` | All 11 reports and 11 approvals read; 185 defect IDs plus V1-001, V2-001, V3-001 and V11-001 traced to causes (section 9) | this report |
| Quality gates: `tsc --noEmit`, `expo lint`, `jest --coverage`, `check:no-mock`, `go vet`, `go test -cover` | Run. Jest coverage was measured twice: the default scope, and every source file | `EV/tsc.txt`, `lint.txt`, `jest.txt`, `jest-all-src.txt`, `jest-coverage*/coverage-summary.json`, `coverage-by-area.tsv`, `check-no-mock.txt`, `go-vet.txt`, `go-test-cover.txt` |
| ESLint at warning level over all of `src/` (1,039 files) | Run (JSON output in the scratchpad) | 0 errors, 0 warnings |
| OpenAPI types regenerated into the scratchpad and compared with `src/lib/api/schema.d.ts` | Identical | command in section 5 |
| Go routes against OpenAPI operations | Static extraction of 169 Go routes, compared with 173 OpenAPI operations | `EV/go-routes-static.txt`, `openapi-operations.txt`, `contract-drift.txt` |
| Design-system inventory: token files, token use, literal styles, shared versus hand-built components, scaled canvases, the guard test | Measured by script over 796 interface files (the guard test's own file set) and 524 `.tsx` files | `EV/ds-counts.json`, `handrolled-components.json`, `scripts/ds-counts.mjs`, `handrolled.cjs` |
| Route branching on sample data: all 164 route files classified | Done | `EV/route-branching.tsv`, `scripts/routes.mjs` |
| Code that only design-only routes reach | Import-graph reachability from the 108 design-only and 56 real-capable routes | `EV/design-only-code.txt`, `scripts/designonly.cjs` |
| Toast-only buttons | All 67 files listed; 21 are statically reachable from real-capable routes | `EV/toast-only-buttons-by-file.txt`, `toast-only-reachable-from-real-routes.txt` |
| Dead code and unused exports | Import-graph reachability from `app/`; exported names never referenced elsewhere | `EV/unreachable-files.txt`, `unused-exports.txt` |
| Size and complexity: file and function lengths in TS (TypeScript compiler API) and Go (`go/ast`) | Done | `EV/debt-mobile.json`, `debt-api.txt`, `scripts/sizes.cjs`, `gosize.go` |
| Shell, routing, portal, role guard, query layer, error helpers, idempotency, rate limiting, server authorisation | Read the code; findings cite file:line | sections 4–5 |
| CI and e2e specs | `.github/workflows/ci.yml` and the 4 specs in `mobile/e2e/` read | section 6 |
| Docs and project memory | `README.md`, `STATUS.md`, `docs/*.md`, and the project memory notes read and checked against the code | section 8 |
| The uncommitted change set | Sized by `git status` / `git diff --stat` | section 7 |

**Not covered, and why:**
- **No browser, simulator or emulator runs.** This is a code and architecture audit. Runtime symptoms are taken from Agents 1–11, whose evidence the lead verified. I made no writes to any database and changed no code, tests or data. `git status --porcelain` was identical before and after (scratchpad `status-before.txt` / `status-after.txt`).
- **`knip` was not run.** It would install into the npx cache and needs a config to understand Expo Router's file routes and Metro's module swaps. I used a TypeScript import-graph script instead (`EV/scripts/reach.cjs`). It misreports 4 Metro-swapped files as unreachable (section 7). Unused-export counts are word-match based and approximate.
- **Go route extraction is static.** Routes built from nested constants (`itemsPrefix`, `sessionsPrefix`) were missed by the script and checked by hand. The resulting false "OpenAPI only" entries for library and live sessions are removed in `EV/contract-drift.txt`.
- **Native bundles** (one bundle per platform, no route chunks) were not measured. That design-only code ships natively is inferred from the static imports, not measured.
- **The integration tests** ran against `maple_dev` as their own test database, as the brief allows. I did not touch `maple_design`.

---

## 2. Design-system inventory

### 2.1 Token systems

`constants/maple.ts` says it is "the Maple Design System's single source of truth", and every other token file does derive from it. The trouble is that it is one of **several parallel scales**, and pages mostly bypass all of them.

| Kind | Systems in code | Use in interface code (796 files, `mock/` excluded) |
|---|---|---|
| **Colour** | `Maple` (≈60 named colours), `Categorical` (8) in `maple.ts`. `theme.ts Colors.light/dark` (27 roles each). `constants/palette.ts Palette` (**121 hex values**) and `Overlay` (**93 rgba values**), described as "moved here unchanged (Nov 2026 audit)". Plus per-area alias files: `features/public/palette.ts Brand` (23), `features/portal/tokens.ts` (13 aliases + `TONES`), `features/command/kit/tokens.ts` (`SIDEBAR`, `CHART`), `features/learner/frame/LightFrame.tsx L` (10), and local constants in pages (e.g. `INK`, `NAVY`, `BODY`, `BLUE` in `app/(app)/learn/library/index.tsx:24–28`) | `Maple.*` 4,833 uses; `Palette.*` 228; `Overlay.*` 193. Themed colours (`useTheme`/`useStyles`) in only **27 files**. `Colors.dark` is dead: `lib/appearance` pins `APP_SCHEME` to light and `app.json` sets `userInterfaceStyle: light`. Dark mode would need ≈5,000 call sites rewritten |
| **Type** | `TypeScale` (17 roles, `pageTitle` 28) in `maple.ts`; `theme.ts Type` (9 roles, `display` 32); `PAGE_TITLE` (`lib/fonts/type.ts`); `components/ui/Type.tsx` | **4,027** literal `fontSize: <n>`, **78** distinct values (29 half-points such as 12.5 and 13.5), against **175** `TypeScale.*` and **77** `Type.*` uses |
| **Spacing** | `Space` (4 px scale: 4, 8, 12 … 48) in `maple.ts` **and** `Spacing` (2, 4, 8, 16, 24, 32, 64) in `theme.ts`. The names clash: `Space.sm` is 12 but `Spacing.three` is 16 | **8,541** literal padding, margin and gap values against **386** token uses (4.3%). **Not covered by any guard** |
| **Radius** | `Radii` (8, 10, 12, 16, pill) and `theme.ts Radius` (adds `xl: 20`, which `Radii` doesn't allow) | **2,568** literal `borderRadius`, **56** distinct values, against 165 `Radii.*` + 37 `Radius.*` |
| **Breakpoints** | `Breakpoints.wide 960` (`theme.ts`), `DESKTOP_MIN 900` (×10 files), `PUBLIC_WIDE 1024`, 1100, 1200 (×6), `DESK_MIN_WIDTH 1536`, 768 | 57 files branch on `useWindowDimensions()`, 56 on `useShell().wide` |
| **Scale factors** | `RefScale` (`features/public/home/RefScale.tsx`, 1,536 px reference), `FitScale` (`features/auth/AuthChrome.tsx:66`, scales to fit **width and height**), `PortalScreen` (`min(1, w/1536)`, teacher `w/1180`), `--ui-scale` CSS variable to stretch tap areas back | 43 `<RefScale>` in 36 files, 6 `<FitScale>`, 8 other transform scales |

**Verdict:** one palette source, but **two type scales, two spacing scales, two radius maps and seven breakpoints**. `Palette`/`Overlay` are not tokens: they are the old literals given names such as `blue950a`…`blue950j` (10 near-identical navies) so the "no hex outside token files" guard passes. The guard now ensures colours *live in* a token file; it does not ensure they *are* the design system.

### 2.2 Shared components against hand-built equivalents

| Kit | Where | Exports | Files importing | What it duplicates |
|---|---|---|---|---|
| **Shared UI** | `components/ui/*` (barrel `index.ts`) | ≈40 (`Button`, `IconButton`, `Tap`, `Tabs`, `Segmented`, `Card`, `Stat`, `Table`, `Field`, `Sheet`, `Badge`, `EmptyState`, `Screen` …) | 148 | — |
| Portal kit | `features/portal/PortalParts.tsx` | 13 (`Card`, `CardHead`, `Btn`, `UnderTabs`, `Pill`, `Toggle`, `IconTile` …) | ≈68 | Card, Button, Tabs, Chip, Toggle |
| School-admin kit | `features/school/kit/AdminKit.tsx` | 26 (`StatCard`, `StatRow`, `StatGrid`, `DataTable`, `Segments`, `SelectBox`, `MiniBtn`, `BigButton`, `ListCard` …) **plus its own sidebar menu** | ≈52 | Stat, Table, Tabs, Select, Button, Card, shell |
| Command kit | `features/command/kit/CmdParts.tsx`, `CmdCharts.tsx`, `features/command/finance/FinKit.tsx` | 22 + 6 + 19 (`CmdStat`, `KpiRow`, `KpiGrid`, `CountTabs`, `OutlineBtn`, `PrimaryBtn`, `CmdSelect` …) **plus two more menus** | ≈34 / 22 / 14 | Stat, KPI, Tabs, Button, Select, shell |
| Others | `features/shared/DesignForm.tsx` (10), `features/learner/dashboard/DashParts.tsx` (3) | | 4 / 13 | Form fields, chips |

Hand-built counts (outside `components/ui`, `mock/` excluded; `EV/handrolled-components.json`):

| Pattern | Hand-built | Shared |
|---|---|---|
| **Tabs**: files that set `accessibilityRole="tab"` themselves | **86 files**, plus 74 locally defined `*Tab*` components | shared `Tabs` imported by **2** files, `Segmented` by 13. Agent 11's "41 files" counted tab *styles*; by role there are 86 (Agent 9 found 84 of 85) |
| **Buttons** | **294** inline `<Pressable … accessibilityRole="button">` in 144 files, **141** of which never import `Button`; 31 local `*Button`/`*Btn`/`*Cta` components | `Button` in 68 files |
| **Pressables** | **1,576** raw `<Pressable>` | **30** `<Tap>` in 10 files |
| **Cards** | **163** locally defined `*Card` functions | `Card` from `components/ui` imported by 49 files |
| **Stat / KPI tiles** | **67** local `*Stat*`/`*Kpi*`/`*Tile*`/`*Metric*` functions in 50 files (48 distinct names) | `Stat` in 12 files, `KpiCard` in 2 |
| **State for assistive tech** | 358 `accessibilityState=` uses (ignored by React Native Web 0.21, AX-002) | — |

**Verdict:** the shared library is a minority dialect. The project memory recorded the starting point ("only 123 of 455 used the shared lib"). The fix since then added tokens and a ratchet but no migration: 98% of pressables, 98% of buttons and 98% of tab bars are still hand-built. Because every hand-built control carries its own focus, state, keyboard and size behaviour, each accessibility fix has to be made about 100 times (AX-002, AX-005, AX-006, AX-016, AX-022, XP-009).

### 2.3 The guard test (`src/lib/design-system/design-system.test.ts`)

| Check | What it enforces | What it misses |
|---|---|---|
| Contrast pairs (14 + 3) | Token pairs meet AA | Doesn't test what pages actually combine (AX-012 found failing pairs in use) |
| No purple, no hard-coded accent blue, no hex outside token files | Holds | Adding any hex to `palette.ts` passes, so the palette grows without review (121 entries) |
| No pill buttons; 3 px tab underline | Matches style *names* by regex (`btn|button|cta…`) | A style named differently escapes. It checks tab underline height, not that tabs are the shared component |
| Focus ring, reduced motion, 24/44 px click area | CSS rules exist in `global.css` | The click-area rule divides by `--ui-scale`, a workaround for the scaled canvases |
| **"Never answers a button with only a toast on a page a deployment build shows"** (`:157–174`) | Only the exact form `onPress={() => toast(` in `Live*.tsx`, `components/`, `features/auth/`, `features/messages/` and `app/` files | **The scope is wrong.** `features/learner/schools/SchoolPanels.tsx:150,182` (LC-001) ships on the real `/learn/schools` but isn't in scope. `const pay = (id) => toast(…)` (`features/access/pricing-parts.tsx:75–77`, LC-003) isn't the matched form. There are 232 matched toast-only handlers in 67 files; 91 handlers in 21 files are statically reachable from real-capable routes |
| **Ratchet** (`:180–196`): `fontSize ≤ 4027`, `borderRadius ≤ 2568`, `pressable ≤ 1576`, `rgba ≤ 1`, `refScale ≤ 43` | Counts can't rise | **Every ceiling equals today's count exactly** (`EV/ds-counts.json`: 4027 / 2568 / 1576 / 1 / 43). It is a freeze, not a target. It ignores spacing (8,541), non-literal font sizes (`fontSize: FS`), `FitScale` and other transforms, local Tab/Button/Card/Stat components, hard-coded menus and badges, and `accessibilityState` |
| One `Image` with a label or `decorative` | Holds | — |

The e2e ratchets work the same way. `e2e/quality-limits.json` (e.g. `/learn/library` tinyText **147**) and `e2e/parity-limits.json` are rewritten from today's counts with `QUALITY_RECORD=1` / `PARITY_RECORD=1`, so a regression can be "fixed" by re-recording.

### 2.4 Scaled reference layouts (AX-008)

The 43 `RefScale` plus 6 `FitScale` canvases exist because the designs were **raster screenshots**, and the acceptance bar was to reproduce them pixel for pixel. `RefScale.tsx:7–10`: "Lays its children out at the reference design's width (1536px …) and scales the result … so desktop pages keep the reference's exact proportions". `features/portal/tokens.ts:36–39`: "The references are about 1,180px wide with small type; this is that layout at 1.3×." The pages are laid out once, at the screenshot's width, then shrunk with a transform. So text drops to 6–10 px, browser zoom is cancelled, and click areas need the `--ui-scale` CSS patch. Where they are: 12 teacher routes, 5 learner routes, `/plans` (`PricingDesk`/`PricingPhone`), sign-in and sign-up (`FitScale`), `LightFrame` (Live, Library, Schools, Apply, Careers, Plan, Video Lessons), the school frames (`PortalScreen`, `AcademicsFrame`), universities. The project memory lists "rebuild the 35 RefScale canvases" as an open plan item ("Design 2").

### 2.5 The six visual languages (VD-001) mapped to code

| # | Language (Agent 11) | Code that draws it | Its own menu? |
|---|---|---|---|
| 1 | Learner top-bar shell | `components/shell/LearnerChrome.tsx` (`LearnerHeader`, `LearnerSidebar`) + `components/ui/screen.tsx` `Screen`/`PageHeader` | `lib/navigation.ts navFor('learner')` ✔ |
| 2 | Sidebar shell (teacher, parent, school, staff) | `components/shell/Sidebar.tsx` + `TabBar.tsx` + `Screen` | `navFor` ✔ |
| 3 | Scaled reference frames (Live, Library, Schools) | `features/learner/frame/LightFrame.tsx` → `RefScale`; route files such as `app/(app)/learn/library/index.tsx` | Uses the learner shell, but draws at scale |
| 4 | School Network navy rail | `features/network/NetworkFrame.tsx` (rail, top bar, search, avatar menu); chosen in `AppShell.tsx:62` (`networkPage`) and `lib/live-designs.ts` | Own sections (`lib/network/frames.ts`) |
| 5 | Designed school-admin frames | `features/portal/PortalFrame.tsx` (`SchoolDesk`, `SchoolTopBar`, `PortalTabBar`), `features/school/kit/AdminKit.tsx` (`AdminDesk`), `features/school/academics/AcademicsFrame.tsx`, `features/school/accounting/BooksFrame.tsx` | **Yes, 3 hard-coded school menus** (`AdminKit.tsx:21–38`, `academicsShape.ts:9…`, `BooksFrame.tsx:13–41`), plus phone `schoolTabs()` in `PortalFrame.tsx:414–431` |
| 6 | Pricing shell | `features/access/PricingDesk.tsx` / `PricingPhone.tsx` (+ `features/learner/plan/*`), `RefScale` | Own sidebar; old logo lockup |
| + | Editorial accents | `features/messages/*` (navy hero, gold rule, `Button variant 'accent'`); `features/public/curriculums/*` | — |

On top of these, there are design-build-only frames: `components/shell/PortalScreen.tsx`, the teacher frame (`features/teacher/frame/*` + `TeacherTabBar.tsx`, whose own menu has `badge: 3`), the Command frame (`features/command/kit/CommandFrame.tsx`, with its own menu and `badge: 47`), `FinKit FinDesk` and `HomeFrame` (learner). **Menus are defined in at least 10 places** (`lib/navigation.ts`, `TabBar.tsx`, `PortalFrame.tsx`, `AdminKit.tsx`, `academicsShape.ts`, `BooksFrame.tsx`, `TeacherTabBar.tsx`, `CommandFrame.tsx`, `FinKit.tsx`, `LearnerNetworkHome.tsx`, plus fixtures in `mock/portal.ts` and `mock/learner-home.ts`). Only `navFor` knows which pages a real build serves.

---

## 3. Sample versus real architecture

### 3.1 How it works

- **Build switches** (`lib/mock.ts`): `EXPO_PUBLIC_MOCK_DATA` (fake API and sign-in), `EXPO_PUBLIC_DESIGN_DATA` (real API with sample pages), `EXPO_PUBLIC_DESIGN_SOURCE=database` (sample pages loaded from `maple_design` through `GET /api/v1/design/pages/`). Together with the real build, that is **four run modes** of one codebase. `metro.config.js` swaps `@/mock` for an empty module unless a switch is on.
- **`mockData()`** returns the fixtures or `null`. Each route decides what to draw from that value:
  - **`PreviewScreen`** (`features/preview/PreviewScreen.tsx:45–52`): with no mock data it renders "Coming soon".
  - **`CommandRoute`** (`features/command/kit/CommandRoute.tsx:14–24`): sample `Desk`/`Phone`, or "Coming soon". It has no live option at all.
  - **`AdminRoute`** (`features/school/kit/AdminRoute.tsx:24–36`): sample `Desk`/`Phone`, the optional `live` page, or "Coming soon".
  - **`InfoPage`** (`features/public/info/InfoPage.tsx:32`): the page **text** comes from `mock.publicPages.infoPages`. With no mock data it renders "Coming soon".
- **`isLiveDesign(path)`** (`lib/live-designs.ts`): a hand-kept list of 8 paths and 2 prefixes. It tells `AppShell` that a real page draws its own frame.
- **`navFor(portal, mock)`** (`lib/navigation.ts:221–224`) hides `preview` items in real builds and, in sample builds, sends some items elsewhere (`designHref`: Fees → `/admin/finance/fees`, Library → `/admin/library`, Curriculum → `/command/curricula`). **The menus themselves fork by build.**

### 3.2 Measured (`EV/route-branching.tsv`)

| Route-file kind (164 files, layouts excluded) | Count |
|---|---|
| `CommandRoute` (always "Coming soon" in real builds) | 31 |
| `AdminRoute` without `live` / with `live` | 9 / 7 |
| `InfoPage` (content stored as sample data) | 5 |
| `PreviewScreen` only / with `mockData()` / with `mockData()` and a `Live*` | 19 / 44 / 5 |
| `mockData()` with a `Live*` (two implementations in one file) | 15 |
| `mockData()` only, `DESIGN_DATA` flag only | 3, 1 |
| No branching (plain, `Live*` only, `Redirect`) | 19 + 1 + 5 |
| **Routes that branch on sample data** | **139 of 164 (85%)** |

- `mockData()` is called in **86 files**. `@/lib/mock` is imported by **92**, and `@/mock` (types or values) by **179** files outside `mock/`.
- **Design-only routes: 108.** Real-capable routes: 56 (Agent 1 measured 112 "Coming soon" at run time; the static count differs because some mixed routes still fall back).
- **Code reachable only from design-only routes: 361 non-mock files, 70,532 lines, 53% of the 132,014 non-mock source lines** (`EV/design-only-code.txt`): `features/command` 17,685, `features/learner` 16,332, `features/teacher` 15,873, `features/public` 5,022, `features/school` 4,532. Route files import these views **statically**. A real build therefore bundles them and then renders "Coming soon" (CommandRoute receives `OverviewDesk` and `OverviewPhone` as props). On the web they arrive as route chunks: FP-008 found `/learn/careers` at 652 KB and `/learn/plan` at 596 KB. Natively they are in the single bundle.
- **Two implementations per page.** There are 19 `Live*.tsx` components and 12 `lib/**/live*.ts` adapters, plus `*-from-api.ts` mappers (`lib/library/hub-from-api.ts`, `lib/classes-hub/hub-from-api.ts`, `lib/network/from-api.ts`). The memory rule "build the designed sample view first, then the real build draws that same view on API data" (`memory/maple-real-pages-use-designs.md`) produces, per page: a fixture shape, a sample view, an API-to-fixture adapter, often a second real view, and a parity test. The sample shape becomes the de-facto contract, while `openapi/maple.yaml` is the real one. Example: `app/(app)/learn/library/index.tsx:127–139` picks between `LibraryView` on `mock.learner.libraryHub` and `LiveLearnerLibrary` (adapter plus the same view). The phone view reads `hub.continue[0]` (`:159`) because fixtures always have an entry, and an empty real library crashes it (**RT-001**).
- **Content stored as fixtures.** Terms, Privacy, About, Pricing and For Teachers are `mock.publicPages.infoPages` (`app/terms.tsx` → `InfoPage page="terms"`). The legal text is treated as sample data and removed from real builds, which is the direct cause of **RT-003**, and of SP-001 for `/welcome` and `/about`. Curriculums was rescued only by moving its copy out of `mock/` (memory, "copy moved out of mock (real builds show it)").
- **"Coming soon" used as a generic fallback.** `app/(app)/plans.tsx:14` shows `PreviewScreen` when `access` is null, so a parent's missing plan, a load failure and a missing feature all look the same (RT-002 `/plans` for parents, VD-011).

### 3.3 Sample-only behaviour that leaks into real builds

| Leak | Where | Defect |
|---|---|---|
| Toast claims success, no API call | `SchoolPanels.tsx:150,182` on real `/learn/schools` | LC-001 |
| "(Sample payment.)" / "(Sample.)" text and a fake extension request | `features/access/pricing-parts.tsx:75–77` on real `/plans` | LC-003 |
| Hard-coded `badge: 3` and links to design-only pages | `PortalFrame.tsx:392` (parent phone tabs on real `/network`), `TeacherHomeViews.tsx:22`, `CommandFrame.tsx:354` (`badge: 47`) | PC-004, RT-012 |
| Hard-coded bell dot | `components/shell/LearnerChrome.tsx:110` | LC-006 |
| Invented figures 50,000+ / 500+ / 10,000+ | `features/auth/SignInPanel.tsx:21–23`, `SignUpPanel.tsx:21–23` | SP-006, VD-003 |
| A sample schedule inside a component | `features/teacher/calendar/ScheduleLiveModal.tsx` (679-line function) | FP-008 |
| "Design preview" wording behind a flag in shipped files | `Sidebar.tsx:63`, `SignInCard.tsx:208`, `BillingDialogs.tsx:83`, `welcome.tsx:27` | (guarded by flags; listed as risk) |

**`check:no-mock` doesn't cover any of these.** It searches the export for one sentinel string from `src/mock/index.ts` (`scripts/check-no-mock.mjs:15`). Sample data written into components, design views, and sample wording all pass. It proves the fixture module is absent, not that the real build is free of sample behaviour. `docs/design-database.md:24` claims more than that.

---

## 4. Routing, shells and state: root causes

### 4.1 One shell with 24 flags, two frame systems, and a design-only layout frame (FP-005, RT-012, SC-009, VD-001, VD-014)

`components/shell/AppShell.tsx` derives **24 boolean constants** from the portal, path, width, build and access state (`learnerFrame`, `parentFrame`, `schoolFrame`, `teacherFrame`, `design`, `liveRoom`, `designed`, `layout`, `ownFrame`, `learnerChrome`, `centred`, `teacherRef`, `refScreen`, `portalTabs` …). From them it picks one of **5 phone tab bars** (`TabBar`, `PortalTabBar` with `PARENT_TABS`/`schoolTabs()`, `TeacherTabBar`, `commandTabs`) and whether a page draws its own frame. Key lines:
- `:82` `designed = (design || isLiveDesign(path)) && !locked`: in real builds a page switches to its own frame **as soon as it is added to `LIVE_DESIGN_PATHS`**. So wiring a page to the API changes its shell (FP-005).
- `:85` `layout = design && !locked ? layoutFrame(portal, path) : null`, commented "Design builds only for now". The layout-level frame (`PortalScreen`) that keeps one frame per portal **is switched off in the build customers get**.
- `:118` `portalTabs = designed ? (… portalTabsFor(portal, path)) : null`: on live-design pages the phone tab bar becomes the design's hard-coded tabs (RT-012, PC-004).
- Each designed frame draws its **own menu constant**, so moving to a live-design page swaps the menu (SC-009: three school menus; FP-005: "learner's menu items are not on the page"; TC-025: the teacher's network isn't in the teacher menu).
- The footer is decided in `PageScroll.tsx` by an exclusion list, not by the shell (VD-004).
- There is no shell-level page contract for document title (`+html.tsx:18` is static, AX-003), landmarks (AX-004) or an h1 (RT-017, AX-019), so every frame does it differently or not at all.

The navigation e2e test "each portal's pages keep the portal's own tab bar" (`e2e/navigation.spec.ts:212`) **passes**, because it runs on the sample build, where `design` is true and `PortalScreen` frames every page. The real-build branches are never tested (section 6).

### 4.2 "Who is this?" defaults to a learner (RT-005, FP-003, RT-013, AX-015)

`lib/portal-context.tsx:44` (`me.data ? portalsFor(me.data) : ['learner']`) and `lib/access/use-role.ts:13` (`{ portals: ['learner'], … }`) have **no pending state**. Until `/auth/me/` answers, every staff page renders the learner chrome, `canOpen` refuses the page (`AppShell.tsx:44`) and `useAccess` asks `payer=learner` (403). One missing `pending` value causes four defects.

### 4.3 The role guard allows by default and is copied by hand (RT-004, RT-006, AX-015)

`lib/access/roles.ts:52` (`if (!area) return true`): any path outside `/command/ /admin/ /teach/ /family/ /learn/` is open to every role. The URL scheme doesn't encode ownership for `/network/teaching`, `/new-assignment`, `/marks/`, `/register/` or `/learners/`, so the `['/network/school', LEADERS]` rule can never run. The guard draws an overlay over a page that **stays mounted** (`AppShell.tsx:146–155`, "The navigator always stays mounted"), so a forbidden page still fetches and is still reachable by keyboard (RT-006, AX-015). The role groups are hand-copied in **six places**: `api/internal/roles/roles.go` ("Keep in sync with mobile/src/lib/roles.ts"), `mobile/src/lib/roles.ts` (3 sets), `lib/access/roles.ts` ("Mirrors api/internal/roles"), `lib/navigation.ts:50` ("Matches the Go API's roles"), and `lib/finance/fees.ts:8`. Nothing checks that they agree. `api/internal/roles` has no tests.

### 4.4 TanStack Query

- **Good:** 61 `useQuery` calls and 120 typed API calls live in `lib/**/queries.ts`. Features and routes have 0 `useQuery` and only 8 direct API calls (auth links, invite, set-up, Academics).
- **Weak:**
  - Query keys are inline string arrays in 28 families. There is no key factory, and invalidation is by family prefix (`['finance']`, `lib/finance/queries.ts:67,132`).
  - `QueryClient` sets only `retry: 1` (`app/_layout.tsx:33`), so `staleTime` is 0 and every mount refetches (FP-009).
  - **Only 6 queries page** through results with `collectPages`. About 40 list reads return `data.results`, the first page only (TC-024; also silent truncation in school counts).
  - **16 copies of `function fail(…)`** in `lib/*/queries.ts`. A network failure throws `TypeError: Failed to fetch` past them, unmapped (LC-010, SP-010).
  - Per-user UI state is kept in memory, not on the server (`lib/messages/marks.ts`, TC-011).
  - Two different definitions of one count ("Questions") in `lib/network/live-learning.ts` (V2-001).

### 4.5 Links

There are **363** imperative `router.push/replace/navigate` calls against **10** `<Link>`, and **127** `as Href` casts plus `as never` on hrefs (e.g. `PortalFrame.tsx:84,453`, `features/command/finance/*`). That disables the `typedRoutes: true` check in `app.json:40`. The results: links that aren't links (no `href`, no Enter, no middle-click: LC-004, RT-011), unchecked targets (RT-018, RT-014), and no single place to add "return to" on sign-in (RT-010).

---

## 5. API and contract

| Question | Finding | Evidence |
|---|---|---|
| Is the app typed from `openapi/maple.yaml`? | **Yes.** `lib/api/client.ts` uses `openapi-fetch` with the generated `paths`. Regenerating `schema.d.ts` gives an identical file. No raw `fetch` outside the client and session | `npx -p openapi-typescript@7.13.0 … -o <scratch>/schema.d.ts`; `diff` = 0 lines |
| Endpoints in code but not in the contract | 5: `PATCH /api/v1/classes/{id}/`, `GET` and `DELETE /api/v1/class-enrollments/`, `POST /api/v1/live-sessions/provision-webinar/` (alias), `GET /api/v1/design/pages/` + `/design/assets/*` (design database only) | `EV/contract-drift.txt` |
| Endpoints in the contract but not in code | None found (after hand-checking the resolver's false negatives) | same |
| Is drift checked in CI? | **No.** CI runs `sqlc diff` (SQL against Go) but neither regenerates the TS types nor compares Go routes with the contract. The sample API (`mock/shared.ts mockApiFetch`, one 677-line function) isn't validated against the contract either. The memory plan item "Logic 2: sample API validated against openapi in CI" is open | `.github/workflows/ci.yml` |
| Error handling | **Consistent in Go:** 242 `httpx.WriteError(w, status, code, detail)` calls and 0 `http.Error`. **Inconsistent in the app:** 16 copies of `fail()`, network errors unmapped | `api/internal/httpx/httpx.go:31` |
| Idempotency | **3 of 93 write operations** take an `Idempotency-Key` (cash/bank payment, checkout, tutor booking). The app has **two patterns**. `lib/finance/queries.ts:155` makes a new key **inside** each mutation call, so every tap is a new payment (PC-001). `lib/classes-hub/live.tsx:109` keeps a key per tutor until it settles, which is correct. Creating assignments, conversations, family messages, lessons, invoices and class billing has no key and no server de-duplication (TC-002, SC-002) | grep `Idempotency-Key` |
| Invariants in the database | Invoices have no `paid ≤ total` check and no uniqueness per (learner, fee item, term). Attendance keeps the Django baseline's `UNIQUE (student_id, record_date)` (`db/baseline/legacy_schema.sql:1195`), one mark per learner per day across every class and school (TC-005, SC-004) | `db/migrations/00003_school_finance.sql:84–101` |
| Authorisation placement | **There is no central policy.** Each module builds its own "who is asking": **9 `Viewer` types** (family, library, finance, school, reports, timetable, netfeed, lessons, livesessions), each with its own `viewer()` that queries role groups. Role strings are compared inline (`user.Role == "parent"`, `v.Role == "admin"`) in 34 places in handlers and 12 in stores. **Entitlements are never consulted**: `internal/access` is imported only by `cmd/maple-api/main.go` to mount its read endpoint (LP-006). There is no admin module (SP-017); moderation endpoints exist in `netfeed` | `grep -rn "type Viewer"`, `grep "internal/access\""` |
| Rate limiting | One in-memory, per-instance, per-IP fixed-window limiter (`internal/httpx/ratelimit.go`). It counts **every** request, successes included, and is applied to 14 routes (login 10/min, signup, links, messages, network writes, careers, webhooks). Every other write is unlimited. Behind a school's NAT, one classroom shares one bucket (SP-009). `prune` has 0% coverage | `grep RateLimit(` |
| Auth middleware | One `identity.RequireUser` used by every module (good). Token revocation on password reset is missing (SP-007, LP-011) | `internal/identity/handler.go:185` |
| Migrations | Good discipline: 19 numbered goose migrations, each with Up and Down, plus an advisory lock (`postgres.Migrate`). **But 9 of them (00011–00019) are uncommitted**, and the base schema is the inherited Django dump (2,070 lines) | `api/db/migrations/` |
| Design data in the production binary | `internal/designpages` and `internal/network/sample` are compiled into `cmd/maple-api`. They are guarded by `DESIGN_PAGES`, which `config.go:144–149` refuses in production and on any database not named `*_design`. Acceptable, but it is sample data in the shipped server | `cmd/maple-api/main.go:109–112` |

---

## 6. Quality gates

### 6.1 Command results

| Command | Result | Time |
|---|---|---|
| `npx tsc --noEmit` | **Pass** (exit 0) | 15.6 s |
| `npx expo lint` and `eslint src -f json` | **Pass**: 0 errors, **0 warnings** over 1,039 files. The config is `eslint-config-expo` defaults only (no a11y, import-boundary or complexity rules) | 2.5 s |
| `npx jest --coverage` (default scope) | **Pass**: 160 suites, 1,125 tests. Coverage **94.04% statements / 83.27% branches / 95.31% functions / 94.66% lines**, but over only the **778 files the tests load, 592 of them mock image stubs** | 17 s |
| `npx jest --coverage --collectCoverageFrom='src/**'` (every source file) | **Pass**. Coverage **16.83% statements / 12.64% branches / 13.53% functions / 15.16% lines** over 875 files | 25 s |
| `npm run check:no-mock` | **Pass** ("No mock data in the deployment build"). It checks one sentinel string (section 3.3) | 56 s |
| `go vet ./...` | **Pass** | 1.3 s |
| `MAPLE_TEST_DATABASE_URL=… go test -count=1 -cover ./...` | **Pass**, every package. Per package 42.6–95.2%. **0%**: `cmd/maple-api`, `cmd/seed-network`, `platform/schoolday`, `testkit`, `httpx` (no direct tests). With `-coverpkg=./internal/...`, total **72.3%** of statements, generated `dbgen` excluded | 15 s |

### 6.2 Coverage by area (all source; `EV/coverage-by-area.tsv`)

| Area | Files | Files at 0% | Statements covered |
|---|---|---|---|
| `app/` (routes) | 167 | **167** | **0%** |
| `components/ui` (the shared library) | 9 | 9 | **0%** |
| `components/shell` (the shell) | 13 | 13 | **0%** |
| `features/teacher`, `network`, `parent`, `auth`, `access`, `messages` | 66 / 10 / 14 / 10 / 7 / 4 | all | **0%** |
| `features/school` / `learner` / `command` | 50 / 118 / 64 | 42 / 99 / 41 | 7.3% / 12.1% / 17.4% |
| `lib/*.ts` (pure helpers) | 61 | 9 | 88.3% |
| `lib/finance` / `access` / `network` / `school` | 5 / 12 / 19 / 12 | | 63.3% / 63.5% / 47.6% / 59.1% |
| Go `internal/*` | 36 packages | 4 | 72.3% overall |

**Of 160 test files, 0 render a component** (no `@testing-library`, no `render(<`). Three are static source scanners (`design-system.test.ts`, `navigation.test.ts`, `landing.test.ts`). The rest test pure functions and adapters on hand-made fixtures. Every view, the shell, the shared components and the hooks' wiring are untested.

### 6.3 CI (`.github/workflows/ci.yml`) and e2e

- **Triggers: pull requests to `main` and pushes to `main` only.** The 27,000 lines of uncommitted work (section 7) have never been through CI.
- **Go job:** `gofmt`, `sqlc diff`, `go vet`, `go test -race` on a fresh Postgres 16. Sound.
- **Mobile job:** `typecheck`, `expo lint`, `jest --ci`, `check:no-mock`, `check:bundle`, then `test:nav`. `test:nav` (`scripts/test-pages.mjs:18`) exports the app with **`EXPO_PUBLIC_MOCK_DATA=true`**, so every browser test runs on the **sample build with a fake API**.
- **e2e specs:**

| Spec | Tests | Build | What it covers |
|---|---|---|---|
| `navigation.spec.ts` | 12 | sample | One frame per portal (school, parent, teacher, learner, Command), phone tab bars, public navbar, Messages, dialog focus |
| `page-quality.spec.ts` | 14 pages × 3 + top-menu test | sample | Text < 12 px and cut labels against re-recordable limits; one h1; no sideways scroll at 320. **`/curriculums` and `/plans` aren't in the list** |
| `visual.spec.ts` | gallery + pages | sample | macOS-only snapshots; **skips on Linux CI** |
| `parity.spec.ts` (uncommitted) | 8 pages × 2 sizes | sample against real | Needs `PARITY_LIVE_URL`, so it **skips in CI**. It asserts that every label the sample shows exists on the live page |

- **What no gate does:**
  - open the real build;
  - crawl for "Coming soon" or dead links;
  - render a screen with empty or `null` API data;
  - double-submit a form;
  - measure fonts or first paint;
  - check bundles for signed-in routes (`check-bundle.mjs:22` checks `/sign-in`, `/welcome`, `/schools/pricing`);
  - check that Go routes match the contract;
  - build or run iOS or Android;
  - run a screen reader or axe.

### 6.4 Would an existing test have caught the earlier P0/P1 defects?

| Defect | Caught by an existing test? | Why not / what would catch it |
|---|---|---|
| LP-001, LP-002 overpayment (P0 at go-live) | No | The finance integration tests (12) don't assert `amount ≤ balance` at record, checkout or settlement. **Missing:** Go property tests on ledger invariants; a DB `CHECK` |
| PC-001 double tap starts two payments | No | `TestCashPaymentsAreIdempotent` proves the *server* honours one key. Nothing tests that the *client* reuses a key per tap. **Missing:** hook test; browser double-click test |
| TC-002 duplicate creates | No | No idempotency on those endpoints; no double-click e2e |
| SC-002 billing a class twice | No | **Missing:** API test plus a uniqueness constraint |
| LP-003 void with bursary | No | Missing case in finance tests |
| LP-004 leader activates any invitee | No | Institutions tests (65%) don't cover consent |
| TC-001 term marks blocked by one published report | No | Reports tests exist; this case is missing |
| TC-007 assignment can't target a class | No | The learning visibility query is tested for school scope only |
| TC-003, TC-006, PC-002, SP-001, SP-002 | No | Missing features or unwired UI. **Missing:** real-build journey tests per role; an unused-hook check would flag `useModerate`/`useModeration` (SP-002) |
| SP-003 under-18 check cosmetic | No | **Missing:** contract test that the register body carries the guardian fields the form collects |
| SP-004 self-registered teacher/school | No, and the tests encode it | `selfServiceRoles` includes teacher and institution |
| SP-007 reset doesn't end sessions | Partly | `TestForgotAndResetPassword` exists but never asserts that the old refresh token is refused. One assertion would catch it |
| SP-009 per-IP limit counts successes | No | `RateLimit` has no direct test of its semantics |
| SP-006, VD-003 invented figures | No | **Missing:** content lint for literal statistics in UI code |
| SP-017 no back office | n/a | Not built |
| **RT-001** Library crash on phones | **No** | No render test with an empty hub. e2e runs on fixtures that always have "continue reading" |
| **RT-002**, RT-003, V1-001 "Coming soon" | **No** | `check:no-mock` passes. No test opens the real build. **Missing:** real-build crawl that fails on any reachable "Coming soon" |
| **LC-001** Send Inquiry / Apply toast | **A test exists but misses it** | The toast guard's `ships()` scope excludes `features/learner/schools/` |
| **LC-003** fake payment | **A test exists but misses it** | The guard matches `onPress={() => toast(` only, not `const pay = () => toast(…)`. No scan for "(Sample" in real-build strings |
| SC-001 invoices with no term vanish | No | `fees-overview` tests use fixtures that always carry a term. **Missing:** fixtures generated from the contract (nullable `term`) |
| SC-004 attendance totals | **A test exists but its fixture is wrong** | `attendance-day` tests assume one mark per class; the API returns the learner's one daily mark for each class |
| **VD-001** six languages, **RT-012** tab bar changes | **A test exists, on the wrong build** | `navigation.spec.ts:82–212` assert one frame and one tab bar per portal on the sample build. The real-build branches (`isLiveDesign`, design frames) aren't run |
| VD-002 pricing 7 px text | No | `/plans` isn't in `page-quality.spec.ts` (only `/schools/pricing`) |
| **AX-001** Curriculums one letter per line | No | `/curriculums` isn't in `page-quality.spec.ts`, and the checks don't detect collapsed columns |
| FP-001, FP-007 empty SSR, 1.7 MB of fonts | No | `check:bundle` measures JS on 3 public pages; no font or first-paint budget |

**Summary:** of 33 P0/P1 defects, **0 were caught**. **5 had a relevant test that was scoped to the wrong build, the wrong files or a wrong fixture** (LC-001, LC-003, VD-001/RT-012, SC-004, SP-007). Missing test types: real-build e2e, component render tests on empty or `null` data, contract-generated fixtures, double-submit tests, ledger property tests, content lint, and perf budgets for signed-in pages.

---

## 7. Technical-debt metrics

| Metric | App (`mobile/src`) | API (`api/`) |
|---|---|---|
| Source files / lines (tests excluded) | 875 / 148,359 (of which `mock/` 79 / 16,345) | 100 / 21,190 (27 generated `dbgen` files excluded) |
| Test files | 160 | Go `_test.go` in 33 packages |
| Files over 800 lines | **7** (6 non-mock, **5 of them `*.styles.ts`** split from their views) | 0 |
| Files over 400 lines | 102 | 4 |
| Functions over 50 / 100 / 200 lines | **328 / 75 / 20** (of 4,399) | 17 / 0 / 0 (of 1,013) |
| Duplicate implementations | Two fee pages (`app/(app)/fees.tsx` plain Screen and `/admin/finance/fees` LiveFees + FeesBoard; SC-008). Four component kits (§2.2). ≥10 menus (§2.5). 5 phone tab bars. 16 `fail()` helpers. Role groups ×6. Access rules in TS and Go (`internal/access/standing.go:3` "mirrors mobile/src/lib/access/trial.ts") | 9 `Viewer` types |
| `any` / `as never` / `as unknown as` / `@ts-ignore` | 2 / 36 / 11 / 0 | — |
| `as Href` route casts | 127 | — |
| `eslint-disable` / `TODO` | 3 / 4 | — |
| Raw `Pressable` against `Tap` | 1,576 / 30 | — |
| Unreachable from any route | 11 files, 1,561 lines. 4 are Metro swaps (false positives); 2 are test-only. **Truly dead: `features/school/community/CommunityViews.tsx` (470, still being edited in the uncommitted set), `features/learner/library/ReaderPage.tsx` (412), `ReaderSide.tsx` (208), `Flashcards.tsx` (223), `components/shell/BrandMark.tsx`**. `mock/school-community.ts` (121) is still bundled into sample builds via `mock/school-admin.ts` | — |
| Exports never referenced | 36. **Telling ones:** `useModerate`, `useModeration` (SP-002: staff can't moderate), `useEnrolBootcamp` (LC-011: can't enrol), `useInterventions`, `PremiumPanel`, `AddEventPanel` | — |
| Exports unused outside their file / only by tests | 330 / 80 | — |
| Hard-coded data in UI | `badge: 3` ×2, `badge: 47`, the bell dot, 6 marketing figures, a sample schedule in `ScheduleLiveModal`, "Ms. Sarah N." voice-note copy in `HomeCards.tsx:248` | — |

**Largest functions:**

| Lines | Function | File |
|---|---|---|
| 679 | `ScheduleLiveModal` | `features/teacher/calendar/ScheduleLiveModal.tsx` |
| 677 | `mockApiFetch` | `mock/shared.ts` |
| 636 | `ClassSpacesDesk` | `features/teacher/class-spaces/ClassSpacesViews.tsx` |
| 633 | `AssignmentDesk` | `features/teacher/assignments/AssignmentViews.tsx` |
| 631 | `SpeedGraderDesk` | `features/teacher/grading/SpeedGraderViews.tsx` |
| 628 | `MasteryHeatmapDesk` | `features/teacher/learners/MasteryHeatmapViews.tsx` |
| 608 | `EarningsDesk` | `features/teacher/earnings/EarningsViews.tsx` |
| 577 | `StorefrontDesk` | `features/teacher/storefront/StorefrontViews.tsx` |
| 540 | `TeacherLibraryDesk` | `features/teacher/library/TeacherLibraryViews.tsx` |
| 475 | `AttendanceDesk` | `features/teacher/attendance/AttendanceViews.tsx` |
| 415 | `VerificationDesk` | `features/teacher/verification/VerificationViews.tsx` |
| 405 | `WhiteboardStage` | `features/teacher/host/WhiteboardStage.tsx` |
| 393 | `HostDesk` | `features/teacher/host/HostViews.tsx` |
| 253 | `PastPaperScreen` | `app/past-papers/[board]/[subject]/[year].tsx` |
| 248 | `ClassroomView` | `features/classroom/ClassroomView.tsx` |

**Largest files:** `mock/shared.ts` 1,419; `ClassSpacesViews.styles.ts` 1,053; `ParentHomeViews.styles.ts` 1,019; `SpeedGraderViews.styles.ts` 979; `StorefrontViews.styles.ts` 946; `TeacherLibraryViews.styles.ts` 905; `PlanViews.tsx` 888. Splitting styles into `.styles.ts` keeps view files under the 800-line rule while the views keep 600-line functions: the rule is met in letter, not in intent.

Route files hold view code instead of wiring a screen (e.g. `app/(app)/learn/library/index.tsx`, 292 lines with 8 local components), so business UI lives in `app/`, untested.

**The uncommitted change set:**
- 208 modified files (+6,703 / −1,117 lines).
- **191 untracked non-audit files, about 20,500 lines of code and data**, including **9 migrations (00011–00019)** and **7 new API packages** (`access`, `bootcamps`, `media`, `netfeed`, `openclasses`, `reminders`, `tutoring`), plus `designpages`, `platform/schoolday`, `network/sample` and `e2e/parity.spec.ts`.
- HEAD `33cd6fb` was committed 7 Nov 08:58; the memory notes say "nothing committed" for several of these steps.

**Risk:** one disk, one branch, no CI run, and a schema change set that can't be reviewed or bisected in pieces.

---

## 8. Docs and memory accuracy

| Document | Claim | Reality |
|---|---|---|
| `STATUS.md` | "the **only** authoritative inventory … this file is reality", "Last verified: 2026-04-22" | It describes the **Django + Vite** system (`src/pages/LoginPage.tsx`, `INSTALLED_APPS`, `manage.py test`). None of it exists. **Misleading**; it should be deleted or rewritten |
| `docs/KNOWN_ISSUES.md` | Issues in `src/contexts/AuthContext.tsx` etc. | The Django-era frontend; obsolete |
| `docs/PILOT.md` | Student, teacher and grading journeys "**verified end-to-end**"; "Registration endpoints are throttled at 20/hour per IP" | Refers to the old stack. The current limiter is per-minute and per-IP (`signup/handler.go:61`). Agents 2–4 found these journeys broken in places (TC-006, TC-007) |
| `README.md` | Go + React Native, contract-typed | **Accurate** |
| `docs/design-database.md:24` | "Deployed app builds carry no sample data (`npm run check:no-mock` proves it in CI)" | It proves one fixture module is absent; sample behaviour and copy still ship (§3.3) |
| `docs/school-network.md:201–203` | "Every page above runs on the API in real builds … Real builds show only real counts in the menu" | The parent phone tab bar on the real `/network` shows a hard-coded "Messages 3" (`PortalFrame.tsx:392`, PC-004) |
| Memory `maple-design-system.md` | "Since 2026-11-06 every colour, radius, type role and control size comes from `constants/maple.ts`"; the guard "fails on … New styles must use tokens" | 4,027 literal font sizes, 2,568 literal radii, 8,541 literal spacings; the ratchets equal current counts |
| Memory `maple-ten-plan.md` | "parity: all 16 pass" | Within re-recordable limits of up to 8 missing labels per page, and only when run by hand: parity skips in CI |
| Memory `maple-real-pages-use-designs.md` | Real pages must be "an exact replica" of the sample | This rule makes the sample, not the contract or the user's job, the acceptance criterion (DS-014) |
| `AppShell.tsx:83–85` comment | "the frame never swaps as you move around the portal. Design builds only for now" | True, and it is the cause of FP-005 in real builds; a "for now" with no plan item |
| Comments describing screenshots | e.g. `HomeFrame.tsx:108` "The page header matching Image 1 …" | The code documents its reference image rather than its behaviour |

The pattern: the internal record says "done", "exact", "proves" and "every". The code shows partly done, sample-shaped and scoped. Anyone planning from these documents, human or agent, will overestimate readiness.

---

## 9. Root-cause map (the core deliverable)

Each shared cause, the code that carries it, and the earlier defects it explains. Fixing a cause should retire every defect in its row. Some defects have two causes, a structural one and a gate that let it through. Those are listed under both, because the gate cause (RC-10) is what lets any of these recur.

| # | Root cause | Where it lives | Defects it explains |
|---|---|---|---|
| **RC-1** | **Sample-first dual implementation.** Each designed page exists as a fixture-fed view, then a real adapter or view. Routes pick between them with `mockData()`. Unbuilt pages fall back to "Coming soon" but stay routed, linked and bundled. Content (legal, about) is stored as fixtures | `lib/mock.ts`, `PreviewScreen`, `CommandRoute`, `AdminRoute`, `InfoPage`, 139 branching routes, `navFor(designHref)` | RT-002, RT-003, V1-001, RT-007, RT-008, RT-014, SP-001, SP-012, SP-013, PC-002, PC-005, PC-011, TC-003, TC-013, TC-016, TC-026, SC-011, SC-015, VD-011, VD-012, FP-008, **RT-001** (views written for always-full fixtures), **SC-001** (fixtures always had a term), LC-005, LC-007, LC-009, LC-022, TC-008, SC-012 |
| **RC-2** | **Parity to the sample is the acceptance bar, so controls are copied before they work.** Sample buttons must exist on live pages; toast stand-ins are kept; screenshot details (badges, dots, numbers, sign-in methods) are copied as constants | memory rules, `e2e/parity.spec.ts`, toast-only handlers (91 reachable from real routes), hard-coded badges and figures | LC-001, LC-002, LC-003, LC-006, LC-013, LC-016, LC-017, LC-018, LC-019, LC-020, TC-014, TC-015, PC-004, PC-008, SC-007, SC-017, SP-006, SP-010, SP-011, VD-003, VD-008, XP-007 |
| **RC-3** | **Each design draws its own frame and menu; the shell chooses with 24 flags; the layout frame is off in real builds.** No shell-level page contract (title, landmarks, h1, footer) | `AppShell.tsx`, `lib/live-designs.ts`, `lib/portal-frame.ts`, `PortalFrame.tsx`, `AdminKit.tsx`, `academicsShape.ts`, `BooksFrame.tsx`, `NetworkFrame.tsx`, `CommandFrame.tsx`, `PricingDesk.tsx`, `PageScroll.tsx` | **VD-001**, VD-002, VD-004, VD-013, VD-014, VD-017, SC-009, SC-005, RT-012, PC-004, PC-007, TC-025, FP-005, FP-012, AX-003, AX-004, AX-019, RT-017, V11-001 |
| **RC-4** | **No "pending" identity**: the portal defaults to learner until `/me` loads | `lib/portal-context.tsx:44`, `lib/access/use-role.ts:13`, `access-context.tsx` | RT-005, FP-003, RT-013, FP-006 (in part), AX-015 (in part), FP-009 (duplicate `/me`) |
| **RC-5** | **Permissions decided in many places**: an allow-by-default client prefix guard; per-view role checks; 9 server `Viewer` types; entitlements not enforced; role groups copied ×6; no admin module | `lib/access/roles.ts:52`, `AppShell.tsx:146`, `api/internal/*/handler.go viewer()`, `internal/access` | RT-004, RT-006, AX-015, TC-004, TC-019, PC-007, PC-008, PC-012, SC-010, SP-004, SP-008, SP-016, SP-017, LP-004, LP-005 (V3-001), LP-006, LP-007 (PC-006), LP-008 |
| **RC-6** | **Four component kits and raw `Pressable` everywhere**, so every control re-implements role, state, focus, keyboard and size; `accessibilityState` is ignored by RNW 0.21 | `components/ui` (a minority), `PortalParts`, `AdminKit`, `CmdParts`/`FinKit`, 1,576 `Pressable` | VD-005, VD-010, AX-002, AX-005, AX-006, AX-007, AX-011, AX-013, AX-014, AX-016, AX-020, AX-021, AX-022, LC-004, TC-021, SC-008 (form part), SC-017, XP-009 |
| **RC-7** | **Token sprawl plus transform-scaled screenshot canvases** | §2.1, `RefScale`, `FitScale`, `PortalScreen` scaling, `--ui-scale` | VD-002, VD-007, VD-009, VD-013, AX-008, AX-012, AX-018, AX-022, XP-003, FP-010 (probable) |
| **RC-8** | **Layout by JavaScript width on first render, and seven breakpoint systems** (the server renders at width 0) | 57 `useWindowDimensions` files, `DESKTOP_MIN 900` vs `Breakpoints.wide 960` vs 1024/1100/1200/1536 | FP-004, RT-015, AX-001 (probable: fresh-load collapse), AX-009, AX-010, SP-014 |
| **RC-9** | **Writes not designed for retries or invariants**: idempotency on 3 of 93 writes; two client key patterns; no submit-once primitive; ledger and attendance rules only in handlers, or inherited from the Django schema | `lib/finance/queries.ts:155`, `finance/store.go`, `db/migrations/00003`, `legacy_schema.sql:1195` | PC-001, TC-002, SC-002, LP-001, LP-002, LP-003, LP-012, TC-001, TC-005, SC-004, SC-006, SC-016, TC-010, TC-012, TC-018, TC-022 / LP-010, LP-009 |
| **RC-10** | **Quality gates aim at the sample build and freeze today's numbers; nothing renders a component** | `scripts/test-pages.mjs:18` (MOCK_DATA), parity skips in CI, sentinel-only `check:no-mock`, 3-page `check:bundle`, ratchets equal to current counts and re-recordable, toast-guard scope, 0 render tests, CI only on `main` | The reason none of the 33 P0/P1s was caught (§6.4), notably RT-001, RT-002, LC-001, LC-003, VD-001, RT-012, AX-001, SC-001, SC-004, FP-001, FP-007, FP-008 |
| **RC-11** | **Per-module data-layer habits**: 16 `fail()` copies, network errors unmapped, first-page-only lists, `staleTime 0`, inline keys, per-user state in memory, two definitions of a count | `lib/*/queries.ts`, `lib/api/pages.ts`, `app/_layout.tsx:33`, `lib/messages/marks.ts`, `lib/network/live-learning.ts` | LC-010, SP-010, RT-009, TC-024, TC-011, TC-023, FP-009, V2-001, LC-008 (fixed default level, same pattern), LC-021 |
| **RC-12** | **Navigation by `router.push` with route casts** (363 calls, 10 `<Link>`, 127 `as Href`) | features and routes | LC-004, RT-011, RT-010, RT-016, RT-018, RT-014 (in part), LC-012, PC-010, TC-009 |
| **RC-13** | **An orphaned data layer and dead code**: hooks with no UI, unreachable views still edited | `useModerate`, `useModeration`, `useEnrolBootcamp`, `useInterventions`, `CommunityViews.tsx`, `Reader*.tsx` | SP-002, LC-011, SP-018, LC-014 (probable), the dead community code the brief names |
| **RC-14** | **The web delivery pipeline has no owner**: empty signed-in SSR waiting for session restore, five TTF fonts preloaded, lazy routes with no transition or prefetch, `expo serve` uncompressed, refresh token in `sessionStorage` | `app.json web.output: server`, `lib/fonts/inter.ts`, `lib/menu-nav.ts`, `token-store.web.ts` | FP-001, FP-002, FP-007, FP-011, XP-005, XP-006 |
| **RC-15** | **One generic per-IP limiter, and no session revocation model** | `httpx/ratelimit.go`, `identity` | SP-009, SP-007, LP-011, SP-015, SP-019 (in part) |
| **RC-16** | **Internal docs and memory overstate the state of the system**, so plans are made against a picture that isn't true | §8 | Process cause behind the scale of RT-002, VD-001 and the parity drive |

Not mapped to a shared cause (product or content decisions, or local bugs): SP-003 (a policy gap: guardian data isn't modelled), SP-005, LC-015, TC-017, TC-020, SC-003, SC-013, SC-014, PC-003, PC-009 (time zone), PC-013, PC-014, VD-006, VD-015, VD-016, RT-001's direct guard, XP-001, XP-002, XP-004, XP-008, AX-017, AX-023, FP-006 (footer part), LP-012 (the product's refund model).

---

## 10. Defects

### DS-001 · P1 · Every designed page exists twice, and 139 of 164 routes branch on sample data at run time
- **Portal / route:** all; 139 route files (`EV/route-branching.tsv`).
- **Component:** `lib/mock.ts` `mockData()`; `features/preview/PreviewScreen.tsx`; `features/command/kit/CommandRoute.tsx`; `features/school/kit/AdminRoute.tsx`; `lib/navigation.ts:221–224`; `lib/live-designs.ts`.
- **Description:** each page is a sample view on fixtures plus, sometimes, a real view or adapter. Real builds render "Coming soon" for 108 route files but keep them routed, linked and bundled. Views are written against fixtures that are always full, so real empty or `null` data breaks them.
- **Steps to reproduce:** `node EV/scripts/routes.mjs src/app`; open `app/(app)/learn/library/index.tsx:127–160` (two branches; the phone view reads `hub.continue[0]`).
- **Expected:** one view per page, fed by one typed data source. Pages without an API aren't routed or linked in real builds.
- **Actual:** two implementations; 70,532 lines reachable only from design-only routes; 86 files call `mockData()`.
- **Evidence:** `EV/route-branching.tsv`, `EV/design-only-code.txt`.
- **Platforms:** all four (shared code). Measured statically; web chunk sizes confirmed by FP-008. Native bundle size not measured.
- **Root cause:** verified. The process rule "build the sample view first, then wire the real one" (`memory/maple-real-pages-use-designs.md`).
- **Impact:** RT-002, RT-001, SC-001, FP-008 and the other RC-1 defects. Every feature costs two to four artefacts (fixture, view, adapter, parity entry), and the two drift.
- **Recommended fix:** make the API contract the only data shape. Generate sample data **as API responses** (fixtures typed by `components['schemas']`, served by a mock transport behind `openapi-fetch`), so sample builds run the same views and adapters as real ones. Delete `PreviewScreen`'s "Coming soon" route mode: unbuilt routes leave the real router (a build-time route manifest), and their links are removed. One view per page on all four platforms.
- **Acceptance test:** `rg "mockData\(" src -g '!lib/mock.ts'` returns 0. A real-build crawl finds 0 "Coming soon" and 0 links to unserved routes. The sample build differs from the real build only in the transport.

### DS-002 · P1 · Product content is stored as sample data, so real builds lose it
- **Portal / route:** public `/terms`, `/privacy`, `/about`, `/pricing`, `/teachers`.
- **Component:** `features/public/info/InfoPage.tsx:28–33` (`mock.publicPages.infoPages`); `app/terms.tsx`, `app/privacy.tsx`.
- **Description:** the legal and about copy lives in `src/mock`, which Metro strips from deployment builds, so those pages show "Coming soon".
- **Steps to reproduce:** read `app/terms.tsx` → `InfoPage page="terms"` → `if (!mock) return <PreviewScreen …>`.
- **Expected:** content in a content module or CMS, shipped in every build.
- **Actual:** stripped. Explains RT-003 and SP-001 (`/welcome`, `/about`).
- **Evidence:** file references above.
- **Platforms:** all four.
- **Root cause:** verified.
- **Impact:** users agree to terms they can't read on a children's platform (RT-003).
- **Recommended fix:** move real content to `src/content/` (typed, reviewed, versioned) and keep `mock/` for records only. Add a test that every public route renders without mock data.
- **Acceptance test:** `/terms` and `/privacy` render their full text in a deployment export (web) and in Expo Go (iOS, Android), with no mock switch.

### DS-003 · P1 · The shell picks frames from 24 flags; designs carry their own menus; the one-frame layout is off in real builds
- **Portal / route:** all signed-in pages; live-design paths (`/network*`, `/admin/academics`, `/admin/finance/fees`, `/learn/schools`, `/learn/apply`).
- **Component:** `components/shell/AppShell.tsx:59–118`; `lib/live-designs.ts`; `lib/portal-frame.ts`; frames and menus listed in §2.5.
- **Description:** real builds switch a page to its design frame when it is added to `LIVE_DESIGN_PATHS`. `PortalScreen` (one frame per portal) runs only when `design` is true (`:85`). The phone tab bar becomes the design's hard-coded tabs (`:118`). At least 10 menu definitions exist.
- **Steps to reproduce:** read `AppShell.tsx:82–118`. In a real build, go from `/` to `/network` as STUDENT, or from `/admin/rosters` to `/admin/academics` as INSTITUTION (Agent 8's filmstrips).
- **Expected:** one shell per portal whose menu comes from `navFor`; pages render content only.
- **Actual:** different frames, menus and tab bars within one portal.
- **Evidence:** code above; FP-005, SC-009 and RT-012 evidence.
- **Platforms:** seen on web desktop and phone (earlier agents); Android shows the school tab-bar swap (Agent 10). iOS: same code path, not checked.
- **Root cause:** verified.
- **Impact:** VD-001, SC-009, RT-012, PC-004, FP-005, TC-025, and the RC-3 rows.
- **Recommended fix:** one `PortalShell` per portal, drawn in the Expo Router `(app)/_layout.tsx` group layout, with header, sidebar or tab bar from `navFor(portal)` filtered by served routes and role. Delete the menus inside frames. Designed pages export content only. School Network gets a secondary in-page nav. Remove `isLiveDesign` and `ownFrame`. Native uses the same layout component with a native tab bar.
- **Acceptance test:** for every route of each portal, the shell's DOM signature (web) and accessibility tree (native) are identical. Every `navFor` item is reachable from every page. A real-build version of `navigation.spec.ts` passes.

### DS-004 · P2 · The signed-in identity has no "pending" state
- **Portal / route:** teacher, parent, school and staff pages on cold load or refresh.
- **Component:** `lib/portal-context.tsx:44`, `lib/access/use-role.ts:13`.
- **Description:** both fall back to the learner until `/auth/me/` loads, so the shell draws learner chrome, refuses the page and asks for the learner's plan.
- **Steps to reproduce:** read the two lines; RT-005 and FP-003 filmstrips.
- **Expected:** `portal: 'pending'`; a neutral skeleton frame; no role checks and no access query while pending.
- **Actual:** see RT-005, FP-003, RT-013.
- **Evidence:** as cited.
- **Platforms:** web confirmed (earlier agents); native shares the code (unconfirmed).
- **Root cause:** verified.
- **Impact:** RC-4 rows.
- **Recommended fix:** a single `useSession()` returning `{status:'pending'|'signed-out'|'ready', me}`. Every consumer (`usePortal`, `useWho`, `useAccess`, `AppShell`) gates on it.
- **Acceptance test:** throttled refresh of `/admin/attendance`: no "Learner" label, no lock notice, 0 4xx requests, one `/auth/me/`.

### DS-005 · P2 · The client role guard allows by default, keeps forbidden pages mounted, and copies role groups by hand
- **Component:** `lib/access/roles.ts:27–52`; `AppShell.tsx:146–155`; the role sets in §4.3.
- **Description:** paths outside the five area prefixes are open to everyone. The forbidden overlay sits over a mounted page that keeps fetching. Six hand-kept copies of the role groups.
- **Steps to reproduce:** `canOpen('/network/teaching', learnerWho) === true`; RT-004 screenshots.
- **Expected:** deny by default; a route-to-role table generated once (from the server or a shared JSON) and used by menus, the guard and the server.
- **Actual:** RT-004, RT-006, AX-015.
- **Platforms:** all four.
- **Root cause:** verified.
- **Recommended fix:**
  - Put every route under its portal's segment (`/teach/network`, `/teach/assignments/new` …) or annotate each route file with its required capability, and deny by default.
  - Don't render the page's children while forbidden.
  - Have the API return the caller's capabilities in `/auth/me/` (`can: ['assignments.create', …]`) and derive the client groups from it.
- **Acceptance test:** a table-driven unit test over every route file × every role. RT-004's routes show the notice and make 0 API calls on web, iOS and Android.

### DS-006 · P2 · Four component kits; the shared library is a minority
- **Component:** §2.2.
- **Description:**
  - 1,576 raw `Pressable` against 30 `Tap`.
  - 86 files hand-build tabs against 2 importing `Tabs`.
  - 141 of 144 files with inline buttons never import `Button`.
  - 163 local cards and 67 local stat tiles.
  - Parallel kits in `PortalParts`, `AdminKit`, `CmdParts`/`FinKit`.
- **Steps to reproduce:** `node EV/scripts/handrolled.cjs src`.
- **Expected:** one kit; feature code composes it.
- **Actual:** each accessibility, focus or size fix must be repeated per file.
- **Evidence:** `EV/handrolled-components.json`.
- **Platforms:** all four.
- **Root cause:** verified (screenshot-by-screenshot porting, per the memory).
- **Impact:** RC-6 rows (AX-002, AX-006, VD-010 …).
- **Recommended fix:**
  - Promote one `Button`, `Tabs` (roving focus; `aria-selected`), `Card`, `KpiCard`, `Select`, `Field`, `Table` and `ListRow` into `components/ui`, built on `Tap`, using RN ≥0.71 `aria-*` props (they work on RNW, iOS and Android).
  - Codemod `PortalParts`, `AdminKit` and `CmdParts` to re-export or wrap them, then delete the kits.
  - Ban `Pressable` outside `components/ui` with an ESLint `no-restricted-imports` rule (not a count).
- **Acceptance test:** `Pressable` imports outside `components/ui` = 0. `role="tab"` set outside `Tabs` = 0. axe `aria-required-attr` = 0 on the real build.

### DS-007 · P2 · Two type, spacing and radius scales; a laundered palette; spacing ungoverned
- **Component:** `constants/maple.ts`, `constants/theme.ts`, `constants/palette.ts`, `features/*/tokens.ts`.
- **Description:** §2.1. `Palette` (121) and `Overlay` (93) are literal colours given names. 8,541 literal spacings against 386 token uses. `Colors.dark` is unused.
- **Steps to reproduce:** `node EV/scripts/ds-counts.mjs src`.
- **Expected:** one scale per dimension, a small semantic palette, and lint rules that reject literals.
- **Actual:** VD-007, VD-010, AX-012, AX-013.
- **Evidence:** `EV/ds-counts.json`.
- **Platforms:** all four.
- **Root cause:** verified.
- **Recommended fix:**
  - Delete `theme.ts Type`, `Spacing` and `Radius` (alias them to `TypeScale`, `Space` and `Radii` first).
  - Collapse `Palette` to the semantic colours the screens need (each entry used ≥3 times or justified) and map the rest to `Maple`.
  - Add ESLint rules (`no-restricted-syntax` on numeric `fontSize`/`borderRadius`/padding literals in style objects).
  - Lower the ratchet ceilings with each migration, toward 0.
- **Acceptance test:** literal `fontSize` = 0 outside `components/ui` and token files; `Palette` ≤ 20 entries; the design-system test asserts that one scale per dimension exists.

### DS-008 · P2 · Transform-scaled screenshot canvases (43 `RefScale`, 6 `FitScale`, `PortalScreen`, pricing)
- **Component:** `features/public/home/RefScale.tsx`, `features/auth/AuthChrome.tsx:66`, `components/shell/PortalScreen.tsx`, `features/access/PricingDesk.tsx`, `features/learner/frame/LightFrame.tsx`.
- **Description:** layouts are drawn at the screenshot's width and shrunk with a transform (§2.4).
- **Steps to reproduce:** `rg -l "<RefScale" src`.
- **Expected:** responsive layout with flex, `maxWidth` and wrapping; no transform scaling.
- **Actual:** AX-008, VD-002, VD-007 P8, AX-022, and the `--ui-scale` CSS workaround.
- **Platforms:** web confirmed (Agents 9 and 11). Native `RefScale` uses an RN transform, so text likely shrinks there too (not checked).
- **Root cause:** verified (the code comments state the purpose).
- **Recommended fix:**
  - Interim: `Math.max(1, scale)`, and drop `FitScale`'s height term.
  - Then rebuild each canvas on `components/ui` layout primitives (a `PageGrid` with 12/8/4 columns at the three breakpoints).
  - Remove `--ui-scale`.
- **Acceptance test:** `<RefScale` and `<FitScale` count = 0; `page-quality` tinyText = 0 on all real routes at 320, 1024 and 1440; text grows ≥1.9× at 200% zoom.

### DS-009 · P1 · Quality gates guard the sample build and freeze today's numbers
- **Component:** `scripts/test-pages.mjs:18`; `e2e/parity.spec.ts` (skips without `PARITY_LIVE_URL`); `scripts/check-no-mock.mjs:15`; `scripts/check-bundle.mjs:22`; `design-system.test.ts:157–196`; `e2e/*-limits.json`; `.github/workflows/ci.yml` triggers.
- **Description:**
  - Every browser test exports with `EXPO_PUBLIC_MOCK_DATA=true`.
  - `check:no-mock` looks for one sentinel.
  - The bundle budget covers three public pages.
  - Ratchets equal current counts and can be re-recorded with an environment variable.
  - The toast guard's scope excludes the shipped feature files.
  - CI runs only for `main`.
- **Steps to reproduce:** read the cited lines; compare `EV/ds-counts.json` with the ceilings.
- **Expected:** the build customers get is the one tested; limits trend to targets; CI on every push.
- **Actual:** 0 of 33 P0/P1 caught; 5 had a test scoped wrongly (§6.4).
- **Evidence:** §6.
- **Platforms:** process (all).
- **Root cause:** verified.
- **Recommended fix:**
  - Add a **real-build job**: start Postgres and seed it from the contract-typed sample (DS-001), run the API, export the app without mock switches, and run the navigation, page-quality and a crawl (no "Coming soon", no dead links, no `pageerror`) as each role.
  - Make `check:no-mock` scan for sample markers ("(Sample", "Design preview", fixture names) and for `mock/` module ids.
  - Add signed-in routes to `check:bundle`.
  - Remove the `*_RECORD` rewrite from CI paths, and store limits with an owner and a target date.
  - Run CI on every branch push.
  - Add an EAS or `expo prebuild` iOS and Android build smoke.
- **Acceptance test:** CI fails on a branch that adds a toast-only button in any reachable file, a "Coming soon" link, or a new literal font size.

### DS-010 · P1 · No component is ever rendered in a test; reported coverage hides it
- **Component:** `mobile/package.json` `jest` (no `collectCoverageFrom`); 160 test files.
- **Description:** tests exercise pure helpers on hand-made fixtures. The default coverage report (94%) covers only loaded files, mostly image stubs. True statement coverage is 16.8%, and 0% for routes, the shell and the shared components.
- **Steps to reproduce:** `npx jest --coverage --collectCoverageFrom='src/**/*.{ts,tsx}'` (`EV/jest-all-src.txt`).
- **Expected:** render tests for every shared component and every real screen in loading, empty, error, `null`-field and full states, on contract-shaped data.
- **Actual:** none. RT-001 (empty hub crash), SC-001 (`term: null`), SC-004 (wrong fixture) and RT-009 (bare errors) went undetected.
- **Evidence:** `EV/coverage-by-area.tsv`.
- **Platforms:** all.
- **Root cause:** verified.
- **Recommended fix:**
  - Add `@testing-library/react-native` (via `npx expo install`).
  - Set `collectCoverageFrom` to all of `src`, so the number is honest.
  - Write state-matrix tests per real screen, using fixtures **generated from the OpenAPI schemas** (including nullable and empty cases).
  - Gate per-area minimums in CI (Edify-style "tests that prove the change" rather than a blanket 80%).
- **Acceptance test:** every route file that renders real content has a render test for empty and error data; `components/ui` ≥ 80% statements; RT-001's case is a failing-then-passing test.

### DS-011 · P1 · Writes aren't designed for double submits or for ledger and attendance invariants
- **Component:** `lib/finance/queries.ts:150–160`; 93 write operations in `openapi/maple.yaml` (3 with `Idempotency-Key`); `db/migrations/00003_school_finance.sql`; `db/baseline/legacy_schema.sql:1195`.
- **Description:**
  - The client makes a new key per call, so every tap is a new request.
  - There is no shared "submit once" button state.
  - The server doesn't de-duplicate creates.
  - There is no `paid ≤ total` or uniqueness constraint on invoices.
  - Attendance inherits the Django unique key.
- **Steps to reproduce:** read the cited lines; LP-001/LP-002 balances (approval 7).
- **Expected:** every create or money operation is idempotent end to end; invariants live in the database and are tested.
- **Actual:** PC-001, TC-002, SC-002, LP-001, LP-002, LP-003, TC-005, SC-004.
- **Platforms:** all four, and the API.
- **Root cause:** verified.
- **Recommended fix:**
  - A `useSubmit` hook in `components/ui`: it disables and busies the button and holds one idempotency key per form instance until settled.
  - API middleware that stores (user, key) → response for all POSTs.
  - DB constraints: `CHECK (paid_minor <= total_minor)` via ledger triggers or a serialisable check in the store; a `UNIQUE (student_id, fee_item_id, term_id)` partial index; attendance keyed by `(student_id, class_id, record_date)` via migration.
  - Property tests for ledger sums.
- **Acceptance test:** a Playwright double-click on every create form on the real build makes exactly one record; Go tests prove that overpayment, a duplicate bill and a voided bursary are refused.

### DS-012 · P1 · Authorisation is reimplemented per API module; entitlements aren't enforced; there's no admin module
- **Component:** 9 `Viewer` types (`api/internal/{family,library,finance,school,reports,timetable,netfeed,lessons,livesessions}`); `internal/access` (imported only by `main.go`); inline role strings.
- **Description:** every module decides on its own who may see or do what. The safeguarding rules (who gets meeting links, whose comments are moderated, whose feedback is private) live in separate stores, so they diverge.
- **Steps to reproduce:** `grep -rn "type Viewer" api/internal`; `grep -rn 'internal/access"' api`.
- **Expected:** one policy package (`internal/policy`): typed capabilities computed once per request and middleware per route, unit-tested as a matrix (Agent 7's 880-cell matrix is the right shape).
- **Actual:** LP-004, LP-005, LP-006, LP-007, LP-008, PC-012, SP-002, SP-004, SP-017.
- **Platforms:** API (all clients).
- **Root cause:** verified (structure). Each listed defect's specific rule was verified by Agent 7.
- **Recommended fix:**
  - Introduce `policy.Can(viewer, action, resource)` with the role groups and entitlements, used by every handler.
  - Return the viewer's capabilities in `/auth/me/` for the client (DS-005).
  - Add an `admin` module for moderation and verification.
- **Acceptance test:** a Go table test over all roles × actions; the client role tables are generated from it.

### DS-013 · P2 · One generic in-memory per-IP limiter that counts successes
- **Component:** `api/internal/httpx/ratelimit.go`; 14 `RateLimit(` call sites.
- **Description:** a fixed window per IP and per instance; successful requests count; most writes have no limit.
- **Expected:** per-account plus per-IP limits, failures-only for login, a shared store (Postgres or Redis) across instances, and limits on all writes.
- **Actual:** SP-009.
- **Platforms:** API.
- **Root cause:** verified.
- **Recommended fix:**
  - A `limiter` interface with keys (`ip`, `account`, `ip+account`) and a Postgres or Redis backend.
  - Login: 5 failures per account per 15 min, 100 per IP per minute.
  - Writes: per-account budgets.
  - Test the semantics.
- **Acceptance test:** 30 learners on one IP can all sign in within a minute; 6 wrong passwords lock only that account.

### DS-014 · P1 · "Exact replica of the sample" is the acceptance bar, so non-working controls are required
- **Component:** `e2e/parity.spec.ts` (labels on the sample must exist live); `memory/maple-real-pages-use-designs.md`; `memory/maple-ten-plan.md` ("exact replica", "every sample section stays on live").
- **Description:**
  - A page passes parity when it shows the same headings, buttons and links as the screenshot-derived sample, whether or not they work.
  - Sample-only details are carried over as constants or toasts (badges, dots, figures, "Send Inquiry", provider sign-ins).
  - The parity limits list "sample-only names" as acceptable gaps but not "fake controls".
- **Steps to reproduce:** read `parity.spec.ts:1–13` and the toast and hard-coded tables (§3.3).
- **Expected:** acceptance by user job (the control does what its label says, verified through the API) and by design rules (shell, tokens, components), not by label inventory.
- **Actual:** RC-2 rows (LC-001, LC-003, PC-004, LC-006, SP-006, SP-011 …).
- **Platforms:** process (all).
- **Root cause:** verified (the rule is written down).
- **Recommended fix:**
  - Replace label parity with a **control contract** per page: each control declares its action (API operation id, route or "disabled with reason"), and a test asserts that no control is toast-only or links to an unserved route.
  - Show a control that isn't ready as disabled with an explanation, or leave it out.
- **Acceptance test:** a static check finds 0 `toast(` as the sole effect of an `onPress` in any file reachable from a real route. A crawl finds 0 controls that do nothing.

### DS-015 · P2 · Data-layer conventions are per module
- **Component:** 16 `fail()` copies in `lib/*/queries.ts`; `lib/api/pages.ts` used by 6 of ~40 list queries; `app/_layout.tsx:33`.
- **Description:** §4.4.
- **Expected:** one `apiCall()` wrapper that maps HTTP, network and timeout errors to user copy; one `useList()` that pages; key factories; a sensible `staleTime`.
- **Actual:** LC-010, SP-010, RT-009, TC-024, FP-009, V2-001.
- **Platforms:** all four.
- **Root cause:** verified.
- **Recommended fix:**
  - Add `lib/api/call.ts`, used by all queries, with a `MapleError` type and `errorCopy()`.
  - Add `useList` with `collectPages` (or infinite queries).
  - Add `queryKeys` per domain.
  - Set `staleTime: 30_000` globally.
  - Add a test per helper.
- **Acceptance test:** `rg "^function fail" src/lib` = 0; offline mode shows "You're offline…" with retry on every real screen; list views show all records past 20.

### DS-016 · P2 · Links are imperative pushes with casts that disable typed routes
- **Component:** 363 `router.push/replace` calls, 10 `<Link>`, 127 `as Href`, `as never` on hrefs.
- **Description:** §4.5.
- **Expected:** `<Link href>` (`Tap` with `href` on the web) for navigation, with typed hrefs.
- **Actual:** LC-004, RT-011, RT-018, RT-010, LC-012, PC-010.
- **Platforms:** web (keyboard, middle-click, link semantics); native (typed targets).
- **Root cause:** verified.
- **Recommended fix:**
  - Give `Tap` an `href` prop that renders an anchor on the web and `router.push` on native.
  - Ban `as Href` and `as never` with `no-restricted-syntax`.
  - Generate a route manifest from `app/` for links built at run time.
- **Acceptance test:** `tsc` passes with 0 route casts; every `role=link` on the web has an `href` and opens on Enter.

### DS-017 · P2 · An orphaned data layer and dead views
- **Component:** `lib/network/feed-queries.ts` (`useModerate`, `useModeration`), `lib/bootcamps/queries.ts` (`useEnrolBootcamp`), `lib/insights/queries.ts` (`useInterventions`); `features/school/community/CommunityViews.tsx` (470 lines, unreachable, edited in the uncommitted set); `features/learner/library/ReaderPage.tsx`, `ReaderSide.tsx`, `Flashcards.tsx` (843 lines, unreachable); `mock/school-community.ts`.
- **Description:** hooks for features users need exist but no screen calls them, while dead screens are still maintained.
- **Expected:** a hook lands with the screen that uses it; dead code is deleted in the same change that orphans it.
- **Actual:** SP-002 (no moderation screen though the hooks and API exist), LC-011 (no enrol button though the hook exists).
- **Evidence:** `EV/unused-exports.txt`, `EV/unreachable-files.txt`.
- **Platforms:** all.
- **Root cause:** verified.
- **Recommended fix:**
  - Wire `useModeration`/`useModerate` into a staff moderation page and `useEnrolBootcamp` into the bootcamp card.
  - Delete `CommunityViews.tsx`, `community.ts`, `mock/school-community.ts` and the Reader files (or route them).
  - Add a CI job with `knip` configured for Expo Router entry points and the Metro swaps.
- **Acceptance test:** `knip` reports 0 unused files and 0 unused exports outside an allow-list.

### DS-018 · P2 · ~27,000 lines of uncommitted work, including 9 migrations and 7 API modules, never run by CI
- **Component:** the working tree (§7).
- **Description:** 208 modified files and 191 untracked files since `33cd6fb` (7 Nov). Several memory notes say "nothing committed".
- **Steps to reproduce:** `git status --porcelain | wc -l`; `git diff --stat`.
- **Expected:** small commits per feature, each through CI, with migrations reviewed alone.
- **Actual:** one unreviewable change set on one machine.
- **Platforms:** process.
- **Root cause:** verified.
- **Impact:** risk of loss; no bisecting; migrations and API surface can't be reviewed in isolation; CI has never seen the network, access, media, tutoring, bootcamps, open-classes or reminders code.
- **Recommended fix:**
  - After Edwin's review, commit in slices: migrations plus their API module plus tests, then the app wiring, then the e2e changes.
  - Open PRs to `main` so CI runs; follow the project's auto-merge practice.
- **Acceptance test:** `git status` is clean; each slice has a green CI run.

### DS-019 · P2 · Internal docs and memory misstate the system
- **Component:** `STATUS.md`, `docs/KNOWN_ISSUES.md`, `docs/PILOT.md`, `docs/design-database.md:24`, `docs/school-network.md:201–203`, project memory (`maple-design-system.md`, `maple-ten-plan.md`).
- **Description:** §8.
- **Expected:** docs that describe the current system; claims that cite the test proving them.
- **Actual:** "single source of truth" describes Django; "verified end-to-end"; "proves it"; "every colour from maple.ts"; "all 16 pass".
- **Platforms:** n/a.
- **Root cause:** verified.
- **Impact:** planning (by people and agents) starts from a better picture than the truth (RC-16).
- **Recommended fix:**
  - Delete or archive `STATUS.md`, `KNOWN_ISSUES.md` and `PILOT.md` to `docs/archive/`.
  - Generate a status page from code (the route manifest with real or design-only per route, the API ops, the test results).
  - Correct the memory notes.
- **Acceptance test:** every "done" claim in `docs/` links to a test or CI job.

### DS-020 · P3 · Very long view functions; styles split out to meet the 800-line rule
- **Component:** §7: 328 functions over 50 lines, 20 over 200, the largest 679; 5 `.styles.ts` files over 900 lines; view code in route files.
- **Expected:** screens composed from small components; route files that only wire.
- **Actual:** untestable monoliths (which feeds DS-010).
- **Platforms:** all.
- **Root cause:** verified (porting by screenshot, one function per screenshot).
- **Recommended fix:** split as part of the DS-006 migration; keep route files under ~40 lines.
- **Acceptance test:** functions over 200 lines = 0; route files contain no `StyleSheet.create`.

### DS-021 · P2 · Data hard-coded in components
- **Component:** `PortalFrame.tsx:392` (`badge: 3`), `TeacherHomeViews.tsx:22` (`badge: 3`), `CommandFrame.tsx:354` (`badge: 47`), `LearnerChrome.tsx:110` (bell dot), `SignInPanel.tsx:21–23`, `SignUpPanel.tsx:21–23` (figures), `ScheduleLiveModal.tsx` (sample schedule), `HomeCards.tsx:248`.
- **Description:** values that must come from the API or content are literals.
- **Expected:** counts from queries (`lib/messages/unread.ts` already exists); figures from an API or removed.
- **Actual:** PC-004, LC-006, SP-006, VD-003.
- **Platforms:** all four.
- **Root cause:** verified.
- **Recommended fix:** replace with query values; add a lint rule rejecting `badge: <number literal>` and numeric-looking strings with "+" in UI code.
- **Acceptance test:** `rg "badge: [0-9]" src -g '!mock/**'` = 0; the bell dot appears only when the unread count is > 0.

### DS-022 · P2 · First render branches on JavaScript width, across seven breakpoint systems
- **Component:** 57 files using `useWindowDimensions`; `DESKTOP_MIN = 900` (10 files), `Breakpoints.wide 960`, `PUBLIC_WIDE 1024`, 1100, 1200, 1536.
- **Description:** the server renders at width 0, so public desktop pages hydrate as phone layouts. Different pages switch at different widths.
- **Expected:** one breakpoint set in tokens; responsive styles that don't depend on the first JS measurement on the web (media-query styles or both layouts with CSS visibility); native unchanged.
- **Actual:** FP-004, RT-015, AX-009, SP-014; AX-001 probable.
- **Platforms:** web (SSR); native uses the same breakpoints.
- **Root cause:** verified for FP-004 (Agent 8); probable for AX-001.
- **Recommended fix:**
  - `Breakpoints = { phone: 0, tablet: 768, desktop: 1024, wide: 1440 }` in `maple.ts`.
  - A `useBreakpoint()` that returns `'unknown'` during SSR, with layouts that render neutrally until known.
  - Retire the per-file constants.
- **Acceptance test:** 0 `pageerror` (#418) at 1440; one breakpoint import site.

### DS-023 · P3 · Small contract drift, and no CI check for it
- **Component:** `openapi/maple.yaml` against `api/internal/*` routes; `mock/shared.ts mockApiFetch`.
- **Description:** 5 Go operations are undocumented (§5). Nothing in CI compares the routes, regenerates the TS types or validates the sample API against the schema.
- **Expected:** a CI step that diffs the Go route table (via `chi.Walk` in a test) against the contract, and fails if `schema.d.ts` changes on regeneration.
- **Actual:** in sync today by care, not by check.
- **Platforms:** API and all clients.
- **Root cause:** verified.
- **Recommended fix:** a Go test that walks the router and compares with the parsed OpenAPI; `npm run api:types && git diff --exit-code` in CI; validate mock responses with the schema (or remove the mock API per DS-001).
- **Acceptance test:** adding an undocumented route fails CI.

---

## 11. Proposed target architecture (in brief)

The same design applies to **web, the installed web app (PWA), iOS and Android**: one React Native codebase, with platform files only where the platform truly differs.

1. **One design system.**
   - Tokens: `maple.ts` holds one colour set (semantic roles, light and dark), one type scale, one 4 px spacing scale, one radius set and one breakpoint set. `theme.ts`, `palette.ts` and the per-area token files are deleted.
   - Components: `components/ui` is the only kit. `Tap` (with `href`), `Button` (with `useSubmit`: busy plus one idempotency key), `Tabs` (roving focus, `aria-selected`), `Card`, `KpiCard`, `Field`, `Select`, `DatePicker`, `Table`, `Sheet`, `EmptyState`/`ErrorState`/`NotFound`, `PageGrid`. They use the cross-platform `aria-*` props, so VoiceOver, TalkBack and the web all get state.
   - Enforcement: ESLint, not counters. No `Pressable` or `react-native` `Text` outside the kit, no numeric style literals, no `as Href`.
   - Scaled canvases are removed; layouts reflow.
2. **One shell.**
   - Each portal's group layout (`app/(app)/<portal>/_layout.tsx`) draws `PortalShell`: header, sidebar on wide screens, tab bar on phones and the PWA, with the native tab bar on iOS and Android. Its menu comes from `navFor(portal)`, filtered by `served(route)` and the caller's capabilities.
   - The shell owns the document title, landmarks, skip link, h1 slot, footer policy (public only) and the `pending` session state.
   - Designed pages render content only; School Network is a section with a secondary nav, not another app.
   - The route manifest decides what exists in a build. Unbuilt routes don't exist in real builds, so there are no "Coming soon" routes.
3. **One data layer.**
   - `openapi/maple.yaml` is the only data shape, with types generated and checked in CI and Go routes diffed against it.
   - `lib/api/call.ts` provides one error mapping; there is one `useList` (paging) and per-domain key factories.
   - Writes carry idempotency keys end to end. Invariants live in the database. `policy.Can()` on the server decides permissions, and `/auth/me/` returns capabilities so the client hides what the server would refuse.
4. **Sample data becomes a data source, not a second app.**
   - Fixtures are **API responses**, typed by the contract's schemas and validated in CI. They are served either by a mock transport behind `openapi-fetch` (for offline design work) or by seeding `maple_design` through the API (as `db:design` does today).
   - Real and sample builds render **the same views and adapters**; the only switch is the transport.
   - Designers' pages for unbuilt features live in a separate design workspace (Storybook-style `design/` routes excluded from the real manifest), never in the customer router.
   - Content (legal, about, marketing) lives in `src/content`, not in fixtures.
5. **Gates on the build customers get.**
   - On every push: unit tests, render tests on contract-shaped empty, `null`, error and full states, a real-build e2e crawl per role (no "Coming soon", no dead control, no `pageerror`, one shell signature per portal, double-submit creates once), axe, and bundle, font and first-paint budgets for signed-in pages.
   - An EAS or prebuild iOS and Android smoke, with the same Playwright journeys on Maestro.
   - Limits have targets and dates; recording them isn't part of CI.

---

## 12. Suspected, not confirmed

- **AX-001's collapse is from width-0 SSR on `/curriculums`** (DS-022). Probable from the pattern Agent 8 proved for FP-004; not reproduced here.
- **Design-only code inflates native bundles** by roughly the 70k lines measured statically; not measured on device.
- **Query invalidation gaps across domains** (e.g. grading not invalidating the learner's assignment list). Invalidations are family-scoped and I found no cross-family invalidation for grades; not exercised at run time.
- **`Palette` has near-duplicate entries** (10 `blue950*` navies, 6 `amber300*` variants). Counted by name, not checked against ΔE.
- **Role-group drift between Go and TS.** `navigation.ts SCHOOL_ROLES` treats `registrar` as a leader for portal purposes while Go's `Leaders` doesn't. That may be intentional (registrar uses the school portal) but nothing records it.
- **The static Go route resolver** may miss routes registered through helper functions; the hand-check covered library and live sessions only.
