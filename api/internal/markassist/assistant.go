package markassist

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	answerWithin = 2 * time.Minute
	// An answer still awaited after this was lost with the server that asked for it.
	lostAfter = 5 * time.Minute
	maxTries  = 3
	atOnce    = 4
)

// Where a suggestion stands.
const (
	Pending = "pending"
	Ready   = "ready"
	Failed  = "failed"
)

// Ref is the work a suggestion is for: an activity's attempt or an assignment's submission, as it stands at Version.
type Ref struct {
	Attempt, Submission int64
	Version             string
}

func (r Ref) column() (string, int64) {
	if r.Attempt != 0 {
		return "attempt_id", r.Attempt
	}
	return "submission_id", r.Submission
}

// View is a suggestion as the teacher who marks the work reads it. Suggestion is null until it is ready.
type View struct {
	ID          int64       `json:"id"`
	Status      string      `json:"status"`
	RequestedAt time.Time   `json:"requested_at"`
	FinishedAt  *time.Time  `json:"finished_at"`
	Suggestion  *Suggestion `json:"suggestion"`
	// Decision is what the teacher did with it once they marked the work: accepted, amended or rejected, or "".
	Decision string `json:"decision"`
	// Problem says in plain words why there is none; "" unless it failed.
	Problem string `json:"problem"`
}

// Use is what a teacher says of the suggestion when they mark the work.
type Use struct {
	ID       int64  `json:"id"`
	Rejected bool   `json:"rejected"`
	Reason   string `json:"reason"`
}

// Assistant asks the provider and keeps its answers. A nil Assistant, or one with no provider, suggests nothing.
type Assistant struct {
	pool     *pgxpool.Pool
	provider Provider
	slots    chan struct{}
}

// New is the assistant over a provider; nil for none.
func New(pool *pgxpool.Pool, provider Provider) *Assistant {
	return &Assistant{pool: pool, provider: provider, slots: make(chan struct{}, atOnce)}
}

// Available says whether there is anything to ask.
func (a *Assistant) Available() bool { return a != nil && a.provider != nil }

// Of is the suggestion for the work as it stands, or nil where nobody has asked for one.
func Of(ctx context.Context, q *dbgen.Queries, r Ref) (*View, error) {
	row, err := q.MarkingAssist(ctx, dbgen.MarkingAssistParams{WorkVersion: r.Version,
		AttemptID: pgtype.Int8{Int64: r.Attempt, Valid: r.Attempt != 0}, SubmissionID: pgtype.Int8{Int64: r.Submission, Valid: r.Submission != 0}})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read a marking suggestion: %w", err)
	}
	return viewOf(row)
}

func viewOf(row dbgen.MarkingAssistRow) (*View, error) {
	v := View{ID: row.ID, Status: row.Status, RequestedAt: row.RequestedAt.Time, Decision: row.Decision, Problem: row.Problem}
	if row.FinishedAt.Valid {
		v.FinishedAt = &row.FinishedAt.Time
	}
	if row.Suggestion != nil {
		if err := json.Unmarshal(row.Suggestion, &v.Suggestion); err != nil {
			return nil, fmt.Errorf("decode a marking suggestion: %w", err)
		}
	}
	return &v, nil
}

// OfAssignment is every suggestion for an assignment's hand-ins, by the hand-in and the version it was made for.
func OfAssignment(ctx context.Context, q *dbgen.Queries, assessment int64) (map[Ref]*View, error) {
	rows, err := q.MarkingAssistsOfAssignment(ctx, assessment)
	if err != nil {
		return nil, fmt.Errorf("read an assignment's marking suggestions: %w", err)
	}
	out := make(map[Ref]*View, len(rows))
	for _, r := range rows {
		v, err := viewOf(dbgen.MarkingAssistRow{ID: r.ID, Status: r.Status, RequestedAt: r.RequestedAt, FinishedAt: r.FinishedAt, Suggestion: r.Suggestion, Decision: r.Decision, Problem: r.Problem})
		if err != nil {
			return nil, err
		}
		out[Ref{Submission: r.SubmissionID.Int64, Version: r.WorkVersion}] = v
	}
	return out, nil
}

// Total is the marks suggested in all, or nil where any criterion has none: part of a total would read as a low score.
func (s *Suggestion) Total() *int {
	if s == nil {
		return nil
	}
	total := 0
	for _, c := range s.Criteria {
		if c.Marks == nil {
			return nil
		}
		total += *c.Marks
	}
	return &total
}

// PeopleAround are the names to take out of a learner's work.
func PeopleAround(ctx context.Context, q *dbgen.Queries, learner int64) (People, error) {
	rows, err := q.PeopleAroundLearner(ctx, learner)
	if err != nil {
		return People{}, fmt.Errorf("read the names around a learner: %w", err)
	}
	var p People
	for _, r := range rows {
		switch r.Kind {
		case "learner":
			p.Learner = r.Name
		case "school":
			p.Schools = append(p.Schools, r.Name)
		default:
			p.Others = append(p.Others, r.Name)
		}
	}
	return p, nil
}

// Ask asks for a suggestion for work, once for each version of it, and answers at once with where it stands; the
// answer itself is kept when it comes. One that failed or was lost may be asked for again, maxTries times in all.
// people are taken out of the work before it goes.
func (a *Assistant) Ask(ctx context.Context, r Ref, by int64, w Work, people People) (*View, error) {
	provider, model := a.provider.Name()
	column, id := r.column()
	var asked int64
	err := a.pool.QueryRow(ctx, `
		INSERT INTO marking_assists AS m (`+column+`, work_version, provider, model, prompt_version, requested_by)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (`+column+`, work_version) DO UPDATE SET status = 'pending', tries = m.tries + 1, problem = '', provider = EXCLUDED.provider,
			model = EXCLUDED.model, prompt_version = EXCLUDED.prompt_version, requested_by = EXCLUDED.requested_by, requested_at = now(), finished_at = NULL
		WHERE m.tries < $7 AND (m.status = 'failed' OR (m.status = 'pending' AND m.requested_at < now() - $8::interval))
		RETURNING m.id`, id, r.Version, provider, model, PromptVersion, by, maxTries, fmt.Sprintf("%d seconds", int(lostAfter.Seconds()))).Scan(&asked)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("ask for a marking suggestion: %w", err)
	}
	if err == nil {
		// The teacher may turn to other work before the answer comes, so it is not tied to this request.
		go a.answer(context.WithoutCancel(ctx), asked, Clean(w, people))
	}
	return Of(ctx, dbgen.New(a.pool), r)
}

// answer gets one suggestion, checks it and keeps it, or keeps why there is none.
func (a *Assistant) answer(ctx context.Context, id int64, w Work) {
	defer func() {
		if p := recover(); p != nil {
			slog.Error("marking assistant: panic", "assist", id, "panic", p)
			a.fail(ctx, id, "The assistant could not read this work. Mark it as usual.")
		}
	}()
	a.slots <- struct{}{}
	defer func() { <-a.slots }()
	sent, err := message(w)
	if errors.Is(err, ErrTooLong) {
		a.fail(ctx, id, "This work is too long for the assistant to read as a whole. Mark it as usual.")
		return
	}
	if err != nil {
		slog.Error("marking assistant: write the work", "assist", id, "err", err)
		a.fail(ctx, id, "The assistant could not read this work. Mark it as usual.")
		return
	}
	asked, cancel := context.WithTimeout(ctx, answerWithin)
	defer cancel()
	draft, used, err := a.provider.Suggest(asked, w)
	var checked Suggestion
	if err == nil {
		checked, err = Check(draft, w)
	}
	if err != nil {
		slog.Error("marking assistant: no suggestion", "assist", id, "err", err)
		a.fail(ctx, id, "The assistant gave no suggestion it could stand behind. Mark this work as usual.")
		return
	}
	raw, err := json.Marshal(checked)
	if err != nil {
		slog.Error("marking assistant: encode", "assist", id, "err", err)
		return
	}
	digest := sha256.Sum256([]byte(sent))
	if err := a.keep(ctx, id, raw, hex.EncodeToString(digest[:]), used); err != nil {
		slog.Error("marking assistant: keep the suggestion", "assist", id, "err", err)
	}
}

// keep stores a ready suggestion.
func (a *Assistant) keep(ctx context.Context, id int64, suggestion []byte, digest string, used Usage) error {
	if _, err := a.pool.Exec(ctx, `
		UPDATE marking_assists SET status = 'ready', suggestion = $2, sent_digest = $3, input_tokens = $4, output_tokens = $5, finished_at = now()
		WHERE id = $1 AND status = 'pending'`, id, string(suggestion), digest, used.InputTokens, used.OutputTokens); err != nil {
		return fmt.Errorf("store the suggestion: %w", err)
	}
	return nil
}

func (a *Assistant) fail(ctx context.Context, id int64, problem string) {
	if _, err := a.pool.Exec(ctx, `UPDATE marking_assists SET status = 'failed', problem = $2, finished_at = now() WHERE id = $1 AND status = 'pending'`, id, problem); err != nil {
		slog.Error("marking assistant: keep the failure", "assist", id, "err", err)
	}
}

const maxReason = 500

// Decide records what the teacher did with a suggestion, in the transaction that marks the work: rejected, accepted
// where every suggested mark stood, else amended. final is the teacher's marks by criterion. A suggestion for other
// work, or for an earlier version of it, changes nothing.
func Decide(ctx context.Context, q *dbgen.Queries, r Ref, by int64, use *Use, final map[string]int) error {
	if use == nil {
		return nil
	}
	v, err := Of(ctx, q, r)
	if err != nil {
		return err
	}
	if v == nil || v.ID != use.ID || v.Suggestion == nil || v.Decision != "" {
		return nil
	}
	decision := "accepted"
	for _, c := range v.Suggestion.Criteria {
		if marks, given := final[c.Key]; c.Marks == nil || !given || marks != *c.Marks {
			decision = "amended"
		}
	}
	if use.Rejected {
		decision = "rejected"
	}
	raw, err := json.Marshal(final)
	if err != nil {
		return fmt.Errorf("write the final marks: %w", err)
	}
	if err := q.DecideMarkingAssist(ctx, dbgen.DecideMarkingAssistParams{ID: v.ID, Decision: decision, Reason: short(use.Reason, maxReason),
		FinalMarks: raw, DecidedBy: pgtype.Int8{Int64: by, Valid: true}}); err != nil {
		return fmt.Errorf("record the decision on a suggestion: %w", err)
	}
	return nil
}
