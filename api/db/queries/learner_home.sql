-- A learner's home (internal/learnerhome): their term target, the days they learned, the book they
-- are reading and the recorded lessons they haven't attended yet.

-- name: LearnerTermTarget :one
SELECT term_target FROM learner_goals WHERE account_id = $1;

-- name: SetLearnerTermTarget :exec
INSERT INTO learner_goals (account_id, term_target) VALUES ($1, $2)
ON CONFLICT (account_id) DO UPDATE SET term_target = EXCLUDED.term_target, updated_at = now();

-- name: LearnerActivityDays :many
-- The Kampala days, newest first, on which the learner attended a lesson, handed in work or opened
-- something in the library, over the last year.
SELECT DISTINCT x.day::date AS day FROM (
    SELECT (a.recorded_at AT TIME ZONE 'Africa/Kampala')::date AS day
    FROM lessons_lessonattendance a WHERE a.student_id = sqlc.arg(learner_id) AND a.status IN ('present', 'late')
    UNION
    SELECT (s.submitted_at AT TIME ZONE 'Africa/Kampala')::date
    FROM assessments_submission s WHERE s.student_id = sqlc.arg(learner_id) AND s.submitted_at IS NOT NULL
    UNION
    SELECT (e.last_accessed AT TIME ZONE 'Africa/Kampala')::date
    FROM resources_contentengagement e WHERE e.student_id = sqlc.arg(learner_id) AND e.last_accessed IS NOT NULL
) x
WHERE x.day >= (now() AT TIME ZONE 'Africa/Kampala')::date - 366
ORDER BY day DESC;

-- name: KampalaToday :one
SELECT (now() AT TIME ZONE 'Africa/Kampala')::date AS today;

-- name: LearnerReading :one
-- The library item the learner opened last and hasn't finished; its topic is the curriculum's, or the one Maple
-- filed a book outside the curriculum's topics under.
SELECT i.id, i.title, COALESCE(s.name, '')::text AS subject, COALESCE(t.name, NULLIF(p.supplementary_topic, ''), '')::text AS topic,
       e.completion_percentage, COALESCE(i.thumbnail, '')::text AS thumbnail
FROM resources_contentengagement e
JOIN resources_contentitem i ON i.id = e.content_item_id
LEFT JOIN curriculum_subject s ON s.id = i.subject_id
LEFT JOIN curriculum_topic t ON t.id = i.topic_id
LEFT JOIN library_item_placements p ON p.item_id = i.id
WHERE e.student_id = $1 AND NOT e.is_completed AND i.archived_at IS NULL AND i.content_type <> 'teacher_guide'
ORDER BY e.last_accessed DESC NULLS LAST
LIMIT 1;

-- name: LearnerRecordedLessons :many
-- Lessons of the learner's classes that have run and been recorded and that the learner hasn't
-- attended, newest first, with their class's subject and level and their recordings' length.
SELECT l.id, l.title, COALESCE(NULLIF(cs.name, ''), c.title)::text AS subject, cl.name AS level,
       (SELECT COALESCE(sum(r.duration), 0) FROM lessons_lessonrecording r WHERE r.lesson_id = l.id)::bigint AS seconds
FROM classes_classenrollment en
JOIN classes_class c ON c.id = en.enrolled_class_id
JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
JOIN lessons_lesson l ON l.parent_class_id = c.id
WHERE en.student_id = sqlc.arg(learner_id) AND en.status = 'active' AND l.access_mode <> 'draft' AND l.scheduled_at <= now()
  AND EXISTS (SELECT 1 FROM lessons_lessonrecording r WHERE r.lesson_id = l.id)
  AND NOT EXISTS (SELECT 1 FROM lessons_lessonattendance a
                  WHERE a.lesson_id = l.id AND a.student_id = sqlc.arg(learner_id) AND a.status IN ('present', 'late'))
ORDER BY l.scheduled_at DESC, l.id DESC
LIMIT sqlc.arg(row_limit);

-- name: LearnerDayGoals :many
-- A learner's goals for one day, in order (migration 00297).
SELECT id, label, done FROM learner_day_goals WHERE learner_id = $1 AND day = $2 ORDER BY position;

-- name: SetLearnerDayGoalDone :one
-- Ticks one of the learner's own day goals on or off; no row when it isn't theirs.
UPDATE learner_day_goals SET done = $3, updated_at = now() WHERE id = $1 AND learner_id = $2 RETURNING id, label, done;

-- name: LearnerTermAverageChange :one
-- How many points the learner's term average (the mean of their subject totals, rounded, as their home and report card
-- show it) moved since the cutoff: each total as it stood then (grading_subjectgrade_history, migration 00299), against
-- each total now. No figure when no total had been given by then.
WITH now_avg AS (
    SELECT round(avg(g.total_score)) AS avg FROM grading_subjectgrade g
    WHERE g.student_id = sqlc.arg(student_id) AND g.total_score IS NOT NULL
), then_avg AS (
    SELECT round(avg(h.total_score)) AS avg FROM grading_subjectgrade g
    JOIN LATERAL (SELECT total_score FROM grading_subjectgrade_history
                  WHERE subjectgrade_id = g.id AND corrected_at IS NULL AND recorded_at <= sqlc.arg(cutoff)::timestamptz
                  ORDER BY recorded_at DESC, id DESC LIMIT 1) h ON true
    WHERE g.student_id = sqlc.arg(student_id)
)
SELECT COALESCE(now_avg.avg - then_avg.avg, 0)::int AS change, (now_avg.avg IS NOT NULL AND then_avg.avg IS NOT NULL)::bool AS known
FROM now_avg, then_avg;
