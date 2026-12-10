-- A school's books (migration 00127): its chart of accounts and the journal entries its bursar writes by hand.
-- Balances are each account's opening (brought forward) plus everything posted to the ledger, by a day when asked.

-- ---- chart of accounts ------------------------------------------------------------------------------------------

-- name: ChartAccounts :many
SELECT a.id, a.code, a.name, a.kind, a.sub, a.status, a.description, a.is_bank, COALESCE(a.role, '')::text AS role,
       a.opening_minor, COALESCE(p.code, '')::text AS parent, a.created_at, a.updated_at,
       COALESCE(cu.full_name, '')::text AS created_by,
       COALESCE(e.debit, 0)::bigint AS debit_minor, COALESCE(e.credit, 0)::bigint AS credit_minor,
       (COALESCE(e.n, 0) > 0 OR EXISTS (SELECT 1 FROM fin_manual_lines l WHERE l.account_id = a.id))::boolean AS used
FROM fin_accounts a
LEFT JOIN fin_accounts p ON p.id = a.parent_id
LEFT JOIN accounts_user cu ON cu.id = a.created_by
LEFT JOIN (SELECT en.account_id, sum(en.debit_minor) AS debit, sum(en.credit_minor) AS credit, count(*) AS n
           FROM fin_entries en JOIN fin_journals j ON j.id = en.journal_id
           WHERE j.school_id = sqlc.arg(school_id)
             AND (sqlc.narg(as_of)::date IS NULL
                  OR j.created_at < (sqlc.narg(as_of)::date + 1)::timestamp AT TIME ZONE 'Africa/Kampala')
           GROUP BY en.account_id) e ON e.account_id = a.id
WHERE a.school_id = sqlc.arg(school_id)
-- In the order the school set them up, so its sub-categories keep that order; pages sort the accounts by code.
ORDER BY a.id;

-- name: AccountMonthEnds :many
-- What had been posted to the account by the end of each month of the year, in Kampala time.
SELECT m.month::int AS month,
       COALESCE(sum(en.debit_minor), 0)::bigint AS debit_minor, COALESCE(sum(en.credit_minor), 0)::bigint AS credit_minor
FROM generate_series(1, 12) AS m(month)
LEFT JOIN (fin_entries en JOIN fin_journals j ON j.id = en.journal_id)
       ON en.account_id = sqlc.arg(account_id)
      AND j.created_at < (make_date(sqlc.arg(year)::int, m.month, 1) + interval '1 month')::timestamp AT TIME ZONE 'Africa/Kampala'
GROUP BY m.month
ORDER BY m.month;

-- name: AccountGroups :many
SELECT kind, name FROM fin_account_groups WHERE school_id = $1 ORDER BY kind, name;

-- name: AccountLog :many
SELECT l.line, COALESCE(u.full_name, '')::text AS actor, l.at, COALESCE(a.code, '')::text AS account
FROM fin_account_log l LEFT JOIN accounts_user u ON u.id = l.actor_id LEFT JOIN fin_accounts a ON a.id = l.account_id
WHERE l.school_id = $1 ORDER BY l.at DESC, l.id DESC LIMIT 200;

-- name: SchoolAccount :one
SELECT a.id, a.code, a.name, a.kind, a.sub, a.status, a.description, COALESCE(a.role, '')::text AS role, a.parent_id, a.opening_minor
FROM fin_accounts a WHERE a.school_id = sqlc.arg(school_id) AND a.id = sqlc.arg(id);

-- name: AccountByCode :one
SELECT id, kind, status FROM fin_accounts WHERE school_id = $1 AND code = $2;

-- name: CreateBookAccount :one
INSERT INTO fin_accounts (school_id, code, name, kind, sub, parent_id, description, opening_minor, is_bank, created_by)
VALUES (sqlc.arg(school_id), sqlc.arg(code), sqlc.arg(name), sqlc.arg(kind), sqlc.arg(sub), sqlc.narg(parent_id),
        sqlc.arg(description), sqlc.arg(opening_minor), sqlc.arg(is_bank), sqlc.narg(created_by))
ON CONFLICT (school_id, code) DO NOTHING
RETURNING id;

-- name: UpdateBookAccount :exec
UPDATE fin_accounts SET name = sqlc.arg(name), sub = sqlc.arg(sub), parent_id = sqlc.narg(parent_id),
       description = sqlc.arg(description), status = sqlc.arg(status), updated_at = now()
WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id);

-- name: AccountInUse :one
-- Whether anything hangs on the account: ledger entries, draft lines or sub-accounts.
SELECT (EXISTS (SELECT 1 FROM fin_entries en WHERE en.account_id = sqlc.arg(id)::bigint)
    OR EXISTS (SELECT 1 FROM fin_manual_lines ml WHERE ml.account_id = sqlc.arg(id)::bigint))::boolean AS used,
       EXISTS (SELECT 1 FROM fin_accounts ch WHERE ch.parent_id = sqlc.arg(id)::bigint)::boolean AS has_children;

-- name: DeleteBookAccount :exec
DELETE FROM fin_accounts WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id);

-- name: AddAccountGroup :exec
INSERT INTO fin_account_groups (school_id, kind, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING;

-- name: LogAccountChange :exec
INSERT INTO fin_account_log (school_id, account_id, actor_id, line) VALUES ($1, $2, $3, $4);

-- ---- journal entries ---------------------------------------------------------------------------------------------

-- name: NextEntryNumber :one
SELECT (COALESCE(max(number), 1000) + 1)::int AS number FROM fin_manual_entries WHERE school_id = $1;

-- name: CreateManualEntry :one
INSERT INTO fin_manual_entries (school_id, number, entry_date, description, notes, recurring, reverses_id, created_by)
VALUES (sqlc.arg(school_id), sqlc.arg(number), sqlc.arg(entry_date), sqlc.arg(description), sqlc.arg(notes),
        sqlc.arg(recurring), sqlc.narg(reverses_id), sqlc.arg(created_by))
RETURNING id;

-- name: UpdateManualEntry :exec
UPDATE fin_manual_entries SET entry_date = sqlc.arg(entry_date), description = sqlc.arg(description),
       notes = sqlc.arg(notes), recurring = sqlc.arg(recurring),
       approved_by = NULL, approved_at = NULL, rejected_by = NULL, rejected_at = NULL, rejection = ''
WHERE id = sqlc.arg(id) AND status = 'draft';

-- name: AddManualLine :exec
INSERT INTO fin_manual_lines (entry_id, account_id, debit_minor, credit_minor) VALUES ($1, $2, $3, $4);

-- name: ClearManualLines :exec
DELETE FROM fin_manual_lines WHERE entry_id = $1;

-- name: LockManualEntry :one
SELECT id, number, entry_date, description, status, journal_id, created_by, approved_by
FROM fin_manual_entries WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id) FOR UPDATE;

-- name: ManualEntryReversed :one
SELECT EXISTS (SELECT 1 FROM fin_manual_entries WHERE reverses_id = $1)::boolean AS reversed;

-- name: ManualEntryLines :many
SELECT l.account_id, a.code, a.status, l.debit_minor, l.credit_minor
FROM fin_manual_lines l JOIN fin_accounts a ON a.id = l.account_id
WHERE l.entry_id = $1 ORDER BY l.id;

-- name: MarkEntryPosted :exec
UPDATE fin_manual_entries SET status = 'posted', posted_by = sqlc.arg(posted_by), posted_at = now(), journal_id = sqlc.arg(journal_id)
WHERE id = sqlc.arg(id);

-- name: ManualEntries :many
SELECT e.id, e.number, e.entry_date, e.description, e.notes, e.status, e.recurring, e.created_at, e.posted_at,
       COALESCE(cu.full_name, '')::text AS created_by, COALESCE(pu.full_name, '')::text AS posted_by,
       COALESCE(r.number, 0)::int AS reverses, COALESCE(rb.number, 0)::int AS reversed_by,
       COALESCE(au.full_name, '')::text AS approved_by, e.approved_at,
       COALESCE(ju.full_name, '')::text AS rejected_by, e.rejection
FROM fin_manual_entries e
LEFT JOIN accounts_user cu ON cu.id = e.created_by
LEFT JOIN accounts_user pu ON pu.id = e.posted_by
LEFT JOIN accounts_user au ON au.id = e.approved_by
LEFT JOIN accounts_user ju ON ju.id = e.rejected_by
LEFT JOIN fin_manual_entries r ON r.id = e.reverses_id
LEFT JOIN fin_manual_entries rb ON rb.reverses_id = e.id
WHERE e.school_id = $1
ORDER BY e.entry_date DESC, e.number DESC;

-- name: SchoolManualLines :many
SELECT l.entry_id, a.code, l.debit_minor, l.credit_minor
FROM fin_manual_lines l JOIN fin_manual_entries e ON e.id = l.entry_id JOIN fin_accounts a ON a.id = l.account_id
WHERE e.school_id = $1 ORDER BY l.entry_id, l.id;

-- ---- terms --------------------------------------------------------------------------------------------------------

-- name: BooksTerm :one
SELECT id, start_date, end_date FROM scheduling_academicterm WHERE institution_id = sqlc.arg(school_id) AND id = sqlc.arg(id);

-- name: BooksOpenTerm :one
-- The term the books open on: the one under way, else the active one, else the latest.
SELECT id, start_date, end_date FROM scheduling_academicterm WHERE institution_id = $1
ORDER BY (current_date BETWEEN start_date AND end_date) DESC, is_active DESC, start_date DESC LIMIT 1;

-- name: BooksTermBefore :one
SELECT id, start_date, end_date FROM scheduling_academicterm
WHERE institution_id = sqlc.arg(school_id) AND end_date < sqlc.arg(before)::date
ORDER BY end_date DESC LIMIT 1;

-- name: JournalsBroughtForward :many
SELECT measure, amount FROM school_brought_forward WHERE school_id = $1 AND page = 'journals' AND term_id = $2;

-- ---- accounting overview ----------------------------------------------------------------------------------------

-- name: BooksFlows :one
-- What the school earned and spent between two days (Kampala time), from its income and expense accounts.
SELECT COALESCE(sum(en.credit_minor - en.debit_minor) FILTER (WHERE a.kind = 'income'), 0)::bigint AS income_minor,
       COALESCE(sum(en.debit_minor - en.credit_minor) FILTER (WHERE a.kind = 'expense'), 0)::bigint AS expenses_minor
FROM fin_entries en
JOIN fin_journals j ON j.id = en.journal_id
JOIN fin_accounts a ON a.id = en.account_id
WHERE j.school_id = sqlc.arg(school_id) AND a.kind IN ('income', 'expense')
  AND j.created_at >= sqlc.arg(from_day)::date::timestamp AT TIME ZONE 'Africa/Kampala'
  AND j.created_at < (sqlc.arg(to_day)::date + 1)::timestamp AT TIME ZONE 'Africa/Kampala';

-- name: BooksMonthFlows :many
-- Each month of the year's income and expenses, in Kampala time.
SELECT m.month::int AS month,
       COALESCE(sum(en.credit_minor - en.debit_minor) FILTER (WHERE a.kind = 'income'), 0)::bigint AS income_minor,
       COALESCE(sum(en.debit_minor - en.credit_minor) FILTER (WHERE a.kind = 'expense'), 0)::bigint AS expenses_minor
FROM generate_series(1, 12) AS m(month)
LEFT JOIN (fin_entries en
           JOIN fin_journals j ON j.id = en.journal_id
           JOIN fin_accounts a ON a.id = en.account_id AND a.kind IN ('income', 'expense'))
       ON j.school_id = sqlc.arg(school_id)
      AND j.created_at >= make_date(sqlc.arg(year)::int, m.month, 1)::timestamp AT TIME ZONE 'Africa/Kampala'
      AND j.created_at < (make_date(sqlc.arg(year)::int, m.month, 1) + interval '1 month')::timestamp AT TIME ZONE 'Africa/Kampala'
GROUP BY m.month
ORDER BY m.month;

-- name: BroughtForwardFor :many
-- A page's figures brought forward from before Maple kept the school's books, by measure, over all its terms.
SELECT measure, amount, term_id FROM school_brought_forward WHERE school_id = sqlc.arg(school_id) AND page = sqlc.arg(page);

-- ---- vendor bills (migration 00128) -----------------------------------------------------------------------------

-- name: SchoolBills :many
SELECT b.id, b.number, b.vendor, b.description, a.code AS account, a.name AS account_name, b.amount_minor,
       b.bill_date, b.due_on, b.status, b.created_at, b.approved_at, b.paid_at, b.supplier_id, b.supplier_invoice, b.paid_minor,
       COALESCE(ab.full_name, '')::text AS approved_by
FROM fin_bills b JOIN fin_accounts a ON a.id = b.account_id LEFT JOIN accounts_user ab ON ab.id = b.approved_by
WHERE b.school_id = $1
ORDER BY b.number DESC;

-- name: CreateBill :one
INSERT INTO fin_bills (school_id, number, vendor, description, account_id, amount_minor, bill_date, due_on, status, created_by,
                       supplier_id, supplier_invoice)
VALUES (sqlc.arg(school_id), (SELECT COALESCE(max(number), 0) + 1 FROM fin_bills WHERE school_id = sqlc.arg(school_id)),
        sqlc.arg(vendor), sqlc.arg(description), sqlc.arg(account_id), sqlc.arg(amount_minor), sqlc.arg(bill_date),
        sqlc.arg(due_on), sqlc.arg(status), sqlc.narg(created_by), sqlc.narg(supplier_id), sqlc.arg(supplier_invoice))
ON CONFLICT DO NOTHING
RETURNING id;

-- name: LockBill :one
SELECT id, number, vendor, account_id, amount_minor, status, created_by, paid_minor FROM fin_bills
WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id) FOR UPDATE;

-- name: MarkBillApproved :exec
UPDATE fin_bills SET status = 'approved', approved_by = sqlc.narg(by), approved_at = now(), approve_journal_id = sqlc.arg(journal_id)
WHERE id = sqlc.arg(id);

-- name: AddBillPayment :exec
INSERT INTO fin_bill_payments (bill_id, amount_minor, account_id, journal_id, paid_by)
VALUES (sqlc.arg(bill_id), sqlc.arg(amount_minor), sqlc.arg(account_id), sqlc.arg(journal_id), sqlc.narg(by));

-- name: MarkBillPaid :exec
-- Adds a payment to the bill; the one that clears it marks it paid.
UPDATE fin_bills SET paid_minor = paid_minor + sqlc.arg(amount_minor),
    status = CASE WHEN paid_minor + sqlc.arg(amount_minor) = amount_minor THEN 'paid' ELSE 'part_paid' END,
    paid_by = CASE WHEN paid_minor + sqlc.arg(amount_minor) = amount_minor THEN sqlc.narg(by)::bigint END,
    paid_at = CASE WHEN paid_minor + sqlc.arg(amount_minor) = amount_minor THEN now() END,
    pay_journal_id = CASE WHEN paid_minor + sqlc.arg(amount_minor) = amount_minor THEN sqlc.arg(journal_id)::bigint END
WHERE id = sqlc.arg(id);

-- ---- bank statements and reconciliation (migration 00129) -------------------------------------------------------

-- name: BankStatements :many
SELECT s.id, a.id AS account_id, a.code AS account, a.name AS account_name, s.label, s.month, s.closing_minor, s.reconciled_at,
       count(l.id)::int AS lines, count(l.entry_id)::int AS matched,
       COALESCE(sum(abs(l.amount_minor)) FILTER (WHERE l.entry_id IS NULL), 0)::bigint AS unreconciled_minor
FROM fin_bank_statements s
JOIN fin_accounts a ON a.id = s.account_id
LEFT JOIN fin_bank_lines l ON l.statement_id = s.id
WHERE s.school_id = $1
GROUP BY s.id, a.id
ORDER BY s.month DESC, a.code;

-- name: AccountBalanceAt :one
-- An account's balance on its normal side at the end of a day, Kampala time.
SELECT a.kind, a.opening_minor,
       COALESCE(sum(en.debit_minor), 0)::bigint AS debit_minor, COALESCE(sum(en.credit_minor), 0)::bigint AS credit_minor
FROM fin_accounts a
LEFT JOIN (fin_entries en JOIN fin_journals j ON j.id = en.journal_id)
       ON en.account_id = a.id AND j.created_at < (sqlc.arg(day)::date + 1)::timestamp AT TIME ZONE 'Africa/Kampala'
WHERE a.id = sqlc.arg(account_id)
GROUP BY a.id;

-- name: CreateBankStatement :one
INSERT INTO fin_bank_statements (school_id, account_id, month, label, closing_minor, created_by)
VALUES (sqlc.arg(school_id), sqlc.arg(account_id), sqlc.arg(month), sqlc.arg(label), sqlc.arg(closing_minor), sqlc.narg(created_by))
ON CONFLICT (school_id, account_id, month) DO NOTHING
RETURNING id;

-- name: AddBankLine :exec
INSERT INTO fin_bank_lines (statement_id, line_date, description, amount_minor) VALUES ($1, $2, $3, $4);

-- name: LockBankStatement :one
SELECT id, account_id FROM fin_bank_statements WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id) FOR UPDATE;

-- name: UnmatchedBankLines :many
SELECT id, line_date, amount_minor FROM fin_bank_lines WHERE statement_id = $1 AND entry_id IS NULL ORDER BY line_date, id;

-- name: UnmatchedAccountEntries :many
-- The account's ledger entries between two days (Kampala time) that no statement line has matched yet.
SELECT en.id, (j.created_at AT TIME ZONE 'Africa/Kampala')::date AS day, en.debit_minor, en.credit_minor
FROM fin_entries en JOIN fin_journals j ON j.id = en.journal_id
WHERE en.account_id = sqlc.arg(account_id)
  AND j.created_at >= sqlc.arg(from_day)::date::timestamp AT TIME ZONE 'Africa/Kampala'
  AND j.created_at < (sqlc.arg(to_day)::date + 1)::timestamp AT TIME ZONE 'Africa/Kampala'
  AND NOT EXISTS (SELECT 1 FROM fin_bank_lines l WHERE l.entry_id = en.id)
ORDER BY j.created_at, en.id;

-- name: MatchBankLine :exec
UPDATE fin_bank_lines SET entry_id = sqlc.arg(entry_id) WHERE id = sqlc.arg(id);

-- name: MarkStatementReconciled :exec
UPDATE fin_bank_statements SET reconciled_at = now() WHERE id = $1;

-- ---- budgets (migration 00129) ----------------------------------------------------------------------------------

-- name: TermBudget :many
-- Each budgeted expense account with what the term spent from it.
SELECT a.code AS account, a.name AS account_name, b.amount_minor,
       COALESCE((SELECT sum(en.debit_minor - en.credit_minor) FROM fin_entries en JOIN fin_journals j ON j.id = en.journal_id
                 WHERE en.account_id = a.id
                   AND j.created_at >= sqlc.arg(from_day)::date::timestamp AT TIME ZONE 'Africa/Kampala'
                   AND j.created_at < (sqlc.arg(to_day)::date + 1)::timestamp AT TIME ZONE 'Africa/Kampala'), 0)::bigint AS spent_minor
FROM fin_budgets b JOIN fin_accounts a ON a.id = b.account_id
WHERE b.school_id = sqlc.arg(school_id) AND b.term_id = sqlc.arg(term_id)
ORDER BY a.code;

-- name: ClearTermBudget :exec
DELETE FROM fin_budgets WHERE school_id = $1 AND term_id = $2;

-- name: SetBudgetLine :exec
INSERT INTO fin_budgets (school_id, term_id, account_id, amount_minor) VALUES ($1, $2, $3, $4)
ON CONFLICT (school_id, term_id, account_id) DO UPDATE SET amount_minor = EXCLUDED.amount_minor;

-- ---- financial reports ------------------------------------------------------------------------------------------

-- name: LedgerLines :many
-- Every ledger line between two days (Kampala time), in the order it was posted, for the reports.
SELECT en.account_id, j.id AS journal_id, (j.created_at AT TIME ZONE 'Africa/Kampala')::date AS day, j.reference, j.memo,
       en.debit_minor, en.credit_minor
FROM fin_entries en JOIN fin_journals j ON j.id = en.journal_id
WHERE j.school_id = sqlc.arg(school_id)
  AND j.created_at >= sqlc.arg(from_day)::date::timestamp AT TIME ZONE 'Africa/Kampala'
  AND j.created_at < (sqlc.arg(to_day)::date + 1)::timestamp AT TIME ZONE 'Africa/Kampala'
ORDER BY j.created_at, j.id, en.id;

-- name: SchoolEntryFiles :many
SELECT id, entry_id, name, size_bytes FROM fin_entry_files WHERE school_id = $1 ORDER BY id;

-- name: AddEntryFile :one
INSERT INTO fin_entry_files (school_id, entry_id, name, content_type, size_bytes, blob_key, created_by)
VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id;

-- name: EntryFile :one
SELECT f.name, f.content_type, f.blob_key FROM fin_entry_files f
WHERE f.id = @id AND f.entry_id = @entry_id AND f.school_id = @school_id;

-- name: SchoolEntryExists :one
SELECT EXISTS (SELECT 1 FROM fin_manual_entries WHERE id = @id AND school_id = @school_id);

-- name: ApproveManualEntry :exec
UPDATE fin_manual_entries SET approved_by = sqlc.arg(by), approved_at = now(), rejected_by = NULL, rejected_at = NULL, rejection = ''
WHERE id = sqlc.arg(id) AND status = 'draft';

-- name: RejectManualEntry :exec
UPDATE fin_manual_entries SET rejected_by = sqlc.arg(by), rejected_at = now(), rejection = sqlc.arg(reason), approved_by = NULL, approved_at = NULL
WHERE id = sqlc.arg(id) AND status = 'draft';

-- name: FinanceSettings :one
SELECT approval_threshold_minor FROM fin_settings WHERE school_id = $1;

-- name: SetFinanceSettings :exec
INSERT INTO fin_settings (school_id, approval_threshold_minor, updated_by) VALUES ($1, $2, $3)
ON CONFLICT (school_id) DO UPDATE SET approval_threshold_minor = EXCLUDED.approval_threshold_minor,
    updated_by = EXCLUDED.updated_by, updated_at = now();
