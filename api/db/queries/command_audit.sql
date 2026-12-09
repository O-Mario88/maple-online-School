-- name: AuditEvents :many
-- The audit log's events between two moments, newest in the chain first.
SELECT id, seq, n, ref, at, actor, email, photo_key, role, tenant, kind, action, resource, ip, severity, agent, hash, prev_hash
FROM command_security_events
WHERE at >= @since AND at < @until
ORDER BY seq DESC
LIMIT 2000;

-- name: AuditCounts :one
-- The log's tiles between two moments: every event, the critical ones, the privileged (critical or high), the reads
-- and exports of data, and the sign-ins.
SELECT count(*)::bigint AS total,
       count(*) FILTER (WHERE severity = 'Critical')::bigint AS critical,
       count(*) FILTER (WHERE severity IN ('Critical', 'High'))::bigint AS admin,
       count(*) FILTER (WHERE kind IN ('Data Access', 'Data Export', 'Student Data'))::bigint AS data_access,
       count(*) FILTER (WHERE kind = 'Authentication')::bigint AS auth
FROM command_security_events
WHERE at >= @since AND at < @until;

-- name: AuditDetails :many
SELECT event_id, at, ip_place, change_field, change_before, change_after, reference, details
FROM command_security_event_details
WHERE event_id = ANY(@ids::bigint[]);

-- name: AuditDetailSteps :many
SELECT event_id, at, label, by_name
FROM command_security_event_steps
WHERE event_id = ANY(@ids::bigint[])
ORDER BY event_id, position;

-- name: AuditDetailRelated :many
SELECT event_id, at, label, who
FROM command_security_event_related
WHERE event_id = ANY(@ids::bigint[])
ORDER BY event_id, position;

-- name: AuditFilters :many
SELECT kind, name FROM command_audit_filters ORDER BY kind, position;

-- name: AuditChain :many
-- Every event in the chain's order, to check each fingerprint against the one before it.
SELECT ref, at, actor, action, hash, prev_hash
FROM command_security_events
ORDER BY seq;

-- name: LockAuditLog :exec
-- One recording at a time, so each new event links to the one recorded just before it.
SELECT pg_advisory_xact_lock(hashtext('command_security_events'));

-- name: AuditLast :one
-- The newest event's fingerprint in the chain, and the highest number the log shows.
SELECT COALESCE((SELECT e.hash FROM command_security_events e ORDER BY e.seq DESC LIMIT 1), '')::text AS hash,
       COALESCE((SELECT max(e.n) FROM command_security_events e), 0)::integer AS n;

-- name: AddAuditEvent :exec
-- The event takes the next place in the chain from the log's own sequence.
INSERT INTO command_security_events (n, ref, at, actor, email, role, tenant, kind, action, resource, ip, severity, agent, hash, prev_hash)
VALUES (@n, @ref, @at, @actor, @email, @role, @tenant, @kind, @action, @resource, @ip, @severity, @agent, @hash, @prev_hash);

-- name: AuditActor :one
-- Who is recorded as doing something on the log.
SELECT full_name, email FROM accounts_user WHERE id = $1;
