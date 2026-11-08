# 04g · Logic, permissions, safeguarding and accounting integrity (tested at the API)

Audit Agent 7 · 8 Nov 2026 · design API `http://localhost:8088` on `maple_design`, branch `app-mock-screens`
@ `33cd6fb` plus uncommitted work. I read the Go API (handlers, stores, `db/queries/*.sql`, `rules.go`),
then probed every rule adversarially with direct HTTP calls as each role and as no one. I changed no app
code, tests, migrations or seed data. Read-only SQL (`default_transaction_read_only=on`) was used only to
pick ids and to recompute the ledger; every write went through the product's own API on `maple_design`,
logged in `evidence/logic-permissions/writes.jsonl` (30 lines). Tokens are redacted everywhere
(`evidence/logic-permissions/calls.jsonl`, 1,017 calls).

## Most important things I found

| # | ID | Sev | Finding |
|---|---|---|---|
| 1 | LP-001 | **P0 (at go-live)** | **A recorded cash/bank payment can exceed the invoice balance with no guard.** `recordPayment` never checks `amount > balance`. Recording UGX 5,000 on an invoice whose balance was UGX 400 was accepted (201, RCT-000010); the invoice went to **balance −4,600, status paid**. The money no longer reconciles. |
| 2 | LP-002 | **P0 (at go-live)** | **Checkout + webhook can settle more than the balance (PC-001 confirmed at settlement).** Two `checkout` calls for the full balance (UGX 4,000 each) were both accepted because pending payments don't count, and two signed sandbox webhooks both settled. INV-000020 (balance 4,000) **collected 8,000, balance −4,000**. No over-payment guard at settlement. |
| 3 | LP-003 | **P1** | **Voiding an invoice that carries a bursary award corrupts the ledger.** The void reverses the full invoice total against fee income/receivable but never reverses the bursary. The cancelled invoice is left with a phantom **−300 receivable** and a **+300 bursary expense** that will never clear. |
| 4 | LP-004 | **P1** | **A self-registered, unverified "school" can attach any real user to itself without consent.** Fake institution 9 (self-registered user 40) invited an arbitrary learner by email (`bulk_invite`) and then flipped the membership from `pending` to **`active` itself** — the learner never accepted. The learner is now an "active student" of a stranger's school. |
| 5 | LP-005 | **P2** | **A teacher's private feedback to one learner is served to every classmate (V3-001 confirmed).** `GET /network/posts/1/answers/` as a non-author learner returns `shown: all` with every classmate's name, their `helpful` mark **and the teacher's personal written feedback to them**. |
| 6 | LP-006 | **P2** | **Entitlements are never enforced on the server.** `internal/access` is imported only by `main.go`; no feature handler consults trial/plan standing. A "locked" learner (trial ended, no plan) can call every feature API and get full data. "Locked" is cosmetic. |
| 7 | LP-007 | **P2** | **Adults' School-Network comments reach children unmoderated; a child's comment can never be published (PC-006 + SP-016 confirmed).** A parent/teacher comment is `published` at once and served to learners; a learner's comment is `pending` with no endpoint, role or queue that can ever approve it. |
| 8 | LP-008 | **P2** | **Parents (and the demo learner) receive every live-class meeting link (PC-012 confirmed), and any adult can join an open class.** `GET /live-sessions/live-session/` returns 10 sessions each with `meeting_link` to the parent; `POST /open-classes/{id}/join/` returns the room link to a parent and to self-registered teacher/school accounts, with no enrolment or role check. |

**What is sound** (verified, not just asserted): JWT handling (alg=none, tampered payload, expired, wrong-key HS256, refresh-as-access all → 401); refresh rotation (single-use; reuse → 401); tenant isolation of finance, rosters, insights and export across schools (cross-school → 403/empty); messaging rules (a learner cannot start a thread or see contacts; a parent can write only to her child's teachers/leaders; a teacher cannot write about a learner they don't teach/lead); IDOR scoping of invoices, statements, report cards, submissions, grades, attendance, messages, applications, wallet and bookings (every other person's id → 403/404); report-card arithmetic (two cards recomputed by hand, exact); grade bounds (negative/huge/NaN/∞ rejected); idempotency keys (reuse returns the first payment, never double-charges); double-entry (every journal internally balanced).

---

## 1. Coverage

- **Endpoints read in code:** all 173 operations in `openapi/maple.yaml` and their handlers/stores/queries.
- **Endpoints probed live:** 88 distinct paths in the authorization matrix (§2) × up to 10 principals =
  880 matrix calls, plus ~137 targeted probes (auth/session, finance integrity, safeguarding writes,
  JWT, input validation). 1,017 calls in `calls.jsonl`.
- **Principals used:** seeded STUDENT (Daniel, 1), PARENT (Grace, 3), TEACHER (Sarah, 2), INSTITUTION
  (Dr Mukasa, head of schools 1 & 2), ACCOUNTANT (Agnes, registrar of 1 — note `user.role='teacher'`),
  ADMIN (Amina, 5); the self-registered TEACHER (39) and SCHOOL head (40, institution 9) and LEARNER
  (38) left by Agent 6; and NONE (no token).
- **Not tested, and why:**
  - **A naturally "locked" subscription** — the seed trial starts 2026‑10‑21 (ends ~11‑20), so no account
    is locked today; the brief forbids moving the clock. LP-006 is therefore **code-verified** (no handler
    reads standing), not reproduced on a live locked account.
  - **Native iOS/Android and the installed web app** — out of my area (Agent 10).
  - **A real payment provider** — only the sandbox and the documented signed webhook were used.
  - **Account-level ban/suspension of a session** — there is no API endpoint that sets a user
    `is_active=false`, so I could not test a hard account suspension live (see §2.4).

---

## 2. Authorization matrix

Columns are principals; cells are the HTTP status of a **GET**. `200*` marks a response that returned
only the caller's own in-scope data; no cell returned another tenant's or another person's data.
Full machine output: `evidence/logic-permissions/matrix.json` and `matrix.out`.

| Endpoint (GET) | STU | PAR | TEA | INST | ACCT | ADM | SR‑T(39) | SR‑S(40) | SR‑L(38) | NONE |
|---|---|---|---|---|---|---|---|---|---|---|
| `/auth/me/` | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 401 |
| `/assessments/assessment/` | 200 | 200 | 200 | 200 | 200 | 200 | 200(0) | 200(0) | 200(0) | 401 |
| `/assessments/assessment/1/` | 200 | 200 | 200 | 200 | 200 | 404 | 404 | 404 | 404 | 401 |
| `/classes/1/roster/` | 403 | 403 | 200 | 200 | 403 | 404 | 404 | 404 | 404 | 401 |
| `/grading/records/?student=24` (other family) | 200(0) | **403** | 200 | 200 | 200 | 200(0) | 200(0) | 200(0) | 200(0) | 401 |
| `/grading/reports/1/` (Mary N.) | **404** | 200 | 200 | 200 | 200 | 404 | 404 | 404 | 404 | 401 |
| `/grading/reports/5/` (unpublished draft) | 404 | **404** | 200 | 200 | 200 | 404 | 404 | 404 | 404 | 401 |
| `/messages/threads/1/` (not a party) | **404** | 200 | 200 | 200 | 404 | 404 | 404 | 404 | 404 | 401 |
| `/messages/contacts/?student=24` (not her child) | 404 | **404** | 404 | 404 | 404 | 404 | 404 | 404 | 404 | 401 |
| `/insights/classes/1/learners/` | 404 | 404 | 200 | 200 | 404 | 404 | 404 | 404 | 404 | 401 |
| `/finance/invoices/2/` (Daniel) | 200 | 200 | 404 | 200 | 200 | 404 | 404 | 404 | 404 | 401 |
| `/finance/invoices/7/` (other family) | **404** | **404** | 404 | 200 | 200 | 404 | 404 | 404 | 404 | 401 |
| `/finance/summary/?school=1` | 403 | 403 | 403 | 200 | 200 | 403 | 403 | 403 | 403 | 401 |
| `/finance/summary/?school=9` (fake school) | 403 | 403 | 403 | **403** | 403 | 403 | 403 | **200** | 403 | 401 |
| `/finance/students/24/statement/?school=1` | 404 | 404 | 404 | 200 | 200 | 404 | 404 | 404 | 404 | 401 |
| `/access/?payer=learner` | 200 | 403 | 403 | 403 | 403 | 403 | 403 | 403 | 200 | 401 |
| `/network/schools/1/insights/` | 403 | 403 | 403 | 404 | 404 | 403 | 403 | 403 | 403 | 401 |
| `/network/posts/1/answers/` (teacher Q) | **200** | 404 | 200 | 404 | 404 | 404 | 404 | 404 | 404 | 401 |
| `/network/posts/15/` (learner's own pending) | 200(own) | 404 | 404 | 404 | 404 | 404 | 404 | 404 | 404 | 401 |
| `/network/posts/8/comments/` | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 401 |
| `/network/moderation/` | 403 | 403 | 403 | 200 | 200 | 200 | 403 | 200 | 403 | 401 |
| `/live-sessions/live-session/` | 200(10) | 200(10) | 200(3) | 200(10) | 200(0) | 200(0) | 200(0) | 200(0) | 200(0) | 401 |

**Matrix totals across 880 cells:** allowed **474**, refused **406** (403/404/405/401/400), **leaked 0**
(no cell returned another person's or another tenant's protected data). The `?school=`/`?student=` tricks,
`only_id` post-guessing, and cross-family ids were all refused or filtered. The matrix's own flags of
"persons/schools outside scope" resolved to false positives (the `/scheduling/timetable/?school=` param is
simply ignored — the handler returns the viewer's own schools only; results carried institutions 1 & 2 for
a learner of 1 & 2, never school 3).

### 2.1 Scope granularity notes (within-tenant, not leaks)
- **Any school staff member sees the whole school's marks, attendance and submissions**, not only their own
  classes: TEACHER `/grading/subjects/` returns 12 rows across every class (incl. P1 classes Sarah doesn't
  teach), `/attendance/daily/` returns all 58 school registers. This is "staff-of-the-school" scope by
  design (`learning.sql`, `school.sql` filter on `staff_schools`), but a subject teacher arguably should
  not see every other class's registers and marks. Observation, P3.
- **The registrar/accountant (user 31) has `accounts_user.role='teacher'`** yet, via the `registrar`
  membership, reads all of school 1's marks, attendance, submissions, grades, reports, family links and
  finance. Authorization is driven by memberships, not `user.role` (good), but the registrar's reach over
  academic records is broad.

### 2.2 Tenant isolation — PASS
Head of schools 1 & 2 reading school 3: finance summary/fee-items **403**, network insights **403**,
export **403**. Fake head 40 (institution 9) reading school 1: summary **403**, export **403**,
memberships `count=0`, timetable `count=0`. Each stays inside its own schools.

### 2.3 Self-registered accounts (SP-004 extent) — mostly contained, one hole
Self-registered **teacher 39** (no membership) **cannot**: answer learner questions (404), give feedback
on others' answers (403), comment on learner posts (404), message families (404), create a class/assignment
or grade (403 — all need a staff membership), or post to a level they don't teach (403). It **can**: post
questions/ideas/resources/projects to the **`teachers` scope, published immediately and read by every real
teacher**, and read all teachers-scope professional content. So the impersonation risk (SP-004) is real but
**bounded to the teacher professional feed** — no learner, learner-data, class, grading or messaging reach.
Self-registered **school 40** created institution 9 and can invite/attach users (LP-004) and bill them, but
cannot touch schools 1–8.

### 2.4 Sessions and tokens — PASS (with one gap)
- Access TTL 15 min, refresh TTL 7 days (`config.go` defaults). Refresh is **single-use**: rotating with
  R1 works, reusing R1 → 401. Sign-out (`/auth/logout/`) revokes the refresh token (reuse → 401).
- **JWT tampering all rejected:** alg=`none`, payload tampered to `user_id=1` with the original signature,
  expired exp, garbage, and HS256 signed with a guessed key `secret` → all **401**. Access-as-refresh and
  refresh-as-access → 401. The API never trusts a client-sent role/school: the token carries only
  `user_id`, and `RequireUser` reloads the user and its memberships from the DB each request.
- **Gaps (cite SP-007):** a password reset does **not** revoke existing sessions, and an access token
  lives its full 15 min after sign-out (no deny-list) — confirmed in code (`identity/handler.go` has no
  token version / `password_changed_at`). **Suspension** is only at membership level
  (`institutions_institutionmembership.status`); there is **no API that sets a user `is_active=false`**, so
  a "suspended" learner keeps a working session and simply loses that school's active-membership scope.
  `RequireUser` *does* reject a token the moment an account is inactive, so the mechanism exists but nothing
  drives it.

---

## 3. Safeguarding

| Rule (from `docs/school-network.md` / strategy) | Verdict | Evidence |
|---|---|---|
| Exact-level only; guessed URL → 404 | **PASS** | `/network/posts/1/` is S3 `maple_level`; a learner enrolled only at P1 (e.g. none here — demo learner spans P1/P6/S2/S3) can't fetch another level's post. Cross-level post ids → 404. `rules.go learnerReaches` + `VisiblePosts` scope checks. |
| A learner can read/answer only their level's posts | **PASS** | `CanAnswer` requires `isLearner` and the post be in scope (One() 404s otherwise); teacher answer → 404/403. |
| Others' answers hidden until you answer | **PASS (mechanism)** / **FAIL (feedback leak)** | `AnswersShown` hides until answered; **but once shown, every classmate's `feedback` and `helpful` is included — LP-005 / V3-001.** |
| Teacher posts only where they teach | **PASS** | `teacherReaches`; SR-teacher post to a non-taught level → 403. |
| **Adults' comments to children unmoderated (PC-006)** | **FAIL** | Parent comment 3 on post 8 is `published` and served to STUDENT; learner comment 1 is `pending`. `Comment()` moderates learners only. LP-007. |
| **Learner comments can never be approved (SP-016)** | **FAIL** | No comment appears in `ModerationQueue` (posts only) and there is no `comments/{id}/moderate/` route. Comment 1 is stuck `pending` forever. LP-007. |
| Institution-only publishing; unverified schools can't post publicly | **PASS** | `CanPost` requires `schoolVerified` + `d.Scope=='public'` + leads the school; fake school 40 posting public → 403 (Agent 5 SC-010). |
| Moderation scoped (leaders own schools, Maple all) | **PASS** | `/network/moderation/`: TEACHER 403, head only own schools, ADMIN all (count 4), fake head 40 own only (count 0). |
| **Live-class meeting links restricted (PC-012)** | **FAIL** | Parent gets all 10 sessions' `meeting_link`; `open-classes/{id}/join/` returns the room link to parent and to SR-teacher/SR-school with no role/enrolment gate. LP-008. |
| Learners never message adults directly | **PASS** | Learner `POST /messages/threads/` → 404; `/messages/contacts/` → 404. |
| Parent writes only to her child's teachers/leaders | **PASS** | teacher 9 (teaches her child) → 201; teacher 33 (no tie) → 400. |
| Self-registered teacher's reach (SP-004) | **PARTIAL** | Contained to the teacher feed; no learner reach (§2.3). |
| Self-registered school attaches real users without consent | **FAIL** | LP-004 — invite + self-activate membership. |

Combined with SP-003 (cosmetic under-18 guardian check), V1-001 ("Report a concern" is Coming soon) and
SP-004, the safeguarding posture has real server-side strengths (level isolation, no learner↔adult DMs,
messaging scope) but four server-side failures: **feedback leak (LP-005), unmoderated adult comments +
un-approvable child comments (LP-007), open meeting links (LP-008), and consent-free membership
attachment (LP-004).**

---

## 4. Accounting integrity

School = Kampala Hill (1). Figures are **after** my test writes, which deliberately created the failure
states; they therefore differ from Agent 5's clean reconciliation and the design DB should be rebuilt
(`npm run db:design`). Raw numbers from the journal (read-only SQL) and the API.

### 4.1 Trial balance (school 1, all journals, after my writes)
| Code | Account | Debit | Credit | Net (Dr−Cr) |
|---|---|---:|---:|---:|
| 1000 | Cash at hand | 306,000 | 0 | 306,000 |
| 1010 | Bank | 1,990,000 | 0 | 1,990,000 |
| 1020 | Mobile money clearing | 770,000 | 0 | 770,000 |
| 1100 | Student fees receivable | 9,987,000 | 4,040,400 | 5,946,600 |
| 4000 | Fee income | 4,000 | 9,987,000 | −9,983,000 |
| 5100 | Bursaries and scholarships | 970,400 | 0 | 970,400 |
| | **Totals** | **14,027,400** | **14,027,400** | **0** |

Debits = credits: every journal is internally balanced (double-entry holds mechanically). **But the control
account no longer reflects reality:** receivable from the journal = **5,946,600**, while the sum of only the
*positive* live invoice balances = **5,951,500** — a **4,900 gap** created entirely by my over-payment and
void tests. The books "add up" only because the system cheerfully posts negative receivables.

### 4.2 The three integrity failures, with the exact journals
- **LP-001 cash over-payment.** INV-000016 (total 1,000, balance 400) + cash 5,000 → `paid_minor 5,500,
  balance −4,600, status paid`. `recordPayment`/`settle` post `DR cash 5,000 / CR receivable 5,000` with no
  balance check. `checkout` *does* guard (`in.AmountMinor > inv.BalanceMinor`) but `recordPayment` does not.
- **LP-002 settlement over-payment.** INV-000020 (balance 4,000): two `checkout` of 4,000 each accepted
  (pending don't count), two signed webhooks both `settle` → `paid_minor 8,000, balance −4,000`. `Confirm`
  only checks `payment.amount == webhook.amount` and currency; it never re-reads the invoice balance.
- **LP-003 void-with-bursary.** INV-000019 (total 3,000) + bursary award 300 (`DR 5100 300 / CR 1100 300`),
  then void (`DR 4000 3,000 / CR 1100 3,000`). Net for the invoice: receivable = 3,000 − 300 − 3,000 =
  **−300**; bursary expense = **+300** that never clears. `VoidInvoice` aborts only on `PaidMinor>0`;
  `CreditedMinor` (bursary) is ignored, and the reversal uses the full total, not total−credited.

### 4.3 What reconciles (PASS)
- **Double-entry** on every action (invoice, payment, bursary, void) — each journal balanced.
- **Report-card arithmetic** recomputed by hand for two cards (§5) — exact.
- **Idempotency:** reusing a key with a *different* body (1,500 vs 500) returns the **first** payment
  (500, RCT-000011), records nothing new — no double charge, no amount confusion. (Minor: a mismatched body
  is silently ignored rather than 409'd; no money risk.)
- **Statements / summary / export** are the same ledger the journal shows; cross-tenant access refused (§2).
- **No expenses, general ledger beyond this chart, balance sheet, cash-flow or income statement** exist in
  the API — only the receivable/cash/income/bursary trial balance and a journal CSV export. `summary/`
  has no bursary line (SC-003).

---

## 5. Academic logic

- **Report cards recomputed by hand (PASS).** Report 1 (Mary N.): one subject 17+69=86.0 → A; overall
  avg 86.0 → A (API: 86.00 A). Report 2 (Daniel): 18+74=92.0 → A*, 17+69=86.0 → A; overall avg 89.0 → A
  (API: 89.00 A). Band table (`bands.go`, NCDC) and `StudentTermAverage` match to the digit.
  - **Data-model caveat (PC-014, cite):** Report 2 mixes an S2 "O-Level Mathematics" mark with a P1
    "Primary 1A" mark because the demo learner is enrolled across levels and `class_title` is used as the
    "subject"; `StudentTermAverage` averages all of a student's class grades in the term regardless of
    level. The arithmetic is right; the inputs conflate class with subject and mix levels.
- **Grade bounds (TC-022 confirmed).** Negative, 99,999, `"NaN"`, `1e400` → all 400. **`"1e2"` is accepted
  as 100.00** (Go `ParseFloat` parses scientific notation; within the 0–999.99 bound and the assignment's
  `max_score`, so it passes). `37.567` → 37.57. A value above the assignment max → `ErrScoreTooHigh`. P3.
- **Assignment targeting (TC-007, cite Agent 3):** an assignment stores no class; it is visible to every
  learner in all the author's schools. Confirmed in `learning.sql` (visibility = author-in-my-schools).
- **Published-report lock (TC-001, cite Agent 3):** `SaveMarks` aborts the whole batch if any learner has a
  published report that term (`ReportPublished`).
- **Attendance key (TC-005, cite Agent 3):** `UpsertDailyRegister` keys on `(student_id, record_date)` only,
  so one mark per learner per day across all classes/schools; a second class's register overwrites it.
- **Timetable clash (SC-006, cite Agent 5):** clashes refused within a school but a teacher can be
  double-booked across the head's two schools.

---

## 6. Subscriptions, wallet, tutoring, bootcamps

- **Entitlements (LP-006):** not enforced anywhere on the server (§ above). `GET /access/` reports
  trial/paid/**locked** for the client only; no feature handler reads it, and there is no way to buy a plan
  (LC-003). A locked learner would keep full API access.
- **Wallet:** cannot go negative — both `tutoring.Book` and `bootcamps.Enrol` lock the wallet owner
  (`LockWalletOwner … FOR UPDATE`), read the balance, and refuse with `402 wallet_short` if `balance <
  price`. Bookings/enrolments are keyed to `identity.UserFrom(ctx)` — **a learner can only book/enrol for
  themselves** (no learner-id field is accepted). Parents/teachers/schools are refused (`role != student` →
  403). Enrolment is idempotent (`ON CONFLICT DO NOTHING`). **No refund path exists** (no endpoint credits
  the wallet back), so a cancelled booking's money is stuck — observation, P3.

---

## 7. Rate limiting and abuse (code-verified; probed gently)

Per-IP fixed windows (`httpx/ratelimit.go`, in-memory): sign-in 10/min (**counts successes — SP-009,
cite Agent 6: one IP locks out a whole school**), sign-up 10/min, activate/reset 20/min, finance webhook
120/min, network/messages/insights writes 60/min, career sends 10/hour. No **per-account** failed-login
limit, so spreading guesses across IPs isn't slowed per account; limits reset on restart and multiply
across instances (in-memory). I did not flood; I verified constants in code and the limiter logic.

---

## 8. Input validation

- Oversized bodies rejected (network post >4,000 chars → 400; empty → 400). Fee amount negative / 0 /
  10¹⁵ → 400 (`validAmount`: 0 < n ≤ 10¹²).
- Unicode, emoji and RTL override characters are accepted and stored verbatim.
- **HTML/script stored raw (LP-009, P2):** `<script>alert(1)</script><img src=x onerror=1>` was stored and
  returned verbatim by the API. The server performs **no sanitization**; safety depends entirely on every
  client escaping on render (React/RN Text escapes by default, but any HTML/email/admin surface or future
  web view that renders a post/comment body would execute it). Stored-XSS is latent across posts, comments,
  answers, feedback, remarks and messages. Recommend server-side sanitisation or a strict render contract.
- Dates/time zones: `received_on` and `due_at` validated (future-dated cash refused, past due-date
  refused); attendance future date refused. PC-009 (UTC-midnight display) is a client bug, not the API.

---

## 9. Higher-education network — does not exist in the API

No university/college, programme (beyond the national **school** curriculum), scholarship, or counsellor
model exists. `network_profiles`/`network_exam_centres`/`network_vacancies` cover schools and exam centres
only; "scholarship" ≠ the school-internal bursary (a fee waiver). `career_requests` holds expressions of
interest with kinds `{event, community}`, not a counsellor or university. `curriculum/programmes/{country}`
is the national school curriculum. The Career Compass / Higher-Ed network from the proposal is **absent**.

---

## 10. Defects

### LP-001 · P0 (at go-live) · A recorded cash/bank payment can exceed the invoice balance
- **Platform:** API (all clients). **Where:** `api/internal/finance/handler.go` `recordPayment` (no
  `amount > balance` check) → `store.go RecordPayment`/`settle`.
- **Repro:** `POST /finance/payments/` `{invoice: <bal 400>, amount_minor: 5000, method: cash}` + Idempotency-Key.
- **Expected:** refuse an amount above the balance (as `checkout` does). **Actual:** 201; invoice
  `paid_minor 5500, balance −4600, status paid` (RCT-000010 on INV-000016).
- **Evidence:** `writes.jsonl` lines 6–7; `calls.jsonl` tag `fin-overpay`; §4.2.
- **Root cause:** verified. **Impact:** money over-collected, receivable goes negative, books don't
  reconcile; P0 the moment real cash/mobile money is live. **Fix:** in `recordPayment`, reject
  `amount_minor > inv.BalanceMinor` (mirror `checkout`), and clamp `settle` to the remaining balance.
  **Acceptance:** cash 5,000 on a 400-balance invoice → 400; invoice balance never below 0.

### LP-002 · P0 (at go-live) · Checkout + webhook settle more than the balance (PC-001 at settlement)
- **Platform:** API (all clients). **Where:** `finance/handler.go checkout` (pending payments excluded from
  the balance check) + `store.go Confirm`/`settle` (no balance re-check on settlement).
- **Repro:** two `POST /finance/payments/checkout/` for the full balance with different Idempotency-Keys →
  two pending payments + two provider refs; confirm both via signed sandbox webhook.
- **Expected:** the second checkout or its settlement refused once the balance is committed. **Actual:**
  INV-000020 (balance 4,000) → `paid_minor 8,000, balance −4,000, paid`.
- **Evidence:** `writes.jsonl` 16–21; `calls.jsonl` tags `fin-checkout`; §4.2. Confirms PC-001's unverified
  settlement step.
- **Root cause:** verified. **Fix:** count pending payments toward the committed balance at checkout, and
  re-check the remaining balance inside `settle` under the ledger lock; reject/alert on over-settlement.
  **Acceptance:** two 4,000 checkouts on a 4,000 invoice → the second (or its settlement) refused; balance 0.

### LP-003 · P1 · Voiding an invoice with a bursary award corrupts the ledger
- **Platform:** API (all clients). **Where:** `finance/store.go VoidInvoice` (guards only `PaidMinor>0`;
  reverses the full total, ignores `CreditedMinor`).
- **Repro:** award a bursary to an invoice, then `POST /finance/invoices/{id}/void/`.
- **Expected:** refuse the void, or reverse only `total − credited` and reverse the bursary journal.
  **Actual:** 200 → invoice `void`, but the journal leaves `receivable −300` and `bursary expense +300`
  for the cancelled invoice (INV-000019).
- **Evidence:** `writes.jsonl` 11–15; SQL journal dump in §4.2.
- **Root cause:** verified. **Fix:** either block voiding a credited invoice (like paid ones) or reverse the
  bursary award alongside and void against `total − credited`. **Acceptance:** after void-with-bursary, the
  invoice's net receivable and bursary expense are 0.

### LP-004 · P1 · A self-registered school can attach any real user without consent
- **Platform:** API (all clients). **Where:** `institutions/handler.go invite` + `updateMembership`;
  `store.go AddMembership` (invite creates a membership; a leader can PATCH `status: active`), with no
  verification gate on the institution (SP-004) and no acceptance step enforced for an existing user.
- **Repro:** as self-registered head 40, `POST /institutions/9/bulk_invite/ {emails:[victim], role: student}`
  then `PATCH /institution-memberships/{id}/ {status: active}`.
- **Expected:** attaching an existing user requires that user to accept (`/institution-memberships/{id}/accept/`
  by the invitee), and the inviting institution to be verified. **Actual:** the stranger's school made user
  38 an `active` student with one API call and no consent; the invitee is only emailed (and SMTP is off, so
  not even that). Membership 40 created, then I suspended it.
- **Evidence:** `writes.jsonl` 1–3; `calls.jsonl` tag `consent`.
- **Root cause:** verified. **Impact:** a fake school can claim real learners/teachers, pulling them into
  its roster, billing and data. **Fix:** gate `createSchool`/`invite` on a verified institution (SP-004),
  and require the invitee's own `accept` before a membership becomes `active` for an existing account.
  **Acceptance:** a leader cannot flip an existing user's membership to active; only the invitee can accept.

### LP-005 · P2 · A teacher's private feedback is served to every classmate (V3-001)
- **Platform:** API (all clients). **Where:** `netfeed/store.go Answers` + `qa.go answerJSON` (always
  include `feedback`/`helpful`); `rules.go AnswersShown` returns `ShowAll` for `after_answer` once answered.
- **Repro:** as a learner who answered post 1 (not its author), `GET /network/posts/1/answers/`.
- **Expected:** classmates may see each other's *answers* (teacher's choice), but the teacher's `feedback`
  and `helpful` mark are personal to each answer's author. **Actual:** `shown: all` returns every
  classmate's name, `helpful` and the teacher's written feedback to them ("Well explained — you named
  chlorophyll…" to Mary N.).
- **Evidence:** `calls.jsonl` tag `v3-001`.
- **Root cause:** verified. **Fix:** return `feedback`/`helpful` only when `a.learner_id == viewer` or the
  viewer is the asking teacher; keep the answer body subject to `AnswersShown`. **Acceptance:** a classmate
  sees others' answer bodies but blank feedback/helpful.

### LP-006 · P2 · Entitlements are never enforced on the server
- **Platform:** API (all clients). **Where:** `internal/access` imported only in `main.go`; no feature
  handler reads subscription standing.
- **Expected:** a trial that has ended with no plan locks paid features server-side. **Actual:** nothing
  checks it; `GET /access/` reports `phase: locked` for display only.
- **Evidence:** code — `grep` of `internal/access"` and of standing/phase/trial in handlers (none).
- **Root cause:** verified (not reproduced on a live locked account — no account is locked today; clock
  changes forbidden). **Impact:** no plan can gate anything; combined with LC-003 there is no purchase path
  either. **Fix:** check standing in feature middleware for payer-gated endpoints, once pricing is real.

### LP-007 · P2 · Adult comments reach children unmoderated; children's comments can never be approved
- **Platform:** API (all clients). **Where:** `netfeed/store.go Comment` (moderates learners only);
  `ModerationQueue`/routes cover posts, not comments (SP-016).
- **Repro:** parent comment on post 8 → `published`, served to STUDENT; learner comment 1 → `pending` with
  no approval path.
- **Evidence:** DB dump (comment 1 pending, comment 3 published); matrix `/posts/8/comments/`.
- **Root cause:** verified. **Fix:** moderate adult comments to children too (or justify the asymmetry), and
  add comments to the moderation queue with a `comments/{id}/moderate/` route. **Acceptance:** a learner's
  comment appears in the queue and becomes visible after approval; an adult's comment to a child is held
  until moderated.

### LP-008 · P2 · Parents and other adults receive live-class and open-class meeting links (PC-012)
- **Platform:** API (all clients). **Where:** `livesessions` returns `meeting_link` in the session body to
  any viewer who can see the session (parents of enrolled children included, via `learner_ids`);
  `openclasses.Join` returns the room link with no role/enrolment check.
- **Repro:** PARENT `GET /live-sessions/live-session/` → 10 links; PARENT / SR-teacher / SR-school
  `POST /open-classes/1/join/` → `meeting_link`.
- **Evidence:** `calls.jsonl` tags `pc012`, `open-join`.
- **Root cause:** verified. **Impact:** adults (and unverified accounts) obtain the link to a children's
  live room. **Fix:** decide the policy (parents may monitor vs. learners only), and for open classes gate
  `join` on the learner role and, where intended, a save/enrolment. **Acceptance:** only enrolled learners
  (and staff) receive a class's meeting link.

### LP-009 · P2 · The API stores HTML/script in text fields unsanitised (stored-XSS latent)
- **Platform:** API (all clients). **Where:** every free-text write (netfeed posts/comments/answers/
  feedback, report remarks, messages) stores the raw string.
- **Repro:** post body `<script>alert(1)</script>` → stored and returned verbatim.
- **Expected:** server-side sanitisation or a documented, enforced escape-on-render contract. **Actual:**
  raw storage; safety relies on each client. **Evidence:** `calls.jsonl` tag `input` (post 22 readback).
- **Root cause:** verified. **Fix:** sanitise on write or guarantee escaping on every render surface (app,
  email, admin, future web). **Acceptance:** stored script does not execute on any Maple surface.

### LP-010 · P3 · "1e2" and scientific notation accepted as a grade (TC-022, cross-platform)
- **Platform:** API (all clients). **Where:** `learning/model.go parseScore` / `reports` `score` use
  `strconv.ParseFloat`, which accepts `1e2`. **Actual:** `1e2` → 100.00 (within bounds and max → stored).
  **Fix:** reject non-decimal numeric formats, or document and clamp. **Evidence:** `writes.jsonl` 24.

### LP-011 · P3 · A password reset / sign-out doesn't revoke the access token; no account-ban path (cite SP-007)
- Access tokens have no deny-list, so they live their full 15 min after reset/sign-out; there is no API to
  deactivate (`is_active=false`) an account, so "suspension" is membership-scope only. **Fix:** add a token
  version / `password_changed_at` checked on access and refresh; revoke on reset and sign-out-everywhere;
  add an account-level suspend. **Evidence:** code; SP-007.

### LP-012 · P3 · No refund / wallet-credit path; booking money is unrecoverable
- A learner's wallet is only ever debited for a booking/enrolment; no endpoint credits it back, so a
  cancellation strands the money. **Fix:** add a refund that posts a wallet credit under the owner lock.

---

## 11. Verdict on the open questions passed to me

- **V3-001 (classmates get the teacher's personal feedback):** **CONFIRMED** — `shown: all` returns every
  answer's `feedback` and `helpful` to any learner who answered. LP-005, P2.
- **PC-006 (adults' comments to children unmoderated):** **CONFIRMED** — parent/teacher comments publish at
  once and reach learners; only learners' comments are held. LP-007, P2.
- **PC-012 (who gets live-class links and may join):** **CONFIRMED** — parents receive every child's class
  `meeting_link`; any adult/unverified account can `join` an open class. LP-008, P2.
- **PC-001 overpay — checkout + webhook settle more than the balance:** **CONFIRMED** — two full-balance
  checkouts + two webhooks → 8,000 collected on a 4,000 invoice. LP-002, P0 at go-live.
- **SC payment > balance (recorded cash):** **CONFIRMED** — `recordPayment` has no balance guard; 5,000 on a
  400-balance invoice accepted. LP-001, P0 at go-live.
- **SC void with a bursary award:** **CONFIRMED** — the void succeeds and leaves a phantom −300 receivable
  and +300 bursary expense. LP-003, P1.
- **SP-004 extent (what a self-registered teacher can do):** **BOUNDED** — only posts to and reads the
  `teachers` professional feed; **no** learner, learner-data, class, grading or messaging reach. Separately,
  a self-registered *school* can attach real users without consent (new finding LP-004, P1).
- **SP-016 (a learner's comment can never be published):** **CONFIRMED** — no comment moderation path
  exists; comment 1 is permanently `pending`. LP-007, P2.

---

## 12. Writes I made (all on `maple_design`, via the API; `evidence/logic-permissions/writes.jsonl`, 30 lines)

- **Finance tests (INSTITUTION / PARENT / signed sandbox webhook):** fee items for the LP tests; invoices
  **INV-000018, INV-000019 (voided), INV-000020**; a **cash UGX 5,000 on seeded INV-000016** (accidental
  re-use — the generate skipped Daniel's open term-1 invoice and my picker matched INV-000016; **before:
  paid 500 / balance 400; after: paid 5,500 / balance −4,600**, RCT-000010; logged in `writes.jsonl` 6–7);
  cash 500 on INV-000018; bursary 5 + award 6 on INV-000019; two checkouts (payments 12,13) + two webhook
  settlements on INV-000020.
- **Membership (SR_SCHOOL 40):** invited user 38 to institution 9 and activated it (membership 40), then
  **suspended it** to neutralise (no delete endpoint).
- **Network (SR_TEACHER 39 / ADMIN):** posted test post 20 (teachers scope) and input-test posts 21, 22,
  then **removed all three via ADMIN moderation**.
- **Grades (TEACHER):** grade record 5 on submission 4 (`1e2` → 100.00, then 37.567 → 37.57; before:
  ungraded).
- **Messages (PARENT):** thread 6 with teacher 9 (a valid contact — messaging-rule test).

These writes leave the finance ledger deliberately in its failure states (negative balances, phantom
bursary entries). **The design DB should be rebuilt with `npm run db:design`** (with Edwin's agreement)
before any later comparison, as Agents 2–6 also noted.

---

## 13. Unconfirmed / smaller observations

- **Staff-of-school scope** (any staff member sees every class's marks & registers) is broad but
  within-tenant; not a leak. P3 granularity note.
- **Idempotency** ignores a mismatched body on key reuse (returns the first payment) rather than 409'ing;
  no money risk.
- **`?school=` on `/scheduling/timetable/` is ignored** (returns the viewer's own schools). Harmless but
  misleading.
- **`summary/` has no bursary line** (SC-003) and there is **no balance sheet / income statement /
  cash-flow / expenses / general-ledger** API beyond the fee trial balance and journal CSV.
