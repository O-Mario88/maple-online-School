package assignmentwork

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// bellGrace is how long after time is up work sent on the bell may still arrive.
	bellGrace = 30 * time.Second
	// closingEvery is how often work whose time has run out is handed in, and closingBatch how much at a time.
	closingEvery = time.Minute
	closingBatch = 500
)

var (
	errNotStarted = refusal{status: http.StatusConflict, code: "not_started", detail: "This work is timed. Press Start to open it."}
	errTimeUp     = refusal{status: http.StatusConflict, code: "time_up", detail: "Your time for this assignment has run out."}
	errNotTimed   = refusal{status: http.StatusConflict, code: "not_timed", detail: "This assignment has no time limit. Just begin."}
)

// Timed is the time a learner has for the work, and where they are in it. Before they start, Minutes is cut to what is
// left until the work closes. SecondsLeft is null until they start.
type Timed struct {
	Minutes     int        `json:"minutes"`
	StartedAt   *time.Time `json:"started_at"`
	EndsAt      *time.Time `json:"ends_at"`
	SecondsLeft *int       `json:"seconds_left"`
}

// over says whether the learner's time has run out, with the moment allowed for what was sent on the bell.
func (t *Timed) over(now time.Time) bool {
	return t != nil && t.EndsAt != nil && now.After(t.EndsAt.Add(bellGrace))
}

// rung says whether the time itself has passed: from here an unfinished piece goes in as it is.
func (t *Timed) rung(now time.Time) bool {
	return t != nil && t.EndsAt != nil && !now.Before(*t.EndsAt)
}

// timedOf is where a learner is in a limit of so many minutes; nil for work with none.
func timedOf(minutes *int, started, ends *time.Time, now time.Time) *Timed {
	if minutes == nil {
		return nil
	}
	t := &Timed{Minutes: *minutes, StartedAt: started, EndsAt: ends}
	if ends != nil {
		left := max(0, int(ends.Sub(now).Seconds()))
		t.SecondsLeft = &left
	}
	return t
}

// before cuts the minutes offered to a learner who hasn't started to those left until the work closes.
func (t *Timed) before(closes time.Time, now time.Time) *Timed {
	if t == nil || t.StartedAt != nil || !closes.After(now) {
		return t
	}
	cut := *t
	cut.Minutes = min(t.Minutes, max(1, int(math.Ceil(closes.Sub(now).Minutes()))))
	return &cut
}

// shut says whether the work waits for the learner to start it. Work handed in, or returned to them, is open.
func (b brief) shut() bool {
	return b.work.Timed != nil && b.work.Timed.StartedAt == nil && b.work.Returned == nil && (b.work.Status == statusDue || b.work.Status == statusDraft)
}

// outOfTime is why timed work can't be changed now; nil when it can. Work returned for changes has its own day to be
// handed in by instead.
func (b brief) outOfTime(now time.Time) error {
	switch {
	case b.work.Timed == nil || b.work.Returned != nil:
		return nil
	case b.work.Timed.StartedAt == nil:
		return errNotStarted
	case b.work.Timed.over(now):
		return errTimeUp
	}
	return nil
}

// hidden is the work without anything that says what the task is, for a learner who hasn't started it.
func (w Work) hidden() Work {
	w.Scenario, w.Diagram, w.Graph, w.Code, w.CodeFilename, w.ExpectedOutput, w.ExpectedOutputHint = "", "", "", "", "", "", ""
	w.Steps, w.Resources = []Step{}, []Resource{}
	return w
}

// start opens timed work and sets its clock going. Pressed twice, or on two devices, the first press counts.
func (h *Handler) start(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	ctx, ref := r.Context(), chi.URLParam(r, "ref")
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		id, err := Find(ctx, tx, user.ID, ref)
		if err != nil {
			return err
		}
		b, err := load(ctx, tx, id, true)
		if err != nil {
			return err
		}
		return b.begin(ctx, tx)
	})
	if err != nil {
		fail(w, "start the work", err)
		return
	}
	h.getWork(w, r)
}

func (b brief) begin(ctx context.Context, tx pgx.Tx) error {
	if b.work.Timed == nil || b.assessment == nil {
		return errNotTimed
	}
	if b.work.Timed.StartedAt != nil {
		return nil
	}
	if err := b.ended(); err != nil {
		return err
	}
	if b.work.Closed {
		return errClosed
	}
	// Where nothing is taken late, the due time ends the sitting too.
	_, err := tx.Exec(ctx, `INSERT INTO work_sittings (assessment_id, student_id, started_at, ends_at)
		SELECT a.id, $2, now(), CASE WHEN $3 THEN now() + make_interval(mins => a.time_limit_minutes)
		                             ELSE least(now() + make_interval(mins => a.time_limit_minutes), a.due_at) END
		FROM assessments_assessment a WHERE a.id = $1
		ON CONFLICT (assessment_id, student_id) DO NOTHING`, *b.assessment, b.learner, b.allowLate)
	if err != nil {
		return fmt.Errorf("start the clock: %w", err)
	}
	return nil
}

// RunTimedWork hands in timed work as its time runs out, until ctx ends.
func RunTimedWork(ctx context.Context, pool *pgxpool.Pool) {
	tick := time.NewTicker(closingEvery)
	defer tick.Stop()
	for {
		if _, err := CloseTimedWork(ctx, pool); err != nil && !errors.Is(err, context.Canceled) {
			slog.Error("hand in the work whose time has run out", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

// CloseTimedWork hands in what each learner had kept when their time ran out, for those who never pressed Submit. One
// that can't be handed in is reported and doesn't hold up the others.
func CloseTimedWork(ctx context.Context, pool *pgxpool.Pool) (int, error) {
	rows, err := pool.Query(ctx, `SELECT b.id FROM work_sittings t
		JOIN LATERAL (SELECT id FROM learner_assignment_briefs x WHERE x.assessment_id = t.assessment_id AND x.learner_user_id = t.student_id
		              ORDER BY COALESCE(x.ref_key = x.assessment_id::text, false), x.updated_at DESC, x.id LIMIT 1) b ON true
		WHERE t.closed_at IS NULL AND t.ends_at + $1::interval < now() ORDER BY t.ends_at LIMIT $2`, bellGrace, closingBatch)
	if err != nil {
		return 0, fmt.Errorf("find the work whose time has run out: %w", err)
	}
	late, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return 0, fmt.Errorf("find the work whose time has run out: %w", err)
	}
	h, done := &Handler{pool: pool}, 0
	var problems []error
	for _, id := range late {
		if err := h.closeOver(ctx, id); err != nil {
			problems = append(problems, fmt.Errorf("copy %d: %w", id, err))
			continue
		}
		done++
	}
	return done, errors.Join(problems...)
}

// closeOver deals with one learner's sitting once its time has run out: what they kept goes in as it is, at the time
// the clock stopped, even without the viva they never recorded. Where they kept nothing, nothing goes in.
func (h *Handler) closeOver(ctx context.Context, id int64) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		b, err := load(ctx, tx, id, true)
		if err != nil {
			return err
		}
		if b.assessment == nil || !b.work.Timed.over(time.Now()) {
			return nil
		}
		tag, err := tx.Exec(ctx, `UPDATE work_sittings SET closed_at = now() WHERE assessment_id = $1 AND student_id = $2 AND closed_at IS NULL`, *b.assessment, b.learner)
		if err != nil {
			return fmt.Errorf("close the sitting: %w", err)
		}
		waiting := b.work.Status == statusDue || b.work.Status == statusDraft
		if tag.RowsAffected() == 0 || !waiting || b.work.Returned != nil || b.withdrawn {
			return nil
		}
		c, err := h.current(ctx, tx, b)
		if err != nil {
			return err
		}
		if c.empty(b.spoken) {
			return nil
		}
		content, ids, err := c.handedIn()
		if err != nil {
			return err
		}
		return record(ctx, tx, b, content, ids, b.work.Timed.EndsAt)
	})
}
