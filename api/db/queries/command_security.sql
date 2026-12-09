-- name: SecurityAsOf :one
-- When the audit log last recorded an event: the security pages read their days and countdowns from it.
SELECT COALESCE(max(at), now())::timestamptz AS at FROM command_security_events;

-- name: SecurityPrivilegedCount :one
-- Privileged events (critical or high) between two moments.
SELECT count(*)::bigint FROM command_security_events
WHERE severity IN ('Critical', 'High') AND at >= @since AND at < @until;

-- name: SecurityPrivileged :many
-- The newest privileged events between two moments.
SELECT ref, at, actor, photo_key, action, severity
FROM command_security_events
WHERE severity IN ('Critical', 'High') AND at >= @since AND at < @until
ORDER BY at DESC, id DESC
LIMIT 5;

-- name: PrivacyOpenDeletions :one
-- Deletion requests still waiting or being worked on.
SELECT count(*)::bigint FROM command_privacy_requests
WHERE kind = 'Deletion' AND status IN ('Pending', 'Processing', 'Under Review');

-- name: PrivacyErasureFeed :many
-- Open deletion and export requests submitted between two moments, in the list's order.
SELECT ref, name, photo_key, kind, subject, due, status
FROM command_privacy_requests
WHERE kind IN ('Deletion', 'Export') AND status IN ('Pending', 'Processing', 'Under Review')
  AND submitted_at >= @since AND submitted_at < @until
ORDER BY position, id
LIMIT 5;

-- name: TicketsEscalatedCount :one
SELECT count(*)::bigint FROM command_support_tickets WHERE status = 'Escalated';

-- name: TicketsEscalatedFeed :many
-- Escalated tickets and AI Copilot tickets raised between two moments, in the list's order.
SELECT ref, subject, category, photo_key, level, assignee, status
FROM command_support_tickets
WHERE (status = 'Escalated' OR category = 'AI Copilot') AND created_at >= @since AND created_at < @until
ORDER BY position, id;

-- name: FailedLoginsBetween :many
SELECT hour, count FROM command_failed_logins WHERE hour >= @since AND hour < @until ORDER BY hour;

-- name: SecurityAlerts :many
-- Alerts raised between two moments and every one not yet resolved, newest first.
SELECT id, ref, title, detail, tenants, table_name, raised_at, status, severity, note
FROM command_security_alerts
WHERE (raised_at >= @since AND raised_at < @until) OR status <> 'Resolved'
ORDER BY raised_at DESC, id DESC;

-- name: SecurityAlertSteps :many
-- Every step an admin moved an alert on, oldest first within each alert.
SELECT alert_id, from_status, to_status, note, by_name, at
FROM command_security_alert_steps
WHERE alert_id = ANY(@ids::bigint[])
ORDER BY alert_id, at, from_status;

-- name: LockSecurityAlert :one
SELECT id, ref, status FROM command_security_alerts WHERE ref = @ref FOR UPDATE;

-- name: SetSecurityAlert :exec
UPDATE command_security_alerts SET status = @status, note = @note WHERE id = @id;

-- name: AddSecurityAlertStep :exec
INSERT INTO command_security_alert_steps (alert_id, from_status, to_status, note, by_user, by_name)
VALUES (@alert_id, @from_status, @to_status, @note, @by_user, @by_name);

-- name: RlsPolicies :many
SELECT table_name, enforced, cross_tenant_rows FROM command_rls_policies ORDER BY position, table_name;

-- name: LatestRlsRun :one
SELECT at, scheduled, by_name FROM command_rls_runs ORDER BY at DESC, id DESC LIMIT 1;

-- name: AddRlsRun :one
INSERT INTO command_rls_runs (scheduled, failed, by_user, by_name) VALUES (false, @failed, @by_user, @by_name) RETURNING at;

-- name: UnresolvedAlertOnTable :one
-- Whether an alert about a table is still open or contained.
SELECT EXISTS (SELECT 1 FROM command_security_alerts WHERE table_name = @table_name AND status <> 'Resolved');

-- name: NextAlertNumber :one
-- The number after the highest alert reference (CTA-118 → 119).
SELECT (COALESCE(max(substring(ref FROM '^CTA-([0-9]+)$')::int), 0) + 1)::int FROM command_security_alerts;

-- name: AddSecurityAlert :exec
INSERT INTO command_security_alerts (ref, title, detail, tenants, table_name, raised_at, status, severity)
VALUES (@ref, @title, @detail, @tenants, @table_name, now(), 'Open', 'Critical');
