-- Practical activities (docs/curriculum-cbc.md, phase 5c): a practical's brief, and how a teacher saw a learner carry
-- it out.

-- name: UpsertPracticalBrief :exec
INSERT INTO practical_briefs (activity_id, objectives, preparation, safety, supervision, alternative)
VALUES (sqlc.arg(activity_id), sqlc.arg(objectives), sqlc.arg(preparation), sqlc.arg(safety), sqlc.arg(supervision), sqlc.arg(alternative))
ON CONFLICT (activity_id) DO UPDATE SET objectives = EXCLUDED.objectives, preparation = EXCLUDED.preparation,
    safety = EXCLUDED.safety, supervision = EXCLUDED.supervision, alternative = EXCLUDED.alternative;

-- name: PracticalBriefOf :one
SELECT * FROM practical_briefs WHERE activity_id = $1;

-- name: UpsertPracticalVerification :exec
INSERT INTO practical_verifications (attempt_id, method, alternative_used, note, verified_by)
VALUES (sqlc.arg(attempt_id), sqlc.arg(method), sqlc.arg(alternative_used), sqlc.arg(note), sqlc.arg(verified_by))
ON CONFLICT (attempt_id) DO UPDATE SET method = EXCLUDED.method, alternative_used = EXCLUDED.alternative_used,
    note = EXCLUDED.note, verified_by = EXCLUDED.verified_by, verified_at = now();

-- name: PracticalVerificationOf :one
SELECT v.method, v.alternative_used, v.note, v.verified_at, coalesce(u.full_name, '')::text AS verifier_name
FROM practical_verifications v LEFT JOIN accounts_user u ON u.id = v.verified_by
WHERE v.attempt_id = $1;
