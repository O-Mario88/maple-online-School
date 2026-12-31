package reports

import (
	"context"
	"fmt"
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// TermWork is what a learner's marked work this term gives: classwork out of 20 and tests out of 80, each nil where
// nothing of it is marked or the level isn't marked that way.
type TermWork struct {
	Classwork *float64 `json:"classwork"`
	Exam      *float64 `json:"exam"`
	// Waiting counts work handed in and not yet marked.
	Waiting int `json:"waiting"`
}

// WorkReader reads the term's work of a class's learners in its subject.
type WorkReader func(ctx context.Context, db dbgen.DBTX, school, class, term, subject int64) (map[int64]TermWork, error)

// WithWork gives the marks sheet the term's marked work to start from.
func (s *PostgresStore) WithWork(read WorkReader) *PostgresStore {
	s.work = read
	return s
}

// SheetTerm is the term a sheet's marks are for.
type SheetTerm struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Closed bool   `json:"closed"`
}

// SheetLearner is one learner's line: the mark that stands, in its two parts or whole, and what their work gives.
type SheetLearner struct {
	Student   int64    `json:"student"`
	Name      string   `json:"name"`
	Classwork *float64 `json:"classwork"`
	Exam      *float64 `json:"exam"`
	// Whole is a mark entered out of 100, which has no parts.
	Whole *float64 `json:"whole"`
	// Published is whether their card for the term is out, which locks the mark.
	Published bool      `json:"published"`
	Work      *TermWork `json:"work"`
}

// Sheet is a class's term marks as its teacher enters them.
type Sheet struct {
	Class    int64          `json:"class"`
	Title    string         `json:"title"`
	Subject  string         `json:"subject"`
	Term     SheetTerm      `json:"term"`
	Learners []SheetLearner `json:"learners"`
}

// Sheet reads the class's marks for the term.
func (s *PostgresStore) Sheet(ctx context.Context, c ClassInfo, term int64) (Sheet, error) {
	out := Sheet{Class: c.ID, Title: c.Title, Term: SheetTerm{ID: term}, Learners: []SheetLearner{}}
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT name, closed_at IS NOT NULL FROM scheduling_academicterm WHERE id = $1`, term).Scan(&out.Term.Name, &out.Term.Closed); err != nil {
			return fmt.Errorf("the term: %w", err)
		}
		class, err := dbgen.New(tx).ClassCurriculumSubject(ctx, c.ID)
		if err != nil {
			return fmt.Errorf("the class's subject: %w", err)
		}
		out.Subject = class.SubjectName
		if out.Learners, err = sheetLearners(ctx, tx, c.ID, term, class.SubjectID); err != nil {
			return err
		}
		if s.work == nil || class.SubjectID == 0 {
			return nil
		}
		work, err := s.work(ctx, tx, c.Institution, c.ID, term, class.SubjectID)
		if err != nil {
			return fmt.Errorf("the term's work: %w", err)
		}
		for i, l := range out.Learners {
			if w, ok := work[l.Student]; ok {
				out.Learners[i].Work = &w
			}
		}
		return nil
	})
	return out, err
}

// sheetLearners are the class's learners by name with the mark that stands in its subject: the subject's own, else one
// kept in parts before the two became one.
func sheetLearners(ctx context.Context, tx pgx.Tx, class, term, subject int64) ([]SheetLearner, error) {
	rows, err := tx.Query(ctx, `
		SELECT u.id, u.full_name, CASE WHEN g.parts THEN g.formative_score::float8 END, CASE WHEN g.parts THEN g.summative_score::float8 END,
		       CASE WHEN NOT g.parts THEN g.total_score::float8 END,
		       EXISTS (SELECT 1 FROM grading_reportcard r WHERE r.student_id = u.id AND r.term_id = $2 AND r.is_published)
		FROM classes_classenrollment e
		JOIN accounts_user u ON u.id = e.student_id AND u.is_active
		LEFT JOIN LATERAL (
		    SELECT m.formative_score, m.summative_score, m.total_score, (m.subject_id IS NULL OR m.in_parts) AS parts
		    FROM grading_subjectgrade m
		    WHERE m.student_id = u.id AND m.assigned_class_id = $1 AND m.term_id = $2 AND (m.subject_id IS NULL OR m.subject_id = $3)
		    ORDER BY m.subject_id NULLS LAST LIMIT 1) g ON true
		WHERE e.enrolled_class_id = $1 AND e.status = 'active'
		ORDER BY u.full_name, u.id`, class, term, subject)
	if err != nil {
		return nil, fmt.Errorf("the class's marks: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (SheetLearner, error) {
		var l SheetLearner
		return l, row.Scan(&l.Student, &l.Name, &l.Classwork, &l.Exam, &l.Whole, &l.Published)
	})
	if err != nil {
		return nil, fmt.Errorf("the class's marks: %w", err)
	}
	return out, nil
}

// sheet is GET sheet/?class=: the class's marks for the term under way, for its teacher and the school's leaders.
func (h *Handler) sheet(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(r.URL.Query().Get("class"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a class.")
		return
	}
	c, ok := h.runnableClass(w, r, v, id)
	if !ok {
		return
	}
	term, ok := h.term(w, r, c.Institution, filterFrom(r).Term)
	if !ok {
		return
	}
	out, err := h.store.Sheet(r.Context(), c, term)
	if err != nil {
		serverError(w, "marks sheet", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
