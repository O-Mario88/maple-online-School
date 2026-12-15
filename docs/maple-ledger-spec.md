# Maple ledger: hybrid B2C/B2B subscriptions and capped teacher pools (Edwin, 10 Dec 2026)

Edwin's specification of 10 Dec 2026, 11:36 UTC, kept as he gave it. It details phase 23 of the accounting plan
(`docs/school-admin-accounting.md`, section 3) and is built as phases 23a–23g there.

Integrate the hybrid B2C/B2B subscription and capped teacher-payout model into the Maple accounting ERP as an
immutable, event-driven double-entry ledger. Every payment webhook, termly recognition tick, and payout batch must
post balanced journal entries (SUM(debits) = SUM(credits)) before granting entitlements or releasing cash.

## 1. Core accounting invariants (non-negotiable rules)

- **Strict stream isolation:** tag every journal entry with `revenue_stream` (`B2C_MARKETPLACE`,
  `B2B_INSTITUTIONAL` or `ADDON_TUTORING`). Only `B2C_MARKETPLACE` net recognized revenue feeds the teacher pools.
  `B2B_INSTITUTIONAL` revenue must never trigger teacher pool accruals.
- **Net-revenue pool basis:** calculate the 25% Async Pool and 15% Live Pool strictly on Net Recognized Revenue
  (Gross Subscription − Payment/App Store Fee), never on gross collections and never on unrecognized deferred cash.
- **Hard-capped insolvency guard:** month-end teacher payouts must read the exact closing credit balances of accounts
  2100 and 2110 and allocate 100% of those balances pro-rata. The settlement engine must reject any batch whose total
  exceeds the ledger liability balance.
- **Integer storage and rounding:** store UGX in whole integer shillings (and USD in integer cents) using BIGINT.
  Never use floating-point arithmetic. Route any 1-shilling rounding residual to Platform Revenue (4010) or retain it
  in the pool clearing account so every journal balances to zero.
- **Append-only ledger and idempotency:** never UPDATE or DELETE posted rows. Enforce a unique `idempotency_key`
  (e.g. `momo:{provider_tx_id}`, `apple:{original_tx_id}:{period}`, `revrec:{subscription_id}:{yyyy_mm}`) on the
  `journal_entries` table. Handle refunds and chargebacks exclusively via reversing entries.

## 2. Required chart of accounts

Seed these accounts into `chart_of_accounts` before enabling automated posting.

| Code | Account name | Type | Currency | Purpose |
|---|---|---|---|---|
| 1000 | Operating Bank (UGX) | Asset | UGX | Local bank deposits and B2B school wire settlements |
| 1010 | Mobile Money Clearing | Asset | UGX | Pending MoMo / Airtel gateway settlements |
| 1020 | Web Card Clearing | Asset | UGX | Pending card processor settlements |
| 1030 | Apple App Store Receivable | Asset | USD | Unsettled iOS IAP proceeds (gross minus 15% SBP) |
| 1040 | USD Domiciliary Bank | Asset | USD | Settled international payouts |
| 1050 | B2B Accounts Receivable | Asset | UGX | Open termly invoices billed to partner schools |
| 1150 | Prepaid Gateway Fees | Asset | UGX | Upfront MoMo/Card fees on Termly Passes amortized over 3 months |
| 2010 | Deferred B2C Revenue | Liability | UGX | Unearned portion of 3-month B2C Termly Passes |
| 2020 | Deferred B2B SaaS Revenue | Liability | UGX | Unearned portion of school termly licensing fees |
| 2100 | Teacher Async Pool Liability | Liability | UGX | Capped 25% Net Revenue pool (recorded videos and past papers) |
| 2110 | Teacher Live Pool Liability | Liability | UGX | Capped 15% Net Revenue pool (attendance-gated live classes) |
| 2120 | Teacher Payable (Sub-Ledger) | Liability | UGX | Individual teacher wallets awaiting disbursement (entity_id = teacher_id) |
| 2200 | School Rebate Payable | Liability | UGX | UGX 5,000/student/term rebate owed to schools if Maple collects directly |
| 4010 | B2C Subscription Revenue | Revenue | UGX | Recognized gross B2C subscription revenue |
| 4020 | B2B Institutional SaaS Revenue | Revenue | UGX | Recognized school portal revenue (0% teacher payout) |
| 4030 | Tutoring Commission Revenue | Revenue | UGX | Maple's 25% net fee on 1-on-1 tutoring and marking add-ons |
| 4900 | Realized FX Gain / (Loss) | Revenue | UGX | Exchange rate variance when settling 1030 USD into 1040 / 1000 |
| 5010 | Payment Gateway Fees | Expense | UGX | Local MoMo (3.0%) and Card (4.8%) processing fees |
| 5020 | App Store Commissions | Expense | UGX | Apple SBP (15.0%) or Standard (30.0%) commission |
| 5100 | Teacher Async Content COGS | Expense | UGX | Accrual matching credits to 2100 |
| 5110 | Teacher Live Class COGS | Expense | UGX | Accrual matching credits to 2110 |

## 3. Automated event-driven journal posting rules

The ERP posting service triggers these exact entries on verified webhook or cron events.

### Flow A: B2C monthly subscription (web MoMo or card)

Example: S3–S4 monthly plan at UGX 125,000 via Mobile Money (3.0% fee = UGX 3,750; net = UGX 121,250).

- **A1, revenue and gateway fee (on `payment.succeeded`):** DR 1010 Mobile Money Clearing 121,250; DR 5010 Payment
  Gateway Fees 3,750; CR 4010 B2C Subscription Revenue 125,000.
- **A2, capped teacher pool accrual (40% of net = UGX 48,501):** DR 5100 Teacher Async Content COGS (25% of net)
  30,313; DR 5110 Teacher Live Class COGS (15% of net) 18,188; CR 2100 Teacher Async Pool Liability 30,313; CR 2110
  Teacher Live Pool Liability 18,188.
- Net platform gross profit retained automatically in P&L: UGX 72,749 (60.0% of net).

### Flow B: B2C 3-month Termly Pass (deferred revenue)

Do not accrue all three months into the teacher pool on day 0, or month 1 teachers will be overpaid while months 2
and 3 starve.

Example: S3–S4 Termly Pass at UGX 320,000 via MoMo (3.0% fee = UGX 9,600; net cash = UGX 310,400).

- **B1, cash receipt (day 0):** DR 1010 Mobile Money Clearing 310,400; DR 1150 Prepaid Gateway Fees 9,600; CR 2010
  Deferred B2C Revenue 320,000.
- **B2, monthly recognition cron (months 1 and 2; month 3 takes any 1-UGX residual):** recognize 1/3 gross and fee
  (net = UGX 103,467 in M1/M2; UGX 103,466 in M3): DR 2010 106,667 / CR 4010 106,667; DR 5010 3,200 / CR 1150 3,200.
  Accrue monthly teacher pools on recognized net (UGX 103,467): DR 5100 (25%) 25,867 / CR 2100 25,867; DR 5110 (15%)
  15,520 / CR 2110 15,520.

### Flow C: Apple IAP gross-up (USD settlement)

Example: S3–S4 grossed-up iOS price of UGX 147,059 at 15.0% SBP fee (fee = UGX 22,059; net = UGX 125,000).

- **C1, subscription webhook (converted at the daily Bank of Uganda spot rate):** DR 1030 Apple App Store Receivable
  (USD) 125,000 (store the original USD amount in `foreign_amount_cents` and `fx_rate`); DR 5020 App Store Commissions
  22,059; CR 4010 B2C Subscription Revenue 147,059.
- **C2, teacher pool accrual (40% of UGX 125,000 net):** DR 5100 31,250 / CR 2100 31,250; DR 5110 18,750 / CR 2110
  18,750.
- **C3, USD bank settlement (when Apple wires the payout to 1040):** DR 1040 USD Domiciliary Bank (at the settlement
  spot rate); CR 1030 Apple App Store Receivable (at the original booking rate). Book the exact difference to 4900
  Realized FX Gain / (Loss).

### Flow D: 1-on-1 tutoring and marking add-ons (agent split: 75% teacher / 25% Maple)

Example: UGX 40,000 exam-marking add-on via MoMo (3.0% fee = UGX 1,200; net = UGX 38,800).

- **D1, on session completion / delivery confirmation (hold in escrow until delivered):** DR 1010 Mobile Money
  Clearing 38,800 (record gross UGX 40,000 and fee UGX 1,200 in transaction metadata for gateway reconciliation);
  CR 2120 Teacher Payable (entity_id = teacher_id, 75% of net) 29,100; CR 4030 Tutoring Commission Revenue (25% of
  net) 9,700.

### Flow E: B2B institutional termly levy (zero teacher pool leakage)

Example: Growth-tier school with 500 students (parent levy UGX 50,000; school rebate UGX 5,000; Maple net UGX
45,000/student/term = UGX 22,500,000/term).

- **Model E1, school collects and remits net via bank transfer (preferred):** invoice: DR 1050 B2B Accounts
  Receivable 22,500,000 / CR 2020 Deferred B2B SaaS Revenue 22,500,000. Bank transfer received: DR 1000 Operating Bank
  22,500,000 / CR 1050 22,500,000. Monthly recognition (×3 months): DR 2020 7,500,000 / CR 4020 B2B Institutional
  SaaS Revenue 7,500,000.
- **Model E2, Maple collects the parent levy directly and settles the school rebate:** collection: DR 1000 / 1010
  Cash 25,000,000; CR 2200 School Rebate Payable (entity_id = school_id) 2,500,000; CR 2020 Deferred B2B SaaS Revenue
  22,500,000. Rebate payout: DR 2200 2,500,000 / CR 1000 Operating Bank 2,500,000.

## 4. Month-end teacher pool settlement workflow

Run this closing job on the 1st of every month at 02:00 EAT after all prior-month recognition entries finish and the
accounting period is locked.

1. **Lock the accounting period:** set `accounting_periods.status = 'CLOSING'` for the prior month so no backdated
   entries mutate pool balances during calculation.
2. **Read hard caps from the ledger:** query the exact net credit balances of 2100 (P_async) and 2110 (P_live) for
   the closed period.
3. **Compute pro-rata teacher shares:**
   - Async pool (2100): each teacher's verified engagement weight w_i (e.g. unique paid-student watch minutes plus
     completed past-paper downloads, excluding B2B institutional traffic). Allocate floor(P_async × w_i / Σw).
   - Live pool (2110): each teacher's attendance-weighted score L_i (approved live sessions multiplied by verified
     unique B2C attendees). Allocate floor(P_live × L_i / ΣL).
   - Residual handling: leave any sub-shilling rounding remainder (typically less than UGX 50 across all teachers) in
     2100/2110 to roll forward into the next month's pool.
4. **Post the pool-to-wallet allocation entry:** DR 2100 Σ async allocations; DR 2110 Σ live allocations; CR 2120
   Teacher Payable (entity_id = teacher_i) async_i + live_i for each teacher.
5. **Disbursement and tax withholding check:** when finance approves payout batches from 2120 (which now holds async,
   live and 1-on-1 add-on earnings), post DR 2120 Teacher Payable and CR 1000 / 1010 Cash (plus a credit to a 2300
   Withholding Tax Payable account if local WHT applies to independent contractor payouts).

## 5. Engineering implementation and audit checklist

- **Database-level balance constraint:** a `DEFERRABLE INITIALLY DEFERRED` PostgreSQL trigger on `journal_lines`
  that raises an exception if SUM(debit) ≠ SUM(credit) on commit.
- **Daily gateway reconciliation job:** match 1010 (MoMo clearing) and 1020 (card clearing) against daily settlement
  CSV/API reports from the payment processor; auto-flag any un-cleared transaction older than 48 hours.
- **Automated margin guardrail alert:** a daily check that for `B2C_MARKETPLACE`, (5100 + 5110) / (4010 − 5010 −
  5020) equals 0.400 (within 0.001 rounding tolerance) and that `B2B_INSTITUTIONAL` has 0 linked rows in 2100/2110.
- **Refund reversal policy:** if a B2C Termly Pass is refunded mid-term, reverse only the unearned balance in 2010
  (DR 2010 / CR 1010) and write off the remaining unamortized fee in 1150 to 5010; never claw back settled prior-month
  teacher pools.
