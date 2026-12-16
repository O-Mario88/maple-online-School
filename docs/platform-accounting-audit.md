# Platform accounting audit (Auto Accountant phase 13)

Edwin's Maple Auto Accountant specification (`docs/auto-accountant-spec.md`, sections 2, 18–21 and 31–35) asks for
an audit of Maple's own money before Maple's corporate books are built. This is that audit, made on 10 Dec 2026
against the code on `claude/project-thread-dip25y` at 53bad2d2. The school side is audited in
`docs/school-admin-accounting.md`, section 2.

Each finding names the code, says what the spec asks, and says what is planned. P4 has been fixed and P10 decided and partly fixed; the rest are planned.

## 1. What exists

| Area | Code | Tables | What it does |
|---|---|---|---|
| Maple's books (Command › Finance) | `internal/books` (about 6,800 lines, 12 test files) | `maple_invoices`, `maple_invoice_lines`, `maple_invoice_payments`, `maple_invoice_credits`, `maple_payments`, `maple_payment_refunds`, `maple_link_payments`, `maple_expenses`, `maple_recurring_expenses`, `maple_expense_budgets`, `maple_cost_centres`, `maple_contracts`, `maple_customers`, `maple_price_list`, `maple_fx_rates`, `maple_brought_forward` | Invoices to schools and customers, payments and refunds, payment links, expenses with budgets and cost centres, contracts with discounts and commissions |
| Maple payroll | `internal/books/payroll*.go`, `payslip.go` | `maple_staff`, `maple_payroll_runs`, `maple_payroll_lines`, `maple_payroll_approvals`, `maple_salary_changes`, `maple_payroll_access`, `maple_statutory_payments`, `maple_payroll_calendar` | Monthly runs with two approvers, salary changes, payslips, PAYE, NSSF and withholding tax, statutory payments recorded |
| Subscriptions | `internal/access`, `internal/books/subscriptions*.go` | `access_plans`, `access_subscriptions`, `access_subscription_events` | Plans per learner, teacher and school, priced in the `access_plans` table (not hardcoded); subscription payments |
| Teacher earnings | `internal/teacherearnings` | `teacher_earning_records`, `teacher_payout_methods`, `teacher_payout_requests`, `wallet_entries` | Earnings from BYOS classes, marketplace classes and resource sales; teacher self-service withdrawals |
| Teacher payables register | `internal/books/teacherpayable*.go` | `teacher_payable_accounts`, `teacher_payable_entries` | Maple Command's register of what each teacher is owed, with reserve, dispute and hold, and a debit and credit account on each entry |
| Payout approvals | `internal/books/payout*.go` | `command_payout_requests`, `command_payout_approvals`, `command_payout_transfers`, `command_payout_disputes`, `teacher_payout_batches` | Approvals (two admins at or above UGX 2,000,000), scheduled transfers with retries, disputes |
| Learner wallet | migration 00015 | `wallet_entries` | Top-ups, bookings, refunds for tutoring and bootcamps |

## 2. Findings

| # | Finding | Spec | Severity | Plan |
|---|---|---|---|---|
| P1 | Maple has no general ledger. Its books are separate records (invoices, payments, expenses, payroll, payables) with no chart of accounts, no journals and no trial balance, so Maple can't produce an income statement or balance sheet from posted entries | 3.1, 4, 5.2, 26 | High | Phase 23: a Maple accounting entity on the same engine as the schools' books, with the platform chart of accounts, and each existing record posting through it |
| P2 | No deferred revenue. A subscription payment is not split into deferred revenue and revenue earned over the service period, so an annual payment would count in full on the day it is paid | 18 | High | Phase 23: a revenue recognition schedule per subscription payment, earned monthly |
| P3 | The UGX 500 rule isn't built: there is no compensation per unique learner per recorded lesson per month, and no live-class pay from verified attendance. Earnings exist only for BYOS classes, marketplace classes and resource sales | 19.1–19.2 | High | Phase 23: earning events keyed on learner, lesson and month, so repeats, devices and retries can't pay twice |
| P4 | A teacher's withdrawal is marked `completed` the moment it is requested. No payment provider is called, no idempotency key stops a double request, and the destination is free text rather than a verified payout method | 21, 34 | Critical | **Fixed** (migration 00139): a withdrawal is now a request to one of the teacher's own saved payout methods; it waits in Maple Command's payout approvals (two admins when the method was saved in the last 72 hours or the amount is UGX 2,000,000 or more), is set aside so it can't be withdrawn twice, and reads as paid, with its wallet entry, only when the Command payout is disbursed. Rejected requests free the money. Still open for phase 23: provider confirmation before "settled" and payout-method verification by the provider |
| P5 | Two payout tracks exist side by side: teacher self-service (`teacher_payout_requests`) and Command approvals (`command_payout_requests`). Both reduce what a teacher is owed | 21 | High | Phase 23: one payout path with the spec's statuses (requested, under review, authorized, submitted, processing, settled, failed, reversed, requires investigation) |
| P6 | Platform money records can be changed or deleted: no immutability triggers on `maple_*`, `teacher_payable_entries`, `teacher_payout_requests` or `wallet_entries`, and several cascade-delete with their user or invoice | 4.3, 35 | High | Phase 23: the same `fin_immutable` protection the school ledger has; history kept when a user is removed |
| P7 | Payroll rates are hardcoded in `payslip.go` (PAYE bands, NSSF 5% and 10%, withholding 6%, benefits 8%) and calculated in floating point | 13, 22, 23 | High | Phases 18 and 25: effective-dated tax rules in the database with their source and approval, and whole-shilling integer arithmetic |
| P8 | Only platform admins read Maple's books, and every admin does. The spec wants separate corporate finance roles (CFO, Financial Controller, Platform Accountant, Treasury Officer, Internal Auditor, Executive Viewer) and no automatic access for admins | 28 | High | Phase 23, with the institutional roles programme |
| P9 | No marketplace accounting. Contract commissions exist (3% standard, 4% service, as constants), but gross marketplace value, Maple's revenue, teacher settlement and processor fees aren't kept apart, and there is no principal-or-agent rule per arrangement | 20 | High | Phase 23: posting rules per arrangement; BYOS at 0% commission |
| P10 | The learner wallet holds customers' money (top-ups) | 20 (regulatory review before stored value) | High | **Decided and partly fixed** (Edwin, 10 Dec 2026; migration 00140): tutoring (Homework Rescue and tutors parents book) is paid directly by mobile money or card when booked, never from the wallet. A booking waits as `awaiting_payment` until the provider's signed confirmation; a refused payment leaves it `payment_failed` to pay again; a declined session is refunded to the number that paid. There is no top-up, so no new money enters the wallet. The wallet stays a closed-loop prepaid balance, a liability, for Maple's own services and refund credits only, with no transfers or cash-out. Still open for phase 23: book that liability and Maple's agent position on tutoring (commission as revenue, the rest a teacher payable) in Maple's ledger, hold balances in a segregated account reconciled daily, and confirm the Bank of Uganda / National Payment Systems Act position with a lawyer before any top-up is offered. Bootcamps still spend existing wallet balances |
| P11 | `maple_brought_forward` adds stored figures to what the records hold on several Command pages | 37 | Medium | Kept as the evidence of figures from before the records (the owner's design-data rule), but posted as opening balances through the engine, so statements come from journals |
| P12 | No financial audit trail on the platform side like the school side's `fin_audit` | 35 | High | Phase 23: Maple's books write to the same audit trail |

## 3. What is sound and will be reused

- Subscription prices live in `access_plans`, not in code.
- Payroll already has two approvers, a variance flag above 10% and a named approver for rises above 20%.
- Command payouts already have dual approval at or above UGX 2,000,000, scheduled transfers and capped retries.
- The teacher payables register already records a debit and credit account for every entry, so it maps onto journals.
- Expenses have dual approval above UGX 10,000,000, budgets and cost centres.
- Every amount is held in whole shillings as `bigint` in the database; only the payroll calculation uses floats.

## 4. Order of work

Phase 14 (the golden dataset through the school books) runs first because it checks the engine Maple's books will
also use. Then phases 15–22 finish the school books, and phase 23 builds Maple's entity on the same engine, fixing P1
to P12. P4, the most urgent, was fixed first.
