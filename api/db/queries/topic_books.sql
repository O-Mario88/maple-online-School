-- name: TopicBooks :many
-- The approved chapters of Maple's learner's books (textbook) and teacher's guides on some topics (docs/curriculum-ncdc.md
-- N6d), by the book plan's rule (N6a): published for all of Maple and placed on the topic with its curriculum version's
-- approval (6c, final approval in N6c), or mapped to it in Curriculum review (phase 3) and reviewed as aligned. The
-- newest first within each topic and kind; archived items and a school's own are left out. Who may see a guide is the
-- caller's to decide.
SELECT t.id AS topic_id, i.id::text AS item_id, i.title::text AS title, i.content_type::text AS content_type, i.updated_at
FROM curriculum_topic t
JOIN resources_contentitem i ON i.topic_id = t.id
JOIN library_item_placements p ON p.item_id = i.id
WHERE t.id = ANY(sqlc.arg(topic_ids)::bigint[])
  AND i.visibility_scope = 'global' AND i.archived_at IS NULL AND i.content_type IN ('textbook', 'teacher_guide')
  AND i.publication_status = 'published' AND p.approved_review_id IS NOT NULL AND p.curriculum_version_id = t.version_id
UNION
SELECT t.id, i.id::text, i.title::text, i.content_type::text, i.updated_at
FROM resource_curriculum_mappings m
JOIN curriculum_topic t ON t.id = m.topic_id
JOIN resources_contentitem i ON i.id = m.content_item_id
JOIN resource_alignments a ON a.content_item_id = i.id
WHERE t.id = ANY(sqlc.arg(topic_ids)::bigint[]) AND m.curriculum_version_id = t.version_id
  AND i.visibility_scope = 'global' AND i.archived_at IS NULL AND i.content_type IN ('textbook', 'teacher_guide')
  AND i.publication_status = 'published' AND a.status = 'aligned'
ORDER BY 1, 4, 5 DESC;
