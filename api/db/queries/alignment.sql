-- Resource alignment review (migration 00052, internal/curriculum/alignment.go).

-- name: AlignmentLevel :one
-- A level and the curriculum version its resources are reviewed against: the active one, else the newest approved.
SELECT el.id, el.name::text AS name, v.id AS version_id, v.display_name, v.short_name
FROM curriculum_educationlevel el
JOIN LATERAL (
    SELECT cv.id, cv.display_name, cv.short_name FROM curriculum_curriculumversion cv
    WHERE cv.education_level_id = el.id AND cv.status IN ('approved', 'active')
    ORDER BY (cv.status = 'active') DESC, cv.id DESC LIMIT 1
) v ON true
WHERE el.id = $1;

-- name: AlignmentCounts :many
SELECT status, count(*)::bigint AS n FROM resource_alignment_scope WHERE level_id = $1 GROUP BY status;

-- name: AlignmentResources :many
SELECT kind, ref, title, type, class_name, subject_name, status, paper_label, reviewed_at, mappings::bigint AS mappings,
       count(*) OVER ()::bigint AS total
FROM resource_alignment_scope
WHERE level_id = sqlc.arg(level_id) AND (sqlc.arg(status)::text = '' OR status = sqlc.arg(status)::text)
ORDER BY title, ref
LIMIT sqlc.arg(page_size)::int OFFSET sqlc.arg(page_offset)::int;

-- name: AlignmentResource :one
-- One resource of a kind, with its own level (or the first level it is mapped to) and its review.
SELECT s.level_id::bigint AS level_id, s.title, s.type, s.class_name, s.subject_name, s.status, s.paper_label, s.reviewed_at,
       COALESCE(a.note, '')::text AS note, COALESCE(u.full_name, '')::text AS reviewed_by_name
FROM resource_alignment_scope s
LEFT JOIN resource_alignments a ON (s.kind = 'items' AND a.content_item_id::text = s.ref) OR (s.kind = 'papers' AND a.past_paper_id::text = s.ref)
LEFT JOIN accounts_user u ON u.id = a.reviewed_by
WHERE s.kind = sqlc.arg(kind)::text AND s.ref = sqlc.arg(ref)::text
ORDER BY s.level_id
LIMIT 1;

-- name: UpsertItemAlignment :exec
INSERT INTO resource_alignments (content_item_id, curriculum_version_id, status, note, reviewed_by, reviewed_at)
VALUES (sqlc.arg(ref)::text::uuid, sqlc.arg(version_id), sqlc.arg(status), sqlc.arg(note), sqlc.arg(reviewer), now())
ON CONFLICT (content_item_id) DO UPDATE SET curriculum_version_id = EXCLUDED.curriculum_version_id, status = EXCLUDED.status,
    note = EXCLUDED.note, reviewed_by = EXCLUDED.reviewed_by, reviewed_at = EXCLUDED.reviewed_at, library_review_id = NULL;

-- name: UpsertPaperAlignment :exec
INSERT INTO resource_alignments (past_paper_id, curriculum_version_id, status, note, reviewed_by, reviewed_at)
VALUES (sqlc.arg(ref)::text::bigint, sqlc.arg(version_id), sqlc.arg(status), sqlc.arg(note), sqlc.arg(reviewer), now())
ON CONFLICT (past_paper_id) DO UPDATE SET curriculum_version_id = EXCLUDED.curriculum_version_id, status = EXCLUDED.status,
    note = EXCLUDED.note, reviewed_by = EXCLUDED.reviewed_by, reviewed_at = EXCLUDED.reviewed_at;

-- name: SetPaperLabel :exec
UPDATE past_papers SET paper_label = sqlc.arg(label), updated_at = now() WHERE id = sqlc.arg(ref)::text::bigint;

-- name: AlignmentMappings :many
SELECT m.id, m.class_level_id, cl.name::text AS class_name, m.subject_id, s.name::text AS subject_name, m.topic_id,
       COALESCE(t.name, '')::text AS topic_name, m.part_kind, m.part_label, m.pages, m.marks
FROM resource_curriculum_mappings m
JOIN curriculum_classlevel cl ON cl.id = m.class_level_id
JOIN curriculum_subject s ON s.id = m.subject_id
LEFT JOIN curriculum_topic t ON t.id = m.topic_id
WHERE (sqlc.arg(kind)::text = 'items' AND m.content_item_id::text = sqlc.arg(ref)::text)
   OR (sqlc.arg(kind)::text = 'papers' AND m.past_paper_id::text = sqlc.arg(ref)::text)
ORDER BY m.id;

-- name: AlignmentMappingCompetencies :many
SELECT mc.mapping_id, c.id, c.description
FROM resource_mapping_competencies mc JOIN curriculum_topiccompetency c ON c.id = mc.competency_id
WHERE mc.mapping_id = ANY(sqlc.arg(mapping_ids)::bigint[])
ORDER BY mc.mapping_id, c.id;

-- name: AlignmentMappingElements :many
SELECT me.mapping_id, e.id, e.kind, e.code, e.name
FROM resource_mapping_elements me JOIN curriculum_framework_elements e ON e.id = me.element_id
WHERE me.mapping_id = ANY(sqlc.arg(mapping_ids)::bigint[])
ORDER BY me.mapping_id, e.position;

-- name: AlignmentHistory :many
SELECT e.action, e.detail, COALESCE(u.full_name, '')::text AS actor_name, e.created_at
FROM resource_alignment_events e LEFT JOIN accounts_user u ON u.id = e.actor_id
WHERE e.resource_kind = sqlc.arg(kind) AND e.resource_ref = sqlc.arg(ref)
ORDER BY e.id DESC
LIMIT 50;

-- name: AddAlignmentEvent :exec
INSERT INTO resource_alignment_events (resource_kind, resource_ref, action, detail, actor_id)
VALUES (sqlc.arg(kind), sqlc.arg(ref), sqlc.arg(action), sqlc.arg(detail), sqlc.arg(actor));

-- name: MappingClassFits :one
-- The class is in the level and offers the subject.
SELECT EXISTS (
    SELECT 1 FROM curriculum_classlevel cl JOIN curriculum_subjectcombination sc ON sc.class_level_id = cl.id
    WHERE cl.id = sqlc.arg(class_level_id) AND cl.level_id = sqlc.arg(level_id) AND sc.subject_id = sqlc.arg(subject_id)
)::bool;

-- name: MappingTopicFits :one
SELECT EXISTS (SELECT 1 FROM curriculum_topic WHERE id = sqlc.arg(topic_id) AND class_level_id = sqlc.arg(class_level_id) AND subject_id = sqlc.arg(subject_id))::bool;

-- name: CountTopicCompetencies :one
SELECT count(*)::bigint FROM curriculum_topiccompetency WHERE topic_id = sqlc.arg(topic_id) AND id = ANY(sqlc.arg(ids)::bigint[]);

-- name: CountVersionElements :one
SELECT count(*)::bigint FROM curriculum_framework_elements WHERE version_id = sqlc.arg(version_id) AND id = ANY(sqlc.arg(ids)::bigint[]);

-- name: AddMapping :one
INSERT INTO resource_curriculum_mappings (content_item_id, past_paper_id, curriculum_version_id, class_level_id, subject_id,
    topic_id, part_kind, part_label, pages, marks, created_by)
VALUES (
    CASE WHEN sqlc.arg(kind)::text = 'items' THEN sqlc.arg(ref)::text::uuid END,
    CASE WHEN sqlc.arg(kind)::text = 'papers' THEN sqlc.arg(ref)::text::bigint END,
    sqlc.arg(version_id), sqlc.arg(class_level_id), sqlc.arg(subject_id), sqlc.narg(topic_id), sqlc.arg(part_kind),
    sqlc.arg(part_label), sqlc.arg(pages), sqlc.narg(marks), sqlc.arg(created_by))
RETURNING id;

-- name: AddMappingCompetencies :exec
INSERT INTO resource_mapping_competencies (mapping_id, competency_id)
SELECT sqlc.arg(mapping_id), unnest(sqlc.arg(ids)::bigint[]) ON CONFLICT DO NOTHING;

-- name: AddMappingElements :exec
INSERT INTO resource_mapping_elements (mapping_id, element_id)
SELECT sqlc.arg(mapping_id), unnest(sqlc.arg(ids)::bigint[]) ON CONFLICT DO NOTHING;

-- name: RemoveMapping :one
DELETE FROM resource_curriculum_mappings m
WHERE m.id = sqlc.arg(mapping_id)
  AND ((sqlc.arg(kind)::text = 'items' AND m.content_item_id::text = sqlc.arg(ref)::text)
    OR (sqlc.arg(kind)::text = 'papers' AND m.past_paper_id::text = sqlc.arg(ref)::text))
RETURNING m.part_kind, m.part_label;

-- name: LockAlignmentItem :exec
-- Changes to one resource's review run one at a time (the last-mapping rule reads before it writes). NO KEY UPDATE
-- still lets mappings reference the row.
SELECT 1 FROM resources_contentitem WHERE id = sqlc.arg(ref)::text::uuid FOR NO KEY UPDATE;

-- name: LockAlignmentPaper :exec
SELECT 1 FROM past_papers WHERE id = sqlc.arg(ref)::text::bigint FOR NO KEY UPDATE;
