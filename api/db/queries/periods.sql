-- name: CreatePeriod :one
INSERT INTO fin_periods (school_id, name, starts_on, ends_on, created_by)
VALUES ($1, $2, $3, $4, $5)
RETURNING id;

-- name: SchoolPeriods :many
SELECT p.id, p.name, p.starts_on, p.ends_on, p.closed_at, COALESCE(u.full_name, '')::text AS closed_by_name
FROM fin_periods p LEFT JOIN accounts_user u ON u.id = p.closed_by
WHERE p.school_id = $1
ORDER BY p.starts_on DESC, p.ends_on DESC, p.id DESC;

-- name: SchoolPeriod :one
SELECT p.id, p.name, p.starts_on, p.ends_on, p.closed_at, COALESCE(u.full_name, '')::text AS closed_by_name
FROM fin_periods p LEFT JOIN accounts_user u ON u.id = p.closed_by
WHERE p.school_id = $1 AND p.id = $2;

-- name: PeriodChecklist :one
-- What stops a period closing: drafts dated inside it and bank statements for its months not yet reconciled.
SELECT
    (SELECT count(*) FROM fin_manual_entries e
     WHERE e.school_id = sqlc.arg(school_id) AND e.status = 'draft' AND e.entry_date BETWEEN sqlc.arg(starts_on)::date AND sqlc.arg(ends_on)::date)::int AS drafts,
    (SELECT count(*) FROM fin_bank_statements b
     WHERE b.school_id = sqlc.arg(school_id) AND b.reconciled_at IS NULL
       AND b.month BETWEEN date_trunc('month', sqlc.arg(starts_on)::date)::date AND sqlc.arg(ends_on)::date)::int AS unreconciled;

-- name: ClosePeriod :execrows
UPDATE fin_periods SET closed_at = now(), closed_by = $3
WHERE school_id = $1 AND id = $2 AND closed_at IS NULL;

-- name: ReopenPeriod :execrows
UPDATE fin_periods SET closed_at = NULL, closed_by = NULL
WHERE school_id = $1 AND id = $2 AND closed_at IS NOT NULL;

-- name: LogPeriod :exec
INSERT INTO fin_period_log (period_id, action, reason, acted_by) VALUES ($1, $2, $3, $4);

-- name: PeriodHistory :many
SELECT l.action, l.reason, l.acted_at, COALESCE(u.full_name, '')::text AS acted_by_name
FROM fin_period_log l LEFT JOIN accounts_user u ON u.id = l.acted_by
WHERE l.period_id = $1
ORDER BY l.acted_at DESC, l.id DESC;
