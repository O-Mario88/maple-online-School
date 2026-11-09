# 09b · Defect register: money, logic, permissions, staff, public and lead items (PV, LP, SP, V)

Index, totals and the status key: [`09-defect-register.md`](09-defect-register.md). Field text is condensed from the source report; the source report has the full steps to reproduce.

### PV-001 · P0 · A double-click on "Record payment" records the cash twice, in the real build, today

- **Portal / route:** School · `/admin/finance/fees` (Record Manual Payment sheet); same hook on `/fees` (school)
- **Component:** `mobile/src/lib/finance/queries.ts:163-172` `useRecordPayment` (new Idempotency-Key per call) + the sheet's button (no synchronous submit lock) + `api/internal/finance/handler.go:384` `recordPayment` (no balance check)
- **Description:** Double-clicking "Record payment" sends two POSTs with two different idempotency keys (4 of 4 runs). The API accepts both. Executed end to end on an audit invoice: one double-click created payments 15 and 16 (RCT-000015/16) on INV-000021 (UGX 1,000): paid 2,000, balance -1,000, status paid. The Fees & Finance board did not change (SC-001), so the bursar sees nothing wrong. Payments cannot be reversed (PV-002). This contradicts Agent 5's "payment sends one request on a double-click": it is a race the UI loses most of the time.
- **Severity (final):** P0
- **Root cause:** RC-9
- **Platforms:** Seen: web desktop 1440 (Principal). Same hook on web phone, PWA, iOS, Android (not checked).
- **Status:** Confirmed — Principal re-test: browser: 4/4 double-clicks sent 2 POSTs with 2 keys; end-to-end real writes: payments 15 and 16 on INV-000021 (UGX 1,000), paid 2,000, balance -1,000
- **Evidence:** `evidence/principal-verification/browser-retests.jsonl` (checks "school record-payment double-click", "x3", "P0 end-to-end"), `writes.jsonl`, `api-retests.txt`, `p0-record-payment-dblclick-1440.jpg` (source: `Principal re-test`)
- **Fix:** One idempotency key per payment intent, created when the sheet opens and reused on retry; a synchronous submit lock (ref) in the shared submit primitive; server: reject amount > balance under the ledger lock (LP-001) and warn on an identical payment for the same invoice within 2 minutes.
- **Effort:** M
- **Acceptance test:** Playwright double-click and triple-tap on Record payment (1440, 390) -> exactly one payment row via API; two POSTs with the same key -> one record; a second identical payment within 2 minutes needs explicit confirmation.
- **Related:** LP-001, PC-001, TC-002, SC-002, DS-011, SC-001

### PV-002 · P1 · A recorded payment can never be reversed or voided, so a wrong or duplicate receipt is permanent

- **Portal / route:** School finance (all fee pages); API `/finance/payments/{id}/`
- **Component:** `openapi/maple.yaml` (GET only), `api/internal/finance/handler.go:86`
- **Description:** There is no reverse, void or refund operation for a school payment. A duplicate (PV-001), over-payment (LP-001) or mistyped amount can only be fixed in the database. Related wallet gap: LP-012.
- **Severity (final):** P1
- **Root cause:** RC-9, RC-17
- **Platforms:** API (all clients)
- **Status:** Confirmed — Principal re-test: OpenAPI and router: /finance/payments/{id}/ is GET only; no reverse/void/refund route
- **Evidence:** `evidence/principal-verification/code-retests.txt` and the OpenAPI path list (source: `Principal re-test`)
- **Fix:** Add `POST /finance/payments/{id}/reverse/` (leader or registrar, reason required) that posts a reversing journal, restores the invoice balance, notifies the family and appears in the ledger; show it on the receipt row.
- **Effort:** M
- **Acceptance test:** Reversing RCT-x posts a balanced reversing journal, the invoice balance returns to its prior value, the family statement shows the reversal, and a second reversal is refused.

### LP-001 · P0 · A recorded cash/bank payment can exceed the invoice balance

- **Portal / route:** `api/internal/finance/handler.go` `recordPayment` (no `amount > balance` check) → `store.go RecordPayment`/`settle`.
- **Component:** `api/internal/finance/handler.go` `recordPayment` (no `amount > balance` check) → `store.go RecordPayment`/`settle`.
- **Description:** API (all clients). `api/internal/finance/handler.go` `recordPayment` (no `amount > balance` check) → `store.go RecordPayment`/`settle`. - `POST /finance/payments/` `{invoice: <bal 400>, amount_minor: 5000, method: cash}` + Idempotency-Key. - refuse an amount a…
- **Severity (final):** P0 (specialist: P0 (at go-live); changed: Was "P0 at go-live". Cash/bank recording needs no payment provider and is live in the real build today; the UI double-click path (PV-001) produced a real over-payment in the Principal re-test.)
- **Root cause:** RC-9
- **Platforms:** API (all clients).
- **Status:** Confirmed — Principal re-test: live write: cash 1,600 on INV-000018 (balance 1,500) -> 201, balance -100
- **Evidence:** `writes.jsonl` lines 6–7; `calls.jsonl` tag `fin-overpay`; §4.2. (source: `specialist/04g-logic-permissions.md`)
- **Fix:** in `recordPayment`, reject `amount_minor > inv.BalanceMinor` (mirror `checkout`), and clamp `settle` to the remaining balance.
- **Effort:** S
- **Acceptance test:** cash 5,000 on a 400-balance invoice → 400; invoice balance never below 0.
- **Related:** PV-001, PV-002

### LP-002 · P0 · Checkout + webhook settle more than the balance (PC-001 at settlement)

- **Portal / route:** `finance/handler.go checkout` (pending payments excluded from the balance check) + `store.go Confirm`/`settle` (no balance re-check on settlement).
- **Component:** `finance/handler.go checkout` (pending payments excluded from the balance check) + `store.go Confirm`/`settle` (no balance re-check on settlement).
- **Description:** API (all clients). `finance/handler.go checkout` (pending payments excluded from the balance check) + `store.go Confirm`/`settle` (no balance re-check on settlement). - two `POST /finance/payments/checkout/` for the full balance with different Idempotency-Keys…
- **Severity (final):** P0 (specialist: P0 (at go-live); changed: Was "P0 at go-live". Counted as an unresolved P0: the code ships and only a configuration switch (sandbox) stands between it and real money.)
- **Root cause:** RC-9
- **Platforms:** API (all clients).
- **Status:** Confirmed — Principal re-test: code re-read (checkout excludes pending; Confirm/settle never re-check the balance) + ledger state INV-000020 paid 8,000 on 4,000; settlement not re-executed
- **Evidence:** `writes.jsonl` 16–21; `calls.jsonl` tags `fin-checkout`; §4.2. Confirms PC-001's unverified settlement step. (source: `specialist/04g-logic-permissions.md`)
- **Fix:** count pending payments toward the committed balance at checkout, and re-check the remaining balance inside `settle` under the ledger lock; reject/alert on over-settlement.
- **Effort:** M
- **Acceptance test:** two 4,000 checkouts on a 4,000 invoice → the second (or its settlement) refused; balance 0.
- **Related:** PC-001, PV-001

### LP-004 · P0 · A self-registered school can attach any real user without consent

- **Portal / route:** `institutions/handler.go invite` + `updateMembership`; `store.go AddMembership` (invite creates a membership; a leader can PATCH `status: active`), with no verification gate on the institution (SP-004) and no acceptance step enforced for an existing user.
- **Component:** `institutions/handler.go invite` + `updateMembership`; `store.go AddMembership` (invite creates a membership; a leader can PATCH `status: active`), with no verification gate on the institution (SP-004) and no acceptance step enforced for an existing user.
- **Description:** API (all clients). `institutions/handler.go invite` + `updateMembership`; `store.go AddMembership` (invite creates a membership; a leader can PATCH `status: active`), with no verification gate on the institution (SP-004) and no acceptance step enforced for an …
- **Severity (final):** P0 (specialist: P1; changed: Was P1. An unverified, self-registered organisation can make any existing account (including a child) an active member with no consent, then bill the family. Account-integrity and safeguarding breach.)
- **Root cause:** RC-5, RC-17
- **Platforms:** API (all clients).
- **Status:** Confirmed — Principal re-test: code re-read: updateMembership lets a leader set status=active; accept is optional
- **Evidence:** `writes.jsonl` 1–3; `calls.jsonl` tag `consent`. (source: `specialist/04g-logic-permissions.md`)
- **Fix:** gate `createSchool`/`invite` on a verified institution (SP-004), and require the invitee's own `accept` before a membership becomes `active` for an existing account.
- **Effort:** M
- **Acceptance test:** a leader cannot flip an existing user's membership to active; only the invitee can accept.
- **Related:** SP-004, SP-017

### LP-008 · P0 · Any signed-in account, including an unverified self-registered adult, gets the live room link of a children's open class; parents get every class link (PC-012)

- **Portal / route:** `livesessions` returns `meeting_link` in the session body to any viewer who can see the session (parents of enrolled children included, via `learner_ids`); `openclasses.Join` returns the room link with no role/enrolment check.
- **Component:** `livesessions` returns `meeting_link` in the session body to any viewer who can see the session (parents of enrolled children included, via `learner_ids`); `openclasses.Join` returns the room link with no role/enrolment check.
- **Description:** API (all clients). `livesessions` returns `meeting_link` in the session body to any viewer who can see the session (parents of enrolled children included, via `learner_ids`); `openclasses.Join` returns the room link with no role/enrolment check. - PARENT `GET …
- **Severity (final):** P0 (specialist: P2; changed: Was P2. `POST /open-classes/{id}/join/` has no identity, role or enrolment check (code re-read: `openclasses.go:220`); any signed-in account, including a self-registered unverified adult, gets the live room link of a children's class. Parents receiving their own children's class links is a product decision, not part of the P0.)
- **Root cause:** RC-5, RC-17
- **Platforms:** API (all clients).
- **Status:** Confirmed — Principal re-test: API: parent sees 10 sessions, 10 meeting links; code: open-class join has no identity/role/enrolment check
- **Evidence:** `calls.jsonl` tags `pc012`, `open-join`. (source: `specialist/04g-logic-permissions.md`)
- **Fix:** decide the policy (parents may monitor vs. learners only), and for open classes gate `join` on the learner role and, where intended, a save/enrolment.
- **Effort:** M
- **Acceptance test:** only enrolled learners (and staff) receive a class's meeting link.
- **Related:** PC-012, SP-004, SP-015

### LP-003 · P1 · Voiding an invoice with a bursary award corrupts the ledger

- **Portal / route:** `finance/store.go VoidInvoice` (guards only `PaidMinor>0`; reverses the full total, ignores `CreditedMinor`).
- **Component:** `finance/store.go VoidInvoice` (guards only `PaidMinor>0`; reverses the full total, ignores `CreditedMinor`).
- **Description:** API (all clients). `finance/store.go VoidInvoice` (guards only `PaidMinor>0`; reverses the full total, ignores `CreditedMinor`). - award a bursary to an invoice, then `POST /finance/invoices/{id}/void/`. - refuse the void, or reverse only `total − credited` an…
- **Severity (final):** P1
- **Root cause:** RC-9
- **Platforms:** API (all clients).
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `writes.jsonl` 11–15; SQL journal dump in §4.2. (source: `specialist/04g-logic-permissions.md`)
- **Fix:** either block voiding a credited invoice (like paid ones) or reverse the bursary award alongside and void against `total − credited`.
- **Effort:** S
- **Acceptance test:** after void-with-bursary, the invoice's net receivable and bursary expense are 0.

### LP-005 · P1 · A teacher's private feedback is served to every classmate (V3-001)

- **Portal / route:** `netfeed/store.go Answers` + `qa.go answerJSON` (always include `feedback`/`helpful`); `rules.go AnswersShown` returns `ShowAll` for `after_answer` once answered.
- **Component:** `netfeed/store.go Answers` + `qa.go answerJSON` (always include `feedback`/`helpful`); `rules.go AnswersShown` returns `ShowAll` for `after_answer` once answered.
- **Description:** API (all clients). `netfeed/store.go Answers` + `qa.go answerJSON` (always include `feedback`/`helpful`); `rules.go AnswersShown` returns `ShowAll` for `after_answer` once answered. - as a learner who answered post 1 (not its author), `GET /network/posts/1/ans…
- **Severity (final):** P1 (specialist: P2; changed: Was P2. A teacher's written feedback to one child is returned to every classmate by the API (re-tested). Not shown in any screen today, which is why it is P1 and not P0.)
- **Root cause:** RC-5
- **Platforms:** API (all clients).
- **Status:** Confirmed — Principal re-test: API: STUDENT gets shown=all with Mary N.'s feedback "Well explained…"
- **Evidence:** `calls.jsonl` tag `v3-001`. (source: `specialist/04g-logic-permissions.md`)
- **Fix:** return `feedback`/`helpful` only when `a.learner_id == viewer` or the viewer is the asking teacher; keep the answer body subject to `AnswersShown`.
- **Effort:** S
- **Acceptance test:** a classmate sees others' answer bodies but blank feedback/helpful.

### LP-006 · P2 · Entitlements are never enforced on the server

- **Portal / route:** `internal/access` imported only in `main.go`; no feature handler reads subscription standing.
- **Component:** `internal/access` imported only in `main.go`; no feature handler reads subscription standing.
- **Description:** API (all clients). `internal/access` imported only in `main.go`; no feature handler reads subscription standing. - a trial that has ended with no plan locks paid features server-side. nothing checks it; `GET /access/` reports `phase: locked` for display only. …
- **Severity (final):** P2
- **Root cause:** RC-5
- **Platforms:** API (all clients).
- **Status:** Confirmed — Principal re-test: code: only cmd/maple-api/main.go imports internal/access
- **Evidence:** code — `grep` of `internal/access"` and of standing/phase/trial in handlers (none). (source: `specialist/04g-logic-permissions.md`)
- **Fix:** check standing in feature middleware for payer-gated endpoints, once pricing is real.
- **Effort:** M
- **Acceptance test:** With a locked learner (trial ended, no plan), every payer-gated endpoint returns 402/403 and the client shows the plan page.

### LP-007 · P2 · Adult comments reach children unmoderated; children's comments can never be approved

- **Portal / route:** `netfeed/store.go Comment` (moderates learners only); `ModerationQueue`/routes cover posts, not comments (SP-016).
- **Component:** `netfeed/store.go Comment` (moderates learners only); `ModerationQueue`/routes cover posts, not comments (SP-016).
- **Description:** API (all clients). `netfeed/store.go Comment` (moderates learners only); `ModerationQueue`/routes cover posts, not comments (SP-016). - parent comment on post 8 → `published`, served to STUDENT; learner comment 1 → `pending` with no approval path. - DB dump (c…
- **Severity (final):** P2
- **Root cause:** RC-5
- **Platforms:** API (all clients).
- **Status:** Confirmed — Principal re-test: API: parent comment on post 8 is published and served to STUDENT
- **Evidence:** DB dump (comment 1 pending, comment 3 published); matrix `/posts/8/comments/`. (source: `specialist/04g-logic-permissions.md`)
- **Fix:** moderate adult comments to children too (or justify the asymmetry), and add comments to the moderation queue with a `comments/{id}/moderate/` route.
- **Effort:** M
- **Acceptance test:** a learner's comment appears in the queue and becomes visible after approval; an adult's comment to a child is held until moderated.

### LP-009 · P2 · The API stores HTML/script in text fields unsanitised (stored-XSS latent)

- **Portal / route:** every free-text write (netfeed posts/comments/answers/ feedback, report remarks, messages) stores the raw string.
- **Component:** every free-text write (netfeed posts/comments/answers/ feedback, report remarks, messages) stores the raw string.
- **Description:** API (all clients). every free-text write (netfeed posts/comments/answers/ feedback, report remarks, messages) stores the raw string. - post body `<script>alert(1)</script>` → stored and returned verbatim. - server-side sanitisation or a documented, enforced es…
- **Severity (final):** P2
- **Root cause:** RC-9
- **Platforms:** API (all clients).
- **Status:** Partially confirmed — stored raw (verified); no rendering surface executes it today
- **Evidence:** `calls.jsonl` tag `input` (post 22 readback). (source: `specialist/04g-logic-permissions.md`)
- **Fix:** sanitise on write or guarantee escaping on every render surface (app, email, admin, future web).
- **Effort:** M
- **Acceptance test:** stored script does not execute on any Maple surface.

### LP-010 · P3 · "1e2" and scientific notation accepted as a grade (TC-022, cross-platform)

- **Portal / route:** `learning/model.go parseScore` / `reports` `score` use `strconv.ParseFloat`, which accepts `1e2`.
- **Component:** `learning/model.go parseScore` / `reports` `score` use `strconv.ParseFloat`, which accepts `1e2`.
- **Description:** API (all clients). `learning/model.go parseScore` / `reports` `score` use `strconv.ParseFloat`, which accepts `1e2`. `1e2` → 100.00 (within bounds and max → stored). reject non-decimal numeric formats, or document and clamp. `writes.jsonl` 24.
- **Severity (final):** P3
- **Root cause:** RC-9
- **Platforms:** API (all clients).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `writes.jsonl` 24. (source: `specialist/04g-logic-permissions.md`)
- **Fix:** reject non-decimal numeric formats, or document and clamp.
- **Effort:** S
- **Acceptance test:** POST a grade of "1e2" -> 400; "100" -> 200; Go table test in learning/model_test.go.

### LP-011 · P3 · A password reset / sign-out doesn't revoke the access token; no account-ban path (cite SP-007)

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** Access tokens have no deny-list, so they live their full 15 min after reset/sign-out; there is no API to deactivate (`is_active=false`) an account, so "suspension" is membership-scope only. add a token version / `password_changed_at` checked on access and refr…
- **Severity (final):** P3
- **Root cause:** RC-15
- **Platforms:** API (all clients)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** code; SP-007. (source: `specialist/04g-logic-permissions.md`)
- **Fix:** add a token version / `password_changed_at` checked on access and refresh; revoke on reset and sign-out-everywhere; add an account-level suspend.
- **Effort:** S
- **Acceptance test:** After sign-out or reset, the old access token is refused within 1 minute (token version check); an admin can deactivate an account and its next request is 401.
- **Merged:** duplicate of **SP-007**; tracked there.

### LP-012 · P3 · No refund / wallet-credit path; booking money is unrecoverable

- **Portal / route:** see source report
- **Component:** see source report
- **Description:** A learner's wallet is only ever debited for a booking/enrolment; no endpoint credits it back, so a cancellation strands the money. add a refund that posts a wallet credit under the owner lock.
- **Severity (final):** P3
- **Root cause:** RC-9
- **Platforms:** API (all clients)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/04g-logic-permissions.md`)
- **Fix:** add a refund that posts a wallet credit under the owner lock.
- **Effort:** S
- **Acceptance test:** A cancelled booking credits the wallet once (idempotent) and shows on the learner's wallet history.

### SP-003 · P0 · The under-18 safeguard is cosmetic: date of birth and class are collected, then thrown away

- **Portal / route:** `/sign-up`, `features/auth/SignUpCard.tsx:95-96` (register body: email, full_name, country_code, password, role); `lib/auth/signup.ts:83-91` (client-only checks); API `signup/handler.go:64-70` (no DOB field). `accounts_user` has no date-of-birth column, and no table does.
- **Component:** `/sign-up`, `features/auth/SignUpCard.tsx:95-96` (register body: email, full_name, country_code, password, role); `lib/auth/signup.ts:83-91` (client-only checks); API `signup/handler.go:64-70` (no DOB field). `accounts_user` has no date-of-birth column, and no table does.
- **Description:** A learner must give a class and a date of birth. Both are validated (impossible and future dates are refused), then dropped. A 14-year-old is told a parent "also needs to confirm your account". "Ask a parent to confirm" → `/guardian-consent` "Coming soon". The account signs in and works with no parent; nothing records …
- **Severity (final):** P0 (specialist: P1; changed: Was P1 (flagged as possible P0 by the lead). Under-18 accounts are fully active without guardian consent while the product tells families a parent must confirm; no age is stored anywhere, so no age rule can ever be enforced. Safeguarding breach for a children's platform.)
- **Root cause:** RC-17
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — Principal re-test: code: register body has no DOB/class; no "birth" column in any migration or the baseline
- **Evidence:** `evidence/staff-public-controls/jb-signup.jsonl`; `evidence/staff-public-controls/j/jb1-done-learner-1440.jpg`; `evidence/staff-public-controls/j/jb1-guardian-consent-1440.jpg`; read-only SQL in the session (no DOB column); `evidence/staff-public-controls/jb-signin.jsonl` (signed in). (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** send and store `date_of_birth` (API and migration). When under 18, create the account in a "guardian pending" state that limits what it can do, and make `/guardian-consent` real. The rule lives on the server, so it holds on all four platforms.
- **Effort:** L
- **Acceptance test:** a 14-year-old sign-up stores the DOB, can't use the account beyond what is allowed until a guardian confirms, and the guardian link works; on web and both apps.
- **Related:** PC-002, PC-005, RT-003, SP-005

### SP-001 · P1 · A visitor can't find out what Maple is

- **Portal / route:** Public: `/`, the header, the phone menu. `lib/landing.ts:8-10` (`signedOutLanding` sends web visitors to `welcome` only when design data exists, otherwise to `sign-in`); `features/auth/AuthChrome.tsx:18` (logo → `/welcome`) and `:42` (Help → `/help`); `features/public/HomeNav.tsx` links.
- **Component:** Public: `/`, the header, the phone menu. `lib/landing.ts:8-10` (`signedOutLanding` sends web visitors to `welcome` only when design data exists, otherwise to `sign-in`); `features/auth/AuthChrome.tsx:18` (logo → `/welcome`) and `:42` (Help → `/help`); `features/public/HomeNav.tsx` links.
- **Description:** A signed-out `/` shows the sign-in form. Every link that would explain Maple opens "Coming soon": the logo, Home, Help, About, Pricing, For Schools, For Teachers, Subjects, Live Classes, Explore and Find your subject, plus 9 of the 10 phone-menu items. The only content page is `/curriculums`. (RT-002/RT-003 count the r…
- **Severity (final):** P1
- **Root cause:** RC-1
- **Platforms:** seen desktop and phone web. Not checked: PWA, iOS, Android (native opens on sign-in by design).
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/staff-public-controls/inv-home-none-{1440,390}.jpg`; `evidence/staff-public-controls/exercise-public-*.jsonl`; `evidence/staff-public-controls/exercise2-public.jsonl` (phone menu). (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** ship a real `/welcome` built from static copy (no API needed). Have the header and phone menu show only pages that are served. The same screens work on all four platforms; the native apps keep opening on sign-in.
- **Effort:** M
- **Acceptance test:** signed out, `/` and the logo open a page explaining Maple; no header or menu link opens "Coming soon"; checked at 1440, 390 and in the PWA.

### SP-002 · P1 · Maple staff can't moderate anything from the product

- **Portal / route:** Command `/` quick action "Library moderation" (`app/(app)/index.tsx:288`) → `/learn/library` (`features/learner/library/LiveLibrary.tsx:178,206`, `LibraryStaff.tsx:129` heading "For Teachers"). `lib/network/feed-queries.ts:118-135` defines `useModeration`/`useModerate`, but no screen imports them (searched). API: `netf…
- **Component:** Command `/` quick action "Library moderation" (`app/(app)/index.tsx:288`) → `/learn/library` (`features/learner/library/LiveLibrary.tsx:178,206`, `LibraryStaff.tsx:129` heading "For Teachers"). `lib/network/feed-queries.ts:118-135` defines `useModeration`/`useModerate`, but no screen imports them (searched). API: `netf…
- **Description:** Staff see a teacher's platform-wide item as "Waiting for review" with no approve or reject. - The School Network queue (reported and pending posts) exists only in the API. - No notification reaches staff when a learner reports a post: ADMIN's `/inbox` was empty. - The moderator can't open a pending post: `GET /network/…
- **Severity (final):** P1
- **Root cause:** RC-13
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/staff-public-controls/j/ja-7-admin-sees-pending-1440.jpg`; `evidence/staff-public-controls/ja-library.jsonl`; `evidence/staff-public-controls/api/admin-GET-network_moderation_.txt`; `evidence/staff-public-controls/api/admin-moderate16-publish.txt`; `evidence/staff-public-controls/admin-reach.jsonl`. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** add a Command "Moderation" page built from the existing hooks (posts, library items, and comments once SP-016 lands), with notifications to staff on reports. Plain list and buttons, so it works the same on all four platforms.
- **Effort:** M
- **Acceptance test:** as ADMIN on 1440 and 390, a reported post and a waiting library item appear, can be approved or removed with a reason, and the author is notified.

### SP-004 · P1 · Anyone can self-register as a teacher or a school, with no checks, and Maple can't see them

- **Portal / route:** `signup/handler.go:29` (`selfServiceRoles` = student, teacher, institution); `netfeed/rules.go:74` (`IsTeacher` = role teacher) and `:81-97` (`CanPost`: the teachers scope is published at once); `institutions/handler.go:123-128` (any institution-role user may create a school); `features/school/LiveSetup.tsx:24-64`.
- **Component:** `signup/handler.go:29` (`selfServiceRoles` = student, teacher, institution); `netfeed/rules.go:74` (`IsTeacher` = role teacher) and `:81-97` (`CanPost`: the teachers scope is published at once); `institutions/handler.go:123-128` (any institution-role user may create a school); `features/school/LiveSetup.tsx:24-64`.
- **Description:** 
- **Severity (final):** P1
- **Root cause:** RC-5, RC-17
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — Principal re-test: code: selfServiceRoles includes teacher/institution; IsTeacher trusts role
- **Evidence:** `evidence/staff-public-controls/api/selfreg-teacher-post.txt`; `evidence/staff-public-controls/api/selfreg-teacher-post-seen-by-teacher.txt`; `evidence/staff-public-controls/jb-school.jsonl`; `evidence/staff-public-controls/j/jb1c-*.jpg`; `evidence/staff-public-controls/writes.jsonl`. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** add a `verified` state for teacher and institution accounts (server-side), gate `IsTeacher`, `CanPost` and `createSchool` on it, and add a staff verification queue (screen and API). This is server-enforced, so it holds on all platforms.
- **Effort:** L
- **Acceptance test:** a new self-registered teacher's post → 403 until verified; a new school account can't create a school until verified; the request appears in the staff queue.
- **Related:** LP-004, SP-017

### SP-006 · P1 · Public claims with no basis (content truth)

- **Portal / route:** `features/auth/SignInPanel.tsx:21-23` and `SignUpPanel.tsx:21-23` (50,000+ / 500+ / 10,000+); - testimonials at `SignInPanel.tsx:53` and `SignUpPanel.tsx:60-61` ("— Parent, Kampala"); - `SignUpCard.tsx:36` ("Trusted by Schools · Used by schools across Uganda and beyond") and `:133` ("Join thousands of learners"); - `fe…
- **Component:** `features/auth/SignInPanel.tsx:21-23` and `SignUpPanel.tsx:21-23` (50,000+ / 500+ / 10,000+); - testimonials at `SignInPanel.tsx:53` and `SignUpPanel.tsx:60-61` ("— Parent, Kampala"); - `SignUpCard.tsx:36` ("Trusted by Schools · Used by schools across Uganda and beyond") and `:133` ("Join thousands of learners"); - `fe…
- **Description:** The figures are hard-coded and ship in the real build. The data has 16 student accounts, 8 schools and 4 published library items (read-only counts, before my test accounts). `/curriculums` says Maple teaches KCSE/CBC, WAEC and Cambridge, but `GET /curriculum/countries/` returns Uganda only, and KE, RW, NG and GB → 404.…
- **Severity (final):** P1
- **Root cause:** RC-2
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `evidence/staff-public-controls/inventory.json` (page text); `evidence/staff-public-controls/api/admin-GET-curriculum_countries_.txt`; the counts. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** delete the stat strips and testimonials, or feed them from a public stats endpoint. Cut the board list to UNEB until others exist. Static copy, the same on all platforms.
- **Effort:** S
- **Acceptance test:** every number on public pages matches the database or is gone; only seeded curricula are listed.

### SP-007 · P1 · A password reset doesn't end existing sessions

- **Portal / route:** API. `signup/handler.go:242-279` (`resetPassword` only sets the hash); `signup/store.go:159-164`; `identity/handler.go` (`consumeRefresh` + `issue`: every refresh issues a new pair with a fresh 7-day expiry).
- **Component:** API. `signup/handler.go:242-279` (`resetPassword` only sets the hash); `signup/store.go:159-164`; `identity/handler.go` (`consumeRefresh` + `issue`: every refresh issues a new pair with a fresh 7-day expiry).
- **Description:** API. `signup/handler.go:242-279` (`resetPassword` only sets the hash); `signup/store.go:159-164`; `identity/handler.go` (`consumeRefresh` + `issue`: every refresh issues a new pair with a fresh 7-day expiry). - Sign in (keep the tokens). Reset the password thr…
- **Severity (final):** P1
- **Root cause:** RC-15
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — Principal re-test: code: resetPassword only SetPassword; no revocation
- **Evidence:** `evidence/staff-public-controls/jb-reset.jsonl` (last line). (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** add a per-user token version (or `password_changed_at`) checked on refresh and on access-token validation; revoke all refresh tokens on reset and on sign-out-everywhere. This is in the API, so it covers every platform.
- **Effort:** M
- **Acceptance test:** after a reset, pre-reset access and refresh tokens → 401.

### SP-009 · P1 · The sign-in limit is per IP and counts successes: one person locks out a whole school or network

- **Portal / route:** `api/internal/httpx/ratelimit.go:12-43` (fixed window, keyed by `clientIP`, in memory); `identity/handler.go:18-19,38` (10 a minute on `/auth/token/`).
- **Component:** `api/internal/httpx/ratelimit.go:12-43` (fixed window, keyed by `clientIP`, in memory); `identity/handler.go:18-19,38` (10 a minute on `/auth/token/`).
- **Description:** `api/internal/httpx/ratelimit.go:12-43` (fixed window, keyed by `clientIP`, in memory); `identity/handler.go:18-19,38` (10 a minute on `/auth/token/`). - Make 10 wrong-password sign-ins on one account within a minute, then sign in correctly, as that person and…
- **Severity (final):** P1
- **Root cause:** RC-15
- **Platforms:** seen API and desktop web; all clients are affected.
- **Status:** Confirmed — Principal re-test: code: per-IP fixed window counts every request
- **Evidence:** see source report (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** limit failed attempts per account plus per IP (failures only), add a backoff, return integer `Retry-After`, and use a shared store (for example Postgres or Redis) so limits survive restarts and multiple instances.
- **Effort:** M
- **Acceptance test:** 30 different users from one IP sign in within a minute. Ten wrong passwords on one account slow that account only.

### SP-017 · P1 · No staff back office in the API: users, schools, payments, plans, verification, curriculum

- **Portal / route:** all `api/internal/*/handler.go` (searched for role checks: admin powers exist only in netfeed moderation, library moderation, career requests and `createSchool`); `institutions/handler.go:106-108` (`listSchools` = `MySchools`); finance (`Only the school's headteacher, deputy or registrar…`); the access module is GET on…
- **Component:** all `api/internal/*/handler.go` (searched for role checks: admin powers exist only in netfeed moderation, library moderation, career requests and `createSchool`); `institutions/handler.go:106-108` (`listSchools` = `MySchools`); finance (`Only the school's headteacher, deputy or registrar…`); the access module is GET on…
- **Description:** all `api/internal/*/handler.go` (searched for role checks: admin powers exist only in netfeed moderation, library moderation, career requests and `createSchool`); `institutions/handler.go:106-108` (`listSchools` = `MySchools`); finance (`Only the school's head…
- **Severity (final):** P1
- **Root cause:** RC-5
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — Principal re-test: API: ADMIN /institutions/ count 0; finance summary 403
- **Evidence:** see source report (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** design the staff API (users, schools, payments read-only to start, plan grants, school/teacher verification, curriculum edits), each with an audit log, then build the pages.
- **Effort:** XL
- **Acceptance test:** an ADMIN can list and search users and schools, see a school's payments, verify a school and grant a 7-day extension, each from a Command screen on desktop and phone, with an audit-log entry.

### SP-005 · P2 · Parents can't sign up

- **Portal / route:** `/sign-up` Parent card → "Claim your child" → `/claim-child` "Coming soon" (`SignUpCard.tsx` parent panel; `lib/auth/signup.ts` `apiRole` returns null for parent). Same root as PC-002, here at the public front door.
- **Component:** `/sign-up` Parent card → "Claim your child" → `/claim-child` "Coming soon" (`SignUpCard.tsx` parent panel; `lib/auth/signup.ts` `apiRole` returns null for parent). Same root as PC-002, here at the public front door.
- **Description:** `/sign-up` Parent card → "Claim your child" → `/claim-child` "Coming soon" (`SignUpCard.tsx` parent panel; `lib/auth/signup.ts` `apiRole` returns null for parent). Same root as PC-002, here at the public front door. - Choose Parent, then press Claim your child…
- **Severity (final):** P2
- **Root cause:** RC-1, RC-17
- **Platforms:** seen desktop and phone web.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/staff-public-controls/j/jb1-parent-card-1440.jpg`; `evidence/staff-public-controls/j/jb1-claim-child-1440.jpg`. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** as for PC-002 (ship the claim-code flow). Acceptance: a parent with a claim code reaches their child's dashboard from `/sign-up` on all platforms.
- **Effort:** M
- **Acceptance test:** see PC-002
- **Merged:** duplicate of **PC-002**; tracked there.

### SP-008 · P2 · Staff library items skip the review the screen promises, and staff can't remove them on a screen

- **Portal / route:** `LibraryStaff.tsx:62` ("All Maple learners (after review)"); `api/internal/library/model.go:261-266` (admin global items → published + approved); `LiveLibrary.tsx` (cards have no remove action).
- **Component:** `LibraryStaff.tsx:62` ("All Maple learners (after review)"); `api/internal/library/model.go:261-266` (admin global items → published + approved); `LiveLibrary.tsx` (cards have no remove action).
- **Description:** `LibraryStaff.tsx:62` ("All Maple learners (after review)"); `api/internal/library/model.go:261-266` (admin global items → published + approved); `LiveLibrary.tsx` (cards have no remove action). - As ADMIN on `/learn/library`, add an item with "All Maple learn…
- **Severity (final):** P2
- **Root cause:** RC-5
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/staff-public-controls/ja-library.jsonl`; `evidence/staff-public-controls/j/ja-4-after-global-1440.jpg`. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** label it "All Maple learners (published now)" for staff, add Remove/Unpublish to item cards for owners and admins, and add a confirmation step for platform-wide publishing.
- **Effort:** M
- **Acceptance test:** the label matches the outcome; staff can unpublish on screen at both widths and in the apps.

### SP-010 · P2 · Recovery forms claim success when the request failed, and hang with no connection

- **Portal / route:** `app/forgot-password.tsx:16-18` (`data?.message ?? 'If an account … we have sent a link'`); `app/activate.tsx:56-57` (same pattern); no try/catch around `api.POST` in `SignUpCard.tsx:95`, `forgot-password.tsx:16` or `activate.tsx:22`, so `busy` never resets.
- **Component:** `app/forgot-password.tsx:16-18` (`data?.message ?? 'If an account … we have sent a link'`); `app/activate.tsx:56-57` (same pattern); no try/catch around `api.POST` in `SignUpCard.tsx:95`, `forgot-password.tsx:16` or `activate.tsx:22`, so `busy` never resets.
- **Description:** `app/forgot-password.tsx:16-18` (`data?.message ?? 'If an account … we have sent a link'`); `app/activate.tsx:56-57` (same pattern); no try/catch around `api.POST` in `SignUpCard.tsx:95`, `forgot-password.tsx:16` or `activate.tsx:22`, so `busy` never resets. -…
- **Severity (final):** P2
- **Root cause:** RC-2, RC-11
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/staff-public-controls/jb-failures.jsonl`; `evidence/staff-public-controls/j/fail-*.jpg`; `evidence/staff-public-controls/j/jb3-forgot-network-failure-1440.jpg`. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** show the success text only on a 200; otherwise show the API detail, or "Couldn't reach Maple, check your connection", and reset busy in `finally`. Shared code, so it works on all platforms.
- **Effort:** S
- **Acceptance test:** with simulated 429, 500 and offline, each form shows a correct error and becomes usable again.

### SP-011 · P2 · Sign-in leads with five ways that don't exist; "Continue with Email" promises a magic link; no remember-me

- **Portal / route:** `features/auth/SignInCard.tsx` (`PRIMARY`/`OTHERS`, `choose`, the subtitle); `lib/auth/token-store.web.ts` (refresh token in `sessionStorage`).
- **Component:** `features/auth/SignInCard.tsx` (`PRIMARY`/`OTHERS`, `choose`, the subtitle); `lib/auth/token-store.web.ts` (refresh token in `sessionStorage`).
- **Description:** WhatsApp, Phone + PIN, Google, Apple and Passkey are presented as the main options and each answers "coming soon". - "Continue with Email · Get a magic link in your email" opens an email + password form ("Magic links are coming soon."). - There is no "Keep me signed in": a second tab, or reopening the browser, is signe…
- **Severity (final):** P2
- **Root cause:** RC-2
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** show only Email + password ("Sign in with email") in real builds; add an explicit "Keep me signed in" that uses persistent storage only when ticked.
- **Effort:** S
- **Acceptance test:** every sign-in option shown works; the remember-me choice is honoured across tabs and restarts on web; native keeps its secure store.

### SP-012 · P2 · The staff portal is three thin pages that speak to someone else

- **Portal / route:** Command `/`, `/more`, `/inbox`, `/learn/live`; `HomeStats.tsx:19-30`, `app/(app)/index.tsx:255-292`.
- **Component:** Command `/`, `/more`, `/inbox`, `/learn/live`; `HomeStats.tsx:19-30`, `app/(app)/index.tsx:255-292`.
- **Description:** The Overview ("Schools, adoption and platform health") shows no figures, just two quick actions. - `/more` ("Everything in Maple Command") is an empty card, and the phone has no More tab. - The bell opens "Invoices, payments and what your school has confirmed". - `/learn/live` says "Join your live classes". - `/network…
- **Severity (final):** P2
- **Root cause:** RC-1
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/staff-public-controls/inv-home-admin-*.jpg`, `evidence/staff-public-controls/inv-more-admin-*.jpg`, `evidence/staff-public-controls/inv-inbox-admin-1440.jpg`, `evidence/staff-public-controls/j/admin-reach-_network-1440.jpg`. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** give staff real figures once SP-017's endpoints exist (schools, learners, open reports, health). Until then, remove the empty More page and the family copy. Shared layout on all platforms.
- **Effort:** M
- **Acceptance test:** each staff page states only true, staff-relevant facts, with at least health and the open-report count on the Overview.

### SP-014 · P2 · The desktop public header overlaps at 1280–1440; "About" can't be clicked

- **Portal / route:** `features/public/HomeNav.tsx:23-24` (`ALL_LINKS_WIDTH = 1280`: all 8 links show from 1280 up, but they only fit at about 1920).
- **Component:** `features/public/HomeNav.tsx:23-24` (`ALL_LINKS_WIDTH = 1280`: all 8 links show from 1280 up, but they only fit at about 1920).
- **Description:** `features/public/HomeNav.tsx:23-24` (`ALL_LINKS_WIDTH = 1280`: all 8 links show from 1280 up, but they only fit at about 1920). - at 1440, "Pricing" is under the search icon and "About" is under "English", so a click on "About" hits the language button. At 128…
- **Severity (final):** P2
- **Root cause:** RC-8
- **Platforms:** desktop web only; native not affected.
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/staff-public-controls/j/curriculums-header-{1280,1440,1920}.jpg`; `evidence/staff-public-controls/exercise2-public.jsonl`. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** raise the breakpoint (or measure the bar and wrap links into the menu).
- **Effort:** M
- **Acceptance test:** from 1024 to 1920 no header items overlap, and every link is clickable.

### SP-015 · P2 · Email verification is optional (off by default), and emailed links point to the wrong site

- **Portal / route:** `api/internal/config/config.go:59` (`REQUIRE_EMAIL_VERIFICATION` defaults to false) and `:62` (`APP_URL` defaults to `http://localhost:8081`); `identity/handler.go:79`.
- **Component:** `api/internal/config/config.go:59` (`REQUIRE_EMAIL_VERIFICATION` defaults to false) and `:62` (`APP_URL` defaults to `http://localhost:8081`); `identity/handler.go:79`.
- **Description:** `api/internal/config/config.go:59` (`REQUIRE_EMAIL_VERIFICATION` defaults to false) and `:62` (`APP_URL` defaults to `http://localhost:8081`); `identity/handler.go:79`. - - User 38 signed in before activating. - The activation and reset emails linked to `:8081…
- **Severity (final):** P2
- **Root cause:** RC-15
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/staff-public-controls/j/activation-email-learner1.txt`; `evidence/staff-public-controls/jb-activate.jsonl`. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** make `REQUIRE_EMAIL_VERIFICATION` and `APP_URL` required when `APP_ENV=production` (fail closed, like `FINANCE_SANDBOX`); answer a re-used activation for a verified account with "Already verified, sign in".
- **Effort:** S
- **Acceptance test:** the production config refuses to start without them; a second click says "already verified".

### SP-016 · P2 · A learner's comment can never be published

- **Portal / route:** `api/db/queries/netfeed.sql:128-155` (comments are inserted with a status; the queue selects posts only; no statement updates `net_comments.status`); `netfeed/store.go:246-260`.
- **Component:** `api/db/queries/netfeed.sql:128-155` (comments are inserted with a status; the queue selects posts only; no statement updates `net_comments.status`); `netfeed/store.go:246-260`.
- **Description:** `api/db/queries/netfeed.sql:128-155` (comments are inserted with a status; the queue selects posts only; no statement updates `net_comments.status`); `netfeed/store.go:246-260`. - Agent 2's comment 1 on post 13 is `pending` (read-only SQL); no endpoint or role…
- **Severity (final):** P2
- **Root cause:** RC-5
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** see source report (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** include comments in `ModerationQueue` and add `POST /network/comments/{id}/moderate/`, with the screen from SP-002.
- **Effort:** M
- **Acceptance test:** a learner's comment appears in the queue, and after approval it is visible to others.
- **Merged:** duplicate of **LP-007**; tracked there.

### SP-013 · P3 · Signed-out footer links bounce silently back to sign-in

- **Portal / route:** the footer on public pages (My Plan, Videos, Assignments, Progress, Library, Learning Resources, Downloads).
- **Component:** the footer on public pages (My Plan, Videos, Assignments, Progress, Library, Learning Resources, Downloads).
- **Description:** the footer on public pages (My Plan, Videos, Assignments, Progress, Library, Learning Resources, Downloads). - the click goes to a signed-in route, then back to `/sign-in` with no message; on the sign-in page it looks dead. Extends RT-007. - `evidence/staff-public-controls/exercise-publi…
- **Severity (final):** P3
- **Root cause:** RC-1
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/staff-public-controls/exercise-public-*.jsonl`. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** hide signed-in links for visitors, or label them "Sign in to see…".
- **Effort:** S
- **Acceptance test:** no footer link a visitor sees ends without an explanation.

### SP-018 · P3 · A rejected library item's reason never reaches the author

- **Portal / route:** `lib/library/library.ts:51-52` shows "Not approved" only; the API reply promises "a reason the author will see".
- **Component:** `lib/library/library.ts:51-52` shows "Not approved" only; the API reply promises "a reason the author will see".
- **Description:** `lib/library/library.ts:51-52` shows "Not approved" only; the API reply promises "a reason the author will see". - `evidence/staff-public-controls/api/admin-library-reject.txt`; TEACHER `?mine=1` holds `rejection_reason` but the screen doesn't show it. - show the reason on the author's c…
- **Severity (final):** P3
- **Root cause:** RC-13
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/staff-public-controls/api/admin-library-reject.txt`; TEACHER `?mine=1` holds `rejection_reason` but the screen doesn't show it. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** show the reason on the author's card.
- **Effort:** S
- **Acceptance test:** the author sees "Not approved: <reason>".

### SP-019 · P3 · Sign-up reveals whether an email has an account

- **Portal / route:** `signup/handler.go:110-112`. Register answers "An account with this email already exists. Sign in or reset your password.", while forgot-password and resend are careful not to reveal this.
- **Component:** `signup/handler.go:110-112`. Register answers "An account with this email already exists. Sign in or reset your password.", while forgot-password and resend are careful not to reveal this.
- **Description:** `signup/handler.go:110-112`. Register answers "An account with this email already exists. Sign in or reset your password.", while forgot-password and resend are careful not to reveal this. - `evidence/staff-public-controls/api/register-existing-email.txt`. - accept the sign-up silently a…
- **Severity (final):** P3
- **Root cause:** RC-15
- **Platforms:** web desktop and/or phone (native not checked)
- **Status:** Confirmed — specialist evidence (not independently re-tested)
- **Evidence:** `evidence/staff-public-controls/api/register-existing-email.txt`. (source: `specialist/04f-staff-and-public-controls.md`)
- **Fix:** accept the sign-up silently and email the existing owner instead, or accept the risk explicitly.
- **Effort:** S
- **Acceptance test:** the register reply doesn't differ by whether the account exists.

### V1-001 · P1 · "Report a concern" is "Coming soon" while safety links point to it

- **Portal / route:** All signed-in · `/report-concern`
- **Component:** `app/report-concern.tsx` (PreviewScreen); linked from `features/classroom/Stage.tsx` and `features/network/NetworkProfilePage.tsx`
- **Description:** The reporting route used by the live classroom and the school profile shows "Coming soon". Mitigation: School Network posts have a working in-feed report.
- **Severity (final):** P1
- **Root cause:** RC-1
- **Platforms:** Seen web desktop + phone; native not checked (same route)
- **Status:** Confirmed — Principal re-test: browser: /report-concern "Coming soon"
- **Evidence:** `approvals/01-route-crawl.md`; `evidence/principal-verification/browser-retests.jsonl` (RT-002 sample) (source: `approvals/`)
- **Fix:** Ship a real concern form that creates a case for Maple staff (with SP-002's moderation screen), or remove every link to it until it exists.
- **Effort:** M
- **Acceptance test:** From the classroom and a school profile, "Report" opens a form; the case appears in the staff queue and the reporter gets an acknowledgement.
- **Related:** SP-002, LC-016

### V11-001 · P3 · Empty white box under the pricing hero on phones (merged into VD-002)

- **Portal / route:** `/plans` at 390
- **Component:** `features/access/PricingPhone.tsx`
- **Description:** Blank rounded panel between hero and "Continue in Learner Mode".
- **Severity (final):** P3
- **Root cause:** RC-3, RC-7
- **Platforms:** web phone
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `approvals/11-visual-design.md` (source: `approvals/`)
- **Fix:** Part of the VD-002 redesign.
- **Effort:** S
- **Acceptance test:** No empty container on /plans at 320-430.
- **Merged:** duplicate of **VD-002**; tracked there.

### V2-001 · P3 · Two different "Questions" counts on the learner space (menu 2, tab 0)

- **Portal / route:** Learner · `/network/learning`
- **Component:** `lib/network/live-learning.ts`
- **Description:** The menu counts every open unanswered question including the learner's own pending one; the tab counts teachers' questions only.
- **Severity (final):** P3
- **Root cause:** RC-11
- **Platforms:** Desktop web seen; phone shows the tab count only; native not checked
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `approvals/02-learner-controls.md` (source: `approvals/`)
- **Fix:** One definition (open teacher questions for this learner, excluding own posts) used by both, tested in `live-learning.test.ts`.
- **Effort:** S
- **Acceptance test:** Menu and tab show the same number for the same data.

### V3-001 · P1 · Classmates receive the teacher's private feedback (merged into LP-005)

- **Portal / route:** API `/network/posts/{id}/answers/`
- **Component:** see LP-005
- **Description:** Lead's finding, confirmed by Agent 7 and the Principal. Tracked as LP-005.
- **Severity (final):** P1
- **Root cause:** RC-5
- **Platforms:** API
- **Status:** Confirmed — specialist evidence, re-checked by the lead
- **Evidence:** `approvals/03-teacher-controls.md` (source: `approvals/`)
- **Fix:** see LP-005
- **Effort:** M
- **Acceptance test:** see LP-005
- **Merged:** duplicate of **LP-005**; tracked there.

## Found during the fixes (after the audit)

These were found while fixing, not by the audit, and are not in the audit's totals.

### PV-003 · P2 · Once, a payment was saved with fewer digits than the amount field showed

- **Portal / route:** School · `/admin/finance/fees`, Record a payment sheet, in Expo Go on iOS.
- **Component:** `features/finance/FeeSheets.tsx` (`RecordPaymentSheet`: the amount is React state, read when "Record payment" is pressed).
- **Description:** During the T-01 native checks, the field showed "151" but the payment was saved as UGX 1 (payment 30 in the design database, since deleted). The machine was under heavy load (load average 15–17) and the simulator tool typed at machine speed. A likely mechanism: the press was handled before React had stored the last keystrokes, so the form sent the amount as it stood after the first digit. The "Recorded UGX 1" toast showed the saved amount, but nothing stopped it first.
- **Severity (final):** P2 (money, rare, not yet reproduced).
- **Root cause:** RC-9 (the money model trusts one read of the form at press time).
- **Platforms:** seen once on iOS. Not reproduced on 2026-11-09 by the reviewer: on an unloaded machine, iOS saved the exact text both after waiting and when Save was pressed straight after typing.
- **Status:** Found 2026-11-09 by the T-01 agent; not reproduced; not caused by T-01 (the amount handling is unchanged).
- **Fix:** To be decided by the owner. Options: read the amount from the field's latest text at press time (a ref set in `onChangeText`), and name the amount on the button or in a confirmation ("Record UGX 151").
- **Effort:** S
- **Acceptance test:** A test that presses "Record payment" in the same tick as the last keystroke saves the full amount; the amount being recorded is shown before it is saved.

### SP-020 · P3 · The staff console's Settings and unbuilt menu items answer with a toast

- **Portal / route:** Staff · console frame on every `/command…` page.
- **Component:** `features/command/kit/CommandFrame.tsx:121` (`toast(\`${label} opens here in the next release.\`)` for menu items without a page), `:189` ("Platform settings: plans, regions, feature flags and admin roles."), `:238` ("Command settings: alert routing, dashboards and admin roles.").
- **Description:** Three controls look like working settings or pages and answer with a description of something that doesn't exist. "Opens here in the next release" promises a date nobody has set.
- **Severity (final):** P3
- **Root cause:** RC-2
- **Platforms:** all (shared component).
- **Status:** Found 2026-11-09 by the widened toast guard (KNOWN list); confirmed in code.
- **Fix:** Remove the controls until their pages exist (T-06, T-07).
- **Effort:** S
- **Acceptance test:** The toast guard's KNOWN list no longer has `CommandFrame.tsx`.
