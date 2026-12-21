-- Notifications about school work (internal/worknotes): when it is set, and when it is marked.

-- name: WorkSetDetails :one
SELECT a.title, a.due_at, COALESCE(u.full_name, '')::text AS teacher
FROM assessments_assessment a LEFT JOIN accounts_user u ON u.id = a.created_by_id
WHERE a.id = $1;

-- name: AddWorkSetNotifications :exec
-- Each learner the work reaches once, and each parent the school has approved, once for each of their children. The
-- parent's link ends with the learner, so it opens on that child.
WITH reached AS (
    SELECT l.student_id FROM assessment_classes t JOIN class_space_learners l ON l.space_id = t.space_id
    WHERE t.assessment_id = sqlc.arg(assessment_id)
    UNION
    SELECT e.student_id FROM assessment_classes t
    JOIN classes_classenrollment e ON e.enrolled_class_id = t.class_id AND e.status = 'active'
    WHERE t.assessment_id = sqlc.arg(assessment_id)
)
INSERT INTO inbox_notifications (user_id, kind, title, body, link)
SELECT r.student_id, 'assignment', 'New work: ' || sqlc.arg(work)::text, sqlc.arg(body)::text, sqlc.arg(learner_link)::text
FROM reached r
UNION ALL
SELECT DISTINCT pp.user_id, 'assignment', 'New work for ' || split_part(u.full_name, ' ', 1) || ': ' || sqlc.arg(work)::text,
       sqlc.arg(body)::text, sqlc.arg(parent_link)::text || r.student_id
FROM reached r
JOIN accounts_user u ON u.id = r.student_id
JOIN accounts_studentprofile sp ON sp.user_id = r.student_id
JOIN parent_portal_parentstudentlink l ON l.student_profile_id = sp.id AND l.consent_status = 'approved'
JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id;

-- name: SubmissionMark :one
SELECT score::float8 FROM grading_graderecord WHERE submission_id = $1;

-- name: MarkedWorkDetails :one
SELECT a.id AS assessment_id, a.title, a.max_score::float8 AS max_score, s.student_id,
       split_part(u.full_name, ' ', 1)::text AS learner
FROM assessments_submission s
JOIN assessments_assessment a ON a.id = s.assessment_id
JOIN accounts_user u ON u.id = s.student_id
WHERE s.id = $1;
