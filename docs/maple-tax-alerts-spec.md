# Tax compliance alerts (Edwin's spec, 12 Dec 2026)

A tax alert engine that can't be dismissed. It starts 30 days before every statutory deadline and repeats daily until
the tax is paid in the general ledger and the URA or NSSF return is verified as filed. It serves Maple's own books
and, scoped to each school, the school payroll and tax suite (`docs/school-payroll-tax-spec.md`). Build plan:
phase 28 in `docs/school-admin-accounting.md`.

Maple's year (Edwin, 12 Dec 2026): July to June. The first provisional corporate tax return and 50% payment fall on
31 December (month 6), the second 50% on 30 June (month 12), and the final return on 31 December after the year ends.

## 1. Invariants

- **Roles, not people.** Every obligation belongs to a role (ACCOUNTANT, TAX_OFFICER, FINANCE_MANAGER, CFO, and CEO
  for overdue items). Alerts go to every active holder of the role and their backup delegate, so leave or offboarding
  never silences one.
- **No dismiss or snooze.** Daily alerts stop only when the obligation's status becomes COMPLETED_VERIFIED.
- **Paid and filed, both.** COMPLETED_VERIFIED needs all four: the return's filing reference and PDF receipt; a posted
  payment entry with its URA PRN or NSSF receipt clearing the period's liability (2300, 2305, 2310, PAYE, NSSF or
  VAT) against 1008 (or 1000) with nothing left unpaid, or a nil return when the liability is UGX 0; the filed amount
  equal to the ledger's liability; and a second user, not the one who submitted the proof, verifying it.
- **Weekends and public holidays.** A deadline on a weekend or Ugandan public holiday counts down to the business day
  before it.

## 2. Schedule (made 90 days ahead)

| Obligation | Due | Alerts from | Role | Accounts cleared |
| --- | --- | --- | --- | --- |
| Monthly teacher WHT (6% resident, 15% non-resident) | 15th of the next month | 30 days before | ACCOUNTANT | 2300, 2305 |
| Monthly PAYE and NSSF (5% + 10%) | 15th of the next month | 30 days before | ACCOUNTANT | PAYE and NSSF payable |
| Monthly VAT (when registered) | 15th of the next month | 30 days before | ACCOUNTANT | VAT clearing |
| First provisional CIT (50%, month 6) | 31 December | 1 December | ACCOUNTANT + FINANCE_MANAGER | 2310 |
| Second provisional CIT and month 11 revision (month 12) | 30 June | 31 May | FINANCE_MANAGER + CFO | 2310 |
| Final annual CIT return and audited accounts | 31 December after the year | 1 December | FINANCE_MANAGER + CFO | 2310, net of the provisional payments |

For monthly taxes, alerts from T-30 to T-15 fall inside the month being taxed, so they show the month-to-date
liability against the 1008 balance and any teachers missing TINs before the month closes.

## 3. Daily escalation (07:30 EAT every day while unverified)

| Window | Level | Recipients | Channels | Action |
| --- | --- | --- | --- | --- |
| T-30 to T-15 | INFO_PREP | ACCOUNTANT, TAX_OFFICER | In-app banner, email | Accrued liability, missing TINs and receipts, 1008 funding gap |
| T-14 to T-6 | ACTION_DUE | ACCOUNTANT, FINANCE_MANAGER | In-app, email, Slack/WhatsApp | Attaches the draft URA WHT CSV or tax bridge; shows what is unfiled or unpaid |
| T-5 to T-1 | URGENT_ESCALATION | + CFO | In-app, email, SMS/WhatsApp | Exact 1008 shortfall; locks discretionary payouts when the reserve is short |
| T-0 and overdue | P1_CRITICAL | + CEO | All channels at 07:30 and 16:00 | A P1 blocker in `audit_exceptions`, freezing teacher and vendor disbursements until cleared |

## 4. Schema (keys adapted to the codebase's bigint ids)

- `compliance_role_members` (role, user, email, phone, backup, active).
- `tax_obligations` (type WHT_MONTHLY, PAYE_MONTHLY, NSSF_MONTHLY, VAT_MONTHLY, CIT_PROVISIONAL_M6,
  CIT_PROVISIONAL_M12 or CIT_FINAL_ANNUAL; period label; statutory and effective due dates; alert start = effective
  due − 30 days; role; ledger liability; filed amount; nil return; filing reference, receipt and time; PRN; payment
  entry; amount paid and when; completed_by; verified_by and when; status PENDING, RETURN_FILED_UNPAID, PAID_UNFILED,
  AWAITING_VERIFICATION or COMPLETED_VERIFIED; unique per type and period). A database check refuses
  COMPLETED_VERIFIED unless the return is filed with its receipt, the filed amount equals the liability, the payment
  (PRN, entry, amount equal to the liability, time) is there or it is a nil return on a zero liability, and
  verified_by differs from completed_by.
- `tax_alert_logs` (obligation, date, slot MORNING_0730 or AFTERNOON_1600, level, days remaining, reserve gap,
  recipients, channels, time), unique per obligation, date and slot, so a retried run never sends twice. Written
  once, never changed.

## 5. Daily worker

At 07:30 (and 16:00 for due or overdue items): refresh each open obligation's liability from the ledger; list the
unverified obligations inside their window, overdue included; read 1008 and compute the gap against what is due and
unpaid; for each, pick the level, roles and channels from the days left, raise the P1 blocker on day 0 or after, log
the alert once for the slot, and send it.

## 6. Interface and audit trail

- A red countdown banner, which can't be closed, in the finance portal for every open obligation inside T-30, with
  two pills: Return Filed, and Tax Paid & Reconciled.
- The obligation's checklist: the ledger balance to remit, the draft URA CSV or tax bridge PDF, the filing reference
  and PDF upload, the PRN and the 1008 payment entry, and Verify & Close, disabled for the user who submitted the
  proof.
- The full alert log goes into the Tier 3 annual audit pack as evidence of compliance governance.
