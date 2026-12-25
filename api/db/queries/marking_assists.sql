-- name: MarkingAssist :one
-- The suggestion for a piece of work as it stands: an activity's attempt or an assignment's submission.
SELECT id, status, requested_at, finished_at, suggestion, decision, problem FROM marking_assists
WHERE (attempt_id = sqlc.narg(attempt_id)::bigint OR submission_id = sqlc.narg(submission_id)::bigint) AND work_version = sqlc.arg(work_version);

-- name: MarkingAssistsOfAssignment :many
SELECT m.submission_id, m.work_version, m.id, m.status, m.requested_at, m.finished_at, m.suggestion, m.decision, m.problem
FROM marking_assists m JOIN assessments_submission s ON s.id = m.submission_id
WHERE s.assessment_id = sqlc.arg(assessment_id);

-- name: AssignmentForAssist :one
-- A hand-in with what it was set as, for the marking assistant. subject and class are '' where the work names no topic.
SELECT a.title::text AS title, COALESCE(a.instructions, '')::text AS instructions, COALESCE(sj.name, '')::text AS subject,
       COALESCE(cl.name, '')::text AS class_name, COALESCE(t.name, '')::text AS topic, s.student_id, s.answers_data,
       EXISTS (SELECT 1 FROM grading_graderecord g WHERE g.submission_id = s.id)::boolean AS graded
FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id
LEFT JOIN curriculum_topic t ON t.id = a.topic_id
LEFT JOIN curriculum_subject sj ON sj.id = t.subject_id
LEFT JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
WHERE s.id = sqlc.arg(submission_id);

-- name: DecideMarkingAssist :exec
UPDATE marking_assists
SET decision = sqlc.arg(decision), decision_reason = sqlc.arg(reason), final_marks = sqlc.arg(final_marks), decided_by = sqlc.arg(decided_by), decided_at = now()
WHERE id = sqlc.arg(id) AND decision = '';

-- name: PeopleAroundLearner :many
-- Every name that could be in a learner's work: their own, those they share a class with, who teaches them, who
-- looks after them, and their schools. kind is learner, other or school.
WITH mine AS (
    SELECT e.enrolled_class_id AS id FROM classes_classenrollment e WHERE e.student_id = sqlc.arg(learner)::bigint
)
SELECT DISTINCT kind::text AS kind, name::text AS name FROM (
    SELECT 'learner' AS kind, u.full_name AS name FROM accounts_user u WHERE u.id = sqlc.arg(learner)::bigint
    UNION ALL
    SELECT 'other', u.full_name FROM mine JOIN classes_classenrollment e ON e.enrolled_class_id = mine.id
    JOIN accounts_user u ON u.id = e.student_id WHERE u.id <> sqlc.arg(learner)::bigint
    UNION ALL
    SELECT 'other', u.full_name FROM mine JOIN classes_class c ON c.id = mine.id JOIN accounts_user u ON u.id = c.teacher_id
    UNION ALL
    SELECT 'other', u.full_name FROM parent_portal_parentstudentlink l JOIN accounts_parentprofile p ON p.id = l.parent_profile_id
    JOIN accounts_studentprofile s ON s.id = l.student_profile_id JOIN accounts_user u ON u.id = p.user_id WHERE s.user_id = sqlc.arg(learner)::bigint
    UNION ALL
    SELECT 'school', i.name FROM institutions_institutionmembership m JOIN institutions_institution i ON i.id = m.institution_id
    WHERE m.user_id = sqlc.arg(learner)::bigint
) people WHERE name <> '';

-- name: MarkingAssistReport :many
-- How each version of the assistant compares with the teachers who marked the same work, criterion by criterion.
WITH pairs AS (
    SELECT m.id, (c ->> 'marks')::int AS suggested, (m.final_marks ->> (c ->> 'key'))::int AS given
    FROM marking_assists m, jsonb_array_elements(m.suggestion -> 'criteria') c
    WHERE m.decision <> '' AND c ->> 'marks' IS NOT NULL AND m.final_marks ? (c ->> 'key')
), compared AS (
    SELECT id, count(*) AS criteria, count(*) FILTER (WHERE suggested = given) AS same, count(*) FILTER (WHERE suggested > given) AS over,
           count(*) FILTER (WHERE suggested < given) AS under, sum(abs(suggested - given)) AS off
    FROM pairs GROUP BY id
)
SELECT m.provider, m.model, m.prompt_version, count(*)::int AS asked, count(*) FILTER (WHERE m.status = 'failed')::int AS failed,
       count(*) FILTER (WHERE m.decision = 'accepted')::int AS accepted, count(*) FILTER (WHERE m.decision = 'amended')::int AS amended,
       count(*) FILTER (WHERE m.decision = 'rejected')::int AS rejected,
       COALESCE(sum((m.suggestion ->> 'unsupported')::int), 0)::int AS unsupported,
       COALESCE(sum(c.criteria), 0)::int AS criteria, COALESCE(sum(c.same), 0)::int AS same, COALESCE(sum(c.over), 0)::int AS over_marked,
       COALESCE(sum(c.under), 0)::int AS under_marked, COALESCE(sum(c.off), 0)::int AS marks_off,
       COALESCE(sum(m.input_tokens), 0)::bigint AS input_tokens, COALESCE(sum(m.output_tokens), 0)::bigint AS output_tokens
FROM marking_assists m LEFT JOIN compared c ON c.id = m.id
GROUP BY m.provider, m.model, m.prompt_version ORDER BY max(m.requested_at) DESC;
