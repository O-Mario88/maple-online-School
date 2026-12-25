package mastery

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Independence measures (docs/learning-framework.md, step 7). Assessing an activity commits an activity_assessed
// event in the outbox. The dispatcher does not send it to the mastery engine: it sends Python every activity event
// the learner has, with their follow-ups, and keeps the measures Python answers. Sending them all each time is what
// lets Python settle duplicates and corrections, and what makes the kept copy rebuildable from the events alone.

const (
	activityAssessed = "activity_assessed"
	independencePath = "/v1/learning/independence"
	// How many learners whose follow-ups changed are worked out again in one pass.
	staleIndependenceBatch = 25
	// How many of them may fail before the pass gives up until the next one.
	staleIndependenceFailures = 3
)

// independenceOutcome is one learning outcome's measures as Python answers them. Evidence and measures are kept as
// Python wrote them: Go stores and serves them and never reads a figure out of them.
type independenceOutcome struct {
	OutcomeID      int64           `json:"outcome_id"`
	Evidence       json.RawMessage `json:"evidence"`
	Measures       json.RawMessage `json:"measures"`
	Observed       bool            `json:"independent_application_observed"`
	LastEvidenceOn *string         `json:"last_evidence_on"`
}

type independenceProjection struct {
	CalculationVersion string                `json:"calculation_version"`
	Outcomes           []independenceOutcome `json:"outcomes"`
}

// followUpCheck is a follow-up as Python counts coverage from it. Go says whether its window has closed, by the
// clock that opens and closes it.
type followUpCheck struct {
	ID         int64   `json:"follow_up_id"`
	Purpose    string  `json:"purpose"`
	Status     string  `json:"status"`
	PastDue    bool    `json:"past_due"`
	OutcomeIDs []int64 `json:"outcome_ids"`
}

// Independence asks Python for a learner's independence measures.
func (c *Client) Independence(ctx context.Context, asOf time.Time, events []map[string]any, followUps []followUpCheck) (independenceProjection, error) {
	var out independenceProjection
	if c == nil || c.baseURL == "" {
		return out, errors.New("intelligence engine URL not configured")
	}
	res, err := c.postJSON(ctx, independencePath, map[string]any{"as_of": asOf.UTC().Format(time.DateOnly), "events": events, "follow_ups": followUps})
	if err != nil {
		return out, err
	}
	raw, err := json.Marshal(res)
	if err != nil {
		return out, fmt.Errorf("independence answer: %w", err)
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return out, fmt.Errorf("decode independence: %w", err)
	}
	if out.CalculationVersion == "" {
		return out, errors.New("independence answer names no calculation version")
	}
	return out, nil
}

// refreshIndependence works one learner's measures out again and keeps them.
func (d *OutboxDispatcher) refreshIndependence(ctx context.Context, learner int64) error {
	events, watermark, err := activityEvents(ctx, d.pool, learner)
	if err != nil {
		return err
	}
	followUps, err := followUpChecks(ctx, d.pool, learner)
	if err != nil {
		return err
	}
	projection, err := d.client.Independence(ctx, time.Now(), events, followUps)
	if err != nil {
		return err
	}
	return keepIndependence(ctx, d.pool, learner, projection, watermark, len(events))
}

// activityEvents is every activity event the learner has, the oldest first, each with its id and revision as the
// outbox holds them, and when the newest of them occurred.
func activityEvents(ctx context.Context, pool *pgxpool.Pool, learner int64) ([]map[string]any, *time.Time, error) {
	rows, err := pool.Query(ctx, `
		SELECT event_id, revision, payload, occurred_at
		FROM analytics_processing_events
		WHERE learner_id = $1 AND event_type = $2
		ORDER BY occurred_at, event_id`, learner, activityAssessed)
	if err != nil {
		return nil, nil, fmt.Errorf("activity events: %w", err)
	}
	defer rows.Close()
	events := []map[string]any{}
	var watermark *time.Time
	for rows.Next() {
		var id string
		var revision int
		var payload []byte
		var occurred time.Time
		if err := rows.Scan(&id, &revision, &payload, &occurred); err != nil {
			return nil, nil, fmt.Errorf("activity event: %w", err)
		}
		event := map[string]any{}
		if err := json.Unmarshal(payload, &event); err != nil {
			return nil, nil, fmt.Errorf("activity event %s: %w", id, err)
		}
		event["event_id"], event["revision"] = id, revision
		events = append(events, event)
		if watermark == nil || occurred.After(*watermark) {
			watermark = &occurred
		}
	}
	return events, watermark, rows.Err()
}

// followUpChecks is the learner's follow-ups with the outcomes each shares with the work it follows.
func followUpChecks(ctx context.Context, pool *pgxpool.Pool, learner int64) ([]followUpCheck, error) {
	rows, err := pool.Query(ctx, `
		SELECT f.id, f.purpose, f.status, (now() > f.due_at) AS past_due,
		       coalesce((SELECT array_agg(DISTINCT mine.competency_id)
		                 FROM assessment_rubric_criteria mine
		                 JOIN assessment_rubric_criteria theirs ON theirs.competency_id = mine.competency_id
		                 WHERE mine.rubric_id = ta.rubric_id AND theirs.rubric_id = sa.rubric_id), '{}')::bigint[] AS outcome_ids
		FROM activity_follow_ups f
		JOIN learning_activities ta ON ta.id = f.activity_id
		JOIN activity_attempts src ON src.id = f.source_attempt_id
		JOIN learning_activities sa ON sa.id = src.activity_id
		WHERE f.learner_id = $1
		ORDER BY f.id`, learner)
	if err != nil {
		return nil, fmt.Errorf("follow-ups: %w", err)
	}
	defer rows.Close()
	out := []followUpCheck{}
	for rows.Next() {
		var f followUpCheck
		if err := rows.Scan(&f.ID, &f.Purpose, &f.Status, &f.PastDue, &f.OutcomeIDs); err != nil {
			return nil, fmt.Errorf("follow-up: %w", err)
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

// keepIndependence replaces what is kept for the learner with what Python answered, and marks the events it was
// worked out from as processed, together: every event up to the watermark was sent, so one that had stopped being
// retried is counted too. An outcome Maple no longer has is left out.
func keepIndependence(ctx context.Context, pool *pgxpool.Pool, learner int64, p independenceProjection, watermark *time.Time, events int) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO learner_independence (learner_id, calculation_version, source_watermark, events, refreshed_at)
			VALUES ($1, $2, $3, $4, now())
			ON CONFLICT (learner_id) DO UPDATE SET calculation_version = EXCLUDED.calculation_version,
			    source_watermark = EXCLUDED.source_watermark, events = EXCLUDED.events, refreshed_at = now()`,
			learner, p.CalculationVersion, watermark, events); err != nil {
			return fmt.Errorf("keep independence: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM learner_independence_outcomes WHERE learner_id = $1`, learner); err != nil {
			return fmt.Errorf("clear independence outcomes: %w", err)
		}
		for _, o := range p.Outcomes {
			if _, err := tx.Exec(ctx, `
				INSERT INTO learner_independence_outcomes (learner_id, competency_id, evidence, measures, observed, last_evidence_on)
				SELECT $1, k.id, $3::jsonb, $4::jsonb, $5, $6::date FROM curriculum_topiccompetency k WHERE k.id = $2`,
				learner, o.OutcomeID, string(o.Evidence), string(o.Measures), o.Observed, o.LastEvidenceOn); err != nil {
				return fmt.Errorf("keep independence outcome %d: %w", o.OutcomeID, err)
			}
		}
		if _, err := tx.Exec(ctx, `
			UPDATE analytics_processing_events
			SET status = 'processed', attempts = attempts + 1, processed_at = now(), last_error = ''
			WHERE learner_id = $1 AND event_type = $2 AND status = 'pending' AND occurred_at <= $3`,
			learner, activityAssessed, watermark); err != nil {
			return fmt.Errorf("mark activity events: %w", err)
		}
		return nil
	})
}

// refusedByPython is true when Python answered that it cannot read what it was sent. Sending the same again cannot
// help, where a service that is down or failing will be back.
func refusedByPython(err error) bool {
	var status *statusError
	return errors.As(err, &status) && status.code >= 400 && status.code < 500
}

// independenceFailed records a refresh that failed against the learner's waiting events: another attempt, or, when
// Python refused what it was sent, set aside with the reason so they are not sent for ever. Their assessments stand
// either way, and a later refresh that succeeds still counts them, because it sends every event the learner has.
func (d *OutboxDispatcher) independenceFailed(ctx context.Context, learner int64, events []string, cause error) {
	if refusedByPython(cause) {
		slog.Error("independence: Python refused a learner's activity events", "learner", learner, "err", cause)
		_, _ = d.pool.Exec(ctx, `
			UPDATE analytics_processing_events
			SET status = 'quarantined', attempts = attempts + 1, last_error = $3
			WHERE learner_id = $1 AND event_type = $2 AND status = 'pending'`, learner, activityAssessed, cause.Error())
		return
	}
	_, _ = d.pool.Exec(ctx, `
		UPDATE analytics_processing_events
		SET attempts = attempts + 1, last_error = $2
		WHERE event_id = ANY($1)`, events, cause.Error())
}

// refreshStaleIndependence works out again the learners no waiting event in the batch speaks for. Those whose
// follow-ups changed since their measures were kept: one handed in or cancelled, or a window that closed with nothing
// handed in. No assessment tells of these, and a follow-up nobody did is the one coverage exists to show. And those
// with an event the outbox has stopped retrying, which is how a long outage is made good.
func (d *OutboxDispatcher) refreshStaleIndependence(ctx context.Context) {
	if d.client.baseURL == "" { // no analytics here: nothing can be worked out, and nothing is asked every pass
		return
	}
	rows, err := d.pool.Query(ctx, `
		SELECT learner_id FROM (
			SELECT f.learner_id
			FROM activity_follow_ups f
			LEFT JOIN learner_independence i ON i.learner_id = f.learner_id
			WHERE (f.status = 'scheduled' AND f.due_at < now() AND (i.refreshed_at IS NULL OR i.refreshed_at < f.due_at))
			   OR (f.status IN ('completed', 'completed_late') AND (i.refreshed_at IS NULL OR i.refreshed_at < f.completed_at))
			   OR (f.status = 'cancelled' AND i.refreshed_at < f.cancelled_at)
			UNION
			SELECT e.learner_id
			FROM analytics_processing_events e
			WHERE e.event_type = $2 AND e.status = 'pending' AND e.attempts >= $3
		) stale
		ORDER BY random() -- so that learners whose refresh keeps failing cannot hold the rest back
		LIMIT $1`, staleIndependenceBatch, activityAssessed, maxOutboxRetries)
	if err != nil {
		slog.Warn("independence: stale learners", "err", err)
		return
	}
	var learners []int64
	for rows.Next() {
		var id int64
		if rows.Scan(&id) == nil {
			learners = append(learners, id)
		}
	}
	rows.Close()
	failures := 0
	for _, learner := range learners {
		err := d.refreshIndependence(ctx, learner)
		if err == nil {
			continue
		}
		if refusedByPython(err) {
			d.independenceFailed(ctx, learner, nil, err)
			continue
		}
		slog.Warn("independence: refresh of a stale learner", "learner", learner, "err", err)
		if failures++; failures >= staleIndependenceFailures {
			return // Python is down or failing; the next pass tries again
		}
	}
}
