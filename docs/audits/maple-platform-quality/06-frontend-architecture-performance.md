# 06 · Frontend architecture and performance (consolidated)

**Sources:**
- [`specialist/06-frontend-performance.md`](specialist/06-frontend-performance.md) (Agent 8, FP-001–012);
- [`specialist/09-design-system-architecture.md`](specialist/09-design-system-architecture.md) (Agent 12, DS-001–023 and the root-cause map RC-1–16);
- [`specialist/08-cross-platform.md`](specialist/08-cross-platform.md) (native timings, installed web app);
- `approvals/08`, `approvals/12`;
- my re-tests (`evidence/principal-verification/`).

| Dimension | Score | Basis (`01` §2) |
|---|---|---|
| Frontend performance and rendering | **21.8** | 2 of 16 pre-set targets met, 3 partly |
| Navigation and interaction quality | **53.1** | Menus and no-reload work; blanks, flashes, dead ends and missing links don't |
| Architecture, maintainability and testing | **42.0** | Typed contract and clean static checks; 0 render tests; gates aim at the sample build |
| Frontend engineering (performance, design system, architecture, weighted 12 : 10 : 5) | **30.9** | |

## 1. Performance: measured against targets set before measuring

| Target | Measured | Met |
|---|---|---|
| Phone LCP ≤ 2.5 s (Slow 4G, 4× CPU) | Signed-in 11.4–14.4 s gzipped; 20.1–23.4 s as served; `/sign-in` 2.0 s | No |
| Phone FCP ≤ 1.8 s | 11.1–12.0 s; **3.9–4.0 s with fonts blocked** | No |
| Content ≤ 3 s phone / ≤ 1 s desktop | Phone 11.1–12.4 s; desktop 0.14–0.22 s | Desktop only |
| CLS ≤ 0.1 | `/admin/attendance` 0.90, teacher `/` 0.65, parent `/` 0.54 | No (4 of 12) |
| INP ≤ 200 ms | worst 32 ms | **Yes** |
| Navigation ≤ 300 ms | First visit 368 ms desktop, 594 ms throttled phone (max 1,442 ms); revisits 62–113 ms | Revisits only |
| 0 blank frames on navigation | 81 of 94 first-visit hops blank ≥ 300 ms | No |
| 0 full reloads | 0 of 188 (Agent 8); 0 of 25 (Principal) | **Yes** |
| Shell kept on every hop | Replaced on School Network and school frames (FP-005; re-tested) | No |
| 0 wrong-role flashes | 3 of 3 staff cold loads | No |
| No duplicate calls | `/auth/me` twice on every staff load; refetched on 24/36 first visits | No |
| JS ≤ 445 KB per route | 505–652 KB on all 24 signed-in routes | No |
| 0 console/hydration errors | #418 on every public page ≥ 900 px (re-tested: threshold exactly 900) | No |
| TBT ≤ 200 ms | 263–423 ms at 4× | No |
| Images ≤ 2× need, modern formats | logo 188× its pixels; no WebP/AVIF; heroes lazy | No |
| Back/forward/refresh app-like | No reload on Back; scroll lost on designed pages; refresh resets scroll and flashes | Partly |

**What a phone user sees on opening any signed-in page** (`film/grading-teacher-390-slow4g-gz-sheet.jpg`):
- **0–11.2 s:** white.
- **Then:** a lock icon and "This page isn't part of your account" over the *learner's* tab bar, in a serif fallback font.
- **11.44 s:** the page.
- **Then:** the trial strip pushes it down.
- **Then:** the footer appears.

Desktop on this machine is fast (0.13–0.25 s), so it hides the problem from anyone testing on a laptop.

## 2. Why: the verified causes

| Cause | Code | Effect | ID |
|---|---|---|---|
| Signed-in routes are server-rendered as an empty root: `AuthProvider` starts at `restoring`, and `RootNavigator` returns `null` | `app/_layout.tsx:94–96`, `lib/auth/auth-context.tsx:50`, `app.json` `web.output: "server"` | Nothing paints until the JS, `POST /auth/token/refresh/` and then `/auth/me/` all finish | FP-001 |
| Five Inter TTFs preloaded on every page | `lib/fonts/inter.ts`, `+html.tsx` | 1.68 MB before first paint; 7.1 s of the 11.2 s | FP-007 |
| Design-only views bundled into real routes | route files import views statically; 53 % of non-mock code is reachable only from "Coming soon" routes | 505–652 KB per route; `/learn/careers` ships the whole Career Compass to show "Coming soon" | FP-008, DS-001 |
| `expo serve`: uncompressed, HTTP/1.1, `max-age=0` on hashed chunks | hosting | 2.2–2.5 MB raw JS per page | FP-001 |
| Lazy screens with a `null` Suspense fallback; React 19 holds the reveal 300 ms; `router.push` outside a transition | `expo-router` `useScreens`, `lib/menu-nav.ts:22–24` | The white page area on every first visit ("navigation blanks the screen") | FP-002 |
| "Who is this?" defaults to the learner | `lib/portal-context.tsx:44`, `lib/access/use-role.ts:13` | Learner shell, wrong-role notice, a 403 and a second `/me` on every staff load | FP-003, RT-005, RT-013 |
| First render branches on window width; the server renders at width 0 | 57 files use `useWindowDimensions`; 7 breakpoint systems | Desktop visitors get the phone layout, then #418 and a swap; `/curriculums` collapses on phones | FP-004, AX-001 |
| Designed frames draw their own shell; the shell picks frames from 24 flags | `AppShell.tsx`, `lib/live-designs.ts`, `PortalFrame`, `AdminKit`, `NetworkFrame` | The whole window whitens and rebuilds; the learner menu vanishes on `/network` | FP-005, VD-001 |
| The trial strip and footer render late | `TrialStrip.tsx`, `PageScroll.tsx` | CLS up to 0.90 | FP-006 |
| TanStack `staleTime` 0; per-class N+1 calls | `lib/*/queries.ts` | Refetches; 10 attendance calls on one page | FP-009 |
| Refresh token in `sessionStorage` | `lib/auth/token-store.web.ts` | The installed web app and every new tab are signed out | XP-005, SP-011 |

Native (Agent 10, Expo Go development bundles only):
- **Cold starts:** 11–15 s, which says nothing about a release build.
- **No first-visit blank seen**, as expected: one bundle, no lazy chunks.
- **Not measured:** release builds, scroll jank and memory. **Not verified.**

## 3. Architecture: how the code is put together

| Area | State | Evidence |
|---|---|---|
| API contract | **Good.** A typed client is generated from `openapi/maple.yaml`, with no drift (regenerated, 0-line diff). 5 endpoints exist in code but not in the contract. Drift is not checked in CI | DS §5, DS-023 |
| Go API | **Good habits:** one error envelope (242 `WriteError`, 0 `http.Error`); migrations with down steps; `go vet` clean; 72.3 % coverage. **Weak:** authorisation reimplemented in 9 `Viewer` types; entitlements never consulted; no admin module; idempotency on 3 of 93 writes; in-memory per-IP limiter | DS §5, DS-011, DS-012, DS-013 |
| Two implementations per page | 139 of 164 routes branch on sample data at run time. Per page: a fixture shape, a sample view, an adapter, often a second real view, and a parity test. The sample shape becomes the de facto contract | DS-001, DS-002, RC-1 |
| Run modes | 4 (real, mock, design data, design database). Only one is what customers get, and it is the one no test opens | DS §3.1 |
| Shell | One `AppShell` with 24 derived flags and two frame systems. The one-frame layout is "design builds only for now" (`AppShell.tsx:83–85`) | DS-003 |
| Role guard | Allow-by-default prefix list; keeps forbidden pages mounted and fetching; role groups copied 6 times | DS-005, RT-004, RT-006 |
| Components | 4 kits; 1,576 raw `Pressable`; shared library imported by 148 files but a minority of controls | DS-006 |
| Tokens | 2 type, 2 spacing and 2 radius scales; 7 breakpoint sets; 121 laundered palette entries; dark mode dead | DS-007 |
| Scaled canvases | 43 `RefScale`, 6 `FitScale`, plus `PortalScreen` scaling: pages drawn at a screenshot's width, then shrunk | DS-008, AX-008 |
| Links | 363 `router.push`, 10 `<Link>`, 127 `as Href` casts | DS-016, RT-011 |
| Data layer | 16 `fail()` copies; network errors unmapped; first-page-only lists; per-user state in memory | DS-015 |
| Size | 328 functions over 50 lines (75 over 100; the largest is 679); 5 of the 7 files over 800 lines are split-out `*.styles.ts` files | DS-020 |
| Dead and orphaned code | `useModerate`, `useModeration`, `useEnrolBootcamp` have no screen; `CommunityViews.tsx` is unreachable but still edited | DS-017 |
| Uncommitted work | ~27,000 lines incl. 9 migrations and 7 API packages, never through CI | DS-018 |
| Docs and memory | `STATUS.md` describes the old Django system as "reality"; memory claims every colour comes from tokens and "parity: all 16 pass" | DS-019 |

## 4. Quality gates: why none of the 33 P0/P1s was caught

| Gate | What it really checks |
|---|---|
| `tsc`, `expo lint`, `go vet` | Types and syntax: pass. Lint has no accessibility, import-boundary or complexity rules |
| `jest` 94 % | Covers only the 778 files the tests load (592 are image stubs). **Over all source: 16.8 %.** `app/`, `components/ui` and `components/shell` are at 0 %. **No test renders a component** |
| `go test` 72.3 % | Real, but missing every money and consent invariant that failed (DS §6.4) |
| `check:no-mock` | One sentinel string. Sample behaviour, copy and hard-coded data pass |
| `check:bundle` | 3 public pages. Every signed-in route is over budget |
| Design-system guard | Ceilings equal today's counts (a freeze). The toast guard's scope misses LC-001 and LC-003 |
| e2e (`test:nav`) | Runs on the **sample build with a fake API** (`scripts/test-pages.mjs:18`) |
| `parity.spec.ts` | 8 pages; labels only; up to 8 missing labels allowed; re-recordable; **skips in CI**. It enforces copying the sample's controls, working or not |
| `visual.spec.ts` | macOS-only; skips on Linux CI |
| CI | Runs on `main` only; the work under audit has never been through it |

## 5. Defects (final)

| ID | Sev | Defect |
|---|---|---|
| FP-001 (+FP-007) | P1 | Signed-in pages sent empty; ~11 s white on a phone (fonts are 7 of those seconds) |
| FP-002 | P2 | First visit blanks the page area ≥ 300 ms |
| FP-003 (+RT-005, RT-013) | P2 | Staff see the learner shell and a wrong-role notice on every cold load |
| FP-004 (+RT-015) | P2 | Public pages render the phone layout on desktop, then #418 and a swap |
| FP-005 | P2 | Designed frames tear down and rebuild the whole shell |
| FP-006 | P2 | Layout shift (CLS 0.90, 0.65) |
| FP-008 | P2 | Every signed-in route over the JS budget; the budget check skips them |
| FP-010 | P2 | Phone main thread TBT 263–423 ms |
| FP-009, FP-011, FP-012 | P3 | Refetching, images, history details |
| DS-001, 002, 003, 009, 010, 011, 012, 014 | P1 | Dual implementation; content as fixtures; frame flags; gates on the sample build; no render tests; no write invariants; scattered authorisation; "exact replica" as the acceptance bar |
| DS-004–008, 013, 015–019, 021–022 | P2 | See `09c` |

The target architecture and the order of work are in `10`, `11` and `12`.
