-- name: FinanceProfilesOf :many
SELECT profile FROM fin_staff WHERE school_id = $1 AND user_id = $2 ORDER BY profile;

-- name: ClearFinanceProfiles :exec
DELETE FROM fin_staff WHERE school_id = $1 AND user_id = $2;

-- name: GiveFinanceProfile :exec
INSERT INTO fin_staff (school_id, user_id, profile, granted_by) VALUES ($1, $2, $3, $4)
ON CONFLICT DO NOTHING;

-- name: FinanceTeam :many
SELECT s.user_id, u.full_name, s.profile
FROM fin_staff s JOIN accounts_user u ON u.id = s.user_id
WHERE s.school_id = $1
ORDER BY u.full_name, s.user_id, s.profile;

-- name: SchoolBursars :many
-- Who operates a school's books: its Bursars still on its active staff, and its head teacher, who oversees them.
SELECT s.user_id FROM fin_staff s
JOIN institutions_institutionmembership m ON m.user_id = s.user_id AND m.institution_id = s.school_id
WHERE s.school_id = sqlc.arg(school_id) AND s.profile = 'bursar' AND m.status = 'active' AND m.role = ANY(sqlc.arg(staff_roles)::text[])
UNION
SELECT m.user_id FROM institutions_institutionmembership m
WHERE m.institution_id = sqlc.arg(school_id) AND m.status = 'active' AND m.role = 'headteacher'
ORDER BY 1;
