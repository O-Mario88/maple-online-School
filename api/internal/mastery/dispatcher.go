package mastery

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/masteryqueue"
)

const (
	outboxBatchSize = 25
	// How many failures in one pass say that Python is down, so the rest wait for the next pass.
	maxPassFailures = 3
	// A failed event is tried again after firstRetry, then after twice as long each time, up to longestRetry. It is
	// never given up: only an event Python refuses is set aside.
	firstRetry   = 15 * time.Second
	longestRetry = 5 * time.Minute

	assignmentGraded = "assignment_graded"
)

// OutboxDispatcher reliably flushes committed analytics_processing_events to Python (§28 & §30).
// If Python is temporarily unavailable, events stay pending and recover automatically when it returns, however long
// that takes (PY-05 & PY-06).
type OutboxDispatcher struct {
	pool   *pgxpool.Pool
	client *Client
}

// NewOutboxDispatcher builds a background outbox worker for the mastery engine.
func NewOutboxDispatcher(pool *pgxpool.Pool, client *Client) *OutboxDispatcher {
	return &OutboxDispatcher{pool: pool, client: client}
}

// Run ticks every interval until ctx is cancelled.
func (d *OutboxDispatcher) Run(ctx context.Context, interval time.Duration) {
	if d == nil || d.pool == nil || d.client == nil {
		return
	}
	if interval <= 0 {
		interval = 10 * time.Second
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if n, err := d.Drain(ctx); err != nil {
				slog.Warn("mastery outbox flush error", "err", err)
			} else if n > 0 {
				slog.Info("mastery outbox flushed events", "count", n)
			}
		}
	}
}

// pendingEvent is an event waiting in the outbox. Its revision is the one read: a mark changed while the event is
// being worked on raises it, and the event then stays waiting.
type pendingEvent struct {
	ID                string
	Type              string
	LearnerID         int64
	AssessmentID      string
	SkillCode         string
	SubjectKey        string
	CurriculumVersion string
	Revision          int
	Payload           []byte
	OccurredAt        time.Time
}

// job is events worked out together: all of a learner's waiting activity events, all of their waiting marks, or one
// event of any other kind.
type job struct {
	kind    string
	learner int64
	events  []pendingEvent
}

// Drain works out what is waiting, pass after pass, until nothing more is due or a pass gets nowhere (Python is down).
// A school marking together leaves hundreds of marks, which would wait minutes at one pass each tick.
func (d *OutboxDispatcher) Drain(ctx context.Context) (int, error) {
	total := 0
	for ctx.Err() == nil {
		n, err := d.FlushOnce(ctx)
		total += n
		if err != nil || n == 0 {
			return total, err
		}
	}
	return total, ctx.Err()
}

// FlushOnce works out up to outboxBatchSize due events. Each is then processed, set aside with the reason when Python
// refuses it, or left waiting for a later pass.
func (d *OutboxDispatcher) FlushOnce(ctx context.Context) (int, error) {
	if d == nil || d.pool == nil || d.client == nil || d.client.baseURL == "" { // no analytics here: the events wait
		return 0, nil
	}
	batch, err := d.due(ctx)
	if err != nil {
		return 0, err
	}
	processed, failures := 0, 0
	for _, j := range jobsOf(batch) {
		err := d.work(ctx, j)
		if err == nil {
			processed += len(j.events)
			continue
		}
		if err := d.putOff(ctx, j, err); err != nil {
			return processed, err
		}
		if refusedByPython(err) {
			continue
		}
		slog.Warn("mastery outbox: events put off", "learner", j.learner, "type", j.kind, "err", err)
		if failures++; failures >= maxPassFailures {
			break
		}
	}
	d.refreshStaleIndependence(ctx)
	if err := reportBacklog(ctx, d.pool); err != nil {
		slog.Error("mastery outbox: report the backlog", "err", err)
	}
	return processed, nil
}

// due is the events whose turn has come, those waiting longest for it first, so one that keeps failing cannot hold
// the rest back.
func (d *OutboxDispatcher) due(ctx context.Context) ([]pendingEvent, error) {
	rows, err := d.pool.Query(ctx, `
		SELECT event_id, event_type, learner_id, assessment_id, skill_code, subject_key,
		       curriculum_version, revision, payload, occurred_at
		FROM analytics_processing_events
		WHERE status = 'pending' AND next_attempt_at <= now()
		ORDER BY next_attempt_at, occurred_at
		LIMIT $1`, outboxBatchSize)
	if err != nil {
		return nil, fmt.Errorf("due analytics events: %w", err)
	}
	batch, err := pgx.CollectRows(rows, pgx.RowToStructByPos[pendingEvent])
	if err != nil {
		return nil, fmt.Errorf("due analytics events: %w", err)
	}
	return batch, nil
}

// jobsOf groups the events that one calculation covers, in the order they came.
func jobsOf(batch []pendingEvent) []job {
	type group struct {
		kind    string
		learner int64
	}
	at := map[group]int{}
	jobs := make([]job, 0, len(batch))
	for _, ev := range batch {
		together := ev.Type == activityAssessed || ev.Type == assignmentGraded || ev.Type == masteryqueue.EvidenceChanged
		key := group{ev.Type, ev.LearnerID}
		if i, ok := at[key]; ok && together {
			jobs[i].events = append(jobs[i].events, ev)
			continue
		}
		at[key] = len(jobs)
		jobs = append(jobs, job{kind: ev.Type, learner: ev.LearnerID, events: []pendingEvent{ev}})
	}
	return jobs
}

func (d *OutboxDispatcher) work(ctx context.Context, j job) error {
	switch j.kind {
	case activityAssessed:
		// The events are marked processed with the measures they were counted in (independence.go).
		return d.refreshIndependence(ctx, j.learner)
	case assignmentGraded, masteryqueue.EvidenceChanged:
		if err := d.refreshMastery(ctx, j.learner); err != nil {
			return err
		}
		return d.settle(ctx, j.events, "processed", "")
	default:
		return d.dispatch(ctx, j.events[0])
	}
}

// refreshMastery works a learner's Skill Tree out again from their records as they stand and keeps it, as opening
// their Skill Tree does. A mark's event only says that something changed: nothing is taken from it, so one sent twice,
// late or out of order can never bring an old mark back.
func (d *OutboxDispatcher) refreshMastery(ctx context.Context, learner int64) error {
	h := &Handler{pool: d.pool, client: d.client}
	req, err := h.gatherAuthoritativeSnapshot(ctx, identity.User{ID: learner}, "", 0)
	if err != nil {
		return fmt.Errorf("read the learner's evidence: %w", err)
	}
	if len(req.Skills) == 0 {
		return nil
	}
	out, err := d.client.Evaluate(ctx, req)
	if err != nil {
		return fmt.Errorf("work the learner's mastery out: %w", err)
	}
	return keepSkillSnapshots(ctx, d.pool, learner, out)
}

// dispatch sends Python one event of a kind it reads itself.
func (d *OutboxDispatcher) dispatch(ctx context.Context, ev pendingEvent) error {
	var payload map[string]any
	if err := json.Unmarshal(ev.Payload, &payload); err != nil {
		return d.settle(ctx, []pendingEvent{ev}, "quarantined", "unreadable payload: "+err.Error())
	}
	res, err := d.client.DispatchEvent(ctx, map[string]any{
		"event_id":           ev.ID,
		"event_type":         ev.Type,
		"learner_id":         strconv.FormatInt(ev.LearnerID, 10),
		"assessment_id":      ev.AssessmentID,
		"skill_id":           ev.SkillCode,
		"subject_key":        ev.SubjectKey,
		"curriculum_version": ev.CurriculumVersion,
		"revision":           ev.Revision,
		"occurred_at":        ev.OccurredAt.UTC().Format(time.RFC3339),
		"payload":            payload,
	}, []SkillPayload{})
	if err != nil {
		return fmt.Errorf("send the event: %w", err)
	}
	if reason, _ := res["quarantined_reason"].(string); reason != "" {
		return d.settle(ctx, []pendingEvent{ev}, "quarantined", reason)
	}
	if err := keepSkillSnapshots(ctx, d.pool, ev.LearnerID, res); err != nil {
		return err
	}
	return d.settle(ctx, []pendingEvent{ev}, "processed", "")
}

// settle closes events at the revision they were read at.
func (d *OutboxDispatcher) settle(ctx context.Context, events []pendingEvent, status, reason string) error {
	ids, revisions := read(events)
	if _, err := d.pool.Exec(ctx, `
		UPDATE analytics_processing_events e
		SET status = $3, attempts = attempts + 1, processed_at = now(), last_error = $4
		FROM unnest($1::text[], $2::int[]) AS r(id, revision)
		WHERE e.event_id = r.id AND e.revision = r.revision AND e.status = 'pending'`, ids, revisions, status, reason); err != nil {
		return fmt.Errorf("mark analytics events %s: %w", status, err)
	}
	return nil
}

// putOff records why events could not be worked out: they wait for a later pass, or are set aside when Python refused
// them, which sending them again cannot help.
func (d *OutboxDispatcher) putOff(ctx context.Context, j job, cause error) error {
	if refusedByPython(cause) {
		slog.Error("mastery outbox: Python refused events", "learner", j.learner, "type", j.kind, "err", cause)
		if j.kind == activityAssessed {
			return d.setActivityAside(ctx, j.learner, cause)
		}
		return d.settle(ctx, j.events, "quarantined", cause.Error())
	}
	ids, revisions := read(j.events)
	if _, err := d.pool.Exec(ctx, `
		UPDATE analytics_processing_events e
		SET attempts = LEAST(attempts + 1, 30000), last_error = $3,
		    next_attempt_at = now() + LEAST($4::float8 * power(2, LEAST(attempts, 10)), $5::float8) * interval '1 second'
		FROM unnest($1::text[], $2::int[]) AS r(id, revision)
		WHERE e.event_id = r.id AND e.revision = r.revision AND e.status = 'pending'`,
		ids, revisions, cause.Error(), firstRetry.Seconds(), longestRetry.Seconds()); err != nil {
		return fmt.Errorf("put analytics events off: %w", err)
	}
	return nil
}

func read(events []pendingEvent) (ids []string, revisions []int32) {
	for _, ev := range events {
		ids, revisions = append(ids, ev.ID), append(revisions, int32(ev.Revision))
	}
	return ids, revisions
}
