-- Guardian consent for learners under 18 (migration 00094).

-- name: GuardianStatus :one
SELECT role, guardian_status FROM accounts_user WHERE id = $1 FOR UPDATE;

-- name: SetPendingGuardian :exec
UPDATE accounts_user SET guardian_status = 'pending' WHERE id = $1;

-- name: ReplaceOpenConsentRequests :exec
UPDATE guardian_consent_requests SET replaced_at = now()
WHERE learner_id = $1 AND decided_at IS NULL AND replaced_at IS NULL;

-- name: AddConsentRequest :one
INSERT INTO guardian_consent_requests (learner_id, guardian_email, message, token_hash, expires_at)
VALUES ($1, $2, $3, $4, $5)
RETURNING id, expires_at;

-- name: LatestConsentRequest :one
SELECT guardian_email, expires_at, decision FROM guardian_consent_requests
WHERE learner_id = $1 AND replaced_at IS NULL
ORDER BY created_at DESC, id DESC
LIMIT 1;

-- name: ConsentRequestByHash :one
-- The request a token opens, with what the guardian sees: the learner's name, birthday and school, if any.
SELECT c.id, c.learner_id, c.expires_at, c.replaced_at, c.decided_at, u.full_name, u.date_of_birth,
       COALESCE((SELECT i.name FROM institutions_institutionmembership m JOIN institutions_institution i ON i.id = m.institution_id
                 WHERE m.user_id = c.learner_id ORDER BY m.id LIMIT 1), '')::text AS school
FROM guardian_consent_requests c
JOIN accounts_user u ON u.id = c.learner_id
WHERE c.token_hash = $1;

-- name: DecideConsentRequest :execrows
UPDATE guardian_consent_requests
SET decided_at = now(), decision = sqlc.arg(decision), terms_version = sqlc.arg(terms_version)
WHERE id = sqlc.arg(id) AND decided_at IS NULL AND replaced_at IS NULL AND expires_at > now();

-- name: SetGuardianPermissions :exec
-- What the guardian who agreed allows (migration 00363); a later consent replaces an earlier one's choices.
INSERT INTO guardian_permissions (learner_id, video_off, message_teachers, leaderboards, consent_request_id)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (learner_id) DO UPDATE SET video_off = EXCLUDED.video_off, message_teachers = EXCLUDED.message_teachers,
    leaderboards = EXCLUDED.leaderboards, consent_request_id = EXCLUDED.consent_request_id, set_at = now();

-- name: ApproveGuardian :exec
UPDATE accounts_user SET guardian_status = 'approved' WHERE id = $1 AND guardian_status = 'pending';

-- name: ConsentRequestsToday :one
-- How many requests a learner sent in the last day: a learner may email only a few addresses through Maple.
SELECT count(*) FROM guardian_consent_requests WHERE learner_id = $1 AND created_at > now() - interval '1 day';
