package schoolacademics

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Closing is what stands before a term is closed: its cards, its marks, the work still to mark and its registers.
type Closing struct {
	TermID int64  `json:"term_id"`
	Name   string `json:"name"`
	// Blocked is why the term can't be closed yet, "" when it can.
	Blocked string `json:"blocked"`
	Cards   Tally  `json:"cards"`
	// NotApproved are the classes whose marks nobody has given the last approval.
	NotApproved []string  `json:"not_approved"`
	Unmarked    int       `json:"unmarked"`
	Registers   Tally     `json:"registers"`
	Next        *NextTerm `json:"next"`
}

// Tally is how many are done, out of how many.
type Tally struct {
	Done int `json:"done"`
	Of   int `json:"of"`
}

// NextTerm is the term that runs once this one is closed.
type NextTerm struct {
	Name      string `json:"name"`
	StartDate string `json:"start_date"`
}

func (h *Handler) closingPage(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	t, err := findTerm(r.Context(), h.pool, school, positive(chi.URLParam(r, "id")), "")
	if err != nil {
		fail(w, r, err)
		return
	}
	out, err := h.closing(r.Context(), h.pool, school, t)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// closeTerm closes a term that is over and its marks approved, and starts the next one. There is no way back, so it is
// refused while anything it would strand is still open.
func (h *Handler) closeTerm(r *http.Request, tx pgx.Tx, school, user int64) (int64, error) {
	ctx := r.Context()
	t, err := findTerm(ctx, tx, school, positive(chi.URLParam(r, "id")), " FOR UPDATE")
	if err != nil {
		return 0, err
	}
	c, err := h.closing(ctx, tx, school, t)
	if err != nil {
		return 0, err
	}
	if c.Blocked != "" {
		return 0, refusal{http.StatusConflict, "not_ready", c.Blocked}
	}
	if _, err := tx.Exec(ctx, `UPDATE scheduling_academicterm SET closed_at = now(), closed_by = $2 WHERE id = $1`, t.id, user); err != nil {
		return 0, fmt.Errorf("close the term: %w", err)
	}
	next, err := nextTerm(ctx, tx, school, t)
	if err != nil || next == nil || !t.running {
		return t.id, err
	}
	return t.id, makeCurrent(ctx, tx, school, *next)
}

// findTerm is one of the school's terms, with how it is locked.
func findTerm(ctx context.Context, db dbgen.DBTX, school, id int64, lock string) (termRow, error) {
	t := termRow{id: id}
	err := db.QueryRow(ctx, `SELECT name, start_date, end_date, COALESCE(academic_year_id, 0), is_active, closed_at IS NOT NULL
		FROM scheduling_academicterm WHERE id = $1 AND institution_id = $2`+lock, id, school).Scan(&t.name, &t.start, &t.end, &t.year, &t.running, &t.closed)
	if errors.Is(err, pgx.ErrNoRows) {
		return t, errNotFound
	}
	if err != nil {
		return t, fmt.Errorf("term: %w", err)
	}
	return t, nil
}

// nextTerm is the first of the school's terms after t that belongs to a year and isn't closed; nil when there is none.
func nextTerm(ctx context.Context, db dbgen.DBTX, school int64, t termRow) (*termRow, error) {
	var n termRow
	err := db.QueryRow(ctx, `SELECT id, name, start_date, end_date, academic_year_id FROM scheduling_academicterm
		WHERE institution_id = $1 AND start_date > $2 AND closed_at IS NULL AND academic_year_id IS NOT NULL ORDER BY start_date, id LIMIT 1`, school, t.start).
		Scan(&n.id, &n.name, &n.start, &n.end, &n.year)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the next term: %w", err)
	}
	return &n, nil
}

func (h *Handler) closing(ctx context.Context, db dbgen.DBTX, school int64, t termRow) (Closing, error) {
	c := Closing{TermID: t.id, Name: t.name, NotApproved: []string{}}
	today := dayOf(h.now())
	next, err := nextTerm(ctx, db, school, t)
	if err != nil {
		return c, err
	}
	if next != nil {
		c.Next = &NextTerm{Name: next.name, StartDate: next.start.Format(time.DateOnly)}
	}
	if err := termFigures(ctx, db, school, t, today, &c); err != nil {
		return c, err
	}
	switch {
	case t.closed:
		c.Blocked = t.name + " is already closed."
	case today.Before(t.end):
		c.Blocked = fmt.Sprintf("%s ends on %s and can be closed from that day. If it ended early, change its last day first.", t.name, t.end.Format("2 January 2006"))
	case len(c.NotApproved) > 0:
		c.Blocked = fmt.Sprintf("Approve the marks of %s on Report Cards first. Once the term is closed they can't be completed.", listed(c.NotApproved))
	}
	return c, nil
}

// listed is "S1", "S1 and S2" or "S1, S2 and S3".
func listed(names []string) string {
	if len(names) < 2 {
		return strings.Join(names, "")
	}
	return strings.Join(names[:len(names)-1], ", ") + " and " + names[len(names)-1]
}

// termFigures counts what a school looks at before it closes a term. A learner has a card once a mark is in for them,
// and a class's marks are waiting while any of its marked learners has no published card and the head teacher's
// approval isn't given. A learner in a stream is approved there, whichever subject's class their mark is kept in. Work belongs to the term it was set for, else the one it was handed in during. A register day
// is a weekday of the term outside its breaks.
func termFigures(ctx context.Context, db dbgen.DBTX, school int64, t termRow, today time.Time, c *Closing) error {
	err := db.QueryRow(ctx, `
		WITH marked AS (
		  SELECT DISTINCT g.student_id, COALESCE(st.id, c.id) AS class, COALESCE(st.title, c.title) AS title,
		    EXISTS (SELECT 1 FROM grading_reportcard r WHERE r.student_id = g.student_id AND r.term_id = $2 AND r.is_published) AS out
		  FROM grading_subjectgrade g JOIN classes_class c ON c.id = g.assigned_class_id
		  LEFT JOIN LATERAL (SELECT k.id, k.title FROM classes_classenrollment e JOIN classes_class k ON k.id = e.enrolled_class_id
		    WHERE e.student_id = g.student_id AND e.status = 'active' AND k.is_stream AND k.institution_id = c.institution_id
		      AND k.class_level_id = c.class_level_id ORDER BY k.id LIMIT 1) st ON c.institution_subject_id IS NOT NULL
		  WHERE g.term_id = $2 AND c.institution_id = $1),
		days AS (
		  SELECT d::date AS day FROM generate_series($3::date, LEAST($4::date, $5::date), interval '1 day') d
		  WHERE extract(isodow FROM d) < 6
		    AND NOT EXISTS (SELECT 1 FROM school_term_breaks b WHERE b.term_id = $2 AND d::date BETWEEN b.start_date AND b.end_date))
		SELECT
		  (SELECT count(DISTINCT student_id) FROM marked WHERE out),
		  (SELECT count(DISTINCT student_id) FROM marked),
		  COALESCE((SELECT array_agg(title ORDER BY title) FROM (SELECT DISTINCT class, title FROM marked WHERE NOT out
		    AND NOT EXISTS (SELECT 1 FROM school_report_signoffs s WHERE s.class_id = class AND s.term_id = $2 AND s.step = 'head_teacher' AND s.reopened_at IS NULL)) w), '{}'),
		  (SELECT count(*) FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id
		    WHERE s.status = 'submitted' AND NOT EXISTS (SELECT 1 FROM grading_graderecord g WHERE g.submission_id = s.id)
		      AND CASE WHEN a.term_id IS NOT NULL THEN a.term_id = $2
		          ELSE (s.submitted_at AT TIME ZONE 'Africa/Kampala')::date BETWEEN $3 AND $4
		            AND EXISTS (SELECT 1 FROM assessment_classes ac LEFT JOIN teacher_class_spaces sp ON sp.id = ac.space_id
		              JOIN classes_class k ON k.id = COALESCE(ac.class_id, sp.class_id) WHERE ac.assessment_id = a.id AND k.institution_id = $1) END)
		  + (SELECT count(*) FROM activity_attempts at JOIN learning_activities l ON l.id = at.activity_id
		    WHERE at.status = 'submitted' AND l.institution_id = $1
		      AND CASE WHEN l.term_id IS NOT NULL THEN l.term_id = $2 ELSE (at.submitted_at AT TIME ZONE 'Africa/Kampala')::date BETWEEN $3 AND $4 END),
		  (SELECT count(*) FROM days WHERE EXISTS (SELECT 1 FROM attendance_dailyregister r WHERE r.institution_id = $1 AND r.record_date = days.day)),
		  (SELECT count(*) FROM days)`, school, t.id, t.start, t.end, today).
		Scan(&c.Cards.Done, &c.Cards.Of, &c.NotApproved, &c.Unmarked, &c.Registers.Done, &c.Registers.Of)
	if err != nil {
		return fmt.Errorf("the term's figures: %w", err)
	}
	return nil
}
