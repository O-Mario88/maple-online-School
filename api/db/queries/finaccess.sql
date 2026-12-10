-- name: FinanceTeamSetUp :one
SELECT EXISTS (SELECT 1 FROM fin_staff WHERE school_id = $1)::bool;

-- name: FinanceProfilesOf :many
SELECT profile FROM fin_staff WHERE school_id = $1 AND user_id = $2 ORDER BY profile;

-- name: FinanceProfileRights :many
SELECT profile, rights FROM fin_profile_rights WHERE school_id = $1;

-- name: SetFinanceProfileRights :exec
INSERT INTO fin_profile_rights (school_id, profile, rights, updated_by) VALUES ($1, $2, $3, $4)
ON CONFLICT (school_id, profile) DO UPDATE SET rights = EXCLUDED.rights, updated_by = EXCLUDED.updated_by, updated_at = now();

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
