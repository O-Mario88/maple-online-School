package subjects

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/jackc/pgx/v5"
)

// marksOf is a learner's marks by outcome over every try at the exercise.
func (sw setWorld) marksOf(t *testing.T, learner int64) map[int64]string {
	t.Helper()
	rows, err := sw.w.Pool.Query(context.Background(), `SELECT o.outcome_id, sum(o.marks) || ' of ' || sum(o.max_marks) FROM exercise_attempt_outcomes o
		JOIN exercise_attempts a ON a.id = o.attempt_id WHERE a.exercise_id = $1 AND a.learner_id = $2 GROUP BY 1`, sw.exercise, learner)
	if err != nil {
		t.Fatal(err)
	}
	out := map[int64]string{}
	var id int64
	var marks string
	if _, err := pgx.ForEachRow(rows, []any{&id, &marks}, func() error { out[id] = marks; return nil }); err != nil {
		t.Fatal(err)
	}
	return out
}

// The outcome a question practises is a person's word, never a guess (Edwin's brief of 1 January 2027: "Every assessment
// question must be mapped to its relevant curriculum outcomes wherever applicable").
func TestConfirmingWhatEachQuestionPractisesRereadsPastTriesAndChangesNoScore(t *testing.T) {
	sw := newSetWorld(t)
	sw.try(t, sw.learner, 100)
	score := sw.scalar(`SELECT score FROM exercise_attempts WHERE exercise_id = $1`, sw.exercise)
	if got := sw.marksOf(t, sw.learner); got[sw.explains] != "0 of 2" {
		t.Fatalf("the wrong sum is on its own outcome: %v", got)
	}
	path := fmt.Sprintf("exercises/%d/outcomes/", sw.exercise)
	in := func(own int64, last any) map[string]any {
		qs := make([]any, len(sw.questions))
		for i, id := range sw.questions {
			qs[i] = map[string]any{"id": json.Number(id), "outcome_id": nil}
		}
		qs[len(qs)-1].(map[string]any)["outcome_id"] = last
		return map[string]any{"outcome_id": own, "questions": qs}
	}

	code, out := sw.staff(sw.teacher2, http.MethodPut, path, in(sw.outcomes[0], sw.explains))
	if code != http.StatusOK || out["outcomes_checked_at"] == nil || out["outcomes_checked_by"] == "" {
		t.Fatalf("confirm = %d %v", code, out)
	}
	if got := sw.marksOf(t, sw.learner); got[sw.explains] != "2 of 2" || got[sw.outcomes[0]] != "4 of 6" {
		t.Errorf("the try is read by the outcomes confirmed: %v", got)
	}
	if now := sw.scalar(`SELECT score FROM exercise_attempts WHERE exercise_id = $1`, sw.exercise); now != score {
		t.Errorf("no score changes: %d, was %d", now, score)
	}
	if n := sw.scalar(`SELECT count(*) FROM analytics_processing_events WHERE learner_id = $1 AND status = 'pending'`, sw.learner); n != 1 {
		t.Errorf("the learner's mastery is worked out again: %d events", n)
	}
	if n := sw.scalar(`SELECT count(*) FROM resource_alignment_events WHERE resource_kind = 'exercises' AND resource_ref = $1 AND actor_id = $2
		AND (detail #>> '{before,outcome_id}')::bigint = $3`, fmt.Sprint(sw.exercise), sw.teacher2, sw.outcomes[0]); n != 1 {
		t.Errorf("who changed it, and what it was, are kept: %d", n)
	}

	for what, body := range map[string]map[string]any{
		"another topic's outcome":         in(sw.outcomes[1], nil),
		"a question's from another topic": in(sw.outcomes[0], sw.outcomes[1]),
		"no outcome":                      in(0, nil),
		"a question left out":             {"outcome_id": sw.outcomes[0], "questions": in(sw.outcomes[0], nil)["questions"].([]any)[1:]},
	} {
		if code, out := sw.staff(sw.teacher2, http.MethodPut, path, body); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", what, code, out)
		}
	}
	if code, _ := sw.staff(sw.outsider, http.MethodPut, path, in(sw.outcomes[0], nil)); code != http.StatusNotFound {
		t.Errorf("another school's teacher = %d, want 404", code)
	}

	sw.exec(`UPDATE exercises SET origin = 'maple', institution_id = NULL WHERE id = $1`, sw.exercise)
	if code, _ := sw.staff(sw.teacher2, http.MethodPut, path, in(sw.outcomes[0], nil)); code != http.StatusNotFound {
		t.Errorf("a teacher on Maple's exercise = %d, want 404", code)
	}
	admin := sw.w.Person("admin", "", 0)
	if code, out := sw.staff(admin, http.MethodPut, path, in(sw.outcomes[0], nil)); code != http.StatusOK {
		t.Errorf("Maple's admin = %d %v", code, out)
	}
}
