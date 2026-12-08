-- Access: the plans on sale and each payer's free month and plan (migration 00013).

-- name: AccessPlans :many
SELECT id, payer, name, short, tier, monthly_minor, currency, blurb, features, icon, tint, popular, position
FROM access_plans WHERE payer = $1 AND active ORDER BY position, id;

-- name: PersonSubscription :one
SELECT trial_start, plan_id, paid_until, tier FROM access_subscriptions WHERE payer = $1 AND user_id = $2;

-- name: SchoolSubscription :one
SELECT trial_start, plan_id, paid_until, tier FROM access_subscriptions WHERE school_id = $1;

-- name: UserJoinedDay :one
-- The day a person joined, in Kampala: their free month starts then unless a subscription says otherwise.
SELECT (date_joined AT TIME ZONE 'Africa/Kampala')::date FROM accounts_user WHERE id = $1;

-- name: SchoolJoinedDay :one
SELECT (created_at AT TIME ZONE 'Africa/Kampala')::date FROM institutions_institution WHERE id = $1;

-- name: SchoolStaffAt :one
-- Whether the person works at the school: a school's plan is shown to its own staff.
SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
               WHERE user_id = $1 AND institution_id = $2 AND status = 'active'
                 AND role = ANY(sqlc.arg(staff_roles)::text[]))::boolean;

-- name: UpsertAccessPlan :exec
INSERT INTO access_plans (id, payer, name, short, tier, monthly_minor, currency, blurb, features, icon, tint, popular, position)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
ON CONFLICT (id) DO UPDATE SET payer = EXCLUDED.payer, name = EXCLUDED.name, short = EXCLUDED.short, tier = EXCLUDED.tier,
    monthly_minor = EXCLUDED.monthly_minor, currency = EXCLUDED.currency, blurb = EXCLUDED.blurb, features = EXCLUDED.features,
    icon = EXCLUDED.icon, tint = EXCLUDED.tint, popular = EXCLUDED.popular, position = EXCLUDED.position, active = true;

-- name: UpsertPersonSubscription :exec
INSERT INTO access_subscriptions (payer, user_id, trial_start, plan_id, paid_until, tier)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (payer, user_id) WHERE user_id IS NOT NULL
DO UPDATE SET trial_start = EXCLUDED.trial_start, plan_id = EXCLUDED.plan_id, paid_until = EXCLUDED.paid_until,
    tier = EXCLUDED.tier, updated_at = now();

-- name: UpsertSchoolSubscription :exec
INSERT INTO access_subscriptions (payer, school_id, trial_start, plan_id, paid_until, tier)
VALUES ('school', $1, $2, $3, $4, $5)
ON CONFLICT (school_id) WHERE school_id IS NOT NULL
DO UPDATE SET trial_start = EXCLUDED.trial_start, plan_id = EXCLUDED.plan_id, paid_until = EXCLUDED.paid_until,
    tier = EXCLUDED.tier, updated_at = now();

-- name: LockLiveWeek :exec
-- Serialises a learner's joins so two at once can't both take the week's last free class.
SELECT pg_advisory_xact_lock(hashtextextended('live-week:' || sqlc.arg(user_id)::bigint::text, 0));

-- name: LiveJoinsInWeek :many
SELECT kind, class_id FROM access_live_joins WHERE user_id = $1 AND week_start = $2;

-- name: RecordLiveJoin :exec
INSERT INTO access_live_joins (user_id, week_start, kind, class_id) VALUES ($1, $2, $3, $4)
ON CONFLICT DO NOTHING;

-- name: LearnerSchools :many
-- The schools a learner is in a class at: their plans open live classes for the learner too.
SELECT DISTINCT c.institution_id::bigint FROM classes_classenrollment e
JOIN classes_class c ON c.id = e.enrolled_class_id
WHERE e.student_id = $1 AND e.status = 'active' AND c.institution_id IS NOT NULL;

-- Maple Command's view of every payer (internal/access/command.go). A payer's phase follows standingOn:
-- paid while paid_until is today or later, else in the free month until a month after it started.

-- name: CommandSubscriptionCounts :one
SELECT COUNT(*) FILTER (WHERE paid_until >= sqlc.arg(today)::date)::bigint AS paid,
       COUNT(*) FILTER (WHERE (paid_until IS NULL OR paid_until < sqlc.arg(today)::date)
                          AND (trial_start + interval '1 month')::date > sqlc.arg(today)::date)::bigint AS trial,
       COUNT(*) FILTER (WHERE (paid_until IS NULL OR paid_until < sqlc.arg(today)::date)
                          AND (trial_start + interval '1 month')::date <= sqlc.arg(today)::date)::bigint AS locked
FROM access_subscriptions;

-- name: CommandSubscriptions :many
SELECT s.id, s.payer, COALESCE(u.full_name, i.name, '')::text AS name, COALESCE(p.name, '')::text AS plan_name,
       s.trial_start, s.paid_until, s.tier, s.plan_id
FROM access_subscriptions s
LEFT JOIN accounts_user u ON u.id = s.user_id
LEFT JOIN institutions_institution i ON i.id = s.school_id
LEFT JOIN access_plans p ON p.id = s.plan_id
ORDER BY s.updated_at DESC, s.id DESC
LIMIT 200;

-- name: CommandPlans :many
SELECT p.id, p.payer, p.name, p.tier, p.monthly_minor, p.currency, p.active,
       (SELECT COUNT(*) FROM access_subscriptions s WHERE s.plan_id = p.id AND s.paid_until >= sqlc.arg(today)::date)::bigint AS paying
FROM access_plans p
ORDER BY p.payer, p.position, p.id;
