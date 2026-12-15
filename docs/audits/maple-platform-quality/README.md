# Maple platform quality audit (November 2026)

An adversarial, evidence-based audit of Maple Global Online School: web, the installed web app, iOS and Android. Twelve specialist auditors, a lead reviewer, and a Principal Red-Team Audit Agent who re-tested the highest-impact findings and set the final scores.

**Verdict:**
- **Quality: 39 / 100 (3.9 / 10)**: raw weighted score 43.1, capped at 39 by unresolved, confirmed P0 defects.
- **Audit coverage: 76 %.**
- **Not releasable.**

Start with [`01-executive-verdict.md`](01-executive-verdict.md).

## Files

| File | What it is |
|---|---|
| [`00-audit-brief.md`](00-audit-brief.md) | The shared brief every agent followed: environment, test kit, write rules, severity scale |
| [`01-executive-verdict.md`](01-executive-verdict.md) | Scores (raw, gate, final), coverage, release readiness, the Principal's re-tests, contradictions resolved, answers to the 20 questions, Edwin's rating and the remaining work |
| [`02-product-inventory.md`](02-product-inventory.md) | Portals, navigation paths, features by module, important controls, and all 164 routes with their real-build status |
| [`03-page-scorecard.md`](03-page-scorecard.md) | Per-route formula and scores for all 164 routes; portal, journey (48), module (15) and design-system component scores; the top-10 lists |
| [`04-functional-dead-link-audit.md`](04-functional-dead-link-audit.md) | Consolidated functional, dead-link and business-logic findings (04a–04g) |
| [`05-visual-design-audit.md`](05-visual-design-audit.md) | Consolidated visual design and enterprise presentation (05) |
| [`06-frontend-architecture-performance.md`](06-frontend-architecture-performance.md) | Consolidated performance and architecture (06, 09) |
| [`07-security-privacy-accessibility.md`](07-security-privacy-accessibility.md) | The combined safeguarding verdict, permissions and isolation, accessibility |
| [`08-self-critique.md`](08-self-critique.md) | Where Claude's previous work failed to meet the required standard, including the lead's process failures in this audit |
| [`09-defect-register.md`](09-defect-register.md) | Index, totals and one line per defect (218 records, 204 distinct open) |
| [`09a-register-functional.md`](09a-register-functional.md) | Full entries: RT, LC, TC, PC, SC |
| [`09b-register-logic-security.md`](09b-register-logic-security.md) | Full entries: PV, LP, SP, lead items (V) |
| [`09c-register-experience-architecture.md`](09c-register-experience-architecture.md) | Full entries: VD, FP, AX, XP, DS |
| [`10-design-system-proposal.md`](10-design-system-proposal.md) | One Maple design system for all four platforms (tokens, scales, shells, components, states, motion, accessibility, enforcement, migration map) |
| [`11-transformation-roadmap.md`](11-transformation-roadmap.md) | Phases from 39 to 100; every quality dimension's current state, target, gap and approach; Categories A, B and C; how to use the audit's tools |
| [`12-implementation-backlog.md`](12-implementation-backlog.md) | 54 developer-ready tasks (T-01 to T-50, plus T-15a, T-28a, T-28b, T-30b), parallel lanes, regression risks |
| [`13-before-after-design-spec.md`](13-before-after-design-spec.md) | Baselines and redesign specifications for ten high-priority pages (desktop, phone, native) |
| [`14-quality-verification-matrix.md`](14-quality-verification-matrix.md) | Release gates, verification rules and the quality dashboard with today's values |
| [`15-final-recommendation.md`](15-final-recommendation.md) | Fix now, refactor, redesign, release blockers, and the decisions Edwin must make |
| [`16-implementation-plan.md`](16-implementation-plan.md) | The implementer's proposed plan from 39 to 10/10: decisions needed, working rules, phases with exit gates, projected scores (written after the audit by the implementation agent; awaiting Edwin's approval) |
| [`17-design-standardization.md`](17-design-standardization.md) | Phase 1 plan from Edwin's 1 December design specs: decisions, reference values, today versus target, order of work, and every route's target layout |
| `specialist/` | The twelve specialist reports (see below) |
| `approvals/` | The lead's verification note for each report |
| `evidence/` | Screenshots, JSON, logs and scripts |

### Specialist reports

| Report | Area | Agent | IDs |
|---|---|---|---|
| [`04a-route-crawl.md`](specialist/04a-route-crawl.md) | Every route, every portal, right and wrong person | 1 | RT-001–018 |
| [`04b-learner-controls.md`](specialist/04b-learner-controls.md) | Learner controls | 2 | LC-001–022 |
| [`04c-teacher-controls.md`](specialist/04c-teacher-controls.md) | Teacher controls | 3 | TC-001–026 |
| [`04d-parent-controls.md`](specialist/04d-parent-controls.md) | Parent controls | 4 | PC-001–014 |
| [`04e-school-controls.md`](specialist/04e-school-controls.md) | School controls and finance reconciliation | 5 | SC-001–017 |
| [`04f-staff-and-public-controls.md`](specialist/04f-staff-and-public-controls.md) | Maple staff and the public site | 6 | SP-001–019 |
| [`04g-logic-permissions.md`](specialist/04g-logic-permissions.md) | Logic, permissions, safeguarding, accounting (API) | 7 | LP-001–012 |
| [`06-frontend-performance.md`](specialist/06-frontend-performance.md) | Navigation stability and performance | 8 | FP-001–012 |
| [`07-accessibility-responsive.md`](specialist/07-accessibility-responsive.md) | Accessibility and responsive layout | 9 | AX-001–023 |
| [`08-cross-platform.md`](specialist/08-cross-platform.md) | iOS, Android, installed web app | 10 | XP-001–009 |
| [`05-visual-design.md`](specialist/05-visual-design.md) | Visual design and enterprise presentation | 11 | VD-001–017 |
| [`09-design-system-architecture.md`](specialist/09-design-system-architecture.md) | Design system, architecture, root-cause map RC-1–16 | 12 | DS-001–023 |

### Approvals

`approvals/01`–`12` hold the lead's checks of each report. They include:
- the lead's added findings: **V1-001**, **V2-001**, **V3-001** (= LP-005), **V11-001**;
- approval 1's **retracted** #418 correction (see the addendum there, and `08` B1).

The Principal treated every approval as a claim to verify. Where a claim failed, `01` §1 and `08` Part B say so.

## Evidence layout (`evidence/`)

**The evidence folder is not in git.** It holds about 440 MB of screenshots, filmstrips and raw runs,
so `.gitignore` keeps it on the auditing machine (Edwin's Mac, `docs/audits/maple-platform-quality/evidence/`).
The reports cite its paths; ask for an archive if you need it elsewhere.

| Folder | Producer | Contents |
|---|---|---|
| `route-crawl/` | Agent 1 | `crawl.json` (233 jobs × 2 widths), screenshots `<route>-<role>-<width>.jpg`, `raw/` runs and `raw/scripts/` (crawl, links, access, refresh, flash, sample) |
| `learner-controls/`, `teacher-controls/`, `parent-controls/`, `school-controls/`, `staff-public-controls/` | Agents 2–6 | Control inventories, exercise logs (`exercise-*.jsonl`), journey logs, API before/after snapshots, `writes.jsonl`, screenshots |
| `logic-permissions/` | Agent 7 | `matrix.json` (880 cells), `calls.jsonl` (1,017 calls, tokens redacted), `writes.jsonl` |
| `frontend-performance/` | Agent 8 | Cold-load runs, navigation runs, filmstrips (`film/`, `nav-film/`), traces, bundle and image data, `scripts/` |
| `accessibility-responsive/` | Agent 9 | `raw/sweep-*.jsonl` (axe), `raw/resp-*.jsonl` (responsive), manual checks, `shots/`, `scripts/` |
| `cross-platform/` | Agent 10 | `ios/`, `android/` (incl. uiautomator XML), `web/`, contact sheets `sheet-*.jpg`, `native-results.json` |
| `visual-design/` | Agent 11 | `real/` and `sample/` captures, metrics, contact sheets, `scripts/` |
| `design-system-architecture/` | Agent 12 | Gate outputs, coverage, inventories, route branching, design-only code, `scripts/` |
| `principal-verification/` | Principal | `browser-retests.jsonl`, `api-retests.txt`, `code-retests.txt`, `isolation-probes.txt`, `writes.jsonl` (4 writes + side effects), screenshots, `scripts/` (re-test scripts; the register and scorecard generators), `data/` (routes, defects, final register, scorecard) |
| `menus.json`, `route-files.txt`, `route-kinds-static.txt` | Lead | Real menus per portal; the 164 route files; a static guess (superseded by the crawl) |

## How to re-run the checks

**Prerequisites:**
- **Real build:** `http://localhost:8098`.
- **Sample build:** `:8083`.
- **Design API:** `:8088` on the local `maple_design` database (`npm run db:design`; local only, refuses production).
- **Test kit:** `api.sh`, `tok.sh`, `signin.mjs`, described in `00-audit-brief.md`. It lives in the session scratchpad, so copy it before that is cleared. The scripts read credentials from the git-ignored `.local/design-accounts.env`; no password or token is stored in this folder.
- **Sign-in limit:** 10 sign-ins a minute for the whole machine; `tok.sh` waits on a 429.

**Commands:**

| Check | Command (from the kit folder unless stated) |
|---|---|
| Route crawl | `node <evidence>/route-crawl/raw/scripts/crawl.mjs` (then `links.mjs`, `access.mjs`, `refresh.mjs`) |
| Principal re-tests | Copy `evidence/principal-verification/scripts/*.mjs` into `<kit>/principal/`, then run `node verify.mjs pc001 school learner teacher phone public`, `node school3.mjs`, `node h418.mjs`. `dbl-real.mjs <INV>` **writes** two payments: use only on an audit invoice, and log it |
| Register and scorecard | In a folder with `evidence/principal-verification/data/*.json`: `python3 register.py` (rewrites `09*.md`), `python3 scorecard.py` |
| Performance | `evidence/frontend-performance/scripts/nav.mjs` and the cold-load script (needs the gzip proxy described in `specialist/06` §1) |
| Accessibility | `evidence/accessibility-responsive/scripts/sweep.mjs`, `resp.mjs` (needs axe-core in the kit's `axe/`) |
| Static gates | `cd mobile && npx tsc --noEmit && npx expo lint && npx jest --coverage --collectCoverageFrom='src/**'` |
| Go | `cd api && go vet ./... && MAPLE_TEST_DATABASE_URL=postgres://localhost/maple_dev go test -count=1 -coverpkg=./internal/... ./...` (the tests use `maple_dev` as their own database) |
| Native | iOS Simulator (iPhone 18 Pro, Expo Go, `exp://localhost:8090`, Metro `metro-native-real`); Android emulator `emulator-5554` via `~/Library/Android/sdk/platform-tools/adb`. Checklist in `specialist/08` §1 |

## Tools actually used

| Tool | Use |
|---|---|
| **Playwright** with the system Chrome (`mobile/node_modules/playwright`) | Crawls, control exercise, journeys, performance (CDP screencast and traces), responsive probes, the Principal's re-tests |
| **axe-core 4.10.3** | Installed in the scratch folder only, with Edwin's permission; the repository's `package.json` is unchanged. 170 runs |
| **iOS Simulator** (iPhone 18 Pro, iOS 27, Expo Go) | Agent 10: learner only |
| **Android emulator** (Pixel 9, Android 16, Expo Go, `adb`, uiautomator) | Agent 10: learner, teacher, parent, school |
| **Go tests** (`go test -cover`, `go vet`) | Agent 12; the integration tests ran against `maple_dev` as their test database |
| **Jest** (with coverage over loaded files and over all source), **tsc**, **ESLint** (`expo lint`) | Agent 12 |
| **curl** (the kit's `api.sh`) | API probes by every agent and the Principal |
| **Read-only SQL** (`default_transaction_read_only=on`) | Agents 6 and 7, only to pick ids, count rows and recompute the ledger |
| A local gzip proxy and temporary `expo` servers | Agent 8 (stopped afterwards) |

## What was not available or not used, and how it limits the verdict

| Not used | Why | Limit on the verdict |
|---|---|---|
| **Lighthouse CLI** | Not run; Agent 8 measured the same Web Vitals with Playwright and CDP on a Lighthouse-like mobile profile | No Lighthouse scores; lab numbers only |
| **Real screen readers** (VoiceOver, TalkBack, NVDA) | Not available to the harness | 23 WCAG criteria untested; screen-reader findings come from the accessibility tree. iOS accessibility state not checked |
| **Release native builds** (EAS / store builds) | Only Expo Go development bundles | Native timings say nothing about production speed; native performance is **not verified** |
| **iOS for teacher, parent, school and staff** | iOS stayed signed in as the learner by design | iOS safe-area and modal behaviour for those roles not checked |
| **Android installed web app** | Chrome's first-run asks to accept Google's terms; not accepted without permission | Android install and back behaviour not tested |
| **A real payment provider** | Sandbox only (correctly) | Provider-side failure, retry and webhook ordering not tested |
| **Production** | Never touched (by rule) | Production configuration (email verification, `APP_URL`, SMTP, hosting headers) unknown |
| **Penetration test, `npm audit`, `govulncheck`** | Not run | Security beyond authorisation and session logic is **not verified** |
| **`knip`** | Not run (would install into the npx cache); a TypeScript import-graph script was used instead | Dead-code counts are approximate |
| **A naturally locked subscription; joining a live session; bootcamp enrolment** | None existed during the audit; the clock was not moved | LP-006 is code-verified only; live-class joining untested |
| **Usability testing with real users; field (real-user) performance data** | Out of scope for an automated audit | Needed for 95+ (`01` Q19) |

Because of these limits, **coverage is 76 %, not 100 %**. The score could not exceed 79 even without P0s (critical functionality not tested), and no 90+ is possible until iOS for every role, release builds and assistive-technology testing are done.

## State left behind

The design database `maple_design` holds deliberate audit residue: "AUDIT TEST" records, negative invoice balances, a voided invoice with a bursary credit, test users 38–40, institution 9, and the Principal's INV-000021 with two payments. Every write is logged in an evidence folder's `writes.jsonl`. Rebuild with `npm run db:design` once Edwin has read the audit. No application code, test, migration or seed data was changed by any auditor.
