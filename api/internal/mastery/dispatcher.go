package mastery

import (
	"context"
	"encoding/json"
	"log/slog"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	outboxBatchSize  = 25
	maxOutboxRetries = 5
)

// OutboxDispatcher reliably flushes committed analytics_processing_events to Python (§28 & §30).
// If Python is temporarily unavailable, events remain pending with retry counts and recover
// automatically when Python returns (PY-05 & PY-06).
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
			if n, err := d.FlushOnce(ctx); err != nil {
				slog.Warn("mastery outbox flush error", "err", err)
			} else if n > 0 {
				slog.Info("mastery outbox flushed events", "count", n)
			}
		}
	}
}

// FlushOnce dispatches up to outboxBatchSize pending events to Python and marks them processed/quarantined.
func (d *OutboxDispatcher) FlushOnce(ctx context.Context) (int, error) {
	if d == nil || d.pool == nil || d.client == nil {
		return 0, nil
	}
	rows, err := d.pool.Query(ctx, `
		SELECT event_id, event_type, learner_id, assessment_id, skill_code, subject_key,
		       curriculum_version, revision, payload, occurred_at
		FROM analytics_processing_events
		WHERE status = 'pending' AND attempts < $1
		ORDER BY occurred_at ASC
		LIMIT $2
	`, maxOutboxRetries, outboxBatchSize)
	if err != nil {
		return 0, err
	}
	type pendingEvent struct {
		eventID, eventType, assessmentID, skillCode, subjectKey, currVer string
		learnerID                                                        int64
		revision                                                         int
		payload                                                          []byte
		occurredAt                                                       time.Time
	}
	var batch []pendingEvent
	for rows.Next() {
		var p pendingEvent
		if rows.Scan(&p.eventID, &p.eventType, &p.learnerID, &p.assessmentID, &p.skillCode, &p.subjectKey, &p.currVer, &p.revision, &p.payload, &p.occurredAt) == nil {
			batch = append(batch, p)
		}
	}
	rows.Close()

	processed := 0
	// A learner's activity events are worked out together, once, whatever number of them is waiting.
	activity := map[int64][]string{}
	var learners []int64
	for _, ev := range batch {
		if ev.eventType == activityAssessed {
			if _, seen := activity[ev.learnerID]; !seen {
				learners = append(learners, ev.learnerID)
			}
			activity[ev.learnerID] = append(activity[ev.learnerID], ev.eventID)
			continue
		}
		var payloadMap map[string]any
		_ = json.Unmarshal(ev.payload, &payloadMap)
		res, err := d.client.DispatchEvent(ctx, map[string]any{
			"event_id":           ev.eventID,
			"event_type":         ev.eventType,
			"learner_id":         strconv.FormatInt(ev.learnerID, 10),
			"assessment_id":      ev.assessmentID,
			"skill_id":           ev.skillCode,
			"subject_key":        ev.subjectKey,
			"curriculum_version": ev.currVer,
			"revision":           ev.revision,
			"occurred_at":        ev.occurredAt.UTC().Format(time.RFC3339),
			"payload":            payloadMap,
		}, []SkillPayload{})
		if err != nil {
			_, _ = d.pool.Exec(ctx, `
				UPDATE analytics_processing_events
				SET attempts = attempts + 1, last_error = $2
				WHERE event_id = $1
			`, ev.eventID, err.Error())
			continue
		}
		nextStatus := "processed"
		if qr, _ := res["quarantined_reason"].(string); qr != "" {
			nextStatus = "quarantined"
		} else {
			persistSkillSnapshots(ctx, d.pool, ev.learnerID, res)
		}
		_, _ = d.pool.Exec(ctx, `
			UPDATE analytics_processing_events
			SET status = $2, attempts = attempts + 1, processed_at = now(), last_error = ''
			WHERE event_id = $1
		`, ev.eventID, nextStatus)
		processed++
	}
	for _, learner := range learners {
		// On success the events are marked processed with the measures they were counted in (independence.go).
		err := d.refreshIndependence(ctx, learner)
		if err == nil {
			processed += len(activity[learner])
			continue
		}
		d.independenceFailed(ctx, learner, activity[learner], err)
	}
	d.refreshStaleIndependence(ctx)
	return processed, nil
}
