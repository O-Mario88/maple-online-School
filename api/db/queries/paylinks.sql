-- A school's payment link for one invoice (migration 00093).

-- name: AddPayLink :one
INSERT INTO fin_pay_links (token_hash, invoice_id, issued_by, expires_at)
VALUES ($1, $2, $3, $4)
RETURNING id, expires_at;

-- name: PayLinkByHash :one
-- The link a token opens, with the names the page shows: the school, and the invoice's term when it has one.
SELECT l.id, l.invoice_id, l.expires_at, s.name AS school_name, COALESCE(t.name, '')::text AS term_name
FROM fin_pay_links l
JOIN fin_invoices i ON i.id = l.invoice_id
JOIN institutions_institution s ON s.id = i.school_id
LEFT JOIN scheduling_academicterm t ON t.id = i.term_id
WHERE l.token_hash = $1;
