-- Parent claim codes (internal/family, migration 00030).

-- name: IssueClaimCode :one
INSERT INTO parent_claim_codes (code_hash, student_id, school_id, issued_by, expires_at)
VALUES ($1, $2, $3, $4, $5)
RETURNING id, expires_at;

-- name: OpenClaimCode :one
-- An unused, unexpired code for a learner still active at the school that issued it, with what a parent
-- sees before linking: the learner's name, their class level there and the school. Locked for claiming.
SELECT c.id, c.student_id, c.school_id, c.issued_by,
       su.full_name AS student_name, i.name AS school_name,
       COALESCE((SELECT cl.name FROM classes_classenrollment e
                 JOIN classes_class k ON k.id = e.enrolled_class_id
                 JOIN curriculum_classlevel cl ON cl.id = k.class_level_id
                 WHERE e.student_id = c.student_id AND e.status = 'active' AND k.institution_id = c.school_id
                 ORDER BY cl.internal_canonical_grade DESC, cl.id LIMIT 1), '')::text AS class_name
FROM parent_claim_codes c
JOIN accounts_user su ON su.id = c.student_id AND su.is_active
JOIN institutions_institution i ON i.id = c.school_id
WHERE c.code_hash = $1 AND c.claimed_at IS NULL AND c.expires_at > now()
  AND EXISTS (SELECT 1 FROM institutions_institutionmembership m
              WHERE m.user_id = c.student_id AND m.institution_id = c.school_id AND m.role = 'student' AND m.status = 'active')
FOR UPDATE OF c;

-- name: UseClaimCode :exec
UPDATE parent_claim_codes SET claimed_by = $2, claimed_at = now(), link_id = $3 WHERE id = $1;

-- name: ParentProfileID :one
SELECT id FROM accounts_parentprofile WHERE user_id = $1;

-- name: CreateParentProfileFor :one
INSERT INTO accounts_parentprofile (user_id) VALUES ($1) RETURNING id;

-- name: StudentProfileID :one
SELECT id FROM accounts_studentprofile WHERE user_id = $1;

-- name: ParentStudentLink :one
-- The parent's existing link to the learner, if any.
SELECT l.id, l.consent_status
FROM parent_portal_parentstudentlink l
JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
WHERE pp.user_id = sqlc.arg(parent) AND sp.user_id = sqlc.arg(student)
ORDER BY l.id
LIMIT 1;

-- name: CreateFamilyLink :one
INSERT INTO parent_portal_parentstudentlink (relationship_type, consent_status, linked_at, parent_profile_id, student_profile_id)
VALUES ($1, $2, now(), $3, $4)
RETURNING id;
