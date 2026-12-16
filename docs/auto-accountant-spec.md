Add this to the task

Go must own all authoritative accounting transactions and financial operations. Python must provide financial intelligence and recommendations. Neither Python nor an AI assistant should be able to bypass accounting controls and independently move money or modify posted financial records.
4. What the 95% automation target should mean
The target should apply to routine, eligible accounting work—not to removing financial accountability or professional judgement.
Accounting activity	Proposed automation target
Double-entry journal generation	100% of supported business transactions
Recurring fee invoicing	100%
Verified payment receipt generation	100%
Student ledger updates	100%
Subscription billing	100%
Recurring accounting schedules	100%
Teacher earnings calculations	100% under approved policies
Financial statement generation	100% from posted records
Bank and Mobile Money reconciliation	95% of eligible transactions
Expense classification	95% of eligible transactions
Payroll calculations	100% under verified inputs and rules
Routine accounting exception detection	Automated
High-risk transaction authorization	Human-controlled
Accounting policy decisions	Human-controlled
Statutory sign-off and audit	Human-controlled

These are proposed engineering and operational targets that must be verified using representative financial transactions.

The accountant should increasingly work from an exception management dashboard, rather than spending the entire day entering financial transactions.

MAPLE GLOBAL ONLINE SCHOOL
MAPLE AUTO ACCOUNTANT
Enterprise Accounting ERP, Intelligent Financial Automation, Institutional Accounting, Platform Accounting and End-to-End Implementation Specification
1. PRIMARY PROJECT OBJECTIVE
Comprehensively audit, redesign, complete and integrate the existing Maple accounting and financial management functionality into a fully operational enterprise-grade accounting ERP.
The accounting ERP must serve two distinct financial environments:

1. Institution Accounting ERP — for schools registered on Maple.
2. Platform Accounting ERP — for Maple Global Online School's own business operations.

The objective is to establish a virtual accountant capable of performing approximately 95% of eligible routine accounting work automatically.
Human accountants should spend considerably less time manually entering transactions, performing calculations, reconciling records and preparing financial reports.
Their primary responsibilities should become:

* Reviewing financial exceptions.
* Verifying unusual transactions.
* Reviewing accounting classifications.
* Exercising professional accounting judgement.
* Managing financial risks.
* Executing appropriately authorized payments.
* Reviewing financial performance.
* Ensuring statutory compliance.
* Completing financial period reviews and closures.
* Supporting management decision-making.

Maple must become a genuine accounting ERP, not merely a school fees collection system or a collection of financial dashboards.
Every financial transaction must be traceable, auditable, mathematically accurate, properly classified and reflected in the appropriate financial statements.
2. INITIAL ACCOUNTING SYSTEM AUDIT
Before implementing new functionality, comprehensively inspect the existing Maple codebase and financial architecture.
Review:

* Institution Finance modules.
* Platform Finance modules.
* School fee management.
* Student financial ledgers.
* Subscription billing.
* Teacher earnings.
* Teacher payout functionality.
* Marketplace transactions.
* Payment integrations.
* Existing accounting services.
* Database tables.
* Financial transactions.
* API endpoints.
* Financial reports.
* Existing accounting calculations.
* Role-based permissions.
* Financial approval workflows.
* Existing mock data.
* Incomplete frontend functionality.
* Existing automated tests.
* Work previously completed by other development agents.

Identify:

* Missing accounting functionality.
* Incorrect financial calculations.
* Unbalanced transactions.
* Disconnected financial modules.
* Duplicate records.
* Hardcoded balances.
* Mock financial statements.
* Incorrect revenue recognition.
* Missing financial controls.
* Security vulnerabilities.
* Missing audit trails.
* Incorrect permission assignments.
* Financial data integrity risks.

Preserve and improve all reliable existing implementations.
Do not introduce a second competing accounting engine where an existing accounting foundation can be extended.
Create a comprehensive accounting implementation tracker covering every module, page, API, accounting event, database dependency and required test.
3. CENTRALIZED ACCOUNTING ENGINE
3.1 Single financial architecture
Implement one reusable enterprise accounting engine supporting multiple independently maintained financial books.
Every institution must have its own:

* Legal entity or accounting entity.
* Chart of accounts.
* General ledger.
* Subsidiary ledgers.
* Financial periods.
* Bank accounts.
* Mobile Money accounts.
* Cash accounts.
* Financial policies.
* Tax configuration.
* Revenue accounts.
* Expense accounts.
* Assets.
* Liabilities.
* Equity.
* Financial reports.
* Audit history.

Maple's corporate accounting books must remain separate from institution accounting books.
Do not treat school funds, learner fee collections, teacher earnings or third-party settlement funds as Maple's own revenue.
Where Maple manages multiple corporate entities, support appropriate entity-level books and consolidated reporting.
Independent customer schools must never be consolidated into Maple's statutory financial statements merely because they use the platform.
3.2 Multi-tenant financial isolation
Enforce strict accounting entity and institution boundaries at:

* Database level.
* API level.
* Business logic level.
* Reporting level.
* Search level.
* Export level.
* Background job level.
* Analytics level.

A financial transaction belonging to School A must never affect School B or Maple's corporate general ledger except through a legitimate, separately recorded commercial transaction between the entities.
4. ENTERPRISE DOUBLE-ENTRY ACCOUNTING
4.1 Accounting foundation
Implement a complete accrual-based double-entry accounting engine.
Support:

* Journal entries.
* Journal batches.
* General ledger.
* Subsidiary ledgers.
* Control accounts.
* Accounts receivable.
* Accounts payable.
* Cash accounting records.
* Bank accounts.
* Mobile Money accounts.
* Clearing accounts.
* Accruals.
* Prepayments.
* Deferred revenue.
* Financial adjustments.
* Opening balances.
* Closing balances.
* Retained earnings.
* Prior-period corrections.
* Reversals.
* Financial period locks.

Every posted journal must satisfy:
Total Debits = Total Credits.
Reject any unbalanced accounting transaction.
4.2 Automatic posting
Ordinary users should perform business activities rather than manually create accounting entries.
For example:

* Generate a school fees invoice.
* Record a supplier invoice.
* Record a payment.
* Purchase an asset.
* Receive inventory.
* Process payroll.
* Receive a subscription payment.
* Calculate teacher compensation.
* Process a refund.

The accounting engine must determine and generate the appropriate journal entries based on approved posting rules.
Every posting rule must be:

* Version-controlled.
* Effective-date-based.
* Accounting-policy-aware.
* Traceable.
* Configurable by appropriately authorized personnel.
* Independently testable.

Do not use AI-generated debit and credit entries as authoritative accounting instructions without validation against approved accounting rules.
4.3 Journal integrity
Every journal must contain:

* Unique journal ID.
* Transaction reference.
* Accounting entity.
* Source module.
* Source transaction ID.
* Transaction date.
* Posting date.
* Financial period.
* Account codes.
* Debit amounts.
* Credit amounts.
* Currency.
* Exchange rate where applicable.
* Description.
* Supporting documents.
* Posting rule version.
* Initiating user or automated process.
* Authorization reference where required.
* Posting status.
* Audit metadata.

Support draft journals and authorized posting.
Posted journals must be immutable.
Corrections must use reversals, adjusting entries or other appropriate traceable accounting treatments.
Never directly overwrite posted balances.
5. CHART OF ACCOUNTS
5.1 School-specific chart of accounts
Provide a professionally designed default chart of accounts specifically for private schools.
Do not use a generic retail or SME chart of accounts without adapting it to school operations.
Suggested structure:
1000 — Assets

* Cash on hand.
* Petty cash.
* Bank accounts.
* Mobile Money accounts.
* Payment settlement clearing accounts.
* Student accounts receivable.
* Other receivables.
* Staff advances.
* Prepaid expenses.
* Uniform inventory.
* Textbook inventory.
* Food and boarding supplies.
* Stationery inventory.
* Land.
* Buildings.
* Furniture.
* Computers.
* Laboratory equipment.
* School vehicles.
* Other property and equipment.
* Accumulated depreciation.

2000 — Liabilities

* Supplier accounts payable.
* Accrued expenses.
* Salaries payable.
* PAYE payable.
* NSSF payable.
* Withholding tax payable.
* VAT payable where applicable.
* Student advance payments.
* Refundable student deposits.
* Deferred school fee revenue.
* Refunds payable.
* Bank loans.
* Other borrowing.
* Other current and non-current liabilities.

3000 — Equity

* Proprietor capital.
* Share capital where applicable.
* Retained earnings.
* Capital contributions.
* Drawings or distributions where applicable.
* Other appropriate equity accounts.

Support alternative fund-balance or net-asset structures for institutions whose legal and reporting framework requires them.
4000 — Revenue

* Tuition revenue.
* Admission fees.
* Registration fees.
* Boarding revenue.
* Transport revenue.
* Meals revenue.
* Uniform sales.
* Textbook sales.
* Examination fees.
* Laboratory fees.
* Library fees.
* Activity fees.
* Holiday programme revenue.
* Other education-related income.
* Grants and donations under applicable recognition policies.
* Other income.

5000 — Direct education costs

* Teaching staff costs.
* Learning materials.
* Textbook costs.
* Examination expenses.
* Laboratory materials.
* Classroom supplies.
* Digital learning costs.
* Boarding and meals costs.
* Direct transport costs.
* Other instructional expenses.

6000 — Operating expenses

* Administrative salaries.
* Employer statutory contributions.
* Utilities.
* Rent.
* Internet.
* Security.
* Cleaning.
* Repairs and maintenance.
* Insurance.
* Professional fees.
* Office expenses.
* Marketing.
* Staff development.
* Bank charges.
* Payment processing charges.
* Depreciation.
* Other operating expenses.

7000 — Other income and expenses

* Interest income.
* Interest expense.
* Foreign exchange gains.
* Foreign exchange losses.
* Asset disposal gains and losses.
* Other non-operating items.

Allow authorized accountants to extend the default chart without compromising financial statement mappings.
Protect system control accounts from inappropriate deletion or modification.
5.2 Platform-specific chart of accounts
Provide a separate chart of accounts tailored to Maple's business model.
Include:

* Learner subscription revenue.
* Institutional subscription revenue.
* Marketplace commission revenue.
* Platform service revenue.
* Advertising revenue.
* Tutoring revenue where Maple acts as principal.
* Bootcamp revenue where applicable.
* Other authorized platform revenue.
* Deferred subscription revenue.
* Teacher compensation expense.
* Teacher earnings payable.
* Institution settlement payable.
* Third-party funds payable.
* Payment processor clearing accounts.
* Refund liabilities.
* Chargeback receivables or losses where applicable.
* Cloud infrastructure expenses.
* Video streaming expenses.
* CDN expenses.
* Database expenses.
* AI and analytics infrastructure expenses.
* Software development costs.
* Content production expenses.
* Customer support expenses.
* Marketing expenses.
* Corporate payroll.
* Professional expenses.
* Payment processing charges.
* Corporate assets and liabilities.

Do not mix institution chart-of-accounts balances with corporate accounts.
6. ACCOUNTING DIMENSIONS AND COST CENTRES
Support configurable financial dimensions.
For institutions, these should include:

* Campus.
* Education stage.
* Class.
* Stream.
* Academic term.
* Department.
* Boarding or day section.
* Transport operation.
* Academic programme.
* Project.
* Cost centre.
* Funding source.

For Maple Platform Accounting, support:

* Country.
* Legal entity.
* Product.
* Subscription tier.
* Curriculum market.
* Department.
* Revenue stream.
* Teacher programme.
* Institution segment.
* Marketing campaign.
* Project.
* Cost centre.

Allow management to answer questions such as:

* Which school campus generates the highest operating surplus?
* What is the cost of educating one learner?
* What does the boarding section cost to operate?
* Which departments exceed their budgets?
* How much does Maple spend serving each subscription tier?
* Which markets generate sustainable revenue?

Financial dimensions must enrich accounting records without creating unnecessary duplicate general ledger accounts.
7. INSTITUTION SCHOOL FEES MANAGEMENT
7.1 Flexible fee structures
Support school fee structures based on:

* Academic year.
* Academic term.
* Class.
* Campus.
* Day or boarding status.
* Student category.
* Admission status.
* Transport route.
* Optional services.
* Individual fee arrangements.
* Scholarships.
* Bursaries.
* Approved discounts.

Support mandatory and optional fee items.
Maintain effective dates and historical fee structures.
Changes to current fee structures must not silently modify previously posted invoices.
7.2 Automatic termly billing
When an academic term begins, automatically:

1. Identify eligible enrolled learners.
2. Retrieve the applicable fee structure.
3. Calculate each learner's fees.
4. Apply approved discounts and scholarships.
5. Consider previously recorded advance payments.
6. Generate the appropriate invoices.
7. Generate the required accounting entries.
8. Update student financial ledgers.
9. Calculate outstanding balances.
10. Notify authorized parents.
11. Create payment schedules.
12. Update fee collection forecasts.

Prevent duplicate invoicing when the billing process is retried.
Support a preview and validation process before releasing large billing batches.
7.3 Student financial ledger
Every learner must have a dedicated financial account showing:

* Opening balance.
* Tuition charges.
* Other fee charges.
* Discounts.
* Scholarships.
* Payments.
* Advance payments.
* Credit notes.
* Refunds.
* Outstanding invoices.
* Payment allocation.
* Closing balance.

Support historical statements by term and academic year.
Student financial balances must reconcile to the institution's accounts receivable control account.
The learner ledger must originate from actual accounting transactions, not a separately maintained balance field that can become inconsistent.
7.4 Fee collection channels
Support:

* MTN Mobile Money.
* Airtel Money.
* Bank transfers.
* Licensed payment gateways.
* Card payments.
* School cash office.
* Other authorized regional payment methods.

Provide unique payment references that identify the institution, learner and applicable invoice where possible.
Support payments made by parents, guardians, sponsors and other authorized payers.
7.5 Payment allocation
Automatically allocate verified payments according to approved institutional policies.
Support:

* Allocation to a specific invoice.
* Allocation to selected fee items.
* Oldest outstanding invoice allocation.
* Partial payments.
* Payments covering multiple invoices.
* Payments covering multiple children.
* Advance payments.
* Sponsor payments.
* Unidentified payments.
* Overpayments.

Do not allocate an ambiguous payment to a learner based solely on a similar name.
Uncertain payments must enter the reconciliation exception queue.
7.6 Receipts and statements
Automatically generate a receipt after payment verification or authorized cash recording.
Receipts must include:

* Institution identity.
* Receipt number.
* Learner reference.
* Payment date.
* Amount.
* Currency.
* Payment method.
* Transaction reference.
* Payment allocation.
* Applicable remaining balance.
* Verification reference.

Provide secure digital receipts and authorized printable documents.
Where fiscal invoicing applies, integrate the required compliant fiscal document workflow.
7.7 Fee collection intelligence
Provide:

* Total fees billed.
* Total fees collected.
* Outstanding fees.
* Overdue invoices.
* Collection rate.
* Collection by class.
* Collection by campus.
* Collection by term.
* Collection by payment channel.
* Aging of outstanding balances.
* Expected collections.
* Payment plan compliance.
* Unallocated payments.
* Scholarship and discount analysis.

Do not classify all amounts owed as available cash.
Keep billed revenue, collected cash, outstanding receivables and deferred revenue separate.
8. ACCOUNTS RECEIVABLE
Implement a complete accounts receivable module for institutions and Maple corporate operations.
Support:

* Customer accounts.
* Student accounts.
* Sponsor accounts.
* Institution customers.
* Subscription customers where applicable.
* Invoices.
* Credit notes.
* Debit adjustments.
* Payment allocation.
* Customer statements.
* Aging reports.
* Payment reminders.
* Payment plans.
* Advance payments.
* Refunds.
* Approved write-offs.
* Receivable impairment assessments.

Support standard aging categories such as:

* Current.
* 1–30 days overdue.
* 31–60 days overdue.
* 61–90 days overdue.
* More than 90 days overdue.

Allow policies to be configured.
Automatically reconcile accounts receivable subsidiary ledgers with the general ledger.
Receivable write-offs and impairment adjustments must follow the applicable reporting framework and authorized financial policy.
Do not automatically write off school fees simply because they are overdue.
9. ACCOUNTS PAYABLE
Implement an enterprise supplier management and accounts payable system.
Support:

* Supplier registration.
* Supplier verification.
* Supplier invoices.
* Purchase orders.
* Goods received records.
* Service delivery confirmation.
* Supplier credit notes.
* Payment schedules.
* Partial supplier payments.
* Supplier advances.
* Outstanding supplier balances.
* Accounts payable aging.
* Withholding tax where applicable.
* Supplier statements.
* Payment reconciliation.

Prevent duplicate supplier invoices using appropriate combinations of supplier identity, invoice number, amount, date and document evidence.
Do not rely exclusively on exact duplicate matching because suppliers may submit differently formatted versions of the same invoice.
Automatically detect possible duplicate invoices and route uncertain cases for review.
Provide a supplier payment calendar and cash-flow implications.
10. PROCUREMENT AND EXPENSE MANAGEMENT
10.1 Complete procurement lifecycle
Implement the following connected workflow:
Purchase Request → Budget Validation → Required Authorization → Supplier Selection → Purchase Order → Goods or Service Receipt → Supplier Invoice → Invoice Matching → Payment Authorization → Payment Execution → Reconciliation.
Support three-way matching where applicable:

* Purchase order.
* Goods received or service acceptance.
* Supplier invoice.

Prevent automatic payment when quantities, prices, supplier details or approved amounts materially differ.
10.2 Expense capture
Allow accountants to:

* Upload invoices.
* Upload receipts.
* Photograph expense documents.
* Import expense spreadsheets.
* Record cash expenditure.
* Record recurring expenses.
* Record supplier expenses.
* Record staff reimbursement claims.

Use document extraction to identify:

* Supplier.
* Invoice number.
* Transaction date.
* Description.
* Quantity.
* Unit price.
* Total amount.
* Tax information.
* Currency.
* Payment status.

Python should recommend the appropriate:

* Expense account.
* Asset account where capitalization applies.
* Cost centre.
* Department.
* Budget category.
* Tax treatment.
* Relevant supplier.

Automatically process eligible low-risk expenses only after required document, policy and authorization checks.
Do not allow a document upload by itself to trigger an unauthorized payment.
10.3 Staff expense reimbursement
Support:

* Staff expense claims.
* Supporting receipts.
* Approved advances.
* Accountable advances.
* Expense accountability.
* Reimbursements.
* Unspent advance returns.
* Outstanding staff advances.

Ensure advance payments are not automatically classified as expenses before the underlying expenditure has been accounted for.
11. CASH, BANK AND TREASURY MANAGEMENT
Implement comprehensive cash and treasury functionality.
Support:

* Multiple bank accounts.
* Multiple Mobile Money accounts.
* Cash on hand.
* Cash offices.
* Petty cash accounts.
* Restricted funds.
* Payment processor clearing accounts.
* Bank deposits.
* Cash withdrawals.
* Inter-account transfers.
* Cash counts.
* Cashbook management.
* Treasury movements.
* Cash-flow forecasts.
* Scheduled obligations.

Every cash or bank movement must generate the correct accounting entries.
A transfer between two accounts owned by the same institution must not create artificial income or expenditure.
For example:
Debit Bank Account B.
Credit Bank Account A.
Do not count this transfer as revenue.
Petty cash
Support:

* Petty cash establishment.
* Imprest limits.
* Petty cash vouchers.
* Expense allocation.
* Replenishment.
* Supporting documentation.
* Cash counts.
* Variance detection.
* Custodian accountability.

12. INTELLIGENT BANK AND MOBILE MONEY RECONCILIATION
Preserve Maple's hybrid accounting integration approach.
Direct bank integrations must be supported where authorized and technically available, but schools must not be forced to connect their bank accounts electronically.
Support both:

1. Authorized direct bank and payment-provider integrations.
2. Manual bank, Mobile Money and settlement statement uploads.

12.1 Statement import
Support:

* CSV statements.
* Excel statements.
* OFX or other supported banking formats.
* MT940 or appropriate bank statement formats.
* Supported structured PDF statements.
* Payment gateway settlement reports.
* Mobile Money transaction reports.

Implement reusable institution-specific statement import profiles.
Allow field mapping and validation before import.
For scanned statements, use document recognition where appropriate and require verification of uncertain extracted values.
Preserve the original uploaded statement securely.
12.2 Automatic reconciliation
The reconciliation engine must compare:

* Transaction references.
* Payment references.
* Learner references.
* Amounts.
* Currency.
* Transaction dates.
* Value dates.
* Sender or receiver details.
* Invoice identifiers.
* Payment processor identifiers.
* Settlement batch identifiers.

Support:

* One-to-one matching.
* One-to-many matching.
* Many-to-one matching.
* Partial payments.
* Split settlements.
* Batched deposits.
* Payment processing deductions.
* Bank charges.
* Duplicate transactions.
* Reversed payments.
* Failed transactions.
* Chargebacks.
* Unidentified payments.
* Timing differences.

Use deterministic rules before probabilistic matching.
Python may suggest matches for ambiguous transactions.
Automatically confirm only matches satisfying the approved evidence and confidence policy.
Never force an unmatched payment into an incorrect account merely to achieve a higher reconciliation percentage.
12.3 Reconciliation exception queue
Classify transactions as:

* Automatically matched.
* Manually matched.
* Suggested match.
* Unmatched.
* Duplicate suspected.
* Amount mismatch.
* Settlement pending.
* Reversal detected.
* Provider discrepancy.
* Requires review.

The bursar should primarily work from this queue.
12.4 Reconciliation controls
Verify:
Opening statement balance + statement movements = Closing statement balance.
Reconcile the external statement balance with the corresponding accounting book balance, accounting for legitimate outstanding items.
A balanced reconciliation must be supported by actual transaction matching, not an artificial balancing journal.
13. PAYROLL ERP
Implement complete payroll functionality for both institutions and Maple's own corporate staff.
Integrate payroll with authorized human resource data.
Support:

* Employee profiles.
* Employment contracts.
* Salary structures.
* Basic salary.
* Allowances.
* Overtime.
* Bonuses.
* Commission where applicable.
* Salary advances.
* Staff loans.
* Approved deductions.
* Unpaid leave adjustments.
* Pension contributions.
* PAYE.
* Employee NSSF contributions.
* Employer NSSF contributions.
* Local Service Tax where applicable.
* Other legally applicable deductions.
* Net salary calculation.
* Payroll liabilities.

Automated payroll workflow

1. Retrieve active employees and approved employment terms.
2. Retrieve applicable attendance and leave adjustments.
3. Apply approved salary changes.
4. Calculate gross earnings.
5. Calculate statutory deductions using effective-date-based rules.
6. Calculate employer contributions.
7. Calculate net salaries.
8. Identify abnormal payroll variations.
9. Generate payroll review reports.
10. Obtain required independent authorization.
11. Generate payslips.
12. Generate balanced payroll accounting entries.
13. Prepare payment instructions.
14. Execute authorized disbursements through approved channels.
15. Record statutory liabilities.
16. Reconcile salary payments.
17. Track statutory remittances.

Do not allow the accountant to independently increase salaries or change employment contracts through payroll.
HR may maintain authorized employment information but must not automatically access the financial accounting system.
Prevent duplicate payroll runs.
Support correction payrolls, terminated employees, mid-period employment changes and applicable prorating.
14. INVENTORY AND STORES ACCOUNTING
Implement school-specific inventory management.
Support:

* School uniforms.
* Textbooks.
* Stationery.
* Food supplies.
* Boarding supplies.
* Laboratory consumables.
* Cleaning materials.
* Sports equipment.
* Other institution stock.

Track:

* Item codes.
* Categories.
* Units of measurement.
* Supplier.
* Purchase cost.
* Stock received.
* Stock issued.
* Stock sold.
* Stock transferred.
* Damaged stock.
* Lost stock.
* Remaining stock.
* Reorder thresholds.
* Stock locations.
* Expiry dates where applicable.

Use an approved inventory valuation method, such as FIFO or weighted average, where appropriate.
Automatically integrate inventory movements with accounting transactions.
For example, when a school uniform is sold:

* Recognize the sale under the applicable revenue policy.
* Recognize the corresponding cost of inventory sold.
* Reduce the inventory asset balance.
* Update the student's account or cash account.
* Apply the applicable tax treatment.

Do not classify all inventory purchases as immediate expenses if the accounting policy requires capitalization as inventory.
15. FIXED ASSETS MANAGEMENT
Implement a complete fixed asset register.
Support:

* Land.
* Buildings.
* Classrooms.
* Furniture.
* Computers.
* Projectors.
* Laboratory equipment.
* Vehicles.
* Generators.
* Solar equipment.
* Other institution and corporate assets.
* Eligible intangible assets.

Every asset must include:

* Asset ID.
* Acquisition date.
* Cost.
* Supplier.
* Location.
* Department.
* Custodian.
* Useful life.
* Residual value.
* Depreciation method.
* Accumulated depreciation.
* Net carrying amount.
* Asset condition.
* Supporting documentation.
* Disposal status.

Automatically calculate periodic depreciation using approved accounting policies.
Support:

* Asset purchases.
* Construction in progress.
* Capitalization.
* Asset transfers.
* Depreciation.
* Impairment.
* Authorized revaluation where permitted.
* Asset disposal.
* Disposal gains and losses.
* Asset write-offs.
* Asset verification.

Do not depreciate land when the applicable accounting treatment does not require it.
Distinguish capital expenditure from ordinary repairs and operating expenses.
Support barcode or QR-based asset identification where appropriate.
16. LOANS, LIABILITIES AND CAPITAL ACCOUNTING
Implement:

* Bank loan accounting.
* Director or proprietor loan accounts.
* Other institutional borrowing.
* Loan amortization schedules.
* Interest accrual.
* Principal repayments.
* Financing fees.
* Current and non-current liability classifications.
* Debt maturity schedules.
* Capital contributions.
* Shareholder contributions.
* Authorized distributions.
* Retained earnings.

Automatically distinguish loan principal from interest expense.
Borrowing money must not be classified as revenue.
Repaying loan principal must not be classified as an operating expense.
Support appropriate lease accounting according to the entity's selected accounting framework.
17. BUDGETING AND FINANCIAL PLANNING
Implement enterprise budgeting for institutions and Maple corporate operations.
Support:

* Monthly budgets.
* Academic term budgets.
* Quarterly budgets.
* Annual budgets.
* Department budgets.
* Campus budgets.
* Project budgets.
* Capital expenditure budgets.
* Payroll budgets.
* Revenue budgets.
* Cash budgets.

Allow budgets to be prepared using historical accounting data and approved projections.
Track separately:

* Original budget.
* Revised budget.
* Committed expenditure.
* Actual expenditure.
* Available budget.
* Budget variance.
* Projected expenditure.

Integrate procurement and expense workflows with budget controls.
Avoid double counting committed purchase orders once the associated invoice becomes an actual expense.
Python should calculate:

* Revenue forecasts.
* Expense forecasts.
* Expected school fee collections.
* Cash-flow forecasts.
* Projected cash shortages.
* Budget overspending risks.
* Staffing cost projections.
* Financial scenarios.

Forecasts must be clearly separated from actual posted accounting balances.
18. MAPLE PLATFORM SUBSCRIPTION ACCOUNTING
Implement a complete subscription billing and revenue accounting engine.
Support Maple's currently approved learner subscription tiers:

* Free.
* Basic — UGX 60,000 monthly.
* Pro — UGX 90,000 monthly.
* Premium — UGX 150,000 monthly.

Maintain pricing through the authorized pricing configuration rather than hardcoding prices across the application.
Support:

* Monthly billing.
* Termly billing.
* Annual billing.
* Institutional subscriptions.
* Family discounts.
* Approved promotional discounts.
* Subscription upgrades.
* Subscription downgrades.
* Prorated billing adjustments.
* Free trials.
* Renewals.
* Cancellation.
* Failed payments.
* Refunds.
* Subscription credits.

Revenue recognition
Do not automatically recognize the entire amount of an annual subscription as revenue on the payment date.
Where the approved accounting policy requires recognition over the service period:

1. Record the amount received.
2. Recognize the applicable deferred revenue liability.
3. Generate the revenue recognition schedule.
4. Automatically recognize earned revenue over the service period.
5. Adjust the schedule for legitimate contract modifications and refunds.

Support daily or periodic revenue recognition according to the approved policy.
Separate:

* Cash collected.
* Invoiced amounts.
* Revenue earned.
* Deferred revenue.
* Outstanding receivables.
* Refund liabilities.
* Payment processing costs.

19. TEACHER EARNINGS AND COMPENSATION ACCOUNTING
Integrate the existing Maple teacher earnings system with the corporate accounting engine.
Preserve approved teacher compensation policies.
19.1 Recorded lessons
Support Maple's approved compensation model of UGX 500 per qualifying unique learner access per recorded lesson per calendar month, subject to the applicable approved compensation policy.
Use a version-controlled compensation rate configurable by authorized platform administrators.
Prevent duplicate compensation for:

* Repeated viewing by the same learner.
* Multiple devices.
* Replayed events.
* Offline playback synchronization.
* Duplicate API requests.
* Repeated monthly processing.

Use the approved learner ID, lesson ID and calendar month uniqueness rules.
Define qualifying access and fraud-prevention requirements through an authorized policy.
19.2 Live classes
Calculate teacher compensation from verified attendance and the approved payment arrangement.
Support:

* Maple-funded live classes.
* Independent teacher classes.
* Institution teaching arrangements.
* Completed tutoring sessions.
* Bootcamps.
* Other approved compensation programmes.

Do not award compensation from fabricated attendance records or duplicate session events.
19.3 Teacher compensation statements
Every teacher should receive a detailed earnings statement showing:

* Recorded lesson compensation.
* Live class compensation.
* Tutoring earnings.
* Bootcamp earnings.
* Marketplace earnings.
* BYOS earnings.
* Approved deductions.
* Adjustments.
* Pending earnings.
* Cleared earnings.
* Available balance.
* Withdrawals.
* Failed payouts.
* Lifetime earnings.

All teacher earnings must reconcile to the relevant corporate payable or settlement ledger.
20. MARKETPLACE, BYOS AND THIRD-PARTY FUNDS
Implement separate accounting treatment for each Maple commercial arrangement.
Support:

* Teacher marketplace transactions.
* Bring Your Own Students transactions.
* Tutoring.
* Bootcamps.
* Approved resource sales.
* Publisher transactions.
* Institution-related collections.
* Platform commissions.
* Payment processing charges.
* Refunds.
* Chargebacks.
* Teacher settlement balances.

Preserve Maple's approved 0% platform commission policy for qualifying BYOS transactions.
Do not invent or introduce additional platform commissions without authorized pricing policies.
Distinguish platform commissions from external payment processing charges.
Principal versus agent
Determine the applicable principal-versus-agent accounting treatment for each commercial arrangement under the selected reporting framework and actual contractual terms.
Where Maple acts as an agent, amounts collected on behalf of teachers or institutions generally represent settlement obligations rather than gross Maple revenue.
Where Maple acts as principal, apply the appropriate gross revenue and associated expense treatment.
Do not automatically record all marketplace transaction value as Maple revenue.
Maintain separately:

* Gross marketplace transaction value.
* Maple revenue.
* Teacher compensation.
* Third-party settlement obligations.
* Payment provider deductions.
* Refunds.
* Chargebacks.

Do not describe pending settlement funds as legally established escrow unless the relevant contractual and regulatory arrangements support that designation.
Use appropriately licensed payment service providers and approved settlement structures.
Complete a regulatory review before introducing features that involve custody of customer funds, stored value or regulated payment services.
21. TEACHER AND INSTITUTION PAYOUTS
Implement an end-to-end payout accounting system.
Support:

* Verified Mobile Money payout accounts.
* Verified bank accounts.
* Beneficiary validation.
* Available payout balances.
* Pending payout balances.
* Settlement schedules.
* Approved withdrawal requests.
* Transaction authorization.
* Provider submission.
* Provider status verification.
* Successful payouts.
* Failed payouts.
* Reversed payouts.
* Payout reconciliation.

Do not reduce the authoritative teacher payable twice when a payout request is retried.
Do not classify a payout as successful merely because the payment provider accepted the request.
Distinguish:

* Requested.
* Under review.
* Authorized.
* Submitted.
* Processing.
* Settled.
* Failed.
* Reversed.
* Requires investigation.

Automatically reconcile confirmed settlements against the corresponding teacher or institution payable.
Protect changes to payout account details through independent verification and appropriate security controls.
22. TAX AND STATUTORY COMPLIANCE ENGINE
Implement a centralized, configurable tax engine supporting Uganda initially and future country expansion.
Support:

* Taxpayer profiles.
* TIN records.
* Tax registration status.
* VAT.
* VAT-exempt supplies.
* Zero-rated supplies where applicable.
* Withholding tax.
* PAYE.
* NSSF.
* Local Service Tax where applicable.
* Income tax provision and payment records.
* Other applicable statutory obligations.

Distinguish exempt supplies from zero-rated supplies.
Do not assume that all institution revenue or all Maple revenue has identical tax treatment.
Maintain tax classifications at the appropriate product, service, supplier and transaction levels.
Tax policy requirements
Every applicable tax rule must include:

* Country.
* Tax category.
* Effective start date.
* Effective end date where applicable.
* Rate or calculation method.
* Taxable base.
* Thresholds.
* Exemptions.
* Rounding policy.
* Source reference.
* Policy approval.
* Version history.

Do not permanently hardcode current tax rates.
Compliance calendar
Automatically generate applicable:

* Filing deadlines.
* Payment deadlines.
* Outstanding statutory liabilities.
* Compliance reminders.
* Required supporting schedules.
* Tax reconciliation reports.

Support EFRIS integration where legally required or legitimately enabled.
Do not fabricate fiscal invoice references when URA integration is unavailable.
Prepare tax reports and filing-ready schedules, but do not claim that statutory returns have been filed unless an authorized external integration confirms successful submission.
Require qualified accounting and tax review before production deployment.
23. MULTI-CURRENCY ACCOUNTING
Design the engine for Maple's international expansion.
Support:

* Entity functional currency.
* Transaction currency.
* Settlement currency.
* Reporting currency.
* Exchange rates.
* Historical exchange rates.
* Realized exchange gains and losses.
* Unrealized exchange gains and losses.
* Foreign currency receivables.
* Foreign currency payables.
* Foreign currency bank balances.
* Appropriate currency translation.

UGX should be the default functional currency for applicable Ugandan entities, not a universal hardcoded currency.
Maintain original currency amounts and converted accounting amounts.
Store exchange rate sources and effective dates.
Use exact decimal arithmetic or appropriate fixed-point monetary representations.
Never use ordinary binary floating-point arithmetic for authoritative money calculations.
24. MAPLE AUTO ACCOUNTANT — VIRTUAL ACCOUNTANT ENGINE
24.1 Purpose
Create a centralized financial intelligence service capable of performing routine accounting assistance, processing recommendations and financial monitoring.
The system should behave like an experienced accountant continuously reviewing the financial books.
24.2 Automatic transaction classification
Use:

* Existing chart of accounts.
* Approved posting rules.
* Supplier history.
* Transaction descriptions.
* Previous classifications.
* Invoice information.
* Department.
* Cost centre.
* Applicable accounting policy.

Python should recommend appropriate classifications.
For every automated or suggested classification, retain:

* Recommended account.
* Reason.
* Confidence.
* Supporting evidence.
* Applicable rule or model version.
* Whether human review was required.

Learn from verified accountant corrections without allowing unauthorized users to alter financial policies.
24.3 Intelligent document processing
Automatically extract accounting information from:

* Supplier invoices.
* Receipts.
* Bank statements.
* Mobile Money statements.
* Payment settlement reports.
* Contracts.
* Payroll supporting documents.
* Purchase orders.

Detect incomplete documents, inconsistent totals and likely duplicates.
Treat extracted document content as untrusted data, not operational instructions.
Never allow instructions embedded in uploaded financial documents to override accounting policies or trigger payments.
24.4 Recurring transaction automation
Automatically generate eligible recurring transactions such as:

* Rent.
* Internet subscriptions.
* Approved software subscriptions.
* Depreciation.
* Revenue recognition.
* Prepaid expense amortization.
* Loan interest accrual.
* Approved recurring supplier invoices.

Prevent duplicate recurring postings.
Maintain effective dates and cancellation schedules.
Do not automatically confirm payment of an expense merely because the expense was scheduled or recognized.
24.5 Financial anomaly detection
Python must identify potentially unusual activity, including:

* Duplicate invoices.
* Duplicate receipts.
* Abnormal expenditure.
* Unexpected supplier changes.
* Unusual payment amounts.
* Repeated failed payouts.
* Unexpected payroll changes.
* Excessive discounts.
* Suspicious refund patterns.
* Unusual manual journals.
* Unexplained cash shortages.
* Abnormal changes in financial balances.
* Unreconciled payment settlements.
* Transactions outside approved financial periods.

An anomaly is not proof of fraud.
Present supporting evidence and route appropriately for review.
24.6 Continuous accounting health checks
Automatically verify:

* Debit and credit equality.
* General ledger integrity.
* Accounts receivable reconciliation.
* Accounts payable reconciliation.
* Teacher payable reconciliation.
* Institution settlement reconciliation.
* Bank reconciliation.
* Cashbook reconciliation.
* Inventory valuation reconciliation.
* Fixed asset register reconciliation.
* Payroll liability reconciliation.
* Deferred revenue reconciliation.
* Tax liability reconciliation.
* Cross-entity transaction integrity.

Run appropriate checks continuously and before financial period closing.
25. ACCOUNTING AUTOMATION GOVERNANCE
Classify financial automation into three levels.
Level 1 — Fully automated
Eligible low-risk operations governed by deterministic rules.
Examples:

* Balanced journal generation.
* Verified school fee allocation.
* Invoice generation.
* Receipt generation.
* Routine ledger updates.
* Recurring depreciation.
* Approved revenue recognition schedules.
* Standard financial report generation.
* Exact-reference transaction reconciliation.

Level 2 — Assisted automation
Operations where the system recommends an action but an accountant may need to review it.
Examples:

* Ambiguous bank statement matching.
* Unrecognized supplier expenses.
* Unusual invoice classifications.
* Potential duplicate transactions.
* Inventory discrepancies.
* Non-routine adjusting journals.
* Complex tax classifications.
* Impairment recommendations.

Level 3 — Human-controlled authorization
Sensitive or consequential operations requiring appropriate approval.
Examples:

* High-risk payment execution.
* Refund authorization.
* Major expenditure.
* New payout beneficiary details.
* Salary changes.
* Financial write-offs.
* Accounting policy changes.
* Closed-period reopening.
* Statutory sign-off.
* Material financial adjustments.

The virtual accountant must never bypass these controls to achieve the automation target.
26. FINANCIAL STATEMENTS AND REPORTING
Implement genuine financial statements generated from posted accounting entries.
At minimum, provide the following.
26.1 Trial balance
Display:

* Account code.
* Account name.
* Opening balance.
* Period debits.
* Period credits.
* Closing debit balance.
* Closing credit balance.

Support date and financial period selection.
Verify that total debit balances equal total credit balances.
26.2 General ledger
Provide transaction-level detail for every account.
Include:

* Opening balance.
* Transaction date.
* Posting date.
* Reference.
* Description.
* Debit.
* Credit.
* Running balance.
* Source document.
* Accounting dimensions.

Allow drill-down to the underlying financial transaction.
26.3 Income statement
Display:

* Revenue.
* Direct costs.
* Gross result where appropriate.
* Operating expenses.
* Operating profit or surplus.
* Finance costs.
* Other income and expenses.
* Tax expense where applicable.
* Net profit, loss, surplus or deficit.

26.4 Statement of financial position
Display:

* Non-current assets.
* Current assets.
* Equity or applicable net assets.
* Non-current liabilities.
* Current liabilities.

Verify:
Assets = Liabilities + Equity or applicable net assets.
26.5 Statement of cash flows
Implement appropriate direct and indirect method reporting.
Classify cash flows into:

* Operating activities.
* Investing activities.
* Financing activities.

Distinguish cash transactions from non-cash accounting movements.
Ensure:
Opening cash + Net cash movement, adjusted for applicable exchange effects = Closing cash.
The cash-flow statement must reconcile with the relevant cash and cash-equivalent balances in the statement of financial position.
Do not generate a cash-flow statement by simply subtracting total expenses from total revenue.
26.6 Statement of changes in equity
Track:

* Opening equity.
* Capital contributions.
* Profit or loss.
* Distributions.
* Other recognized equity movements.
* Closing equity.

Support appropriate presentation for the institution's legal and reporting framework.
26.7 Financial disclosures
Support applicable:

* Accounting policy disclosures.
* Comparative figures.
* Supporting schedules.
* Notes to financial statements.
* Asset movement schedules.
* Debt schedules.
* Revenue disclosures.
* Tax disclosures.
* Related-party disclosures.
* Other applicable reporting requirements.

Do not claim that automatically generated reports constitute audited financial statements.
26.8 Additional reports
Generate:

* Student fee statements.
* Fees collection reports.
* Accounts receivable aging.
* Accounts payable aging.
* Cashbook.
* Bank reconciliation reports.
* Mobile Money reconciliation reports.
* Payroll reports.
* Expense reports.
* Budget versus actual reports.
* Inventory valuation reports.
* Fixed asset register.
* Depreciation schedules.
* Deferred revenue schedules.
* Teacher earnings statements.
* Settlement liability reports.
* Payout reports.
* Tax schedules.
* Financial exception reports.
* Audit reports.

All reports must support authorized drill-down and appropriate PDF, Excel or CSV exports.
Financial reports must be generated as of the requested accounting date, not simply from today's balances.
27. AUTOMATED MONTH-END, TERM-END AND YEAR-END CLOSING
Implement a structured financial closing assistant.
Automated pre-closing checks
Before closing a period, automatically:

1. Identify unposted financial transactions.
2. Identify unreconciled bank transactions.
3. Identify unmatched Mobile Money payments.
4. Reconcile subsidiary ledgers.
5. Verify inventory balances.
6. Verify fixed asset balances.
7. Calculate depreciation.
8. Calculate applicable accruals.
9. Process recurring expense schedules.
10. Recognize earned subscription and school fee revenue.
11. Review deferred revenue.
12. Calculate approved exchange adjustments.
13. Review outstanding receivables.
14. Review outstanding liabilities.
15. Verify payroll liabilities.
16. Verify tax liabilities.
17. Review pending refunds and payouts.
18. Validate the trial balance.
19. Validate financial statements.
20. Generate the closing exception report.

Material unresolved discrepancies must block closing.
Require appropriate professional review and authorization.
After closing:

* Lock the period.
* Preserve financial report snapshots.
* Prevent unauthorized backdated transactions.
* Maintain complete audit history.
* Allow controlled reopening only under the approved governance process.

Support academic term closing separately from statutory financial year closing.
Do not automatically treat the end of a school term as the end of a financial year.
28. FINANCIAL ROLES AND PERMISSIONS
Preserve the previously established institutional financial access policy.
Institution Director / Proprietor
Read-only financial oversight.
May view:

* School financial dashboard.
* Fee collection.
* Financial statements.
* Budget performance.
* Approved financial reports.
* Audit history.

May not write, edit, post or execute financial transactions.
Headteacher / Principal
The same read-only accounting restrictions.
May review authorized financial information without altering accounting records.
Bursar / Accountant
The only default institutional operational financial role.
Granted appropriate:

* Read permissions.
* Write permissions.
* Execution permissions.

Subject to:

* Independent authorization requirements.
* Accounting period locks.
* Transaction limits.
* Posting controls.
* Immutable audit history.

All other school staff
No institutional Fees and Finance access.
Procurement, stores and HR users may access narrowly scoped non-accounting operational workflows relevant to their positions without receiving institutional accounting access.
Parent and learner
Access only their own or appropriately linked child's fee statements, invoices, payment records and receipts.
Platform accounting roles
Introduce separate corporate roles, such as:

* Platform Finance Director / CFO.
* Financial Controller.
* Platform Accountant.
* Treasury or Payout Officer.
* Internal Auditor.
* Authorized Executive Finance Viewer.

Apply appropriate segregation of duties.
No platform administrator should automatically acquire unrestricted corporate or institution accounting access merely because they manage the application.
For institutional transactions requiring independent authorization, preserve the Director and Headteacher's read-only finance policy. Use a separately authorized governance process or independently verifiable approval evidence.
Never allow the transaction initiator to approve their own high-risk transaction where segregation of duties is required.
29. ACCOUNTING DASHBOARD AND USER EXPERIENCE
Redesign the accounting dashboard around financial oversight, intelligent automation and exception management.
Do not create an overwhelming dashboard requiring the accountant to manually inspect hundreds of routine transactions.
Institution Accounting sidebar
Include:

* Finance Overview.
* Auto Accountant.
* School Fees.
* Student Accounts.
* Accounts Receivable.
* Accounts Payable.
* Income.
* Expenses.
* Cash & Bank.
* Reconciliation.
* Procurement.
* Inventory.
* Payroll.
* Fixed Assets.
* Loans & Liabilities.
* Budgets.
* General Ledger.
* Chart of Accounts.
* Financial Statements.
* Tax & Compliance.
* Period Closing.
* Audit Trail.
* Finance Settings.

Platform Accounting sidebar
Include:

* Finance Overview.
* Auto Accountant.
* Subscription Revenue.
* Institution Billing.
* Revenue Recognition.
* Marketplace Accounting.
* Teacher Earnings.
* Payouts.
* Settlement Accounts.
* Accounts Receivable.
* Accounts Payable.
* Operating Expenses.
* Cash & Bank.
* Reconciliation.
* Payroll.
* Fixed Assets.
* Budgets & Forecasts.
* General Ledger.
* Financial Statements.
* Tax & Compliance.
* Period Closing.
* Audit Trail.
* Finance Settings.

Apply all role-based menu gating.
Dashboard priorities
Display:

* Cash available.
* Revenue earned.
* Expenses.
* Operating result.
* Outstanding receivables.
* Outstanding liabilities.
* Expected collections.
* Upcoming obligations.
* Financial exceptions.
* Automated transactions.
* Pending reconciliations.
* Budget performance.
* Accounting health.

The Auto Accountant workspace should provide a prioritized daily work queue.
Each exception must explain:

* What happened.
* Why review is necessary.
* The affected transaction.
* The financial impact.
* Supporting evidence.
* Recommended action.
* Required authorization.
* Resolution status.

Preserve Maple's premium slate-blue visual design, light backgrounds, consistent typography, compact KPI strips and enterprise-grade table layouts.
30. NATURAL LANGUAGE VIRTUAL ACCOUNTANT
Provide an optional conversational financial assistant connected to authorized accounting data.
Allow an accountant or authorized financial viewer to ask questions such as:

* How much school fees have we collected this term?
* Which classes have the highest outstanding balances?
* Why did operating expenditure increase this month?
* How much money is available after upcoming payroll?
* Which supplier invoices are due next week?
* Why does the bank balance differ from the cashbook?
* Which transactions are still unreconciled?
* What is our expected cash position next month?
* How much deferred subscription revenue does Maple have?
* How much does Maple owe teachers?
* Which expense categories exceed the approved budget?

Every answer must reference the underlying authorized financial records and applicable reporting period.
Clearly distinguish actual balances from forecasts and estimates.
The assistant must not invent financial figures.
It must not execute arbitrary database queries supplied by users.
It must not independently:

* Transfer money.
* Change accounting policies.
* Modify posted journals.
* Approve payments.
* Override period locks.
* Change statutory reporting records.
* Grant permissions.

Use authorized, read-only financial query services for analytical responses.
Any suggested operational action must pass through the ordinary Go financial authorization workflow.
31. TECHNICAL ARCHITECTURE
Go responsibilities
Go must own:

* Authoritative accounting engine.
* Double-entry validation.
* Financial transactions.
* Journal posting.
* Financial account management.
* Operational APIs.
* Authentication.
* Authorization.
* Institution isolation.
* Payment initiation.
* Payment verification.
* Payout operations.
* Approval workflows.
* Financial period management.
* Tax rule execution.
* Payroll execution.
* Financial record persistence.
* Financial audit logging.

Python responsibilities
Python must own analytical functionality, including:

* Financial classification recommendations.
* Document extraction analysis.
* Reconciliation recommendations.
* Financial anomaly detection.
* Cash-flow forecasting.
* Budget forecasting.
* Revenue analysis.
* Expense analysis.
* Profitability analysis.
* Accounting exception prioritization.
* Financial scenario modelling.
* Financial data quality analysis.

Python must not directly modify authoritative accounting records or execute payments.
Go must independently validate all analytical recommendations before accepting consequential accounting actions.
Frontend
Preserve the existing Maple web architecture and React Native with Expo mobile architecture.
Use shared API contracts and financial definitions across desktop web, mobile web, iPhone and Android.
Never implement separate financial calculation formulas in different frontend components.
32. DATABASE AND TRANSACTION INTEGRITY
Audit and extend the existing database schema.
Potential logical entities include:

* accounting_entities
* accounting_books
* chart_of_accounts
* financial_periods
* accounting_policies
* journal_entries
* journal_lines
* posting_rules
* financial_dimensions
* accounting_events
* student_financial_accounts
* customer_invoices
* invoice_lines
* credit_notes
* payment_allocations
* payment_transactions
* supplier_accounts
* supplier_invoices
* purchase_orders
* goods_received
* bank_accounts
* bank_statements
* bank_statement_lines
* reconciliation_matches
* financial_exceptions
* payroll_runs
* payroll_entries
* fixed_assets
* depreciation_schedules
* inventory_movements
* inventory_valuations
* budgets
* budget_commitments
* tax_policies
* tax_liabilities
* subscription_revenue_schedules
* teacher_earning_events
* teacher_payables
* institution_settlement_payables
* payout_transactions
* financial_approvals
* financial_report_snapshots
* accounting_audit_logs

These are conceptual entities.
Reuse and extend appropriate existing tables rather than duplicating records unnecessarily.
Use database transactions, constraints, exact monetary representations, unique source transaction identifiers and appropriate concurrency controls.
A partially failed accounting operation must never leave an incomplete posted journal.
33. EVENT-DRIVEN ACCOUNTING INTEGRATION
Integrate financial events across the entire Maple application.
Potential events include:

* StudentEnrolled.
* FeeInvoiceGenerated.
* SchoolFeePaymentVerified.
* StudentAdvancePaymentReceived.
* CreditNoteIssued.
* SupplierInvoiceApproved.
* InventoryReceived.
* InventorySold.
* ExpenseApproved.
* PayrollPosted.
* SalaryPaymentSettled.
* AssetCapitalized.
* DepreciationPosted.
* SubscriptionPaymentVerified.
* SubscriptionRevenueEarned.
* TeacherCompensationEarned.
* MarketplaceTransactionCompleted.
* RefundAuthorized.
* PayoutRequested.
* PayoutSettled.
* BankStatementImported.
* ReconciliationCompleted.
* FinancialPeriodClosed.

Use a transactional outbox or equivalent reliable delivery architecture.
Require:

* Idempotent event processing.
* Duplicate prevention.
* Retry handling.
* Failed-event recovery.
* Source transaction references.
* Event versioning.
* Accounting event ordering where required.
* Reconciliation of missing events.

A repeated webhook or retried background job must never create a second financial obligation or duplicate journal.
34. PAYMENT INTEGRATION RELIABILITY
Integrate authorized payment providers using secure server-side APIs.
Require:

* Webhook authenticity verification.
* Provider transaction verification.
* Idempotency.
* Amount validation.
* Currency validation.
* Merchant validation.
* Secure credential storage.
* Replay protection.
* Settlement reconciliation.
* Retry and recovery handling.

Never trust a frontend payment-success message as final proof of payment.
Never store card security codes or unnecessary sensitive card information.
Use provider-hosted or tokenized payment methods where appropriate.
External payment calls and database transactions must be coordinated through a recoverable workflow.
If a provider times out after receiving a payout request, verify the actual provider status before retrying.
Do not risk paying the same beneficiary twice.
35. FINANCIAL SECURITY AND AUDIT
Implement:

* Multi-factor authentication for sensitive finance accounts.
* Step-up authentication for consequential operations.
* Role-based permissions.
* Institution and entity isolation.
* Financial transaction limits.
* Independent authorization.
* Protected audit logs.
* Encryption in transit and at rest.
* Secure document storage.
* Backup and recovery.
* Session management.
* Permission revocation.
* Sensitive financial export controls.

Record:

* Who initiated a transaction.
* Who authorized it.
* What was changed.
* Previous and updated draft values where applicable.
* Transaction date.
* Posting date.
* Device or session reference where appropriate.
* Accounting entity.
* Source transaction.
* Authorization evidence.
* Outcome.

Do not permit administrators, accountants or AI services to delete audit history.
Protect payroll records, bank information, student financial records and tax identifiers.
Do not expose confidential financial information through dashboards, AI responses, notifications, exports or application logs.
36. AUTOMATION PERFORMANCE MEASUREMENT
The objective of approximately 95% routine accounting automation must be measurable.
Implement an Automation Performance Dashboard.
Track:

* Total financial transactions processed.
* Eligible routine transactions.
* Transactions processed without manual intervention.
* Transactions requiring accountant review.
* Automatically reconciled transactions.
* Unmatched transactions.
* Classification corrections.
* Incorrect automatic matches.
* Duplicate transactions prevented.
* Accounting errors detected.
* Processing duration.
* Estimated accountant time saved.
* Outstanding financial exceptions.
* Average exception resolution time.

Define the straight-through processing rate as:
Eligible routine transactions successfully completed without manual intervention divided by total eligible routine transactions multiplied by 100.
Do not count a transaction as automated if an accountant must correct an incorrect result later.
Report mandatory human-controlled operations separately.
Establish a measured baseline of accountant workload before automation.
Evaluate actual time saved using representative workflows.
The 95% target must never be achieved by lowering accounting accuracy, bypassing approval controls or ignoring reconciliation discrepancies.
37. LOCAL DEVELOPMENT DATA AND BACKEND WIRING
Continue Maple's existing mock-data elimination programme.
All accounting pages must consume actual backend APIs.
Move relevant financial demonstration data into the isolated local development database.
Create repeatable and idempotent seed scripts containing:

* Multiple independent institutions.
* Maple's corporate accounting entity.
* Chart of accounts.
* Opening balances.
* Bank accounts.
* Mobile Money accounts.
* Learners.
* Student fee structures.
* Fee invoices.
* Partial payments.
* Advance payments.
* Scholarships.
* Supplier invoices.
* Expenses.
* Payroll records.
* Inventory.
* Fixed assets.
* Loans.
* Budgets.
* Subscription payments.
* Teacher compensation.
* Marketplace transactions.
* Payout obligations.
* Settlement records.
* Bank statements.
* Reconciliation exceptions.

Generate financial transactions through the actual accounting engine.
Do not seed arbitrary trial balances or fabricated financial statements.
Seed legitimate underlying transactions and allow the accounting engine to generate the resulting reports.
Ensure the local database contains realistic interconnected scenarios that enable testing across the entire ERP.
No production data may be modified during development, migration testing or seeding.
Use only controlled sandbox payment functionality.
38. COMPREHENSIVE ACCOUNTING ACCEPTANCE TESTS
Create a formal automated test suite covering every accounting module.
Do not consider functionality complete solely because the application compiles or renders correctly.
38.1 Double-entry accounting tests
Verify:

* Balanced journals are accepted.
* Unbalanced journals are rejected.
* Invalid account codes are rejected.
* Cross-entity postings are rejected.
* Duplicate source transactions are rejected.
* Posted journals cannot be directly edited.
* Posted journals cannot be deleted.
* Reversal journals preserve audit history.
* Closed-period postings are rejected.
* Decimal arithmetic is accurate.
* Concurrent posting operations preserve ledger integrity.

38.2 School fees tests
Verify:

* Automatic term billing.
* Correct class-based fee structures.
* Multiple fee items.
* Approved discounts.
* Scholarships.
* Partial payments.
* Overpayments.
* Advance payments.
* Sponsor payments.
* Multiple children payments.
* Credit notes.
* Refunds.
* Student transfers.
* Learner withdrawals.
* Duplicate billing prevention.
* Student ledger reconciliation.
* Accounts receivable control-account reconciliation.

38.3 Payment and reconciliation tests
Verify:

* Valid payment callbacks.
* Invalid payment callbacks.
* Duplicate webhooks.
* Replayed events.
* Failed payments.
* Pending settlements.
* Batched settlements.
* Net settlements after processing fees.
* Partial payments.
* Unmatched payments.
* Ambiguous references.
* Duplicate statement imports.
* Chargebacks.
* Reversals.
* Bank transfers.
* Inter-account transfers.
* Reconciliation reversals and corrections.

38.4 Procurement and accounts payable tests
Verify:

* Purchase requests.
* Budget validation.
* Purchase orders.
* Goods receipt.
* Invoice matching.
* Duplicate supplier invoices.
* Supplier advances.
* Partial supplier payments.
* Supplier credit notes.
* Expense classification.
* Required payment authorization.
* Accounts payable reconciliation.

38.5 Payroll tests
Verify:

* Active employee selection.
* Correct salary calculations.
* Effective-dated statutory rates.
* Allowances.
* Deductions.
* Employee contributions.
* Employer contributions.
* Staff advances.
* Prorated salaries.
* Terminated employees.
* Payroll journal balancing.
* Payslip generation.
* Duplicate payroll prevention.
* Salary payment reconciliation.
* Statutory liability reconciliation.

38.6 Inventory and asset tests
Verify:

* Inventory receipt.
* Stock issues.
* Stock sales.
* Inventory transfers.
* Inventory valuation.
* Damaged stock.
* Cost of goods sold.
* Asset acquisition.
* Capitalization.
* Depreciation.
* Asset transfer.
* Impairment where applicable.
* Asset disposal.
* Register-to-ledger reconciliation.

38.7 Platform accounting tests
Verify:

* Subscription billing.
* Subscription upgrades.
* Subscription downgrades.
* Annual subscriptions.
* Deferred revenue.
* Periodic revenue recognition.
* Promotional discounts.
* Failed renewals.
* Refunds.
* Institutional billing.
* Teacher earning calculations.
* Unique learner-access compensation rules.
* Live class compensation.
* BYOS 0% platform commission.
* Marketplace accounting.
* Principal-versus-agent posting rules.
* Teacher payable reconciliation.
* Institution settlement reconciliation.
* Failed payouts.
* Duplicate payout prevention.

38.8 Financial statement tests
Verify:

* Trial balance debits equal credits.
* General ledger agrees with source journals.
* Subsidiary ledgers agree with control accounts.
* Statement of financial position balances.
* Profit or loss flows into equity appropriately.
* Cash-flow statement reconciles to cash balances.
* Non-cash transactions are excluded or adjusted appropriately.
* Deferred revenue agrees with supporting schedules.
* Comparative periods are accurate.
* Financial statements respect the selected reporting date.
* Consolidated reports contain only appropriate legal entities.
* Customer school books are excluded from Maple corporate consolidation.

38.9 Security tests
Verify:

* Director has read-only finance access.
* Headteacher has read-only finance access.
* Bursar has appropriate operational permissions.
* Bursar cannot bypass required independent authorization.
* Other school staff cannot access institutional finance.
* Parents cannot access other children's financial records.
* School A cannot access School B's accounting data.
* Platform administrators cannot bypass financial controls.
* Unauthorized financial exports are rejected.
* Direct API manipulation cannot bypass permissions.
* Python cannot perform unauthorized accounting writes.
* AI recommendations cannot initiate unauthorized payments.
* Audit records cannot be deleted.
* Revoked staff permissions are enforced promptly.

39. GOLDEN ACCOUNTING TEST DATASET
Create a controlled accounting test institution with known financial outcomes.
Use a defined accounting scenario with opening balances of zero.
Record the following transactions:

1. Proprietor contributes UGX 10,000,000 in cash or bank.
2. The school invoices learners UGX 12,000,000 for education services fully delivered within the reporting period.
3. Parents pay UGX 8,000,000 against those invoices.
4. The school incurs and pays operating expenses of UGX 3,000,000.
5. The school purchases equipment for UGX 2,000,000 in cash.
6. The school recognizes UGX 200,000 in depreciation.
7. The school receives UGX 5,000,000 in bank borrowing.
8. The school repays UGX 1,000,000 of loan principal.
9. The school pays UGX 300,000 in interest.

Assume no tax expense, no outstanding operating expenses, no transaction fees and no other transactions for this simplified test.
Expected results:

* Cash and bank: UGX 16,700,000.
* Accounts receivable: UGX 4,000,000.
* Equipment cost: UGX 2,000,000.
* Accumulated depreciation: UGX 200,000.
* Net equipment: UGX 1,800,000.
* Total assets: UGX 22,500,000.
* Outstanding bank loan: UGX 4,000,000.
* Contributed equity: UGX 10,000,000.
* Profit for the period: UGX 8,500,000.
* Total equity: UGX 18,500,000.
* Total liabilities and equity: UGX 22,500,000.
* Trial balance debit and credit totals: UGX 26,200,000 each before closing revenue and expense accounts.

Using a test policy that classifies interest paid as operating cash flow:

* Operating cash inflow: UGX 4,700,000.
* Investing cash outflow: UGX 2,000,000.
* Financing cash inflow: UGX 14,000,000.
* Net cash movement: UGX 16,700,000.

Generate the actual trial balance, general ledger, income statement, statement of financial position, cash-flow statement and supporting schedules from these transactions.
Compare the actual results against independently calculated expected results.
Do not change the expected values merely to make failing implementation tests pass.
Add separate golden datasets for subscription revenue recognition, teacher compensation, agency marketplace transactions, tax, payroll, inventory, multi-currency and third-party settlements.
40. COMPLETE END-TO-END ACCEPTANCE JOURNEYS
Journey A — Institution accounting
Execute the following using actual frontend interfaces and backend services:

1. Sign in as an authorized institution administrator.
2. Enroll a learner.
3. Assign the learner to the correct class.
4. Sign in as the bursar.
5. Configure the applicable fee structure.
6. Generate the learner's term invoice.
7. Verify the invoice and journal.
8. Sign in as the parent.
9. View the fee invoice.
10. Make a sandbox payment.
11. Verify payment confirmation.
12. Generate the receipt.
13. Verify the student ledger.
14. Upload or retrieve the corresponding bank statement.
15. Automatically reconcile the payment.
16. Record a supplier invoice.
17. Complete the required procurement and authorization workflow.
18. Process the authorized sandbox supplier payment.
19. Run payroll.
20. Calculate applicable statutory liabilities.
21. Purchase and register an asset.
22. Run depreciation.
23. Generate the trial balance.
24. Generate the general ledger.
25. Generate the income statement.
26. Generate the statement of financial position.
27. Generate the cash-flow statement.
28. Reconcile all supporting ledgers.
29. Sign in as the Director and verify read-only oversight.
30. Sign in as the Headteacher and verify read-only oversight.
31. Sign in as the DOS and verify Finance is inaccessible.
32. Resolve financial exceptions.
33. Run period closing checks.
34. Complete an authorized test financial period close.

Journey B — Maple platform accounting
Execute:

1. Register a controlled learner account.
2. Purchase a subscription through a sandbox payment.
3. Verify the payment.
4. Generate the appropriate invoice and receipt.
5. Record the deferred or earned revenue according to policy.
6. Run the revenue recognition schedule.
7. Open a qualifying recorded lesson.
8. Verify eligible teacher compensation.
9. Repeat access from another device.
10. Confirm duplicate compensation is prevented.
11. Complete a qualifying live class.
12. Calculate applicable teacher earnings.
13. Complete a marketplace transaction.
14. Verify the correct gross or net revenue treatment.
15. Verify third-party payable balances.
16. Complete an approved BYOS transaction.
17. Confirm the approved commission policy.
18. Request a teacher payout.
19. Complete the required authorization workflow.
20. Execute the sandbox payout.
21. Reconcile the payout settlement.
22. Record corporate operating expenditure.
23. Process corporate payroll.
24. Generate corporate accounting reports.
25. Verify customer school funds are not included in Maple revenue.
26. Reconcile all corporate subsidiary ledgers.
27. Generate the complete corporate financial statements.
28. Complete an authorized test financial period close.

Execute failure scenarios in both journeys.
Do not restrict testing to successful transactions.
41. PERFORMANCE AND RELIABILITY TESTING
Test with realistic institution sizes and platform transaction volumes.
Include:

* Large termly invoice batches.
* Simultaneous parent payments.
* Duplicate provider callbacks.
* Concurrent journal posting.
* Large bank statement imports.
* Bulk payroll processing.
* Teacher earnings calculation batches.
* Concurrent payout requests.
* Large general ledger reports.
* Multiple institutions generating reports simultaneously.
* Financial period closing workloads.

Implement appropriate:

* Database indexes.
* Efficient reporting queries.
* Background job queues.
* Incremental accounting processing.
* Transaction batching.
* Caching of non-authoritative report results.
* Read-model optimization.
* Deadlock recovery.
* Retry mechanisms.
* Monitoring.
* Financial event recovery.

A temporary Python analytics failure must not prevent Go from processing otherwise valid routine accounting transactions.
Financial correctness takes priority over transaction speed.
Report measured performance, including throughput, P95 response times, reconciliation duration and error rates.
Do not claim enterprise-level scalability without actual load testing.
42. DISASTER RECOVERY AND BUSINESS CONTINUITY
Implement and test:

* Automated backups.
* Point-in-time recovery where supported.
* Encrypted backup storage.
* Financial event recovery.
* Recovery of interrupted journal batches.
* Recovery of failed payment processing.
* Recovery of interrupted payout operations.
* Recovery of reconciliation jobs.
* Recovery of incomplete financial closing jobs.

Test database restoration in an isolated environment.
After restoration, verify all accounting invariants and reconcile external payment-provider records.
Define and document appropriate recovery time and recovery point objectives.
A backup is not considered verified until a successful restoration test has been completed.
43. IMPLEMENTATION PHASES
Phase 1 — Audit and design
Review all existing financial functionality, database structures, permissions and mock dependencies.
Establish the approved accounting architecture and implementation tracker.
Phase 2 — Core accounting engine
Implement accounting entities, chart of accounts, general ledger, journal posting, accounting periods, control accounts and financial integrity safeguards.
Phase 3 — Institution accounting
Implement school fees, student ledgers, receivables, payables, expenses, procurement, treasury and bank reconciliation.
Phase 4 — Enterprise operational accounting
Implement payroll, inventory, assets, loans, liabilities, budgets and financial closing.
Phase 5 — Platform accounting
Implement subscription accounting, revenue recognition, teacher earnings, marketplace accounting, settlement liabilities and payouts.
Phase 6 — Financial intelligence
Implement Python-powered classification, document analysis, reconciliation recommendations, financial anomaly detection, forecasting and exception management.
Phase 7 — Financial reporting
Implement and verify all financial statements, management reports, statutory schedules and supporting reconciliations.
Phase 8 — User experience and permissions
Complete the Auto Accountant interface, financial dashboards, role-specific menus, approval controls and cross-platform integration.
Phase 9 — Backend wiring and realistic data
Connect all accounting pages to genuine APIs and populate the isolated development database with realistic, interconnected financial transactions.
Phase 10 — Comprehensive validation
Execute all functionality, accounting accuracy, authorization, integration, failure recovery, performance and end-to-end tests.
Phase 11 — Independent accounting review
Prepare the accounting policy documentation, posting-rule catalogue and verified financial statements for review by an appropriately qualified accountant.
Resolve confirmed deficiencies.
Phase 12 — Controlled release preparation
Prepare migration plans, rollback procedures, financial data validation procedures and deployment safeguards.
Commit and push verified implementation milestones to the appropriate authorized development branch.
Do not trigger production deployment or modify production accounting data without separate authorization.
44. FINAL IMPLEMENTATION REPORT
Provide a comprehensive implementation report containing:

* Existing accounting system audit.
* Identified deficiencies.
* Implemented accounting modules.
* Modified frontend pages.
* Implemented and reused APIs.
* Database schema changes.
* Accounting entity architecture.
* Chart-of-accounts templates.
* Accounting policy versions.
* Posting-rule catalogue.
* Financial permission matrix.
* Payment integration status.
* School fees functionality.
* Payroll functionality.
* Inventory and asset functionality.
* Platform subscription accounting.
* Teacher earnings and payout accounting.
* Revenue recognition.
* Marketplace accounting.
* Tax engine functionality.
* Reconciliation automation.
* Financial intelligence functionality.
* Virtual accountant functionality.
* Actual automation rate.
* Classification accuracy.
* Reconciliation accuracy.
* Estimated and measured workload reduction.
* Sample financial statements generated by the actual ERP.
* Golden accounting dataset test results.
* End-to-end functionality test results.
* Security test results.
* Performance test results.
* Disaster recovery test results.
* Desktop and mobile screenshots.
* Unresolved defects.
* Outstanding statutory or accounting policy decisions.
* External integration limitations.
* Git commit references.
* Push and CI status.

Record each test using:

* Test ID.
* Test description.
* Expected result.
* Actual result.
* Supporting evidence.
* Tested platform.
* Pass, Fail, Blocked or Not Run.

Do not mark unexecuted tests as passed.
45. FINAL ACCEPTANCE CRITERIA
The accounting ERP must only be considered complete when:

1. Institution and platform accounting environments operate independently.
2. Every posted financial transaction is balanced.
3. Financial records remain strictly isolated by accounting entity.
4. School fees are automatically billed and accounted for.
5. Student financial ledgers reconcile correctly.
6. Verified payments automatically update financial records.
7. Accounts receivable and payable are fully operational.
8. Bank and Mobile Money reconciliation functions correctly.
9. Procurement and expense workflows function end to end.
10. Payroll calculations and accounting entries are correct.
11. Inventory and fixed assets integrate with the general ledger.
12. Loans and liabilities are accurately accounted for.
13. Subscription revenue is recognized appropriately.
14. Teacher compensation is accurately calculated.
15. Duplicate earnings and payouts are prevented.
16. Marketplace funds are accounted for correctly.
17. Third-party funds are not misrepresented as Maple revenue.
18. Financial statements originate from actual accounting transactions.
19. All financial statements reconcile.
20. Financial reporting supports historical accounting periods.
21. Accounting period closing and locks function correctly.
22. Financial security and role permissions are enforced.
23. Python generates explainable financial intelligence.
24. Go remains the authoritative financial operations engine.
25. Accounting automation is independently measured.
26. All critical end-to-end accounting tests pass.
27. Production financial records remain protected.
28. Unresolved limitations are transparently documented.
29. Applicable external integrations and accounting policies are verified.
30. The accounting system is ready for qualified accounting review and controlled user acceptance testing.

FINAL PROJECT DIRECTIVE
Maple Auto Accountant must become a comprehensive enterprise-grade virtual accountant for private schools and Maple Global Online School itself.
The system must automatically perform routine bookkeeping, invoicing, journal generation, payment allocation, reconciliation, payroll calculations, depreciation, revenue recognition, accounting schedules, financial reporting and financial health checks.
The system must proactively identify missing records, incorrect classifications, unpaid obligations, financial discrepancies, budget risks and unusual transactions.
Accountants should work primarily from a prioritized exception management workspace rather than manually maintaining disconnected financial records.
The objective is approximately 95% automation of eligible routine accounting work, supported by measurable accuracy, reliable internal controls and verifiable financial integrity.
Do not sacrifice accounting accuracy, statutory compliance, auditability or separation of duties to achieve the automation target.
Do not implement superficial accounting dashboards that are disconnected from a genuine general ledger.
Do not leave accounting pages connected to mock APIs.
Do not invent financial balances or financial statements.
Every financial figure must originate from traceable, authorized accounting records.
Every financial transaction must be supported by appropriate evidence.
Every financial statement must reconcile.
Every sensitive financial operation must respect authorization requirements.
Every important workflow must be tested from the user interface through the backend, payment integration, database, accounting engine and final financial report.
Continue implementation systematically until all supported accounting modules function end to end.
One centralized accounting engine.
Independent institutional and corporate financial books.
One authoritative financial transaction system.
One Python-powered financial intelligence service.
Complete double-entry accounting.
Reliable financial statements.
Intelligent accounting automation.
Minimal routine manual work.
Maximum financial accountability.

7. The most important accounting scenarios
Claude Code should independently verify the accounting entries generated by business transactions. Below are examples of the expected posting logic.

These examples assume simplified transactions without tax unless specified, and must be adapted to the approved accounting policy.
Scenario A — School fees paid in installments
A learner is invoiced UGX 1,200,000 and the parent pays UGX 800,000. Assume the education services have already been delivered.
Transaction	Debit	Credit	Amount
Generate invoice	Student receivable	Tuition revenue	1,200,000
Receive payment	Bank	Student receivable	800,000

Fees invoicedUGX 1,200,000

Fees collectedUGX 800,000




66.7% collected
Outstanding student balanceUGX 400,000

The system automatically updates the student account, revenue ledger, bank account and accounts receivable. Where education services have not yet been delivered, the applicable deferred revenue policy should be used instead.
Scenario B — Maple annual subscription revenue
A Premium learner pays UGX 1,800,000 for 12 months, assuming no annual discount in this simplified example.
Transaction	Debit	Credit	Amount (UGX)
Receive annual payment	Bank	Deferred revenue	1,800,000
Recognize first month	Deferred revenue	Subscription revenue	150,000
Recognize second month	Deferred revenue	Subscription revenue	150,000

Subscription revenue recognition simulator
Annual payment received: UGX 1,800,000Completed service months
4 of 12

0
6 months
12








Recognized revenue
UGX 600,000


Deferred revenue
UGX 1,200,000


Cash receivedUGX 1,800,000
Cash remains unchanged by the revenue recognition entry itself. The liability decreases as Maple earns the revenue by providing the subscription service.
This distinction will be extremely important when Maple starts selling thousands of annual subscriptions.
Scenario C — Teacher recorded lesson earnings
Assuming the approved rate is UGX 500 per qualifying unique learner per recorded lesson per calendar month:
Teacher compensation calculator
Unique qualifying learners per lesson

Recorded lessons


Compensation rate
UGX 500


Calculated teacher compensationUGX 5,100,000
Debit: Teacher compensation expense	5,100,000
Credit: Teacher earnings payable	5,100,000

Simplified example assuming the same qualifying learner count for each lesson. Production calculations must use individual deduplicated access events.
When the teacher is paid, Maple debits the teacher payable and credits the applicable bank or settlement account. It must not recognize the compensation expense a second time.
8. Automated financial intelligence
The Python engine should continuously analyze the financial position of each authorized institution and Maple itself.

Cash-flow intelligence
Predict potential cash shortages before they happen and identify upcoming financial obligations.


School fee collection intelligence
Forecast collections, identify overdue accounts and recommend appropriate payment follow-ups.


Expense intelligence
Identify unusual expenditure, changing cost patterns and budget overruns.


Payroll intelligence
Detect abnormal salary changes, duplicate payments and unexpected staffing cost increases.


Reconciliation intelligence
Match bank, Mobile Money and payment-provider transactions against accounting records.


Profitability intelligence
Analyze school programmes, campuses, Maple subscription tiers and commercial activities.


Financial risk intelligence
Identify suspicious transaction patterns, accounting discrepancies and internal control weaknesses.


Financial closing intelligence
Continuously prepare accounting records for monthly, termly and annual closing.


9. Additional platform financial intelligence
Maple's own corporate accounting dashboard should also provide SaaS and marketplace performance indicators that would not ordinarily appear in a school accounting system.
Metric	Purpose
Monthly Recurring Revenue (MRR)	Monitor recurring subscription revenue run rate
Annual Recurring Revenue (ARR)	Estimate annualized recurring revenue run rate
Average Revenue Per User	Understand learner monetization
Customer Acquisition Cost	Measure the cost of acquiring paying customers
Customer Lifetime Value	Estimate long-term customer economics
Subscription churn	Understand customer retention
Gross margin	Determine profitability after applicable direct costs
Teacher compensation cost	Understand educational delivery costs
Infrastructure cost per learner	Monitor hosting, streaming and infrastructure efficiency
Marketplace gross transaction value	Measure marketplace activity separately from Maple revenue
Platform commission revenue	Measure actual marketplace commissions earned
Cash burn rate	Monitor operating cash consumption
Cash runway	Estimate how long available unrestricted cash can sustain operations
Deferred revenue	Identify subscription amounts not yet earned
Teacher payables	Monitor outstanding obligations to educators
Institution settlement liabilities	Monitor funds owed to participating institutions

These indicators should be calculated from actual transactions and clearly defined analytical policies. MRR, ARR, forecasts and other management metrics must remain distinguishable from statutory accounting revenue and financial statement balances.
10. Financial forecasting
Illustrative cash-flow forecast
Institution financial planning · UGX millions
Expected collectionsExpected payments

03570105140JanFebMarAprMayJunJulAugSepOctNovDec










      





Financial insight
Expected collections are below scheduled payments in April, July, August, November and December. The treasury forecast should determine whether available unrestricted cash can cover these differences.


This is particularly useful for private schools because revenue collections may be concentrated at the beginning of academic terms, while salaries and operating expenses continue throughout the year.
11. Recommended technology responsibilities
Component	Technology
Double-entry accounting engine	Go
General ledger	Go
Financial transaction processing	Go
Payment processing	Go
Payroll calculations and posting	Go
Tax rule execution	Go
Subscription billing	Go
Teacher payout operations	Go
Financial authorization	Go
Authoritative database writes	Go
Financial document analysis	Python
Intelligent expense classification	Python
Reconciliation recommendations	Python
Anomaly detection	Python
Financial forecasting	Python
Financial performance analytics	Python
Virtual accountant intelligence	Python with controlled Go interfaces
Financial database	Existing transactional database
Reliable financial event processing	Transactional outbox and appropriate messaging infrastructure
Desktop and mobile web	Existing Maple web architecture
iPhone and Android	React Native with Expo

12. The ultimate operating experience
The bursar should ideally sign in every morning and receive a summary like this:

Good morning, Grace.
Maple Auto Accountant · Daily financial briefing

I have processed today's routine financial transactions and updated your accounting records.

School fee payments recorded

148

Digital receipts generated

148

Payments automatically reconciled

142

Supplier invoices classified

24

Recurring journal entries posted

16

Unbalanced posted journals

0


Items requiring your attention
 Six payments could not be confidently matched to student accounts.

 Two supplier invoices require independent authorization.

 Payroll is approaching its scheduled processing date.

 Projected cash balances should be reviewed against next month's expenditure commitments.
Review financial exceptions


Illustrative daily briefing generated from the proposed accounting automation engine.That is the experience I would aim for: the human accountant acts as a financial controller, reviewer and decision-maker, while Maple performs the repetitive accounting work.

Maple Auto Accountant should eventually become one of the strongest selling points for institutions adopting Maple Online School. Schools would not only receive a complete digital learning platform but also an integrated school management system and an intelligent accounting ERP.

The 95% automation target, financial policies and proposed implementation architecture require validation against real workflows, applicable regulations and qualified accounting review. I have written the implementation specification, but have not inspected the existing repository, executed the accounting tests or verified that these functionalities have already been implemented.