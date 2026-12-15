-- School accommodations (migration 00064, docs/curriculum-cbc.md phase 6b). The handler checks the caller may
-- see the school's arrangements before any of these run.

-- name: SchoolLearners :many
-- The school's active learners, to arrange an alternative for.
SELECT u.id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name
FROM institutions_institutionmembership m
JOIN accounts_user u ON u.id = m.user_id
WHERE m.institution_id = $1 AND m.role = 'student' AND m.status = 'active'
ORDER BY name, u.id;

-- name: IsSchoolLearner :one
SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
               WHERE institution_id = $1 AND user_id = $2 AND role = 'student' AND status = 'active')::boolean;

-- name: SchoolAccommodations :many
-- A school's arrangements: current ones by learner, then the most recently withdrawn.
SELECT a.id, a.learner_id, COALESCE(NULLIF(l.full_name, ''), l.email)::text AS learner_name,
       a.subject_id, COALESCE(s.code, '')::text AS subject_code, s.name AS subject_name, a.note,
       COALESCE(ab.full_name, '')::text AS arranged_by_name, a.arranged_at,
       COALESCE(wb.full_name, '')::text AS withdrawn_by_name, a.withdrawn_at
FROM school_accommodations a
JOIN accounts_user l ON l.id = a.learner_id
JOIN curriculum_subject s ON s.id = a.subject_id
LEFT JOIN accounts_user ab ON ab.id = a.arranged_by
LEFT JOIN accounts_user wb ON wb.id = a.withdrawn_by
WHERE a.institution_id = $1
ORDER BY a.withdrawn_at IS NOT NULL, a.withdrawn_at DESC, learner_name, a.id
LIMIT 500;

-- name: HasCurrentAccommodation :one
SELECT EXISTS (SELECT 1 FROM school_accommodations
               WHERE institution_id = $1 AND learner_id = $2 AND subject_id = $3 AND withdrawn_at IS NULL)::boolean;

-- name: ArrangeAccommodation :exec
INSERT INTO school_accommodations (institution_id, learner_id, subject_id, note, arranged_by)
VALUES (sqlc.arg(institution_id), sqlc.arg(learner_id), sqlc.arg(subject_id), sqlc.arg(note), sqlc.arg(arranged_by));

-- name: SchoolAccommodation :one
-- One of a school's arrangements, to withdraw it.
SELECT id, withdrawn_at FROM school_accommodations WHERE id = $1 AND institution_id = $2;

-- name: WithdrawAccommodation :exec
UPDATE school_accommodations SET withdrawn_by = sqlc.arg(withdrawn_by), withdrawn_at = now()
WHERE id = sqlc.arg(id) AND withdrawn_at IS NULL;

-- name: LearnerArrangedAlternatives :many
-- The alternatives arranged for a learner at the schools where they are still an active learner.
SELECT DISTINCT COALESCE(s.code, '')::text AS code
FROM school_accommodations a
JOIN curriculum_subject s ON s.id = a.subject_id
JOIN institutions_institutionmembership m
  ON m.institution_id = a.institution_id AND m.user_id = a.learner_id AND m.role = 'student' AND m.status = 'active'
WHERE a.learner_id = $1 AND a.withdrawn_at IS NULL
ORDER BY code;
