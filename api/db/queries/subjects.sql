-- A learner's Subject Library (/learn/subjects): their academic context and subjects. The classes they are
-- enrolled in come first; their own set-up (/get-started) adds the subjects no class covers. Read-only.

-- name: LearnerSubjectClasses :many
-- The classes a learner is actively enrolled in, each as a subject: its curriculum subject (when the school's
-- subject maps to one), class level, curriculum and country, school, the curriculum's topics for that subject
-- and class, the lessons a learner can see (not drafts) and how many of them the learner finished, by the rule of
-- course.LessonDone: attended for the recordings' length, or the recording watched to its end. The level's
-- exam board and the curriculum subject's own name match the class to its past papers. A stream such as Senior 1 East
-- is where a learner is registered, not a subject, unless lessons are taught in it.
SELECT c.id AS class_id, t.id AS track_id, cl.id AS level_id, cl.name AS level_name, cs.id AS subject_id,
       COALESCE(NULLIF(isub.custom_name, ''), cs.name, c.title)::text AS subject_name,
       COALESCE(cs.name, '')::text AS curriculum_subject, COALESCE(x.board, '')::text AS board,
       COALESCE(NULLIF(t.display_name, ''), t.name)::text AS curriculum, co.code AS country, COALESCE(i.name, '')::text AS school,
       (SELECT count(*) FROM curriculum_topic tp WHERE tp.subject_id = cs.id AND tp.class_level_id = cl.id)::bigint AS topics,
       (SELECT count(*) FROM lessons_lesson l WHERE l.parent_class_id = c.id AND l.access_mode <> 'draft')::bigint AS lessons,
       (SELECT count(*) FROM lessons_lesson l
        WHERE l.parent_class_id = c.id AND l.access_mode <> 'draft'
          AND (EXISTS (SELECT 1 FROM lesson_watch_progress w
                       WHERE w.lesson_id = l.id AND w.user_id = sqlc.arg(learner_id) AND w.completed)
               OR EXISTS (SELECT 1 FROM lessons_lessonattendance a
                          WHERE a.lesson_id = l.id AND a.student_id = sqlc.arg(learner_id) AND a.status IN ('present', 'late')
                            AND COALESCE(a.duration_minutes, 2147483647)::bigint * 60
                                >= COALESCE((SELECT sum(r.duration) FROM lessons_lessonrecording r WHERE r.lesson_id = l.id), 0))))::bigint AS done
FROM classes_classenrollment e
JOIN classes_class c ON c.id = e.enrolled_class_id
JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
JOIN curriculum_educationlevel el ON el.id = cl.level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id
JOIN curriculum_country co ON co.id = t.country_id
LEFT JOIN education_level_exams x ON x.education_level_id = el.id
LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
LEFT JOIN institutions_institution i ON i.id = c.institution_id
WHERE e.student_id = sqlc.arg(learner_id) AND e.status = 'active'
  AND (NOT c.is_stream OR c.institution_subject_id IS NOT NULL
       OR EXISTS (SELECT 1 FROM lessons_lesson l WHERE l.parent_class_id = c.id AND l.access_mode <> 'draft'))
ORDER BY subject_name, c.id;

-- name: LearnerLastSubjects :many
-- The subjects of the class a learner's school moved them up from in the last year: what they missed there is still
-- theirs to study, so its links go on opening once they have left it.
SELECT DISTINCT ON (cs.id) c.id AS class_id, t.id AS track_id, cl.id AS level_id, cl.name AS level_name, cs.id AS subject_id,
       COALESCE(NULLIF(isub.custom_name, ''), cs.name)::text AS subject_name, cs.name AS curriculum_subject, COALESCE(x.board, '')::text AS board,
       (SELECT count(*) FROM curriculum_topic tp WHERE tp.subject_id = cs.id AND tp.class_level_id = cl.id)::bigint AS topics
FROM (SELECT m.school_id, f.class_level_id FROM learner_year_moves m JOIN classes_class f ON f.id = m.from_class_id
       WHERE m.learner_id = sqlc.arg(learner_id) AND m.outcome = 'up' AND m.decided_at > now() - interval '1 year'
       ORDER BY m.decided_at DESC, m.id DESC LIMIT 1) last
JOIN classes_class c ON c.institution_id = last.school_id AND c.class_level_id = last.class_level_id
JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = sqlc.arg(learner_id)
JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
JOIN curriculum_educationlevel el ON el.id = cl.level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id
LEFT JOIN education_level_exams x ON x.education_level_id = el.id
JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
JOIN curriculum_subject cs ON cs.id = isub.subject_id
ORDER BY cs.id, c.id DESC;

-- name: LearnerSetupContext :one
-- A learner's own set-up: its curriculum, class level, country and the level's exam board.
SELECT s.track_id, s.class_level_id AS level_id, cl.name AS level_name, COALESCE(NULLIF(t.display_name, ''), t.name)::text AS curriculum, co.code AS country,
       COALESCE(x.board, '')::text AS board
FROM account_setups s
JOIN curriculum_classlevel cl ON cl.id = s.class_level_id
LEFT JOIN education_level_exams x ON x.education_level_id = cl.level_id
JOIN curriculum_curriculumtrack t ON t.id = s.track_id
JOIN curriculum_country co ON co.id = t.country_id
WHERE s.account_id = $1;

-- name: LearnerSetupSubjects :many
-- The subjects of a learner's own set-up: the ones they chose or, with none chosen, every subject their class
-- offers; each with the curriculum's topics for it in that class.
SELECT sub.id, sub.name,
       (SELECT count(*) FROM curriculum_topic tp WHERE tp.subject_id = sub.id AND tp.class_level_id = s.class_level_id)::bigint AS topics
FROM account_setups s
JOIN curriculum_subject sub ON sub.id IN (
    SELECT x.subject_id FROM account_setup_subjects x WHERE x.account_id = s.account_id
    UNION
    SELECT sc.subject_id FROM curriculum_subjectcombination sc
    WHERE sc.class_level_id = s.class_level_id
      AND NOT EXISTS (SELECT 1 FROM account_setup_subjects y WHERE y.account_id = s.account_id))
WHERE s.account_id = $1
ORDER BY sub.name, sub.id;

-- name: LearnerSubjectPractice :many
-- How many published activities (of every kind) and exercises the learner may open in each class level and subject,
-- and the topic the newest of them is on. Maple's own, or a school's the learner belongs to, as LearnerActivities.
WITH places AS (
    SELECT DISTINCT unnest(sqlc.arg(level_ids)::bigint[]) AS level_id, unnest(sqlc.arg(subject_ids)::bigint[]) AS subject_id
), practice AS (
    SELECT a.class_level_id, a.subject_id, 'activity' AS kind, a.published_at, a.id,
           (SELECT t.topic_id FROM learning_activity_topics t WHERE t.activity_id = a.id ORDER BY t.topic_id LIMIT 1) AS topic_id
    FROM learning_activities a
    WHERE a.status = 'published' AND (a.origin = 'maple' OR a.institution_id = ANY(sqlc.arg(schools)::bigint[]))
      AND NOT a.follow_up_only AND learning_activity_reaches(a.id, sqlc.arg(learner_id))
    UNION ALL
    SELECT e.class_level_id, e.subject_id, 'exercise', e.published_at, e.id, e.topic_id
    FROM exercises e
    WHERE e.status = 'published' AND (e.origin = 'maple' OR e.institution_id = ANY(sqlc.arg(schools)::bigint[]))
)
SELECT p.level_id::bigint AS level_id, p.subject_id::bigint AS subject_id,
       count(*) FILTER (WHERE x.kind = 'activity')::bigint AS activities,
       count(*) FILTER (WHERE x.kind = 'exercise')::bigint AS exercises,
       COALESCE((array_agg(t.name ORDER BY x.published_at DESC, x.id DESC) FILTER (WHERE t.id IS NOT NULL))[1], '')::text AS latest_topic
FROM places p
JOIN practice x ON x.class_level_id = p.level_id AND x.subject_id = p.subject_id
LEFT JOIN curriculum_topic t ON t.id = x.topic_id
GROUP BY p.level_id, p.subject_id;
