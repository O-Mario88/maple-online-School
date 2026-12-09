-- Maple's own invoices (internal/books): what Maple bills schools and independent learners.

-- name: MapleInvoices :many
SELECT id, number, kind, customer, place, description, contact, notes, issued_on, due_on, draft,
       discount_ugx, tax_pct, learner_age, guardian
FROM maple_invoices
ORDER BY issued_on DESC, number DESC
LIMIT 1000;

-- name: MapleInvoiceByNumber :one
SELECT id, number, kind, customer, place, description, contact, notes, issued_on, due_on, draft,
       discount_ugx, tax_pct, learner_age, guardian
FROM maple_invoices
WHERE number = @number
FOR UPDATE;

-- name: MapleInvoiceLines :many
SELECT invoice_id, description, qty, unit_price_ugx
FROM maple_invoice_lines
WHERE invoice_id = ANY(@ids::bigint[])
ORDER BY invoice_id, position;

-- name: MapleInvoicePayments :many
SELECT invoice_id, receipt, amount_ugx, method, paid_on
FROM maple_invoice_payments
WHERE invoice_id = ANY(@ids::bigint[])
ORDER BY invoice_id, id;

-- name: MapleInvoiceCredits :many
SELECT invoice_id, number, amount_ugx, reason, issued_on
FROM maple_invoice_credits
WHERE invoice_id = ANY(@ids::bigint[])
ORDER BY invoice_id, id;

-- name: MapleInvoiceEvents :many
SELECT invoice_id, by_name, kind, action, at
FROM maple_invoice_events
WHERE invoice_id = ANY(@ids::bigint[])
ORDER BY invoice_id, at DESC, id DESC;

-- name: LockMapleInvoiceNumbers :exec
-- Invoices are numbered one after another within a day; this keeps two admins from taking the same number.
SELECT pg_advisory_xact_lock(hashtextextended('maple-invoice-number', 0));

-- name: LastMapleInvoiceNumber :one
SELECT COALESCE(max(substring(number FROM char_length(@prefix::text) + 1)::int), 0)::int AS n
FROM maple_invoices
WHERE number LIKE @prefix::text || '%';

-- name: AddMapleInvoice :one
INSERT INTO maple_invoices (number, kind, customer, place, description, contact, notes, issued_on, due_on, draft,
                            discount_ugx, tax_pct, learner_age, guardian)
VALUES (@number, @kind, @customer, @place, @description, @contact, @notes, @issued_on, @due_on, @draft,
        @discount_ugx, @tax_pct, sqlc.narg('learner_age'), @guardian)
RETURNING id;

-- name: AddMapleInvoiceLine :exec
INSERT INTO maple_invoice_lines (invoice_id, position, description, qty, unit_price_ugx)
VALUES (@invoice_id, @position, @description, @qty, @unit_price_ugx);

-- name: IssueMapleInvoice :exec
UPDATE maple_invoices SET draft = false, issued_on = @issued_on, due_on = @due_on WHERE id = @id;

-- name: AddMapleInvoicePayment :exec
INSERT INTO maple_invoice_payments (invoice_id, receipt, amount_ugx, method, paid_on)
VALUES (@invoice_id, @receipt, @amount_ugx, @method, @paid_on);

-- name: AddMapleInvoiceCredit :exec
INSERT INTO maple_invoice_credits (invoice_id, number, amount_ugx, reason, issued_on)
VALUES (@invoice_id, @number, @amount_ugx, @reason, @issued_on);

-- name: AddMapleInvoiceEvent :exec
INSERT INTO maple_invoice_events (invoice_id, by_user_id, by_name, kind, action)
VALUES (@invoice_id, @by_user_id, @by_name, @kind, @action);
