-- A learner's video lessons (/learn/lessons): the recorded lessons of the classes they are in. Read-only.

-- name: LearnerVideoLessons :many
-- The recorded lessons (not drafts) of the classes a learner is actively enrolled in, by subject and
-- then in class order: each with its class's subject and level, its curriculum topic, its number among
-- its class's recorded lessons, its recordings' length in seconds, when it was published, and whether
-- the learner attended it (present or late).
SELECT l.id, l.title,
       COALESCE(NULLIF(isub.custom_name, ''), cs.name, c.title)::text AS subject,
       cl.name AS level,
       COALESCE(t.name, '')::text AS topic,
       row_number() OVER (PARTITION BY c.id ORDER BY l.scheduled_at, l.id)::bigint AS number,
       r.seconds::bigint AS seconds,
       COALESCE(l.published_at, l.created_at)::timestamptz AS added,
       EXISTS (SELECT 1 FROM lessons_lessonattendance a
               WHERE a.lesson_id = l.id AND a.student_id = sqlc.arg(learner_id) AND a.status IN ('present', 'late'))::boolean AS done
FROM classes_classenrollment e
JOIN classes_class c ON c.id = e.enrolled_class_id
JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
JOIN lessons_lesson l ON l.parent_class_id = c.id AND l.access_mode <> 'draft'
JOIN LATERAL (SELECT sum(rec.duration) AS seconds FROM lessons_lessonrecording rec WHERE rec.lesson_id = l.id) r ON r.seconds > 0
LEFT JOIN curriculum_topic t ON t.id = l.topic_id
WHERE e.student_id = sqlc.arg(learner_id) AND e.status = 'active'
ORDER BY subject, c.id, number;
