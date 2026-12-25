-- The curriculum: read only. Curriculum content is loaded by seed scripts.

-- name: ListCountries :many
SELECT id, code, name, active FROM curriculum_country ORDER BY name;

-- name: ListClassLevels :many
-- Only the classes Maple teaches (Uganda's P4 to S6, migration 00073; Kenya's Grades 4 to 9, 00287), each
-- curriculum's together in grade order.
SELECT cl.id, cl.name, cl.level_id, cl.internal_canonical_grade
FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
WHERE cl.offered ORDER BY el.track_id, cl.internal_canonical_grade, cl.id;

-- name: CurriculumByCode :one
-- A curriculum by its stable code or one of its old names (migration 00286), published or not.
SELECT t.id, t.code::text AS code FROM curriculum_curriculumtrack t
WHERE t.code = sqlc.arg(code)::text
   OR t.id = (SELECT a.track_id FROM curriculum_track_aliases a WHERE a.alias = sqlc.arg(code))
ORDER BY (t.code = sqlc.arg(code)) DESC LIMIT 1;

-- name: CurriculumClassLevels :many
-- The classes Maple teaches in one curriculum, in grade order.
SELECT cl.id, cl.name, cl.level_id, cl.internal_canonical_grade
FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
WHERE cl.offered AND el.track_id = sqlc.arg(track_id) ORDER BY cl.internal_canonical_grade, cl.id;

-- name: ListSubjects :many
SELECT id, name, code FROM curriculum_subject ORDER BY name;

-- name: GetSubject :one
SELECT id, name, code FROM curriculum_subject WHERE id = $1;

-- name: ListTopics :many
SELECT t.id, t.name, t."order", t.subject_id, t.class_level_id, cl.name AS class_level_name
FROM curriculum_topic t
JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
WHERE (sqlc.narg(subject_id)::bigint IS NULL OR t.subject_id = sqlc.narg(subject_id)::bigint)
  AND (sqlc.narg(class_level_id)::bigint IS NULL OR t.class_level_id = sqlc.narg(class_level_id)::bigint)
ORDER BY cl.internal_canonical_grade, t."order", t.id;

-- name: GetTopic :one
SELECT t.id, t.name, t."order", t.subject_id, t.class_level_id, cl.name AS class_level_name
FROM curriculum_topic t
JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
WHERE t.id = $1;

-- name: ListCompetencies :many
SELECT id, description, code, curriculum_version_id, topic_id
FROM curriculum_topiccompetency
WHERE sqlc.narg(topic_id)::bigint IS NULL OR topic_id = sqlc.narg(topic_id)::bigint
ORDER BY topic_id, id;

-- name: TreeRows :many
-- Every education level, class level Maple teaches and topic with its subject, in display order.
SELECT el.id AS level_id, el.name AS level_name, cl.id AS class_id, cl.name AS class_name,
       t.id AS topic_id, t.name AS topic_name, s.id AS subject_id, s.name AS subject_name
FROM curriculum_educationlevel el
JOIN curriculum_classlevel cl ON cl.level_id = el.id AND cl.offered
LEFT JOIN curriculum_topic t ON t.class_level_id = cl.id
LEFT JOIN curriculum_subject s ON s.id = t.subject_id
ORDER BY el.id, cl.internal_canonical_grade, cl.id, t."order", t.id;

-- name: ProgrammeRows :many
-- A country's curriculum: each class level Maple teaches (P4 to S6) with the subjects it offers.
SELECT t.id AS track_id, COALESCE(NULLIF(t.display_name, ''), t.name)::text AS track_name, el.id AS level_id, el.name AS level_name,
       cl.id AS class_id, cl.name AS class_name, cl.internal_canonical_grade AS grade,
       COALESCE(s.id, 0)::bigint AS subject_id, COALESCE(s.code, '')::text AS subject_code,
       COALESCE(s.name, '')::text AS subject_name, COALESCE(sc.is_core, false)::boolean AS compulsory,
       COALESCE(nx.exam_code, '')::text AS exam
FROM curriculum_country c
JOIN curriculum_curriculumtrack t ON t.country_id = c.id AND t.status = 'published'
JOIN curriculum_educationlevel el ON el.track_id = t.id
JOIN curriculum_classlevel cl ON cl.level_id = el.id AND cl.offered
LEFT JOIN national_exam_classes nx ON nx.class_level_id = cl.id
LEFT JOIN curriculum_subjectcombination sc ON sc.class_level_id = cl.id
LEFT JOIN curriculum_subject s ON s.id = sc.subject_id
WHERE c.code = sqlc.arg(country)::text
ORDER BY t.id, cl.internal_canonical_grade, cl.id, sc.is_core DESC, s.name;

-- name: ProgrammeRules :many
SELECT r.track_id, r.rule_payload
FROM curriculum_subjectselectionrule r
JOIN curriculum_curriculumtrack t ON t.id = r.track_id AND t.status = 'published'
JOIN curriculum_country c ON c.id = t.country_id
WHERE c.code = sqlc.arg(country)::text
ORDER BY r.id;

-- name: ProgrammeCountries :many
-- The active countries Maple has a published curriculum for.
SELECT DISTINCT c.code, c.name
FROM curriculum_country c
JOIN curriculum_curriculumtrack t ON t.country_id = c.id AND t.status = 'published'
WHERE c.active
ORDER BY c.name;

-- name: PublishedClassCountry :one
-- The country of a published curriculum a class level Maple teaches belongs to ('' for a curriculum with no single
-- country); no row when the class isn't in that curriculum or the curriculum isn't published.
SELECT COALESCE(c.code, '')::text AS country
FROM curriculum_classlevel cl
JOIN curriculum_educationlevel el ON el.id = cl.level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.status = 'published'
LEFT JOIN curriculum_country c ON c.id = t.country_id AND c.active
WHERE t.id = sqlc.arg(track_id) AND cl.id = sqlc.arg(class_level_id) AND cl.offered;

-- name: OfferedSubjectIDs :many
SELECT subject_id FROM curriculum_subjectcombination WHERE class_level_id = $1;

-- name: AccountSetup :one
-- An account's curriculum, class and subjects, with where it lives and its time zone, which are the account's own.
SELECT COALESCE(c.code, '')::text AS country, u.country_code::text AS home_country, COALESCE(u.time_zone, '')::text AS time_zone,
       s.track_id, s.class_level_id,
       COALESCE((SELECT array_agg(x.subject_id ORDER BY x.subject_id) FROM account_setup_subjects x WHERE x.account_id = s.account_id), '{}')::bigint[] AS subject_ids
FROM account_setups s
JOIN accounts_user u ON u.id = s.account_id
JOIN curriculum_curriculumtrack t ON t.id = s.track_id
LEFT JOIN curriculum_country c ON c.id = t.country_id
WHERE s.account_id = $1;

-- name: SaveAccountSetup :exec
INSERT INTO account_setups (account_id, track_id, class_level_id)
VALUES ($1, $2, $3)
ON CONFLICT (account_id) DO UPDATE SET track_id = EXCLUDED.track_id, class_level_id = EXCLUDED.class_level_id,
  updated_at = now();

-- name: SaveResidence :exec
-- Where an account lives and its time zone, each kept as it was when not sent.
UPDATE accounts_user SET country_code = COALESCE(sqlc.narg(country)::text, country_code),
                         time_zone = COALESCE(sqlc.narg(time_zone)::text, time_zone)
WHERE id = sqlc.arg(account_id);

-- name: WaitForHomeCurriculum :exec
-- Puts an account on the waiting list of its country's own curriculum while Maple hasn't opened it.
INSERT INTO launch_waitlist (country, curriculum, account_id)
SELECT l.country, l.curriculum, u.id FROM accounts_user u JOIN country_launches l ON l.country = u.country_code AND l.stage = 'waitlist'
WHERE u.id = sqlc.arg(account_id)::bigint
ON CONFLICT (account_id, curriculum) DO NOTHING;

-- name: ClearAccountSetupSubjects :exec
DELETE FROM account_setup_subjects WHERE account_id = $1;

-- name: AddAccountSetupSubjects :exec
INSERT INTO account_setup_subjects (account_id, subject_id)
SELECT sqlc.arg(account_id), unnest(sqlc.arg(subject_ids)::bigint[]);

-- name: ProgrammeFrameworks :many
-- Each education level's curriculum version in a country's tracks (migration 00051), with its source document.
SELECT v.id, v.education_level_id::bigint AS level_id, v.version_label, v.display_name, v.short_name,
       v.curriculum_authority, v.exam_authority, v.qualification, v.status, v.effective_date, v.basis,
       COALESCE(d.title, '')::text AS source_title, COALESCE(d.authority, '')::text AS source_authority,
       d.year AS source_year, COALESCE(d.isbn, '')::text AS source_isbn, COALESCE(d.status, '')::text AS source_status
FROM curriculum_curriculumversion v
JOIN curriculum_educationlevel el ON el.id = v.education_level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.status = 'published'
JOIN curriculum_country c ON c.id = t.country_id
LEFT JOIN curriculum_source_documents d ON d.id = v.source_document_id
WHERE c.code = sqlc.arg(country)::text AND v.status IN ('approved', 'active')
ORDER BY v.education_level_id, v.id;

-- name: ProgrammeSources :many
-- A country's source documents (migration 00075): those Maple holds and those it awaits, by level, kind and
-- subject. A document with no level serves every level.
SELECT d.id, d.track_id, d.education_level_id AS level_id, d.code, d.title, d.kind, d.authority, d.year, d.isbn,
       d.status, d.note, COALESCE(s.code, '')::text AS subject_code, COALESCE(s.name, '')::text AS subject_name
FROM curriculum_source_documents d
JOIN curriculum_curriculumtrack t ON t.id = d.track_id AND t.status = 'published'
JOIN curriculum_country c ON c.id = t.country_id
LEFT JOIN curriculum_subject s ON s.id = d.subject_id
WHERE c.code = sqlc.arg(country)::text
ORDER BY d.track_id, d.education_level_id NULLS FIRST,
  CASE d.kind WHEN 'framework' THEN 1 WHEN 'syllabus' THEN 2 WHEN 'assessment_framework' THEN 3
    WHEN 'assessment_guidelines' THEN 4 WHEN 'sample_items' THEN 5 WHEN 'prototype' THEN 6
    WHEN 'teachers_guide' THEN 7 WHEN 'learners_book' THEN 8 ELSE 9 END,
  CASE d.status WHEN 'verified' THEN 1 WHEN 'reference' THEN 2 ELSE 3 END,
  COALESCE(s.name, ''), d.year DESC NULLS LAST, d.title;

-- name: ProgrammeAssessments :many
-- Each subject's end-of-cycle assessment constructs and papers (migration 00075), on its level's newest version
-- that is not archived, with the document they come from. topics counts the subject's topics imported on the version,
-- so a subject whose guidelines are not held yet can say its constructs are awaited (phase N5b).
SELECT v.id AS version_id, v.education_level_id::bigint AS level_id, v.version_label, v.status, a.pages,
       a.constructs, a.papers, s.id AS subject_id, COALESCE(s.code, '')::text AS subject_code, s.name::text AS subject_name,
       (SELECT count(*) FROM curriculum_topic tp WHERE tp.version_id = a.version_id AND tp.subject_id = a.subject_id)::int AS topics,
       COALESCE(d.title, '')::text AS source_title, COALESCE(d.authority, '')::text AS source_authority,
       d.year AS source_year, COALESCE(d.isbn, '')::text AS source_isbn, COALESCE(d.status, '')::text AS source_status
FROM curriculum_subject_assessments a
JOIN curriculum_curriculumversion v ON v.id = a.version_id AND v.status <> 'archived'
JOIN curriculum_educationlevel el ON el.id = v.education_level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.status = 'published'
JOIN curriculum_country c ON c.id = t.country_id
JOIN curriculum_subject s ON s.id = a.subject_id
LEFT JOIN curriculum_source_documents d ON d.id = a.source_document_id
WHERE c.code = sqlc.arg(country)::text
ORDER BY v.education_level_id, v.id DESC, s.name;

-- name: ProgrammeConstructs :many
-- The assessment constructs each subject's assessment guidelines give (migration 00080), on a country's versions that
-- are not archived, each with the topics linked to it in class and curriculum order and the guidelines' title.
SELECT k.id, k.version_id, k.subject_id, k.number, k.name, k.other_name, k.description, k.objective, k.pages,
       COALESCE(d.title, '')::text AS source_title,
       COALESCE(array_agg(tp.id ORDER BY cl.internal_canonical_grade, tp."order", tp.id) FILTER (WHERE tp.id IS NOT NULL),
                '{}')::bigint[] AS topic_ids,
       COALESCE(array_agg(tp.name::text ORDER BY cl.internal_canonical_grade, tp."order", tp.id) FILTER (WHERE tp.id IS NOT NULL),
                '{}')::text[] AS topic_names,
       COALESCE(array_agg(cl.name::text ORDER BY cl.internal_canonical_grade, tp."order", tp.id) FILTER (WHERE tp.id IS NOT NULL),
                '{}')::text[] AS topic_classes
FROM curriculum_assessment_constructs k
JOIN curriculum_curriculumversion v ON v.id = k.version_id AND v.status <> 'archived'
JOIN curriculum_educationlevel el ON el.id = v.education_level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.status = 'published'
JOIN curriculum_country c ON c.id = t.country_id
LEFT JOIN curriculum_source_documents d ON d.id = k.source_document_id
LEFT JOIN curriculum_topic_constructs l ON l.construct_id = k.id
LEFT JOIN curriculum_topic tp ON tp.id = l.topic_id
LEFT JOIN curriculum_classlevel cl ON cl.id = tp.class_level_id
WHERE c.code = sqlc.arg(country)::text
GROUP BY k.id, d.title
ORDER BY k.version_id, k.subject_id, k.number;

-- name: ProgrammeFrameworkElements :many
-- The Key Learning Outcomes, generic skills, values and cross-cutting issues of a country's approved versions. source_title
-- names the document an element's pages are in when it is not the version's own source, as the Advanced Secondary
-- elements come from the 2025 syllabuses rather than the Assessment Framework (migration 00079); otherwise it is empty.
SELECT e.id, e.version_id, e.kind, e.code, e.name, e.summary, e.indicators, e.assessed, e.pages,
       COALESCE(d.title, '')::text AS source_title
FROM curriculum_framework_elements e
JOIN curriculum_curriculumversion v ON v.id = e.version_id AND v.status IN ('approved', 'active')
LEFT JOIN curriculum_source_documents d ON d.id = e.source_document_id
  AND e.source_document_id IS DISTINCT FROM v.source_document_id
JOIN curriculum_educationlevel el ON el.id = v.education_level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.status = 'published'
JOIN curriculum_country c ON c.id = t.country_id
WHERE c.code = sqlc.arg(country)::text
ORDER BY e.version_id,
  CASE e.kind WHEN 'key_learning_outcome' THEN 1 WHEN 'generic_skill' THEN 2 WHEN 'value' THEN 3 ELSE 4 END, e.position;
