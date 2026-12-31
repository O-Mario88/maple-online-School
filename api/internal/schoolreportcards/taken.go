package schoolreportcards

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
)

// ownSubjects are the subjects the class ($1) is marked in itself for the term ($2): those on its timetable, those
// already marked there, and its own where it is a subject's class (so a school that keeps no timetable can still enter
// its marks).
const ownSubjects = `(SELECT subject_id FROM scheduling_timetableslot WHERE assigned_class_id = $1 AND term_id = $2 AND is_active AND subject_id IS NOT NULL
	UNION SELECT subject_id FROM grading_subjectgrade WHERE assigned_class_id = $1 AND term_id = $2 AND subject_id IS NOT NULL
	UNION SELECT i.subject_id FROM classes_class c JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id WHERE c.id = $1)`

// taken is every subject each learner of the class ($1) takes in the term ($2), and the class its mark is kept in
// (home). A stream's subjects are often taught in classes of their own, so a learner's card gathers their marks from
// there, and an elective belongs only to the learners who take it. A subject with such a class is taken by those in it;
// any other subject of the class is taken by the whole class.
const taken = `(WITH reported AS (SELECT student_id FROM ` + members + ` m),
	split AS (
	  SELECT DISTINCT r.student_id, o.subject_id, k.id AS home FROM reported r
	  JOIN classes_class here ON here.id = $1
	  JOIN scheduling_academicterm term ON term.id = $2
	  JOIN classes_class k ON k.institution_id = here.institution_id AND k.class_level_id = here.class_level_id AND k.id <> here.id
	    AND NOT k.is_stream AND (k.ends_on IS NULL OR k.ends_on >= term.start_date)
	  JOIN institutions_institutionsubject o ON o.id = k.institution_subject_id
	  WHERE EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = k.id AND e.student_id = r.student_id
	        AND e.status = 'active' AND (term.closed_at IS NULL OR e.enrolled_at < term.closed_at))
	     OR EXISTS (SELECT 1 FROM grading_subjectgrade g WHERE g.assigned_class_id = k.id AND g.student_id = r.student_id
	        AND g.term_id = $2 AND g.subject_id = o.subject_id)),
	every AS (
	  SELECT student_id, subject_id, home, false AS here FROM split
	  UNION ALL
	  SELECT r.student_id, own.subject_id, $1, own.subject_id = (SELECT i.subject_id FROM classes_class c
	      JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id WHERE c.id = $1) IS TRUE
	  FROM reported r CROSS JOIN ` + ownSubjects + ` own)
	SELECT DISTINCT ON (x.student_id, x.subject_id) x.student_id, x.subject_id, x.home
	FROM every x
	LEFT JOIN grading_subjectgrade g ON g.student_id = x.student_id AND g.assigned_class_id = x.home AND g.term_id = $2 AND g.subject_id = x.subject_id
	WHERE x.home <> $1 OR x.here OR g.id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM split s WHERE s.subject_id = x.subject_id)
	ORDER BY x.student_id, x.subject_id, x.here DESC, g.id IS NOT NULL DESC, x.home = $1, x.home)`

// cardSubjects are all the subjects the class's report cards carry this term, each under the name the timetable gives it
// (Integrated Science is Science where the school calls it that).
func cardSubjects(ctx context.Context, tx pgx.Tx, class, term int64) ([]subjectJSON, error) {
	return subjectsNamed(ctx, tx, class, term, `SELECT subject_id, home FROM `+taken+` t UNION SELECT subject_id, $1 FROM `+ownSubjects+` o`)
}

// subjects are those the class is marked in on this page: everything on the card for the learners' own class, and the
// subject alone for a subject's class, whose teacher marks nothing else.
func subjects(ctx context.Context, tx pgx.Tx, class, term int64) ([]subjectJSON, error) {
	var own bool
	if err := tx.QueryRow(ctx, `SELECT institution_subject_id IS NOT NULL FROM classes_class WHERE id = $1`, class).Scan(&own); err != nil {
		return nil, fmt.Errorf("the class: %w", err)
	}
	if !own {
		return cardSubjects(ctx, tx, class, term)
	}
	return subjectsNamed(ctx, tx, class, term, `SELECT subject_id, $1::bigint AS home FROM `+ownSubjects+` o`)
}

func subjectsNamed(ctx context.Context, tx pgx.Tx, class, term int64, from string) ([]subjectJSON, error) {
	rows, err := tx.Query(ctx, `WITH given AS (`+from+`)
		SELECT s.id, coalesce((SELECT t.label FROM scheduling_timetableslot t
		    WHERE t.assigned_class_id IN (SELECT home FROM given WHERE subject_id = s.id) AND t.term_id = $2 AND t.subject_id = s.id AND t.label <> '' AND t.is_active
		    GROUP BY t.label ORDER BY count(*) DESC, t.label LIMIT 1), s.name) AS name
		FROM curriculum_subject s WHERE s.id IN (SELECT subject_id FROM given)
		ORDER BY 2, 1`, class, term)
	if err != nil {
		return nil, fmt.Errorf("the class's subjects: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (subjectJSON, error) {
		var s subjectJSON
		return s, row.Scan(&s.ID, &s.Name)
	})
}

// homes is the class each learner's mark in the subject is kept in; a learner who doesn't take it is left out.
func homes(ctx context.Context, tx pgx.Tx, class, term, subject int64) (map[int64]int64, error) {
	rows, err := tx.Query(ctx, `SELECT t.student_id, t.home FROM `+taken+` t WHERE t.subject_id = $3`, class, term, subject)
	if err != nil {
		return nil, fmt.Errorf("where the subject is marked: %w", err)
	}
	out := map[int64]int64{}
	var learner, home int64
	if _, err := pgx.ForEachRow(rows, []any{&learner, &home}, func() error { out[learner] = home; return nil }); err != nil {
		return nil, fmt.Errorf("where the subject is marked: %w", err)
	}
	return out, nil
}

// kept is the change against the class the learner's mark is kept in.
func (in moderationIn) kept(ctx context.Context, tx pgx.Tx) (moderationIn, error) {
	at, err := homes(ctx, tx, in.Class, in.Term, in.Subject)
	if err != nil {
		return in, err
	}
	home, takes := at[in.Student]
	if !takes {
		return in, errNoMark
	}
	in.Class = home
	return in, nil
}

type stream struct {
	id    int64
	title string
}

// streamsOf are the streams the learners of a subject's class are in, by name. None for a stream itself, or where the
// school keeps none: there the class makes the learners' cards.
func streamsOf(ctx context.Context, tx pgx.Tx, class int64) ([]stream, error) {
	rows, err := tx.Query(ctx, `SELECT DISTINCT st.id, st.title FROM classes_class c
		JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active'
		JOIN classes_classenrollment se ON se.student_id = e.student_id AND se.status = 'active'
		JOIN classes_class st ON st.id = se.enrolled_class_id AND st.is_stream AND st.institution_id = c.institution_id AND st.class_level_id = c.class_level_id
		WHERE c.id = $1 AND c.institution_subject_id IS NOT NULL AND NOT c.is_stream ORDER BY st.title, st.id`, class)
	if err != nil {
		return nil, fmt.Errorf("the learners' streams: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (stream, error) {
		var s stream
		return s, row.Scan(&s.id, &s.title)
	})
}

// wholeClass refuses to approve or publish one subject's class where the learners have a class of their own: a card made
// there would carry that subject alone and lock the term's others.
func wholeClass(ctx context.Context, tx pgx.Tx, class int64) error {
	of, err := streamsOf(ctx, tx, class)
	if err != nil || len(of) == 0 {
		return err
	}
	names := make([]string, len(of))
	for i, s := range of {
		names[i] = s.title
	}
	return refusal{status: http.StatusConflict, code: "whole_class",
		detail: fmt.Sprintf("A report card carries every subject, so it is approved and published from the learners' own class. Choose %s.", listed(names, "or"))}
}

// signedFor is the class whose approvals cover the class's marks: its learners' one stream, else itself.
func signedFor(ctx context.Context, tx pgx.Tx, class int64) (int64, error) {
	of, err := streamsOf(ctx, tx, class)
	if err != nil || len(of) != 1 {
		return class, err
	}
	return of[0].id, nil
}

// issuedBy is the class whose approvals the learner's card names: the one that published it, else the one that will.
func issuedBy(ctx context.Context, tx pgx.Tx, class, term, student int64) (int64, error) {
	var by *int64
	if err := tx.QueryRow(ctx, `SELECT max(class_id) FROM grading_reportcard WHERE student_id = $1 AND term_id = $2 AND is_published`, student, term).Scan(&by); err != nil {
		return 0, fmt.Errorf("the class that published the card: %w", err)
	}
	if by != nil {
		return *by, nil
	}
	return signedFor(ctx, tx, class)
}

// missingMarks says which subjects are still to be marked.
func missingMarks(subjects []string) error {
	return refusal{status: errMarksMissing.status, code: errMarksMissing.code,
		detail: fmt.Sprintf("Marks are still to come in %s. %s", listed(subjects, "and"), errMarksMissing.detail)}
}

// listed is "English", "English and Art" or "English, Art and Music".
func listed(names []string, last string) string {
	if len(names) < 2 {
		return strings.Join(names, "")
	}
	return strings.Join(names[:len(names)-1], ", ") + " " + last + " " + names[len(names)-1]
}

// readable are the names of the card's subjects the viewer reads, nil for all of them: a teacher who isn't the learners'
// class teacher reads their own subjects' marks only.
func (c classRole) readable(ctx context.Context, tx pgx.Tx, class, term int64) ([]string, error) {
	if c.all {
		return nil, nil
	}
	all, err := cardSubjects(ctx, tx, class, term)
	if err != nil {
		return nil, err
	}
	names := []string{}
	for _, s := range all {
		if c.marks(s.ID) {
			names = append(names, s.Name)
		}
	}
	return names, nil
}

// only leaves the card's subjects the viewer reads.
func (c cardJSON) only(names []string) cardJSON {
	if names == nil {
		return c
	}
	c.Subjects = slices.DeleteFunc(slices.Clone(c.Subjects), func(s cardSubjectJSON) bool { return !slices.Contains(names, s.Name) })
	return c
}
