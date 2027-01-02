package peerreview

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/workrubric"
)

// What the teacher decided about a review.
const (
	Shared = "shared"
	Held   = "held"
)

const (
	tellEvery = time.Minute
	tellBatch = 50
)

// Given is a review as the teacher reads it.
type Given struct {
	ID        int64     `json:"id"`
	Reviewer  string    `json:"reviewer"`
	Strengths string    `json:"strengths"`
	Improve   string    `json:"improve"`
	Criteria  []Said    `json:"criteria"`
	GivenAt   time.Time `json:"given_at"`
	// Decision is "shared", "held", or "" while it waits for the mark to take it to the classmate.
	Decision string `json:"decision"`
	// Reached is whether the classmate can read it now.
	Reached bool `json:"reached"`
}

// Said is what a reviewer answered on one criterion: yes, partly or not_yet.
type Said struct {
	Name   string `json:"name"`
	Answer string `json:"answer"`
}

// Received is a review as the classmate it is about reads it. It doesn't say who wrote it.
type Received struct {
	Strengths string `json:"strengths"`
	Improve   string `json:"improve"`
	Criteria  []Said `json:"criteria"`
}

// Asked says whether the work has reviewing at all.
func Asked(ctx context.Context, q db, assessment int64) (bool, error) {
	var asked bool
	if err := q.QueryRow(ctx, `SELECT peer_review AND due_at IS NOT NULL AND withdrawn_at IS NULL FROM assessments_assessment WHERE id = $1`, assessment).Scan(&asked); err != nil {
		return false, fmt.Errorf("whether the work is reviewed: %w", err)
	}
	return asked, nil
}

// OfWork is every review given on a piece of set work, by the submission it is about, and how many each learner gave.
func OfWork(ctx context.Context, q db, assessment int64) (map[int64][]Given, map[int64]int, error) {
	lines, err := workrubric.Of(ctx, q, assessment)
	if err != nil {
		return nil, nil, err
	}
	// A review given before the mark goes with it; one that came after waits for the teacher.
	rows, err := q.Query(ctx, `SELECT p.submission_id, p.reviewer_id, p.id, COALESCE(NULLIF(u.full_name, ''), 'A learner'), p.strengths, p.improve, p.criteria, p.given_at, COALESCE(p.decision, ''),
		       COALESCE(g.id IS NOT NULL AND (p.decision = 'shared' OR p.decision IS NULL AND p.given_at <= g.graded_at), false)
		FROM peer_reviews p JOIN assessments_submission s ON s.id = p.submission_id JOIN accounts_user u ON u.id = p.reviewer_id
		LEFT JOIN grading_graderecord g ON g.submission_id = s.id
		WHERE s.assessment_id = $1 AND p.given_at IS NOT NULL ORDER BY p.given_at, p.id`, assessment)
	if err != nil {
		return nil, nil, fmt.Errorf("the reviews given: %w", err)
	}
	of, by := map[int64][]Given{}, map[int64]int{}
	var submission, reviewer int64
	var g Given
	var said map[string]string
	if _, err := pgx.ForEachRow(rows, []any{&submission, &reviewer, &g.ID, &g.Reviewer, &g.Strengths, &g.Improve, &said, &g.GivenAt, &g.Decision, &g.Reached}, func() error {
		g.Criteria = []Said{}
		for _, l := range lines {
			if a := said[l.Key]; a != "" {
				g.Criteria = append(g.Criteria, Said{Name: l.Name, Answer: a})
			}
		}
		of[submission], by[reviewer], said = append(of[submission], g), by[reviewer]+1, nil
		return nil
	}); err != nil {
		return nil, nil, fmt.Errorf("read the reviews given: %w", err)
	}
	return of, by, nil
}

// For is what classmates said about one marked piece of work, for the learner who did it.
func For(ctx context.Context, q db, assessment, submission int64) ([]Received, error) {
	of, _, err := OfWork(ctx, q, assessment)
	if err != nil {
		return nil, err
	}
	out := []Received{}
	for _, g := range of[submission] {
		if g.Reached {
			out = append(out, Received{Strengths: g.Strengths, Improve: g.Improve, Criteria: g.Criteria})
		}
	}
	return out, nil
}

// Run tells learners as reviewing opens, until ctx ends.
func Run(ctx context.Context, pool *pgxpool.Pool) {
	tick := time.NewTicker(tellEvery)
	defer tick.Stop()
	for {
		if err := TellOpened(ctx, pool); err != nil && !errors.Is(err, context.Canceled) {
			slog.Error("tell learners that reviewing opened", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

// TellOpened tells everyone who handed work in that classmates' work is there to read, once its due time has passed.
// Each piece of work tells its learners once.
func TellOpened(ctx context.Context, pool *pgxpool.Pool) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `WITH opened AS (
			UPDATE assessments_assessment SET peer_review_told_at = now()
			WHERE id IN (SELECT id FROM assessments_assessment WHERE peer_review AND peer_review_told_at IS NULL AND is_published AND withdrawn_at IS NULL AND due_at <= now()
			             ORDER BY due_at LIMIT $1 FOR UPDATE SKIP LOCKED)
			RETURNING id, title)
			SELECT o.id, o.title, s.student_id FROM opened o JOIN assessments_submission s ON s.assessment_id = o.id AND s.status IN ('submitted', 'graded')
			WHERE EXISTS (SELECT 1 FROM assessments_submission x WHERE x.assessment_id = o.id AND x.student_id <> s.student_id AND x.status IN ('submitted', 'graded')
			              AND btrim(concat(x.answers_data ->> 'solution', x.answers_data ->> 'final_answer', x.answers_data ->> 'code', x.answers_data ->> 'text')) <> '')`, tellBatch)
		if err != nil {
			return fmt.Errorf("the reviewing that opened: %w", err)
		}
		type note struct {
			work    int64
			title   string
			learner int64
		}
		notes, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (note, error) {
			var n note
			err := row.Scan(&n.work, &n.title, &n.learner)
			return n, err
		})
		if err != nil {
			return fmt.Errorf("read the reviewing that opened: %w", err)
		}
		q := dbgen.New(tx)
		for _, n := range notes {
			if err := inbox.Notify(ctx, q, n.learner, inbox.Note{Kind: "assignment", Title: "Review a classmate’s work: " + n.title,
				Body: "Read it and say what works well and what to improve. Nobody’s name is shown.", Link: fmt.Sprintf("/learn/assignments/%d/review", n.work)}); err != nil {
				return fmt.Errorf("tell a learner that reviewing opened: %w", err)
			}
		}
		return nil
	})
}
