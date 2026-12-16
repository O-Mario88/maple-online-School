-- A Kenyan Senior School's pathway tier (migration 00294, docs/kenya-assessment-chain.md A6). The handler checks the
-- caller works at the school and, to change it, leads it.

-- name: SchoolSeniorPathways :one
SELECT p.tier, p.pathways, COALESCE(NULLIF(u.full_name, ''), u.email, '')::text AS updated_by, p.updated_at
FROM school_senior_pathways p
LEFT JOIN accounts_user u ON u.id = p.updated_by
WHERE p.institution_id = $1;

-- name: SaveSchoolSeniorPathways :exec
INSERT INTO school_senior_pathways (institution_id, tier, pathways, updated_by)
VALUES (sqlc.arg(institution_id), sqlc.arg(tier), sqlc.arg(pathways)::text[], sqlc.arg(updated_by))
ON CONFLICT (institution_id) DO UPDATE SET tier = EXCLUDED.tier, pathways = EXCLUDED.pathways,
    updated_by = EXCLUDED.updated_by, updated_at = now();
