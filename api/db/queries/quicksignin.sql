-- name: CloseExpiredQRSignIns :exec
-- Codes nobody used free up, so a new computer may show the same four characters later.
UPDATE qr_sign_ins SET consumed_at = now() WHERE consumed_at IS NULL AND expires_at <= now();

-- name: AddQRSignIn :one
INSERT INTO qr_sign_ins (code, poll_hash, expires_at)
VALUES ($1, $2, $3)
ON CONFLICT DO NOTHING
RETURNING id;

-- name: QRSignInByCode :one
-- The newest sign-in that showed this code, used or not, locked while a phone approves it.
SELECT id, expires_at, approved_by, consumed_at
FROM qr_sign_ins WHERE code = $1
ORDER BY id DESC LIMIT 1
FOR UPDATE;

-- name: ApproveQRSignIn :exec
UPDATE qr_sign_ins SET approved_by = $2, approved_at = now() WHERE id = $1;

-- name: QRSignInByPoll :one
SELECT id, expires_at, approved_by, consumed_at
FROM qr_sign_ins WHERE poll_hash = $1
FOR UPDATE;

-- name: ConsumeQRSignIn :exec
UPDATE qr_sign_ins SET consumed_at = now() WHERE id = $1;

-- name: SchoolMemberRole :one
-- Whether the person holds one of the roles at the school.
SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
               WHERE user_id = $1 AND institution_id = $2 AND status = 'active'
                 AND role = ANY(sqlc.arg(roles)::text[]))::boolean;

-- name: RevokeLearnerBadges :execrows
UPDATE learner_badges SET revoked_at = now()
WHERE learner_id = $1 AND institution_id = $2 AND revoked_at IS NULL;

-- name: AddLearnerBadge :exec
INSERT INTO learner_badges (learner_id, institution_id, code_hash, pin_hash, issued_by)
VALUES ($1, $2, $3, $4, $5);

-- name: LearnerBadgeByCode :one
-- The badge in use with this code, and whether its learner may still sign in, locked while a PIN is checked. A learner
-- whose place the school ended may: the badge can be their only way to the work that stays theirs. One the school
-- suspended may not.
SELECT b.id, b.learner_id, b.pin_hash, b.failed_pins, b.locked_until,
       (u.is_active AND EXISTS (SELECT 1 FROM institutions_institutionmembership m
                                WHERE m.user_id = b.learner_id AND m.institution_id = b.institution_id AND m.role = 'student'
                                  AND (m.status = 'active' OR EXISTS (
                                        SELECT 1 FROM learner_departures d
                                         WHERE d.learner_id = m.user_id AND d.school_id = m.institution_id
                                           AND d.ended_at IS NOT NULL AND d.cancelled_at IS NULL))))::boolean AS may_sign_in
FROM learner_badges b
JOIN accounts_user u ON u.id = b.learner_id
WHERE b.code_hash = $1 AND b.revoked_at IS NULL
FOR UPDATE OF b;

-- name: BadgePinFailed :exec
-- A wrong PIN counts; the fifth in a row rests the badge and starts the count again.
UPDATE learner_badges
SET failed_pins = CASE WHEN failed_pins + 1 >= sqlc.arg(max_fails)::int THEN 0 ELSE failed_pins + 1 END,
    locked_until = CASE WHEN failed_pins + 1 >= sqlc.arg(max_fails)::int THEN sqlc.arg(locked_until)::timestamptz ELSE locked_until END
WHERE id = $1;

-- name: BadgePinPassed :exec
UPDATE learner_badges SET failed_pins = 0, locked_until = NULL WHERE id = $1;
