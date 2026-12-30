package reportrights

import (
	"context"
	"fmt"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// OwnSubject is the subject a class is for; 0 for a class kept without one.
func OwnSubject(ctx context.Context, db dbgen.DBTX, class int64) (int64, error) {
	var subject int64
	if err := db.QueryRow(ctx, `SELECT COALESCE(i.subject_id, 0) FROM classes_class c
		LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id WHERE c.id = $1`, class).Scan(&subject); err != nil {
		return 0, fmt.Errorf("the class's subject: %w", err)
	}
	return subject, nil
}

// OneMark gives each learner one mark in the class's own subject for the term. A mark in two parts used to be kept
// beside the subject's mark, so a learner could have two and both counted. It becomes the subject's mark; where there is
// one already, that one stands and keeps the other in its history as corrected.
func OneMark(ctx context.Context, db dbgen.DBTX, class, term, subject int64, learners []int64) error {
	const pairs = `SELECT old.id AS old, own.id AS own FROM grading_subjectgrade old
		JOIN grading_subjectgrade own ON own.student_id = old.student_id AND own.assigned_class_id = old.assigned_class_id
		 AND own.term_id = old.term_id AND own.subject_id = $3
		WHERE old.assigned_class_id = $1 AND old.term_id = $2 AND old.subject_id IS NULL AND old.student_id = ANY($4)`
	for _, step := range []string{
		`UPDATE grading_subjectgrade_history h SET subjectgrade_id = p.own, corrected_at = COALESCE(h.corrected_at, now()) FROM (` + pairs + `) p WHERE h.subjectgrade_id = p.old`,
		`DELETE FROM grading_subjectgrade g USING (` + pairs + `) p WHERE g.id = p.old`,
		`UPDATE grading_subjectgrade SET subject_id = $3, in_parts = true
		 WHERE assigned_class_id = $1 AND term_id = $2 AND subject_id IS NULL AND student_id = ANY($4)`,
	} {
		if _, err := db.Exec(ctx, step, class, term, subject, learners); err != nil {
			return fmt.Errorf("one mark for the subject: %w", err)
		}
	}
	return nil
}
