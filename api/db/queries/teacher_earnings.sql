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
