# 03 · Page, portal, journey, module and component scorecard

Scores are 0–100 and floored, never rounded up. Every input is a measurement from the specialist evidence or from the Principal's re-tests. The formulas come first, so anyone can recompute a number. The script is `scorecard.py` in the audit kit's `principal/` folder, and its output is `scorecard.json`.

## 1. Per-route formula

| Sub-score | Formula | Inputs |
|---|---|---|
| **Functionality (F)** | Start: real content 100, empty state 80, error 10, crash 0, "Coming soon" 0, redirect = its target (0 if it ends on "Coming soon"). Average desktop and phone. Then multiply by (1 − w) for every open functional defect attributed to the route: w = 0.40 for a P0, 0.20 for a P1, 0.08 for a P2, 0.03 for a P3. | `route-crawl/crawl.json`; `09-defect-register` (routes, controls, logic, staff/public and lead items) |
| **Design (D)** | Agent 11's route score, mean of desktop and phone; for shared routes, the mean over roles. "Coming soon" routes take Agent 11's "Coming soon" row (58). Unscored served routes take 60. | `specialist/05-visual-design.md` §3 |
| **UX (U)** | Agent 11's hierarchy sub-score (H), mean of both widths, multiplied by (1 − w) for each navigation or interaction defect (dead, misleading, wrong destination, frame or tab swap) on the route: w = 0.15 / 0.10 / 0.05 / 0.02 for P0–P3. Placeholders and error states: 20. | same, plus the register |
| **Performance (P)** | Signed-in routes: 30 (desktop is fast at 0.13–0.25 s, but phones wait 11–14 s for first paint, every first visit blanks ≥ 300 ms, and every route is over the JS budget). Public server-rendered routes: 55 (phone first paint 0.45 s; desktop throws #418 and swaps layout). −10 for measured CLS > 0.25 (`/`, `/admin/attendance`); −10 for frame-swap routes (FP-005). | `specialist/06-frontend-performance.md` §2–3 |
| **Responsive (R)** | Agent 11's phone score. −30 for a phone crash (`/learn/library`); `/curriculums` capped at 20 (AX-001); −10 on `/plans` (7 px text); −10 where network actions are cut off (AX-010). | `specialist/05`, `07` §3 |
| **Accessibility (A)** | 55 baseline. Every page fails page title (AX-003), landmarks (AX-004), web state (AX-002) and keyboard links (LC-004); the baseline pays for those once. −5 per distinct axe rule violated on the route (desktop or phone); −10 on scaled-text routes (AX-008); −20 on `/curriculums` (reflow). | `evidence/accessibility-responsive/raw/sweep-*.jsonl` |
| **Overall (O)** | 0.35 F + 0.20 D + 0.15 U + 0.10 P + 0.10 R + 0.10 A, then a **route gate**: "Coming soon" or a redirect that ends on it ≤ 10; error state ≤ 15; a P0 attributed to the route ≤ 39; a P1 ≤ 69. | |

Defects that hit every page alike (FP-001/002/003, AX-002–007, RT-007, RT-011, VD-001, VD-004 and the DS cause items) are carried by the P and A baselines and the platform scores. They are not subtracted per route, so they aren't counted 112 times.

## 2. Route scores (all 164 route files)

Real build D / P = classification at desktop 1440 / phone 390. "P0/P1 on this route" lists the open P0 and P1 defects the route carries; the full list per route is in `scorecard.json`.

### Learner (32 routes)

| Route | Role | Real build D / P | Func | Design | UX | Perf | Resp | A11y | **Overall** | Gate | P0/P1 on this route |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `/classroom/[slug]` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/counseling/[session]` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/account` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/apply` | STUDENT | error-message / error-message | 9 | 29 | 20 | 20 | 29 | 45 | **15** | error ≤15 | — |
| `/learn/assignments` | STUDENT | real-content / real-content | 73 | 71 | 72 | 30 | 70 | 50 | **65** | P1 ≤69 | TC-007 |
| `/learn/assignments/[id]` | STUDENT | real-content / real-content | 100 | 66 | 61 | 30 | 67 | 50 | **72** | — | — |
| `/learn/assignments/[id]/feedback` | STUDENT | empty-state / empty-state | 80 | 65 | 59 | 30 | 66 | 50 | **64** | — | — |
| `/learn/billing` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/careers` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/course` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/explore` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/lesson` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/lessons` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/library` | STUDENT | real-content / crash | 16 | 51 | 38 | 30 | 19 | 25 | **29** | P1 ≤69 | RT-001, SP-002 |
| `/learn/library/[id]` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 50 | **10** | placeholder ≤10 | — |
| `/learn/library/read` | STUDENT | redirect-elsewhere / redirect-elsewhere | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/live` | STUDENT | real-content / real-content | 23 | 53 | 44 | 30 | 52 | 30 | **36** | P0 ≤39 | LP-008, TC-002 |
| `/learn/live-room` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/offline` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/paper` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/passport` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/past-papers` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/plan` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/progress` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/projects` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/schools` | STUDENT | real-content / real-content | 61 | 52 | 46 | 20 | 49 | 30 | **48** | P1 ≤69 | LC-001 |
| `/learn/shorts` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/squads` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/learn/squads/[id]` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/network` | STUDENT | real-content / real-content | 20 | 54 | 30 | 20 | 43 | 50 | **33** | P1 ≤69 | TC-003, TC-006 |
| `/network/learning` | STUDENT | real-content / real-content | 48 | 58 | 58 | 20 | 57 | 50 | **50** | P1 ≤69 | LP-005, TC-006 |
| `/network/schools/[slug]` | STUDENT | real-content / real-content | 84 | 60 | 58 | 20 | 49 | 50 | **62** | — | — |

### Teacher (25 routes)

| Route | Role | Real build D / P | Func | Design | UX | Perf | Resp | A11y | **Overall** | Gate | P0/P1 on this route |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `/learners/[id]` | TEACHER | real-content / real-content | 67 | 61 | 59 | 30 | 60 | 50 | **58** | P1 ≤69 | TC-002 |
| `/marks/[id]` | TEACHER | real-content / real-content | 65 | 63 | 57 | 30 | 62 | 50 | **58** | P1 ≤69 | TC-001 |
| `/network/questions/[id]` | STUDENT | error-message / error-message | 6 | 59 | 20 | 20 | 59 | 50 | **15** | error ≤15 | TC-006 |
| `/network/teaching` | TEACHER | real-content / real-content | 46 | 55 | 50 | 20 | 44 | 50 | **46** | P1 ≤69 | SP-004, TC-003 |
| `/new-assignment` | TEACHER | real-content / real-content | 48 | 66 | 59 | 30 | 66 | 50 | **53** | P1 ≤69 | TC-002, TC-007 |
| `/register/[id]` | TEACHER | real-content / real-content | 73 | 66 | 60 | 30 | 66 | 50 | **62** | P1 ≤69 | TC-005 |
| `/teach/assignments` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/assignments/new` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/attendance` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/attendance/[sessionId]` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/calendar` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/class-spaces` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/course-editor` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/earnings` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/grading` | TEACHER | real-content / real-content | 75 | 64 | 57 | 30 | 64 | 45 | **61** | — | — |
| `/teach/grading/[assignmentId]` | TEACHER | real-content / real-content | 89 | 60 | 56 | 30 | 58 | 50 | **65** | — | — |
| `/teach/host` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/learners` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/library` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/live-host/[sessionId]` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/new-session` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/shorts` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/storefront` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/studio` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/teach/verification` | TEACHER | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |

### Parent (4 routes)

| Route | Role | Real build D / P | Func | Design | UX | Perf | Resp | A11y | **Overall** | Gate | P0/P1 on this route |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `/family/academics` | PARENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/family/approvals` | PARENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/family/attendance` | PARENT | real-content / real-content | 65 | 65 | 62 | 30 | 65 | 50 | **59** | P1 ≤69 | TC-005 |
| `/family/settings` | PARENT | real-content / real-content | 67 | 61 | 53 | 30 | 61 | 50 | **57** | P1 ≤69 | PC-002 |

### School (21 routes)

| Route | Role | Real build D / P | Func | Design | UX | Perf | Resp | A11y | **Overall** | Gate | P0/P1 on this route |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `/admin/academics` | INSTITUTION | real-content / real-content | 75 | 56 | 56 | 20 | 57 | 45 | **58** | — | — |
| `/admin/accounting` | INSTITUTION | redirect-elsewhere / redirect-elsewhere | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/admin/admissions` | INSTITUTION | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/admin/attendance` | INSTITUTION | real-content / real-content | 64 | 62 | 63 | 20 | 61 | 50 | **57** | P1 ≤69 | SC-004, TC-005 |
| `/admin/community` | INSTITUTION | redirect-elsewhere / redirect-elsewhere | 92 | 60 | 55 | 30 | 58 | 55 | **66** | — | — |
| `/admin/finance/accounting` | INSTITUTION | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/admin/finance/chart-of-accounts` | INSTITUTION | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/admin/finance/fees` | INSTITUTION | real-content / real-content | 9 | 59 | 53 | 20 | 59 | 40 | **34** | P0 ≤39 | LP-001, LP-003, PV-001, PV-002, SC-001, SC-002 |
| `/admin/finance/journal-entries` | INSTITUTION | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/admin/finance/ledger` | INSTITUTION | real-content / real-content | 77 | 60 | 61 | 30 | 58 | 50 | **62** | P1 ≤69 | PV-002 |
| `/admin/growth` | INSTITUTION | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/admin/library` | INSTITUTION | redirect-elsewhere / redirect-elsewhere | 100 | 60 | 58 | 30 | 58 | 55 | **70** | — | — |
| `/admin/onboarding` | INSTITUTION | real-content / real-content | 44 | 59 | 52 | 30 | 60 | 40 | **39** | P0 ≤39 | LP-004, SP-004 |
| `/admin/report-cards` | INSTITUTION | real-content / real-content | 84 | 60 | 58 | 30 | 58 | 50 | **64** | — | — |
| `/admin/rosters` | INSTITUTION | real-content / real-content | 50 | 62 | 57 | 30 | 61 | 50 | **39** | P0 ≤39 | LP-004 |
| `/admin/scan` | INSTITUTION | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/admin/school-profile` | INSTITUTION | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/admin/settings` | INSTITUTION | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/admin/subscription` | INSTITUTION | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/admin/timetable` | INSTITUTION | real-content / real-content | 89 | 58 | 58 | 30 | 57 | 50 | **65** | — | — |
| `/network/school` | INSTITUTION | real-content / real-content | 60 | 53 | 44 | 20 | 42 | 50 | **49** | — | — |

### Command (33 routes)

| Route | Role | Real build D / P | Func | Design | UX | Perf | Resp | A11y | **Overall** | Gate | P0/P1 on this route |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `/command/communications` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/communications/announcements` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/communications/broadcasts` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/curricula` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/accounting` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/contracts` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/expenses` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/forecast` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/integrations` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/invoices` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/payouts` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/payroll` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/profitability` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/receivables` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/reports` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/revenue` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/revenue-recognition` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/settlements` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/subscriptions` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/tax` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/teacher-payables` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/finance/transactions` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/institutions` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/ops` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/overview` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/payouts` | ADMIN | redirect-elsewhere / redirect-elsewhere | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/revenue` | ADMIN | redirect-elsewhere / redirect-elsewhere | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/security` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/security/audit-logs` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/security/data-requests` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/security/support` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/trust` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/command/trust-queue` | ADMIN | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |

### Shared signed-in (14 routes)

| Route | Role | Real build D / P | Func | Design | UX | Perf | Resp | A11y | **Overall** | Gate | P0/P1 on this route |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `/` | STUDENT | real-content / real-content | 57 | 63 | 58 | 20 | 62 | 45 | **54** | P1 ≤69 | PC-002 |
| `/checkout` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 50 | **10** | placeholder ≤10 | — |
| `/copilot` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/curriculum` | STUDENT | real-content / real-content | 100 | 63 | 65 | 30 | 63 | 45 | **71** | — | — |
| `/design-system` | STUDENT | real-content / real-content | 92 | 61 | 59 | 30 | 60 | 55 | **67** | — | — |
| `/fees` | STUDENT | real-content / real-content | 10 | 53 | 42 | 30 | 54 | 45 | **33** | P0 ≤39 | LP-002, PC-001, PV-001, SC-001, SC-002 |
| `/inbox` | STUDENT | real-content / real-content | 75 | 66 | 57 | 30 | 67 | 45 | **62** | — | — |
| `/messages` | TEACHER | real-content / real-content | 75 | 62 | 62 | 30 | 60 | 50 | **62** | — | — |
| `/messages/[id]` | TEACHER | real-content / real-content | 97 | 68 | 68 | 30 | 68 | 45 | **72** | — | — |
| `/messages/new` | TEACHER | real-content / real-content | 67 | 57 | 45 | 30 | 58 | 50 | **55** | P1 ≤69 | TC-002 |
| `/more` | STUDENT | real-content / real-content | 89 | 57 | 45 | 30 | 52 | 45 | **62** | — | — |
| `/plans` | STUDENT | real-content / real-content | 54 | 40 | 36 | 30 | 24 | 35 | **41** | P1 ≤69 | LC-003, VD-002 |
| `/report-concern` | STUDENT | coming-soon / coming-soon | 0 | 58 | 20 | 30 | 58 | 55 | **10** | placeholder ≤10 | V1-001 |
| `/report/[id]` | STUDENT | real-content / real-content | 83 | 66 | 63 | 30 | 67 | 45 | **66** | — | — |

### Public (35 routes)

| Route | Role | Real build D / P | Func | Design | UX | Perf | Resp | A11y | **Overall** | Gate | P0/P1 on this route |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `/[handle]` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/about` | NONE | coming-soon / coming-soon | 0 | 49 | 20 | 55 | 50 | 55 | **10** | placeholder ≤10 | RT-003 |
| `/activate` | NONE | real-content / real-content | 84 | 63 | 59 | 55 | 65 | 55 | **68** | — | — |
| `/claim-child` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | PC-002 |
| `/consent` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/courses/[slug]` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/curriculums` | NONE | real-content / real-content | 67 | 40 | 39 | 55 | 20 | 25 | **47** | P1 ≤69 | AX-001, SP-006 |
| `/digest` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/event` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/explore` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/forgot-password` | NONE | real-content / real-content | 73 | 63 | 59 | 55 | 65 | 55 | **64** | P1 ≤69 | SP-007 |
| `/get-started` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/guardian-consent` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | SP-003 |
| `/help` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | RT-003, SP-001 |
| `/live/[slug]` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/p/digest/[token]` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/past-papers/[board]/[subject]/[year]` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/pay` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/pay/[token]` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/pricing` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | RT-003 |
| `/privacy` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | RT-003 |
| `/qr-login` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/qr-sign-in` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/reset-password` | NONE | real-content / real-content | 80 | 63 | 63 | 55 | 65 | 55 | **67** | P1 ≤69 | SP-007 |
| `/schools` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/schools/pricing` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/shorts` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/sign-in` | NONE | real-content / real-content | 49 | 55 | 61 | 55 | 57 | 45 | **53** | P1 ≤69 | SP-006, SP-009 |
| `/sign-up` | NONE | real-content / real-content | 25 | 53 | 56 | 55 | 56 | 40 | **39** | P0 ≤39 | PC-002, RT-003, SP-003, SP-004 |
| `/teachers` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | RT-003 |
| `/terms` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | RT-003 |
| `/universities` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/universities/[slug]` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/verify` | NONE | coming-soon / coming-soon | 0 | 58 | 20 | 55 | 58 | 55 | **10** | placeholder ≤10 | — |
| `/welcome` | NONE | coming-soon / coming-soon | 0 | 49 | 20 | 55 | 50 | 55 | **10** | placeholder ≤10 | RT-003, SP-001 |
## 3. Portal scores

Portal score = mean overall route score over **all** of the portal's route files, because a customer can reach the placeholders through footers, rails, redirects and links. The served-only mean is shown for fairness.

| Portal | Route files | Served (not placeholder) | **Portal score (all routes)** | Served-only mean | Served: F / D / U / P / R / A | Verdict |
|---|---|---|---|---|---|---|
| Learner | 32 | 10 | **21** | 47 | 51 / 56 / 48 / 25 / 50 / 43 | The most complete portal, and still mostly placeholder. Library crashes on phones; Live and Fees carry P0s. Three products in one frame (VD §4) |
| Teacher | 25 | 8 | **23** | 52 | 59 / 61 / 52 / 27 / 59 / 49 | Marking works; assignments can't target a class (TC-007); marks can be locked (TC-001); the School Network tools are "Coming soon" (TC-003) |
| Parent | 4 | 2 | **34** | 58 | 66 / 63 / 57 / 30 / 63 / 50 | The most consistent and honest portal, but payment is P0 at go-live (PC-001), a child can't be linked (PC-002) and settings are empty (PC-005) |
| School | 21 | 11 | **33** | 55 | 67 / 59 / 56 / 26 / 57 / 48 | The deepest tooling (rosters, timetable, ledger) but money is P0 today (PV-001, LP-001), attendance totals are invented (SC-004), and there are three different menus (SC-009) |
| Maple staff | 33 | 0 | **10** | — | — | Three thin pages; 31 of 33 routes "Coming soon"; no back-office API (SP-017) |
| Shared signed-in | 14 | 11 | **48** | 59 | 72 / 59 / 54 / 29 / 57 / 45 | Inbox, messages, report cards and curriculum are solid; `/fees` carries the money P0s; `/plans` sells nothing |
| Public | 35 | 6 | **18** | 56 | 63 / 56 / 56 / 55 / 54 / 45 | No home page, no legal pages; sign-up carries the under-18 P0; `/curriculums` collapses on phones |
| **All 164 routes** | 164 | 48 | **23** | 54 | | |

## 4. Journey scores (48 journeys run with real writes)

Score: clean pass 90; pass with defects 70; partial 45; fail 20. A P1 in the journey caps it at 69; a P0 caps it at 10. Results come from the specialists' journey sections (`04b` §3, `04c` §3, `04d` §3, `04e` §3, `04f` §3).

| # | Portal | Journey | Result | Score | Key defects |
|---|---|---|---|---|---|
| 1 | Learner | Assignment → submit → list → feedback | Pass with defects | 70 | LC-010 |
| 2 | Learner | School Network (ask, answer, react, save, report) | Partial | 45 | LC-014, LC-015, LC-016, LC-021 |
| 3 | Learner | Live classes (book a tutor, see classes) | Partial | 45 | LC-011 |
| 4 | Learner | Library | Fail | 20 | RT-001, LC-005, LC-008 |
| 5 | Learner | Schools: search, save, apply | Pass with defects | 69 | LC-001 (P1) |
| 6 | Learner | Fees and plans | Fail | 20 | LC-003, LC-022 |
| 7 | Learner | Notifications / inbox | Partial | 45 | LC-006, LC-012 |
| 8 | Learner | Profile / account menu | Partial | 45 | LC-019 |
| 9 | Teacher | Create an assignment for a class | Fail | 20 | TC-007, TC-002, TC-008 |
| 10 | Teacher | Mark a submission | Pass with defects | 70 | TC-018, TC-022, TC-023 |
| 11 | Teacher | Attendance register | Pass with a serious defect | 69 | TC-005 (P1) |
| 12 | Teacher | Term marks and report cards | Fail on class 1, pass on class 2 | 45 | TC-001, TC-010 |
| 13 | Teacher | School Network Q&A | Fail | 20 | TC-003, TC-006, TC-004 |
| 14 | Teacher | Messages | Partial | 45 | TC-002, TC-011, TC-013 |
| 15 | Teacher | Lessons and library | Partial | 45 | TC-012, TC-026 |
| 16 | Teacher | "Learners who need you" actions | Partial | 45 | TC-014 |
| 17 | Teacher | Plans | Fail | 20 | LC-003 |
| 18 | Parent | Home figures and child switcher | Partial | 45 | PC-003, PC-011 |
| 19 | Parent | Attendance | Pass with defects | 70 | PC-009 |
| 20 | Parent | Report cards for her children only | Pass | 90 | — |
| 21 | Parent | Fees: pay | Fail + P0 | **10** | PC-001, LP-002 |
| 22 | Parent | Messages | Partial | 45 | TC-011, PC-004 |
| 23 | Parent | Family settings | Fail | 20 | PC-005, PC-002 |
| 24 | Parent | Classes and Library | Partial | 45 | PC-012, PC-003 |
| 25 | Parent | School Network | Partial | 45 | PC-006, PC-007, PC-008 |
| 26 | Parent | Notifications | Pass with defects | 70 | PC-010 |
| 27 | School | Set-up | Partial | 45 | SC-011 |
| 28 | School | Rosters | Pass with defects | 70 | SC-007 |
| 29 | School | Timetable | Pass in one school, fail across two | 45 | SC-006 |
| 30 | School | Attendance, school-wide | Fail | 20 | SC-004 |
| 31 | School | Report cards | Pass on publishing, fail on telling families | 45 | SC-013 |
| 32 | School | Academics | Fail | 20 | SC-014, SC-005 |
| 33 | School | Fees and finance | Fail + P0 | **10** | PV-001, LP-001, SC-001, SC-002 |
| 34 | School | School Network for the school | Fail | 20 | SC-010 |
| 35 | School | Messages and inbox | Partial | 45 | SC-015 |
| 36 | School | Plans | Fail | 20 | LC-003, SC-005 |
| 37 | Staff | Overview | Fail | 20 | SP-012 |
| 38 | Staff | Curriculum | Pass | 90 | — |
| 39 | Staff | Library | Partial | 45 | SP-008, SP-002 |
| 40 | Staff | Moderation | Fail on screen (API works) | 20 | SP-002, SP-016 |
| 41 | Public | Learner sign-up | Pass on mechanics, fail on safeguarding + P0 | **10** | SP-003 |
| 42 | Public | Parent sign-up | Fail | 20 | SP-005 |
| 43 | Public | Teacher and school sign-up | Pass on mechanics, fail on trust + P0 chain | **10** | SP-004, LP-004 |
| 44 | Public | Sign-in | Partial | 45 | SP-011, SP-009 |
| 45 | Public | Forgot and reset password | Partial | 45 | SP-007, SP-010 |
| 46 | Public | Activate | Pass with defects | 70 | SP-015 |
| 47 | Public | Public home and `/curriculums` | Fail | 20 | SP-001, SP-006, SP-014, AX-001 |
| 48 | Public | Signed-out API | Pass | 90 | — |

**Totals:** 11 pass (3 clean), 21 partial, 16 fail. Mean journey score **41.7**. Four journeys sit under a P0.

## 5. Module scores

Module score = mean of four parts: completeness (how much of the designed module is served), correctness (rules that hold), experience (Agent 11's scores for its pages) and safety (security and safeguarding defects in it). Then a gate: an open P0 ≤ 39, an open P1 ≤ 69.

| Module | Complete | Correct | Experience | Safety | Raw | **Score** | Why (evidence) |
|---|---|---|---|---|---|---|---|
| Accounts and sign-in | 60 | 50 | 55 | 20 | 46 | **39** | Email works; 5 of 6 methods fake; reset keeps sessions; per-IP lock-out; under-18 cosmetic (SP-003 P0, SP-004, SP-007, SP-009, SP-011) |
| Assignments | 55 | 45 | 66 | 70 | 59 | **59** | Submit and mark work; no class targeting, duplicates, no edit (TC-007, TC-002, TC-008, TC-023) |
| Marks and report cards | 60 | 50 | 64 | 75 | 62 | **62** | Arithmetic exact; whole class locked by one report; empty cards; not an official document (TC-001, TC-010, PC-014, VD-015) |
| Attendance | 65 | 25 | 64 | 75 | 57 | **57** | Registers overwrite each other; school totals invented; wrong day outside East Africa (TC-005, SC-004, PC-009) |
| Timetable | 55 | 60 | 58 | 80 | 63 | **63** | Clashes refused in one school; double-booking across schools; nothing editable (SC-006, SC-012) |
| Fees and accounting | 50 | 20 | 55 | 60 | 46 | **39** | Balanced ledger, but double receipts, over-payment, void corruption, invisible invoices, double billing, no reversal (PV-001, LP-001–003, SC-001–003, PV-002) |
| Library | 40 | 40 | 52 | 55 | 46 | **46** | Phone crash; no reading progress; search fixed to Primary 6; no review screen (RT-001, LC-005, LC-008, SP-002, SP-008) |
| Live classes and tutoring | 35 | 50 | 54 | 20 | 39 | **39** | Lesson plan and tutor booking work; no enrolment; host and join "Coming soon"; open-class links to anyone (LP-008, LC-011) |
| School Network | 55 | 45 | 56 | 40 | 49 | **49** | Feed and learner Q&A work; teachers can't ask; learners never see feedback, which leaks to classmates; schools can't post; comments not moderable (TC-003, TC-006, LP-005, SC-010, LP-007) |
| Messaging | 55 | 65 | 64 | 85 | 67 | **67** | Teacher ↔ family works and the rules are sound; head can't write; duplicates; empty folders (SC-015, TC-002, TC-011, TC-013) |
| Notifications | 60 | 55 | 67 | 80 | 65 | **65** | Inbox works; hard-coded dot and badge; report publishing notifies no one (LC-006, PC-004, SC-013, PC-010) |
| Plans and subscriptions | 10 | 15 | 40 | 50 | 28 | **28** | Nothing can be bought; the message is false; entitlements not enforced (LC-003, LP-006, VD-002) |
| Staff back office | 5 | 50 | 50 | 20 | 31 | **31** | 3 pages; no back-office API; no moderation or verification screens (SP-017, SP-002, SP-012) |
| Public site | 15 | 30 | 52 | 40 | 34 | **34** | 6 of 35 routes; no home, no legal pages; false figures; Curriculums collapses on phones (SP-001, RT-003, SP-006, AX-001) |
| Higher-education network | 0 | — | — | — | — | **0 (not implemented)** | No API model; `/universities*` "Coming soon"; Career Compass exists only in the sample build (`04g` §9) |

## 6. Shared design-system components

Scored on adoption (how much of the code uses it), correctness (accessibility, behaviour) and visual consistency. Evidence: `specialist/09` §2, `05` §5, `07` §10.

| Component / token set | Score | Evidence |
|---|---|---|
| Colour tokens (`Maple.*`) | **65** | One palette; no purple on 152 page views; 4,833 uses. But 121 laundered hex values in `Palette` and 93 in `Overlay`; pink off-palette on sign-up; gold misused as primary on white; failing pairs in use (AX-012) |
| Icons (Lucide) and logo | **72** | One icon family; one logo everywhere except `/plans`; some icons reused for two destinations (VD-017) |
| Typography (Inter, `TypeScale`, `Type`) | **40** | Inter on 99.9 % of text nodes. Two scales (28 vs 32 px titles); 4,027 literal sizes against 252 token uses; h1 at 18 sizes; text under 12 px (VD-007) |
| Spacing (`Space`, `Spacing`) | **12** | Two clashing scales; 4.3 % adoption (386 of 8,927); no guard |
| Radius (`Radii`, `Radius`) | **20** | 7.3 % adoption; 14 card radii rendered (7–68 px) |
| Pressable primitive (`Tap`) | **8** | 30 `Tap` against 1,576 raw `Pressable`; each one re-implements focus, role, state and size (RC-6) |
| Button | **33** | Used in 68 files, hand-rolled in 141; 10 fills; full-width bars; gold primary on white (VD-010) |
| Tabs / Segmented | **18** | 15 files use the shared ones, 86 hand-roll; 5 visual styles; state not exposed on the web; no arrow keys (AX-002, AX-006) |
| Card | **35** | 49 importers against 163 local `*Card` functions; card-in-card on learner Home |
| KPI / Stat | **25** | 14 shared uses against 67 local tiles; decorative tints; 3 + 1 orphan wrap on phones (I-6) |
| Form fields, sheets, pickers | **33** | Compact forms on some pages, form dumps on others; no date pickers; required and error state not exposed (VD-005, AX-020) |
| Table | **30** | Exists, but marks, fees and rosters aren't tables; 6–8.5 px table text in the scaled frames |
| Empty, error, not-found, "Coming soon" states | **30** | The crash card is good; "Coming soon" on 112 routes under a big footer; bare red errors; a 404 in a white void (VD-011, RT-009) |
| App shells and navigation (`AppShell`, `Sidebar`, `LearnerChrome`, `TabBar`, frame menus) | **22** | 24 flags; about 10 menu definitions; frame swaps; tab sets change within a portal; no title or landmarks; learner shown first to staff (RC-3, RC-4) |
| Scaled canvases (`RefScale`, `FitScale`, `PortalScreen`) | **5** | Shrink text to 6–7 px, cancel browser zoom, need CSS patches for tap areas. Remove (AX-008) |
| Site footer | **18** | Under working tools on 43 of 67 desktop views, missing on 24; about 30 links, mostly dead (VD-004, RT-007) |
| Toast / inline status | **28** | Used to fake success; not reliably announced (LC-001, AX-011) |

## 7. The lists

### 7.1 The ten lowest-scoring pages (served routes)

The 116 placeholder routes (112 "Coming soon" + 4 redirects that end there) all score ≤ 10. They are lower still, and are covered by RT-002.

| Rank | Route | Overall | Why |
|---|---|---|---|
| 1 | `/learn/apply` (no school chosen) | 15 | One red line, no frame, wrong message (RT-009) |
| 2 | `/network/questions/[id]` (as a learner) | 15 | Bare error text; the learner never sees feedback (RT-009, TC-006) |
| 3 | `/learn/library` | 29 | Crashes on every phone; reading never recorded; search fixed to Primary 6 (RT-001, LC-005, LC-008) |
| 4 | `/fees` (learner, parent, school) | 33 | Double mobile-money charge (P0); school version a form dump; no invoice detail (PC-001, LP-002, VD-005, LC-022) |
| 5 | `/network` | 33 | 21 attributed defects across roles: dead rails, hard-coded badge, frame swap, teacher can't ask (RT-018, PC-004, FP-005, TC-003) |
| 6 | `/admin/finance/fees` | 34 | Double receipts and over-payment (P0), invisible invoices, own 18-item menu, 6–8 px text (PV-001, LP-001, SC-001, SC-009, AX-008) |
| 7 | `/learn/live` | 36 | Open-class links to anyone (P0); teacher's Classes page is a form dump; enrolment missing (LP-008, VD-005, LC-011) |
| 8 | `/admin/onboarding` | 39 | Any self-registered "school" can create one and attach users (LP-004, SP-004) |
| 9 | `/admin/rosters` | 39 | Membership can be activated without consent (LP-004); "Suspend" says the opposite (SC-007) |
| 10 | `/sign-up` | 39 | Under-18 check cosmetic; agrees to unpublished Terms; parents can't join (SP-003, RT-003, SP-005) |

### 7.2 The ten weakest journeys

| Rank | Journey | Score |
|---|---|---|
| 1 | School: fees and finance (record a payment) | 10 (P0 PV-001, LP-001) |
| 2 | Parent: pay a fee | 10 (P0 PC-001, LP-002) |
| 3 | Public: learner sign-up (a minor) | 10 (P0 SP-003) |
| 4 | Public: teacher and school sign-up | 10 (P0 chain SP-004 → LP-004) |
| 5 | Teacher: create an assignment for a class | 20 (TC-007, TC-002) |
| 6 | School: attendance, school-wide | 20 (SC-004, TC-005) |
| 7 | Teacher: School Network Q&A | 20 (TC-003, TC-006) |
| 8 | Staff: moderation | 20 (SP-002, SP-016) |
| 9 | Learner: Library | 20 (RT-001) |
| 10 | Public: understand Maple (home and Curriculums) | 20 (SP-001, AX-001) |

Also at 20: learner fees and plans, teacher and school plans, parent settings, school academics, school network posting, staff overview, parent sign-up.

### 7.3 The ten most serious design inconsistencies

Agent 11's I-1 to I-10 (`specialist/05` §8). I re-checked I-1 myself (`evidence/principal-verification/vd001-*.jpg`).

| # | Inconsistency | Defects |
|---|---|---|
| 1 | Six page languages in one product (learner top bar, sidebar shell, scaled frames, School Network navy rail, school-admin frames with their own menus, pricing shell) | VD-001, DS-003 |
| 2 | Navigation changes inside a portal: three school menus; six phone routes swap their tab set; "Lessons" opens "Classes" | SC-009, RT-012, VD-017 |
| 3 | "Coming soon" plus the marketing footer is the most common surface | RT-002, VD-004, VD-011 |
| 4 | Two type scales; h1 at 18 sizes from 20 to 56 px | VD-007, DS-007 |
| 5 | Tabs in five styles (three on one page) | VD-010, AX-006 |
| 6 | KPI tiles tinted decoratively, with orphan wraps on phones | VD-010 |
| 7 | Gold used in three roles, competing with Maple Blue | VD-010 |
| 8 | Content width and title position change from page to page (h1 left edge at 16 positions) | VD-013 |
| 9 | Forms in three idioms, including page-wide dumps | VD-005 |
| 10 | Imagery in two registers: glossy off-market photos next to placeholder icons | VD-006 |

### 7.4 The ten most important functional defects

| Rank | ID | Defect |
|---|---|---|
| 1 | PV-001 | A double-click records cash twice (real build, today) |
| 2 | LP-001 | The API accepts a payment larger than the balance |
| 3 | LP-002 / PC-001 | A double tap starts two mobile-money charges, and both settle |
| 4 | RT-002 | 112 of 164 routes are "Coming soon"; staff have 3 pages |
| 5 | TC-005 / SC-004 | Registers overwrite each other; school attendance totals are invented |
| 6 | TC-007 | An assignment can't target a class; it reaches every learner in all the teacher's schools |
| 7 | TC-001 | One published report locks a whole class's term marks |
| 8 | SC-001 / SC-002 | Invoices from school screens vanish from the board; billing twice bills twice |
| 9 | RT-001 | The Library crashes on every phone |
| 10 | LC-003 / LC-001 | Plans and enquiries claim success and do nothing |

Close behind: TC-006 (learners never see network feedback), TC-003 (teachers can't ask learners), PC-002 (a parent can't link a child), SP-017 (no back office), PV-002 (no payment reversal).

### 7.5 The worst performance bottlenecks

| # | Bottleneck | Measured | ID |
|---|---|---|---|
| 1 | Signed-in pages sent empty; nothing paints until the JS, a token refresh and `/me` all finish | Phone FCP 11.1–12.0 s gzipped, 20–22 s as served | FP-001 |
| 2 | Five Inter TTFs (1.68 MB) preloaded on every page | Blocking them cut the phone white screen from 11.2 s to 4.0 s | FP-007 |
| 3 | First-load JS over budget on every signed-in route; "Coming soon" routes ship their whole design | 505–652 KB gzipped against 445 KB; `/learn/careers` 652 KB | FP-008 |
| 4 | Serving: no compression, HTTP/1.1, `max-age=0` on hashed chunks | 2.2–2.5 MB raw JS per page | FP-001 |
| 5 | Lazy screens with a `null` fallback and React's 300 ms reveal throttle | 81 of 94 first visits blank ≥ 300 ms (up to ~600 ms) | FP-002 |
| 6 | Layout shift from the trial strip and footer | CLS 0.90 (`/admin/attendance`), 0.65 (teacher Home) | FP-006 |
| 7 | Phone main thread | TBT 263–423 ms at 4× CPU; tasks up to 257 ms | FP-010 |
| 8 | Wrong-portal first render, a 403 and a second `/me` on every staff load | 3 of 3 cold loads | FP-003 |
| 9 | Images | Logo PNG shown at 1/188 of its pixels; no WebP/AVIF; every image lazy, including heroes | FP-011 |
| 10 | Refetching and N+1s | `/me` refetched on 24 of 36 first visits; 10 attendance calls on one page | FP-009 |

### 7.6 The most concerning security and safeguarding gaps

Ordered by risk. Combined verdict in `07`.

1. LP-008 (P0): any signed-in account gets a children's live-room link.
2. LP-004 (P0): an unverified school attaches any user without consent.
3. SP-003 (P0): the under-18 guardian check is cosmetic.
4. SP-004 (P1): anyone can be a "teacher" or a "school".
5. LP-005 (P1): private feedback is served to classmates.
6. V1-001 (P1): "Report a concern" is a placeholder.
7. SP-002 (P1): no moderation screen.
8. RT-003 (P1): no published privacy policy or terms.
9. SP-007 (P1): a password reset keeps old sessions.
10. SP-009 (P1): one IP locks out a school.
11. LP-007 (P2): adults' comments reach children unmoderated.
12. SP-015 (P2): email verification is off by default.
13. LP-009 (P2): raw HTML is stored.
14. LP-006 (P2): entitlements are not enforced.

### 7.7 The most duplicated components and code paths

| Duplicate | Count | Source |
|---|---|---|
| Raw `Pressable` instead of `Tap` | 1,576 against 30 | DS §2.2 |
| Toast-only button handlers | 232 in 67 files; 91 in 21 files reachable from real routes | DS §1 |
| Local `*Card` components | 163 against 49 shared imports | DS §2.2 |
| Hand-built tab bars | 86 files (+74 local `*Tab*` components) against 15 shared | DS §2.2 |
| Local KPI / stat tiles | 67 functions, 48 names | DS §2.2 |
| Inline buttons | 294 in 144 files; 31 local `*Button` / `*Btn` / `*Cta` components | DS §2.2 |
| Menus | at least 10 definitions; 5 phone tab bars | DS §2.5 |
| Component kits | 4 | DS §2.2 |
| `fail()` error helpers | 16 | DS §5 |
| Server `Viewer` / "who is asking" types | 9 | DS §5 |
| Fee pages | 2, with different totals | SC-008 |
| Implementations per designed page | 2 (sample and real) on 139 of 164 routes | DS-001 |

### 7.8 The highest-impact simplification opportunities

| # | Simplify | Retires | Effort |
|---|---|---|---|
| 1 | One route manifest that generates menus, phone tabs, footer links, the role guard (default deny) and page titles; unserved routes return 404 | RT-002 exposure, RT-004, RT-006, RT-007, RT-008, RT-012, SC-009, PC-004, AX-003 | L |
| 2 | One shell per portal; frames lose their own menus and top bars; the School Network renders inside the shell | VD-001, FP-005, VD-014, SC-009, PC-007 | L |
| 3 | Delete `RefScale` / `FitScale` / `PortalScreen` scaling; lay out with `maxWidth` and wrap | VD-002, VD-007, AX-008, XP-003 (part) | L |
| 4 | Remove the website footer from signed-in pages; one legal line | VD-004, RT-007, FP-006 (part) | S |
| 5 | Delete the 31 `CommandRoute` placeholders and every other placeholder route from real builds (and their bundles) | RT-002, FP-008, VD-011 | M |
| 6 | Collapse four run modes to two (real, and real-on-design-data); views written once, against contract types | DS-001, DS-002, RT-001-class crashes | XL |
| 7 | One interaction kit (`Tap`, `Button`, `Tabs`, `Field`, `Sheet`, `KpiCard`, `Table`, `EmptyState`) that is accessible by construction | AX-002, AX-005, AX-006, AX-016, VD-010, LC-004 | L |
| 8 | One fee page for schools | SC-008, VD-005 | M |
| 9 | One submit-once mutation primitive with an intent key | PV-001, PC-001, TC-002, SC-002 | M |
| 10 | One server policy module (who is asking, what they may do) instead of 9 `Viewer` types | DS-012, LP-005, LP-008, LP-004 | L |
