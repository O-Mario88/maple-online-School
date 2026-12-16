-- The school-based assessment ledger (migration 00293, docs/kenya-assessment-chain.md A3). The handler checks the
-- caller assesses at the school and the learner is one of its learners.

-- name: ClassNationalExam :one
-- The national assessment a class leads to.
SELECT exam_code FROM national_exam_classes WHERE class_level_id = $1;

-- name: ClassOffersSubject :one
SELECT EXISTS (SELECT 1 FROM curriculum_subjectcombination WHERE class_level_id = $1 AND subject_id = $2)::boolean;

-- name: ClassSubjectHasStrands :one
SELECT EXISTS (SELECT 1 FROM curriculum_topic WHERE class_level_id = $1 AND subject_id = $2)::boolean;

-- name: StrandFits :one
-- Whether the strand is the class's and subject's, and the sub-strand (0 for none) lies within it.
SELECT EXISTS (SELECT 1 FROM curriculum_topic t
               WHERE t.id = sqlc.arg(topic_id) AND t.class_level_id = sqlc.arg(class_level_id) AND t.subject_id = sqlc.arg(subject_id)
                 AND (sqlc.arg(subtopic_id)::bigint = 0
                      OR EXISTS (SELECT 1 FROM curriculum_subtopic st WHERE st.id = sqlc.arg(subtopic_id) AND st.topic_id = t.id)))::boolean;

-- name: InsertSBARecord :one
INSERT INTO learner_sba_records (account_id, institution_id, class_level_id, subject_id, exam_code, topic_id,
    subtopic_id, academic_year, term, assessment_type, score_percent, rubric_band_code, evidence_url, recorded_by)
VALUES (sqlc.arg(account_id), sqlc.arg(institution_id), sqlc.arg(class_level_id), sqlc.arg(subject_id),
    sqlc.arg(exam_code), sqlc.narg(topic_id), sqlc.narg(subtopic_id), sqlc.arg(academic_year), sqlc.arg(term),
    sqlc.arg(assessment_type), sqlc.arg(score_percent)::float8, sqlc.arg(rubric_band_code), sqlc.narg(evidence_url),
    sqlc.arg(recorded_by))
RETURNING id;

-- name: SBARecords :many
-- A school's SBA records, newest first, narrowed to a learner, class and year where given (0 for any).
SELECT r.id, r.account_id, COALESCE(NULLIF(l.full_name, ''), l.email)::text AS learner_name,
       r.class_level_id, cl.name::text AS class_name, r.subject_id, COALESCE(s.code, '')::text AS subject_code,
       s.name::text AS subject_name,
       r.exam_code, COALESCE(r.topic_id, 0)::bigint AS topic_id,
       COALESCE(NULLIF(t.strand, ''), t.name, '')::text AS strand,
       COALESCE(r.subtopic_id, 0)::bigint AS subtopic_id, COALESCE(st.name, '')::text AS sub_strand,
       r.academic_year, r.term, r.assessment_type, r.score_percent::float8 AS score_percent, r.rubric_band_code,
       COALESCE(r.evidence_url, '')::text AS evidence_url, r.knec_uploaded_at,
       COALESCE(NULLIF(rb.full_name, ''), rb.email, '')::text AS recorded_by, r.created_at
FROM learner_sba_records r
JOIN accounts_user l ON l.id = r.account_id
JOIN curriculum_classlevel cl ON cl.id = r.class_level_id
JOIN curriculum_subject s ON s.id = r.subject_id
LEFT JOIN curriculum_topic t ON t.id = r.topic_id
LEFT JOIN curriculum_subtopic st ON st.id = r.subtopic_id
LEFT JOIN accounts_user rb ON rb.id = r.recorded_by
WHERE r.institution_id = sqlc.arg(institution_id)
  AND (sqlc.arg(learner_id)::bigint = 0 OR r.account_id = sqlc.arg(learner_id))
  AND (sqlc.arg(class_level_id)::bigint = 0 OR r.class_level_id = sqlc.arg(class_level_id))
  AND (sqlc.arg(academic_year)::integer = 0 OR r.academic_year = sqlc.arg(academic_year))
  AND (sqlc.arg(record_id)::bigint = 0 OR r.id = sqlc.arg(record_id))
ORDER BY r.created_at DESC, r.id DESC
LIMIT 500;

-- name: KenyanClassForGrade :one
-- The Kenyan CBE class for a grade number, such as 10 for Grade 10.
SELECT cl.id FROM curriculum_classlevel cl
JOIN curriculum_educationlevel el ON el.id = cl.level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.code = 'KE_KICD_CBE'
WHERE cl.internal_canonical_grade = $1;

-- name: KNECExport :many
-- A school's SBA records for one class and year (and term, 0 for all), with the learner's Kenyan identifiers.
SELECT COALESCE(n.knec_assessment_number, '')::text AS knec_assessment_number,
       COALESCE(n.nemis_upi, '')::text AS nemis_upi, COALESCE(s.code, '')::text AS subject_code,
       r.assessment_type, to_char(r.score_percent, 'FM990.00')::text AS score_percent, r.rubric_band_code,
       COALESCE(r.evidence_url, '')::text AS evidence_url
FROM learner_sba_records r
JOIN curriculum_subject s ON s.id = r.subject_id
LEFT JOIN learner_national_ids n ON n.account_id = r.account_id AND n.country_code = 'KE'
WHERE r.institution_id = sqlc.arg(institution_id) AND r.class_level_id = sqlc.arg(class_level_id)
  AND r.academic_year = sqlc.arg(academic_year) AND (sqlc.arg(term)::smallint = 0 OR r.term = sqlc.arg(term))
ORDER BY n.knec_assessment_number NULLS LAST, s.code, r.term, r.created_at, r.id;
