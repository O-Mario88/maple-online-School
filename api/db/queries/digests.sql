-- A family's weekly digest link (migration 00092) and what the digest reads for its week.

-- name: DigestLinkByHash :one
-- The link a token opens, with whether the parent's link to the child is still approved.
SELECT d.id, d.parent_id, d.student_id, d.week_start, d.expires_at, su.full_name AS student_name,
       EXISTS (
           SELECT 1 FROM parent_portal_parentstudentlink l
           JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
           JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
           WHERE pp.user_id = d.parent_id AND sp.user_id = d.student_id AND l.consent_status = 'approved'
       )::boolean AS approved
FROM digest_links d
JOIN accounts_user su ON su.id = d.student_id
WHERE d.token_hash = $1 AND su.is_active;

-- name: AddDigestLink :one
INSERT INTO digest_links (token_hash, parent_id, student_id, week_start, expires_at)
VALUES ($1, $2, $3, $4, $5)
RETURNING id;

-- name: DigestAttendance :many
-- The child's register marks from the week's Monday to its Friday.
SELECT record_date, status
FROM attendance_dailyregister
WHERE student_id = sqlc.arg(student_id) AND record_date BETWEEN sqlc.arg(from_date)::date AND sqlc.arg(to_date)::date
ORDER BY record_date, id;

-- name: DigestInvoice :one
-- The child's newest invoice that wasn't voided, with what was paid and credited on it.
SELECT i.number, i.currency, i.total_minor, i.status, COALESCE(t.name, '')::text AS term_name,
       COALESCE((SELECT sum(p.amount_minor) FROM fin_payments p WHERE p.invoice_id = i.id AND p.status = 'successful'), 0)::bigint AS paid_minor,
       (COALESCE((SELECT sum(a.amount_minor) FROM fin_bursary_awards a WHERE a.invoice_id = i.id AND a.reversed_at IS NULL), 0)
         + COALESCE((SELECT sum(d.amount_minor) FROM fin_fee_adjustments d WHERE d.invoice_id = i.id AND d.reversed_at IS NULL), 0))::bigint AS credited_minor
FROM fin_invoices i
LEFT JOIN scheduling_academicterm t ON t.id = i.term_id
WHERE i.student_id = $1 AND i.status <> 'void'
ORDER BY i.created_at DESC, i.id DESC
LIMIT 1;
