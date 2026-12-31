-- Notifications about school work (internal/worknotes): when it is set, and when it is marked.

-- name: WorkSetDetails :one
SELECT a.title, a.due_at, a.opens_at, COALESCE(u.full_name, '')::text AS teacher
FROM assessments_assessment a LEFT JOIN accounts_user u ON u.id = a.created_by_id
WHERE a.id = $1;

-- name: AddWorkSetNotifications :exec
-- Each learner the work reaches once, less those in except_learners, and each parent the school has approved, once for
-- each of their children. The parent's link ends with the learner, so it opens on that child.
WITH reached AS (
    SELECT l.student_id FROM assessment_classes t JOIN class_space_learners l ON l.space_id = t.space_id
    WHERE t.assessment_id = sqlc.arg(assessment_id)
    UNION
    SELECT e.student_id FROM assessment_classes t
    JOIN classes_classenrollment e ON e.enrolled_class_id = t.class_id AND e.status = 'active'
    WHERE t.assessment_id = sqlc.arg(assessment_id)
), told AS (
    SELECT student_id FROM reached WHERE NOT (student_id = ANY(sqlc.arg(except_learners)::bigint[]))
)
INSERT INTO inbox_notifications (user_id, kind, title, body, link)
SELECT r.student_id, 'assignment', 'New work: ' || sqlc.arg(work)::text, sqlc.arg(body)::text, sqlc.arg(learner_link)::text
FROM told r
UNION ALL
SELECT DISTINCT pp.user_id, 'assignment', 'New work for ' || split_part(u.full_name, ' ', 1) || ': ' || sqlc.arg(work)::text,
       sqlc.arg(body)::text, sqlc.arg(parent_link)::text || r.student_id
FROM told r
JOIN accounts_user u ON u.id = r.student_id
JOIN accounts_studentprofile sp ON sp.user_id = r.student_id
JOIN parent_portal_parentstudentlink l ON l.student_profile_id = sp.id AND l.consent_status = 'approved'
JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
WHERE parent_takes(pp.user_id, 'assignment');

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

-- name: ActivitySetDetails :one
SELECT a.title, a.kind, a.due_at, (cardinality(a.tasks) > 0)::boolean AS has_tasks,
       COALESCE((SELECT u.full_name FROM accounts_user u
                 WHERE u.id = COALESCE((SELECT p.set_by FROM project_settings p WHERE p.activity_id = a.id AND a.origin = 'maple' ORDER BY p.set_at DESC LIMIT 1), a.created_by)), '')::text AS teacher
FROM learning_activities a WHERE a.id = $1;

-- name: TellActivitySet :execrows
-- Each learner the activity is set for who has not been told of it, and each of their approved parents once for each child.
-- {key} in the learner's link is the subject as their own pages name it.
WITH theirs AS (
    SELECT DISTINCT e.student_id FROM classes_classenrollment e
    JOIN classes_class c ON c.id = e.enrolled_class_id
    JOIN learning_activities a ON a.id = sqlc.arg(activity_id)
    WHERE e.status = 'active'
      AND (c.institution_id = a.institution_id OR EXISTS (SELECT 1 FROM project_settings p WHERE p.activity_id = a.id AND p.class_id = c.id))
), told AS (
    INSERT INTO learning_activity_told (activity_id, learner_id)
    SELECT sqlc.arg(activity_id), t.student_id FROM theirs t WHERE learning_activity_set_for(sqlc.arg(activity_id), t.student_id)
    ON CONFLICT DO NOTHING
    RETURNING learner_id
)
INSERT INTO inbox_notifications (user_id, kind, title, body, link)
SELECT t.learner_id, 'assignment', 'New work: ' || sqlc.arg(work)::text, sqlc.arg(body)::text,
       replace(sqlc.arg(learner_link)::text, '{key}', learner_subject_key(t.learner_id, a.class_level_id, a.subject_id))
FROM told t JOIN learning_activities a ON a.id = sqlc.arg(activity_id)
UNION ALL
SELECT DISTINCT pp.user_id, 'assignment', 'New work for ' || split_part(u.full_name, ' ', 1) || ': ' || sqlc.arg(work)::text,
       sqlc.arg(body)::text, sqlc.arg(parent_link)::text || t.learner_id
FROM told t
JOIN accounts_user u ON u.id = t.learner_id
JOIN accounts_studentprofile sp ON sp.user_id = t.learner_id
JOIN parent_portal_parentstudentlink l ON l.student_profile_id = sp.id AND l.consent_status = 'approved'
JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
WHERE parent_takes(pp.user_id, 'assignment');

-- name: ActivitiesJustOpened :many
-- Published activities whose opening time came within the last day: their learners are told now, not when they were saved.
SELECT id FROM learning_activities
WHERE status = 'published' AND NOT follow_up_only AND opens_at <= sqlc.arg(now)::timestamptz
  AND opens_at > sqlc.arg(now)::timestamptz - interval '1 day'
ORDER BY opens_at, id;

-- name: ClaimOpenedFollowUps :many
-- Independent checks that have opened and whose learner has not been told, each claimed once.
UPDATE activity_follow_ups f SET told_at = sqlc.arg(now)::timestamptz
FROM learning_activities a
WHERE a.id = f.activity_id AND f.id IN (
    SELECT w.id FROM activity_follow_ups w
    WHERE w.status = 'scheduled' AND w.told_at IS NULL AND w.opens_at <= sqlc.arg(now)::timestamptz AND w.due_at > sqlc.arg(now)::timestamptz
    ORDER BY w.opens_at, w.id LIMIT sqlc.arg(batch) FOR UPDATE SKIP LOCKED)
RETURNING f.learner_id, f.activity_id, f.due_at, a.title, a.kind, (cardinality(a.tasks) > 0)::boolean AS has_tasks,
          COALESCE(learner_subject_key(f.learner_id, a.class_level_id, a.subject_id), 'subject-' || a.subject_id)::text AS subject_key;

-- name: ClaimRetentionDays :many
-- Retention days that have come with no check set, each claimed once, with who planned them.
UPDATE activity_follow_up_plans p SET retention_told_at = sqlc.arg(now)::timestamptz
FROM activity_attempts at, learning_activities a, accounts_user u
WHERE at.id = p.source_attempt_id AND a.id = at.activity_id AND u.id = p.learner_id AND p.id IN (
    SELECT w.plan_id FROM follow_up_retention_waiting w JOIN activity_follow_up_plans k ON k.id = w.plan_id
    WHERE w.retention_told_at IS NULL AND w.retention_on <= (sqlc.arg(now)::timestamptz AT TIME ZONE 'Africa/Kampala')::date
    ORDER BY w.retention_on, w.plan_id LIMIT sqlc.arg(batch) FOR UPDATE OF k SKIP LOCKED)
RETURNING p.created_by, p.learner_id, a.id AS activity_id, a.title, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS learner_name;

-- name: TellReadingSet :exec
-- Each learner of a class a library item is about to be shared with, unless they already have it on the same terms, and, where
-- the teacher requires it, their approved parents. It runs before the item is assigned.
WITH reached AS (
    SELECT DISTINCT e.student_id FROM classes_classenrollment e
    WHERE e.enrolled_class_id = sqlc.arg(class_id) AND e.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM resources_contentassignment x
                      WHERE x.content_item_id = sqlc.arg(item_id) AND x.student_id = e.student_id AND x.assigned_by_type = 'teacher'
                        AND x.is_active AND x.assignment_type = sqlc.arg(assignment_type)::text
                        AND x.due_date IS NOT DISTINCT FROM sqlc.narg(due_date)::timestamptz)
), item AS (
    SELECT i.id, i.title, c.title AS class_title,
           COALESCE((SELECT u.full_name FROM accounts_user u WHERE u.id = sqlc.arg(teacher)), 'Your teacher') AS teacher
    FROM resources_contentitem i JOIN classes_class c ON c.id = sqlc.arg(class_id) WHERE i.id = sqlc.arg(item_id)
), words AS (
    SELECT i.id, i.title, i.teacher || CASE sqlc.arg(assignment_type)::text WHEN 'required' THEN ' set this for ' ELSE ' recommended this to ' END
           || i.class_title || '.' || sqlc.arg(finish)::text AS body FROM item i
)
INSERT INTO inbox_notifications (user_id, kind, title, body, link)
SELECT r.student_id, 'assignment', CASE sqlc.arg(assignment_type)::text WHEN 'required' THEN 'New work: ' ELSE 'Recommended: ' END || w.title,
       w.body, '/learn/library/' || w.id
FROM reached r CROSS JOIN words w
UNION ALL
SELECT DISTINCT pp.user_id, 'assignment', 'New work for ' || split_part(u.full_name, ' ', 1) || ': ' || w.title, w.body,
       sqlc.arg(parent_link)::text || r.student_id
FROM reached r CROSS JOIN words w
JOIN accounts_user u ON u.id = r.student_id
JOIN accounts_studentprofile sp ON sp.user_id = r.student_id
JOIN parent_portal_parentstudentlink l ON l.student_profile_id = sp.id AND l.consent_status = 'approved'
JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
WHERE sqlc.arg(assignment_type)::text = 'required' AND parent_takes(pp.user_id, 'assignment');

-- name: TellWorkLearners :exec
-- The learners the work reaches, less those in except_learners, and their approved parents, once for each child.
WITH reached AS (
    SELECT l.student_id FROM assessment_classes t JOIN class_space_learners l ON l.space_id = t.space_id
    WHERE t.assessment_id = sqlc.arg(assessment_id)
    UNION
    SELECT e.student_id FROM assessment_classes t
    JOIN classes_classenrollment e ON e.enrolled_class_id = t.class_id AND e.status = 'active'
    WHERE t.assessment_id = sqlc.arg(assessment_id)
), told AS (
    SELECT student_id FROM reached WHERE NOT (student_id = ANY(sqlc.arg(except_learners)::bigint[]))
)
INSERT INTO inbox_notifications (user_id, kind, title, body, link)
SELECT r.student_id, 'assignment', sqlc.arg(learner_title)::text || sqlc.arg(work)::text, sqlc.arg(body)::text, sqlc.arg(learner_link)::text
FROM told r
UNION ALL
SELECT DISTINCT pp.user_id, 'assignment', sqlc.arg(parent_title)::text || split_part(u.full_name, ' ', 1) || ': ' || sqlc.arg(work)::text,
       sqlc.arg(body)::text, sqlc.arg(parent_link)::text || r.student_id
FROM told r
JOIN accounts_user u ON u.id = r.student_id
JOIN accounts_studentprofile sp ON sp.user_id = r.student_id
JOIN parent_portal_parentstudentlink l ON l.student_profile_id = sp.id AND l.consent_status = 'approved'
JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
WHERE parent_takes(pp.user_id, 'assignment');

-- name: TellReadingChanged :exec
-- The learners an item was given to as reading and who haven't finished it, and their approved parents where it is
-- required, once for each child.
WITH told AS (
    SELECT DISTINCT a.student_id, bool_or(a.assignment_type = 'required') AS required
    FROM resources_contentassignment a
    WHERE a.content_item_id = sqlc.arg(item_id) AND a.is_active AND NOT EXISTS (
        SELECT 1 FROM resources_contentengagement e WHERE e.content_item_id = a.content_item_id AND e.student_id = a.student_id AND e.is_completed)
    GROUP BY a.student_id
)
INSERT INTO inbox_notifications (user_id, kind, title, body, link)
SELECT r.student_id, 'assignment', sqlc.arg(heading)::text || sqlc.arg(file)::text, sqlc.arg(body)::text, sqlc.arg(learner_link)::text
FROM told r
UNION ALL
SELECT DISTINCT pp.user_id, 'assignment', sqlc.arg(parent_heading)::text || split_part(u.full_name, ' ', 1) || ': ' || sqlc.arg(file)::text,
       sqlc.arg(body)::text, sqlc.arg(parent_link)::text || r.student_id
FROM told r
JOIN accounts_user u ON u.id = r.student_id
JOIN accounts_studentprofile sp ON sp.user_id = r.student_id
JOIN parent_portal_parentstudentlink l ON l.student_profile_id = sp.id AND l.consent_status = 'approved'
JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
WHERE r.required AND parent_takes(pp.user_id, 'assignment');

-- name: WorkMarkers :many
-- Who is told that an activity's work is handed in: the teacher who set it while they work at its school, else the
-- learner's own teachers of its subject. An independent learner's goes to the teachers who set them work in it.
WITH work AS (
    SELECT at.learner_id, a.subject_id, a.class_level_id, a.created_by, a.origin, a.institution_id
    FROM activity_attempts at JOIN learning_activities a ON a.id = at.activity_id WHERE at.id = sqlc.arg(attempt)
), setter AS (
    SELECT w.created_by AS id FROM work w WHERE w.origin = 'school' AND works_at(w.created_by, w.institution_id)
), teachers AS (
    SELECT c.teacher_id AS id FROM work w JOIN classes_classenrollment e ON e.student_id = w.learner_id AND e.status = 'active'
        JOIN classes_class c ON c.id = e.enrolled_class_id
        WHERE teaches_learner_subject(c.teacher_id, w.learner_id, w.subject_id)
    UNION SELECT t.teacher_id FROM work w JOIN classes_classenrollment e ON e.student_id = w.learner_id AND e.status = 'active'
        JOIN scheduling_timetableslot t ON t.assigned_class_id = e.enrolled_class_id AND t.is_active
        WHERE teaches_learner_subject(t.teacher_id, w.learner_id, w.subject_id)
    UNION SELECT asm.created_by_id FROM work w JOIN assessments_submission sub ON sub.student_id = w.learner_id
        JOIN assessments_assessment asm ON asm.id = sub.assessment_id
        JOIN curriculum_topic tp ON tp.id = asm.topic_id AND tp.subject_id = w.subject_id AND tp.class_level_id = w.class_level_id
        WHERE NOT EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = w.learner_id AND m.status = 'active')
)
SELECT u.id FROM accounts_user u
WHERE u.is_active AND (u.id IN (SELECT id FROM setter)
                       OR (NOT EXISTS (SELECT 1 FROM setter) AND u.id IN (SELECT id FROM teachers)))
ORDER BY u.id;
