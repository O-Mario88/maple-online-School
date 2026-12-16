-- Maple's own invoices (internal/books): what Maple bills schools and independent learners.

-- name: MapleInvoices :many
SELECT id, number, kind, customer, place, description, contact, notes, issued_on, due_on, draft,
       discount_minor, tax_pct, learner_age, guardian, currency, ugx_rate::float8 AS ugx_rate, recurring, terms
FROM maple_invoices
ORDER BY issued_on DESC, number DESC
LIMIT 1000;

-- name: MapleInvoiceByNumber :one
SELECT id, number, kind, customer, place, description, contact, notes, issued_on, due_on, draft,
       discount_minor, tax_pct, learner_age, guardian, currency, ugx_rate::float8 AS ugx_rate, recurring, terms
FROM maple_invoices
WHERE number = @number
FOR UPDATE;

-- name: MapleInvoiceLines :many
SELECT invoice_id, description, qty, unit_price_minor
FROM maple_invoice_lines
WHERE invoice_id = ANY(@ids::bigint[])
ORDER BY invoice_id, position;

-- name: MapleInvoicePayments :many
SELECT invoice_id, receipt, amount_minor, method, paid_on
FROM maple_invoice_payments
WHERE invoice_id = ANY(@ids::bigint[])
ORDER BY invoice_id, id;

-- name: MapleInvoiceCredits :many
SELECT invoice_id, number, amount_minor, reason, issued_on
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
                            discount_minor, tax_pct, learner_age, guardian, currency, ugx_rate, recurring, terms)
VALUES (@number, @kind, @customer, @place, @description, @contact, @notes, @issued_on, @due_on, @draft,
        @discount_minor, @tax_pct, sqlc.narg('learner_age'), @guardian, @currency, sqlc.arg('ugx_rate')::float8, @recurring, @terms)
RETURNING id;

-- name: AddMapleInvoiceLine :exec
INSERT INTO maple_invoice_lines (invoice_id, position, description, qty, unit_price_minor)
VALUES (@invoice_id, @position, @description, @qty, @unit_price_minor);

-- name: IssueMapleInvoice :exec
UPDATE maple_invoices SET draft = false, issued_on = @issued_on, due_on = @due_on WHERE id = @id;

-- name: AddMapleInvoicePayment :exec
INSERT INTO maple_invoice_payments (invoice_id, receipt, amount_minor, method, paid_on)
VALUES (@invoice_id, @receipt, @amount_minor, @method, @paid_on);

-- name: AddMapleInvoiceCredit :exec
INSERT INTO maple_invoice_credits (invoice_id, number, amount_minor, reason, issued_on)
VALUES (@invoice_id, @number, @amount_minor, @reason, @issued_on);

-- name: AddMapleInvoiceEvent :exec
INSERT INTO maple_invoice_events (invoice_id, by_user_id, by_name, kind, action)
VALUES (@invoice_id, sqlc.narg('by_user_id'), @by_name, @kind, @action);

-- name: MapleCustomers :many
SELECT id, name, kind, place, contact, email, learner_age, guardian
FROM maple_customers
ORDER BY kind, name
LIMIT 2000;

-- name: MapleCustomerByName :one
SELECT id, name, kind, place, contact, email, learner_age, guardian
FROM maple_customers
WHERE name = @name;

-- name: AddMapleCustomer :exec
-- A customer billed for the first time joins the list; one already on it keeps its details.
INSERT INTO maple_customers (name, kind, place, contact, learner_age, guardian)
VALUES (@name, @kind, @place, @contact, sqlc.narg('learner_age'), @guardian)
ON CONFLICT (name) DO NOTHING;

-- name: SetMapleCustomerContact :execrows
UPDATE maple_customers SET contact = @contact, email = @email WHERE name = @name;

-- name: MaplePriceList :many
SELECT item, kind, price_ugx
FROM maple_price_list
ORDER BY position;

-- name: MaplePriceItem :one
SELECT item, kind, price_ugx
FROM maple_price_list
WHERE item = @item;

-- name: MapleFxRates :many
SELECT currency, per_ugx::float8 AS per_ugx
FROM maple_fx_rates
ORDER BY currency;

-- name: AddMapleInvoiceLink :one
INSERT INTO maple_invoice_links (token_hash, invoice_id, issued_by, expires_at)
VALUES (@token_hash, @invoice_id, @issued_by, @expires_at)
RETURNING id, expires_at;

-- name: MapleInvoiceLink :one
SELECT l.id, l.invoice_id, l.expires_at, i.number
FROM maple_invoice_links l
JOIN maple_invoices i ON i.id = l.invoice_id
WHERE l.token_hash = @token_hash;

-- name: AddMapleLinkPayment :one
-- One payment per key within a link: a repeated request returns the first one.
INSERT INTO maple_link_payments (link_id, invoice_id, amount_minor, currency, method, payer_phone, provider, idempotency_key)
VALUES (@link_id, @invoice_id, @amount_minor, @currency, @method, @payer_phone, @provider, @idempotency_key)
ON CONFLICT (link_id, idempotency_key) DO UPDATE SET idempotency_key = EXCLUDED.idempotency_key
RETURNING id, (xmax = 0)::bool AS created;

-- name: SetMapleLinkPaymentReference :exec
UPDATE maple_link_payments SET provider_reference = @provider_reference WHERE id = @id;

-- name: FailMapleLinkPayment :exec
UPDATE maple_link_payments SET status = 'failed', failure_reason = @failure_reason, completed_at = now()
WHERE id = @id AND status = 'pending';

-- name: MapleLinkPayment :one
SELECT id, link_id, invoice_id, amount_minor, currency, method, status, failure_reason, receipt, created_at, completed_at
FROM maple_link_payments
WHERE id = @id;

-- name: MapleLinkPaymentByReference :one
SELECT p.id, p.link_id, p.invoice_id, p.amount_minor, p.currency, p.method, p.status, i.number
FROM maple_link_payments p
JOIN maple_invoices i ON i.id = p.invoice_id
WHERE p.provider = @provider AND p.provider_reference = @provider_reference
FOR UPDATE OF p;

-- name: CompleteMapleLinkPayment :exec
UPDATE maple_link_payments SET status = @status, failure_reason = @failure_reason, receipt = sqlc.narg('receipt'), completed_at = now()
WHERE id = @id;

-- name: MapleBroughtForward :many
-- What a page brought forward from before its records, by measure and period.
SELECT measure, period, amount
FROM maple_brought_forward
WHERE page = @page
ORDER BY measure, period;
