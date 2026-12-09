-- Maple Command › Finance › Subscription Management (internal/books/subscriptions.go, migration 00105). A
-- subscription is a school or learner on one of the plans priced per payer; the per-learner school plans
-- belong to the public schools page.

-- name: CommandSubscriptionPlans :many
SELECT p.id, p.payer, COALESCE(NULLIF(p.short, ''), p.name)::text AS name, p.monthly_minor, p.summary,
       (SELECT COUNT(*) FROM access_subscriptions s WHERE s.plan_id = p.id AND s.cancelled_on IS NULL)::bigint AS subscribers
FROM access_plans p
WHERE p.active AND (p.per_school OR p.payer = 'learner')
ORDER BY p.payer = 'learner', p.position, p.id;

-- name: CommandSubscriptionList :many
-- Newest first: the page shows the newest part of every subscription Maple has.
SELECT s.id, s.payer, COALESCE(u.full_name, i.name, '')::text AS name, s.reference, s.photo_key, s.plan_id::text AS plan_id,
       s.billing, COALESCE(s.started_on, s.trial_start)::date AS started_on, s.trial_start, s.renews_on, s.paid_until,
       s.failed_attempts, s.cancelled_on, s.cancel_reason, p.monthly_minor
FROM access_subscriptions s
JOIN access_plans p ON p.id = s.plan_id AND (p.per_school OR p.payer = 'learner')
LEFT JOIN accounts_user u ON u.id = s.user_id
LEFT JOIN institutions_institution i ON i.id = s.school_id
WHERE s.payer IN ('school', 'learner')
ORDER BY s.id DESC
LIMIT 500;

-- name: CommandSubscriptionByID :one
SELECT s.id, s.payer, COALESCE(u.full_name, i.name, '')::text AS name, s.reference, s.photo_key, s.plan_id::text AS plan_id,
       s.billing, COALESCE(s.started_on, s.trial_start)::date AS started_on, s.trial_start, s.renews_on, s.paid_until,
       s.failed_attempts, s.cancelled_on, s.cancel_reason, p.monthly_minor
FROM access_subscriptions s
JOIN access_plans p ON p.id = s.plan_id
LEFT JOIN accounts_user u ON u.id = s.user_id
LEFT JOIN institutions_institution i ON i.id = s.school_id
WHERE s.id = $1;

-- name: SchoolBillingEmail :one
-- Who a school's billing emails go to: its headteacher, else its deputy or registrar (roles.Finance).
SELECT u.email FROM institutions_institutionmembership m
JOIN accounts_user u ON u.id = m.user_id AND u.is_active
WHERE m.institution_id = $1 AND m.status = 'active' AND m.role = ANY(sqlc.arg(roles)::text[]) AND u.email <> ''
ORDER BY array_position(sqlc.arg(roles)::text[], m.role::text), m.id
LIMIT 1;

-- name: LockCommandSubscription :one
SELECT s.id, s.payer, COALESCE(u.full_name, i.name, '')::text AS name, COALESCE(u.email, '')::text AS email,
       s.reference, s.plan_id, s.billing, COALESCE(s.started_on, s.trial_start)::date AS started_on, s.trial_start,
       s.renews_on, s.paid_until, s.failed_attempts, s.cancelled_on, s.pay_method, s.pay_phone, s.school_id
FROM access_subscriptions s
LEFT JOIN accounts_user u ON u.id = s.user_id
LEFT JOIN institutions_institution i ON i.id = s.school_id
WHERE s.id = $1
FOR UPDATE OF s;

-- name: CommandPlanPrice :one
SELECT payer, COALESCE(NULLIF(short, ''), name)::text AS name, monthly_minor, tier
FROM access_plans WHERE id = $1 AND active AND (per_school OR payer = 'learner');

-- name: CommandPlanNamed :one
SELECT EXISTS (SELECT 1 FROM access_plans WHERE lower(name) = lower(@name::text) OR lower(short) = lower(@name::text))::boolean;

-- name: AddCommandPlan :exec
INSERT INTO access_plans (id, payer, name, monthly_minor, summary, per_school, position)
VALUES (@id, @payer, @name, @monthly_minor, @summary, @payer = 'school',
        (SELECT COALESCE(MAX(position), 0) + 1 FROM access_plans WHERE payer = @payer));

-- name: SchoolPayerNamed :one
SELECT i.id, s.id AS subscription_id, s.plan_id, s.cancelled_on
FROM institutions_institution i
LEFT JOIN access_subscriptions s ON s.school_id = i.id
WHERE lower(i.name) = lower(@name::text)
ORDER BY i.id
LIMIT 1;

-- name: LearnerPayerNamed :one
SELECT u.id, s.id AS subscription_id, s.plan_id, s.cancelled_on
FROM accounts_user u
LEFT JOIN access_subscriptions s ON s.payer = 'learner' AND s.user_id = u.id
WHERE lower(u.full_name) = lower(@name::text) AND u.role = 'student' AND u.is_active
ORDER BY u.id
LIMIT 1;

-- name: SubscribeSchool :one
INSERT INTO access_subscriptions (payer, school_id, trial_start, plan_id, paid_until, tier, billing, started_on, renews_on)
VALUES ('school', @school_id, @today, @plan_id, @paid_until, @tier, @billing, @today, @renews_on)
ON CONFLICT (school_id) WHERE school_id IS NOT NULL
DO UPDATE SET trial_start = CASE WHEN EXCLUDED.paid_until IS NULL THEN EXCLUDED.trial_start ELSE access_subscriptions.trial_start END,
    plan_id = EXCLUDED.plan_id, paid_until = EXCLUDED.paid_until, tier = EXCLUDED.tier, billing = EXCLUDED.billing,
    started_on = EXCLUDED.started_on, renews_on = EXCLUDED.renews_on, failed_attempts = 0, cancelled_on = NULL,
    cancel_reason = '', updated_at = now()
RETURNING id;

-- name: SubscribeLearner :one
INSERT INTO access_subscriptions (payer, user_id, trial_start, plan_id, paid_until, tier, billing, started_on, renews_on)
VALUES ('learner', @user_id, @today, @plan_id, @paid_until, @tier, @billing, @today, @renews_on)
ON CONFLICT (payer, user_id) WHERE user_id IS NOT NULL
DO UPDATE SET trial_start = CASE WHEN EXCLUDED.paid_until IS NULL THEN EXCLUDED.trial_start ELSE access_subscriptions.trial_start END,
    plan_id = EXCLUDED.plan_id, paid_until = EXCLUDED.paid_until, tier = EXCLUDED.tier, billing = EXCLUDED.billing,
    started_on = EXCLUDED.started_on, renews_on = EXCLUDED.renews_on, failed_attempts = 0, cancelled_on = NULL,
    cancel_reason = '', updated_at = now()
RETURNING id;

-- name: SetSubscriptionReference :exec
UPDATE access_subscriptions SET reference = @reference WHERE id = @id AND reference = '';

-- name: ChangeSubscriptionPlan :exec
UPDATE access_subscriptions SET plan_id = @plan_id, tier = @tier, updated_at = now() WHERE id = @id;

-- name: CancelSubscription :exec
UPDATE access_subscriptions SET cancelled_on = @today, cancel_reason = @reason, updated_at = now() WHERE id = @id;

-- name: RenewSubscription :exec
-- Paid for another cycle from the renewal day: the free month or failed payment is behind them.
UPDATE access_subscriptions SET paid_until = @paid_until, renews_on = @paid_until, failed_attempts = 0, updated_at = now()
WHERE id = @id;

-- name: SuspendSubscription :exec
-- Three retries failed: access ends today.
UPDATE access_subscriptions SET cancelled_on = @today, cancel_reason = @reason, paid_until = @ends, updated_at = now()
WHERE id = @id;

-- name: FailSubscriptionPayment :exec
UPDATE access_subscriptions SET failed_attempts = failed_attempts + 1, updated_at = now() WHERE id = @id;

-- name: AddSubscriptionEvent :exec
INSERT INTO access_subscription_events (subscription_id, kind, amount_ugx, note) VALUES (@subscription_id, @kind, @amount_ugx, @note);

-- name: SubscriptionEvents :many
SELECT kind, note, at FROM access_subscription_events ORDER BY at DESC, id DESC LIMIT @lim;

-- name: SubscriptionEventTotals :many
-- Upgrades charged, downgrades credited and monthly value lost to cancellations, since a day (Kampala).
SELECT kind, SUM(amount_ugx)::bigint AS amount
FROM access_subscription_events
WHERE kind IN ('upgrade', 'downgrade', 'cancelled') AND at >= (@since::date)::timestamp AT TIME ZONE 'Africa/Kampala'
GROUP BY kind;

-- name: AddPaymentRetry :exec
INSERT INTO access_payment_retries (subscription_id, amount_minor, currency, provider, provider_ref)
VALUES (@subscription_id, @amount_minor, @currency, @provider, @provider_ref);

-- name: OpenPaymentRetry :one
SELECT EXISTS (SELECT 1 FROM access_payment_retries WHERE subscription_id = $1 AND status = 'pending')::boolean;

-- name: PaymentRetryByReference :one
SELECT id, subscription_id, amount_minor, currency, status FROM access_payment_retries
WHERE provider = @provider AND provider_ref = @provider_ref
FOR UPDATE;

-- name: SettlePaymentRetry :exec
UPDATE access_payment_retries SET status = @status, reason = @reason, settled_at = now() WHERE id = @id;
