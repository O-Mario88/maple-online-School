-- name: HubApplications :many
-- The applications the AI reviewed, in the hub's order, with whoever each is assigned to.
SELECT a.id, a.ref, a.app_id, a.name, a.email, a.flag, a.city, a.qualification, a.subjects, a.risk, a.status, a.applied_at,
       a.ai_minutes, a.photo_key, a.results, a.ai_summary, COALESCE(u.full_name, '')::text AS assigned_name
FROM command_hub_applications a
LEFT JOIN accounts_user u ON u.id = a.assigned_to
ORDER BY a.position, a.id;

-- name: HubDecisions :many
-- Every decision, note and assignment, newest first within each application.
SELECT application_id, action, note, override, by_name, decided_at
FROM command_hub_decisions
ORDER BY application_id, id DESC;

-- name: MapleApplicantEmails :many
SELECT id, email FROM accounts_user WHERE id = ANY(sqlc.arg(users)::bigint[]);

-- name: TrustCases :many
SELECT id, ref, tab, title, owner, flag, signal, risk, reported_at, status, ai, note
FROM command_trust_cases
ORDER BY tab, position, id;

-- name: CaseDecisions :many
SELECT case_id, action, note, by_name, decided_at
FROM command_case_decisions
ORDER BY case_id, id DESC;

-- name: TrustNetworkItems :many
-- School Network posts waiting for a moderator or reported, everywhere, for Maple's own moderators.
SELECT p.id, p.kind, p.body, p.created_at, u.full_name AS author_name, u.country_code AS author_country,
       (SELECT count(*) FROM net_reports r WHERE r.post_id = p.id AND r.status = 'open')::int AS reports,
       COALESCE((SELECT string_agg(DISTINCT r.reason, '; ') FROM net_reports r WHERE r.post_id = p.id AND r.status = 'open'), '')::text AS reasons
FROM net_posts p JOIN accounts_user u ON u.id = p.author_id
WHERE (p.status = 'pending' OR EXISTS (SELECT 1 FROM net_reports r WHERE r.post_id = p.id AND r.status = 'open'))
  AND p.status <> 'removed'
ORDER BY p.created_at DESC
LIMIT 100;

-- name: LockHubApplication :one
SELECT id, name, results, status
FROM command_hub_applications
WHERE ref = @ref
FOR UPDATE;

-- name: SetHubApplicationStatus :exec
UPDATE command_hub_applications SET status = @status WHERE id = @id;

-- name: AssignHubApplication :exec
UPDATE command_hub_applications SET assigned_to = @assigned_to WHERE id = @id;

-- name: AddHubDecision :exec
INSERT INTO command_hub_decisions (application_id, action, note, override, decided_by, by_name)
VALUES (@application_id, @action, @note, @override, sqlc.narg(decided_by), @by_name);

-- name: LockTrustCase :one
SELECT id, ref, tab, risk, status
FROM command_trust_cases
WHERE ref = @ref
FOR UPDATE;

-- name: SetTrustCase :exec
-- A decision without words keeps the reason an earlier one gave.
UPDATE command_trust_cases SET status = @status, note = COALESCE(NULLIF(@note::text, ''), note) WHERE id = @id;

-- name: AddCaseDecision :exec
INSERT INTO command_case_decisions (case_id, action, note, decided_by, by_name)
VALUES (@case_id, @action, @note, sqlc.narg(decided_by), @by_name);
