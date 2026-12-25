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

-- name: AssessedWorkDetails :one
-- Whose work an activity attempt is, the activity, and the learner's own class the subject is read through (0 when
-- none of their classes covers it, as for a learner who studies on their own).
SELECT at.learner_id, split_part(u.full_name, ' ', 1)::text AS learner, a.id AS activity_id, a.title, a.kind,
       a.subject_id, (cardinality(a.tasks) > 0)::boolean AS has_tasks,
       COALESCE((SELECT t.full_name FROM accounts_user t WHERE t.id = sqlc.arg(teacher)), '')::text AS teacher,
       COALESCE(own.id, 0)::bigint AS class_id
FROM activity_attempts at
JOIN learning_activities a ON a.id = at.activity_id
JOIN accounts_user u ON u.id = at.learner_id
LEFT JOIN LATERAL (
    SELECT c.id FROM classes_classenrollment e
    JOIN classes_class c ON c.id = e.enrolled_class_id AND c.class_level_id = a.class_level_id
    JOIN institutions_institutionsubject s ON s.id = c.institution_subject_id AND s.subject_id = a.subject_id
    WHERE e.student_id = at.learner_id AND e.status = 'active'
    ORDER BY (c.id = a.audience_class_id) DESC NULLS LAST, c.id
    LIMIT 1) own ON true
WHERE at.id = sqlc.arg(attempt);
