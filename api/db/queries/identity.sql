-- name: UserByEmail :one
-- Match case-insensitively so "Student.A@..." and "student.a@..." are the same login.
SELECT id, password, email, full_name, country_code, role, is_active, email_verified, guardian_status, photo_key, tokens_from
FROM accounts_user
WHERE lower(email) = lower(sqlc.arg(email))
LIMIT 1;

-- name: UserByID :one
SELECT id, password, email, full_name, country_code, role, is_active, email_verified, guardian_status, photo_key, tokens_from
FROM accounts_user
WHERE id = $1;

-- name: Memberships :many
SELECT m.institution_id, i.name AS institution_name, m.role, m.status,
  COALESCE((SELECT array_agg(f.profile ORDER BY f.profile) FROM fin_staff f
    WHERE f.school_id = m.institution_id AND f.user_id = m.user_id), '{}')::text[] AS finance_profiles,
  (m.status = 'active' AND (m.role = 'counselor'
     OR (m.role = ANY(sqlc.arg(staff_roles)::text[])
         AND EXISTS (SELECT 1 FROM counselling_counsellors c
                     WHERE c.institution_id = m.institution_id AND c.user_id = m.user_id))))::boolean AS counsels
FROM institutions_institutionmembership m
JOIN institutions_institution i ON i.id = m.institution_id
WHERE m.user_id = sqlc.arg(user_id)
ORDER BY i.name, m.role;

-- name: ApprovedChildren :many
-- Only approved guardian links count. A matching phone number alone never
-- grants access to a child's records.
SELECT su.id AS user_id, su.full_name, l.relationship_type
FROM parent_portal_parentstudentlink l
JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
JOIN accounts_user su ON su.id = sp.user_id
WHERE pp.user_id = $1
  AND l.consent_status = 'approved'
  AND su.is_active
ORDER BY su.full_name;

-- name: RevokeToken :execrows
INSERT INTO identity_revoked_tokens (token_id, user_id, expires_at)
VALUES ($1, $2, $3)
ON CONFLICT (token_id) DO NOTHING;

-- name: OpenSession :exec
-- A device signed in: kept under its refresh token's id, which moves on each time the token is renewed.
INSERT INTO identity_sessions (user_id, refresh_id, expires_at, device)
VALUES (@user_id, @refresh_id, @expires_at, @device)
ON CONFLICT (refresh_id) DO NOTHING;

-- name: RecordSignIn :exec
-- A new sign-in, however it was made: the person's last one, and a line in their account's history.
WITH person AS (UPDATE accounts_user u SET last_login = now() WHERE u.id = @user_id RETURNING u.id AS signed_in)
INSERT INTO account_events (user_id, action, detail) SELECT signed_in, 'Signed in', @device::text FROM person;

-- name: MoveSession :execrows
UPDATE identity_sessions
SET refresh_id = @refresh_id, expires_at = @expires_at, seen_at = now(),
    device = CASE WHEN @device::text = '' THEN device ELSE @device END
WHERE refresh_id = @previous_id AND user_id = @user_id AND ended_at IS NULL;

-- name: EndSession :exec
UPDATE identity_sessions SET ended_at = now() WHERE refresh_id = @refresh_id AND ended_at IS NULL;
