-- ---- independent authorization (migration 00138) ------------------------------------------------------------------

-- name: AddAuthorization :one
INSERT INTO fin_authorizations (school_id, object, object_id, note, authorized_by)
VALUES (sqlc.arg(school_id), sqlc.arg(object), sqlc.arg(object_id), sqlc.arg(note), sqlc.arg(authorized_by))
RETURNING id;

-- name: OpenAuthorization :one
-- The oldest authorization for the item that nobody has used yet, someone else's before the actor's own, locked
-- until it is used.
SELECT a.id, a.authorized_by FROM fin_authorizations a
WHERE a.school_id = sqlc.arg(school_id) AND a.object = sqlc.arg(object) AND a.object_id = sqlc.arg(object_id)
  AND NOT EXISTS (SELECT 1 FROM fin_authorization_uses u WHERE u.authorization_id = a.id)
ORDER BY (a.authorized_by = sqlc.arg(actor)::bigint), a.id
LIMIT 1
FOR UPDATE OF a;

-- name: UseAuthorization :exec
INSERT INTO fin_authorization_uses (authorization_id, action, used_by) VALUES (sqlc.arg(id), sqlc.arg(action), sqlc.narg(used_by));

-- name: SchoolAuthorizations :many
SELECT a.id, a.object, a.object_id, a.note, a.authorized_at, COALESCE(ab.full_name, '')::text AS authorized_by,
       u.action, u.used_at, COALESCE(ub.full_name, '')::text AS used_by
FROM fin_authorizations a
JOIN accounts_user ab ON ab.id = a.authorized_by
LEFT JOIN fin_authorization_uses u ON u.authorization_id = a.id
LEFT JOIN accounts_user ub ON ub.id = u.used_by
WHERE a.school_id = sqlc.arg(school_id)
  AND (sqlc.arg(object)::text = '' OR a.object = sqlc.arg(object)::text)
  AND (sqlc.arg(object_id)::bigint = 0 OR a.object_id = sqlc.arg(object_id)::bigint)
ORDER BY a.id DESC
LIMIT 500;

-- name: SchoolPaymentExists :one
SELECT EXISTS (SELECT 1 FROM fin_payments WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id))::bool;

-- name: SchoolInvoiceExists :one
SELECT EXISTS (SELECT 1 FROM fin_invoices WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id))::bool;

-- name: SchoolBillExists :one
SELECT EXISTS (SELECT 1 FROM fin_bills WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id))::bool;

-- name: SchoolPeriodExists :one
SELECT EXISTS (SELECT 1 FROM fin_periods WHERE school_id = sqlc.arg(school_id) AND id = sqlc.arg(id))::bool;
