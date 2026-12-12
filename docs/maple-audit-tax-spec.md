# Maple's three-tier audit and teacher withholding tax (Edwin's spec, 12 Dec 2026)

Edwin's instruction of 12 Dec 2026 extends Maple's corporate ledger (`docs/maple-ledger-spec.md`, phases 23a–23j)
with an automated three-tier audit and a withholding tax (WHT) module for teachers that complies with the Uganda
Revenue Authority (URA). This file keeps his figures and rules; the build plan is phase 27 in
`docs/school-admin-accounting.md`. Rates and filing dates are effective-dated policy rows, never constants.

## Edwin's answers (12 Dec 2026)

- Resident WHT is 6% of every payout, with no UGX 1,000,000 threshold (that threshold is URA's rule for goods and
  services, not professional fees); kept as a dated policy so the tax adviser can change it.
- Maple's year runs July to June: the first provisional return and 50% of the corporate tax on 31 December, the second
  50% on 30 June, and the final return on 31 December after the year.
- The 5-year archive is built against a local write-once store; the production provider is chosen at deployment.

## 1. Governance boundaries (before any automated tax or audit workflow)

1. **Statutory audit boundary.** The system produces internal continuous audit reports, provisional tax audit packs
   and ISA 230-ready external audit working papers. It never writes or signs the statutory Auditor's Report: an
   independent ICPAU-licensed firm issues that opinion (Companies Act, ICPAU rules).
2. **Hash-chained ledger.** Every posted `journal_entries` row carries
   `entry_hash = sha256(prev_hash || entry_id || posted_at || total_debit_ugx || canonical_lines_json)`. A later change
   to the database breaks the chain and raises a P1 blocker at once.
3. **Maker-checker.** No user both creates and approves a manual journal, a WHT rate override, a refund or a teacher
   payout batch; `approved_by <> created_by` is a database constraint.
4. **Payer WHT liability guard.** A payer who fails to withhold where the law requires becomes liable for the tax plus
   penalties and interest (Income Tax Act). No teacher disbursement without a verified `teacher_tax_profiles` row.
5. **Five-year archive.** Each closed annual audit bundle and WHT certificate archive is locked in encrypted
   write-once (WORM) storage for at least 5 years after the tax period (Tax Procedures Code Act).

## 2. Accounts added

| Code | Name | Type | Purpose |
| --- | --- | --- | --- |
| 1008 | Tax Reserve Bank Sub-Account | Asset | Ring-fenced UGX account funded monthly for URA corporate tax and WHT |
| 1610 | Video Library Intangible Asset | Asset | Capitalised work-for-hire lesson buyouts, amortised over 36 months (Sec. 31) |
| 1615 | Accum. Amortization — Video Library | Contra-asset | Monthly straight-line amortisation |
| 2300 | WHT Payable — Resident (6%) | Liability | Creditable WHT from resident teachers, tutors and agencies |
| 2305 | WHT Payable — Non-Resident (15%) | Liability | Final WHT (or treaty rate) from diaspora and foreign teachers |
| 2310 | Current Corporate Income Tax Payable | Liability | Monthly accrued CIT, settled by the month 6, month 12 and final returns |
| 2320 | Deferred Tax Liability / (Asset) | Liability | IAS 12 timing differences |
| 6100 | Current Income Tax Expense | Expense | Monthly YTD CIT provision at 30% of chargeable income |
| 6110 | Deferred Income Tax Expense / (Benefit) | Expense | Period movement in 2320 |

## 3. Three-tier audit engine

### Tier 1: continuous audit (daily 06:00 EAT, and before every close)

Runs after the T+1 bank and Mobile Money settlements. Results go to `audit_runs` and `audit_exceptions`. Any open P1
blocker freezes teacher payouts and blocks month-end close until it is resolved with a logged note.

| Domain | Test | Severity |
| --- | --- | --- |
| Ledger maths and chain | Debits equal credits per entry and over the trial balance; no broken hash links; no entry in a closed period | P1 |
| Segregated trust | 1005 equals 2005; the wallets' deferred fees equal 1155 | P1 |
| Closed loop and BYOS fence | No wallet debit linked to 1-on-1 tutoring or live classes; no B2B (BYOS) record linked to 2120 | P1 |
| Three-way revenue sync | Active paid subscriptions and delivered live classes agree with 4010, 2010, 4030 and 2130; no unbilled entitlements | P1 |
| Gateway ageing | Nothing in 1010 or 1020 older than 48 hours; no settled Apple wire without its 4900 FX entry | P2 |
| WHT and TIN hygiene | No disbursement without a WHT ledger row; no resident payout without a 10-digit TIN; no 2300/2305 balance overdue past the 15th | P1 |
| Fraud and anomalies | Duplicate payouts to one payee within 7 days; manual journals outside business hours; expense lines over twice their 3-month average; vouchers without receipts | P2 |

### Tier 2: provisional audit (month 6 day 15, month 11 day 10)

Corporate income tax is paid in two provisional instalments: 50% by the end of month 6 and 50% by the end of
month 12. An amended estimate must reach at least 90% of the final tax, or the shortfall attracts a 20% penal tax.

- Interim hard cut: all Tier 1 tests, full bank reconciliation of 1000, 1005, 1008 and 1040, the deferred revenue
  roll-forward (2010, 2020) and the 2130 tutoring escrow cut-off.
- YTD book-to-tax bridge on actuals plus the forecast for the rest of the year: start from IFRS profit before tax;
  add back book depreciation, video-library amortisation (1615), non-deductible expenses (entertainment, penalties,
  unverified vouchers), unrealised FX losses and general bad-debt provisions; deduct Sec. 27 wear and tear prorated
  (class 1 computers 40% reducing balance, class 2 30%, class 3 20%) and Sec. 31 intangible amortisation (video library
  cost over its useful life in whole years); tax the projected full-year chargeable income at 30% (0% only when
  `is_tax_exempt_holiday` is set with URA's written confirmation uploaded).
- Month 11 accuracy shield, worked example: month 6 estimate UGX 700,000,000, first instalment UGX 350,000,000;
  month 11 projection UGX 953,334,713; 90% floor UGX 858,001,242; leaving the estimate unrevised falls UGX 158,001,242
  short, a 20% penal tax of UGX 31,600,248. The engine raises `P1_TAX_REVISION_REQUIRED`, computes the revised second
  instalment (UGX 953,334,713 − 350,000,000 = UGX 603,334,713) and checks that 1008 holds enough before month 12 closes.
- Output: a timestamped PDF/ZIP dossier (interim trial balance, YTD bridge, WHT credit offset schedule, provisional
  return draft) for the CFO and tax agent to sign off.

### Tier 3: final audit (month 12 close; 30 June or an approved 31 December year-end)

- Year-end adjustments, maker-checker approved: final revenue recognition slices (2010, 2020), final amortisation
  (1615), accruals, payroll and NSSF cut-off, year-end USD revaluation of 1030 and 1040 (unrealised FX tagged as a
  timing difference); IAS 12 deferred tax (2320, 6110) on the differences between IFRS carrying values and tax
  written-down values (`tax_asset_pools`).
- One-click ISA 230 pack: A, internal control and hash-chain attestation (every nightly run, resolved exceptions,
  maker-checker log, chain proof); B, draft IFRS statements (trial balance; profit or loss separating Principal
  Library subscription revenue from the agent's 20% live and tutoring commission; balance sheet; cash flow; equity);
  C, lead schedules and sub-ledgers as CSV/XLSX (general ledger, deferred revenue roll-forward, daily wallet 1:1 log,
  fixed asset and video library register, 2120 and WHT reconciliation against the 12 monthly URA returns, 2310
  reconciliation crediting the provisional payments); D, evidence vault (bank statements, provider settlement reports,
  URA PRNs and receipts, work-for-hire buyout contracts).
- External auditor: a read-only `EXTERNAL_AUDITOR` role for the ICPAU firm. After the signed report is uploaded and
  agreed `AUDIT_ADJUSTMENT` entries are posted, the year becomes `AUDITED_LOCKED` and the 5-year archive is sealed.

## 4. Teacher and tutor withholding tax

### 4.1 Classification, verified before any payout from 2120

| Category | Rule | Rate | Nature | Evidence |
| --- | --- | --- | --- | --- |
| Salaried staff teacher | Employment income: PAYE and NSSF, not WHT | PAYE | Payroll | Contract, TIN, NSSF number; outside the 2120 contractor flow |
| Resident independent teacher or tutor | Professional fees (Sec. 118A) or designated-agent services (Sec. 119) | 6% | Creditable | 10-digit URA TIN and National ID or company registration |
| Resident VAT-registered tutoring agency | 6% on the VAT-exclusive base (gross × 100/118) | 6% of base | Creditable | TIN, VAT registration, EFRIS e-invoice (from 1 July 2026) |
| Resident exempt entity or teacher | On URA's current WHT exemption list | 0% | Exempt | URA exemption certificate and its expiry date |
| Non-resident or diaspora teacher | Foreign professional or teaching fees (Sec. 85) | 15% or a lower treaty rate | Final | Passport or foreign tax ID; a treaty rate needs a tax residency certificate and a beneficial-ownership declaration |

For work-for-hire video buyouts and Maple-contracted courses Maple is the payer and withholds. For the 80/20 agent
live classes and 1-on-1 tutoring, Ugandan tax counsel must confirm in writing whether URA treats Maple as the payer on
disbursement; until then the system withholds by default, behind a configuration flag.

### 4.2 Journals at disbursement

- A, resident teacher, UGX 1,500,000 in 2120: Dr 2120 1,500,000; Cr 2300 90,000; Cr 1000/1010 1,410,000.
- B, VAT-registered agency, UGX 2,360,000 VAT-inclusive (VAT 360,000, base 2,000,000): Dr 2120 2,360,000; Cr 2300
  120,000; Cr 1000 2,240,000. Never 6% of the VAT-inclusive amount, which overstates WHT by UGX 21,600.
- C, non-resident teacher, UGX 1,500,000: Dr 2120 1,500,000; Cr 2305 225,000; Cr 1040/1000 1,275,000.
- D, work-for-hire buyout, 10 lessons × UGX 150,000: Dr 1610 1,500,000; Cr 2300 90,000; Cr 1000 1,410,000.

### 4.3 Monthly filing, remittance and teacher credits

Benchmark at 7,000 learners: UGX 119,504,000 a month in live and tutoring payouts; 90% resident (UGX 107,553,600 at
6% = 6,453,216) and 10% non-resident (UGX 11,950,400 at 15% = 1,792,560); UGX 8,245,776 remitted to URA and
UGX 111,258,224 paid to teachers each month.

1. 1st of the month: lock the prior month's `wht_ledgers` rows; their total must equal the period's credits to 2300
   and 2305.
2. By the 5th: export the URA portal WHT schedule CSV (payee TIN, name, residency, nature of payment
   PROFESSIONAL_FEES or NON_RESIDENT_SERVICES, payment date, VAT-exclusive base, rate, amount).
3. By the 15th: file on the URA portal, generate the PRN and pay from 1008: Dr 2300, Dr 2305, Cr 1008.
4. When the PRN payment clears, each teacher's monthly statement carries the URA receipt reference, so resident
   teachers can claim the 6% credit on their own returns.

## 5. Schema and enforcement (adapted to the codebase)

Edwin's blueprint uses UUID keys; Maple's users and journal entries use bigint identities, so the tables keep his
columns and checks with bigint keys. The tables: `teacher_tax_profiles` (classification RESIDENT_INDIVIDUAL,
RESIDENT_COMPANY, NON_RESIDENT or URA_WHT_EXEMPT; TIN, required and 10 digits unless non-resident; VAT registration;
rate 0, 600, 1000 or 1500 basis points; treaty country; exemption expiry; who verified it and when), `wht_ledgers`
(one row per disbursement, base = gross − VAT, net = gross − WHT, the PRN and remittance time), `audit_runs` (tier
AUTO_DAILY, PROVISIONAL_M6, PROVISIONAL_M11 or FINAL_ANNUAL; status; the chain head hash; the pack's location and
hash) and `audit_exceptions` (rule, severity, variance, details, who resolved it, when and why).

Before any disbursement the payout service refuses when an unresolved P1 blocker exists, when the teacher has no
verified tax profile, when an exemption has expired, or when the approver is the batch's creator.
