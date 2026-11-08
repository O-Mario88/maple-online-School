# 10 · One Maple design system (proposal)

## Goal

One system for the web, the installed web app, iOS and Android, built from React Native primitives that render correctly on every platform. Accessible by construction, enforced by lint, and with no transform scaling.

It replaces:
- the **four kits**: `components/ui`, `features/portal/PortalParts`, `features/school/kit/AdminKit`, `features/command/kit/CmdParts` + `FinKit`;
- the **two scales**: `constants/maple.ts` `TypeScale`/`Space`/`Radii` and `constants/theme.ts` `Type`/`Spacing`/`Radius`;
- the **seven breakpoint sets** found by Agents 11 and 12 (`specialist/05` §5, `specialist/09` §2).

It keeps what already works:
- Maple Blue `#2D4A6E`;
- Inter;
- Lucide at stroke 1.85;
- the logo;
- the "no purple" rule;
- the plain-shell look of learner Assignments and the Messages thread, the best pages today.

---

## 1. Principles (each one is a rule a reviewer can check)

1. **One source per decision.** Tokens live in `constants/maple.ts` only. `theme.ts`, `palette.ts` `Palette`/`Overlay`, `features/public/palette.ts`, `features/portal/tokens.ts`, `features/command/kit/tokens.ts`, `LightFrame L` and per-page constants are deleted or become aliases during migration, then deleted.
2. **No transform scaling.** `RefScale`, `FitScale`, `PortalScreen` scaling and the `--ui-scale` patch are removed. Layout uses flex, wrap and `maxWidth`. Designs are references for hierarchy and tokens, not canvases.
3. **The first render never branches on JavaScript width on the web.**
   - Responsive layout is expressed as styles that react-native-web turns into CSS media queries (a `responsive()` style helper keyed by the three breakpoints below).
   - Where a component genuinely needs the width (native-only layouts), it waits until mount on the web.
4. **Every interactive element is a kit component.** Raw `Pressable`, raw `TextInput` and `router.push` from a button are lint errors outside `components/ui`.
5. **Accessible by construction.** Each component emits correct web ARIA (`aria-selected`, `aria-checked`, `aria-expanded`, `aria-current`, `aria-invalid`, `aria-describedby`) and native `accessibilityRole`/`accessibilityState`. It also handles focus, keyboard behaviour and a minimum target. Pages can't get these wrong because pages don't implement them.
6. **Honest UI.**
   - A control that can't do its job in this build is not rendered.
   - "Disabled" is for "not yet valid" (e.g. an empty form), never for "not built".
   - A success message appears only after a 2xx from the server.
   - A number appears only if it comes from data, with a provenance label where relevant.

## 2. Tokens

### 2.1 Colour roles

Hex values are the existing `Maple.*` values unless marked **new**. Contrast is on the role's intended surface.

| Role | Token | Value | Use | Rule |
|---|---|---|---|---|
| Brand primary | `color.primary` | `#2D4A6E` | primary buttons, selected tab text and underline, links, focus ring | The **only** fill colour for a primary action in signed-in tools |
| Primary hover / pressed | `color.primaryHover` | `#223A58` | | |
| Primary soft | `color.primarySoft` | `#EEF2F7` | selected rows, chips | Text on it uses `text.body` (not `text.secondary`, which fails at 4.10:1, AX-012) |
| Primary line | `color.primaryLine` | `#B8C6D8` | outlines of secondary buttons | |
| Canvas | `surface.canvas` | `#F6F8FC` | page background | |
| Surface | `surface.default` | `#FFFFFF` | cards, sheets, tables | |
| Surface subtle | `surface.subtle` | `#F8FAFD` | inset panels, table headers | |
| Hero | `surface.hero` | `#101E45` (navy) | dark hero on public pages and the learner Home greeting only | Status-bar text light on it (XP-001) |
| Text strong | `text.strong` | `#101E45` | titles, KPI values | |
| Text body | `text.body` | `#253553` | body | ≥ 4.5:1 on canvas, surface and primarySoft |
| Text secondary | `text.secondary` | `#617089` | meta on white only | **Not** on `primarySoft`/`primarySelected`; use `text.body` there |
| Text muted | `text.muted` | `#667085` | captions ≥ 13 px on white | Placeholders use `text.muted` (4.83:1), not `faint` (2.58:1) |
| Decorative | `text.faint` | `#98A2B3` | icons and dividers only | Never text |
| On hero | `text.onHero` / `text.onHeroMuted` | `#FFFFFF` / `#C9D4E2` | | |
| Border | `border.default` / `border.strong` | `#E2E8F0` / `#CBD5E1` | dividers / | |
| Input border | `border.input` | **new** `#8A94A6` (3.0:1 on white) | inputs, checkboxes | Fixes AX-013 (1.48:1 today) |
| Success | `status.success` / `.text` / `.soft` | `#159947` / `#0F7A38` / `#E7F6EC` | status badges, KPI trend | **Status only**, never decoration (I-6) |
| Warning | `status.warning…` | `#D97706` / `#A15C07` / `#FEF3E2` | | same |
| Error | `status.error…` | `#DC3545` / `#B42318` / `#FDECEE` | | same; destructive buttons use `error.text` |
| Info | `status.info…` | `primary` family | | |
| Accent gold | `accent.gold` / `accent.goldSoft` | `#C9952E` / `#F5DFA9` | **public pages and dark heroes only**: one call to action on a dark hero; eyebrow rules | Never a primary on white in signed-in tools (I-7) |
| Data visualisation | `data.cat1`…`cat6` | from the current `Categorical` | charts only | Never for UI chrome |
| Focus ring | `focus.ring` / `focus.ringOnDark` | `#2D4A6E` 2 px + 2 px white offset / `#FFFFFF` 2 px | every focusable element | Visible on every surface (AX-007) |

**Deleted:**
- the 8 pinks;
- `Palette` (121 values) and `Overlay` (93 values): any value still needed becomes a named role above;
- `Colors.dark`, unless Edwin decides to support dark mode (`15`). Today it is dead code.

### 2.2 One type scale

Inter 400, 500, 600 and 700, shipped as **WOFF2 subsets on the web** (Latin), not preloaded TTFs (FP-007). Native keeps the bundled fonts.

| Token | Size / line height | Weight | Use |
|---|---|---|---|
| `type.display` | 40 / 48 (phone 28 / 35) | 700, −0.8 | Public heroes only |
| `type.heroPublic` | 56 / 62 (phone 34 / 40) | 700, −1.2 | Public home hero only |
| `type.title` | **28 / 36** | 700, −0.4 | **The one page title (h1) on every signed-in page** |
| `type.section` | 20 / 28 | 700, −0.2 | Section headings (h2) |
| `type.cardTitle` | 16 / 24 | 600 | Card and sheet titles (h3) |
| `type.body` | 15 / 22 | 400 | Body |
| `type.bodySmall` | 14 / 20 | 400 | Secondary body, table cells |
| `type.label` | 14 / 20 | 500 | Form labels, nav |
| `type.button` | 14 / 20 (large 16 / 24) | 600 | Buttons |
| `type.kpi` | 26 / 32 | 700, tabular figures | KPI values |
| `type.caption` | 13 / 18 | 400 | Meta, timestamps |
| `type.badge` | 12 / 16 | 600 | **Badges and counters only.** Nothing smaller anywhere |

**Rules:**
- Content text ≥ 13 px; nothing under 12 px.
- One h1 per page, from `PageHeader`.
- Money and marks use tabular figures.
- `theme.ts Type` is deleted (its 32 px title is the source of the 28 vs 32 split).
- Native text scales with the system setting up to 200 %; chrome (tab bar, badges) caps at 1.3× with `maxFontSizeMultiplier`. Layouts must survive the 200 % body scale (XP-003).

### 2.3 Spacing, radius, elevation, size

| Set | Tokens | Rule |
|---|---|---|
| Spacing (4-pt) | `space.0`=0, `1`=4, `2`=8, `3`=12, `4`=16, `5`=20, `6`=24, `8`=32, `10`=40, `12`=48, `16`=64 | Only these values. `theme.ts Spacing` (2/4/8/16/24/32/64, named differently) is deleted. Lint bans literal padding, margin and gap outside `components/ui` |
| Radius | `radius.control`=8 (inputs, buttons), `radius.card`=12 (cards, tables), `radius.sheet`=16 (sheets, dialogs, hero panels), `radius.full` (avatars, badges, chips only) | 4 values. The 14 radii rendered today (7–68 px) come from scaling and literals |
| Elevation | `elevation.0` (flat + border), `elevation.1` (cards on canvas: 0 1 2 rgba(16,30,69,0.06)), `elevation.2` (sheets, menus: 0 8 24 rgba(16,30,69,0.12)) | Native: the same values through `boxShadow`/`elevation` |
| Control height | `size.control`=40 desktop, `size.touch`=44 iOS / 48 Android and phone web, `size.large`=48 | Hit area ≥ 44 pt iOS / 48 dp Android (XP-009); ≥ 24 px web minimum, 40 px default |
| Icons | `icon.16`, `icon.20`, `icon.24`, `icon.28`; stroke 1.85 | Lucide only; one icon per destination (VD-017) |

### 2.4 Breakpoints and layout grid

Three breakpoints replace seven (`DESKTOP_MIN 900`, `Breakpoints.wide 960`, 768, 1024, 1100, 1200, 1536):

| Name | Width | Navigation | Gutter | Columns |
|---|---|---|---|---|
| `compact` | < 600 | Top app bar + bottom tab bar (4 + More) | 16 | 4 |
| `medium` | 600–1023 | Top app bar + bottom tab bar (tablet), or rail on landscape tablets | 24 | 8 |
| `expanded` | ≥ 1024 | Sidebar (240 px, collapsible to 72) + top app bar | 32 | 12 |

**Content widths:**
- `page.narrow` 720: reading, detail, forms, threads, report cards;
- `page.standard` 1040: lists, inbox, most pages;
- `page.wide` 1280: dashboards, tables, finance.

All three are left-aligned to the same content edge after the sidebar, so the h1 never jumps (VD-013, I-8).

## 3. Shells and the route manifest

### 3.1 One route manifest

`lib/routes.ts` (new) is the only place a route is described. Each entry has:
- `path`;
- `portals` (which portals may open it);
- `title` (used for the h1 and the document title);
- `icon`;
- `menu`: `primary` | `more` | `none`;
- `phoneTab` order;
- `served`: whether the real build serves it;
- `public`.

**Generated from it:**
- every desktop sidebar, phone tab bar and More sheet (replacing the ~10 hard-coded menus and 5 tab bars);
- the default-deny client guard (replacing `roles.ts`'s allow-by-default list; RT-004);
- `document.title` "Page · Maple" (AX-003);
- the footer's legal line;
- a 404 for every route not `served` in the build (RT-002, RT-014);
- the crawl list used by CI (`14`).

### 3.2 Shells (exactly four)

| Shell | Used by | Structure | Rules |
|---|---|---|---|
| **`PortalShell`** | learner, teacher, parent, school, staff (incl. the School Network, Fees & Finance, Academics, Plans) | Landmarks: `nav` (sidebar or tab bar), `header` (app bar: page title on phone, bell with real count, account menu), `main` (skip-link target). A one-line legal footer at the end of `main` (© · Privacy · Terms · Help) | **Frames don't own navigation.** The School Network becomes a section with a `SubNav` (Feed, Questions, Schools, Saved, Events) inside the shell, replacing the navy rail. School finance and academics become pages with a `SubNav`, not frames with 18-item sidebars (SC-009). The learner moves to the same sidebar pattern on `expanded` (as the installed web app already does), ending the top-bar/sidebar split. While `me` is pending: a neutral skeleton frame, no menu, never another role's (FP-003) |
| **`PublicShell`** | signed-out pages | Header with only served pages (collapses to a menu below 1280 by measurement, SP-014) + full site footer | The marketing footer lives here and nowhere else (VD-004) |
| **`AuthShell`** | sign-in, sign-up, recovery | Split layout on `expanded`, single column on `compact`; no `FitScale` | Only real sign-in methods are shown (SP-011) |
| **`StageShell`** | classroom, live host, reader | Full screen with a visible exit and a report action | Safe areas on all edges |

**Native and installed web app:**
- `PortalShell` wraps content in `SafeAreaView` (top for the app bar, bottom for the tab bar) and sets status-bar style per surface (XP-001, XP-002).
- On iOS, deep links resolve before the first screen (XP-004).
- On the installed web app, `viewport-fit=cover`, safe-area insets and a persistent session ("Keep me signed in") are required (XP-005, XP-006).

## 4. Components

The kit lives in `components/ui` and is exported from one barrel. Each row says what it replaces in the four kits and its non-negotiable rules.

| Component | Replaces | Rules |
|---|---|---|
| **`Tap`** (base pressable) | 1,576 raw `Pressable`, `--ui-scale` | Takes `role`, `href` (renders `<a href>` on the web: RT-011, LC-004), `state` → ARIA, `hitSlop` to the size token, focus ring, hover and pressed styles. **The only pressable in the codebase** |
| **`Button`** | `PortalParts.Btn`, `AdminKit.MiniBtn/BigButton`, `CmdParts.PrimaryBtn/OutlineBtn`, 31 local `*Button`, 294 inline | Variants: `primary`, `secondary` (outline), `tertiary` (text), `destructive`, `link`. Sizes: `default` 40, `large` 48. One primary per view. Full-width only on `compact` forms. A `loading` state. **`onPress` returns a promise; `Button` locks synchronously until it settles** (PV-001, TC-002) |
| **`IconButton`** | many | Requires `label` (accessible name = visible tooltip); 40 px |
| **`Link`** | `router.push` + casts | Typed `href` (no `as Href`); `<a>` on the web; Enter opens it |
| **`Tabs`** | 86 files of hand-built tabs, `PortalParts.UnderTabs`, `CmdParts.CountTabs` | Page-level navigation only. 3 px `primary` underline. `role=tablist`/`tab` with `aria-selected`. Roving tab index; arrows, Home and End; counts as a badge. Phone: scrollable with edge fade |
| **`Segmented`** | grey segmented controls, `AdminKit.Segments` | Mode switch **inside a card** only (≤ 4 options); `role=radiogroup` |
| **`Chip` / `FilterChip`** | pill filters | Filters only; `aria-pressed` |
| **`SubNav`** | the School Network rail, frame sidebars | Section navigation inside `PortalShell`; renders as `Tabs` on `compact` |
| **`PageHeader`** | page heroes on functional pages | h1 (`type.title`), optional subtitle, breadcrumb, actions on the right (desktop) or in the app bar's overflow (phone). **No photo heroes on functional pages** (P19) |
| **`Card`**, **`Section`** | 163 local cards, `PortalParts.Card/CardHead`, `AdminKit.ListCard` | `radius.card`, `elevation.1` or a border, padding `space.5`/`space.6`. **No card inside a card** |
| **`KpiCard`**, **`KpiRow`** | 67 local tiles, `Stat`, `AdminKit.StatCard/StatRow/StatGrid`, `CmdParts.CmdStat/KpiRow` | Neutral surface. Label `type.label`; value `type.kpi`. A status badge or trend only when the value has a status. Columns 4 / 2 / 1 with no orphans; values abbreviate ("UGX 5.94M") instead of truncating |
| **`DataTable`** / **`DataList`** | `AdminKit.DataTable`, stacked label/value dumps (VD-005), marks as blocks | Real table on `expanded` (header, sort, sticky header, tabular figures, row actions in a menu, pagination); the same data as a list of rows on `compact`. Marks entry is an editable table |
| **`Field`**: `TextField`, `NumberField`, `MoneyField`, `DateField`, `Select`, `Checkbox`, `Switch`, `RadioGroup` | `DesignForm`, `AdminKit.SelectBox`, `CmdSelect`, step-pickers (SC-017), `YYYY-MM-DD` text inputs | Label above; help text and errors linked by `aria-describedby`; `aria-invalid`; required marked. `DateField` uses native pickers (iOS/Android) and `<input type=date>` (web). `NumberField` accepts decimals only (no "1e2", LP-010). `Select` is a real menu or sheet, not a stepper |
| **`Form`** | | Labels above fields; an error summary at the top on submit; actions right-aligned at the foot on `expanded`; sticky on `compact` above the keyboard (`KeyboardAvoidingView` / `automaticallyAdjustKeyboardInsets`, U-3) |
| **`Sheet`** / **`Dialog`** | `components/ui/Sheet`, design-frame modals | Labelled title; focus trap; Escape and Back close; return focus; a bottom sheet on `compact` and a centred dialog on `expanded`; dims the status bar on Android (XP-008) |
| **`Menu`** (`AccountMenu`, row actions) | hand-built menus (AX-016) | Menu button with `aria-expanded`; arrow keys; no nested buttons |
| **`Badge`**, **`StatusPill`** | many | Status colours only; text ≥ 12 px |
| **`Avatar`** | blank grey circles | A photo or initials; never an empty circle |
| **`Toast`** | `ToastHost` | Announced through one polite live region (AX-011). **Only after a server 2xx, or for a reversible client action.** Never for a write that didn't happen |
| **`Banner`** | trial strip, inline notices | In flow, with space reserved, so nothing shifts (FP-006) |
| **`EmptyState`**, **`ErrorState`**, **`NotFound`**, **`Forbidden`**, **`Offline`** | "Coming soon" card, bare red text (RT-009), 404 void | Icon + title + one sentence + one primary way forward. `ErrorState` has Retry and maps network errors to plain words (LC-010). `Forbidden` renders **instead of** the screen, never over it (RT-006, AX-015) |
| **`Skeleton`** | `null` while restoring, lazy screens with a `null` fallback | The shell's page skeleton during auth restore and route suspense (FP-001, FP-002) |
| **`ProgressSteps`** | onboarding bar (AX-023) | `role=list`; the current step `aria-current="step"`; not nested buttons |
| **`DocumentLayout`** | report card as web cards (VD-015) | A4 print layout: letterhead, learner block, subjects table, remarks, signatures; "Print / Download PDF" |
| **Formatters** | raw values (VD-016) | `formatMoney` (credit shown as "UGX 4,000 credit"), `formatMark` (one decimal or a whole number), `formatDate` ("Mon 30 Nov", in the school's time zone: PC-009), `formatCount` |
| **Mutation helpers** | 16 `fail()` copies, per-tap keys | `useSubmit(intent)`: one idempotency key per intent, synchronous lock, mapped errors, retry with the same key. Used by every write (`12` T-01) |

**Deleted kits:**
- `features/portal/PortalParts.tsx`;
- `features/school/kit/AdminKit.tsx` (its menu included);
- `features/command/kit/CmdParts.tsx`, `CmdCharts.tsx` (charts move to `components/ui/charts`), `FinKit.tsx`;
- `features/shared/DesignForm.tsx`;
- `features/learner/frame/LightFrame.tsx`;
- `features/public/home/RefScale.tsx`;
- `AuthChrome FitScale`;
- `components/shell/PortalScreen` scaling.

## 5. States

| State | Rule |
|---|---|
| Loading (auth restore) | `PortalShell` skeleton (neutral, no menu) in the server HTML and on the client; never `null`, never another role's shell |
| Loading (data) | `Skeleton` in place; the old screen stays visible during navigation (`startTransition`), and destinations are prefetched |
| Empty | `EmptyState` naming what will appear and the action that creates it |
| Error | `ErrorState` with Retry; the shell stays |
| Forbidden | `Forbidden` instead of the screen; no data requests |
| Not found / not served | `NotFound` with "Back to <portal home>"; HTTP 404 on the web |
| Placeholder ("Coming soon") | **Not allowed in real builds.** Unbuilt routes are not served |
| Disabled | Only "not valid yet", with the reason in help text |
| Saving | The button shows "Saving…" and is locked; the rest of the form stays readable |
| Success | Only after a 2xx: inline confirmation or a `Toast`, and the data visibly updated |
| Offline | `Offline` banner (web and native); writes are blocked with a message, not left hanging (SP-010) |

## 6. Motion

- **Durations:** 100 ms (press feedback), 200 ms (sheets, tabs), 300 ms (page transitions).
- **Easing:** standard ease-out.
- **Reduced motion:** honour `prefers-reduced-motion` on the web and `isReduceMotionEnabled` on native.
- **No autoplay** of carousels or walkthroughs (AX-017).
- No motion carries meaning on its own.

## 7. Accessibility built in

| Requirement | Where it lives |
|---|---|
| Page title, h1, landmarks (`header`, `nav`, `main`, `contentinfo`), skip link | `PortalShell` / `PublicShell` + the route manifest |
| Name, role, value, state on the web (RNW 0.21 ignores `accessibilityState`) | `Tap` maps state to `aria-*` |
| Keyboard: Enter on links, Space on buttons, arrows in tabs and menus, Escape in sheets | `Tap`, `Link`, `Tabs`, `Menu`, `Sheet` |
| Focus visible on every surface | `focus.ring` / `focus.ringOnDark` in `Tap` |
| Contrast ≥ 4.5:1 text, ≥ 3:1 non-text | Token roles in §2.1 + a contrast test of every role pair actually used |
| Targets ≥ 24 px web, 44 pt iOS, 48 dp Android | `Tap` hit slop from the size tokens |
| Text resize and reflow | No transform scaling; layouts tested at 200 % native text and 400 % web zoom |
| Status messages announced | `Toast` / `Banner` through one live region |
| Forms | `Field` / `Form` (labels, errors, `autocomplete`, input modes) |

## 8. Imagery and content

- **Photos:** only on public pages and on school profiles, and only the school's own photos (licensed, market-representative, ≥ 2× the display size, WebP/AVIF on the web). No decorative heroes on tools.
- **Library covers:** generated typographic covers (title on a token colour), not one icon for every book.
- **Figures:** no invented figures. Public statistics come from a stats endpoint, or are absent. School figures carry "Self-reported" or "Verified by Maple on <date>" (VD-003).
- **Raster images:** sized by the server; nothing above the fold lazy; no logo PNG at 188× its displayed pixels (FP-011). Use SVG for the logo.

## 9. Enforcement

| Mechanism | What it checks |
|---|---|
| ESLint rules (new, in `eslint.config`) | No `fontSize`, `padding*`, `margin*`, `gap`, `borderRadius` or hex literal outside `components/ui` and `constants`; no `Pressable`, `TextInput` or `router.push` outside `components/ui`; no `as Href`; no `onPress` that only toasts; no `useWindowDimensions` in render paths on web routes |
| `design-system.test.ts` | Ratchets with **descending** targets per release, reaching 0; can't be re-recorded upward |
| Component gallery (dev builds only; `/design-system` is not served in real builds: VD-012) | Playwright + axe on every component state at 3 widths; visual snapshots on web, iOS and Android |
| Render tests (Jest + `@testing-library/react-native`, to add) | Each component's ARIA and native state; each real view rendered with empty, `null` and maximum-length data |
| Contrast test | Every token pair the kit uses, at its real size |

## 10. Migration map (old → new)

| Old | New |
|---|---|
| `TypeScale.pageTitle` 28 / `theme.ts Type.display` 32 / `PAGE_TITLE` | `type.title` 28 |
| `Space.*` / `Spacing.*` | `space.*` |
| `Radii.*` / `Radius.*` (`xl` 20) | `radius.*` (no 20) |
| `Palette.blue950a…j` and other laundered values | named roles, or deleted |
| `PortalParts.Card/CardHead/Btn/UnderTabs/Pill/Toggle/IconTile` | `Card`, `Section`, `Button`, `Tabs`, `Badge`, `Switch`, `IconButton` |
| `AdminKit.StatCard/StatRow/StatGrid/DataTable/Segments/SelectBox/MiniBtn/BigButton/ListCard/AdminDesk` | `KpiCard`, `KpiRow`, `DataTable`, `Segmented`, `Select`, `Button`, `Card`; `AdminDesk` → `PortalShell` + `SubNav` |
| `CmdParts.CmdStat/KpiRow/KpiGrid/CountTabs/OutlineBtn/PrimaryBtn/CmdSelect`, `FinKit.FinDesk`, `CommandFrame` | `KpiCard`, `KpiRow`, `Tabs`, `Button`, `Select`; frames → `PortalShell` |
| `NetworkFrame` | `PortalShell` + `SubNav` |
| `PricingDesk` / `PricingPhone` | a `PortalShell` page with `Card` plan columns |
| `LightFrame`, `RefScale`, `FitScale`, `PortalScreen` scaling | deleted |
| `SiteFooter` in `PageScroll` | `PublicShell` only; `PortalShell` legal line |
| `TabBar`, `PortalTabBar`, `TeacherTabBar`, `schoolTabs()`, parent design tabs | one `BottomTabBar` from the route manifest |
