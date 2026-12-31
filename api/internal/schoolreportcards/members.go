package schoolreportcards

// members are the learners the class ($1) reports on in the term ($2). While the term runs they are the learners in the
// class now. Once it is closed they are the ones who were in it then: a learner who has since moved up or left stays with
// the class that marked them, and one who joined later isn't added. A stream's learners are marked in their subjects' classes.
// A learner whose card the class published always stays.
const members = `(SELECT e.student_id FROM classes_classenrollment e JOIN scheduling_academicterm term ON term.id = $2
	CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM grading_subjectgrade g
	    WHERE g.student_id = e.student_id AND g.assigned_class_id = $1 AND g.term_id = $2) AS marked,
	  EXISTS (SELECT 1 FROM grading_subjectgrade g JOIN classes_class k ON k.id = $1 AND k.is_stream
	    WHERE g.student_id = e.student_id AND g.term_id = $2) AS marked_elsewhere,
	  (SELECT rc.class_id FROM grading_reportcard rc WHERE rc.student_id = e.student_id AND rc.term_id = $2 AND rc.is_published) AS reported_by) had
	WHERE e.enrolled_class_id = $1 AND (had.reported_by = $1
	  OR e.status = 'active' AND (term.closed_at IS NULL OR e.enrolled_at < term.closed_at OR had.marked)
	  OR term.closed_at IS NOT NULL AND (had.marked OR had.marked_elsewhere) AND had.reported_by IS NULL AND (
	    EXISTS (SELECT 1 FROM learner_year_moves m WHERE m.learner_id = e.student_id AND m.school_id = term.institution_id AND m.decided_at >= term.closed_at)
	    OR EXISTS (SELECT 1 FROM learner_departures d WHERE d.learner_id = e.student_id AND d.school_id = term.institution_id AND d.ended_at >= term.closed_at))))`
