-- Maple Command › Finance › Teacher Payables & Liability Register. Amounts are whole shillings (UGX).

-- name: TeacherPayableRegister :many
-- Every teacher with earnings, payouts or a register account (or just the one asked for): what they earned
-- (completed earnings plus adjustments), were paid, and what is held back. Listed in the order they came onto the
-- register, then the rest by account.
WITH t AS (
    SELECT r.teacher_id FROM teacher_earning_records r WHERE r.currency = 'UGX'
    UNION SELECT a.teacher_id FROM teacher_payable_accounts a
    UNION SELECT p.teacher_id FROM teacher_payout_requests p WHERE p.currency = 'UGX'
), e AS (
    SELECT r.teacher_id, count(*) AS sessions, SUM(r.amount_minor) AS earned
    FROM teacher_earning_records r
    WHERE r.currency = 'UGX' AND r.status = 'completed'
    GROUP BY r.teacher_id
), adj AS (
    SELECT x.teacher_id, SUM(x.earned_ugx) AS adjusted FROM teacher_payable_entries x GROUP BY x.teacher_id
), paid AS (
    SELECT p.teacher_id, SUM(p.amount_minor) FILTER (WHERE p.status = 'completed') AS paid,
           SUM(p.amount_minor) FILTER (WHERE p.status IN ('requested', 'processing')) AS requested
    FROM teacher_payout_requests p WHERE p.currency = 'UGX' GROUP BY p.teacher_id
)
SELECT u.id AS teacher_id,
       COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name,
       COALESCE(a.code, 'TCH-' || lpad(u.id::text, 6, '0'))::text AS code,
       COALESCE(NULLIF(a.subject, ''), (SELECT tp.subject FROM tutor_profiles tp WHERE tp.user_id = u.id LIMIT 1), '')::text AS subject,
       COALESCE(a.photo_key, '')::text AS photo_key,
       COALESCE(e.sessions, 0)::bigint AS sessions,
       (COALESCE(e.earned, 0) + COALESCE(adj.adjusted, 0))::bigint AS earned_ugx,
       COALESCE(paid.paid, 0)::bigint AS paid_ugx,
       COALESCE(paid.requested, 0)::bigint AS requested_ugx,
       COALESCE(a.reserve_ugx, 0)::bigint AS reserve_ugx,
       COALESCE(a.dispute_ugx, 0)::bigint AS dispute_ugx,
       COALESCE(a.hold, '')::text AS hold,
       COALESCE((SELECT m.provider FROM teacher_payout_methods m WHERE m.teacher_id = u.id
                 ORDER BY m.is_primary DESC, m.id LIMIT 1), '')::text AS method,
       COALESCE((SELECT m.account_detail FROM teacher_payout_methods m WHERE m.teacher_id = u.id
                 ORDER BY m.is_primary DESC, m.id LIMIT 1), '')::text AS destination,
       (a.teacher_id IS NOT NULL)::boolean AS on_register
FROM t
JOIN accounts_user u ON u.id = t.teacher_id
LEFT JOIN teacher_payable_accounts a ON a.teacher_id = u.id
LEFT JOIN e ON e.teacher_id = u.id
LEFT JOIN adj ON adj.teacher_id = u.id
LEFT JOIN paid ON paid.teacher_id = u.id
WHERE sqlc.narg(teacher)::bigint IS NULL OR u.id = sqlc.narg(teacher)::bigint
ORDER BY a.seq NULLS LAST, u.id;

-- name: TeacherPayableFlows :one
-- What teachers earned (completed earnings and adjustments) and were paid between since and until.
SELECT
    (COALESCE((SELECT SUM(r.amount_minor) FROM teacher_earning_records r
               WHERE r.currency = 'UGX' AND r.status = 'completed' AND r.earned_at >= @since AND r.earned_at < @until), 0)
     + COALESCE((SELECT SUM(x.earned_ugx) FROM teacher_payable_entries x WHERE x.at >= @since AND x.at < @until), 0))::bigint AS earned_ugx,
    COALESCE((SELECT SUM(p.amount_minor) FROM teacher_payout_requests p
              WHERE p.currency = 'UGX' AND p.status = 'completed' AND p.created_at >= @since AND p.created_at < @until), 0)::bigint AS paid_ugx;

-- name: TeacherPayableMonths :many
-- What teachers earned and were paid in each Kampala month, for every month with either.
WITH flows AS (
    SELECT r.earned_at AS at, r.amount_minor AS earned, 0::bigint AS paid
    FROM teacher_earning_records r WHERE r.currency = 'UGX' AND r.status = 'completed'
    UNION ALL
    SELECT x.at, x.earned_ugx, 0 FROM teacher_payable_entries x WHERE x.earned_ugx <> 0
    UNION ALL
    SELECT p.created_at, 0, p.amount_minor FROM teacher_payout_requests p WHERE p.currency = 'UGX' AND p.status = 'completed'
)
SELECT to_char(f.at AT TIME ZONE 'Africa/Kampala', 'YYYY-MM')::text AS month,
       SUM(f.earned)::bigint AS earned_ugx,
       SUM(f.paid)::bigint AS paid_ugx
FROM flows f
GROUP BY 1
ORDER BY 1;

-- name: TeacherPayoutBatchList :many
-- The batches waiting to be paid and those paid in the last week, soonest first.
SELECT reference, scheduled_on, status, teachers, amount_ugx, paid_teachers, paid_ugx, channel, paid_at
FROM teacher_payout_batches
WHERE status <> 'Paid' OR paid_at >= @paid_since
ORDER BY scheduled_on, id
LIMIT 4;

-- name: OpenTeacherPayoutBatch :one
SELECT id, reference, teachers, amount_ugx FROM teacher_payout_batches
WHERE reference = @reference AND status <> 'Paid'
FOR UPDATE;

-- name: PayTeacherPayoutBatch :exec
UPDATE teacher_payout_batches
SET status = 'Paid', paid_teachers = @paid_teachers, paid_ugx = @paid_ugx, channel = @channel,
    approved_by = @approved_by, second_approver = @second_approver, paid_at = now()
WHERE id = @id;

-- name: MapleOtherAdmins :many
-- The other platform admins who can approve alongside this one, each with their title if they have one: Maple's
-- officers first, then everyone else, each in the order they joined.
SELECT (COALESCE(NULLIF(u.full_name, ''), u.email) || COALESCE(' (' || t.title || ')', ''))::text AS name
FROM accounts_user u
LEFT JOIN maple_officer_titles t ON t.user_id = u.id
WHERE u.role = 'admin' AND u.is_active AND u.id <> @me
ORDER BY t.title IS NULL, u.id;

-- name: EnsureTeacherPayableAccount :exec
-- Puts a teacher on the register the first time Maple Command manages them.
INSERT INTO teacher_payable_accounts (teacher_id, code)
VALUES ($1::bigint, 'TCH-' || lpad($1::bigint::text, 6, '0'))
ON CONFLICT (teacher_id) DO NOTHING;

-- name: SetTeacherPayableHoldback :exec
UPDATE teacher_payable_accounts
SET reserve_ugx = @reserve_ugx, dispute_ugx = @dispute_ugx, hold = @hold,
    dispute_reason = CASE WHEN @dispute_ugx::bigint = 0 THEN '' WHEN @dispute_reason::text = '' THEN dispute_reason ELSE @dispute_reason::text END
WHERE teacher_id = @teacher_id;

-- name: AddTeacherPayableEntry :exec
INSERT INTO teacher_payable_entries (teacher_id, kind, amount_ugx, earned_ugx, debit_account, credit_account, reason, by_user)
VALUES (@teacher_id, @kind, @amount_ugx, @earned_ugx, @debit_account, @credit_account, @reason, @by_user);

-- name: AddCommandTeacherEarning :exec
INSERT INTO teacher_earning_records (teacher_id, source_type, description, amount_minor, currency, status)
VALUES (@teacher_id, 'marketplace_class', @description, @amount_minor, 'UGX', 'completed');

-- name: AddCommandTeacherPayout :one
INSERT INTO teacher_payout_requests (teacher_id, method_id, provider, destination, amount_minor, currency, status, reference, batch_id, paid_by)
VALUES (@teacher_id,
        (SELECT m.id FROM teacher_payout_methods m WHERE m.teacher_id = @teacher_id ORDER BY m.is_primary DESC, m.id LIMIT 1),
        @provider, @destination, @amount_minor, 'UGX', 'completed', @reference, sqlc.narg(batch_id), @paid_by)
RETURNING id;

-- name: TeacherPayableHoldback :one
-- What the register holds back from a teacher's withdrawals, and what it adjusted their earnings by.
SELECT COALESCE(a.reserve_ugx, 0)::bigint AS reserve_ugx,
       COALESCE(a.dispute_ugx, 0)::bigint AS dispute_ugx,
       COALESCE(a.hold, '')::text AS hold,
       COALESCE((SELECT SUM(x.earned_ugx) FROM teacher_payable_entries x WHERE x.teacher_id = @teacher_id), 0)::bigint AS adjusted_ugx
FROM (SELECT @teacher_id::bigint AS id) me
LEFT JOIN teacher_payable_accounts a ON a.teacher_id = me.id;
