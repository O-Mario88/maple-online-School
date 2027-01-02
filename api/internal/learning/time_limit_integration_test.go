package learning

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

// A learner opens timed work by starting it, so its words reach neither them nor their parent any other way before that.
func TestTimedWorkKeepsItsWordsUntilItIsStarted(t *testing.T) {
	w := newWorld(t)
	school := w.school("Timed School")
	teacher := w.person("teacher", "subject_teacher", school)
	learner, other, parent := w.person("student", "student", school), w.person("student", "student", school), w.person("parent", "", 0)
	w.linkParent(parent, learner, "approved")
	space := w.class(teacher, school, learner, other)
	body := with(workFor(true, []int64{space}, nil), map[string]any{"instructions": "Find the area of the garden.", "time_limit_minutes": 45})
	for _, wrong := range []any{4, 301, -1} {
		if code, out := w.call(teacher, http.MethodPost, assessmentsURL, with(body, map[string]any{"time_limit_minutes": wrong})); code != http.StatusBadRequest {
			t.Errorf("a limit of %v minutes was taken: %d %v", wrong, code, out)
		}
	}
	code, set := w.call(teacher, http.MethodPost, assessmentsURL, body)
	if code != http.StatusCreated || set["time_limit_minutes"] != 45.0 {
		t.Fatalf("set timed work: %d %v", code, set)
	}
	id := idOf(set)
	reads := func(who int64, url string) string {
		code, out := w.call(who, http.MethodGet, url, nil)
		raw, err := json.Marshal(out)
		if code != http.StatusOK || err != nil {
			t.Fatalf("open %s: %d %v", url, code, err)
		}
		return string(raw)
	}
	for _, url := range []string{workURL(id, ""), assessmentsURL} {
		for name, who := range map[string]int64{"the learner": learner, "the parent": parent} {
			if got := reads(who, url); strings.Contains(got, "area of the garden") || strings.Contains(got, "builder_config") || !strings.Contains(got, `"time_limit_minutes":45`) {
				t.Errorf("%s reads before the start: %s", name, got)
			}
		}
		if got := reads(teacher, url); !strings.Contains(got, "area of the garden") {
			t.Errorf("its teacher can't read it: %s", got)
		}
	}
	if code, out := w.call(learner, http.MethodPost, "/api/v1/assessments/submission/", map[string]any{"assessment": id, "answers_data": map[string]any{"text": "40"}}); code != http.StatusConflict || out["code"] != "timed" {
		t.Errorf("handed in round the clock: %d %v", code, out)
	}
	if _, err := w.pool.Exec(context.Background(), `INSERT INTO work_sittings (assessment_id, student_id, ends_at) VALUES ($1, $2, now() + interval '45 minutes')`, id, learner); err != nil {
		t.Fatal(err)
	}
	if got := reads(learner, workURL(id, "")); !strings.Contains(got, "area of the garden") {
		t.Errorf("it stays shut once started: %s", got)
	}
	if got := reads(other, workURL(id, "")); strings.Contains(got, "area of the garden") {
		t.Errorf("one learner's start opened it for another: %s", got)
	}

	// The limit can be taken off, and the learners still to hand it in are told.
	before := len(w.notes(other))
	delete(body, "time_limit_minutes")
	if code, out := w.call(teacher, http.MethodPatch, workURL(id, ""), body); code != http.StatusOK || out["time_limit_minutes"] != nil {
		t.Errorf("take the limit off: %d %v", code, out["time_limit_minutes"])
	}
	if got := len(w.notes(other)); got != before+1 {
		t.Errorf("told %d times that the time changed", got-before)
	}
	if got := reads(other, workURL(id, "")); !strings.Contains(got, "area of the garden") {
		t.Errorf("work with no limit is shut: %s", got)
	}
}
