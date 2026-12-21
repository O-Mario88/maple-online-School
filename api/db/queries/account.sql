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
WITH changed AS (UPDATE accounts_user u SET full_name = $2 WHERE u.id = $1 AND u.full_name <> $2 RETURNING u.id AS person)
INSERT INTO account_events (user_id, action) SELECT person, 'Changed profile details' FROM changed;

-- name: SaveLearnerPreferences :exec
INSERT INTO learner_preferences (account_id, daily_goal_minutes, study_time) VALUES ($1, $2, $3)
ON CONFLICT (account_id) DO UPDATE
SET daily_goal_minutes = EXCLUDED.daily_goal_minutes, study_time = EXCLUDED.study_time, updated_at = now();

-- name: LearnerSettings :one
-- The learner's switches, Maple's defaults when they have never changed one.
SELECT COALESCE(s.low_data, false)::boolean AS low_data,
       COALESCE(s.wifi_only_downloads, true)::boolean AS wifi_only_downloads,
       COALESCE(s.study_reminders, false)::boolean AS study_reminders,
       COALESCE(s.squad_leaderboard, true)::boolean AS squad_leaderboard,
       COALESCE(s.sms_from_teachers, false)::boolean AS sms_from_teachers
FROM accounts_user u
LEFT JOIN learner_settings s ON s.account_id = u.id
WHERE u.id = $1;

-- name: SaveLearnerSettings :exec
INSERT INTO learner_settings (account_id, low_data, wifi_only_downloads, study_reminders, squad_leaderboard, sms_from_teachers)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (account_id) DO UPDATE
SET low_data = EXCLUDED.low_data, wifi_only_downloads = EXCLUDED.wifi_only_downloads,
    study_reminders = EXCLUDED.study_reminders, squad_leaderboard = EXCLUDED.squad_leaderboard,
    sms_from_teachers = EXCLUDED.sms_from_teachers, updated_at = now();

-- name: QueueLearnerSMS :execrows
-- Records a text to a learner who asked for teachers' messages by SMS and has a phone; nothing otherwise.
-- Maple has no SMS provider yet, so the provider is the sandbox and the text never leaves the machine.
INSERT INTO sms_outbox (school_id, to_phone, body, purpose, sent_by, account_id)
SELECT sqlc.narg(school_id)::bigint, u.phone, sqlc.arg(body)::text, 'teacher_message', sqlc.narg(sent_by)::bigint, u.id
FROM accounts_user u
JOIN learner_settings s ON s.account_id = u.id AND s.sms_from_teachers
WHERE u.id = sqlc.arg(learner)::bigint AND u.is_active AND length(COALESCE(u.phone, '')) BETWEEN 3 AND 40;
