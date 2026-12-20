//go:build integration

package mastery

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestOutboxDispatcherPersistsSkillSnapshots(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	learnerID := w.Person("student", "", 0)

	// Stub Python analytics event endpoint returning an evaluated skill snapshot.
	py := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/mastery/events" {
			http.NotFound(rw, r)
			return
		}
		rw.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(rw).Encode(map[string]any{
			"status": "processed",
			"skills": []map[string]any{
				{
					"skill_id":                "skill-subject-1-t99",
					"subject_key":             "subject-1",
					"weighted_mastery_score":  88.5,
					"status":                  "mastered",
					"evidence_sufficiency":    "sufficient",
					"calculation_explanation": "Computed from teacher-graded assignment event.",
					"recommended_next_action": "Advance to next topic.",
					"source_evidence_ids":     []string{"asn-77"},
				},
			},
		})
	}))
	defer py.Close()

	evID := fmt.Sprintf("test-outbox-persist-%d", time.Now().UnixNano())
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO analytics_processing_events (event_id, event_type, learner_id, assessment_id, skill_code, subject_key, payload, status)
		VALUES ($1, 'assignment_graded', $2, '77', 'skill-subject-1-t99', 'subject-1', '{"score":18,"max_score":20}'::jsonb, 'pending')
	`, evID, learnerID); err != nil {
		t.Fatalf("seed outbox event: %v", err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM analytics_processing_events WHERE event_id = $1`, evID)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM learner_skill_mastery WHERE learner_id = $1 AND skill_code = 'skill-subject-1-t99'`, learnerID)
	})

	dispatcher := NewOutboxDispatcher(w.Pool, NewClient(py.URL))
	n, err := dispatcher.FlushOnce(ctx)
	if err != nil {
		t.Fatalf("FlushOnce error: %v", err)
	}
	if n != 1 {
		t.Fatalf("FlushOnce count: want 1, got %d", n)
	}

	var score float64
	var status, suff string
	err = w.Pool.QueryRow(ctx, `
		SELECT weighted_mastery_score::float8, status, evidence_sufficiency
		FROM learner_skill_mastery
		WHERE learner_id = $1 AND skill_code = 'skill-subject-1-t99'
	`, learnerID).Scan(&score, &status, &suff)
	if err != nil {
		t.Fatalf("expected persisted learner_skill_mastery row after outbox flush: %v", err)
	}
	if score != 88.5 || status != "mastered" || suff != "sufficient" {
		t.Fatalf("unexpected persisted mastery row: score=%v status=%q suff=%q", score, status, suff)
	}
}
