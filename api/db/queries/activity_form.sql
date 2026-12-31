-- name: FormClasses :many
-- The classes a teacher writes an activity for: their own, on a subject, at a school they teach at today. stream is
-- the one stream all the class's learners are in, or '' where they come from several or from none. by_constructs says
-- the class's curriculum (ActivityClassFit's version) assesses the subject by constructs, so its activities are scored on
-- bases of assessment. exam is the national examination the class leads to, or ''.
SELECT c.id, c.title::text AS title, c.class_level_id, cl.name::text AS level, el.name::text AS education_level, co.name::text AS country,
       c.institution_id, i.name::text AS institution, o.subject_id, s.name::text AS subject,
       COALESCE((SELECT st.title FROM classes_class st
                 WHERE st.is_stream AND st.institution_id = c.institution_id AND st.class_level_id = c.class_level_id
                   AND EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active')
                   AND NOT EXISTS (SELECT 1 FROM classes_classenrollment e
                                   WHERE e.enrolled_class_id = c.id AND e.status = 'active'
                                     AND NOT EXISTS (SELECT 1 FROM classes_classenrollment se
                                                     WHERE se.enrolled_class_id = st.id AND se.status = 'active' AND se.student_id = e.student_id))
                 ORDER BY st.id LIMIT 1), '')::text AS stream,
       (SELECT count(DISTINCT e.student_id) FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active')::int AS learners,
       EXISTS (SELECT 1 FROM curriculum_subject_assessments a
               WHERE a.subject_id = o.subject_id
                 AND a.version_id = (SELECT cv.id FROM curriculum_curriculumversion cv
                                     WHERE cv.education_level_id = cl.level_id AND cv.status IN ('approved', 'active')
                                     ORDER BY (cv.status = 'active') DESC, cv.id DESC LIMIT 1))::bool AS by_constructs,
       COALESCE((SELECT nx.exam_code FROM national_exam_classes nx WHERE nx.class_level_id = cl.id LIMIT 1),
                (SELECT upper(split_part(le.board, '-', 2)) FROM education_level_exams le WHERE le.education_level_id = cl.level_id LIMIT 1), '')::text AS exam
FROM classes_class c
JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
JOIN curriculum_subject s ON s.id = o.subject_id
JOIN institutions_institution i ON i.id = c.institution_id
JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
JOIN curriculum_educationlevel el ON el.id = cl.level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id
JOIN curriculum_country co ON co.id = t.country_id
WHERE c.teacher_id = sqlc.arg(teacher_id) AND NOT c.is_stream AND c.institution_id = ANY(sqlc.arg(schools)::bigint[])
ORDER BY i.name, cl.internal_canonical_grade, s.name, c.id;

-- name: FormTopics :many
-- A class and subject's topics in the curriculum's order. verified says the topic comes from a syllabus Maple holds.
SELECT t.id, t.name::text AS name, COALESCE(t.term, 0)::int AS term, (t.version_id IS NOT NULL)::bool AS verified,
       ARRAY(SELECT te.element_id FROM curriculum_topic_elements te JOIN curriculum_framework_elements e ON e.id = te.element_id
             WHERE te.topic_id = t.id AND e.kind = 'generic_skill' ORDER BY e.position, e.id)::bigint[] AS skills
FROM curriculum_topic t
WHERE t.class_level_id = sqlc.arg(class_level_id) AND t.subject_id = sqlc.arg(subject_id) AND curriculum_topic_in_use(t.id)
ORDER BY t."order", t.id;

-- name: FormSubtopics :many
SELECT s.id, s.topic_id, s.name::text AS name FROM curriculum_subtopic s
WHERE s.topic_id = ANY(sqlc.arg(topics)::bigint[]) ORDER BY s.topic_id, s.position, s.id;

-- name: FormOutcomes :many
SELECT o.id, o.topic_id, o.subtopic_id, o.description FROM curriculum_topiccompetency o
WHERE o.topic_id = ANY(sqlc.arg(topics)::bigint[]) AND curriculum_outcome_in_use(o.id) ORDER BY o.topic_id, o.position, o.id;

-- name: FormSkills :many
-- The generic skills of a curriculum version.
SELECT e.id, e.name FROM curriculum_framework_elements e
WHERE e.version_id = sqlc.arg(version_id) AND e.kind = 'generic_skill' ORDER BY e.position, e.id;

-- name: FormSquads :many
SELECT s.id, s.name FROM study_squads s WHERE s.class_id = sqlc.arg(class_id)::bigint AND s.ended_at IS NULL ORDER BY s.name, s.id;

-- name: FormLearners :many
SELECT DISTINCT u.id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name, COALESCE(u.photo_key, '')::text AS picture
FROM classes_classenrollment e JOIN accounts_user u ON u.id = e.student_id
WHERE e.enrolled_class_id = sqlc.arg(class_id) AND e.status = 'active' ORDER BY name, u.id;

-- name: FormResources :many
-- What a task of the subject may carry, by the rule TaskResources checks on saving; those of the class come first.
SELECT i.id::text AS id, i.title::text AS title, i.content_type::text AS content_type
FROM resources_contentitem i
WHERE i.subject_id = sqlc.arg(subject_id)::bigint AND (i.class_level_id IS NULL OR i.class_level_id = sqlc.arg(class_level_id)::bigint)
  AND i.publication_status = 'published' AND i.archived_at IS NULL AND i.content_type <> 'teacher_guide'
  AND (i.visibility_scope = 'global' OR (i.visibility_scope = 'institution' AND i.owner_institution_id = sqlc.arg(school)::bigint))
ORDER BY (i.class_level_id IS NULL), i.title, i.id LIMIT 200;

-- name: FormFollowUpTasks :many
-- The published follow-up tasks an activity's rule may name, by the rule RuleTaskFits checks, with the outcomes they
-- are marked on: a rule needs one the activity is marked on too. marks is 0 where a criterion carries none.
SELECT a.id, a.title, COALESCE(a.minutes, 0)::int AS minutes,
       (CASE WHEN bool_and(c.max_marks IS NOT NULL) THEN sum(c.max_marks) ELSE 0 END)::int AS marks,
       COALESCE(array_agg(DISTINCT c.competency_id) FILTER (WHERE c.competency_id IS NOT NULL), '{}')::bigint[] AS outcomes
FROM learning_activities a JOIN assessment_rubric_criteria c ON c.rubric_id = a.rubric_id
WHERE a.follow_up_only AND a.status = 'published' AND (a.origin = 'maple' OR a.institution_id = sqlc.arg(school)::bigint)
  AND a.class_level_id = sqlc.arg(class_level_id) AND a.subject_id = sqlc.arg(subject_id)
GROUP BY a.id ORDER BY a.title, a.id LIMIT 200;
