# Schools' payroll (net only), PAYE, NSSF and income tax audit (Edwin's spec, 12 Dec 2026)

Many private schools in Uganda pay staff gross cash out of fee collections and treat statutory deductions as an
afterthought. Inside Maple's school portal, partner schools compute taxes automatically, pay staff only their net pay,
ring-fence the statutory money on payday and stay audit-ready. This details phase 18 of the plan; the build plan is
phase 29 in `docs/school-admin-accounting.md`. Tax deadline alerts reuse `docs/maple-tax-alerts-spec.md`, scoped to
the school.

## 1. Each school is its own taxpayer

Every school's books are isolated (the spec asks for PostgreSQL row-level security on `tenant_id`). Maple's own books
never mix with a school's payroll or taxes; the school is the employer and taxpayer under its own URA TIN and NSSF
employer code. Payroll and tax modules stay off until the school completes `institution_tax_profiles`:

| Legal form | Income tax (ITA Cap. 338) | PAYE and NSSF | VAT |
| --- | --- | --- | --- |
| Private school, company | 30% corporate tax: provisional month 6 and month 12, then the final return | Always, by the 15th of the next month | Core tuition exempt; other commercial income tagged separately |
| Private school, sole proprietor | Individual graduated tax, or presumptive tax on turnover of UGX 10M–150M | Always | Core tuition exempt |
| Church, NGO or public-character school | 0% only with a valid URA Sec. 2(bb)/21 exemption ruling (certificate and expiry checked) | Always: an income tax exemption never exempts PAYE or NSSF | Core tuition exempt |

## 2. Payroll rules (effective-dated, never hardcoded)

Bands live in an effective-dated table so each July's Finance Act changes data, not code. Edwin's seed for FY 2026/27
(from 1 July 2026, Income Tax (Amendment) Act 2026; to be checked against the enacted text before it is relied on):

- Resident monthly PAYE: UGX 0–335,000 nil; 335,001–410,000 20% of the excess over 335,000; 410,001–485,000 UGX 15,000
  + 25% of the excess over 410,000; 485,001–10,000,000 UGX 33,750 + 30% of the excess over 485,000; above 10,000,000 a
  further 10% on the excess over 10,000,000. Non-resident staff use the non-resident schedule from 10% at UGX 0.
- NSSF 15%, no cap: employee 5% of gross (deducted; does not reduce chargeable income); employer 10% of gross (on top,
  not employee income). Late remittance costs 5% a month; an unregistered employee UGX 500,000; deducting the 5% and
  not remitting it is a crime punishable by up to 5 years.
- Chargeable pay includes basic salary and cash housing, transport, marking and responsibility allowances; it excludes
  equal-terms staff meals and verified official duty reimbursements.
- Local Service Tax: the year's assessment in four equal instalments July–October, or one chosen month, deducted
  before PAYE. Worked case: a UGX 1,500,000 bursar in an LST month (UGX 25,000) pays PAYE on 1,475,000 (330,750, not
  338,250) and takes home 1,069,250 after UGX 75,000 employee NSSF.

### Net-only disbursement

- After maker-checker approval (approver ≠ preparer) the run locks and the bank EFT or Mobile Money bulk file carries
  only each line's net pay. A bursar can't edit amounts or pay gross.
- In the same payday transaction, PAYE + employee NSSF + employer NSSF move from the operating bank into the school's
  statutory reserve (1008), so directors can't spend withheld staff money.
- Exports: the URA monthly PAYE return CSV, the NSSF contribution schedule CSV, and PDF payslips (gross, PAYE, 5% NSSF,
  the employer's 10% NSSF benefit, net pay).

## 3. Worked month (35 staff, a non-LST month)

| Tier | Staff | Gross each | PAYE | NSSF 5% | Net | Employer NSSF 10% | Tier cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Support | 8 | 320,000 | 0 | 16,000 | 304,000 | 32,000 | 2,816,000 |
| Classroom teachers | 18 | 850,000 | 143,250 | 42,500 | 664,250 | 85,000 | 16,830,000 |
| Senior teachers / HODs | 6 | 1,200,000 | 248,250 | 60,000 | 891,750 | 120,000 | 7,920,000 |
| Bursar and deputy head | 2 | 1,500,000 | 338,250 | 75,000 | 1,086,750 | 150,000 | 3,300,000 |
| Headteacher | 1 | 2,500,000 | 638,250 | 125,000 | 1,736,750 | 250,000 | 2,750,000 |
| **Total** | 35 | 30,560,000 | 5,382,750 | 1,528,000 | 23,649,250 | 3,056,000 | 33,616,000 |

A year: UGX 403,392,000 payroll cost, UGX 119,601,000 in PAYE and NSSF.

Journals (Edwin's codes; in Maple each is the school account holding that role):

1. Accrual on approval: Dr 5200 Gross Salaries 30,560,000; Dr 5210 Employer NSSF 3,056,000; Cr 2150 Net Salaries
   Payable 23,649,250; Cr 2320 PAYE Payable 5,382,750; Cr 2330 NSSF Payable 4,584,000.
2. Payday: Dr 2150 23,649,250; Dr 1008 Statutory Reserve 9,966,750; Cr 1000 Operating Bank 33,616,000.
3. Remittance by the 15th: Dr 2320 5,382,750 (URA PRN); Dr 2330 4,584,000 (NSSF receipt); Cr 1008 9,966,750.

## 4. School audit and income tax

- Tier 1, nightly and before payday: payroll can't be approved while a contracted employee lacks an NSSF number or one
  earning above UGX 335,000 lacks a 10-digit TIN (P1); payroll expense equals net pay plus PAYE plus NSSF, and 1008
  covers all unpaid PAYE, NSSF and income tax (P1); fee receipts agree with bank and Mobile Money deposits (P1);
  duplicate national IDs or payout numbers across staff, or a pay rise above 20% without an approved HR amendment (P2).
- Tier 2, months 6 and 11, for taxable schools (company or sole proprietor): the book-to-tax bridge from the school's
  surplus, adding back depreciation, proprietor drawings and personal expenses, penalties and unreceipted vouchers;
  deducting wear and tear (class 1 ICT 40%, class 2 lab and kitchen 30%, class 3 buses and furniture 20%) and
  industrial building allowance where eligible; the month 11 90% shield and month 12 top-up.
- Tier 3, year-end pack for the school's ICPAU firm: draft IFRS statements, a 12-month PAYE and NSSF reconciliation to
  every PRN and NSSF receipt, the fixed asset and capital allowance register, and the fee receivables and deferred fee
  roll-forward with 5-year archived receipts.

## 5. School alerts

The tax alert engine runs per school: T-30 to T-15 bursar and accountant (missing TINs and NSSF numbers, reserve
coverage); T-14 to T-6 adds the headteacher (PAYE CSV, NSSF schedule, provisional bridge attached); T-5 to T-1 adds
the school director (SMS/WhatsApp and email with the unpaid amount and penalties); T-0 and overdue, everyone twice a
day, a P1 in the school's audit exceptions blocking discretionary payouts until the PRN and NSSF receipt clear.

## 6. Schema (keys adapted to the codebase's bigint ids)

`paye_rate_bands` (residency, effective from and to, band bounds, base tax, marginal rate in basis points),
`institution_employees` (school, name, national ID unique per school, TIN, NSSF number, residency, base salary, payout
channel and account, active), `payroll_lines` (school, run, employee, gross, LST, chargeable = gross − LST, PAYE,
employee NSSF, other deductions, net = gross − LST − PAYE − employee NSSF − other ≥ 0, employer NSSF, disbursement
status), written once. Approval refuses when the approver prepared the run, when any employee's TIN or NSSF number is
missing, or when the operating bank can't cover net pay plus the statutory ring-fence; then it posts the accrual and
the payday split together and pays only net.
