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
-- A teacher's completed earnings, with what they earned before Maple held their records.
SELECT ((SELECT COALESCE(SUM(r.amount_minor), 0) FROM teacher_earning_records r WHERE r.teacher_id = $1 AND r.status = 'completed')
    + (SELECT COALESCE(SUM(bf.earned_minor), 0) FROM teacher_earnings_brought_forward bf WHERE bf.teacher_id = $1))::bigint;

-- name: SumTeacherPayoutRequests :one
-- What a teacher's payouts take from what they may withdraw: those paid and those still waiting, not the rejected,
-- and what was paid before Maple held their records.
SELECT ((SELECT COALESCE(SUM(p.amount_minor), 0) FROM teacher_payout_requests p WHERE p.teacher_id = $1 AND p.status <> 'rejected')
    + (SELECT COALESCE(SUM(bf.paid_out_minor), 0) FROM teacher_earnings_brought_forward bf WHERE bf.teacher_id = $1))::bigint;

-- name: ListTeacherEarningsBroughtForward :many
-- A teacher's earnings and payouts from before Maple held their records (see teacher_earnings_brought_forward).
SELECT measure, period, amount
FROM teacher_brought_forward
WHERE teacher_id = $1 AND (measure IN ('earned', 'paid_out', 'resources_sold') OR measure LIKE 'earned:%')
ORDER BY period, measure;

-- name: TeacherOwnPayoutMethod :one
SELECT id, provider, account_detail, created_at FROM teacher_payout_methods WHERE id = @id AND teacher_id = @teacher_id;

-- name: AddTeacherWithdrawalForApproval :one
-- A teacher's withdrawal waits in Maple Command's payout approvals.
INSERT INTO command_payout_requests (reference, teacher_id, amount_ugx, method, destination, risk)
VALUES ('PO-' || lpad(nextval('command_payout_request_ref_seq')::text, 4, '0'), @teacher_id, @amount_ugx, @method,
        @destination, @risk)
RETURNING id, reference;

-- name: LockTeacherEarnings :exec
SELECT pg_advisory_xact_lock(hashtextextended('teacher_earnings:' || sqlc.arg(teacher_id)::bigint::text, 0));

-- name: InsertTeacherPayoutRequest :one
INSERT INTO teacher_payout_requests (teacher_id, method_id, provider, destination, amount_minor, currency, status, reference,
                                     command_request_id)
VALUES (@teacher_id, @method_id, @provider, @destination, @amount_minor, 'UGX', 'requested', @reference, @command_request_id)
RETURNING id, method_id, provider, destination, amount_minor, currency, status, reference, created_at;

-- name: InsertTeacherPayoutWalletEntry :exec
INSERT INTO wallet_entries (user_id, amount_minor, currency, kind, reference)
VALUES ($1, $2, $3, 'payout', $4);

-- Maple Command's view of every teacher (internal/teacherearnings/command.go). Maple pays teachers in UGX.

-- name: CommandTeacherBalances :many
WITH recorded AS (
    SELECT teacher_id,
           COALESCE(SUM(amount_minor) FILTER (WHERE status = 'completed'), 0)::bigint AS earned_minor,
           COALESCE(SUM(amount_minor) FILTER (WHERE status = 'in_escrow'), 0)::bigint AS escrow_minor
    FROM teacher_earning_records
    WHERE currency = 'UGX'
    GROUP BY teacher_id
), earned AS (
    SELECT r.teacher_id, (r.earned_minor + COALESCE(bf.earned_minor, 0))::bigint AS earned_minor, r.escrow_minor
    FROM recorded r
    LEFT JOIN teacher_earnings_brought_forward bf ON bf.teacher_id = r.teacher_id
), paid AS (
    SELECT teacher_id, SUM(amount_minor)::bigint AS paid_out_minor
    FROM (SELECT teacher_id, amount_minor FROM teacher_payout_requests WHERE currency = 'UGX' AND status = 'completed'
          UNION ALL SELECT teacher_id, paid_out_minor FROM teacher_earnings_brought_forward) p
    GROUP BY teacher_id
)
SELECT e.teacher_id, u.full_name, e.earned_minor, e.escrow_minor, COALESCE(p.paid_out_minor, 0)::bigint AS paid_out_minor
FROM earned e
JOIN accounts_user u ON u.id = e.teacher_id
LEFT JOIN paid p ON p.teacher_id = e.teacher_id
ORDER BY e.earned_minor - COALESCE(p.paid_out_minor, 0) DESC, u.full_name, e.teacher_id
LIMIT 500;

-- name: CommandTeacherTotals :one
WITH recorded AS (
    SELECT teacher_id,
           COALESCE(SUM(amount_minor) FILTER (WHERE status = 'completed'), 0)::bigint AS earned_minor,
           COALESCE(SUM(amount_minor) FILTER (WHERE status = 'in_escrow'), 0)::bigint AS escrow_minor
    FROM teacher_earning_records
    WHERE currency = 'UGX'
    GROUP BY teacher_id
), earned AS (
    SELECT r.teacher_id, (r.earned_minor + COALESCE(bf.earned_minor, 0))::bigint AS earned_minor, r.escrow_minor
    FROM recorded r
    LEFT JOIN teacher_earnings_brought_forward bf ON bf.teacher_id = r.teacher_id
), paid AS (
    SELECT teacher_id, SUM(amount_minor)::bigint AS paid_out_minor
    FROM (SELECT teacher_id, amount_minor FROM teacher_payout_requests WHERE currency = 'UGX' AND status = 'completed'
          UNION ALL SELECT teacher_id, paid_out_minor FROM teacher_earnings_brought_forward) p
    GROUP BY teacher_id
), balances AS (
    SELECT e.escrow_minor, e.earned_minor - COALESCE(p.paid_out_minor, 0) AS owed_minor
    FROM earned e
    LEFT JOIN paid p ON p.teacher_id = e.teacher_id
)
SELECT COALESCE(SUM(owed_minor) FILTER (WHERE owed_minor > 0), 0)::bigint AS owed_minor,
       COALESCE(SUM(escrow_minor), 0)::bigint AS escrow_minor,
       (SELECT COALESCE(SUM(paid_out_minor), 0) FROM paid)::bigint AS paid_out_minor,
       COUNT(*) FILTER (WHERE owed_minor > 0)::bigint AS teachers_owed
FROM balances;

-- name: CommandTeacherPayouts :many
SELECT p.id, p.teacher_id, u.full_name, p.provider, p.destination, p.amount_minor, p.status, p.reference, p.created_at
FROM teacher_payout_requests p
JOIN accounts_user u ON u.id = p.teacher_id
WHERE p.currency = 'UGX'
ORDER BY p.created_at DESC, p.id DESC
LIMIT 100;
