-- Teacher earnings, escrow ledger, saved payout methods, and instant withdrawals (internal/teacherearnings).

-- name: ListTeacherEarningRecords :many
SELECT id, source_type, description, student_count, amount_minor, currency, status, earned_at
FROM teacher_earning_records
WHERE teacher_id = $1
ORDER BY earned_at DESC, id DESC;

-- name: ListTeacherPayoutMethods :many
SELECT id, provider, label, account_detail, is_primary, created_at
FROM teacher_payout_methods
WHERE teacher_id = $1
ORDER BY is_primary DESC, id ASC;

-- name: ClearTeacherPrimaryPayoutMethods :exec
UPDATE teacher_payout_methods SET is_primary = false WHERE teacher_id = $1;

-- name: InsertTeacherPayoutMethod :one
INSERT INTO teacher_payout_methods (teacher_id, provider, label, account_detail, is_primary)
VALUES ($1, $2, $3, $4, $5)
RETURNING id, provider, label, account_detail, is_primary, created_at;

-- name: DeleteTeacherPayoutMethod :execrows
DELETE FROM teacher_payout_methods
WHERE id = $1 AND teacher_id = $2;

-- name: ListTeacherPayoutRequests :many
SELECT id, method_id, provider, destination, amount_minor, currency, status, reference, created_at
FROM teacher_payout_requests
WHERE teacher_id = $1
ORDER BY created_at DESC, id DESC
LIMIT 50;

-- name: SumTeacherCompletedEarnings :one
SELECT COALESCE(SUM(amount_minor), 0)::bigint
FROM teacher_earning_records
WHERE teacher_id = $1 AND status = 'completed';

-- name: SumTeacherPayoutRequests :one
SELECT COALESCE(SUM(amount_minor), 0)::bigint
FROM teacher_payout_requests
WHERE teacher_id = $1;

-- name: LockTeacherEarnings :exec
SELECT pg_advisory_xact_lock(hashtextextended('teacher_earnings:' || sqlc.arg(teacher_id)::bigint::text, 0));

-- name: InsertTeacherPayoutRequest :one
INSERT INTO teacher_payout_requests (teacher_id, method_id, provider, destination, amount_minor, currency, status, reference)
VALUES ($1, $2, $3, $4, $5, $6, 'completed', $7)
RETURNING id, method_id, provider, destination, amount_minor, currency, status, reference, created_at;

-- name: InsertTeacherPayoutWalletEntry :exec
INSERT INTO wallet_entries (user_id, amount_minor, currency, kind, reference)
VALUES ($1, $2, $3, 'payout', $4);

-- Maple Command's view of every teacher (internal/teacherearnings/command.go). Maple pays teachers in UGX.

-- name: CommandTeacherBalances :many
WITH earned AS (
    SELECT teacher_id,
           COALESCE(SUM(amount_minor) FILTER (WHERE status = 'completed'), 0)::bigint AS earned_minor,
           COALESCE(SUM(amount_minor) FILTER (WHERE status = 'in_escrow'), 0)::bigint AS escrow_minor
    FROM teacher_earning_records
    WHERE currency = 'UGX'
    GROUP BY teacher_id
), paid AS (
    SELECT teacher_id, SUM(amount_minor)::bigint AS paid_out_minor
    FROM teacher_payout_requests
    WHERE currency = 'UGX'
    GROUP BY teacher_id
)
SELECT e.teacher_id, u.full_name, e.earned_minor, e.escrow_minor, COALESCE(p.paid_out_minor, 0)::bigint AS paid_out_minor
FROM earned e
JOIN accounts_user u ON u.id = e.teacher_id
LEFT JOIN paid p ON p.teacher_id = e.teacher_id
ORDER BY e.earned_minor - COALESCE(p.paid_out_minor, 0) DESC, u.full_name, e.teacher_id
LIMIT 500;

-- name: CommandTeacherTotals :one
WITH earned AS (
    SELECT teacher_id,
           COALESCE(SUM(amount_minor) FILTER (WHERE status = 'completed'), 0)::bigint AS earned_minor,
           COALESCE(SUM(amount_minor) FILTER (WHERE status = 'in_escrow'), 0)::bigint AS escrow_minor
    FROM teacher_earning_records
    WHERE currency = 'UGX'
    GROUP BY teacher_id
), paid AS (
    SELECT teacher_id, SUM(amount_minor)::bigint AS paid_out_minor
    FROM teacher_payout_requests
    WHERE currency = 'UGX'
    GROUP BY teacher_id
), balances AS (
    SELECT e.escrow_minor, e.earned_minor - COALESCE(p.paid_out_minor, 0) AS owed_minor
    FROM earned e
    LEFT JOIN paid p ON p.teacher_id = e.teacher_id
)
SELECT COALESCE(SUM(owed_minor) FILTER (WHERE owed_minor > 0), 0)::bigint AS owed_minor,
       COALESCE(SUM(escrow_minor), 0)::bigint AS escrow_minor,
       (SELECT COALESCE(SUM(amount_minor), 0) FROM teacher_payout_requests WHERE currency = 'UGX')::bigint AS paid_out_minor,
       COUNT(*) FILTER (WHERE owed_minor > 0)::bigint AS teachers_owed
FROM balances;

-- name: CommandTeacherPayouts :many
SELECT p.id, p.teacher_id, u.full_name, p.provider, p.destination, p.amount_minor, p.status, p.reference, p.created_at
FROM teacher_payout_requests p
JOIN accounts_user u ON u.id = p.teacher_id
WHERE p.currency = 'UGX'
ORDER BY p.created_at DESC, p.id DESC
LIMIT 100;
