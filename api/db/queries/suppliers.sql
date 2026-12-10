-- ---- suppliers and payables (migration 00136) ---------------------------------------------------------------------

-- name: SchoolSuppliers :many
SELECT s.id, s.name, s.contact, s.phone, s.email, s.address, s.terms_days, s.status,
       count(b.id)::int AS bills,
       COALESCE(sum(b.amount_minor - b.paid_minor) FILTER (WHERE b.status IN ('approved', 'part_paid')), 0)::bigint AS balance_minor
FROM fin_suppliers s LEFT JOIN fin_bills b ON b.supplier_id = s.id
WHERE s.school_id = $1
GROUP BY s.id
ORDER BY lower(s.name);

-- name: SchoolSupplier :one
SELECT id, name, contact, phone, email, address, terms_days, status FROM fin_suppliers
WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id);

-- name: CreateSupplier :one
INSERT INTO fin_suppliers (school_id, name, contact, phone, email, address, terms_days, created_by)
VALUES (sqlc.arg(school_id), sqlc.arg(name), sqlc.arg(contact), sqlc.arg(phone), sqlc.arg(email), sqlc.arg(address),
        sqlc.arg(terms_days), sqlc.narg(created_by))
ON CONFLICT DO NOTHING
RETURNING id;

-- name: UpdateSupplier :execrows
UPDATE fin_suppliers AS f SET name = sqlc.arg(name), contact = sqlc.arg(contact), phone = sqlc.arg(phone), email = sqlc.arg(email),
    address = sqlc.arg(address), terms_days = sqlc.arg(terms_days), status = sqlc.arg(status)
WHERE f.school_id = sqlc.arg(school_id) AND f.id = sqlc.arg(id)
  AND NOT EXISTS (SELECT 1 FROM fin_suppliers o WHERE o.school_id = sqlc.arg(school_id) AND o.id <> sqlc.arg(id)
                  AND lower(o.name) = lower(sqlc.arg(name)));

-- name: SupplierStatement :many
-- What the school owes a supplier, bill by bill and payment by payment: approved bills charge it, payments clear it.
SELECT 'bill'::text AS kind, b.bill_date AS day, b.id AS sort_id,
       CASE WHEN b.supplier_invoice <> '' THEN b.supplier_invoice ELSE 'B-' || lpad(b.number::text, 4, '0') END::text AS reference,
       b.description, b.amount_minor AS charge_minor, 0::bigint AS paid_minor
FROM fin_bills b
WHERE b.school_id = sqlc.arg(school_id) AND b.supplier_id = sqlc.arg(supplier_id) AND b.approve_journal_id IS NOT NULL
UNION ALL
SELECT 'payment', (p.paid_at AT TIME ZONE 'Africa/Kampala')::date, p.id,
       'B-' || lpad(b.number::text, 4, '0'), 'Payment from ' || a.name, 0::bigint, p.amount_minor
FROM fin_bill_payments p JOIN fin_bills b ON b.id = p.bill_id JOIN fin_accounts a ON a.id = p.account_id
WHERE b.school_id = sqlc.arg(school_id) AND b.supplier_id = sqlc.arg(supplier_id)
ORDER BY 2, 1, 3;

-- name: OutstandingBills :many
-- Every approved bill the school still owes something on, for the payables ageing.
SELECT COALESCE(s.id, 0)::bigint AS supplier_id, COALESCE(s.name, b.vendor)::text AS supplier, b.due_on,
       (b.amount_minor - b.paid_minor)::bigint AS owed_minor
FROM fin_bills b LEFT JOIN fin_suppliers s ON s.id = b.supplier_id
WHERE b.school_id = $1 AND b.status IN ('approved', 'part_paid')
ORDER BY 2;

-- name: AccountForPayment :one
SELECT id, kind, status, is_bank, role FROM fin_accounts WHERE school_id = sqlc.arg(school_id) AND code = sqlc.arg(code);
