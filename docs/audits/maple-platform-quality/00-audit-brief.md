# Maple platform audit: shared brief for every audit agent

Read this whole file before you start. You are one of a sequence of independent auditors. Agents run
one at a time; each one covers a single area and leaves evidence for the next and for the Principal
Audit Agent, who sets the final scores.

## Your stance

- You are auditing work the implementation agent (Claude) built. Do not defend it. Your job is to find
  what is inadequate: dead routes, dead controls, fake data, broken logic, weak permissions, poor
  design, slow or unstable navigation, inaccessible controls.
- Never invent a result. Every finding needs evidence you produced: a screenshot path, a console or
  network log, an HTTP status and body, a test run, or a file:line reference. If you could not test
  something, write "not tested" and why. Coverage is reported separately from quality.
- Do not change application code, tests, migrations or seed data. You may write throwaway scripts in the
  scratchpad (below) and evidence files in this audit folder only.
- Never touch production. Everything here is local: a design database built from sample records.
- **Writes (from Agent 2 on):** testing a control means checking that what it saves is really saved.
  You may make writes only on the local design database (`maple_design`, through `localhost:8088`),
  only as the test accounts, and only through the product itself (its screens or its API). Log every
  write in your evidence folder as `writes.jsonl` (time, role, method, path, what it created/changed,
  record id) so the database can be rebuilt afterwards. Never write to `maple_dev`. Never send real
  messages outside the app, make real payments (the finance sandbox is on; do not enter card numbers)
  or change the database directly with SQL. Prefer creating your own clearly-labelled test records
  ("AUDIT TEST …") over changing the seeded ones; when you must change a seeded record, note its
  before-value.
- **Never delete or cancel anything you did not create**, and only by its id: never press "the first
  Remove/Delete/Cancel button" on a list. (Agent 5 deleted a seeded lesson this way; see
  `approvals/05-school-controls.md`.)

## Baseline

- Repository: `/Users/omario/Developer/Maple Onlie School`, branch `app-mock-screens`, HEAD
  `33cd6fb`, with about 350 uncommitted changes (the work being audited). App: `mobile/` (Expo SDK 58,
  React Native Web, Expo Router, TanStack Query). API: `api/` (Go, chi, Postgres, sqlc). Contract:
  `openapi/maple.yaml`.
- Two builds of the same code:
  - **Real build** `http://localhost:8098`: the deployment build (no sample data) on the design API.
    This is what a customer would get. Audit this first.
  - **Sample build** `http://localhost:8083`: design previews on built-in sample data. Choose the role with
    `?as=learner|teacher|parent|school|command` on any path. Use it to see what a page was designed to be.
- **Design API** `http://localhost:8088` on the local database `maple_design` (seeded by
  `npm run db:design` from the sample records). Do not reseed it.
- Real builds show "Coming soon" (`features/preview/PreviewScreen.tsx`) for pages the API doesn't serve,
  and hide menu items marked `preview`. `evidence/menus.json` lists each portal's real menu and its
  sample-only items. `evidence/route-files.txt` lists all 164 route files; `evidence/route-kinds-static.txt`
  is a rough static guess of each route's real-build behaviour (not verified; verify it).

## Platforms: every finding says where it applies

Maple ships as four experiences from one codebase. Edwin wants every design measured on all four, so
each action point is one that works on all of them:

| Platform | How it is reached here | Notes |
|---|---|---|
| **Web browser, desktop** | Real build at 1440×900 (also 1024 and 1920 where layout matters) | Sidebar menu |
| **Web browser, phone** | Real build at 390×844 and 320×640, `isMobile`, touch | Phone layouts and bottom tabs |
| **Installed web app (PWA)** | Real build with `display-mode: standalone` emulated (the app's `navMode` reads an "installed" flag; check `src/lib/navigation.ts` and how it detects install) | Native-like tabs on the web |
| **iOS app** | iPhone 18 Pro simulator (booted), Expo Go, `exp://localhost:8090` on Metro `metro-native-real` | Only when your task says so; the lead starts Metro |
| **Android app** | Pixel 9 emulator `emulator-5554` (`~/Library/Android/sdk/platform-tools/adb`), Expo Go | Only when your task says so |

Tag every defect with the platforms it was **seen** on, and the platforms it was **not checked** on. Never
assume a web result holds on iOS or Android: React Native Web, iOS and Android lay out text, shadows,
fonts, scrolling, safe areas and keyboards differently. Recommended fixes must work on all four (say how).

## Accounts and the test kit

Kit folder (call it `$K`):
`/private/tmp/claude-501/-Users-omario--claude-spares-spare-jQgr0J/e5d6b95d-3ef1-4c49-939f-49e255cdf843/scratchpad/audit`

- Roles: `STUDENT` (Daniel Okello, learner), `TEACHER` (Sarah N.), `PARENT` (Grace Namukasa),
  `INSTITUTION` (Dr. James Mukasa, headteacher of Kampala Hill School and Lakeview International School),
  `ADMIN` (Maple staff), `ACCOUNTANT`. Never print or copy passwords; the kit reads them itself.
- `$K/api.sh ROLE METHOD /api/v1/path [json]` calls the API as that role (`NONE` = no token). It prints
  the status code on line 1, then the body.
- `$K/tok.sh ROLE access|refresh` prints a token. Access tokens are cached 12 minutes.
- The API allows **10 sign-ins per minute** for the whole machine. Refresh tokens are single use. The kit
  waits 61 s and retries on a 429. Sign in once per role per browser tab and navigate within that tab
  (the session survives reloads); do not sign in per page.
- Browser: Playwright with the system Chrome. In a `.mjs` script in `$K`:
  ```js
  import { chromium } from '/Users/omario/Developer/Maple Onlie School/mobile/node_modules/playwright/index.mjs';
  import { signIn, settle, REAL, SAMPLE } from '<$K>/signin.mjs';
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(page, 'TEACHER', '/network/teaching');   // signed in, page settled
  ```
  `$K/smoke.mjs` is a working example. Run with `node script.mjs` from `$K`.
- Other checks you can run: `cd mobile && npx tsc --noEmit`, `npx expo lint`, `npx jest`,
  `npm run check:no-mock`, `npm run check:bundle`; `cd api && go vet ./...` and
  `MAPLE_TEST_DATABASE_URL=postgres://localhost/maple_dev go test ./...` (maple_dev is the developer's
  database: read-only use by the tests only, never write to it yourself).

## Evidence and output

- Put screenshots in `docs/audits/maple-platform-quality/evidence/<your-area>/` as JPEG
  (`type: 'jpeg', quality: 55`, viewport only unless the page needs full height). Name them
  `<route-slug>-<role>-<width>.jpg`.
- Put raw machine results (JSON) beside them.
- Write your findings to the file your task names, in this shape:
  1. What you covered and what you could not (with reasons): this is your coverage.
  2. Results table(s).
  3. Defects, each with: ID (your prefix + number, e.g. `RT-012`), portal, route, component/file,
     description, steps to reproduce, expected, actual, evidence, severity (P0–P3), root cause
     (verified / probable / unknown), impact, recommended fix, acceptance test.
  4. Anything you suspected but could not confirm, labelled as unconfirmed.
- Severity: **P0** data loss, security or safeguarding breach, money wrong, or the app unusable for a
  role; **P1** a critical journey broken or a primary action dead or misleading; **P2** a secondary
  feature broken, or a serious design, accessibility or performance problem; **P3** polish.
- Do not score the platform overall. The Principal Audit Agent does that. You may score the items in
  your own area 0–100 if your task asks, with the evidence for each score.
