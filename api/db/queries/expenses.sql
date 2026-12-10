-- ---- expenses and other income (migration 00137) ------------------------------------------------------------------

-- name: SchoolExpenses :many
SELECT x.id, x.number, x.spent_on, a.code AS account, a.name AS account_name, x.description, x.amount_minor, x.method,
       pf.code AS paid_from, pf.name AS paid_from_name, x.supplier_id, x.payee, x.department, x.campus, x.repeat, x.status,
       COALESCE(x.receipt_name, '')::text AS receipt, x.created_by, x.approved_at, x.rejection,
       COALESCE(ab.full_name, '')::text AS approved_by, COALESCE(rb.full_name, '')::text AS rejected_by,
       COALESCE(cb.full_name, '')::text AS created_by_name, x.posted_at, x.created_at
FROM fin_expenses x
JOIN fin_accounts a ON a.id = x.account_id JOIN fin_accounts pf ON pf.id = x.paid_from
LEFT JOIN accounts_user ab ON ab.id = x.approved_by LEFT JOIN accounts_user rb ON rb.id = x.rejected_by
LEFT JOIN accounts_user cb ON cb.id = x.created_by
WHERE x.school_id = $1
ORDER BY x.number DESC;

-- name: CreateExpense :one
INSERT INTO fin_expenses (school_id, number, spent_on, account_id, description, amount_minor, method, paid_from, supplier_id,
                          payee, department, campus, repeat, status, created_by)
VALUES (sqlc.arg(school_id), (SELECT COALESCE(max(number), 0) + 1 FROM fin_expenses WHERE school_id = sqlc.arg(school_id)),
        sqlc.arg(spent_on), sqlc.arg(account_id), sqlc.arg(description), sqlc.arg(amount_minor), sqlc.arg(method),
        sqlc.arg(paid_from), sqlc.narg(supplier_id), sqlc.arg(payee), sqlc.arg(department), sqlc.arg(campus),
        sqlc.arg(repeat), sqlc.arg(status), sqlc.narg(created_by))
RETURNING id;

-- name: LockExpense :one
SELECT x.id, x.number, x.spent_on, x.account_id, x.description, x.amount_minor, x.method, x.paid_from, x.supplier_id, x.payee,
       x.department, x.campus, x.repeat, x.status, x.created_by, x.approved_by, a.status AS account_status, pf.status AS paid_from_status
FROM fin_expenses x JOIN fin_accounts a ON a.id = x.account_id JOIN fin_accounts pf ON pf.id = x.paid_from
WHERE x.school_id = sqlc.arg(school_id) AND x.id = sqlc.arg(id) FOR UPDATE OF x;

-- name: ApproveExpense :exec
UPDATE fin_expenses SET status = 'approved', approved_by = sqlc.narg(by), approved_at = now() WHERE id = sqlc.arg(id);

-- name: RejectExpense :exec
UPDATE fin_expenses SET status = 'rejected', rejected_by = sqlc.narg(by), rejected_at = now(), rejection = sqlc.arg(reason)
WHERE id = sqlc.arg(id);

-- name: PostExpense :exec
UPDATE fin_expenses SET status = 'posted', posted_by = sqlc.narg(by), posted_at = now(), journal_id = sqlc.arg(journal_id)
WHERE id = sqlc.arg(id);

-- name: SetExpenseReceipt :execrows
UPDATE fin_expenses SET receipt_name = sqlc.arg(name), receipt_type = sqlc.arg(content_type), receipt_size = sqlc.arg(size_bytes),
    receipt_key = sqlc.arg(blob_key)
WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id);

-- name: ExpenseReceipt :one
SELECT COALESCE(receipt_name, '')::text AS name, COALESCE(receipt_type, '')::text AS content_type, COALESCE(receipt_key, '')::text AS blob_key
FROM fin_expenses WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id);

-- name: SchoolIncome :many
SELECT i.id, i.number, i.received_on, a.code AS account, a.name AS account_name, i.source, i.payer, i.description,
       i.amount_minor, r.code AS received_in, r.name AS received_in_name, i.reference, i.restricted, i.created_at
FROM fin_income i JOIN fin_accounts a ON a.id = i.account_id JOIN fin_accounts r ON r.id = i.received_in
WHERE i.school_id = $1
ORDER BY i.number DESC;

-- name: CreateIncome :one
INSERT INTO fin_income (school_id, number, received_on, account_id, source, payer, description, amount_minor, received_in,
                        reference, restricted, journal_id, created_by)
VALUES (sqlc.arg(school_id), (SELECT COALESCE(max(number), 0) + 1 FROM fin_income WHERE school_id = sqlc.arg(school_id)),
        sqlc.arg(received_on), sqlc.arg(account_id), sqlc.arg(source), sqlc.arg(payer), sqlc.arg(description),
        sqlc.arg(amount_minor), sqlc.arg(received_in), sqlc.arg(reference), sqlc.arg(restricted), sqlc.arg(journal_id),
        sqlc.narg(created_by))
RETURNING id;
