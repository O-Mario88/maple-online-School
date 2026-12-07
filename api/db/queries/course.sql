-- A learner's course (/learn/course): one of their classes, its subject's curriculum topics as modules,
-- the class's lessons under each, and the learner's own progress (lessons attended). Read-only.

-- name: LearnerCourseClass :one
-- The class (or, without one, the class whose lesson the learner attended last, then their first),
-- among those they are actively enrolled in.
SELECT c.id, c.title, c.class_level_id, cl.name AS level_name, cs.id AS subject_id,
       COALESCE(NULLIF(isub.custom_name, ''), cs.name, '')::text AS subject_name,
       COALESCE(cs.name, '')::text AS curriculum_subject
FROM classes_classenrollment e
JOIN classes_class c ON c.id = e.enrolled_class_id
JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
WHERE e.student_id = sqlc.arg(learner_id) AND e.status = 'active'
  AND (sqlc.narg(class_id)::bigint IS NULL OR c.id = sqlc.narg(class_id))
ORDER BY (SELECT max(a.recorded_at)
          FROM lessons_lessonattendance a
          JOIN lessons_lesson l ON l.id = a.lesson_id
          WHERE l.parent_class_id = c.id AND a.student_id = sqlc.arg(learner_id) AND a.status IN ('present', 'late')) DESC NULLS LAST,
         c.id
LIMIT 1;

-- name: CourseTopics :many
-- A class's topics of a subject: those imported from a syllabus Maple holds first, in its order (migration 00072),
-- then any others; each with its strand (a part of the subject such as CRE or Physical Education), or none, and the
-- group of the school's choice it is one of, or none (migration 00076).
SELECT id, name, "order", strand, COALESCE(choice_name, '')::text AS choice_name FROM curriculum_topic
WHERE subject_id = $1 AND class_level_id = $2
ORDER BY version_id IS NULL, "order", id;

-- name: CourseOutcomes :many
-- The topics' competencies in the curriculum's active version.
SELECT tc.topic_id, tc.description
FROM curriculum_topiccompetency tc
JOIN curriculum_curriculumversion v ON v.id = tc.curriculum_version_id AND v.is_active
WHERE tc.topic_id = ANY(sqlc.arg(topic_ids)::bigint[])
ORDER BY tc.topic_id, tc.id;

-- name: CourseLessons :many
-- The class's lessons a learner can see (not drafts), with their recordings' length in seconds and
-- whether the learner attended them (present or late).
SELECT l.id, l.title, l.topic_id,
       COALESCE((SELECT sum(r.duration) FROM lessons_lessonrecording r WHERE r.lesson_id = l.id), 0)::bigint AS seconds,
       EXISTS (SELECT 1 FROM lessons_lessonattendance a
               WHERE a.lesson_id = l.id AND a.student_id = sqlc.arg(learner_id) AND a.status IN ('present', 'late'))::boolean AS done
FROM lessons_lesson l
WHERE l.parent_class_id = sqlc.arg(class_id) AND l.access_mode <> 'draft'
ORDER BY l.scheduled_at, l.id;
