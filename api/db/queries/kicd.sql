-- The KICD strands import (internal/curriculum/kicd; docs/kenya-kicd-subjects.md). It resolves a file's Kenya CBE
-- level, class and subject, records the design it was read from, then adds or updates each strand as a topic and each
-- sub-strand as its subtopic. It never deletes.

-- name: KICDVersions :many
-- The Kenya CBE versions on the education level with this name.
SELECT v.id, v.track_id, el.id AS level_id
FROM curriculum_curriculumversion v
JOIN curriculum_educationlevel el ON el.id = v.education_level_id
JOIN curriculum_curriculumtrack t ON t.id = v.track_id
WHERE t.code = 'KE_KICD_CBE' AND el.name = sqlc.arg(level_name);

-- name: KICDSubject :many
-- The subject with this code the class offers.
SELECT DISTINCT s.id FROM curriculum_subjectcombination sc
JOIN curriculum_subject s ON s.id = sc.subject_id
WHERE sc.class_level_id = sqlc.arg(class_level_id) AND s.code = sqlc.arg(subject_code);

-- name: UpsertKICDDesign :one
-- Records the KICD curriculum design a subject's strands were read from. Its status is set when it is first recorded
-- and kept after, so a reviewer's change stands.
INSERT INTO curriculum_source_documents (track_id, code, title, authority, status, kind, education_level_id, subject_id, note)
VALUES (sqlc.arg(track_id), sqlc.arg(code), sqlc.arg(title), 'KICD', 'verified', 'syllabus', sqlc.arg(level_id),
    sqlc.arg(subject_id), sqlc.arg(note))
ON CONFLICT (track_id, code) DO UPDATE SET title = EXCLUDED.title, education_level_id = EXCLUDED.education_level_id,
    subject_id = EXCLUDED.subject_id, note = EXCLUDED.note
RETURNING id;

-- name: UpsertKICDSubStrand :one
-- Adds the sub-strand to its strand, or updates the one with its code; inserted says which.
INSERT INTO curriculum_subtopic (topic_id, code, name, position, lessons)
VALUES (sqlc.arg(topic_id), sqlc.arg(code), sqlc.arg(name), sqlc.arg(position), sqlc.narg(lessons))
ON CONFLICT (topic_id, code) WHERE code IS NOT NULL DO UPDATE SET name = EXCLUDED.name, position = EXCLUDED.position,
    lessons = EXCLUDED.lessons
RETURNING (xmax = 0)::boolean AS inserted;
