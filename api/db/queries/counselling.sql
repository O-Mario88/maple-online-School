-- A confidential counselling record (docs/curriculum-ncdc.md section 14, N8c). A session is read by its author alone:
-- every query that returns what was said names the author. A school's leaders read counts and due follow-ups only.

-- name: CounselStaff :one
-- Whether the user works at any school (the guide is for staff alone).
SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership m
               WHERE m.user_id = sqlc.arg(user_id) AND m.status = 'active'
                 AND m.role = ANY(sqlc.arg(staff_roles)::text[]))::boolean AS staff;

-- name: CounselSchools :many
-- The schools where the user counsels: by the counselor role, or named by the school while still on its staff.
SELECT i.id, i.name
FROM institutions_institution i
WHERE EXISTS (SELECT 1 FROM institutions_institutionmembership m
              WHERE m.institution_id = i.id AND m.user_id = sqlc.arg(user_id) AND m.status = 'active'
                AND (m.role = 'counselor'
                     OR (m.role = ANY(sqlc.arg(staff_roles)::text[])
                         AND EXISTS (SELECT 1 FROM counselling_counsellors c
                                     WHERE c.institution_id = i.id AND c.user_id = sqlc.arg(user_id)))))
ORDER BY i.name, i.id;

-- name: CounselLearners :many
-- A school's active learners, to choose who a session was with.
SELECT u.id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name
FROM institutions_institutionmembership m
JOIN accounts_user u ON u.id = m.user_id
WHERE m.institution_id = $1 AND m.status = 'active' AND m.role = 'student'
ORDER BY name, u.id;

-- name: CounselLearnersIn :many
-- Which of the given users are the school's active learners.
SELECT m.user_id
FROM institutions_institutionmembership m
WHERE m.institution_id = sqlc.arg(school) AND m.status = 'active' AND m.role = 'student'
  AND m.user_id = ANY(sqlc.arg(learner_ids)::bigint[]);

-- name: CreateCounselSession :one
INSERT INTO counselling_sessions (institution_id, author_id, held_on, style, area, notes_agreed, notes, plan, referral, follow_up_on)
VALUES (sqlc.arg(school), sqlc.arg(author_id), sqlc.arg(held_on), sqlc.arg(style), sqlc.arg(area), sqlc.arg(notes_agreed),
        sqlc.arg(notes), sqlc.arg(plan), sqlc.arg(referral), sqlc.narg(follow_up_on))
RETURNING id;

-- name: AddCounselLearner :exec
INSERT INTO counselling_session_learners (session_id, learner_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: MyCounselSessions :many
-- The author's own sessions, newest first. Only ever called with the signed-in user as the author.
SELECT s.id, s.institution_id, i.name AS school_name, s.held_on, s.style, s.area, s.notes_agreed, s.notes, s.plan,
       s.referral, s.follow_up_on, s.closed_at, s.updated_at
FROM counselling_sessions s
JOIN institutions_institution i ON i.id = s.institution_id
WHERE s.author_id = sqlc.arg(author_id)
ORDER BY s.held_on DESC, s.id DESC
LIMIT 200;

-- name: MyCounselSessionLearners :many
-- Who the author's sessions were with.
SELECT sl.session_id, u.id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name
FROM counselling_session_learners sl
JOIN counselling_sessions s ON s.id = sl.session_id
JOIN accounts_user u ON u.id = sl.learner_id
WHERE s.author_id = sqlc.arg(author_id)
ORDER BY name, u.id;

-- name: UpdateCounselSession :one
-- The author changes the plan, referral or follow-up after the session, or closes it; no one else matches.
UPDATE counselling_sessions
SET plan = sqlc.arg(plan), referral = sqlc.arg(referral), follow_up_on = sqlc.narg(follow_up_on),
    closed_at = CASE WHEN sqlc.arg(closed)::boolean THEN COALESCE(closed_at, now()) ELSE NULL END,
    updated_at = now()
WHERE id = sqlc.arg(id) AND author_id = sqlc.arg(author_id)
RETURNING held_on;

-- name: CounselLeadSchool :one
-- A school and whether the user leads it (headteacher, deputy or director of studies).
SELECT i.id, i.name,
       EXISTS (SELECT 1 FROM institutions_institutionmembership m
               WHERE m.institution_id = i.id AND m.user_id = sqlc.arg(user_id) AND m.status = 'active'
                 AND m.role = ANY(sqlc.arg(lead_roles)::text[]))::boolean AS leads
FROM institutions_institution i
WHERE i.id = sqlc.arg(school);

-- name: CounselTerm :one
-- The term the counts cover: the one asked for, else the school's active term, else its latest.
SELECT t.id, t.name, t.start_date, t.end_date
FROM scheduling_academicterm t
WHERE t.institution_id = sqlc.arg(school)
  AND (sqlc.narg(term_id)::bigint IS NULL OR t.id = sqlc.narg(term_id)::bigint)
ORDER BY t.is_active DESC, t.start_date DESC
LIMIT 1;

-- name: CounselCounts :one
-- How many sessions the school's counsellors held between two dates, by style and area. Never what was said.
SELECT count(*)::int AS sessions,
       count(*) FILTER (WHERE style = 'individual')::int AS individual,
       count(*) FILTER (WHERE style = 'group')::int AS grouped,
       count(*) FILTER (WHERE area = 'academic')::int AS academic,
       count(*) FILTER (WHERE area = 'career')::int AS career,
       count(*) FILTER (WHERE area = 'psychosocial')::int AS psychosocial,
       count(*) FILTER (WHERE referral <> '')::int AS referred
FROM counselling_sessions
WHERE institution_id = sqlc.arg(school) AND held_on BETWEEN sqlc.arg(from_date) AND sqlc.arg(to_date);

-- name: CounselDue :many
-- The follow-ups due by a date at the school, by counsellor and day: how many, never with whom or why.
SELECT COALESCE(NULLIF(u.full_name, ''), u.email)::text AS counsellor, s.follow_up_on AS due_on, count(*)::int AS sessions
FROM counselling_sessions s
JOIN accounts_user u ON u.id = s.author_id
WHERE s.institution_id = sqlc.arg(school) AND s.closed_at IS NULL AND s.follow_up_on <= sqlc.arg(by_date)
GROUP BY u.id, counsellor, s.follow_up_on
ORDER BY s.follow_up_on, counsellor;

-- name: CounselCounsellors :many
-- The school's counsellors: those with the counselor role, and the staff it has named.
SELECT u.id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name,
       bool_or(m.role = 'counselor')::boolean AS by_role
FROM institutions_institutionmembership m
JOIN accounts_user u ON u.id = m.user_id
WHERE m.institution_id = sqlc.arg(school) AND m.status = 'active'
  AND (m.role = 'counselor'
       OR (m.role = ANY(sqlc.arg(staff_roles)::text[])
           AND EXISTS (SELECT 1 FROM counselling_counsellors c WHERE c.institution_id = m.institution_id AND c.user_id = u.id)))
GROUP BY u.id, name
ORDER BY name, u.id;

-- name: CounselNameable :many
-- The school's teachers a leader may name to counsel.
SELECT DISTINCT u.id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name
FROM institutions_institutionmembership m
JOIN accounts_user u ON u.id = m.user_id
WHERE m.institution_id = sqlc.arg(school) AND m.status = 'active' AND m.role = ANY(sqlc.arg(staff_roles)::text[])
ORDER BY name, u.id;

-- name: NameCounsellor :execrows
INSERT INTO counselling_counsellors (institution_id, user_id, named_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING;

-- name: UnnameCounsellor :execrows
DELETE FROM counselling_counsellors WHERE institution_id = $1 AND user_id = $2;
