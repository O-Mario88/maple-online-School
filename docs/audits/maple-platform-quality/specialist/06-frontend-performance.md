# 06 · Frontend stability and performance on the web

Audit Agent 8 · 8 Nov 2026 · real build `http://localhost:8098` (deployment build, `expo serve`) on the design API
`http://localhost:8088` (`maple_design`). Branch `app-mock-screens` @ `33cd6fb` plus uncommitted work; no source file is newer
than the build (checked with `find -newer`). **No writes**: navigation and GETs only. The only POSTs were the app's own
`/auth/token/refresh/` calls that every page load makes. I changed no app code, tests or data. Evidence is in
`evidence/frontend-performance/`; the scripts that produced it are in `evidence/frontend-performance/scripts/`.

## Most important things I found

| # | ID | Sev | Finding | Seen on |
|---|---|---|---|---|
| 1 | FP-001 | **P1** | **Every signed-in page is sent as an empty page and stays white for ~11–12 s on a phone** (Slow 4G, 4× CPU, gzipped), or **~20–22 s as `expo serve` sends it today** (uncompressed). The target is 2.5 s. Desktop on this machine: 0.13–0.22 s. | phone web, desktop web |
| 2 | FP-007 | **P1** (part of FP-001) | **Five Inter TTF fonts (1,680 KB, including a 338 KB italic) are `<link rel=preload>`ed on every page.** Blocking them alone cut the phone's white screen **from 11.2 s to 4.0 s** (median of 3, two routes). | phone web, desktop web |
| 3 | FP-002 | **P2** | **The "blank screen" Edwin reported: the first visit to any page blanks the page area for at least 300 ms.** This happened on 31/36 desktop, 29/34 phone and 21/24 throttled-phone first visits; on the throttled phone it lasted up to ~600 ms. Cause verified: Expo Router's lazy screens have a `null` Suspense fallback, and React 19 holds the reveal for 300 ms (`FALLBACK_THROTTLE_MS`). Revisits are instant (62–133 ms) and never blank. | desktop + phone web |
| 4 | FP-005 | **P2** | **The "interface rebuilds" Edwin reported: pages that draw their own frame replace the whole shell.** These are School Network for every role on desktop, `/admin/academics` and `/admin/finance/fees`. The whole window goes white for ~300 ms, then a different sidebar appears. From the learner's `/network` none of the learner menu is reachable on desktop; only browser Back gets out. | desktop web (phone: tab-bar swap, RT-012) |
| 5 | FP-003 | **P2** | **On every cold load or refresh, staff are first shown the learner's shell.** Teachers, parents, school staff and Maple staff see the learner top bar or tabs, labelled "Learner". On pages outside the learner area they also see "This page isn't part of your account", in 3 of 3 loads (~80 ms on desktop, ~230 ms on the phone). It costs a wasted 403 `/access/?payer=learner` and a second `/auth/me/`. RT-005, widened. | desktop + phone web |
| 6 | FP-004 | **P2** | **#418 resolved.** Every public page at ≥ 900 px is server-rendered in its **phone** layout, because react-native-web's window width is 0 on the server. React then throws ~94% of the server DOM away. Desktop visitors see the stretched phone layout for **0.5 → 10.3 s** on a slow line, then the page swaps. **Signed-in pages never throw #418**: they are sent empty. The lead's signed-in sightings came from the kit's `/sign-in` step (verified). | desktop web |
| 7 | FP-006 | **P2** | **Layout shift.** The free-trial strip appears at the top once `/access/` answers (teacher home CLS **0.65**, parent home **0.54**). The site footer renders right under the loading spinner, then is pushed down (`/admin/attendance` CLS **0.90**). Target ≤ 0.1. | desktop web (phone 0.14–0.32) |
| 8 | FP-008 | P2 | **Every signed-in route is over the project's own 445 KB JS budget** (505–652 KB gzipped, 45–75 script files). `npm run check:bundle` passes only because it weighs three public pages. "Coming soon" pages ship their whole design (e.g. `/learn/careers`, 652 KB). | desktop + phone web |
| 9 | FP-010 | P2 | **Phone main thread:** Total Blocking Time 263–423 ms on load at 4× CPU (target ≤ 200 ms), with long tasks up to 257 ms. | phone web |
| 10 | FP-009 | P3 | **Refetching.** `/auth/me/` is refetched on 24 of 36 desktop first visits and fetched twice on every staff cold load (TanStack `staleTime` 0). Every mode switch refetches 7–11 endpoints. There are N+1s: 10 attendance calls on `/admin/attendance` and 3 roster calls on teacher pages. The API itself is fast (every endpoint < 10 ms median). | desktop + phone web |

**What works well, measured.**
- **No full-page reloads:** 0 in 188 menu hops across five portals at three profiles, and 0 in 8 mode switches.
- **In-app Back is instant:** 10–53 ms, no reload, the same DOM node and no refetch.
- **Revisits are fast:** median 62 ms on desktop and 113 ms on the throttled phone.
- **INP is fine:** at most 32 ms on any click.
- **Server response is quick:** TTFB 6–13 ms, and the API answers in under 10 ms.
- **Sessions survive refresh:** every refresh stayed signed in.

## 1. Coverage

| Item | Done |
|---|---|
| Architecture read | `app/_layout.tsx`, `app/(app)/_layout.tsx`, `AppShell.tsx`, `PortalScreen.tsx`, `Sidebar.tsx`, `PageScroll.tsx`, `PortalFrame.tsx`, `lib/portal-frame.ts`, `lib/live-designs.ts`, `lib/portal-context.tsx`, `lib/auth/auth-context.tsx`, `session.ts`, `token-store.web.ts`, `lib/access/access-context.tsx`, `use-role.ts`, `lib/landing.ts`, `lib/menu-nav.ts`, `TrialStrip.tsx`, `app.json`, `metro.config.js`, `scripts/check-bundle.mjs`, `app/+html.tsx`; Expo Router's `useScreens.js`, `SuspenseFallback.js`; react-native-web `Dimensions`; react-dom's Suspense throttle |
| Cold loads (cache cleared and disabled) | **12 routes × 3 runs × 3 profiles = 108 loads**: desktop 1440×900 unthrottled (as served); phone 390×844 DPR 3 on Slow 4G + 4× CPU, **gzipped** through a local proxy (production-like); the same phone profile **as served** (uncompressed). Plus 9 loads with fonts blocked (the experiment) |
| Hydration | Server HTML inspected for signed-in and public routes; DOM survival measured at 390 / 768 / 899 / 900 / 959 / 960 / 1024 / 1440; 4 filmstrips; attribution test on the lead's 5 routes; dev build on :8099 (started, used, **stopped**) |
| In-app navigation | Every real menu item of all 5 portals, twice round (first visit, then revisit), measured per hop: **72 desktop hops, 68 phone hops, 48 throttled-phone hops** (learner, teacher, school). Screencast filmstrip of every hop (`nav-film/`) |
| Mode switching | INSTITUTION school ↔ teacher, 4 switches each on desktop and phone |
| Back / forward / refresh | 4 cases × 2 widths (learner, school, teacher, parent) |
| Data fetching | API calls of every cold load and hop; `curl`-style timings of **44 endpoints × 5 runs** (`api-timings.tsv`) |
| Bundle | `npm run check:bundle` (its own export on :8093, stopped by the script); per-route first-load JS for 26 routes from the real build; largest chunks and modules inspected |
| Long tasks | Chrome traces (`traces/`) of 3 heavy pages' cold loads and a menu hop, at 1× and 4× CPU |
| Images | Every `<img>` on 12 pages at 1440 and 390 (`images.json`) |

**Not covered, and why**
- **Installed web app (PWA) and native iOS/Android:** not checked. Native is Agent 10's. I did not emulate `display-mode: standalone`. Each defect says whether shared code makes the native apps likely affected.
- **Production hosting:** unknown. `expo serve` sends JS **uncompressed**, over HTTP/1.1, with `Cache-Control: public, max-age=0` on hashed chunks. I report both "as served" and "gzipped" (a local Node proxy on :8086, the only other origin the API's CORS allows). **Warm-cache repeat visits were not measured.**
- **Readable #418 message:** the dev build (`expo start --web`, :8099) server-renders, but it replaced the server DOM at **every** width and logged nothing (`hydration-418-dev-messages.json`). So the cause was verified by experiment instead (section 4).
- **Learner Library on phones** was skipped in the phone navigation loop because it crashes (RT-001, already reported). The first phone learner run broke there; I discarded those rows and re-ran (`nav-phone-learner.jsonl`, `nav-phone-throttled-learner.jsonl`). Contact sheets named `phone-STUDENT-*` / `phone-throttled-STUDENT-*` come from that discarded run.
- **Machine noise:** an Apple M1 Pro with a load average of about 9 from other processes. Desktop numbers are therefore optimistic floors for a real computer. The phone profile is network- and CPU-emulated, so it is comparable between runs: the three runs agreed within about 0.3 s.

## 2. Targets (set before measuring)

| # | Measure | Target | Why |
|---|---|---|---|
| T1 | Cold-load LCP, phone profile (390×844, DPR 3, Slow 4G = 150 ms RTT / 1.6 Mbps / 750 Kbps, 4× CPU) | ≤ 2.5 s | Core Web Vitals "good"; Lighthouse's mobile profile stands in for a mid-range Android on an East African mobile network |
| T2 | FCP, same profile | ≤ 1.8 s | CWV "good" |
| T3 | Meaningful content (the right page's h1, no wrong-role notice) | phone ≤ 3 s, desktop ≤ 1 s | What a person experiences as "the page is there" |
| T4 | CLS | ≤ 0.1 | CWV "good" |
| T5 | INP (menu click) | ≤ 200 ms | CWV "good" |
| T6 | In-app navigation, click → next page's content | ≤ 300 ms (desktop, unthrottled phone, and revisits); ≤ 1 s first visit on the throttled phone | Feels app-like |
| T7 | Blank frames in navigation (page region ≥ 98.5% one colour) | 0 hops | Edwin's "blanks the screen" |
| T8 | Full-document reloads in navigation | 0 | An SPA must not reload between its own pages |
| T9 | Shell stays mounted (same sidebar / tab-bar DOM node) | 100% of hops | Edwin's "rebuilds the interface" |
| T10 | Wrong-role / "Loading" flashes | 0 | RT-005 |
| T11 | Duplicate API calls per hop; `/auth/me/` refetches | 0; `/auth/me/` once per session | Each extra round trip costs 150–600 ms on a phone |
| T12 | First-load JS per route (gzipped) | ≤ 445 KB, signed-in routes included | The project's own budget (`check-bundle.mjs`) |
| T13 | Console / hydration errors on load | 0 | #418 throws the server HTML away |
| T14 | TBT on load (4× CPU); longest task on a hop | ≤ 200 ms; ≤ 200 ms | Lighthouse "good"; INP budget |
| T15 | Images | ≤ 2× displayed pixels at device DPR; WebP/AVIF for photos; nothing above the fold lazy | Next-largest cost on a phone |
| T16 | Back / forward / refresh | No reload, scroll and state kept on Back; refresh = same page, signed in, no flash | App-like history |

### Targets vs measured

| # | Target | Measured (median unless noted) | Met? |
|---|---|---|---|
| T1 | LCP ≤ 2.5 s (phone) | Signed-in pages: **11.4–14.4 s** gzipped; **20.1–23.4 s** as served. `/sign-in` 2.0 s | **No** |
| T2 | FCP ≤ 1.8 s (phone) | Signed-in pages: **11.1–12.0 s** gzipped; 20.1–22.0 s as served. With fonts blocked: **3.9–4.0 s**. `/sign-in` 0.5 s | **No** |
| T3 | Content ≤ 3 s phone / ≤ 1 s desktop | Phone **11.1–12.4 s**; desktop 0.14–0.22 s | Phone **No**; desktop yes |
| T4 | CLS ≤ 0.1 | Desktop: `/admin/attendance` **0.90**, teacher `/` **0.65**, parent `/` **0.54**, `/teach/grading` **0.20**, others 0.00–0.05. Phone: up to **0.32** | **No** on 4 of 12 routes |
| T5 | INP ≤ 200 ms | Worst menu click **32 ms** (188 hops) | Yes |
| T6 | Navigation ≤ 300 ms (≤ 1 s first visit, throttled phone) | First visit: desktop **368 ms**, phone **367 ms**, throttled phone **594 ms** (p90 807, max **1,442 ms**). Revisit: 62 / 64 / 113 ms | **No** for first visits (79 of 94 over 300 ms); revisits yes |
| T7 | 0 blank hops | **81 of 94 first-visit hops** blanked (desktop 31/36, phone 29/34, throttled 21/24); 0 of 94 revisits | **No** |
| T8 | 0 reloads | **0 / 188** hops, 0 / 8 mode switches | Yes |
| T9 | Shell kept 100% | Replaced on School Network (desktop, 2 of the learner's 14 hops) and `/admin/academics` (2 of the school's 26 hops on each profile). The swap is preceded by an all-white window | **No** |
| T10 | 0 wrong-role flashes | **3/3** cold loads of every staff page outside the learner area; every staff refresh; learner shell on every staff cold load | **No** |
| T11 | No duplicate / refetched calls | `/auth/me/` ×2 on every staff cold load; refetched on 24/36 desktop and 22/34 phone first visits; 2 hops with `/auth/me/` ×2 inside one hop; mode switch refetches 7–11 endpoints | **No** |
| T12 | ≤ 445 KB JS | Signed-in routes **505–652 KB** (all 24 measured over the budget); public 411–443 KB | **No** |
| T13 | 0 errors | #418 on **every public page at ≥ 900 px** (1–2 per load); 0 on signed-in pages | **No** (public) |
| T14 | TBT ≤ 200 ms | Phone 4×: **263 / 372 / 423 ms**, longest task **257 ms**. Desktop 0–37 ms | **No** on phone |
| T15 | Images | Logo PNG 466×411 shown at 34×30 (**188×** the pixels); 165 KB photo at 96×96; no WebP/AVIF; every image `loading=lazy`, including logos and heroes | **No** |
| T16 | History | Back: no reload, 0 refetch, same DOM, 10–53 ms. Scroll kept in 3 of 5 menu-Back cases (lost on `/admin/finance/fees`, partly on the parent's phone). Refresh: same page, signed in, scroll reset to top, wrong-role flash for staff | Partly |

## 3. Cold loads (median of 3 runs)

Columns: desktop 1440 unthrottled as served · phone gzipped (Slow 4G, 4× CPU) · phone as served. "JS" is transferred
JavaScript, gzipped / as served. Full per-run data: `coldload-*.jsonl`, medians `coldload-*-medians.json`, phone tables
`cold-phone-tables.md`.

| Role | Route | Desk TTFB | Desk FCP | Desk LCP | Desk content | Desk CLS | Phone FCP | Phone LCP | Phone content | Phone CLS | Phone as served FCP / LCP | JS gz / raw | Requests | Wrong-role notice |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| STUDENT | `/` | 7 ms | 136 ms | 180 ms | 165 ms | 0.05 | 12.0 s | 12.3 s | 12.3 s | 0.02 | 21.8 s / 22.1 s | 642 KB / 2498 KB | 94 | — |
| STUDENT | `/learn/assignments` | 9 ms | 148 ms | 184 ms | 140 ms | 0.03 | 11.2 s | 11.4 s | 11.1 s | 0.02 | 20.1 s / 20.1 s | 550 KB / 2220 KB | 69 | — |
| STUDENT | `/learn/live` | 7 ms | 128 ms | 220 ms | 156 ms | 0.03 | 11.5 s | 12.1 s | 12.0 s | 0.00 | 20.6 s / 21.1 s | 582 KB / 2315 KB | 91 | — |
| STUDENT | `/network` | 7 ms | 128 ms | 216 ms | 155 ms | 0.03 | 11.6 s | 14.4 s | 12.3 s | 0.00 | 20.8 s / 23.3 s | 566 KB / 2256 KB | 80 | — |
| STUDENT | `/network/learning` | 7 ms | 116 ms | 180 ms | 133 ms | 0.03 | 11.4 s | 14.4 s | 11.9 s | 0.00 | 20.7 s / 23.4 s | 564 KB / 2257 KB | 74 | — |
| TEACHER | `/` | 6 ms | 156 ms | 224 ms | 199 ms | **0.65** | 12.0 s | 12.4 s | 12.3 s | **0.23** | 22.0 s / 22.3 s | 642 KB / 2498 KB | 95 | learner shell (no notice) |
| TEACHER | `/teach/grading` | 6 ms | 128 ms | 180 ms | 145 ms | **0.20** | 11.1 s | 11.9 s | 11.3 s | 0.00 | 20.4 s / 20.9 s | 563 KB / 2269 KB | 68 | **3/3** |
| TEACHER | `/network/teaching` | 6 ms | 124 ms | 220 ms | 158 ms | 0.03 | 11.6 s | 14.1 s | 12.3 s | 0.00 | 20.8 s / 22.9 s | 569 KB / 2262 KB | 83 | — |
| PARENT | `/` | 7 ms | 148 ms | 232 ms | 174 ms | **0.53** | 12.0 s | 12.4 s | 12.4 s | **0.14** | 21.8 s / 22.1 s | 642 KB / 2498 KB | 92 | learner shell (no notice) |
| INSTITUTION | `/admin/finance/fees` | 7 ms | 140 ms | 252 ms | 221 ms | 0.03 | 11.6 s | 11.7 s | 12.4 s | 0.04 | 21.1 s / 21.1 s | 575 KB / 2308 KB | 84 | **3/3** |
| INSTITUTION | `/admin/attendance` | 7 ms | 124 ms | 160 ms | 143 ms | **0.90** | 11.4 s | 11.5 s | 11.6 s | **0.32** | 20.7 s / 21.0 s | 569 KB / 2270 KB | 81 | **3/3** |
| NONE | `/sign-in` | 13 ms | 92 ms | 140 ms | 56 ms | 0.00 | 0.49 s | 2.0 s | 0.45 s | 0.01 | 1.8 s / 2.1 s | 441 KB / 1929 KB | 36 | — (**#418 at 1440**) |

- **Same assets on every page.** CSS is 1–2 KB. **Fonts are 1,680 KB on every page** (5 TTFs). They are the largest assets on the phone, ahead of `entry-*.js` (1,447 KB as served, 307 KB gzipped).
- **Images per page (phone):** `/learn/live` 602 KB, `/sign-in` 378 KB, `/network` 321 KB.
- **Errors:** none on signed-in cold loads (0 in 99). `/sign-in` throws #418 on every desktop load and none at 390.
- **Font experiment** (`coldload-phone-gz-nofonts.jsonl`, 3 runs each, phone gzipped):

| Route | With fonts: FCP / content / DCL | Fonts blocked: FCP / content / DCL |
|---|---|---|
| `/learn/assignments` | 11.16 / 11.15 / 10.70 s | **3.97 / 3.97 / 3.56 s** |
| `/teach/grading` | 11.06 / 11.26 / 10.65 s | **3.94 / 4.14 / 3.57 s** |
| `/sign-in` (server-rendered) | 0.49 / 0.45 / 9.88 s (LCP 2.03 s) | 0.39 / 0.35 / 4.48 s (LCP 0.39 s) |

What a phone user sees on a cold load of a signed-in page (filmstrip `film/grading-teacher-390-slow4g-gz-sheet.jpg`):
- **0–11.2 s:** white.
- **11.20–11.42 s:** a lock icon and "This page isn't part of your account" above the **learner's** tab bar (Home / Classes / Assignments / More), in a **serif fallback font** because Inter has not arrived.
- **11.44 s:** Marking appears.
- **11.62 s:** the trial strip appears.
- **11.89 s:** the footer appears.

## 4. Hydration and React error #418

**The real build is server-rendered, not a static export.** `app.json` sets `"web": { "output": "server" }`. The export has
`client/` plus `server/_expo/server/render.js`, and `expo serve` renders each request (TTFB 6–13 ms). That has two very
different consequences.

**1. Signed-in routes are sent empty, so they cannot mismatch, but they are white.**
- `AuthProvider` starts every render, on the server and the client, with `status = 'restoring'` (`lib/auth/auth-context.tsx:50`).
- `RootNavigator` returns `null` while restoring for any non-public path (`app/_layout.tsx:94–96`, `lib/landing.ts:39–43`).
- So the HTML for `/`, `/learn/assignments`, `/admin/finance/fees` … carries a **74-byte `#root`** (`<div class="css-g5y9jx r-13awgt0"><!--$--><!--/$--></div>`).
- The session lives in `sessionStorage` (`token-store.web.ts`), so the server can't know who is signed in. Nothing appears until all the JavaScript has run, then `POST /auth/token/refresh/` (serial), then `/auth/me/`.
- I measured **0 #418 in 99 signed-in cold loads**, and 0 when reloading the lead's five routes signed in (`hydration-418-signed-in-attribution.json`).
- **Correction to approval 1, correction 1.** In all five of the lead's cases the #418 was thrown on `/sign-in`, which the kit's `signIn()` opens before the target route; the error was then attributed to the route. Verified by recording `page.url()` per error.

**2. Public pages are rendered for a 0-px-wide window, so every desktop visitor gets #418.**
- react-native-web's `Dimensions` starts at `{ width: 0, height: 0 }` on the server and reads `window` only when `canUseDOM` (`node_modules/react-native-web/dist/exports/Dimensions/index.js:14–27`).
- Public pages branch on `useWindowDimensions()`, for example `app/sign-in.tsx:25–28` with `DESKTOP_MIN = 900`, and `features/auth/AuthPage.tsx:17`.
- So the server always renders the **phone** layout. A browser at ≥ 900 px renders the desktop layout on its first client render, and React reports **#418** ("server rendered HTML didn't match the client"). It discards the server DOM and renders again.

Width test (`hydration-418-widths.json` and the probe below): the error starts at **exactly 900 px**.

| Width | `/sign-in`, `/welcome`, `/sign-up`, `/forgot-password`, `/curriculums` | Sampled server nodes still in the DOM after hydration |
|---|---|---|
| 390, 768, 899 | 0 errors | 5/16 – 11/32 |
| 900, 959, 960, 1024, 1440 | **1–2 #418 per load** | **1/16 – 1/32**, i.e. ~94% of the server DOM replaced |

**Filmstrips:**
- `film/signin-none-1440-slow4g-gz-sheet.jpg` (gzipped): the stretched phone layout from 0.52 s to 10.04 s; #418 at 10.32 s; the desktop layout at 10.37 s. LCP 10.4 s.
- `film/signin-none-1440-slow4g-sheet.jpg` (as served): the phone layout from 1.9 s to 20.7 s.

**Root cause: verified** (the code, plus the exact-threshold experiment, plus the DOM-survival measurement). Server-rendering the
public pages buys nothing on desktop, because the HTML is thrown away. On phones it does help: `/sign-in` paints in 0.45 s while
signed-in pages take 11 s.

## 5. In-app navigation

Method (`scripts/nav.mjs`): sign in once per portal and click every real menu item (`evidence/menus.json`) in order, then
round again. Round 1 is first visits; round 2 is revisits. Per hop I record:
- a per-document marker (any reload changes it);
- the identity of the visible sidebar / top bar / tab bar (a property set on the DOM node before the click);
- an rAF sampler of the visible h1 and notices;
- every API and chunk request;
- a CDP screencast of each hop, scored for blank page regions (`nav-film/<profile>-<role>-<hop>.jpg`).

Full per-hop tables: `nav-tables.md`, `nav-*-combined.json`.

### Per portal

| Profile · role | Hops | First-visit click→content | Revisit | First visits that blanked | Shell replaced | Reloads | Hops refetching `/auth/me/` |
|---|---|---|---|---|---|---|---|
| desktop · learner | 14 | 372 ms | 72 ms | 6/7 | 2 (`/network`) | 0 | 5 |
| desktop · teacher | 12 | 364 ms | 62 ms | 5/6 | 0 | 0 | 3 |
| desktop · parent | 14 | 365 ms | 62 ms | 6/7 | 0 | 0 | 5 |
| desktop · school | 26 | 371 ms | 61 ms | 12/13 | 2 (`/admin/academics`) | 0 | 12 |
| desktop · Maple staff | 6 | 362 ms | 63 ms | 2/3 | 0 | 0 | 1 |
| phone · learner (no Library) | 12 | 390 ms | 70 ms | 5/6 | 0 | 0 | 3 |
| phone · teacher | 12 | 364 ms | 64 ms | 5/6 | 0 | 0 | 3 |
| phone · parent | 14 | 367 ms | 62 ms | 6/7 | 0 | 0 | 5 |
| phone · school | 24 | 367 ms | 64 ms | 11/12 | 2 (`/admin/academics`) | 0 | 10 |
| phone · Maple staff | 6 | 361 ms | 62 ms | 2/3 | 0 | 0 | 1 |
| throttled phone · learner | 12 | 514 ms (max 1,442) | 110 ms | 5/6 | 0 | 0 | 3 |
| throttled phone · teacher | 12 | 646 ms (max 856) | 95 ms | 5/6 | 0 | 0 | 3 |
| throttled phone · school | 24 | 577 ms (max 826) | 133 ms | 11/12 | 2 | 0 | 10 |

The only first visits that did not blank are the hops back to `/`, which was already loaded. The shell-swap detector flagged
the parent's `/family/attendance` once; I checked the filmstrip and it was a false positive (the in-page child tabs sit near
the top), so I excluded it.

### Representative hops (all numbers measured)

| Profile · role | Hop | Click→content | Blank | Reload | Shell | API calls (`/me`) | Evidence |
|---|---|---|---|---|---|---|---|
| desktop · learner | `/learn/live` → `/learn/assignments` (1st) | 376 ms | page area white **+82 → +399 ms** | no | kept | 3 (0) | `nav-film/desktop-STUDENT-02.jpg` |
| desktop · learner | `/learn/library` → `/network` (1st) | 440 ms | **whole page** white +89 → +389 ms, spinner, then the navy frame | no | **replaced** | 6 (1) | `nav-film/desktop-STUDENT-04.jpg` |
| desktop · learner | `/learn/assignments` → `/learn/library` (revisit) | 62 ms | none | no | kept | 0 | `nav-film/desktop-STUDENT-10.jpg` |
| desktop · school | `/admin/report-cards` → `/admin/academics` (1st) | 387 ms | **whole window incl. sidebar** white +77 → +377 ms | no | **replaced** (different sidebar) | 17 (1) | `nav-film/desktop-INSTITUTION-11.jpg` |
| desktop · school | same, revisit | 75 ms | none | no | replaced | **16** (1): every query refetched | `nav-desktop.jsonl` hop 24 |
| desktop · parent | `/learn/library` → `/family/attendance` (1st) | 369 ms | page area white +84 → +384 ms | no | kept | — | `nav-film/desktop-PARENT-05.jpg` |
| throttled phone · teacher | `/messages` → `/teach/grading` (1st) | 654 ms | page white with only the tab bar, **+94 → +677 ms** | no | kept | 2 (0) | `nav-film/phone-throttled-TEACHER-03.jpg` |
| throttled phone · learner | `/` → `/learn/live` (1st) | 1,281 ms | yes | no | kept | 14 (**2**, duplicate) | `nav-phone-throttled-learner.jsonl` |
| throttled phone · school | `/admin/report-cards` → `/admin/academics` | page has no h1 (never "reached") | 633 ms | no | **replaced** | 17 (1) | `nav-film/phone-throttled-INSTITUTION-11.jpg` |

**Why first visits blank (root cause verified).**

Probe `scripts/blankprobe.mjs`, desktop, `/learn/live` → Assignments, with times measured from the click:

| Time after click | What happened |
|---|---|
| +70 ms | The browser asks for the route's 6 chunks. |
| **+75 ms** | All 6 chunks have arrived. |
| +118 ms | The old page's h1 disappears. |
| (nothing) | Nothing happens for ~250 ms. |
| **+367 ms** | The new screen mounts. |
| +370 ms | The screen's data requests start. |
| +377 ms | The new h1 is visible. |

The same pattern holds for Library (chunks done by +49 ms, data starting at +355 ms). Three things combine:

- **The fallback is empty.** Production Expo Router renders a lazy screen inside Suspense with a `null` fallback (`node_modules/expo-router/build/views/SuspenseFallback.js`: returns `null` outside `__DEV__`).
- **React holds the reveal for 300 ms.** React 19 will not reveal a Suspense boundary sooner than 300 ms after its fallback was shown (`react-dom/cjs/react-dom-client.development.js:30031`, `FALLBACK_THROTTLE_MS = 300`, applied at `:18201–18206` and `:20311`).
- **The navigation isn't a transition.** It is not wrapped in `startTransition`, so React shows the fallback instead of keeping the old screen.

So each first visit costs at least 300 ms of white, even when the chunk arrives in 5 ms. On a phone network it costs `max(300 ms, chunk download)`, plus a data round trip that only starts after the mount.

**Shell swaps (root cause verified in code).** On desktop, the learner's and staff's shell comes from `AppShell`: the learner header or the generic `Sidebar`. "Live design" pages (`lib/live-designs.ts:6–9`: `/network*`, `/admin/academics`, `/admin/finance/fees`, `/learn/schools`, `/learn/apply`) set `ownFrame`, so `AppShell.tsx:108–110,133` removes the shell, and the page draws its own frame inside the screen. Going in or out of one of those pages therefore unmounts one shell and mounts another. `PortalScreen` was written to keep one frame per portal, but it only does so in design builds (`AppShell.tsx:94,101`: `if (!design) return null`).

**Mode switching (INSTITUTION, `modeswitch-*.jsonl`):**
- No reload and the shell is kept.
- The first switch into teacher mode takes 372 ms (desktop) / 365 ms (phone), with blank frames on both (1 on desktop, 3 on the phone). Later switches take 50–70 ms.
- Every switch refetches **7–11 endpoints**, including `/auth/me/`. `/access/?payer=teacher` is fetched twice in one switch (at +44 ms and +1,067 ms).

**DOM growth.** `openMenuPage` pushes a singular screen (`lib/menu-nav.ts:22–24`), so every visited page stays mounted. The DOM grew from 437 to **2,984** nodes over the learner's desktop loop, and to **~5,700** on the school's phone loop. This is what makes revisits instant. The memory cost on low-end phones was not measured.

## 6. Back, forward and refresh (`backfwd-*.jsonl`)

| Case | Back | Forward | Refresh |
|---|---|---|---|
| Learner, `/learn/live` → Assignments (menu), desktop / phone | 10–11 ms, no reload, same DOM node, **0 API**; scroll kept (900 → 841, the page maximum, on desktop; 900 on the phone) | 23–24 ms, no reload, **3 API refetches** (the popped screen remounts) | 95–101 ms locally; same page, signed in; scroll **reset to 0**; 6 API calls |
| School, `/admin/finance/fees` → Attendance, desktop | 53 ms, no reload, same node, 0 API; **scroll lost (900 → 0)** | 75 ms, no reload, **13 API** | **"This page isn't part of your account" flashed**; 17 API; scroll reset |
| Parent, `/family/attendance` → Fees, desktop / phone | 11–21 ms, no reload, 0 API; scroll kept on desktop (628, the maximum); **phone 900 → 734** | 24–27 ms, 2 API | 85–111 ms; scroll reset |
| Teacher `/network/teaching` → Marking; school phone `/admin/finance/fees` → Attendance | **No menu route exists**: the network frame has no Marking, and the fees page's phone tabs have no Attendance. The harness had to type the URL, so Back and Forward were full document loads (expected for a typed URL) | — | Wrong-role notice on refresh (teacher and school) |

## 7. Data fetching

- **The request chain on every cold load.** HTML; then **45–75 `defer` scripts and 5 preloaded fonts**, all on HTTP/1.1, because `expo serve` has no HTTP/2 or compression; then the JavaScript runs; then `POST /auth/token/refresh/` (serial; the refresh token is in `sessionStorage`); then `/auth/me/` alongside the page's own queries; then, once `/me` has resolved the portal, a second wave.
- **The second wave for staff** is `/inbox/summary/`, **`/auth/me/` again**, and `/access/?payer=<role>`. It follows a wasted `GET /access/?payer=learner` → **403** (RT-013).

| Cold load (desktop, run 1) | API calls | `/auth/me/` | `/access/` calls | N+1 |
|---|---|---|---|---|
| learner pages | 6–15 | 1 | 1 | — |
| teacher `/`, `/teach/grading` | 8–13 | **2** | 2 (learner 403 + teacher) | — |
| teacher `/network/teaching` | 11 | 1 | 2 | `classes/{id}/roster/` ×3 |
| parent `/` | 10 | **2** | 1 (learner, 403) | — |
| school `/admin/finance/fees` | 17 | **2** | 2 | — |
| school `/admin/attendance` | 17 | **2** | 2 | **`attendance/daily/?class=N` ×10**, one per class |

- **Refetch on navigation.** The `QueryClient` sets only `retry: 1` (`app/_layout.tsx:36`). `staleTime` is 0 for every query except curriculum and school data, and refetch-on-mount and refetch-on-window-focus are left at TanStack's defaults. Every component that newly mounts `useMe()` refetches `/auth/me/`: **24/36 desktop and 22/34 phone first-visit hops**.
- **Polling.** Messages poll every 30 s (`lib/messages/queries.ts:34`) and inbox every `UNREAD_POLL_MS` (`lib/inbox/queries.ts:25`).
- **The API is not the bottleneck** (`api-timings.tsv`, 44 endpoints × 5 runs). The slowest median is 5.5 ms (`/grading/records/`), the largest response 12 KB (`/network/feed/`). On a phone, latency comes from the number of **serial** round trips (refresh → me → access → data), not the server.

## 8. Bundle

- **`npm run check:bundle` passes** (`check-bundle.txt`): `/sign-in` 407 KB, `/welcome` 438 KB, `/schools/pricing` 423 KB, against a 445 KB budget. **It measures three public pages only.**
- **Per-route first-load JS** of the real build (`route-js.json`, gzip level 6):

| Route | Scripts | Raw | Gzipped | Over budget |
|---|---|---|---|---|
| `/sign-in` | 21 | 1,848 KB | 411 KB | — |
| `/welcome` | 32 | 1,933 KB | 443 KB | — |
| `/` (several portals' homes) | **72** | 2,402 KB | **597 KB** | **+152 KB** |
| `/learn/assignments` | 50 | 2,130 KB | 512 KB | +67 KB |
| `/learn/live` | 56 | 2,223 KB | 542 KB | +97 KB |
| `/network` | 60 | 2,239 KB | 549 KB | +104 KB |
| `/teach/grading` | 49 | 2,179 KB | 525 KB | +80 KB |
| `/admin/finance/fees` | 58 | 2,271 KB | 558 KB | +113 KB |
| `/admin/attendance` | 54 | 2,234 KB | 545 KB | +100 KB |
| `/curriculum` (smallest signed-in) | 45 | 2,114 KB | 505 KB | +60 KB |
| `/learn/plan` ("Coming soon") | 64 | 2,392 KB | 596 KB | +151 KB |
| `/learn/careers` ("Coming soon") | 68 | 2,581 KB | **652 KB** | **+207 KB** |

All 24 signed-in routes measured are over the budget. The rest are in `route-js.json`.

**The largest chunks.**
- `entry` is 1,447 KB raw / 307 KB gzipped and loads on every page. Its biggest modules are the route table (368 KB raw / 20 KB gzipped: every route's chunk paths) and React DOM (204 KB raw).
- `careers` is 268 / 76 KB. It is the full Career Compass design, loaded to show "Coming soon".
- `index` (`/`) is 163 / 44 KB. It holds **more than one portal's home view** (learner and parent home strings confirmed in it), so a role downloads homes it never sees.
- `__shared-b44b…` is 129 / 35 KB. It contains the teacher calendar's **hard-coded sample data**: `features/teacher/calendar/ScheduleLiveModal.tsx` ships "O-Level Mathematics · Term 3 Cohort A (32 students)" and "Thu, 29 Oct 2026" slots in the real build, although `@/mock` is correctly stubbed out by `metro.config.js`.

**Other bundle facts.**
- Every signed-in page also loads the `sign-in` chunk, because it is the Stack anchor.
- 320 chunk files, 7.5 MB raw.
- **`Cache-Control: public, max-age=0`** on content-hashed chunks: a repeat visit revalidates every file. The header is observed; its cost was not measured.

## 9. Long tasks (Chrome traces, `traces/`, `longtasks-*.jsonl`)

| Page | CPU | Main thread busy on load | Long tasks | Longest | TBT | Menu hop: reached / busy / longest |
|---|---|---|---|---|---|---|
| School `/admin/finance/fees` | 1× | 384 ms | 1 | 87 ms | 37 ms | → Attendance: 146 ms / 211 ms / none > 50 ms |
| Learner `/network` | 1× | 241 ms | 0 | — | 0 | (no learner menu item reachable on the network frame) |
| Teacher `/` | 1× | 266 ms | 0 | — | 0 | → Marking: 97 ms / 112 ms / none |
| School `/admin/finance/fees` | **4×** | 1,039 ms | 5 | **257 ms** | **372 ms** | (Attendance not in the page's phone tabs) |
| Learner `/network` | **4×** | 1,215 ms | 6 | **252 ms** | **423 ms** | → Assignments: 308 ms / 564 ms / 112 ms (TBT 65) |
| Teacher `/` | **4×** | 987 ms | 4 | 177 ms | **263 ms** | → Marking: 178 ms / 274 ms / none |

Navigation itself is cheap on the main thread. The 300 ms first-visit blank is a deliberate wait (FP-002), not CPU work. Load
TBT on a mid phone is over target.

## 10. Images (`images.json`)

| Image | Format, size | Natural → shown | Pixel ratio vs need | Where |
|---|---|---|---|---|
| `brand/logo-mark.png` | PNG 119 KB | 466×411 → 34×30 | **188×** (desktop), 18× (phone, DPR 3) | every signed-in page |
| `logo-wordmark.png` | PNG 94 KB | 1021×118 → 104×12 | **97×** | every signed-in page |
| `logo-mark-light.png` / `wordmark-light.png` | PNG 98 / 66 KB | → 45×40 / 156×18 | 106× / 43× | sign-in, network |
| `network-campus.jpg` | JPEG 165 KB | 1280×548 → **96×96** | 76× | `/network` sidebar |
| `classes-hero.png` | **PNG** 250 KB (a photo-like hero) | 1148×350 → 695×212 | 2.7× | `/learn/live` |
| `hero-learners.jpg`, `hero-teacher.jpg` | JPEG 108 KB | 1600×533 → 494×330 | 5–7× | network heroes |
| `thumb-*.png` (class thumbnails) | PNG 55–60 KB each | 296×150 → 178×90 (desktop) / 44×44 (phone) | 2.5–2.8× | `/learn/live` |

**No WebP or AVIF anywhere.** **Every `<img>` has `loading="lazy"`**, including the logos and the hero images that are the LCP
candidates. The brand images alone add ~210 KB to every signed-in page.

## 11. Defects

Platforms: every defect was **seen on web only**. Desktop web is 1440×900; phone web is 390×844 with `isMobile`, touch and DPR 3. The installed web app (PWA) was not checked, and native iOS/Android were not checked (Agent 10).

---

### FP-001 · P1 · Signed-in pages are sent empty and stay white for ~11 s on a phone (~21 s as served today)

- **Portal / route:** Every signed-in page, all roles, on every cold open or refresh. Examples: `/`, `/learn/assignments`, `/teach/grading`, `/admin/attendance`.
- **Components:**
  - `app/_layout.tsx:94–96` (`RootNavigator` returns `null` while `status === 'restoring'`)
  - `lib/auth/auth-context.tsx:50,55–67` (restore = refresh call, then status)
  - `app.json` `web.output: "server"`
  - `+html.tsx` (no shell markup)
  - Fonts: FP-007. JS weight: FP-008.
- **Platforms:** Seen on phone web (11.1–12.4 s gzipped, 20.1–22.3 s as served) and desktop web (0.13–0.22 s on this machine, white until then). PWA not checked. Native not checked: the native apps have no server HTML; they show the splash screen while restoring.
- **Steps:**
  1. Sign in on a phone (Slow 4G, mid-range CPU).
  2. Reload `/learn/assignments`.
- **Expected:** The app frame and a skeleton within ~1–2 s; content within 3 s.
- **Actual:** A white screen until 11.15 s (median of 3). The as-served build is white until 20.1 s.
- **Evidence:** `coldload-phone-gz.jsonl`, `coldload-phone-raw.jsonl`, `film/grading-teacher-390-slow4g-gz-sheet.jpg`, `curl http://localhost:8098/learn/assignments` (`#root` is 74 bytes).
- **Root cause: verified.**
  - No server or early markup for signed-in routes.
  - First paint waits for **all** of the following:
    - 5 preloaded TTFs (1.68 MB), which cost **7.1 s** on their own (experiment);
    - 45–75 script files (510–640 KB gzipped) over HTTP/1.1;
    - JS execution (TBT 263–423 ms at 4×);
    - `refresh`, then `/me`.
  - As served, the JS is also uncompressed (2.2–2.5 MB).
- **Impact:** Every learner opening Maple on a typical phone stares at a blank page for 11–20 s, which reads as "the app is broken". This is the largest single performance problem.
- **Recommended fix (works on all four platforms):**
  1. Fix the fonts (FP-007).
  2. While `restoring`, render the **app frame with a neutral skeleton** instead of `null`, on the web and in the server HTML. The server can render the shell because the portal is unknown, not wrong. Native keeps its splash.
  3. Serve the web build with gzip or brotli, HTTP/2, and `Cache-Control: immutable` on hashed chunks.
  4. Cut first-load JS (FP-008).
  5. Start `/auth/me/` with the refresh response, or have the refresh return the user, so one round trip is saved.
- **Acceptance test:** On the Lighthouse mobile profile, a cold load of `/learn/assignments` reaches FCP ≤ 1.8 s and LCP ≤ 2.5 s (median of 3), and no frame after 1 s is white.

### FP-002 · P2 · The first visit to every page blanks the page area for ≥ 300 ms ("navigation blanks the screen")

- **Portal / route:** All portals, every menu destination not yet opened in the session: **81 of 94** first-visit hops.
- **Components:**
  - Expo Router lazy screens: `node_modules/expo-router/build/useScreens.js:311` and `views/SuspenseFallback.js` (fallback `null` in production)
  - React 19 `FALLBACK_THROTTLE_MS = 300` (`react-dom-client.development.js:30031`)
  - Menus navigate with `router.push` outside a transition (`lib/menu-nav.ts:22–24`)
- **Platforms:** Seen on desktop web (median 300 ms white) and phone web (unthrottled 117 ms median as scored; throttled 333 ms median, up to ~600 ms). PWA not checked. Native probably not affected (one bundle, no lazy chunks); unconfirmed.
- **Steps:**
  1. Sign in as TEACHER.
  2. Click Marking for the first time.
- **Expected:** The current page stays until the next one is ready, or a skeleton shows; content within ≤ 300 ms.
- **Actual:**
  - The page area is white from +82 to +399 ms, with only the sidebar or tab bar showing.
  - On a throttled phone it is white from +94 to +677 ms.
  - On designed-frame pages the **whole window** is white (FP-005).
- **Evidence:** `nav-desktop.jsonl`, `nav-phone*.jsonl`, `nav-film/desktop-STUDENT-02.jpg`, `nav-film/phone-throttled-TEACHER-03.jpg`; probe output in section 5 (chunks done at +75 ms, screen mounted at +367 ms).
- **Root cause: verified** (timing probe plus the React and Expo Router source).
- **Impact:** Every new page "flashes white". This is exactly Edwin's report. It also delays the page's data requests by 300 ms, because they start only after the mount.
- **Recommended fix:**
  - Wrap menu navigation in `startTransition`, so React keeps the old screen visible while the new one suspends.
  - Prefetch each menu destination's route chunk when the shell mounts or on idle (Expo Router `router.prefetch(href)`, or import the menu routes' modules on idle).
  - Give the root layout a real `SuspenseFallback`: the page skeleton, not `null`.
  - On native this is harmless: no lazy chunks there.
- **Acceptance test:** In the navigation loop (`scripts/nav.mjs`), **0** hops have a page-region frame ≥ 98.5% uniform, and first-visit click→content is ≤ 300 ms on desktop.

### FP-003 · P2 · Staff see the learner's shell, and often "This page isn't part of your account", on every cold load and refresh (RT-005, widened)

- **Portal / route:** Teacher, parent, school and Maple staff, on every cold load and refresh, including `/`. The notice appears on pages outside the learner area (`/teach/grading`, `/admin/*`): **3/3 loads** each.
- **Components:**
  - `lib/portal-context.tsx:44` and `lib/access/use-role.ts:13` (fall back to `['learner']` until `/me` loads)
  - `AppShell.tsx:43–44,110,131` (draws the learner chrome and `NotForRole`)
  - `access-context.tsx:70–72,152–163` (asks `payer=learner` and gets a 403)
- **Platforms:** Seen on desktop web (learner top bar labelled "Learner" plus the notice, ~80 ms: `film/attendance-inst-1440-fast-sheet.jpg`, frame `002-321ms.jpg`; teacher home `film/home-teacher-1440-fast-sheet.jpg`) and phone web (learner tab bar plus the notice, 11.20 → 11.42 s: `film/grading-teacher-390-slow4g-gz-sheet.jpg`). Refresh: `backfwd-*.jsonl` (school and teacher). PWA not checked. Native likely (shared code), not checked.
- **Steps:**
  1. As INSTITUTION, open `/admin/attendance` (or refresh it).
- **Expected:** A neutral frame until `/me` is known.
- **Actual:**
  - The learner top bar (Home / Classes / Assignments / Library / Network / More, "Learner") with the lock notice.
  - Then the school sidebar replaces it.
  - Two `/auth/me/` calls and a 403 `/access/?payer=learner`.
- **Evidence:** as listed above; `coldload-desktop.jsonl` `notices`, `apis`.
- **Root cause: verified.** The portal default is "learner", not "unknown".
- **Impact:**
  - Staff are told they don't belong, and see another role's menu on every refresh.
  - It causes a whole-shell swap on load.
  - It costs two wasted API calls.
- **Fix:**
  - Have `usePortal` / `useWho` return `pending` while `me` is loading.
  - `AppShell` then renders a neutral frame with no menu, and `forbidden = false`.
  - `useLiveAccess` stays disabled until the portal is known.
  - Works the same on all platforms.
- **Acceptance test:** On a throttled refresh of `/admin/attendance`, no frame shows "Learner" or the lock notice, and the load makes 0 4xx requests and one `/auth/me/` call.

### FP-004 · P2 · Public pages throw #418 at ≥ 900 px: the server renders the phone layout and the browser throws it away

- **Portal / route:** Every public page at ≥ 900 px (`/sign-in`, `/welcome`, `/sign-up`, `/forgot-password`, `/curriculums`, `/about`, `/help` …).
- **Components:** react-native-web `Dimensions` is 0×0 on the server (`dist/exports/Dimensions/index.js:14–27`). Width branches in `app/sign-in.tsx:25–28` (`DESKTOP_MIN = 900`), `features/auth/AuthPage.tsx:17`, `AuthChrome.tsx:67`, `features/public/*`.
- **Platforms:** Seen on desktop web, from 900 px up. Not on phone web (≤ 899 px: 0 errors). PWA not checked. Native not applicable (no server rendering).
- **Steps:**
  1. Signed out, open `/sign-in` at 1440×900 on a slow line.
- **Expected:** The desktop sign-in page, with no console error.
- **Actual:**
  - The phone layout stretched across 1440 px from 0.52 s to 10.04 s (gzipped).
  - `Minified React error #418 (args: HTML)`.
  - The desktop layout appears at 10.37 s.
  - ~94% of the server DOM is replaced.
- **Evidence:** `film/signin-none-1440-slow4g-gz-sheet.jpg`, `film/signin-none-1440-slow4g-sheet.jpg`, `hydration-418-widths.json` (threshold exactly 900), probe table in section 4.
- **Signed-in pages:** **not affected.** 0 in 99 cold loads. The lead's sightings came from the kit's `/sign-in` step: `hydration-418-signed-in-attribution.json`.
- **Root cause: verified.**
- **Impact:** Desktop visitors see the wrong layout, then a full re-render, so server rendering is wasted. On a slow connection the wrong layout lasts for seconds.
- **Fix:**
  - Don't branch the first render on window width. Use CSS media queries (react-native-web `StyleSheet` with `@media` via a responsive style helper), or render both layouts and hide one with CSS.
  - Alternatively, render a width-neutral server output and switch only after mount (`useEffect`), accepting one swap.
  - Native is unchanged.
- **Acceptance test:** No `pageerror` on any public page at 1440 or 390; at 1440 the first painted frame already shows the desktop layout.

### FP-005 · P2 · Designed-frame pages tear down and rebuild the whole shell ("the interface rebuilds")

- **Portal / route:** On desktop:
  - learner, teacher and parent `/network*`
  - school `/admin/academics` and `/admin/finance/fees`
  - also `/learn/schools` and `/learn/apply` (from the code; not navigated)
- **Components:**
  - `lib/live-designs.ts:6–9`
  - `AppShell.tsx:74–78,91,108–110,133` (`ownFrame` drops the shell)
  - `AppShell.tsx:94,101`: `PortalScreen`'s shared frame is limited to design builds (`if (!design) return null`)
  - Each designed page draws its own frame (`features/portal/PortalFrame.tsx`, network frame)
- **Platforms:** Seen on desktop web. Phone web shows the tab-bar variant (RT-012: the parent's network tab bar and the school fees tabs differ). PWA not checked. Native likely (shared shell logic), not checked.
- **Steps:**
  1. As STUDENT on desktop, click Network.
  2. Then try to open Fees.
- **Expected:** The same header stays, and the page changes beneath it.
- **Actual:**
  - The whole page is white from +89 to +389 ms, then a spinner, then a different navy frame.
  - The learner's menu items (Home, Classes, Assignments, Library, Fees, Curriculum) **are not on the page**; only browser Back leaves.
  - The school's `/admin/academics` swaps to a different sidebar that lacks "Student ledger".
  - The teacher's `/network/teaching` has no "Marking".
  - A revisit of `/admin/academics` refetched 16 endpoints.
- **Evidence:** `nav-film/desktop-STUDENT-04.jpg`, `nav-film/desktop-INSTITUTION-11.jpg`, `peek-STUDENT-_network-desktop.jpg`; "NOT ON /network" / "NOT ON /admin/academics" lines in `nav-desktop.jsonl`.
- **Root cause: verified** (code plus filmstrips).
- **Impact:** Moving between School Network and the rest of a portal looks like leaving one app and entering another, and people lose their menu.
- **Fix:**
  - One frame per portal at the layout level in real builds too: enable `layoutFrame` / `PortalScreen` for real builds.
  - Let designed pages render content only, or make the network frame include the portal's menu.
  - The same structure works on native.
- **Acceptance test:** Clicking every menu item twice round, the visible sidebar or top bar DOM node is identical on every hop, and every portal menu item is reachable from every page.

### FP-006 · P2 · Large layout shifts: the free-trial strip and the site footer

- **Routes:**
  - Teacher `/`: CLS 0.65 desktop, 0.23 phone.
  - Parent `/`: 0.54 / 0.14.
  - School `/admin/attendance`: **0.90** / 0.32.
  - Teacher `/teach/grading`: 0.20.
- **Components:**
  - `features/access/TrialStrip.tsx:17` (`if (!access) return null`): the strip appears above everything once `/access/` answers.
  - `components/shell/PageScroll.tsx:38–40`: the lazy site footer renders directly under a page that is still a spinner, and is pushed off-screen when the data arrives. The comment at `:8–9` assumes it is "below the fold".
  - Also the shell swap of FP-003.
- **Platforms:** Seen on desktop web and phone web. PWA not checked. The trial strip is shared code (native likely); the footer is web-only.
- **Steps:** Cold-load the teacher's home at 1440.
- **Expected:** CLS ≤ 0.1.
- **Actual:** 0.65. Filmstrip: the strip is inserted at +867 ms and the page drops by its height.
- **Evidence:** `coldload-desktop.jsonl`, `film/home-teacher-1440-fast-sheet.jpg` (frame `011-884ms.jpg`), `film/attendance-inst-1440-fast-sheet.jpg` (frames at 404–521 ms: the navy footer under the spinner, then pushed down).
- **Root cause: verified.**
- **Impact:** Content jumps under the reader's finger or cursor; mis-taps.
- **Fix:**
  - Reserve the strip's height while `access` loads, or overlay it.
  - Don't render the footer until the page's primary query has settled. Alternatively, give the page a minimum height of one viewport so the footer starts below the fold.
- **Acceptance test:** CLS ≤ 0.1 on all 12 routes in `scripts/coldload.mjs`, at both profiles.

### FP-007 · P1 · Fonts: 1.68 MB of TTF preloaded on every page (part of FP-001)

- **Route:** All pages. The HTML has 5 × `<link rel="preload" as="font">` and `@font-face` rules with no `font-display`.
- **Component:** `lib/fonts/inter.ts` (5 faces: 400, 400 italic, 500, 600, 700, TTF from `@expo-google-fonts/inter`), loaded via `useFonts` in `app/_layout.tsx:39`.
- **Platforms:** Seen on desktop web and phone web. Native bundles the fonts locally (not a network cost; not checked).
- **Steps:**
  1. Cold-load any page on the phone profile.
  2. Load it again with font requests blocked.
- **Actual:**
  - With fonts: FCP 11.16 s.
  - With fonts blocked: **3.97 s** (`/learn/assignments`; `/teach/grading` 11.06 → 3.94 s).
  - Text first paints in a serif fallback (`film/grading-teacher-390-slow4g-gz/`).
- **Evidence:** `coldload-phone-gz.jsonl` vs `coldload-phone-gz-nofonts.jsonl`; `curl /learn/assignments | grep preload`.
- **Root cause: verified** (a controlled experiment, 3 runs each).
- **Fix:**
  - On the web: WOFF2, a Latin subset, `font-display: swap`, at most 2–3 weights.
  - Drop the italic, or synthesize it.
  - Preload only the 400 weight.
  - Set a sans-serif fallback stack (not the browser's serif default).
  - Native keeps the TTFs.
- **Acceptance test:** Total font bytes ≤ 150 KB on a cold load, and FCP on the phone profile no worse than with fonts blocked +0.3 s.

### FP-008 · P2 · Every signed-in route is over the 445 KB JS budget; the budget check doesn't look at them

- **Routes:** All 24 signed-in routes measured: 505–652 KB gzipped, 45–75 files (`route-js.json`).
- **Components:**
  - `scripts/check-bundle.mjs:21` (`PAGES = ['/sign-in', '/welcome', '/schools/pricing']`)
  - `app/(app)/index.tsx` route chunk: carries several portals' home views
  - Design-only code behind "Coming soon" (`/learn/careers` 652 KB, `/learn/plan` 596 KB)
  - Hard-coded sample schedule in `features/teacher/calendar/ScheduleLiveModal.tsx`
  - `expo serve` sends JS uncompressed with `Cache-Control: max-age=0`
- **Platforms:** Seen on desktop web and phone web. Native ships one bundle (not checked).
- **Expected:** ≤ 445 KB, enforced in CI for signed-in routes.
- **Actual:** As listed above. `check:bundle` passes.
- **Evidence:** `check-bundle.txt`, `route-js.json`, section 8.
- **Root cause: verified** (measured; the script's page list).
- **Fix:**
  - Add signed-in routes to `check-bundle.mjs`.
  - Split `/` by portal (lazy-import the active portal's home).
  - Don't import design views on routes that render "Coming soon" in real builds.
  - Move sample constants out of components.
  - Serve with brotli, HTTP/2 and immutable caching.
- **Acceptance test:** `check:bundle` covers `/`, `/learn/assignments`, `/teach/grading`, `/admin/finance/fees` and `/network`, and each is ≤ 445 KB.

### FP-009 · P3 · Refetching and request waterfalls

- **Components:**
  - `app/_layout.tsx:36` (`QueryClient` with default `staleTime: 0`)
  - `useMe()` in `auth-context.tsx:127–139` is used by many components, so each new mount refetches.
  - `access-context.tsx:152–163`
  - `/admin/attendance`: one `attendance/daily/?class=N` per class (×10)
  - Teacher pages: `classes/{id}/roster/` ×3
  - Mode switch (`ContextSwitcher.tsx:130–145`) refetches everything
- **Platforms:** Seen on desktop web and phone web. Native likely (shared code), not checked.
- **Actual:**
  - `/auth/me/` is requested twice on every staff cold load.
  - It is refetched on 24/36 desktop and 22/34 phone first visits.
  - Two hops fetched it twice inside the hop.
  - Mode switches make 7–11 calls, including a duplicate `/access/?payer=teacher`.
  - A revisit of `/admin/academics` made 16 calls.
- **Evidence:** `nav-*.jsonl` (`meRefetch`, `dupApi`, `api`), `modeswitch-*.jsonl`, `coldload-desktop.jsonl`, `api-timings.tsv`.
- **Root cause: verified** (request logs plus TanStack defaults).
- **Impact:** On a phone each extra call is 150–600 ms of radio time and data cost. Today it is mostly hidden behind FP-002.
- **Fix:**
  - `staleTime` of a few minutes for `me` and `access`, with no refetch on mount for them.
  - A batched school attendance endpoint (`attendance/daily/?school=…&date=…`).
  - On a mode switch, invalidate only portal-scoped keys.
- **Acceptance test:** A full menu loop makes exactly one `/auth/me/` call, and `/admin/attendance` loads with ≤ 3 attendance calls.

### FP-010 · P2 · Main-thread blocking on phones

- **Routes:** `/admin/finance/fees`, `/network`, teacher `/` at 4× CPU: TBT 372 / 423 / 263 ms; longest tasks 257 / 252 / 177 ms (`longtasks-phone.jsonl`, `traces/phone-*`).
- **Platforms:** Seen on phone web (emulated CPU). Desktop is fine (TBT 0–37 ms). Native not checked.
- **Root cause: probable.** Parsing and executing ~2.2 MB of JS (the trace's scripting time dominates), plus first render of large design trees. A per-function attribution was not done.
- **Fix:** Reduce JS (FP-008), and split heavy design views so they render below the fold after first paint.
- **Acceptance test:** TBT ≤ 200 ms at 4× CPU on these three pages.

### FP-011 · P3 · Oversized, unoptimised and lazy above-the-fold images

- **Details:** Section 10. Logos at 466×411 / 1021×118 PNG (119 + 94 KB) shown at 34×30 / 104×12 on every signed-in page; a 165 KB photo at 96×96; PNG used for photo-like heroes and thumbnails; no WebP/AVIF; all images `loading=lazy`, including LCP candidates.
- **Platforms:** Seen on desktop web and phone web. Native resizes differently (not checked).
- **Root cause: verified** (`images.json`).
- **Fix:**
  - SVG for the logo.
  - `srcset`-sized WebP/AVIF for photos.
  - `loading="eager"` + `fetchpriority="high"` for the hero/LCP image.
  - Thumbnails at 2× their display size.
- **Acceptance test:** No image over 2× its displayed pixels at the device DPR, and brand images ≤ 10 KB in total.

### FP-012 · P3 · History details: scroll lost on Back for designed pages, reset on refresh; Forward refetches

- **Actual:**
  - Back from Attendance to `/admin/finance/fees` (desktop) returned to the top (900 → 0) although the same DOM node was kept.
  - The parent's phone `/family/attendance` came back at 734 instead of 900.
  - Every refresh lands at the top.
  - Forward remounts the popped screen and refetches its queries (2–13 calls).
  - Back itself is good: no reload, 0 API calls, 10–53 ms.
- **Platforms:** Seen on desktop web and phone web. Native not checked.
- **Evidence:** `backfwd-desktop.jsonl`, `backfwd-phone.jsonl`.
- **Root cause: unknown** for the fees page. Probable: the designed frame's scroll container is re-laid-out when the screen is shown again.
- **Fix:** Persist and restore the page scroller's offset per route key; keep popped screens' query data fresh (`staleTime`).
- **Acceptance test:** Back to any page restores its scroll within 10 px.

## 12. Root causes: verified vs probable

| Cause | Status | How |
|---|---|---|
| Signed-in HTML is empty because `RootNavigator` returns `null` while restoring | **Verified** | Server HTML (74-byte `#root`), `app/_layout.tsx:94–96` |
| Fonts are the biggest share of the phone's white screen | **Verified** | Controlled experiment: 11.2 → 4.0 s |
| #418 = server renders width 0 (phone layout), client renders desktop | **Verified** | RNW source, exact 900 px threshold, DOM-survival counts, filmstrip |
| #418 does not occur on signed-in pages; earlier sightings were the kit's `/sign-in` | **Verified** | Attribution test, 99 clean cold loads |
| First-visit blank = `null` Suspense fallback + React's 300 ms throttle, outside a transition | **Verified** | Request/mount timing probe, React and Expo Router source |
| Shell rebuild = designed pages draw their own frame; the shared frame is design-build-only | **Verified** | Code, plus filmstrips of the swap |
| Wrong-role flash = portal defaults to learner before `/me` | **Verified** | Code (already confirmed by the lead), filmstrips on desktop and phone |
| CLS = trial strip inserted late; footer under the spinner | **Verified** | Code plus filmstrip frames |
| `/me` refetches = `staleTime: 0` with new observers mounting | **Verified** | Request logs plus the `QueryClient` config |
| Phone TBT is JS parse/execute and large first renders | Probable | Trace totals; no per-function attribution |
| Scroll lost on Back for `/admin/finance/fees` | Unknown | Observed only |

## 13. Suspected but not confirmed

- **Refreshing during the token refresh may sign people out.** Refresh tokens are single-use and rotated (`session.ts:99–125`), and the new one is written to `sessionStorage` only after the response. A reload that lands between the server rotating the token and the browser storing it would leave a spent token, which means signed out. I didn't try it, because it needs timed interruption of the auth call. It could explain occasional "kicked out on refresh" reports.
- **Repeat visits are slower than they need to be.** Hashed chunks are served with `max-age=0`, so each repeat visit makes ~50–75 conditional requests. Header observed; time not measured. Depends on the real host.
- **Memory on low-end phones.** All visited screens stay mounted (DOM grew to ~5,700 nodes). Not measured.
- **`/admin/academics` has no visible h1** on the phone (never "reached" in 3 runs). This possibly overlaps RT-017; not investigated.
- **Native apps.** FP-003, FP-005, FP-006 (trial strip), FP-009 and FP-012 live in shared React Native code and are likely on iOS and Android. FP-001 (server HTML), FP-002 (lazy chunks), FP-004 and FP-007 are web-specific. Not checked: Agent 10.
- **PWA (standalone).** Not emulated. The installed app uses the same build, so everything above is expected to apply.

## 14. Evidence index (`evidence/frontend-performance/`)

**Cold loads**
- `coldload-{desktop,phone-gz,phone-raw}.jsonl`, `*-medians.json`, `coldload-phone-gz-nofonts.jsonl`, `cold-phone-tables.md`

**Filmstrips**
- `film/*-sheet.jpg` and frame folders (`film/<slug>/NNN-<ms>.jpg`)
- Cold loads: sign-in desktop as served and gzipped; teacher marking on the phone, gzipped; teacher home desktop; school attendance desktop

**Navigation**
- `nav-*.jsonl`, `nav-*-combined.json`, `nav-tables.md`
- `nav-film/<profile>-<role>-<hop>.jpg` (one contact sheet per hop)
- `modeswitch-*.jsonl` and `nav-film/modeswitch-*.jpg`

**History**
- `backfwd-*.jsonl`

**Hydration**
- `hydration-418-widths.json`, `hydration-418-signed-in-attribution.json`, `hydration-418-dev-messages.json`

**Data, bundle and rendering**
- `api-timings.tsv`, `route-js.json`, `check-bundle.txt`
- `traces/*.json` (Chrome traces), `longtasks-*.jsonl`
- `images.json`

**Screenshots and scripts**
- `peek-*.jpg`
- `scripts/` (harness: `lib.mjs`, `film.mjs`, `coldload.mjs`, `nav.mjs`, `modeswitch.mjs`, `backfwd.mjs`, `trace.mjs`, `images.mjs`, `blankprobe.mjs`, `gzproxy.mjs`, `routejs.py`, `summ_*.py`)

Servers I started (the gzip proxy on :8086, the dev server on :8099, and `check:bundle`'s :8093) are all stopped. Ports 8083, 8088 and 8098 were never restarted or reconfigured.
