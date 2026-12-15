-- name: AddFinAudit :exec
INSERT INTO fin_audit (school_id, actor, action, object, object_id, reference, before, after)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8);

-- name: FinAudit :many
SELECT a.id, a.at, a.action, a.object, a.reference, a.before, a.after, COALESCE(u.full_name, '')::text AS by
FROM fin_audit a LEFT JOIN accounts_user u ON u.id = a.actor
WHERE a.school_id = sqlc.arg(school_id)
  AND (sqlc.arg(action)::text = '' OR a.action = sqlc.arg(action)::text)
ORDER BY a.at DESC, a.id DESC
LIMIT sqlc.arg(max_rows);
