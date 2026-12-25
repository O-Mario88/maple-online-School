package mastery

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// independenceStub stands in for Python: it keeps what Go asks at /v1/learning/independence and answers with a
// projection on the outcomes it is given, or fails while down is set.
type independenceStub struct {
	mu       sync.Mutex
	asked    []map[string]any
	mastery  []string // the event ids sent to the mastery engine instead
	outcomes []int64
	down     bool // Python cannot be reached
	refuse   bool // Python answers that it cannot read what it was sent
}

func (s *independenceStub) set(down, refuse bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.down, s.refuse = down, refuse
}

func (s *independenceStub) serve(rw http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	raw, _ := io.ReadAll(r.Body)
	var body map[string]any
	_ = json.Unmarshal(raw, &body)
	rw.Header().Set("Content-Type", "application/json")
	switch r.URL.Path {
	case "/v1/learning/independence":
		if s.down {
			http.Error(rw, `{"error":"down"}`, http.StatusServiceUnavailable)
			return
		}
		if s.refuse {
			http.Error(rw, `{"error":"an event needs its attempt"}`, http.StatusBadRequest)
			return
		}
		s.asked = append(s.asked, body)
		rows := make([]map[string]any, 0, len(s.outcomes))
		for _, o := range s.outcomes {
			rows = append(rows, map[string]any{"outcome_id": o,
				"evidence":         map[string]int{"assessed": 2, "independent": 2, "guided": 0, "unknown": 0},
				"last_evidence_on": "2026-10-03",
				"measures": map[string]any{"independent_success": map[string]any{"numerator": 2, "denominator": 2, "rate": 1,
					"status": "measured", "definition": "Stub."}},
				"independent_application_observed": true})
		}
		_ = json.NewEncoder(rw).Encode(map[string]any{"calculation_version": "stub-1", "outcomes": rows})
	case "/v1/mastery/events":
		if ev, ok := body["event"].(map[string]any); ok {
			s.mastery = append(s.mastery, fmt.Sprint(ev["event_id"]))
		}
		_ = json.NewEncoder(rw).Encode(map[string]any{"status": "processed"})
	default:
		http.NotFound(rw, r)
	}
}

// askedFor is the requests made for the learner whose events carry the attempt.
func (s *independenceStub) askedFor(attempt float64) []map[string]any {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []map[string]any
	for _, body := range s.asked {
		for _, e := range body["events"].([]any) {
			if e.(map[string]any)["attempt_id"] == attempt {
				out = append(out, body)
				break
			}
		}
	}
	return out
}

type independenceWorld struct {
	w       *testkit.World
	t       *testing.T
	outcome int64
}

func newIndependenceWorld(t *testing.T) independenceWorld {
	t.Helper()
	w := testkit.New(t)
	iw := independenceWorld{w: w, t: t}
	ctx := context.Background()
	var subject, topic, version int64
	level := w.ClassLevelNamed("S1")
	scan := func(dst *int64, q string, args ...any) {
		t.Helper()
		if err := w.Pool.QueryRow(ctx, q, args...).Scan(dst); err != nil {
			t.Fatalf("fixture: %v", err)
		}
	}
	scan(&version, `SELECT id FROM curriculum_curriculumversion ORDER BY is_active DESC, id LIMIT 1`)
	scan(&subject, `INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Independence Test %d", level*1000+int64(len(t.Name()))))
	scan(&topic, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Trade', 1, $1, $2) RETURNING id`, level, subject)
	scan(&iw.outcome, `INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
		VALUES ('Compares two trades', 'IT1', $1, $2) RETURNING id`, version, topic)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topiccompetency WHERE id = $1`, iw.outcome)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = $1`, topic)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	return iw
}

// event stores an activity_assessed event as assessing would, old enough to head the dispatcher's batch.
func (iw independenceWorld) event(learner int64, attempt, revision int, status string) string {
	iw.t.Helper()
	id := fmt.Sprintf("activity-assessment-test-%d-%d-%d", learner, attempt, revision)
	payload := fmt.Sprintf(`{"schema_version":1,"attempt_id":%d,"item_id":%d,"state":"assessed","support":"independent","purpose":"",
		"hand_ins":1,"handed_in_on":"2026-10-01","assessed_on":"2026-10-03","delay_days":null,
		"outcomes":[{"outcome_id":%d,"level":"demonstrating"}]}`, attempt, attempt+100, iw.outcome)
	if _, err := iw.w.Pool.Exec(context.Background(), `INSERT INTO analytics_processing_events
		(event_id, event_type, learner_id, assessment_id, revision, payload, status, occurred_at)
		VALUES ($1, 'activity_assessed', $2, $3, $4, $5::jsonb, $6, '2000-01-01'::timestamptz + make_interval(mins => $7))`,
		id, learner, fmt.Sprintf("activity-attempt-%d", attempt), revision, payload, status, attempt*10+revision); err != nil {
		iw.t.Fatalf("event: %v", err)
	}
	return id
}

func (iw independenceWorld) status(id string) (status string, attempts int, lastError string) {
	iw.t.Helper()
	if err := iw.w.Pool.QueryRow(context.Background(), `SELECT status, attempts, last_error FROM analytics_processing_events WHERE event_id = $1`, id).
		Scan(&status, &attempts, &lastError); err != nil {
		iw.t.Fatalf("event status: %v", err)
	}
	return
}

// The dispatcher works a learner's independence out from every activity event of theirs, asks Python once for each
// learner however many of their events are waiting, keeps what Python answers and marks the events processed
// (docs/learning-framework.md, step 7). The mastery engine is never sent these events. While Python is down the
// events wait and what was kept stands, and an event that had stopped being retried is still counted once Python is
// back. An event Python cannot read is set aside with the reason and not sent for ever.
func TestTheDispatcherWorksOutIndependenceFromALearnersActivityEvents(t *testing.T) {
	iw := newIndependenceWorld(t)
	ctx := context.Background()
	learner, other := iw.w.Person("student", "", 0), iw.w.Person("student", "", 0)
	stub := &independenceStub{outcomes: []int64{iw.outcome, 1 << 40}} // the second is no outcome Maple has
	py := httptest.NewServer(http.HandlerFunc(stub.serve))
	defer py.Close()

	counted := iw.event(learner, 1, 1, "processed")
	waiting := []string{iw.event(learner, 2, 1, "pending"), iw.event(learner, 3, 1, "pending")}
	theirs := iw.event(other, 9, 1, "pending")
	dispatcher := NewOutboxDispatcher(iw.w.Pool, NewClient(py.URL))
	if _, err := dispatcher.FlushOnce(ctx); err != nil {
		t.Fatalf("FlushOnce: %v", err)
	}

	asked := stub.askedFor(2)
	if len(asked) != 1 {
		t.Fatalf("Python was asked %d times for the learner, want once", len(asked))
	}
	events := asked[0]["events"].([]any)
	if len(events) != 3 || len(fmt.Sprint(asked[0]["as_of"])) < len("2026-12-24") || asked[0]["follow_ups"] == nil {
		t.Fatalf("what Python was sent = %v", asked[0])
	}
	first := events[0].(map[string]any)
	if first["event_id"] != counted || first["revision"] != float64(1) || first["attempt_id"] != float64(1) || first["support"] != "independent" {
		t.Errorf("an event as Python was sent it = %v", first)
	}
	if len(stub.askedFor(9)) != 1 {
		t.Errorf("the other learner's events were not worked out on their own")
	}
	for _, id := range append(waiting, theirs) {
		if status, attempts, _ := iw.status(id); status != "processed" || attempts != 1 {
			t.Errorf("event %s is %s after %d attempts, want processed", id, status, attempts)
		}
		for _, sent := range stub.mastery {
			if sent == id {
				t.Errorf("event %s was sent to the mastery engine", id)
			}
		}
	}

	var version string
	var count int
	if err := iw.w.Pool.QueryRow(ctx, `SELECT calculation_version, events FROM learner_independence
		WHERE learner_id = $1 AND source_watermark = '2000-01-01'::timestamptz + interval '31 minutes'`, learner).Scan(&version, &count); err != nil {
		t.Fatalf("the learner's independence: %v", err)
	}
	if version != "stub-1" || count != 3 {
		t.Errorf("kept with calculation %q from %d events", version, count)
	}
	var rows, numerator int
	var observed bool
	if err := iw.w.Pool.QueryRow(ctx, `SELECT count(*), bool_and(observed), max((measures->'independent_success'->>'numerator')::int)
		FROM learner_independence_outcomes WHERE learner_id = $1 AND competency_id = $2 AND last_evidence_on = '2026-10-03'`,
		learner, iw.outcome).Scan(&rows, &observed, &numerator); err != nil || rows != 1 || !observed || numerator != 2 {
		t.Errorf("the outcome kept: %d rows, observed %t, numerator %d, %v", rows, observed, numerator, err)
	}
	if err := iw.w.Pool.QueryRow(ctx, `SELECT count(*) FROM learner_independence_outcomes WHERE learner_id = $1`, learner).Scan(&rows); err != nil || rows != 1 {
		t.Errorf("%d outcomes kept, want only the one Maple has: %v", rows, err)
	}

	// Python down: the event waits with the reason, and what was kept stands.
	stub.set(true, false)
	late := iw.event(learner, 4, 1, "pending")
	if _, err := dispatcher.FlushOnce(ctx); err != nil {
		t.Fatalf("FlushOnce while Python is down: %v", err)
	}
	if status, attempts, reason := iw.status(late); status != "pending" || attempts != 1 || reason == "" {
		t.Errorf("while Python is down the event is %s after %d attempts (%q)", status, attempts, reason)
	}
	if err := iw.w.Pool.QueryRow(ctx, `SELECT events FROM learner_independence WHERE learner_id = $1`, learner).Scan(&count); err != nil || count != 3 {
		t.Errorf("while Python is down what was kept changed: %d events, %v", count, err)
	}

	// Python stays down until the outbox has stopped retrying the event, then comes back: the event is still counted.
	if _, err := iw.w.Pool.Exec(ctx, `UPDATE analytics_processing_events SET attempts = $2 WHERE event_id = $1`, late, maxOutboxRetries); err != nil {
		t.Fatal(err)
	}
	stub.set(false, false)
	if _, err := dispatcher.FlushOnce(ctx); err != nil {
		t.Fatalf("FlushOnce: %v", err)
	}
	if status, _, _ := iw.status(late); status != "processed" {
		t.Errorf("once Python is back the event is %s", status)
	}
	if err := iw.w.Pool.QueryRow(ctx, `SELECT events FROM learner_independence WHERE learner_id = $1`, learner).Scan(&count); err != nil || count != 4 {
		t.Errorf("once Python is back %d events are counted, want 4: %v", count, err)
	}

	// An event Python cannot read is set aside with the reason, is not sent again, and what was kept stands.
	stub.set(false, true)
	unread := iw.event(learner, 5, 1, "pending")
	for range 2 {
		if _, err := dispatcher.FlushOnce(ctx); err != nil {
			t.Fatalf("FlushOnce while Python refuses: %v", err)
		}
	}
	if status, attempts, reason := iw.status(unread); status != "quarantined" || attempts != 1 || reason == "" {
		t.Errorf("an event Python cannot read is %s after %d attempts (%q), want quarantined after one", status, attempts, reason)
	}
	if err := iw.w.Pool.QueryRow(ctx, `SELECT events FROM learner_independence WHERE learner_id = $1`, learner).Scan(&count); err != nil || count != 4 {
		t.Errorf("after a refusal what was kept changed: %d events, %v", count, err)
	}
}
