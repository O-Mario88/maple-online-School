-- Maple Command › Finance › Teacher Payout Approvals, Disbursals & Dispute Center. Amounts are whole shillings (UGX).

-- name: PayoutQueue :many
-- The payouts waiting for approval or for the next run, newest first, each with the admins who approved it.
SELECT p.id, p.reference, p.teacher_id,
       COALESCE(NULLIF(u.full_name, ''), u.email)::text AS teacher,
       p.school, p.amount_ugx, p.method, p.risk, p.status, p.photo_key, p.submitted_at,
       COALESCE((SELECT array_agg(a.by_name ORDER BY a.at) FROM command_payout_approvals a WHERE a.request_id = p.id),
                '{}')::text[] AS approvals
FROM command_payout_requests p
JOIN accounts_user u ON u.id = p.teacher_id
WHERE p.status IN ('Pending', 'Awaiting 2nd', 'Approved')
ORDER BY p.submitted_at DESC, p.id DESC;

-- name: PayoutRecords :one
-- What the records add to the page's figures: teachers paid through the queue, approved payouts and their amount,
-- what waits for approval, the transfers being retried, open disputes, the transfers made, and today's disbursals.
SELECT
    (SELECT count(DISTINCT p.teacher_id) FROM command_payout_requests p)::bigint AS teachers,
    (SELECT count(*) FROM command_payout_requests p WHERE p.status IN ('Approved', 'Scheduled', 'Disbursed'))::bigint AS approved,
    COALESCE((SELECT SUM(p.amount_ugx) FROM command_payout_requests p WHERE p.status IN ('Approved', 'Scheduled', 'Disbursed')), 0)::bigint AS approved_ugx,
    COALESCE((SELECT SUM(p.amount_ugx) FROM command_payout_requests p WHERE p.status IN ('Pending', 'Awaiting 2nd')), 0)::bigint AS pending_ugx,
    (SELECT count(*) FROM command_payout_transfers t WHERE t.status IN ('Retrying', 'Manual Review'))::bigint AS retrying,
    (SELECT count(*) FROM command_payout_disputes d WHERE d.status <> 'Resolved')::bigint AS disputes,
    (SELECT count(*) FROM command_payout_transfers t WHERE t.status IN ('Processing', 'Completed'))::bigint AS transfers,
    COALESCE((SELECT SUM(t.amount_ugx) FROM command_payout_transfers t
              WHERE t.status = 'Completed' AND t.completed_at >= @day_start AND t.completed_at < @day_end), 0)::bigint AS today_ugx;

-- name: RecentPayoutTransfers :many
-- The newest transfers sent or waiting for their run.
SELECT t.txn, t.reference, t.amount_ugx, t.method, t.status, COALESCE(t.completed_at, t.run_at)::timestamptz AS at
FROM command_payout_transfers t
WHERE t.status IN ('Processing', 'Completed')
ORDER BY COALESCE(t.completed_at, t.run_at) DESC, t.id DESC
LIMIT @shown;

-- name: PayoutRetryQueue :many
-- Failed transfers: those waiting for another try, soonest first, then those a person has to take over.
SELECT t.txn, t.amount_ugx, t.attempts, t.status, t.run_at
FROM command_payout_transfers t
WHERE t.status IN ('Retrying', 'Manual Review')
ORDER BY t.status = 'Manual Review', t.run_at, t.id;

-- name: PayoutDisputeList :many
-- Disputes still open, and those resolved in the last week, newest first.
SELECT d.reference, d.issue, d.status, d.opened_at
FROM command_payout_disputes d
WHERE d.status <> 'Resolved' OR d.updated_at >= @resolved_since
ORDER BY d.opened_at DESC, d.id DESC;

-- name: MapleAdminNames :many
-- Maple's active admins, the signed-in one first, then in the order they joined.
SELECT COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name
FROM accounts_user u
WHERE u.role = 'admin' AND u.is_active
ORDER BY u.id <> @me, u.id;

-- name: PayoutRequestForUpdate :one
SELECT p.id, p.reference, p.teacher_id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS teacher,
       p.amount_ugx, p.risk, p.status
FROM command_payout_requests p
JOIN accounts_user u ON u.id = p.teacher_id
WHERE p.reference = @reference
FOR UPDATE OF p;

-- name: PayoutApprovers :many
SELECT a.by_user_id, a.by_name FROM command_payout_approvals a WHERE a.request_id = @request_id ORDER BY a.at;

-- name: AddPayoutApproval :exec
INSERT INTO command_payout_approvals (request_id, by_user_id, by_name) VALUES (@request_id, @by_user_id, @by_name);

-- name: SetPayoutRequestStatus :exec
UPDATE command_payout_requests
SET status = @status, decided_at = now(), decided_by = sqlc.narg(decided_by)
WHERE id = @id;

-- name: LockPayoutTransfers :exec
-- One run or retry is numbered at a time.
SELECT pg_advisory_xact_lock(hashtext('command_payout_transfers'));

-- name: ApprovedPayoutsForUpdate :many
SELECT p.id, p.amount_ugx, p.method, p.destination
FROM command_payout_requests p
WHERE p.status = 'Approved'
ORDER BY p.submitted_at, p.id
FOR UPDATE;

-- name: NextPayoutNumbers :one
-- The next transaction number, and the next reference on the run's day.
SELECT (COALESCE((SELECT MAX(substring(t.txn FROM 5)::bigint) FROM command_payout_transfers t), 784531) + 1)::bigint AS txn,
       (COALESCE((SELECT MAX(split_part(t.reference, '-', 3)::int) FROM command_payout_transfers t
                  WHERE t.reference LIKE 'PAY-' || @day::text || '-%'), 0) + 1)::int AS seq;

-- name: AddPayoutTransfer :exec
INSERT INTO command_payout_transfers (txn, reference, request_id, amount_ugx, method, destination, status, attempts, run_at, created_by)
VALUES (@txn, @reference, sqlc.narg(request_id), @amount_ugx, @method, @destination, @status, @attempts, @run_at, sqlc.narg(created_by));

-- name: DuePayoutTransfers :many
-- Transfers whose run or retry is due, oldest first; another runner skips the ones this one holds.
SELECT t.id, t.txn, t.request_id, t.amount_ugx, t.method, t.destination, t.attempts
FROM command_payout_transfers t
WHERE t.status IN ('Processing', 'Retrying') AND t.run_at <= @now
ORDER BY t.run_at, t.id
LIMIT @batch
FOR UPDATE SKIP LOCKED;

-- name: CompletePayoutTransfer :exec
UPDATE command_payout_transfers
SET status = 'Completed', provider_ref = @provider_ref, completed_at = @now, attempts = attempts + 1
WHERE id = @id;

-- name: MarkPayoutDisbursed :exec
UPDATE command_payout_requests SET status = 'Disbursed' WHERE id = @id AND status = 'Scheduled';

-- name: SetPayoutTransferRetry :exec
UPDATE command_payout_transfers SET status = @status, attempts = @attempts, run_at = @run_at WHERE id = @id;

-- name: PayoutTransferForUpdate :one
SELECT t.id, t.txn, t.amount_ugx, t.attempts, t.status
FROM command_payout_transfers t
WHERE t.txn = @txn
FOR UPDATE;

-- name: PayoutDisputeForUpdate :one
SELECT d.id, d.reference, d.status FROM command_payout_disputes d WHERE d.reference = @reference FOR UPDATE;

-- name: SetPayoutDisputeStatus :exec
UPDATE command_payout_disputes SET status = @status, updated_at = now(), updated_by = @updated_by WHERE id = @id;
