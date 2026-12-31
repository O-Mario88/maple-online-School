package mastery

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// outboxWorld is a learner whose one assignment on a topic of their class is marked, and a stand-in for Python that
// answers with the marks it was sent.
type outboxWorld struct {
	*testkit.World
	t          *testing.T
	learner    int64
	submission int64
	skill      string
	event      string

	mu       sync.Mutex
	down     bool
	refuses  bool
	calls    int
	during   func()
	dispatch *OutboxDispatcher
}

func newOutboxWorld(t *testing.T) *outboxWorld {
	t.Helper()
	w := &outboxWorld{World: testkit.New(t), t: t}
	school := w.School("Outbox School")
	teacher := w.Person("teacher", "teacher", school)
	w.learner = w.Person("student", "student", school)
	level := w.ClassLevel()
	subject := w.id(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Outbox %d", w.learner))
	offered := w.id(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, subject)
	topic := w.id(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Sets', 1, $1, $2) RETURNING id`, level, subject)
	class := w.Class(school, teacher)
	w.run(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, offered, class)
	w.Enrol(class, w.learner)
	assessment := w.id(`INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, builder_config, topic_id, created_by_id)
		VALUES ('assignment', 'teacher', 20, now(), '', true, 'Sets homework', '{}', $1, $2) RETURNING id`, topic, teacher)
	w.submission = w.id(`INSERT INTO assessments_submission (status, answers_data, assessment_id, student_id, submitted_at) VALUES ('graded', '{}', $1, $2, now()) RETURNING id`, assessment, w.learner)
	w.run(`INSERT INTO grading_graderecord (score, graded_at, submission_id, rubric_scores, quick_comments) VALUES (18, now(), $1, '{}', '{}')`, w.submission)
	// Events other tests left waiting stay out of this one's passes.
	w.run(`UPDATE analytics_processing_events SET attempts = 0, next_attempt_at = now() + interval '1 hour' WHERE status = 'pending'`)
	w.skill = fmt.Sprintf("skill-subject-%d-t%d", subject, topic)
	w.event = fmt.Sprintf("grade-sub-%d", w.submission)
	w.run(`INSERT INTO analytics_processing_events (event_id, event_type, learner_id, assessment_id, status) VALUES ($1, 'assignment_graded', $2, $3, 'pending')`,
		w.event, w.learner, fmt.Sprint(assessment))
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM analytics_processing_events WHERE learner_id = $1`, `DELETE FROM learner_skill_mastery WHERE learner_id = $1`,
		} {
			_, _ = w.Pool.Exec(context.Background(), q, w.learner)
		}
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_ops_incidents WHERE service = $1`, analyticsService)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM grading_graderecord WHERE submission_id = $1`, w.submission)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM assessments_submission WHERE id = $1`, w.submission)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM assessments_assessment WHERE id = $1`, assessment)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM curriculum_topic WHERE id = $1`, topic)
		_, _ = w.Pool.Exec(context.Background(), `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, class)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	py := httptest.NewServer(http.HandlerFunc(w.python))
	t.Cleanup(py.Close)
	w.dispatch = NewOutboxDispatcher(w.Pool, NewClient(py.URL))
	return w
}

// python answers an evaluation with each assignment's percentage as the mastery of its skill.
func (w *outboxWorld) python(rw http.ResponseWriter, r *http.Request) {
	w.mu.Lock()
	down, refuses, during := w.down, w.refuses, w.during
	w.calls++
	w.mu.Unlock()
	switch {
	case down:
		http.Error(rw, "down", http.StatusServiceUnavailable)
		return
	case refuses:
		http.Error(rw, "cannot read this", http.StatusBadRequest)
		return
	case r.URL.Path != "/v1/mastery/evaluate":
		http.NotFound(rw, r)
		return
	}
	var req EvaluateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(rw, err.Error(), http.StatusBadRequest)
		return
	}
	skills := []map[string]any{}
	for _, a := range req.Assignments {
		if a.Marks != nil {
			score, status := 100**a.Marks / *a.MaxMarks, "developing"
			if score >= 80 {
				status = "mastered"
			}
			skills = append(skills, map[string]any{"skill_id": a.SkillID, "subject_key": a.SubjectKey, "status": status,
				"weighted_mastery_score": score, "evidence_sufficiency": "sufficient", "latest_evidence_date": a.AssessedAt})
		}
	}
	if during != nil {
		during()
	}
	rw.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(rw).Encode(map[string]any{"skills": skills})
}

func (w *outboxWorld) set(down, refuses bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.down, w.refuses = down, refuses
}

func (w *outboxWorld) id(q string, args ...any) int64 {
	w.t.Helper()
	var id int64
	if err := w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		w.t.Fatalf("%s: %v", q, err)
	}
	return id
}

func (w *outboxWorld) run(q string, args ...any) {
	w.t.Helper()
	if _, err := w.Pool.Exec(context.Background(), q, args...); err != nil {
		w.t.Fatalf("%s: %v", q, err)
	}
}

func (w *outboxWorld) flush() {
	w.t.Helper()
	if _, err := w.dispatch.FlushOnce(context.Background()); err != nil {
		w.t.Fatalf("FlushOnce: %v", err)
	}
}

// eventNow is where the mark's event stands, and in how many seconds it is due.
func (w *outboxWorld) eventNow() (status string, attempts int, reason string, due float64) {
	w.t.Helper()
	if err := w.Pool.QueryRow(context.Background(), `SELECT status, attempts, last_error, extract(epoch FROM next_attempt_at - now())::float8
		FROM analytics_processing_events WHERE event_id = $1`, w.event).Scan(&status, &attempts, &reason, &due); err != nil {
		w.t.Fatal(err)
	}
	return status, attempts, reason, due
}

// mastery is the learner's kept score on the topic; -1 when none is kept.
func (w *outboxWorld) mastery() float64 {
	w.t.Helper()
	var score float64
	err := w.Pool.QueryRow(context.Background(), `SELECT weighted_mastery_score::float8 FROM learner_skill_mastery WHERE learner_id = $1 AND skill_code = $2`,
		w.learner, w.skill).Scan(&score)
	if errors.Is(err, pgx.ErrNoRows) {
		return -1
	}
	if err != nil {
		w.t.Fatal(err)
	}
	return score
}

func TestAMarkedAssignmentUpdatesTheSkillTreeWithNobodyOpeningIt(t *testing.T) {
	w := newOutboxWorld(t)
	w.flush()
	if status, _, reason, _ := w.eventNow(); status != "processed" || reason != "" {
		t.Errorf("the mark's event is %s (%q)", status, reason)
	}
	if got := w.mastery(); got != 90 {
		t.Errorf("mastery kept from 18 of 20 = %v, want 90", got)
	}

	// The old event sent again after a correction: the records decide, so the old mark does not come back.
	w.run(`UPDATE grading_graderecord SET score = 10 WHERE submission_id = $1`, w.submission)
	w.run(`UPDATE analytics_processing_events SET status = 'pending', payload = '{"score": 18, "max_score": 20}' WHERE event_id = $1`, w.event)
	w.flush()
	if got := w.mastery(); got != 50 {
		t.Errorf("mastery after the correction to 10 of 20 = %v, want 50", got)
	}
}

// What a parent reads as mastered in a term, and how a learner's week moved, come from this history.
func TestEachChangeOfMasteryIsKeptOnceWithWhenItCame(t *testing.T) {
	w := newOutboxWorld(t)
	history := func() string {
		t.Helper()
		var all string
		if err := w.Pool.QueryRow(context.Background(), `SELECT coalesce(string_agg(format('%s:%s>%s:%s@%s', coalesce(previous_status, '-'), coalesce(previous_score::int::text, '-'),
			updated_status, updated_score::int, round(extract(epoch FROM now() - recorded_at) / 86400)), ' ' ORDER BY id), '')
			FROM learner_mastery_history WHERE learner_id = $1 AND skill_code = $2`, w.learner, w.skill).Scan(&all); err != nil {
			t.Fatal(err)
		}
		return all
	}
	again := func() {
		t.Helper()
		w.run(`UPDATE analytics_processing_events SET status = 'pending' WHERE event_id = $1`, w.event)
		w.flush()
	}
	// Work of a hundred days ago worked out for the first time was mastered then, not today.
	w.run(`UPDATE assessments_submission SET submitted_at = now() - interval '100 days' WHERE id = $1`, w.submission)
	w.flush()
	first := "-:->mastered:90@100"
	if got := history(); got != first {
		t.Errorf("the first calculation is kept as %q, want %q", got, first)
	}
	again()
	if got := history(); got != first {
		t.Errorf("a calculation that changed nothing is kept: %q", got)
	}
	// A correction of that work changes the mastery today.
	w.run(`UPDATE grading_graderecord SET score = 10 WHERE submission_id = $1`, w.submission)
	again()
	if got, want := history(), first+" mastered:90>developing:50@0"; got != want {
		t.Errorf("after the correction the history is %q, want %q", got, want)
	}
}

func TestAMarkChangedWhileItsEventIsWorkedOutStaysWaiting(t *testing.T) {
	w := newOutboxWorld(t)
	w.during = func() {
		_, _ = w.Pool.Exec(context.Background(), `UPDATE grading_graderecord SET score = 12 WHERE submission_id = $1`, w.submission)
		_, _ = w.Pool.Exec(context.Background(), `UPDATE analytics_processing_events SET revision = revision + 1 WHERE event_id = $1`, w.event)
	}
	w.flush()
	if status, _, _, _ := w.eventNow(); status != "pending" {
		t.Errorf("the event is %s, though its mark changed after it was read", status)
	}
	w.during = nil
	w.flush()
	if status, _, _, _ := w.eventNow(); status != "processed" {
		t.Errorf("the event is %s on the next pass", status)
	}
	if got := w.mastery(); got != 60 {
		t.Errorf("mastery = %v, want the changed mark's 60", got)
	}
}

// A school's teachers mark together, so far more waits than one pass takes. Each pass used to be followed by a wait.
func TestManyMarksAreWorkedOutWithoutWaitingBetweenPasses(t *testing.T) {
	w := newOutboxWorld(t)
	more := outboxBatchSize*2 + 5
	w.run(`INSERT INTO analytics_processing_events (event_id, event_type, learner_id, assessment_id, status)
		SELECT $1 || '-more-' || g, 'assignment_graded', $2, 'x', 'pending' FROM generate_series(1, $3::int) g`, w.event, w.learner, more)
	waiting := func() int64 {
		return w.id(`SELECT count(*) FROM analytics_processing_events WHERE learner_id = $1 AND status = 'pending'`, w.learner)
	}
	if n, err := w.dispatch.Drain(t.Context()); err != nil || n < more+1 || waiting() != 0 {
		t.Errorf("worked out %d of %d (%v), %d still waiting", n, more+1, err, waiting())
	}

	// With Python down it stops at once: the next look is a tick away.
	w.set(true, false)
	w.run(`UPDATE analytics_processing_events SET status = 'pending', next_attempt_at = now() WHERE learner_id = $1`, w.learner)
	before := w.calls
	if n, err := w.dispatch.Drain(t.Context()); err != nil || n != 0 || w.calls-before > maxPassFailures {
		t.Errorf("with Python down: %d worked out (%v) in %d calls", n, err, w.calls-before)
	}
}

func TestAMarkIsNeverLostToALongOutage(t *testing.T) {
	w := newOutboxWorld(t)
	w.set(true, false)
	var waits []float64
	for range 12 {
		w.flush()
		status, _, reason, due := w.eventNow()
		if status != "pending" || reason == "" {
			t.Fatalf("while Python is down the event is %s (%q)", status, reason)
		}
		waits = append(waits, due)
		w.run(`UPDATE analytics_processing_events SET next_attempt_at = now() WHERE event_id = $1`, w.event)
	}
	if first, last := waits[0], waits[len(waits)-1]; first > 15 || last < 290 || last > 300 {
		t.Errorf("it waits %v seconds between tries, want 15 rising to 300", waits)
	}
	w.set(false, false)
	w.flush()
	if status, _, _, _ := w.eventNow(); status != "processed" || w.mastery() != 90 {
		t.Errorf("once Python is back the event is %s and mastery %v", status, w.mastery())
	}
}

func TestAnEventPythonRefusesIsSetAsideWithTheReason(t *testing.T) {
	w := newOutboxWorld(t)
	w.set(false, true)
	w.flush()
	if status, attempts, reason, _ := w.eventNow(); status != "quarantined" || attempts != 1 || !strings.Contains(reason, "cannot read this") {
		t.Errorf("the refused event is %s after %d tries (%q)", status, attempts, reason)
	}
}

// Maple's staff see on System Operations that marks have waited too long, once, and that it is over.
func TestAnOutageOpensOneIncidentAndEndsIt(t *testing.T) {
	w := newOutboxWorld(t)
	incidents := func() string {
		t.Helper()
		rows, err := w.Pool.Query(context.Background(), `SELECT i.status || ':' || i.ref || ':' || (SELECT count(*) FROM command_ops_incident_steps s WHERE s.incident_id = i.id)
			FROM command_ops_incidents i WHERE i.service = $1 ORDER BY i.id`, analyticsService)
		if err != nil {
			t.Fatal(err)
		}
		all, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			t.Fatal(err)
		}
		return strings.Join(all, " ")
	}
	w.set(true, false)
	w.flush()
	if got := incidents(); got != "" {
		t.Errorf("an event that has just failed once opened %q", got)
	}
	w.run(`UPDATE analytics_processing_events SET occurred_at = now() - interval '11 minutes', next_attempt_at = now() WHERE event_id = $1`, w.event)
	w.flush()
	w.flush()
	if got := incidents(); !strings.HasPrefix(got, "Investigating:INC-") || strings.Contains(got, " ") {
		t.Errorf("after eleven minutes the incidents are %q, want one open", got)
	}
	w.set(false, false)
	w.run(`UPDATE analytics_processing_events SET next_attempt_at = now() WHERE event_id = $1`, w.event)
	w.flush()
	if got := incidents(); !strings.HasPrefix(got, "Resolved:INC-") || !strings.HasSuffix(got, ":1") {
		t.Errorf("once Python is back the incidents are %q, want it resolved with one step", got)
	}
}
