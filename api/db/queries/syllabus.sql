-- The syllabus import (docs/curriculum-primary.md §4; internal/curriculum/syllabus). It resolves a file's level,
-- version, class, subject, sources and framework elements, then adds or updates topics, subtopics, learning outcomes
-- and the elements a topic develops. It never deletes a topic, subtopic or outcome.

-- name: SyllabusVersions :many
-- The curriculum versions with this label on an education level with this name.
SELECT v.id, v.track_id, v.education_level_id::bigint AS level_id
FROM curriculum_curriculumversion v
JOIN curriculum_educationlevel el ON el.id = v.education_level_id
WHERE el.name = sqlc.arg(level_name) AND v.version_label = sqlc.arg(version_label);

-- name: SyllabusClass :many
-- The level's class with this name.
SELECT id FROM curriculum_classlevel WHERE level_id = sqlc.arg(level_id) AND name = sqlc.arg(class_name);

-- name: SyllabusSubject :many
-- The subject with this name the class offers.
SELECT DISTINCT s.id FROM curriculum_subjectcombination sc
JOIN curriculum_subject s ON s.id = sc.subject_id
WHERE sc.class_level_id = sqlc.arg(class_level_id) AND s.name = sqlc.arg(subject_name);

-- name: SyllabusSources :many
-- The track's source documents by code.
SELECT id, code FROM curriculum_source_documents WHERE track_id = sqlc.arg(track_id);

-- name: SyllabusElements :many
-- The version's framework elements.
SELECT id, kind, code FROM curriculum_framework_elements WHERE version_id = sqlc.arg(version_id);

-- name: SyllabusTopics :many
-- The version's topics for the class and subject, by code.
SELECT id, code::text AS code FROM curriculum_topic
WHERE version_id = sqlc.arg(version_id) AND class_level_id = sqlc.arg(class_level_id)
  AND subject_id = sqlc.arg(subject_id) AND code IS NOT NULL
ORDER BY "order", id;

-- name: UpsertSyllabusTopic :one
-- Adds the topic, or updates the one with its code on the version; inserted says which.
INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id, version_id, code, term, periods, strand,
    competency, activities, assessment, source_document_id, source_pages, choice_group, choice_name, choice_pick)
VALUES (sqlc.arg(name), sqlc.arg(position), sqlc.arg(class_level_id), sqlc.arg(subject_id), sqlc.arg(version_id),
    sqlc.arg(code), sqlc.arg(term), sqlc.arg(periods), sqlc.arg(strand), sqlc.arg(competency),
    sqlc.arg(activities)::text[], sqlc.arg(assessment)::text[], sqlc.arg(source_document_id), sqlc.arg(source_pages),
    sqlc.narg(choice_group), sqlc.narg(choice_name), sqlc.narg(choice_pick))
ON CONFLICT (version_id, code) WHERE code IS NOT NULL DO UPDATE SET
    name = EXCLUDED.name, "order" = EXCLUDED."order", term = EXCLUDED.term, periods = EXCLUDED.periods,
    strand = EXCLUDED.strand, competency = EXCLUDED.competency, activities = EXCLUDED.activities,
    assessment = EXCLUDED.assessment, source_document_id = EXCLUDED.source_document_id,
    source_pages = EXCLUDED.source_pages, choice_group = EXCLUDED.choice_group, choice_name = EXCLUDED.choice_name,
    choice_pick = EXCLUDED.choice_pick
WHERE curriculum_topic.class_level_id = EXCLUDED.class_level_id AND curriculum_topic.subject_id = EXCLUDED.subject_id
RETURNING id, (xmax = 0)::boolean AS inserted;

-- name: SetSyllabusTopicElements :exec
-- The topic develops exactly these framework elements.
WITH gone AS (
    DELETE FROM curriculum_topic_elements e
    WHERE e.topic_id = sqlc.arg(topic_id) AND NOT (e.element_id = ANY (sqlc.arg(element_ids)::bigint[]))
)
INSERT INTO curriculum_topic_elements (topic_id, element_id)
SELECT sqlc.arg(topic_id), unnest(sqlc.arg(element_ids)::bigint[])
ON CONFLICT DO NOTHING;

-- name: SyllabusConstructs :many
-- The subject's assessment constructs on the version, by number (N5b).
SELECT id, number FROM curriculum_assessment_constructs
WHERE version_id = sqlc.arg(version_id) AND subject_id = sqlc.arg(subject_id);

-- name: SetSyllabusTopicConstructs :exec
-- The topic belongs to exactly these assessment constructs.
WITH gone AS (
    DELETE FROM curriculum_topic_constructs l
    WHERE l.topic_id = sqlc.arg(topic_id) AND NOT (l.construct_id = ANY (sqlc.arg(construct_ids)::bigint[]))
)
INSERT INTO curriculum_topic_constructs (topic_id, construct_id)
SELECT sqlc.arg(topic_id), unnest(sqlc.arg(construct_ids)::bigint[])
ON CONFLICT DO NOTHING;

-- name: UpsertSyllabusSubtopic :one
INSERT INTO curriculum_subtopic (topic_id, code, name, position, optional)
VALUES (sqlc.arg(topic_id), sqlc.arg(code), sqlc.arg(name), sqlc.arg(position), sqlc.arg(optional))
ON CONFLICT (topic_id, code) WHERE code IS NOT NULL DO UPDATE SET name = EXCLUDED.name, position = EXCLUDED.position,
    optional = EXCLUDED.optional
RETURNING id;

-- name: SyllabusOutcomes :many
-- The topic's learning outcomes on the version, by code.
SELECT id, code::text AS code FROM curriculum_topiccompetency
WHERE topic_id = sqlc.arg(topic_id) AND curriculum_version_id = sqlc.arg(version_id) AND code IS NOT NULL
ORDER BY position, id;

-- name: InsertSyllabusOutcome :one
INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id, subtopic_id, position, kinds, source_pages)
VALUES (sqlc.arg(description), sqlc.arg(code), sqlc.arg(version_id), sqlc.arg(topic_id), sqlc.narg(subtopic_id),
    sqlc.arg(position), sqlc.arg(kinds)::text[], sqlc.arg(source_pages))
RETURNING id;

-- name: UpdateSyllabusOutcome :exec
UPDATE curriculum_topiccompetency
SET description = sqlc.arg(description), subtopic_id = sqlc.narg(subtopic_id), position = sqlc.arg(position),
    kinds = sqlc.arg(kinds)::text[], source_pages = sqlc.arg(source_pages)
WHERE id = sqlc.arg(id);

-- name: SyllabusActivity :many
-- The Maple activity a syllabus shipped with this code.
SELECT id FROM learning_activities WHERE syllabus_code = sqlc.arg(code);

-- name: SetActivitySyllabusCode :exec
UPDATE learning_activities SET syllabus_code = sqlc.arg(code) WHERE id = sqlc.arg(id);
