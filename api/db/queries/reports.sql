-- Subject marks and term report cards. Go owns writes to these tables.
--
-- Staff see everything in their schools. Students and approved parents see
-- marks and report cards only once the term's report card is published.

-- name: ClassBasics :one
SELECT id, institution_id, teacher_id, title FROM classes_class WHERE id = $1;

-- name: TermInSchool :one
SELECT EXISTS (SELECT 1 FROM scheduling_academicterm WHERE id = $1 AND institution_id = $2);

-- name: ReportPublished :one
SELECT EXISTS (SELECT 1 FROM grading_reportcard WHERE student_id = $1 AND term_id = $2 AND is_published);

-- name: UpsertSubjectGrade :exec
INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, formative_score, summative_score,
  total_score, grade_letter, descriptor, teacher_remarks, finalized_by_id, finalized_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
ON CONFLICT (student_id, assigned_class_id, term_id) WHERE subject_id IS NULL DO UPDATE
  SET formative_score = EXCLUDED.formative_score, summative_score = EXCLUDED.summative_score,
      total_score = EXCLUDED.total_score, grade_letter = EXCLUDED.grade_letter,
      descriptor = EXCLUDED.descriptor,
      teacher_remarks = COALESCE(EXCLUDED.teacher_remarks, grading_subjectgrade.teacher_remarks),
      finalized_by_id = EXCLUDED.finalized_by_id, finalized_at = now();

-- name: UpsertOwnSubjectGrade :exec
-- The same in the class's own subject: the one mark Report Cards keeps, with its two parts.
INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, subject_id, formative_score, summative_score,
  total_score, grade_letter, descriptor, teacher_remarks, finalized_by_id, finalized_at, in_parts)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), true)
ON CONFLICT (student_id, assigned_class_id, term_id, subject_id) WHERE subject_id IS NOT NULL DO UPDATE
  SET formative_score = EXCLUDED.formative_score, summative_score = EXCLUDED.summative_score,
      total_score = EXCLUDED.total_score, grade_letter = EXCLUDED.grade_letter,
      descriptor = EXCLUDED.descriptor, in_parts = true,
      teacher_remarks = COALESCE(EXCLUDED.teacher_remarks, grading_subjectgrade.teacher_remarks),
      finalized_by_id = EXCLUDED.finalized_by_id, finalized_at = now();

-- name: CountSubjectMarks :one
-- The marks a person reads: every one of a school they lead; as a teacher, those of the classes and subjects they teach and
-- all of a learner whose class teacher they are; and a family's own, once the card is published.
SELECT count(*)
FROM grading_subjectgrade g
JOIN classes_class c ON c.id = g.assigned_class_id
LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
WHERE (c.institution_id = ANY(sqlc.arg(lead_schools)::bigint[])
       OR (works_at(sqlc.arg(teacher)::bigint, c.institution_id)
           AND (c.teacher_id = sqlc.arg(teacher)::bigint
                OR teaches_class_subject(sqlc.arg(teacher)::bigint, c.id, COALESCE(g.subject_id, isub.subject_id))
                OR is_class_teacher_of(sqlc.arg(teacher)::bigint, g.student_id, c.institution_id)))
       OR (g.student_id = ANY(sqlc.arg(learner_ids)::bigint[])
           AND EXISTS (SELECT 1 FROM grading_reportcard r
                       WHERE r.student_id = g.student_id AND r.term_id = g.term_id AND r.is_published)))
  AND (sqlc.narg(class_id)::bigint IS NULL OR g.assigned_class_id = sqlc.narg(class_id)::bigint)
  AND (sqlc.narg(term_id)::bigint IS NULL OR g.term_id = sqlc.narg(term_id)::bigint)
  AND (sqlc.narg(student_id)::bigint IS NULL OR g.student_id = sqlc.narg(student_id)::bigint);

-- name: ListSubjectMarks :many
-- A mark with a subject of its own was entered out of 100 in Report Cards unless it is in parts; one without came in two
-- parts, 20 and 80.
SELECT g.id, g.student_id, u.full_name AS student_name, g.assigned_class_id, c.title AS class_title,
       g.term_id, t.name AS term_name, g.formative_score, g.summative_score, g.total_score,
       g.grade_letter, g.descriptor, g.teacher_remarks, g.finalized_by_id, g.finalized_at,
       COALESCE(sj.name, NULLIF(isub.custom_name, ''), cs.name, c.title)::text AS subject_name,
       (g.subject_id IS NOT NULL AND NOT g.in_parts)::boolean AS out_of_100
FROM grading_subjectgrade g
JOIN classes_class c ON c.id = g.assigned_class_id
LEFT JOIN curriculum_subject sj ON sj.id = g.subject_id
LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
JOIN accounts_user u ON u.id = g.student_id
JOIN scheduling_academicterm t ON t.id = g.term_id
WHERE (c.institution_id = ANY(sqlc.arg(lead_schools)::bigint[])
       OR (works_at(sqlc.arg(teacher)::bigint, c.institution_id)
           AND (c.teacher_id = sqlc.arg(teacher)::bigint
                OR teaches_class_subject(sqlc.arg(teacher)::bigint, c.id, COALESCE(g.subject_id, isub.subject_id))
                OR is_class_teacher_of(sqlc.arg(teacher)::bigint, g.student_id, c.institution_id)))
       OR (g.student_id = ANY(sqlc.arg(learner_ids)::bigint[])
           AND EXISTS (SELECT 1 FROM grading_reportcard r
                       WHERE r.student_id = g.student_id AND r.term_id = g.term_id AND r.is_published)))
  AND (sqlc.narg(class_id)::bigint IS NULL OR g.assigned_class_id = sqlc.narg(class_id)::bigint)
  AND (sqlc.narg(term_id)::bigint IS NULL OR g.term_id = sqlc.narg(term_id)::bigint)
  AND (sqlc.narg(student_id)::bigint IS NULL OR g.student_id = sqlc.narg(student_id)::bigint)
ORDER BY t.start_date DESC, c.title, u.full_name
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: StudentTermAverage :one
-- Average of the student's subject totals for the term, within one school.
SELECT COALESCE(avg(g.total_score), 0)::float8 AS average, count(g.total_score) AS subjects
FROM grading_subjectgrade g
JOIN classes_class c ON c.id = g.assigned_class_id
WHERE g.student_id = $1 AND g.term_id = $2 AND c.institution_id = $3;

-- name: UpsertDraftReport :execrows
-- Never touches a report card that has been published.
INSERT INTO grading_reportcard (institution_id, student_id, term_id, overall_score, overall_grade_letter,
  is_published, generated_at)
VALUES ($1, $2, $3, $4, $5, false, now())
ON CONFLICT (student_id, term_id) DO UPDATE
  SET overall_score = EXCLUDED.overall_score, overall_grade_letter = EXCLUDED.overall_grade_letter,
      generated_at = now()
  WHERE NOT grading_reportcard.is_published;

-- name: CountReports :one
-- The report cards a person reads: a school's leaders every one, a teacher those of the learners they teach, and a family its
-- own once published.
SELECT count(*)
FROM grading_reportcard r
WHERE (r.institution_id = ANY(sqlc.arg(lead_schools)::bigint[])
       OR teaches_learner_at(sqlc.arg(teacher)::bigint, r.student_id, r.institution_id)
       OR (works_at(sqlc.arg(teacher)::bigint, r.institution_id)
           AND EXISTS (SELECT 1 FROM classes_class c WHERE c.id = r.class_id AND c.teacher_id = sqlc.arg(teacher)::bigint))
       OR (r.student_id = ANY(sqlc.arg(learner_ids)::bigint[]) AND r.is_published))
  AND (sqlc.narg(term_id)::bigint IS NULL OR r.term_id = sqlc.narg(term_id)::bigint)
  AND (sqlc.narg(student_id)::bigint IS NULL OR r.student_id = sqlc.narg(student_id)::bigint);

-- name: ListReports :many
SELECT r.id, r.institution_id, r.student_id, u.full_name AS student_name, r.term_id, t.name AS term_name,
       r.overall_score, r.overall_grade_letter, r.promotion_status, r.class_teacher_remarks,
       r.headteacher_remarks, r.is_published, r.published_at, r.generated_at
FROM grading_reportcard r
JOIN accounts_user u ON u.id = r.student_id
JOIN scheduling_academicterm t ON t.id = r.term_id
WHERE (r.institution_id = ANY(sqlc.arg(lead_schools)::bigint[])
       OR teaches_learner_at(sqlc.arg(teacher)::bigint, r.student_id, r.institution_id)
       OR (works_at(sqlc.arg(teacher)::bigint, r.institution_id)
           AND EXISTS (SELECT 1 FROM classes_class c WHERE c.id = r.class_id AND c.teacher_id = sqlc.arg(teacher)::bigint))
       OR (r.student_id = ANY(sqlc.arg(learner_ids)::bigint[]) AND r.is_published))
  AND (sqlc.narg(term_id)::bigint IS NULL OR r.term_id = sqlc.narg(term_id)::bigint)
  AND (sqlc.narg(student_id)::bigint IS NULL OR r.student_id = sqlc.narg(student_id)::bigint)
ORDER BY t.start_date DESC, u.full_name
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: GetReport :one
SELECT r.id, r.institution_id, r.student_id, u.full_name AS student_name, r.term_id, t.name AS term_name,
       r.overall_score, r.overall_grade_letter, r.promotion_status, r.class_teacher_remarks,
       r.headteacher_remarks, r.is_published, r.published_at, r.generated_at
FROM grading_reportcard r
JOIN accounts_user u ON u.id = r.student_id
JOIN scheduling_academicterm t ON t.id = r.term_id
WHERE r.id = sqlc.arg(id)
  AND (r.institution_id = ANY(sqlc.arg(lead_schools)::bigint[])
       OR teaches_learner_at(sqlc.arg(teacher)::bigint, r.student_id, r.institution_id)
       OR (works_at(sqlc.arg(teacher)::bigint, r.institution_id)
           AND EXISTS (SELECT 1 FROM classes_class c WHERE c.id = r.class_id AND c.teacher_id = sqlc.arg(teacher)::bigint))
       OR (r.student_id = ANY(sqlc.arg(learner_ids)::bigint[]) AND r.is_published));

-- name: UpdateReport :execrows
-- Never touches a report card that has been published.
UPDATE grading_reportcard
SET class_teacher_remarks = COALESCE(sqlc.narg(class_teacher_remarks), class_teacher_remarks),
    headteacher_remarks = COALESCE(sqlc.narg(headteacher_remarks), headteacher_remarks),
    promotion_status = COALESCE(sqlc.narg(promotion_status), promotion_status)
WHERE id = sqlc.arg(id) AND NOT is_published;

-- name: ClassCurriculumSubject :one
-- A class's class level and curriculum subject, for its learners' construct records (N5d); 0 for a class without a
-- school subject.
SELECT c.class_level_id, COALESCE(isub.subject_id, 0)::bigint AS subject_id, COALESCE(s.name, '')::text AS subject_name
FROM classes_class c
LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
LEFT JOIN curriculum_subject s ON s.id = isub.subject_id
WHERE c.id = $1;
