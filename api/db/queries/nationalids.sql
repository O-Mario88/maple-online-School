-- A learner's national identifiers (migration 00292, docs/kenya-assessment-chain.md A2). The handler checks who may
-- read and change them.

-- name: LearnerNationalIDs :one
SELECT n.knec_assessment_number, n.nemis_upi, n.kjsea_report_verified,
       COALESCE(NULLIF(v.full_name, ''), v.email, '')::text AS verified_by_name, n.verified_at
FROM learner_national_ids n
LEFT JOIN accounts_user v ON v.id = n.verified_by
WHERE n.account_id = $1 AND n.country_code = $2;

-- name: SaveLearnerNationalIDs :exec
INSERT INTO learner_national_ids (account_id, country_code, knec_assessment_number, nemis_upi, kjsea_report_verified,
    verified_by, verified_at)
VALUES (sqlc.arg(account_id), sqlc.arg(country_code), sqlc.narg(knec_assessment_number), sqlc.narg(nemis_upi),
    sqlc.arg(kjsea_report_verified), sqlc.narg(verified_by), sqlc.narg(verified_at))
ON CONFLICT (account_id, country_code) DO UPDATE SET
    knec_assessment_number = EXCLUDED.knec_assessment_number, nemis_upi = EXCLUDED.nemis_upi,
    kjsea_report_verified = EXCLUDED.kjsea_report_verified,
    -- A confirmation that still stands keeps who made it; a new one names its author.
    verified_by = CASE WHEN EXCLUDED.kjsea_report_verified
                       THEN COALESCE(EXCLUDED.verified_by, learner_national_ids.verified_by) END,
    verified_at = EXCLUDED.verified_at, updated_at = now();
