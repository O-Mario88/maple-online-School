# School Admin shell and school accounting: audit and plan

Edwin's specification of 10 December 2026, "Unified School Administrator Navigation, Fees Management and Enterprise
Accounting System" (parts A–V), asks for two things:

- one School Admin shell whose sidebar menus expand and collapse;
- a full double-entry accounting system for schools under Fees & Finance.

This document is Phase 1 of that specification. It records what exists today and the order in which the rest will be
built. Status lines are updated as phases land. Nothing here is complete until its tests have run; see the last
section.

## 1. Navigation audit (Phase 1)

### Sidebars in use today

School Admin pages draw one of two sidebars, and the two disagree.

| Sidebar | Where | Pages |
|---|---|---|
| `ADMIN_NAV` (`src/features/school/kit/AdminKit.tsx`), white, flat, 18 items | `AdminDesk` / `SchoolDesk` | Rosters, Admissions, Academics, Timetable, Attendance, Report Cards, Library, Fees & Finance, Student Ledger, School Growth, Settings, School Profile, Subscription, QR Scanner |
| `BOOKS_NAV` (`src/features/school/accounting/BooksFrame.tsx`), dark, one nested group (Accounting) | `BooksDesk` on `CommandDesk` | Accounting overview, Chart of Accounts, Journal Entries |

Problems found:

- **Two sidebars, two widths and two styles.** Moving from Student Ledger to Accounting swaps the whole frame.
- **Duplicate items.**
  - `ADMIN_NAV` has both Students and Rosters pointing at `/admin/rosters`.
  - `BOOKS_NAV` has Students and Teachers both at `/admin/rosters`, and Classes and Timetable both at `/admin/timetable`.
- **Wrong destinations in `BOOKS_NAV`.**
  - Accounts Payable, Bank Reconciliation and Financial Reports all open the Accounting overview.
  - Accounts Receivable opens the Student Ledger.
  - Expenses opens Journal Entries.
  - Reports opens Report Cards.
- **Items with no page.** Vendors and Payroll have no `href`.
- **Routes missing from both sidebars.**
  - `/admin/scan` (QR Scanner) is reached only from Attendance.
  - `/admin/onboarding` and `/admin/community` are not linked from either sidebar.
  - `/admin/accounting` only redirects to `/admin/finance/accounting`.
- **Active state.** `ADMIN_NAV` highlights by label, so a page whose label is not in the list (such as QR Scanner) shows no active item.
- **Phones.** Each frame has its own phone tab bar and More menu (`AdminPhone`, `CommandPhone`), built from different lists.

### Target hierarchy (part C)

One configuration, `src/features/school/shell/admin-nav.ts`, will drive the sidebar on the web, the collapsed rail and
the phone drawer. Each item states:

- its route, or "not built yet";
- the roles and finance profiles that see it.

Menus with nothing built yet are left out, not shown as finished.

## 2. Finance and accounting audit

### What exists (Go)

| Area | Package | What it does |
|---|---|---|
| Double-entry core | `internal/finance` (`fin_journals`, `fin_entries`) | Every journal must balance and is immutable (a trigger refuses edits; purges only under `maple.ledger_purge`). |
| Chart of Accounts | `internal/schoolbooks` (`fin_accounts`, `fin_account_groups`, `fin_account_log`) | Hierarchical accounts with codes, normal balances, deactivation, CSV import, change log, account trend. Maple's posting roles (bank 1001, card 1002, cash 1003, mobile money 1004, receivable 1005, fee income 4101, bursaries 5109) map onto the school's own accounts. |
| Fee items and invoices | `internal/finance` (`fin_fee_items`, `fin_invoices`, `fin_invoice_lines`) | Fee items by grade, term and boarding; bulk class invoicing that skips learners already billed; void. Issuing posts Dr receivable / Cr fee income. |
| Payments | `internal/finance` (`fin_payments`) | Cash, bank, MTN, Airtel; checkout through sandbox providers with webhooks; idempotent; duplicate-payment guard; payer references unique per method; reversal. Settling posts Dr bank / cash / mobile money / Cr receivable. |
| Bursaries, adjustments, plans, links, reminders | `internal/finance` | Bursary schemes and awards; fee adjustments with a reason (head teacher or deputy above UGX 500,000); installment plans; two-week pay links; reminders. |
| Student ledger and statement | `internal/finance` | Term ledger with opening balance, postings, running balance, fee breakdown, trend; CSV and QuickBooks / Xero journal exports. |
| Manual journals | `internal/schoolbooks` (`fin_manual_entries`, `fin_manual_lines`, `fin_entry_files`) | Draft, edit, post, reverse with a reason; CSV import as drafts; PDF; receipts attached. |
| Bills | `internal/schoolbooks` (`fin_bills`) | Vendor bills, approve, pay (posts the payable and the payment). |
| Bank statements | `internal/schoolbooks` (`fin_bank_statements`, `fin_bank_lines`) | Statement lines matched to the ledger, reconcile. |
| Budgets | `internal/schoolbooks` (`fin_budgets`) | Term budget by account; Budget vs Actual. |
| Reports | `internal/schoolbooks` | Trial Balance, Income & Expenditure, Balance Sheet, General Ledger, Cash Flow, Budget vs Actual, as PDF or CSV, from the ledger plus opening balances. |
| Brought forward | `school_brought_forward` | Figures from before Maple kept the books. |

Maple's own corporate books (`internal/books`, Maple Command) are separate and stay separate (part O, section 65).

### Gaps against the specification

| Spec | Gap |
|---|---|
| §56–57 Financial periods, closing, locking | Built (phase 4): `fin_periods` set by finance staff, independent of the academic year; a closing checklist (drafts dated inside, unreconciled statements); the head teacher or deputy closes, only the head teacher reopens with a reason; `fin_period_log` keeps both. A database trigger on `fin_journals` refuses any journal dated in a closed period, so fees, bills, bursaries and manual entries are all locked, answered as 409 `period_closed`. Still to come: year-end close to retained earnings, and the page in the new shell. |
| §62–63 Permission profiles, maker-checker | Replaced by Maple's strict finance policy (phase 5d, institutional roles spec §6–7, migration 00138). Finance positions are Director/Proprietor and Head Teacher (read, export, authorize, decide who the Bursar is; never change records, execute or post), Bursar/Accountant (the only operating position) and the Assistant Bursar and Accounts Clerk templates, which grant nothing until a revised policy is approved. Deputies, the registrar, Director of Studies, HR, ICT and teachers have no finance access. Schools no longer customise positions; nobody changes their own; an oversight position and the Bursar's together are refused. Maker-checker (5b) stays for journal entries: the Director or Head Teacher approves, the Bursar posts. High-risk items (a bill at or above the threshold, a refund, a fee adjustment above UGX 500,000, reopening a period) go ahead only on an independent authorization the Director or Head Teacher records (`books/authorizations/`), which changes no record and lets the Bursar's action through once. |
| §64 Audit trail | Built (5c): `fin_audit` keeps who did what, when, and the record before and after, for entries (created, edited, approved, sent back, posted, reversed, imported), authorizations, refused access attempts, accounts, bills, bank statements, budgets, periods, settings, profiles and staff access, report exports, and fee payments, refunds (reversals) and adjustments. The database refuses to change or delete it. `GET books/audit/` (filter by action, CSV download) for those allowed to export or manage access. |
| §37 Suppliers | Built (6): `fin_suppliers` with contacts and payment terms; bills raised against a supplier take its name and fall due on its terms, and the same supplier invoice twice is refused; bills are paid in parts or in full from any active cash, bank or Mobile Money account (`fin_bill_payments`, each its own journal, so the expense is booked once); supplier statements and the payables ageing. Supplier credit notes come with phase 10. |
| §39 Expenses | Built (7): `fin_expenses` with category, payee or supplier, method, paying account, department, campus and one receipt; at or above the approval threshold an approval by someone other than the writer is needed (approval records the authorization only); posting writes one journal dated the day spent; send back with a reason; monthly expenses repeat. Staff advances and reimbursements come with phase 10. |
| §40 Other income | Built (7): `fin_income` (donation, grant, fundraising, facility rental, transport, uniform and book sales, other) credited only to an income account and received into a cash, bank or Mobile Money account, so loans, transfers and deposits can't pass as income; restricted funds flagged and totalled; never changed. |
| §41–42 Accounts, transfers, petty cash | One account per posting role; no named bank or Mobile Money accounts list, no transfers workflow, no petty cash. |
| §44–45 Statement import, Auto Accountant | Statements are seeded; no upload with column mapping, duplicate detection or scored match suggestions. |
| §49 Fixed assets | None. |
| §50 Payroll accounting | None for schools. |
| §35 Opening balances | Only `school_brought_forward` and chart opening balances; no import workflow with validation and approval. |
| §24 Advance payments, unapplied payments, credit notes, refunds | Overpayment and refunds are not modelled; reversal is the only correction for a payment. |
| §58–59 Dashboard and Action Centre | The approved Accounting overview exists; there is no action centre. |

## 3. Plan

Phases follow part T, adjusted to what exists. Each phase lands as its own commits with tests. Where a phase needs a
page the approved designs do not have, the page waits for a design Edwin approves (`CLAUDE.md`, section 33).

| # | Phase | Status |
|---|---|---|
| 1 | Audit (this document) | Done |
| 2 | Shared School Admin shell: one nav config; expandable, collapsible sidebar; icon rail; phone drawer; active parents expanded; state kept per user | Waiting on Edwin's design decision |
| 3 | Every admin route under the new menus; duplicates and wrong links removed | After 2 |
| 4 | Financial periods, closing checklist, period locking (Go refuses postings dated in a closed period) | API built and tested; page waits on the shell |
| 5 | Finance permission profiles and maker-checker approvals; audit log | Built: 5a profiles, 5b maker-checker, 5c audit trail, 5d strict finance policy with independent authorization (replaces 5a's configurable profiles) |
| 6 | Suppliers, purchase bills, supplier payments, payables aging | Built (credit notes in 10) |
| 7 | Expenses with categories, receipts and approval thresholds; other income | Built |
| 8 | Named bank, Mobile Money, cash and petty cash accounts; transfers; statement upload and match suggestions | Planned |
| 9 | Fixed assets and depreciation; payroll journals | Planned |
| 10 | Advance and unapplied payments, credit notes and refunds | Planned |
| 11 | Remaining approved design pages on the API (library, onboarding, report cards, school profile, settings, subscription, timetable) | Planned |
| 12 | Full lifecycle test (part R, section 74) with independently computed expectations, two institutions for isolation | Planned |

### Maple Auto Accountant (spec of 10 Dec 2026, `docs/auto-accountant-spec.md`)

Edwin added the Auto Accountant specification to this task. It keeps the strict finance policy above (its section 28)
and extends the work in three directions: the institution books gain the rest of an ERP, Maple gets its own separate
corporate books on the same engine, and Python adds recommendations that Go validates before anything is posted. Go
stays the only writer of accounting records; Python and any AI assistant never post, pay or change a posted record.
The phases below continue the numbering above and reuse `schoolbooks`, `finance`, `finaccess`, `finaudit`,
`teacherearnings` and `command` rather than starting a second engine.

| # | Phase | Status |
|---|---|---|
| 13 | Audit of the platform side (teacher earnings, payouts, subscriptions, marketplace, BYOS) against spec sections 18–21 | Done: `docs/platform-accounting-audit.md`, findings P1–P12 |
| 14 | Golden accounting dataset (spec section 39) run through the institution books with independently computed expected statements | Planned |
| 15 | Treasury: named cash, bank, Mobile Money and petty cash accounts, transfers that create no income, cash counts (was 8) | Planned |
| 16 | Statement import profiles, deterministic reconciliation, exception queue and statement-balance control (spec section 12, was 8) | Planned |
| 17 | Fixed assets and depreciation, loans with principal and interest split, capital and equity (spec sections 15–16, was 9) | Planned |
| 18 | Payroll with effective-dated statutory rules, payslips, journals and independent authorization (spec section 13, was 9) | Detailed by Edwin's school payroll spec of 12 Dec 2026: now phase 29 |
| 19 | Credit notes, advance and unapplied payments, refunds payable, write-offs on authorization (was 10) | Planned |
| 20 | Procurement: purchase requests, budget commitments, purchase orders, goods received, three-way matching (spec section 10) | Planned |
| 21 | Inventory and stores accounting with an approved valuation method (spec section 14) | Planned |
| 22 | Cash-flow statement, statement of changes in equity, as-of-date reporting, report snapshots at close (spec section 26) | Planned |
| 23 | Maple's corporate ledger, detailed by Edwin's ledger spec of 10 Dec 2026 (`docs/maple-ledger-spec.md`) and his Study Credits wallet spec of the same day (`docs/maple-wallet-ledger-spec.md`, which wins where they differ), built as 23a–23j below, ahead of phase 14 because it is the newest instruction | In progress |
| 23a | Ledger core: `chart_of_accounts` seeded with the spec's accounts (plus 2300 Withholding Tax Payable), `accounting_periods` (open, closing, closed), `journal_entries` with `revenue_stream` and a unique `idempotency_key`, `journal_lines` in whole shillings and cents with entity and FX fields; a deferred trigger that refuses an unbalanced entry at commit, append-only triggers, and a trigger that keeps B2B and tutoring entries out of the teacher pools; one Go posting service | Built (migration 00141, `internal/ledger`) |
| 23b | Posting rules for flows A–E as pure Go functions, proved against every figure in the spec's examples; fee rates and pool shares kept as effective-dated policy rows, not constants | Rules built (`internal/ledger/rules.go`) with the spec's rates as the default policy; the dated policy rows come with 23c |
| 23c | Events post before anything is granted or paid: subscription payments (A, B1), the monthly recognition run (B2, E1), tutoring on delivery (D), B2B invoices, remittances and rebates (E1, E2), refunds and chargebacks as reversing entries | Partly built (migration 00142): dated rates, the deferral schedule, the recognition run every 15 minutes, mid-term refunds of the unearned part; a confirmed subscription payment posts in the same transaction that renews it; tutoring is held in 2130 Tutoring Escrow when paid, split on delivery and returned on refund. Still to do: Maple's invoices to schools (they can carry 18% VAT, and the chart has no VAT account yet) and payments recorded by hand |
| 23d | Apple in-app purchases (C1–C3): the posting and a sandbox webhook, the daily Bank of Uganda rate stored with each entry, realized FX on settlement | Planned |
| 23e | Month-end pool settlement: the prior month set to closing, the 2100 and 2110 balances read as hard caps, B2C-only engagement and attendance weights, floor allocation with the remainder rolled forward, one allocation entry to each teacher's 2120 balance; any batch above the liability refused | Settlement built (`internal/ledger/settlement.go`), run on the 1st at 02:00 EAT; the month stays CLOSING until the daily controls close it. Live weights are paying learners' joins (migration 00143); async weights still need watch minutes, which Maple doesn't record, so the async pool rolls forward whole until they exist |
| 23f | Payout batches from 2120 with withholding tax to 2300, replacing today's two payout tracks (audit P5); a teacher can withdraw only what 2120 holds for them | In progress: the evening payout run sends nothing while the last daily controls failed (the freeze). Both payout tracks now post the payout entry when the money goes (`internal/books/teacherpayout.go`): the evening run's transfer for an approved withdrawal, and Teacher Payables' pay-now and batch payouts. Each takes the gross out of the teacher's 2120, keeps the withholding in 2300 and sends the teacher the net, out of 1010 for mobile money, 1020 for card and 1000 for a bank transfer. Every 2120 credit for a teacher (a delivered tutoring session's share, a month's pool share) now adds a completed marketplace earning on the teacher's earnings page, linked to its ledger line (migration 00149), so ledger earnings can be withdrawn. What each teacher's records said they were owed before the ledger (completed earnings and Maple Command's adjustments, less what was paid out) is brought forward once into their 2120 against 3000 Opening Balances when the API starts (migration 00152, `internal/ledger/broughtforward.go`), and earnings and adjustments typed in on Teacher Payables now post to 2120 against 5120 Teacher Earnings (recorded by hand) (accounts approved by Edwin, 11 Dec 2026). A teacher can withdraw only what 2120 holds for them less their withdrawals still waiting, and the earnings page shows the same figure. A teacher's tax statement for a year (`/api/v1/teacher/earnings/statement/?year=`, the design's Tax Statements Download PDF) lists their earnings by kind and every payout from the ledger with its gross, the withholding tax kept for URA and what they were sent (`internal/teacherearnings/statement.go`). The earnings board's tax buttons (Tax PDF on the Fee & Tax Summary card, Download PDF on Tax & Compliance) download the current year's statement in place of the CSV (Edwin, 12 Dec 2026). The earlier `EarningsDesk` and `EarningsPhone` work stays on the local `wip/earnings-image3` branch. The withholding rule is built: 6% of a payout above UGX 1,000,000 into 2300 (Edwin, 10 Dec 2026), dated in `ledger_policy` (migration 00148), posted by `Policy.TeacherPayout` |
| 23g | Controls and reports: daily Mobile Money and card clearing reconciliation with a 48-hour flag, the 40% margin guardrail and the B2B leakage check, and trial balance, income statement and balance sheet by stream on Maple Command's existing finance pages | In progress. Settlement Reconciliation built (migration 00153, `internal/books/settlements.go`): Sync Provider Data makes one batch for each earlier day, rail (1010 Mobile Money, 1020 card) and bank (1000, or 1005 for Study Credits) from the ledger entries waiting in clearing, with their gross, fees and refunds. Matching a bank deposit moves what the batch expected out of clearing into the bank, and any excess into the new 2190 Unidentified Receipts; resolving a shortfall books it to 5010 as the provider's deduction, with a required note; Escalate marks the batch. The approved page (Command › Finance › Settlements) draws these batches in real builds. Still to do: General Ledger, Reports and Tax pages (trial balance, income statement, balance sheet by stream, the 40% margin guardrail and the B2B leakage check) |
| 23h | Study Credits wallet (wallet spec flows 1–3): accounts 1005, 1155, 2005 and 5030 and the WALLET_TREASURY stream; one wallet per paying account capped at UGX 500,000 and UGX 1,000,000 of top-ups in 30 days by the database; top-ups carry their fee into 1155; spends release it pro rata; only Monthly, Termly and bootcamps may be paid from it | Ledger and wallet service built (migration 00144, `internal/ledger/wallet.go`); tutoring refund fees now go to 5030. Parents buy Study Credits by MTN, Airtel or card at `/api/v1/study-credits/topups/` (migration 00146, `internal/studycredits`): a purchase waits until the provider's signed confirmation, then credits the wallet and posts flow 1; purchases still waiting count towards both caps, and parents and learners may buy (Edwin, 10 Dec 2026). Bootcamps are paid with Study Credits: a learner's own, or a parent's for a child whose link they approved, earned at once as B2C revenue (flow 2). A learner's Monthly or Termly cycle is paid from their own Study Credits when they hold enough, before the provider is asked again (Maple Command's payment retry, one or many; flows 2 and 3, the Termly Pass deferred over 4 months), and the classes hub shows Study Credits. Still to do: expiring purchases the provider never answers (they hold their room under the caps until then), a parent's credits paying their child's plan, and the top-up and refund screens. Refunds of unspent credits (Flow 7, Option A until legal approves B) are built: `/api/v1/study-credits/refunds/` (migration 00147) sends them back through the provider that took each top-up, newest first, only after a 7-day hold and never beyond what a top-up brought in, and posts DR 2005 / CR 1005 with the fee to 5030; the refund-count half of control 4 is still to do |
| 23i | Daily 06:00 EAT treasury sweep and controls 1–4 (segregated bank 1:1 with 2005, wallet sub-ledger, 48-hour clearing, margin cap, B2B leakage, refund abuse); any variance freezes automated payouts; a CLOSING month closes once controls 1–3 pass | Built (migration 00145, `internal/ledger/controls.go`): the runner checks each day from 06:00 EAT, records the results, logs every failure as a P1 and closes settled months when nothing freezes payouts. The freeze is read by `ledger.PayoutsFrozen`, which the 23f payout batches must obey. Maple's admins record each provider settlement out of clearing (into 1005 for Study Credits, 1000 otherwise, never more than is waiting) and each sweep transfer at `/api/v1/command/treasury/`, which also shows the day's controls and the freeze. Until settlements are recorded, money older than 48 hours in 1010 and 1020 fails the clearing control, so payouts stay frozen and settled months stay CLOSING. Settlement batches (23g) now also take money out of clearing. Still to do: the refund-count half of control 4, which comes with wallet refunds |
| 23j | Termly Pass length: the wallet spec splits a pass over 3 months, the approved pricing and billing give it 4 | Decided by Edwin, 10 Dec 2026: 4 months. A pass is recognised in four monthly slices (the spec's 3-month figures are its arithmetic only) |
| 27 | Three-tier audit and teacher withholding tax, detailed by Edwin's spec of 12 Dec 2026 (`docs/maple-audit-tax-spec.md`) | Planned: 27a–27k below, one at a time |
| 27a | Hash-chained ledger: `entry_hash` and `prev_hash` on every journal entry (sha256 over the previous hash, id, posted time, total debit and the canonical lines), posted entries and lines refused any update or delete, a chain check that names the first broken link | Built (migration 00154, `internal/ledger/chain.go`): posted entries and lines already refused any change (00141); now a deferred trigger links each entry at commit, one transaction at a time, in `journal_chain` (kept beside `journal_entries` because posted rows never change and the hash needs the lines written after the entry). The hash is sha256 over the previous hash, the entry id, posted time in UTC, total debit and the lines as canonical JSON; entries posted before the chain joined it in posting order. `ledger.VerifyChain` recomputes every link and names the first entry whose amounts changed or whose predecessor was deleted. Raising it as a P1 blocker comes with the daily audit in 27b |
| 27b | Tier 1 continuous audit: `audit_runs` and `audit_exceptions`; the 06:00 EAT run extends today's controls (23i) with ledger maths, the chain, closed periods, the trust match, the closed-loop and BYOS fence and WHT hygiene; an open P1 freezes payouts and blocks close until resolved with a note | Built |
| 27c | Accounts 1008, 1610, 1615, 2305, 2310, 2320, 6100 and 6110; 2300 renamed WHT Payable — Resident | Built |
| 27d | Teacher tax profiles: the teacher's classification, TIN, VAT registration, exemption or treaty evidence, verified by a Maple admin who is not the teacher; no payout from 2120 without a verified, unexpired profile | Built |
| 27e | WHT engine: the rate by classification (6% resident, 6% of the VAT-exclusive base for agencies, 0% exempt, 15% or treaty for non-residents) posting to 2300 or 2305, a `wht_ledgers` row per disbursement, and the agent-class withholding flag (on by default) | Built |
| 27f | Maker-checker in the database: `approved_by <> created_by` for manual journals, WHT rate overrides, refunds and payout batches. Built: payout batches' second approver (a real admin, never the payer), expenses (never approved by their recorder), payout requests (never by their teacher), tax profiles (00157), refunds (00161: one admin requests, the payment shows Awaiting 2nd, another admin approves before the provider sends the money back; Edwin, 12 Dec 2026). payout batches above the dual-approval limit (00162: the request pays nobody and shows Awaiting 2nd; only the named second approver confirms, which pays, or rejects). Waiting: manual journals on Maple's ledger (none exist until the General Ledger page, 23g) | Part built |
| 27g | Monthly WHT cycle: lock the prior month and match it to 2300 and 2305, the URA schedule CSV, the PRN and remittance from 1008, and the URA receipt on each teacher's statement | Built |
| 27h | Work-for-hire video buyouts to 1610 with WHT, and monthly amortisation to 1615 over 36 months. Built (00163): `/api/v1/command/video-buyouts/` records a buyout under its contract; a second admin approves the bank transfer (tax gate, Dr 1610, Cr 2300/2305, Cr 1000, WHT ledger row); each month from the month paid the API's tick posts the 36-month straight-line share Dr 5130 (new), Cr 1615; buyouts appear on the teacher's tax statement. No approved design shows the video library, so it has no page yet | Built (API) |
| 27i | Rest of Tier 1: three-way revenue sync, Apple FX check, duplicate payouts, out-of-hours manual journals, expense spikes, unreceipted vouchers. Built: each morning's run also looks at the days since the last run for a paid subscription with no ledger entry (P1), an App Store payout whose dollars at the day's rate differ from what reached 1040 without a 4900 line, a second payout of the same amount to one teacher within 7 days, a journal posted by hand outside 08:00 to 18:00 EAT Monday to Friday, an expense over twice its category's average line in the 3 months before, and a paid voucher from UGX 500,000 without its receipt (P2). The live-class and 2130 leg of the revenue sync waits for tutoring delivery records in the ledger | Built |
| 27j | Corporate tax: monthly provision (6100, 2310), the book-to-tax bridge with wear and tear pools, the month 6 and month 11 provisional audits with the 90% shield, and the signed-off dossier. Built so far: Maple's paid bills reach the ledger (00164: Dr 5400–5450 by category, Cr 1000, so profit before tax counts running costs); the monthly provision (`ledger.ProvideCorporateTax`, run by the API's tick after the month's revenue is earned and before it settles): fiscal year to date profit before tax, plus 5130 book amortisation, less the Sec. 31 allowance (a third of each buyout's cost in each of its first three years of income, spread over the year's months), at 30%; Dr 6100, Cr 2310 by the change in the year's tax, the bridge kept in the entry. The provisional audits (00165 `cit_provisional_audits`) run with the day's audit: from day 15 of month 6 the year's tax is projected from the complete months so far and recorded as the estimate with half as the first instalment; from day 10 of month 11 the projection is checked with the 90% shield (floor, shortfall, 20% penal tax, revised second instalment, matching the spec's worked example), and an estimate under the floor (`TAX_REVISION_REQUIRED`) or a 1008 that can't pay the revised second instalment (`TAX_RESERVE_SHORT`) is a P1 blocker. Deductibility (00166, the audit and tax spec 6.2): each bill keeps its supplier TIN, EFRIS fiscal document number and a tax treatment reviewed at `/api/v1/command/expenses/{ref}/tax/` by an admin other than its recorder; the bridge adds back non-deductible treatments, payments above UGX 5m to suppliers without a TIN and EFRIS bills without their number, and donations above 5% of chargeable income. Fixed assets (00167, spec 6.3): `/api/v1/command/fixed-assets/` registers a paid bill's equipment with its tax class and book life; a second admin's approval capitalises it (Dr 1600, Cr the bill's expense account); the tick depreciates it straight-line by month (Dr 5140, Cr 1605); the bridge adds back 5140 and deducts wear and tear on pooled reducing balance (class 1 40%, 2 30%, 3 20%), spread over the year's months. Disposals (00168): an admin proposes selling or scrapping equipment at `/api/v1/command/fixed-assets/{id}/disposals/` with its date, proceeds and reason; a second admin's approval depreciates it to its month of disposal and posts Dr 1605, Dr 1000 proceeds, Cr 1600 cost, the difference to 4910; the proceeds leave its tax pool (a pool below zero is a balancing charge) and the bridge takes the book gain or loss out. Still to do: withholding on bills paid to contractors (whether Maple is a designated withholding agent is Edwin's to confirm), the tax-holiday flag (waiting, Edwin 12 Dec), recording the estimate actually filed with URA, and the signed-off dossier; the year-end (27k) fixes the pools. Instalments paid are recorded at `/api/v1/command/corporate-tax/instalments/` (1, 2 or 3 for the final balance, under the PRN, Dr 2310, Cr 1008; month 11 shields the first instalment actually paid once recorded), and `/api/v1/command/corporate-tax/` shows the year's provision, provisional audits and payments; no approved design shows corporate tax yet | Part built |
| 27k | Year-end: maker-checker closing adjustments, IAS 12 deferred tax, the ISA 230 pack, the read-only external auditor role, AUDITED_LOCKED, and the 5-year write-once archive. Built so far (00169): when June's provision runs, the year's wear-and-tear pools are fixed in `tax_asset_pools` (immutable; later years start from them) and deferred tax is provided at 30% of the carrying amounts (1600 − 1605, 1610 − 1615) less their tax bases (the pools; buyout cost less Sec. 31 allowances given), Dr 6110 / Cr 2320 by the movement, key `cit:deferred:FY`, shown on `/api/v1/command/corporate-tax/` as `deferred`. Still to do: year-end adjustments into the closed June with two-person approval, the external auditor role and AUDITED_LOCKED, the ISA 230 pack and the archive | Part built |
| 28 | Tax compliance alerts that can't be dismissed, from 30 days before each deadline until paid and filed (Edwin's spec, 12 Dec 2026, `docs/maple-tax-alerts-spec.md`): role routing with backups, `tax_obligations` with the paid-and-filed and maker-checker checks in the database, the 07:30 (and 16:00 when due) escalation ladder, a P1 on the due day, the red banner and obligation checklist. Maple's year runs July to June (Edwin, 12 Dec 2026) | Planned, after 27g |
| 29 | Schools' payroll paid net only with PAYE, NSSF, LST and the statutory ring-fence, school tax profiles, the school audit tiers and school tax alerts (Edwin's spec, 12 Dec 2026, `docs/school-payroll-tax-spec.md`); replaces phase 18's plan | Planned, after 28 |
| 30 | Multi-country scale (Edwin's spec, 12 Dec 2026, `docs/multi-region-architecture-spec.md`): regional cells per country group, Citus sharding by school and by marketplace bucket, Cloudflare + R2, Bunny Stream video, DragonflyDB and on-device packs. Now: 30a every school query scoped by `school_id` with a lint test, 30b pgx simple protocol behind a setting for PgBouncer, 30c versioned, tagged catalogue caching; the hosting pieces are chosen and paid for at deployment | Planned, after 29; 30a–30c can come sooner |
| 24 | Python financial intelligence: classification and match suggestions with reasons and confidence, anomalies, forecasts, the exception queue and daily briefing; Go validates every suggestion (spec sections 24–25) | Planned |
| 25 | Tax rules (effective-dated, never hardcoded), multi-currency, automation measurement (spec sections 22, 23, 36) | Planned |
| 26 | End-to-end journeys A and B, security tests, performance and recovery tests, and the final report (spec sections 38–44) | Planned |

## 4. Tests

Results are recorded here as each phase runs. No item is marked passed before it has run.
