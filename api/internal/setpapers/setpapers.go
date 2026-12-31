// Package setpapers is a past paper a teacher sets for a class (migration 00445). It is an assignment that names a
// practice paper: open from one time until another, sat once in the exam simulator on the server's clock, and marked by
// Maple where it is multiple choice and by the teacher where the learner writes. Until it closes nobody it is set for
// sees its answers or its marking guide.
package setpapers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Format is what builder_config calls a set paper, as the activity form does.
const Format = "past_paper"

// closingGrace is how long after a paper closes its answers stay shut, while a sheet sent on the bell still arrives.
const closingGrace = "1 minute"

// GuideLine is one line of a written question's marking guide and the marks it carries.
type GuideLine struct {
	Says  string `json:"says"`
	Marks int    `json:"marks"`
}

// Assigned is a set paper as the learner it is set for has it.
type Assigned struct {
	ID       int64     `json:"id"`
	Title    string    `json:"title"`
	OpensAt  time.Time `json:"opens_at"`
	ClosesAt time.Time `json:"closes_at"`
	// Timed is the paper's own minutes, as in the exam; otherwise the learner has until it closes.
	Timed bool `json:"timed"`
	// Open is whether it can be started now.
	Open   bool `json:"open"`
	Closed bool `json:"-"`
	Sat    bool `json:"sat"`
}

// For is every assignment of the paper the learner has that has not closed, the first to open first.
func For(ctx context.Context, db dbgen.DBTX, learner, paper int64) ([]Assigned, error) {
	rows, err := db.Query(ctx, `
		SELECT a.id, a.title, a.opens_at, a.due_at, a.paper_timed, a.opens_at <= now() AND a.due_at > now(), a.due_at <= now(),
		       EXISTS (SELECT 1 FROM practice_attempts x WHERE x.assessment_id = a.id AND x.user_id = $1 AND x.completed)
		       OR EXISTS (SELECT 1 FROM assessments_submission s WHERE s.assessment_id = a.id AND s.student_id = $1 AND s.status <> 'in_progress')
		FROM assessments_assessment a
		WHERE a.practice_paper_id = $2 AND a.is_published AND a.due_at + $3::interval > now()
		  AND a.id IN (SELECT w.assessment_id FROM learner_work(ARRAY[$1::bigint]) w)
		ORDER BY a.opens_at, a.id`, learner, paper, closingGrace)
	if err != nil {
		return nil, fmt.Errorf("the assignments of the paper: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Assigned, error) {
		var a Assigned
		err := row.Scan(&a.ID, &a.Title, &a.OpensAt, &a.ClosesAt, &a.Timed, &a.Open, &a.Closed, &a.Sat)
		return a, err
	})
	if err != nil {
		return nil, fmt.Errorf("the assignments of the paper: %w", err)
	}
	return out, nil
}

// Given says whether a teacher ever set the paper for the learner, so it opens for them whatever else they are offered.
func Given(ctx context.Context, db dbgen.DBTX, learner, paper int64) (bool, error) {
	var given bool
	if err := db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM assessments_assessment a WHERE a.practice_paper_id = $2
		AND a.id IN (SELECT w.assessment_id FROM learner_work(ARRAY[$1::bigint]) w) AND learner_work_shown(a.id, ARRAY[$1::bigint]))`,
		learner, paper).Scan(&given); err != nil {
		return false, fmt.Errorf("whether the paper is set for them: %w", err)
	}
	return given, nil
}

// Paper is what a teacher sets: which paper, how it is taken and from when. The assignment's due time is when it closes.
type Paper struct {
	ID      int64      `json:"id"`
	Timed   bool       `json:"timed"`
	OpensAt *time.Time `json:"opens_at"`
	// Name, Minutes and Label are the paper's own, for the pages that show the assignment.
	Name    string `json:"name"`
	Minutes int    `json:"minutes"`
	Label   string `json:"label"`
}

var (
	ErrNoPaper      = errors.New("no such published paper with questions")
	ErrOtherClass   = errors.New("the paper is of another curriculum")
	ErrStarted      = errors.New("a learner has started the paper")
	ErrClosed       = errors.New("the paper has closed and its answers are open")
	ErrTooShort     = errors.New("the paper is open for less time than it takes")
	ErrTimes        = errors.New("the paper has no time to open or closes before it opens")
	ErrNotOnePaper  = errors.New("work can't become a paper, or a paper other work, once it is set")
	ErrNotPaperWork = errors.New("the work is not a past paper")
)

// ErrPaper is work that is a past paper, which is sat, marked and sent in its own way.
var ErrPaper = errors.New("the work is a past paper")

// Work is what the assignment takes from its paper: its marks, and the minutes it is sat for.
type Work struct{ Marks, Minutes int }

// IsPaper says whether the assignment is a set paper.
func IsPaper(ctx context.Context, db dbgen.DBTX, work int64) (bool, error) {
	var is bool
	if err := db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM assessments_assessment WHERE id = $1 AND practice_paper_id IS NOT NULL)`, work).Scan(&is); err != nil {
		return false, fmt.Errorf("whether the work is a paper: %w", err)
	}
	return is, nil
}

// Check says whether the paper can be set for the classes, and what the assignment takes from it.
func Check(ctx context.Context, tx pgx.Tx, paper int64, spaces, classes []int64) (Work, error) {
	var w Work
	var suits bool
	err := tx.QueryRow(ctx, `
		SELECT (SELECT sum(q.marks) FROM practice_questions q WHERE q.paper_id = p.id)::int, p.minutes, p.curriculum_neutral OR NOT EXISTS (
		    SELECT 1 FROM classes_class c JOIN curriculum_classlevel cl ON cl.id = c.class_level_id JOIN curriculum_educationlevel el ON el.id = cl.level_id
		    WHERE (c.id = ANY($3::bigint[]) OR c.id IN (SELECT s.class_id FROM teacher_class_spaces s WHERE s.id = ANY($2::bigint[])))
		      AND el.track_id IS DISTINCT FROM p.curriculum_id)
		FROM practice_papers p WHERE p.id = $1 AND p.published AND EXISTS (SELECT 1 FROM practice_questions q WHERE q.paper_id = p.id AND q.kind = 'choice')`,
		paper, append([]int64{}, spaces...), append([]int64{}, classes...)).Scan(&w.Marks, &w.Minutes, &suits)
	if errors.Is(err, pgx.ErrNoRows) {
		return w, ErrNoPaper
	}
	if err != nil {
		return w, fmt.Errorf("read the paper to set: %w", err)
	}
	if !suits {
		return w, ErrOtherClass
	}
	return w, nil
}

// Times says what is wrong with when a published paper is open; nil when nothing is.
func Times(opens, closes *time.Time, timed bool, minutes int) error {
	if opens == nil || closes == nil || !opens.Before(*closes) {
		return ErrTimes
	}
	if timed && closes.Sub(*opens) < time.Duration(minutes)*time.Minute {
		return ErrTooShort
	}
	return nil
}

// Name is a paper as a teacher and a learner read it: "UCE Mathematics 2025, Paper 1".
func Name(exam, subject string, year int, paper string) string {
	return fmt.Sprintf("%s %s %d, %s", exam, subject, year, paper)
}

// Of is the set paper of each of the assignments that has one.
func Of(ctx context.Context, db dbgen.DBTX, work []int64) (map[int64]*Paper, error) {
	rows, err := db.Query(ctx, `SELECT a.id, p.id, a.paper_timed, a.opens_at, p.exam, p.subject_name, p.year, p.paper, p.minutes, practice_paper_label(p.id)
		FROM assessments_assessment a JOIN practice_papers p ON p.id = a.practice_paper_id WHERE a.id = ANY($1)`, work)
	if err != nil {
		return nil, fmt.Errorf("the papers of the work: %w", err)
	}
	defer rows.Close()
	out := map[int64]*Paper{}
	for rows.Next() {
		var id int64
		var p Paper
		var exam, subject, paper string
		var year int
		if err := rows.Scan(&id, &p.ID, &p.Timed, &p.OpensAt, &exam, &subject, &year, &paper, &p.Minutes, &p.Label); err != nil {
			return nil, fmt.Errorf("the papers of the work: %w", err)
		}
		p.Name = Name(exam, subject, year, paper)
		out[id] = &p
	}
	return out, rows.Err()
}

// Keep writes the paper onto its new assignment.
func Keep(ctx context.Context, tx pgx.Tx, work int64, p *Paper) error {
	if p == nil {
		return nil
	}
	if _, err := tx.Exec(ctx, `UPDATE assessments_assessment SET practice_paper_id = $2, opens_at = $3, paper_timed = $4 WHERE id = $1`, work, p.ID, p.OpensAt, p.Timed); err != nil {
		return fmt.Errorf("keep the paper on the work: %w", err)
	}
	return nil
}

// Retime gives the learners sitting a set paper the time its new closing gives them.
func Retime(ctx context.Context, tx pgx.Tx, work int64) error {
	if _, err := tx.Exec(ctx, `UPDATE practice_attempts x SET ends_at = CASE WHEN a.paper_timed THEN least(x.created_at + make_interval(mins => p.minutes), a.due_at) ELSE a.due_at END
		FROM assessments_assessment a JOIN practice_papers p ON p.id = a.practice_paper_id
		WHERE a.id = $1 AND a.due_at IS NOT NULL AND x.assessment_id = a.id AND NOT x.completed AND NOT x.set_aside`, work); err != nil {
		return fmt.Errorf("move the clocks of those sitting it: %w", err)
	}
	return nil
}

// Release gives learners who hadn't handed a withdrawn paper in their sittings of it as practice of their own, so that
// setting it again starts them afresh.
func Release(ctx context.Context, tx pgx.Tx, work int64) error {
	if _, err := tx.Exec(ctx, `UPDATE practice_attempts x SET assessment_id = NULL WHERE x.assessment_id = $1
		AND NOT EXISTS (SELECT 1 FROM assessments_submission s WHERE s.assessment_id = $1 AND s.student_id = x.user_id)`, work); err != nil {
		return fmt.Errorf("release the sittings of the withdrawn paper: %w", err)
	}
	return nil
}

// Line is one line of a paper's result: the multiple-choice questions together, or one written question.
type Line struct {
	Label string
	Keys  []string
	Max   int
}

// Lines are the lines of the assignment's result, in the paper's order; none for other work.
func Lines(ctx context.Context, db dbgen.DBTX, work int64) ([]Line, error) {
	rows, err := db.Query(ctx, `SELECT q.n, q.kind, q.marks FROM practice_questions q JOIN assessments_assessment a ON a.practice_paper_id = q.paper_id WHERE a.id = $1 ORDER BY q.n`, work)
	if err != nil {
		return nil, fmt.Errorf("the lines of the paper's result: %w", err)
	}
	defer rows.Close()
	var out []Line
	choices := -1
	for rows.Next() {
		var n, marks int
		var kind string
		if err := rows.Scan(&n, &kind, &marks); err != nil {
			return nil, fmt.Errorf("the lines of the paper's result: %w", err)
		}
		if kind == kindWritten {
			out = append(out, Line{Label: fmt.Sprintf("Question %d", n), Keys: []string{questionKey(n)}, Max: marks})
			continue
		}
		if choices < 0 {
			choices = len(out)
			out = append(out, Line{Label: "Multiple choice"})
		}
		out[choices].Keys = append(out[choices].Keys, questionKey(n))
		out[choices].Max += marks
	}
	return out, rows.Err()
}

// MayChange refuses a change to a set paper that would be unfair to those who have it: another paper, another way to
// take it or another start once somebody has begun, and any new time once it has closed and its answers are open.
func MayChange(ctx context.Context, tx pgx.Tx, work int64, now *Paper, closes *time.Time) error {
	var was Paper
	var id *int64
	var published, started, over bool
	var due *time.Time
	if err := tx.QueryRow(ctx, `SELECT a.practice_paper_id, a.paper_timed, a.opens_at, a.due_at, a.is_published, COALESCE(a.is_published AND a.due_at <= now(), false),
		  EXISTS (SELECT 1 FROM practice_attempts x WHERE x.assessment_id = a.id) FROM assessments_assessment a WHERE a.id = $1`, work).
		Scan(&id, &was.Timed, &was.OpensAt, &due, &published, &over, &started); err != nil {
		return fmt.Errorf("read the set paper: %w", err)
	}
	if (id == nil) != (now == nil) {
		if published {
			return ErrNotOnePaper
		}
		return nil
	}
	if now == nil {
		return nil
	}
	if started && (*id != now.ID || was.Timed != now.Timed || !sameTime(was.OpensAt, now.OpensAt)) {
		return ErrStarted
	}
	if over && (*id != now.ID || !sameTime(due, closes) || !sameTime(was.OpensAt, now.OpensAt)) {
		return ErrClosed
	}
	return nil
}

// sameTime compares to the second, which is all a page sends back.
func sameTime(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Truncate(time.Second).Equal(b.Truncate(time.Second))
}

// Guide reads a stored marking guide.
func Guide(raw []byte) ([]GuideLine, error) {
	out := []GuideLine{}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("the marking guide is not valid: %w", err)
	}
	return out, nil
}
