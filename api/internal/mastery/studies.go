package mastery

// studiesCTE is the subjects a learner ($1) studies, as the common table "mine" (class_id, teacher_id, subject_id,
// class_level_id): those of their active classes or, for a learner no school teaches a subject, those of their own
// set-up in their own class, with no class and no teacher (0). They are the same subjects their Subjects page lists,
// where a school's classes stand before a learner's own set-up.
const studiesCTE = `taught AS (
	    SELECT c.id AS class_id, COALESCE(c.teacher_id, 0) AS teacher_id, i.subject_id, c.class_level_id
	    FROM classes_classenrollment e
	    JOIN classes_class c ON c.id = e.enrolled_class_id
	    JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
	    WHERE e.student_id = $1 AND e.status = 'active'
	), mine AS (
	    SELECT class_id, teacher_id, subject_id, class_level_id FROM taught
	    UNION ALL
	    SELECT 0, 0, sub.id, s.class_level_id
	    FROM account_setups s
	    JOIN curriculum_subject sub ON sub.id IN (
	        SELECT x.subject_id FROM account_setup_subjects x WHERE x.account_id = s.account_id
	        UNION
	        SELECT k.subject_id FROM curriculum_subjectcombination k WHERE k.class_level_id = s.class_level_id
	          AND NOT EXISTS (SELECT 1 FROM account_setup_subjects y WHERE y.account_id = s.account_id))
	    WHERE s.account_id = $1 AND NOT EXISTS (SELECT 1 FROM taught)
	)`
