-- A learner's home (internal/learnerhome): their term target, the days they learned, the book they
-- are reading and the recorded lessons they haven't attended yet.

-- name: LearnerTermTarget :one
SELECT term_target FROM learner_goals WHERE account_id = $1;

-- name: SetLearnerTermTarget :exec
INSERT INTO learner_goals (account_id, term_target) VALUES ($1, $2)
ON CONFLICT (account_id) DO UPDATE SET term_target = EXCLUDED.term_target, updated_at = now();

-- name: LearnerActivityDays :many
-- The Kampala days, newest first, on which the learner attended a lesson, handed in work or an activity, tried an
-- exercise, answered part of a paper or a lesson's quick check, or opened something in the library, over the last year.
SELECT DISTINCT x.day::date AS day FROM (
    SELECT (a.recorded_at AT TIME ZONE 'Africa/Kampala')::date AS day
    FROM lessons_lessonattendance a WHERE a.student_id = sqlc.arg(learner_id) AND a.status IN ('present', 'late')
    UNION
    SELECT (s.submitted_at AT TIME ZONE 'Africa/Kampala')::date
    FROM assessments_submission s WHERE s.student_id = sqlc.arg(learner_id) AND s.submitted_at IS NOT NULL
    UNION
    SELECT (e.last_accessed AT TIME ZONE 'Africa/Kampala')::date
    FROM resources_contentengagement e WHERE e.student_id = sqlc.arg(learner_id) AND e.last_accessed IS NOT NULL
    UNION
    SELECT (t.submitted_at AT TIME ZONE 'Africa/Kampala')::date
    FROM exercise_attempts t WHERE t.learner_id = sqlc.arg(learner_id)
    UNION
    SELECT (p.created_at AT TIME ZONE 'Africa/Kampala')::date
    FROM practice_attempts p WHERE p.user_id = sqlc.arg(learner_id) AND (p.answered > 0 OR p.written <> '{}')
    UNION
    SELECT (h.submitted_at AT TIME ZONE 'Africa/Kampala')::date
    FROM activity_submissions h JOIN activity_attempts w ON w.id = h.attempt_id WHERE w.learner_id = sqlc.arg(learner_id)
    UNION
    SELECT (q.answered_at AT TIME ZONE 'Africa/Kampala')::date
    FROM lesson_quick_check_answers q WHERE q.user_id = sqlc.arg(learner_id)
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

-- name: LearnerInASchool :one
SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = sqlc.arg(learner_id) AND m.status = 'active');

-- name: LearnerOwnPractice :many
-- The subjects of a learner's own set-up with how their practice went: the mean of their best checked try at each of the
-- class's exercises and their best finish of each paper, as a percentage. NULL where nothing in the subject has been
-- marked yet, which is never counted as nothing.
WITH mine AS (
    SELECT s.class_level_id AS level_id, sub.id, sub.name
    FROM account_setups s JOIN curriculum_subject sub ON sub.id IN (
        SELECT x.subject_id FROM account_setup_subjects x WHERE x.account_id = s.account_id
        UNION
        SELECT sc.subject_id FROM curriculum_subjectcombination sc
        WHERE sc.class_level_id = s.class_level_id
          AND NOT EXISTS (SELECT 1 FROM account_setup_subjects y WHERE y.account_id = s.account_id))
    WHERE s.account_id = sqlc.arg(learner_id)
), pieces AS (
    SELECT m.id AS subject_id, max(t.score * 100.0 / t.max_score) AS best
    FROM mine m
    JOIN exercises e ON e.subject_id = m.id AND e.class_level_id = m.level_id
    JOIN exercise_attempts t ON t.exercise_id = e.id AND t.learner_id = sqlc.arg(learner_id) AND t.checked AND t.max_score > 0
    GROUP BY m.id, e.id
    UNION ALL
    SELECT m.id, max(a.correct * 100.0 / a.total)
    FROM mine m
    JOIN practice_papers p ON lower(p.subject_name) = lower(m.name)
    JOIN practice_attempts a ON a.paper_id = p.id AND a.user_id = sqlc.arg(learner_id) AND a.completed AND a.total > 0
    GROUP BY m.id, p.id
)
SELECT m.name AS subject, coalesce(avg(b.best), 0)::float8 AS score, (count(b.best) > 0)::bool AS practised
FROM mine m LEFT JOIN pieces b ON b.subject_id = m.id
GROUP BY m.id, m.name
ORDER BY avg(b.best) DESC NULLS LAST, m.name, m.id;
