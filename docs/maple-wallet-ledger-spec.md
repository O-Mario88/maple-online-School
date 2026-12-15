# Maple billing, Study Credits wallet and capped teacher payouts (Edwin, 10 Dec 2026)

Edwin's specification, received 10 December 2026, 13:58 UTC. It governs the integration of Maple's improved billing,
the hard-fenced closed-loop Study Credits wallet, direct-checkout tutoring, B2B institutional licensing and capped
teacher payouts into the Maple accounting ledger. **It supersedes any earlier general wallet or uncapped payout
design**, including `docs/maple-ledger-spec.md` where the two differ. It is built as phase 23 of
`docs/school-admin-accounting.md`.

## 1. Non-negotiable architecture and compliance invariants

Implement these six rules in both backend middleware and PostgreSQL constraints before accepting live customer funds.

1. **Strict closed-loop wallet fence (NPS Act protection).** Customer wallet balances (Study Credits) may only pay
   for Maple-principal services: `B2C_MONTHLY`, `B2C_TERMLY`, `MAPLE_BOOTCAMP`. Hard-block `payment_method =
   'WALLET'` at the API gateway for `TUTORING_1ON1` and any third-party teacher product. 1-on-1 tutoring goes
   strictly through direct payment service provider (PSP) checkout, so Maple keeps IFRS 15 agent accounting without
   third-party merchants accepting Maple's wallet.
2. **Wallet anti-abuse and velocity caps.** Hard database checks on every parent wallet:
   - maximum balance UGX 500,000 (one S5–S6 Termly Pass plus buffer);
   - maximum rolling 30-day top-up volume UGX 1,000,000;
   - prohibited: any P2P transfer between users, any cash withdrawal (except verified original-rail refunds after a
     7–14 day AML/chargeback hold), any interest.
   - UX default: Direct Web Checkout (Termly Pass and Monthly) is the primary checkout rail, to maximise
     unrestricted operating cash; the wallet is positioned as optional "Auto-Save / Renewal Credits".
3. **Stream isolation (zero B2B leakage).** Every journal entry is tagged with a `revenue_stream`:
   `B2C_MARKETPLACE`, `B2B_INSTITUTIONAL`, `ADDON_TUTORING`, `WALLET_TREASURY`. Only recognized net revenue from
   `B2C_MARKETPLACE` accrues to the teacher pools (2100/2110). `B2B_INSTITUTIONAL` (BYOS) posts 0 rows to the pools.
4. **Capped net-revenue teacher pools.** 25.0% async and 15.0% live, accrued strictly on net recognized revenue
   (gross recognized revenue minus actual or proportional payment or App Store fees). Month-end payouts distribute
   strictly from the closed ledger balances of 2100 and 2110, never exceeding them.
5. **1:1 segregated trust coverage.** A dedicated Segregated Wallet Bank/Collection Account (1005) whose cleared
   balance equals 2005 Customer Wallet Liability to the shilling after the daily T+1 treasury sweep. Embedded
   gateway fees are pre-funded from 1000 Operating Bank and reclaimed when the credits are spent.
6. **Immutable integer ledger.** UGX in whole shillings (BIGINT), USD in integer cents. Posted journal rows are never
   updated or deleted; corrections and refunds are reversing entries. Every entry has a unique `idempotency_key`.

## 2. Production chart of accounts

| Code | Account | Type | Currency | Role and control scope |
|---|---|---|---|---|
| 1000 | Operating Bank (UGX) | Asset | UGX | Unrestricted company funds, B2B wires, released wallet spend |
| 1005 | Segregated Wallet Bank | Asset | UGX | Restricted bank/MoMo account matching 2005 1:1 |
| 1010 | Mobile Money Clearing | Asset | UGX | In-transit MoMo/Airtel gateway settlements (stream-tagged) |
| 1020 | Web Card Clearing | Asset | UGX | In-transit card processor settlements (stream-tagged) |
| 1030 | Apple App Store Receivable | Asset | USD | Unsettled iOS IAP proceeds (gross minus 15.0% SBP fee) |
| 1040 | USD Domiciliary Bank | Asset | USD | Settled international App Store wires |
| 1050 | B2B Accounts Receivable | Asset | UGX | Open termly invoices issued to partner schools |
| 1150 | Prepaid Subscription Gateway Fees | Asset | UGX | Unamortized gateway fees on 3-month B2C Termly Passes |
| 1155 | Deferred Wallet Top-Up Fees | Asset | UGX | Gateway fees embedded in unspent parent wallet balances |
| 2005 | Customer Wallet Liability | Liability | UGX | Unspent parent Study Credits (entity_id = parent_id) |
| 2010 | Deferred B2C Revenue | Liability | UGX | Unearned portion of 3-month B2C Termly Passes |
| 2020 | Deferred B2B SaaS Revenue | Liability | UGX | Unearned portion of school termly licensing fees |
| 2100 | Teacher Async Pool Liability | Liability | UGX | Hard-capped 25.0% net B2C pool (videos and past papers) |
| 2110 | Teacher Live Pool Liability | Liability | UGX | Hard-capped 15.0% net B2C pool (attendance-gated live classes) |
| 2120 | Teacher Payable (sub-ledger) | Liability | UGX | Individual teacher wallets awaiting payout (entity_id = teacher_id) |
| 2130 | Tutoring Escrow Liability | Liability | UGX | Direct-checkout 1-on-1 tutoring funds held until lesson delivery |
| 2200 | School Rebate Payable | Liability | UGX | UGX 5,000/student/term admin rebate if Maple collects directly |
| 2300 | Withholding Tax Payable | Liability | UGX | Statutory WHT deducted from independent teacher payouts (if applicable) |
| 4010 | B2C Subscription Revenue | Revenue | UGX | Recognized gross B2C Monthly and Termly subscription revenue |
| 4020 | B2B Institutional SaaS Revenue | Revenue | UGX | Recognized school portal licensing revenue (0% teacher payout) |
| 4030 | Tutoring Commission Revenue | Revenue | UGX | Maple's 25.0% net agent commission on 1-on-1 tutoring |
| 4900 | Realized FX Gain / (Loss) | Revenue | UGX | Exchange rate variance on settling 1030 USD into 1040/1000 |
| 5010 | Payment Gateway Fees | Expense | UGX | Recognized MoMo (3.0%) and card (4.8%) fees on earned subscriptions |
| 5020 | App Store Commissions | Expense | UGX | Apple SBP (15.0%) or Standard (30.0%) commission |
| 5030 | Unrecovered Refund Gateway Loss | Expense | UGX | Deadweight gateway fee lost when refunding unspent wallet balances |
| 5100 | Teacher Async Content COGS | Expense | UGX | Monthly expense matching accruals to 2100 |
| 5110 | Teacher Live Class COGS | Expense | UGX | Monthly expense matching accruals to 2110 |

## 3. Event-driven journal posting matrix (eight flows)

All figures balance (total DR = total CR). Any 1-shilling rounding residual goes to platform retention.

### Flow 1: closed-loop wallet top-up and weighted-average fee tracking

Each parent's `wallet_accounts` row tracks `balance_ugx` (mirrors 2005) and `deferred_fee_ugx` (mirrors 1155).

- Top-up A, UGX 200,000 by 3.0% MoMo (fee 6,000): DR 1010 (WALLET_TREASURY) 194,000; DR 1155 6,000; CR 2005
  (parent) 200,000.
- Top-up B, UGX 120,000 by 4.8% card (fee 5,760): DR 1020 (WALLET_TREASURY) 114,240; DR 1155 5,760; CR 2005
  (parent) 120,000.
- Resulting wallet: balance 320,000, deferred fee 11,760 (weighted-average embedded fee 3.675%).
- T+1 treasury sweep (1:1 coverage): DR 1005 320,000; CR 1010 194,000; CR 1020 114,240; CR 1000 (fee coverage
  top-up) 11,760.

### Flow 2: wallet spend on a B2C Monthly subscription (partial mixed-rail spend)

`released_fee = round(spend_amount × deferred_fee_ugx / balance_ugx)`.

Example: UGX 125,000 from the mixed wallet above on an S3–S4 Monthly Plan; released fee 4,594, net 120,406.

- DR 2005 (parent) 125,000; CR 4010 125,000.
- DR 5010 4,594; CR 1155 4,594.
- Pools on 120,406: DR 5100 30,102 / CR 2100 30,102; DR 5110 18,061 / CR 2110 18,061.
- Daily sweep back: DR 1000 125,000; CR 1005 125,000 (recovers the 4,594 pre-funded fee plus 120,406 net cash;
  platform retains 72,243 gross profit).
- Wallet after: balance 195,000, deferred fee 7,166.
- From a 100% MoMo-funded wallet: released fee 3,750, net 121,250, async 30,313, live 18,188, platform gross profit
  72,749.

### Flow 3: wallet spend on a B2C 3-month Termly Pass (two-stage deferral)

Never recognize a Termly Pass up front or put three months of cash into month 1's pool.

Example: UGX 320,000 from a 3.0% MoMo-funded wallet (deferred fee 9,600) on an S3–S4 Termly Pass.

- Stage 1, purchase day: DR 2005 320,000 / CR 2010 320,000; DR 1150 9,600 / CR 1155 9,600; cash release DR 1000
  320,000 / CR 1005 320,000 (now unrestricted operating cash).
- Stage 2, monthly recognition (months 1–3):
  - Months 1 and 2 (gross 106,667, fee 3,200, net 103,467): DR 2010 / CR 4010 106,667; DR 5010 / CR 1150 3,200;
    DR 5100 / CR 2100 25,867; DR 5110 / CR 2110 15,520 (platform retains 62,080).
  - Month 3 absorbs the 1-shilling residual (gross 106,666, fee 3,200, net 103,466): DR 2010 / CR 4010 106,666;
    DR 5010 / CR 1150 3,200; DR 5100 / CR 2100 25,867; DR 5110 / CR 2110 15,520 (platform retains 62,079).

### Flow 4: direct web checkout (preferred default, zero segregated float)

Bypasses 1005, 1155 and 2005; cash lands in 1000.

- Direct Monthly (S3–S4 UGX 125,000 by 3.0% MoMo): DR 1010 121,250; DR 5010 3,750; CR 4010 125,000. Pools on
  121,250: async 30,313 (5100/2100), live 18,188 (5110/2110).
- Direct Termly Pass (S3–S4 UGX 320,000 by 3.0% MoMo): day 0 DR 1010 310,400; DR 1150 9,600; CR 2010 320,000.
  Then Flow 3 stage 2 for months 1–3.

### Flow 5: Apple IAP gross-up (iOS fallback, USD settlement)

S3–S4 gross-up price UGX 147,059 at the 15.0% SBP fee (fee 22,059, net 125,000), booked at the daily Bank of Uganda
spot rate from the verified App Store Server Notification V2:

- DR 1030 (USD) 125,000 (exact USD cents and FX rate in metadata); DR 5020 22,059; CR 4010 147,059.
- Pools on 125,000: DR 5100 / CR 2100 31,250; DR 5110 / CR 2110 18,750 (platform retains 75,000).
- USD wire settlement: DR 1040 (settlement spot rate); CR 1030 (original booking rate); FX difference to 4900.

### Flow 6: direct-checkout 1-on-1 tutoring (wallet blocked; IFRS 15 agent plus escrow)

Example: UGX 40,000 exam-prep session by 3.0% MoMo (fee 1,200, net 38,800; teacher 75.0% = 29,100; Maple 25.0% =
9,700).

- On payment succeeded: DR 1010 (ADDON_TUTORING) 38,800 (gross 40,000 and fee 1,200 in psp_metadata for gateway
  reconciliation); CR 2130 (session) 38,800.
- On delivery: DR 2130 38,800; CR 2120 (teacher) 29,100; CR 4030 9,700.
- On pre-delivery cancellation refund: reverse 2130 back to the parent's original payment rail; any non-refundable
  gateway fee goes to 5030 (if full refund), or is deducted per the terms and conditions.

### Flow 7: unspent wallet refund (original rail only, anti-abuse policy)

Example: UGX 100,000 unspent, funded by 3.0% MoMo (proportional deferred fee 3,000). Only after the AML cooling check
and original-rail verification.

- Option A, full refund (Maple absorbs the cost): DR 2005 100,000 / CR 1005 100,000; DR 5030 3,000 / CR 1155 3,000.
- Option B, net refund (only if Ugandan legal counsel approves passing the actual gateway fee through in the terms):
  DR 2005 100,000; CR 1005 97,000; CR 1155 3,000. Recover the pre-funded fee: DR 1000 3,000 / CR 1005 3,000.

### Flow 8: B2B institutional termly levy (BYOS, zero teacher pool accrual)

Example: Growth-tier school, 500 students; parent termly levy UGX 50,000 (25,000,000); school admin rebate UGX 5,000
(2,500,000); Maple net UGX 45,000 per student per term (22,500,000).

- 8A, school collects and remits net by bank wire (preferred): invoice DR 1050 / CR 2020 22,500,000; wire DR 1000 /
  CR 1050 22,500,000; monthly recognition (×3) DR 2020 / CR 4020 7,500,000.
- 8B, Maple collects directly and rebates the school: DR 1000/1010 25,000,000; CR 2200 (school) 2,500,000; CR 2020
  22,500,000. Rebate wire: DR 2200 / CR 1000 2,500,000.

## 4. Automated daily treasury sweep and reconciliation controls

Every day at 06:00 EAT, after T+1 bank and MoMo settlement ingestion. Any non-zero variance raises a P1 finance ops
alert and **freezes outbound automated disbursements** until resolved.

1. **Daily segregated bank sweep.** `net_sweep_ugx` = GL credit balance of 2005 − GL debit balance of 1005 − GL debit
   balance of 1010 and 1020 on `WALLET_TREASURY` entries. Positive: transfer 1000 → 1005; negative: release 1005 →
   1000.
2. **1:1 trust and sub-ledger integrity.** After settlement posting and the sweep: GL(1005) = GL(2005);
   SUM(wallet_accounts.balance_ugx) = GL(2005) and SUM(wallet_accounts.deferred_fee_ugx) = GL(1155); no uncleared
   item in 1010 or 1020 older than 48 hours.
3. **B2C margin cap and B2B isolation.** Nightly: for the current month's B2C_MARKETPLACE activity, (Δ5100 + Δ5110) /
   (Δ4010 − Δ5010 (B2C) − Δ5020) within 0.399–0.401; and zero lines on 2100 or 2110 in B2B_INSTITUTIONAL entries.
4. **Refund abuse monitor.** Flag any parent with more than one refund request in a rolling 30 days, or when 5030
   exceeds 0.5% of the month's gross wallet top-ups.

## 5. Month-end close and teacher payout runbook

On the 1st of each month at 02:00 EAT, in strict sequence:

1. Run the deferred revenue recognition for 2010 (B2C Termly Passes) and 2020 (B2B schools), with their 1150 prepaid
   fees and 2100/2110 pool accruals.
2. Lock the accounting period: the prior month goes to `CLOSING`, so late webhooks post into the new open period and
   cannot change the closing pool caps.
3. Read the exact hard caps from the ledger: P_async = closing credit balance of 2100, P_live = of 2110.
4. Distribute pro-rata to the teacher sub-ledger (2120): async share floor(P_async × w_i / Σw) by verified B2C
   engagement weight (excluding B2B institutional views); live share floor(P_live × L_i / ΣL) by verified B2C
   attendance-weighted live score. Reject the batch if either sum exceeds its pool. Sub-shilling remainders roll
   forward in 2100/2110. Entry: DR 2100 Σasync, DR 2110 Σlive; CR 2120 per teacher.
5. Approve and disburse the payout batch (pool shares plus 1-on-1 tutoring earnings): DR 2120 gross; CR 2300 WHT (if
   applicable under Ugandan tax rules); CR 1000/1010 net disbursed.
6. Close the period: `CLOSED` once controls 1–3 pass and the bank statements reconcile.

## 6. Database and backend enforcement

- **Double-entry commit trigger:** a `DEFERRABLE INITIALLY DEFERRED` trigger on journal_lines checks that debits
  equal credits for every entry on commit and aborts on any mismatch.
- **Wallet table constraints:** `balance_ugx >= 0 AND balance_ugx <= 500000`; `deferred_fee_ugx >= 0 AND
  deferred_fee_ugx <= balance_ugx`.
- **Closed-loop checkout guard (Go service layer):** before any wallet debit (`SELECT ... FOR UPDATE` on
  wallet_accounts), an allowlist of `B2C_MONTHLY`, `B2C_TERMLY`, `MAPLE_BOOTCAMP`; anything else, including
  `TUTORING_1ON1`, is refused with `ErrClosedLoopWalletViolation` before the ledger or wallet is touched.
- **Atomic ledger and entitlement writes:** the wallet debit, the proportional 1155 fee release, the journal posting
  and the subscription entitlement are one PostgreSQL transaction keyed by `idempotency_key`, so a crashed worker can
  never grant free access or double-charge a parent.
