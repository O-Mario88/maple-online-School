-- A learner's account page (internal/account).

-- name: LearnerAccount :one
-- The learner's name and phone, their first active school, their learner ID, their first approved
-- guardian, and their study preferences (null until saved). Text the learner has none of is ''.
SELECT u.full_name, COALESCE(u.phone, '')::text AS phone,
       COALESCE(school.name, '')::text AS school, COALESCE(sp.student_id_number, '')::text AS learner_id,
       COALESCE(guardian.full_name, '')::text AS guardian_name, COALESCE(guardian.relationship_type, '')::text AS guardian_relationship,
       p.daily_goal_minutes, p.study_time
FROM accounts_user u
LEFT JOIN accounts_studentprofile sp ON sp.user_id = u.id
LEFT JOIN LATERAL (
    SELECT i.name FROM institutions_institutionmembership m
    JOIN institutions_institution i ON i.id = m.institution_id
    WHERE m.user_id = u.id AND m.status = 'active'
    ORDER BY m.joined_at, m.id LIMIT 1
) school ON true
LEFT JOIN LATERAL (
    SELECT pu.full_name, l.relationship_type FROM parent_portal_parentstudentlink l
    JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
    JOIN accounts_user pu ON pu.id = pp.user_id
    WHERE l.student_profile_id = sp.id AND l.consent_status = 'approved' AND pu.is_active
    ORDER BY l.linked_at, l.id LIMIT 1
) guardian ON true
LEFT JOIN learner_preferences p ON p.account_id = u.id
WHERE u.id = $1;

-- name: SaveAccountName :exec
UPDATE accounts_user SET full_name = $2 WHERE id = $1;

-- name: SaveLearnerPreferences :exec
INSERT INTO learner_preferences (account_id, daily_goal_minutes, study_time) VALUES ($1, $2, $3)
ON CONFLICT (account_id) DO UPDATE
SET daily_goal_minutes = EXCLUDED.daily_goal_minutes, study_time = EXCLUDED.study_time, updated_at = now();
