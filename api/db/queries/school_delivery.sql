-- A school's curriculum delivery for its leaders (internal/subjects, docs/curriculum-cbc.md phase 7e; specification
-- §54). Read-only: each class is read as a teacher's next steps are (progress_reports.sql) and, with these, for what
-- was taught, planned and published on each of its topics. Only the school's leaders read it (roles.Leaders).

-- name: DeliveryClasses :many
-- The school's classes with their class teacher, by level and title.
SELECT c.id, COALESCE(u.full_name, '')::text AS teacher
FROM classes_class c
JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
LEFT JOIN accounts_user u ON u.id = c.teacher_id
WHERE c.institution_id = sqlc.arg(school_id)
ORDER BY cl.internal_canonical_grade, cl.id, c.title, c.id;

-- name: DeliveryTopics :many
-- The level's topics with their subject: the class's subject only when it has one, else every subject of the level;
-- those imported from a syllabus first, in its order, as a class's topics are listed.
SELECT tp.id, tp.name::text AS name, tp.subject_id, s.name::text AS subject_name
FROM curriculum_topic tp
JOIN curriculum_subject s ON s.id = tp.subject_id
WHERE tp.class_level_id = sqlc.arg(class_level_id)
  AND (sqlc.narg(subject_id)::bigint IS NULL OR tp.subject_id = sqlc.narg(subject_id))
ORDER BY s.name, tp.version_id IS NULL, tp."order", tp.id;

-- name: DeliveryLessons :many
-- How many of the class's lessons on each topic have been held (their time has come).
SELECT l.topic_id::bigint AS topic_id, count(*)::int AS held
FROM lessons_lesson l
WHERE l.parent_class_id = sqlc.arg(class_id) AND l.topic_id = ANY(sqlc.arg(topic_ids)::bigint[])
  AND l.scheduled_at IS NOT NULL AND l.scheduled_at <= now()
GROUP BY l.topic_id;

-- name: DeliveryResources :many
-- How many published resources on each topic the class's learners can open, found as the topic workspace finds them
-- (mapped by a reviewer, or filed under the topic and mapped nowhere; never misclassified, archived or a teacher's
-- guide), and how many of them are the school's own.
WITH on_topic AS (
    SELECT m.topic_id::bigint AS topic_id, m.content_item_id AS item_id
    FROM resource_curriculum_mappings m
    WHERE m.topic_id = ANY(sqlc.arg(topic_ids)::bigint[]) AND m.content_item_id IS NOT NULL
    UNION
    SELECT i.topic_id::bigint, i.id
    FROM resources_contentitem i
    WHERE i.topic_id = ANY(sqlc.arg(topic_ids)::bigint[])
      AND NOT EXISTS (SELECT 1 FROM resource_curriculum_mappings m WHERE m.content_item_id = i.id)
)
SELECT t.topic_id, count(*)::int AS items,
       count(*) FILTER (WHERE i.owner_institution_id = sqlc.arg(school_id))::int AS own
FROM on_topic t
JOIN resources_contentitem i ON i.id = t.item_id
LEFT JOIN resource_alignments a ON a.content_item_id = i.id
WHERE i.publication_status = 'published' AND i.archived_at IS NULL AND i.content_type <> 'teacher_guide'
  AND COALESCE(a.status, 'unverified') NOT IN ('misclassified', 'archived')
  AND (i.visibility_scope = 'global'
       OR (i.visibility_scope = 'institution' AND i.owner_institution_id = sqlc.arg(school_id))
       OR (i.visibility_scope = 'class' AND EXISTS (
             SELECT 1 FROM resources_contentvisibilityrule r
             WHERE r.content_item_id = i.id AND r.target_class_id = sqlc.arg(class_id))))
GROUP BY t.topic_id;

-- name: DeliverySchemes :many
-- The school's schemes of work for the level (and the class's subject) in its current term, the active one else the
-- latest, each week with its topic and whether the teacher has written its reflection; a scheme without weeks yet is
-- one row with no entry.
SELECT sw.subject_id, sw.status, e.id AS entry_id, e.topic_id, (COALESCE(e.reflection, '') <> '')::boolean AS reflected
FROM schemes_of_work sw
LEFT JOIN scheme_entries e ON e.scheme_id = sw.id
WHERE sw.institution_id = sqlc.arg(school_id) AND sw.class_level_id = sqlc.arg(class_level_id)
  AND (sqlc.narg(subject_id)::bigint IS NULL OR sw.subject_id = sqlc.narg(subject_id))
  AND sw.term_id = (SELECT t.id FROM scheduling_academicterm t WHERE t.institution_id = sqlc.arg(school_id)
                    ORDER BY t.is_active DESC, t.start_date DESC, t.id DESC LIMIT 1)
ORDER BY sw.subject_id, e.week, e.position, e.id;
