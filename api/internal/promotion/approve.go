package promotion

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

// approvers give the school's decision.
var approvers = []string{"headteacher", "deputy"}

// Refusal is a request turned down, for a caller outside the package to answer with.
type Refusal = refusal

// Answer is the status, code and words of a refusal.
func (e refusal) Answer() (int, string, string) { return e.status, e.code, e.msg }

var (
	errNotApprover = refusal{http.StatusForbidden, "permission_denied", "The head teacher or deputy approves who moves to the next class."}
	errNotAgreed   = refusal{http.StatusConflict, "not_agreed", "The class teacher recommends and the Director of Studies agrees before a learner is decided."}
	errThird       = refusal{http.StatusConflict, "same_person", "Someone other than whoever recommended or agreed gives the approval."}
)

// Goes is what a decision does with the learner.
type Goes string

// A learner moves up, stays in their class for the year, or is still to be decided.
const (
	Up    Goes = "up"
	Stays Goes = "stay"
	Waits Goes = "wait"
)

// kept are the decisions that leave the learner no work of the year's to do.
var kept = []string{string(Promote), string(Enrichment), string(Support), string(Repeat)}

// Goes is where the decision takes a learner; false for one that isn't a decision.
func (r Recommendation) Goes() (Goes, bool) {
	switch r {
	case Promote, Enrichment, Support, Conditional:
		return Up, true
	case Repeat:
		return Stays, true
	case Remedial, AcademicReview, Insufficient:
		return Waits, true
	}
	return "", false
}

// ClassReview is how far a class's review has gone.
type ClassReview struct {
	ClassID  int64      `json:"class_id"`
	Class    string     `json:"class"`
	Status   string     `json:"status"`
	SentBy   string     `json:"sent_by"`
	SentAt   *time.Time `json:"sent_at"`
	AgreedBy string     `json:"agreed_by"`
	AgreedAt *time.Time `json:"agreed_at"`

	// TeacherID is the class teacher, whose review it is.
	TeacherID int64 `json:"teacher_id"`

	LevelID int64 `json:"-"`
}

// Said is what people have said about a learner, for the Headteacher to read.
type Said struct {
	Suggested   string  `json:"suggested"`
	Recommended string  `json:"recommended"`
	Reason      string  `json:"reason"`
	Decided     string  `json:"decided"`
	Condition   string  `json:"condition"`
	DueOn       *string `json:"due_on"`
}

// Reviews are the year's reviews of the school's classes, one for each class whether or not it has begun.
func Reviews(ctx context.Context, db dbgen.DBTX, school, year int64) ([]ClassReview, error) {
	rows, err := db.Query(ctx, `SELECT c.id, c.title, c.class_level_id, c.teacher_id, COALESCE(r.status, 'draft'), COALESCE(s.full_name, ''), r.sent_at, COALESCE(a.full_name, ''), r.agreed_at
		FROM classes_class c LEFT JOIN promotion_reviews r ON r.class_id = c.id AND r.year_id = $2
		LEFT JOIN accounts_user s ON s.id = r.sent_by LEFT JOIN accounts_user a ON a.id = r.agreed_by
		WHERE c.institution_id = $1 AND c.is_stream ORDER BY c.title, c.id`, school, year)
	if err != nil {
		return nil, fmt.Errorf("the year's reviews: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (ClassReview, error) {
		var c ClassReview
		return c, row.Scan(&c.ClassID, &c.Class, &c.LevelID, &c.TeacherID, &c.Status, &c.SentBy, &c.SentAt, &c.AgreedBy, &c.AgreedAt)
	})
	if err != nil {
		return nil, fmt.Errorf("the year's reviews: %w", err)
	}
	return out, nil
}

// SaidOf is what was said about each learner of the school in the year, once their class's review was sent.
func SaidOf(ctx context.Context, db dbgen.DBTX, school, year int64) (map[int64]Said, error) {
	closed, err := tooLate(ctx, db, school, year)
	if err != nil {
		return nil, err
	}
	rows, err := db.Query(ctx, `SELECT d.learner_id, d.suggested, COALESCE(d.recommended, ''), d.reason, COALESCE(d.decided, ''), d.condition, to_char(d.due_on, 'YYYY-MM-DD'), d.evidence
		FROM promotion_decisions d JOIN promotion_reviews r ON r.id = d.review_id
		WHERE r.school_id = $1 AND r.year_id = $2 AND r.status IN ('sent', 'agreed', 'approved')`, school, year)
	if err != nil {
		return nil, fmt.Errorf("what was recommended: %w", err)
	}
	defer rows.Close()
	out := map[int64]Said{}
	for rows.Next() {
		var learner int64
		var s Said
		var was []byte
		if err := rows.Scan(&learner, &s.Suggested, &s.Recommended, &s.Reason, &s.Decided, &s.Condition, &s.DueOn, &was); err != nil {
			return nil, fmt.Errorf("what was recommended: %w", err)
		}
		if s.Recommended == string(Conditional) && s.Decided == "" {
			var e Evidence
			if err := json.Unmarshal(was, &e); err != nil {
				return nil, fmt.Errorf("the figures recommended on: %w", err)
			}
			s.Condition = e.unfinished(closed[learner])
		}
		out[learner] = s
	}
	return out, rows.Err()
}

// tooLate counts each learner's work of the year that was not handed in and takes nothing late.
func tooLate(ctx context.Context, db dbgen.DBTX, school, year int64) (map[int64]int, error) {
	rows, err := db.Query(ctx, `SELECT e.student_id, count(DISTINCT a.id)::int
		FROM school_academic_years y JOIN classes_class c ON c.institution_id = y.institution_id
		JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active'
		JOIN assessment_classes ac ON ac.class_id = c.id JOIN assessments_assessment a ON a.id = ac.assessment_id
		WHERE y.id = $2 AND y.institution_id = $1 AND a.is_published AND a.withdrawn_at IS NULL AND a.due_at >= y.start_date AND a.due_at >= e.enrolled_at AND a.due_at < now()
		  AND (a.practice_paper_id IS NOT NULL OR a.builder_config ->> 'allow_late' = 'false')
		  AND NOT EXISTS (SELECT 1 FROM assessments_submission b WHERE b.assessment_id = a.id AND b.student_id = e.student_id AND b.submitted_at IS NOT NULL)
		GROUP BY e.student_id`, school, year)
	if err != nil {
		return nil, fmt.Errorf("work too late to hand in: %w", err)
	}
	defer rows.Close()
	out := map[int64]int{}
	for rows.Next() {
		var learner int64
		var n int
		if err := rows.Scan(&learner, &n); err != nil {
			return nil, fmt.Errorf("work too late to hand in: %w", err)
		}
		out[learner] = n
	}
	return out, rows.Err()
}

// unfinished is the work still to do, as the condition a promotion starts with; the Headteacher writes the one that
// stands. Work that can't be handed in any more is left out, as nobody could meet it. Empty where nothing is left.
func (e Evidence) unfinished(tooLate int) string {
	projects, assessments := e.Projects.Of-e.Projects.Met, e.Assessments.Of-e.Assessments.Met-tooLate
	switch {
	case projects > 0 && assessments > 0:
		return fmt.Sprintf("Finish the %s and %s still to do.", count(projects, "project"), count(assessments, "assessment"))
	case projects > 0:
		return fmt.Sprintf("Finish the %s still to do.", count(projects, "project"))
	case assessments > 0:
		return fmt.Sprintf("Finish the %s still to do.", count(assessments, "assessment"))
	}
	return ""
}

func count(n int, what string) string {
	if n == 1 {
		return what
	}
	return fmt.Sprintf("%d %ss", n, what)
}

// Approval is the Headteacher's decision about one learner of a class.
type Approval struct {
	School, Year, Class, Learner, By int64
	Decision                         Recommendation
	Condition                        string
	DueOn                            string
}

// Approve keeps the decision, once the class's review was agreed by two other people.
func Approve(ctx context.Context, tx pgx.Tx, a Approval) error {
	p, err := who(ctx, tx, a.School, a.By)
	if err != nil {
		return err
	}
	if !p.is(approvers) {
		return errNotApprover
	}
	a.Condition = strings.TrimSpace(a.Condition)
	if err := a.checked(); err != nil {
		return err
	}
	var review, sentBy, agreedBy int64
	var status, before string
	err = tx.QueryRow(ctx, `SELECT r.id, r.status, COALESCE(r.sent_by, 0), COALESCE(r.agreed_by, 0), COALESCE(d.decided, d.recommended, '')
		FROM promotion_reviews r JOIN promotion_decisions d ON d.review_id = r.id AND d.learner_id = $3
		WHERE r.class_id = $1 AND r.year_id = $2 FOR UPDATE OF r`, a.Class, a.Year, a.Learner).Scan(&review, &status, &sentBy, &agreedBy, &before)
	switch {
	case errors.Is(err, pgx.ErrNoRows) || (err == nil && status != agreed):
		return errNotAgreed
	case err != nil:
		return fmt.Errorf("the class's review: %w", err)
	case a.By == sentBy || a.By == agreedBy:
		return errThird
	}
	if err := keepWork(ctx, tx, a, review); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE promotion_decisions SET decided = $3, condition = $4, due_on = NULLIF($5, '')::date, updated_at = now() WHERE review_id = $1 AND learner_id = $2`,
		review, a.Learner, a.Decision, a.Condition, a.DueOn); err != nil {
		return fmt.Errorf("keep the decision: %w", err)
	}
	return record(ctx, tx, event{review: review, learner: a.Learner, actor: a.By, step: "decided", before: before, after: string(a.Decision), note: a.Condition})
}

// keepWork keeps the learner's projects and assessments as they stand on the day of the decision.
func keepWork(ctx context.Context, tx pgx.Tx, a Approval, review int64) error {
	r, err := header(ctx, tx, a.School, a.Class)
	if err != nil {
		return err
	}
	if r.yearID != a.Year {
		return nil // a later year has begun, and what was recommended on is the nearest there is
	}
	read, err := Read(ctx, tx, Scope{School: a.School, Year: a.Year, From: r.from, To: r.to, Learners: []int64{a.Learner}})
	if err != nil {
		return err
	}
	now, err := json.Marshal(map[string]Count{"projects": read[a.Learner].Projects, "assessments": read[a.Learner].Assessments})
	if err != nil {
		return fmt.Errorf("the work decided on: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE promotion_decisions SET evidence = evidence || $3::jsonb WHERE review_id = $1 AND learner_id = $2`, review, a.Learner, string(now)); err != nil {
		return fmt.Errorf("the work decided on: %w", err)
	}
	return nil
}

func (a Approval) checked() error {
	if !slices.Contains([]Recommendation{Conditional, Remedial}, a.Decision) {
		if a.Condition != "" || a.DueOn != "" {
			return invalid("Only a conditional promotion or a remedial assessment says what must be met.")
		}
		return nil
	}
	due, err := time.Parse(time.DateOnly, a.DueOn)
	if a.Condition == "" || len([]rune(a.Condition)) > maxWords || err != nil {
		return invalid("Say what the learner must meet, and the day it is due.")
	}
	if due.Format(time.DateOnly) < schoolday.Now().Format(time.DateOnly) {
		return invalid("Choose a day that is still to come.")
	}
	return nil
}

// Close ends the review of each class with nobody of it left to decide.
func Close(ctx context.Context, tx pgx.Tx, year, by int64, open []int64) error {
	rows, err := tx.Query(ctx, `UPDATE promotion_reviews r SET status = 'approved', approved_by = $2, approved_at = now() WHERE r.year_id = $1 AND r.status = 'agreed'
		AND NOT (r.class_id = ANY($3)) RETURNING r.id`, year, by, open)
	if err != nil {
		return fmt.Errorf("close the reviews: %w", err)
	}
	closed, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("close the reviews: %w", err)
	}
	for _, id := range closed {
		if err := record(ctx, tx, event{review: id, actor: by, step: approved, before: agreed, after: approved}); err != nil {
			return err
		}
	}
	return nil
}
