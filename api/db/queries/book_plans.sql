-- The book plan (migration 00083, docs/curriculum-ncdc.md N6a). A class and subject's learner's book and teacher's
-- guide are worked out from the catalogue when asked: a chapter per topic in planner order. Where a chapter stands is
-- read from the library and the content development queue (7b), never stored here; only a book's length is kept.

-- name: BookPlanLevel :one
-- The education level a class belongs to, which says whose rule its books follow (NR17).
SELECT el.name::text AS level_name
FROM curriculum_classlevel cl
JOIN curriculum_educationlevel el ON el.id = cl.level_id
WHERE cl.id = sqlc.arg(class_level_id);

-- name: BookPlanTopics :many
-- The class's topics in a subject, or in every subject, in planner order, with what a chapter opens on.
SELECT t.id, t.subject_id, t.name::text AS name, COALESCE(t.code, '')::text AS code, COALESCE(t.term, 0)::int AS term,
       COALESCE(t.periods, 0)::int AS periods, t.competency,
       COALESCE((SELECT array_agg(s.name::text ORDER BY s.position, s.id) FROM curriculum_subtopic s
                 WHERE s.topic_id = t.id), '{}')::text[] AS subtopics
FROM curriculum_topic t
WHERE t.class_level_id = sqlc.arg(class_level_id)
  AND (sqlc.narg(subject_id)::bigint IS NULL OR t.subject_id = sqlc.narg(subject_id))
ORDER BY t.subject_id, t."order", t.id;

-- name: BookChapterItems :many
-- Maple-wide learner's books (textbook) and teacher's guides on those topics, placed on a topic (6c) or mapped to one in
-- Curriculum review (phase 3), with where each stands: draft, in_review, changes_requested, needs_update or approved.
-- A school's own items, archived ones and those reviewed as supplementary, misclassified or archived are left out.
WITH topics AS (
    SELECT ct.id FROM curriculum_topic ct
    WHERE ct.class_level_id = sqlc.arg(class_level_id)
      AND (sqlc.narg(subject_id)::bigint IS NULL OR ct.subject_id = sqlc.narg(subject_id))
)
SELECT i.topic_id::bigint AS topic_id, i.id::text AS id, i.title::text AS title, i.content_type::text AS content_type,
       (CASE WHEN i.publication_status = 'draft' THEN 'draft'
             WHEN i.publication_status = 'rejected' THEN 'changes_requested'
             WHEN i.publication_status = 'published' AND p.approved_review_id IS NOT NULL
                  AND p.curriculum_version_id = sqlc.arg(version_id) THEN 'approved'
             ELSE 'in_review' END)::text AS state
FROM resources_contentitem i
JOIN topics t ON t.id = i.topic_id
LEFT JOIN library_item_placements p ON p.item_id = i.id
WHERE i.visibility_scope = 'global' AND i.archived_at IS NULL AND i.content_type IN ('textbook', 'teacher_guide')
  AND i.publication_status IN ('draft', 'under_review', 'published', 'rejected')
UNION
SELECT m.topic_id, i.id::text, i.title::text, i.content_type::text,
       (CASE WHEN i.publication_status = 'draft' THEN 'draft'
             WHEN i.publication_status <> 'published' THEN 'in_review'
             WHEN a.status = 'aligned' THEN 'approved'
             WHEN a.status IN ('partially_aligned', 'legacy') THEN 'needs_update'
             ELSE 'in_review' END)::text
FROM resource_curriculum_mappings m
JOIN topics t ON t.id = m.topic_id
JOIN resources_contentitem i ON i.id = m.content_item_id
LEFT JOIN resource_alignments a ON a.content_item_id = i.id
WHERE m.class_level_id = sqlc.arg(class_level_id) AND m.curriculum_version_id = sqlc.arg(version_id)
  AND i.visibility_scope = 'global' AND i.archived_at IS NULL AND i.content_type IN ('textbook', 'teacher_guide')
  AND i.publication_status IN ('draft', 'under_review', 'published')
  AND COALESCE(a.status, 'unverified') NOT IN ('supplementary', 'misclassified', 'archived')
ORDER BY 1, 3;

-- name: BookPlanExtents :many
-- The lengths a platform admin set for the class's books, of one subject or all.
SELECT subject_id, book, pages::int AS pages
FROM book_plan_extents
WHERE class_level_id = sqlc.arg(class_level_id)
  AND (sqlc.narg(subject_id)::bigint IS NULL OR subject_id = sqlc.narg(subject_id));

-- name: SetBookPlanExtent :exec
INSERT INTO book_plan_extents (class_level_id, subject_id, book, pages, set_by)
VALUES (sqlc.arg(class_level_id), sqlc.arg(subject_id), sqlc.arg(book), sqlc.arg(pages), sqlc.arg(set_by))
ON CONFLICT (class_level_id, subject_id, book) DO UPDATE SET pages = EXCLUDED.pages, set_by = EXCLUDED.set_by, set_at = now();

-- name: ClearBookPlanExtent :exec
-- Goes back to the specification's length, or Maple's default.
DELETE FROM book_plan_extents
WHERE class_level_id = sqlc.arg(class_level_id) AND subject_id = sqlc.arg(subject_id) AND book = sqlc.arg(book);
