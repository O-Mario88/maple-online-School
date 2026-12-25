package assignmentwork

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// The four steps of the learning framework in an assignment (Edwin, 24 December 2026: "it should be woven into the
// learning activities"): the learner's own understanding and plan stand beside their solution, and they look back once
// the work is marked.

const guidedGarden = `{"allow_resubmit":true,"guidance":{"mode":"guided","prompts":{"understand":"What does the fencing have to do?","reflect":"What would you check next time?"}}}`

func thinkingOf(t *testing.T, w map[string]any) map[string]any {
	t.Helper()
	out, ok := w["thinking"].(map[string]any)
	if !ok {
		t.Fatalf("the work has no steps: %v", w["thinking"])
	}
	return out
}

func steps(t *testing.T, w map[string]any) map[string]map[string]any {
	t.Helper()
	out := map[string]map[string]any{}
	for _, s := range thinkingOf(t, w)["steps"].([]any) {
		m := s.(map[string]any)
		out[m["key"].(string)] = m
	}
	return out
}

func TestAnAssignmentAsksForTheLearnersOwnThinkingFirst(t *testing.T) {
	r := newRoom(t, guidedGarden)
	s := steps(t, r.work())
	if len(s) != 4 || s["understand"]["label"] != "Understand" || s["understand"]["prompt"] != "What does the fencing have to do?" || s["plan"]["prompt"] != "" {
		t.Errorf("steps = %v", s)
	}
	if s["plan"]["open"] != true || s["reflect"]["open"] != false {
		t.Errorf("looking back waits for the marking: %v", s["reflect"])
	}

	thought := map[string]any{"understanding": "Find the largest area 40 m of fence can hold.", "plan": "Try a square and a long shape, then compare."}
	if code, body := r.Call(r.learner, http.MethodPut, r.path+"/work/", thought); code != http.StatusOK || body["status"] != "draft" {
		t.Fatalf("save = %d %v", code, body)
	}
	if code, body := r.Call(r.learner, http.MethodPut, r.path+"/work/", map[string]any{"solution": "Area is 100"}); code != http.StatusOK {
		t.Fatalf("save the solution = %d %v", code, body)
	}
	got := thinkingOf(t, r.work())
	if got["understanding"] != thought["understanding"] || got["plan"] != thought["plan"] {
		t.Errorf("a later save lost the thinking: %v", got)
	}
	if code, _ := r.Call(r.learner, http.MethodPut, r.path+"/work/", map[string]any{"plan": strings.Repeat("a", maxThought+1)}); code != http.StatusBadRequest {
		t.Errorf("a plan too long = %d", code)
	}

	// A plan is not the work: it can't be handed in alone.
	if code, _ := r.Call(r.learner, http.MethodPut, r.path+"/work/", map[string]any{"solution": ""}); code != http.StatusOK {
		t.Fatalf("clear = %d", code)
	}
	if code, body := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{}); code != http.StatusConflict || fmt.Sprint(body["missing"]) != "[work]" {
		t.Errorf("a plan alone handed in = %d %v", code, body)
	}

	if code, body := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "Area is 100"}); code != http.StatusCreated {
		t.Fatalf("hand in = %d %v", code, body)
	}
	// The teacher reads the thinking above the solution, each under its own name.
	want := "Understand: Find the largest area 40 m of fence can hold.\n\nPlan: Try a square and a long shape, then compare.\n\nArea is 100"
	if n := r.id(`SELECT count(*) FROM assessments_submission WHERE assessment_id = $1 AND answers_data->>'text' = $2
		AND answers_data->>'understanding' = $3 AND answers_data->>'support' = 'guided'`, r.assessment, want, thought["understanding"]); n != 1 {
		t.Error("the hand-in does not hold the learner's thinking")
	}
}

func TestLookingBackOpensOnceTheWorkIsMarked(t *testing.T) {
	r := newRoom(t, guidedGarden)
	look := map[string]any{"reflection": "I would draw the shape first."}
	if code, _ := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "Area is 100"}); code != http.StatusCreated {
		t.Fatalf("hand in = %d", code)
	}
	if code, body := r.Call(r.learner, http.MethodPut, r.path+"/reflection/", look); code != http.StatusConflict || body["code"] != "not_marked" {
		t.Errorf("a reflection before marking = %d %v", code, body)
	}
	r.run(`UPDATE assessments_submission SET status = 'graded' WHERE assessment_id = $1`, r.assessment)
	if s := steps(t, r.work())["reflect"]; s["open"] != true || s["prompt"] != "What would you check next time?" {
		t.Errorf("after marking = %v", s)
	}
	if code, body := r.Call(r.learner, http.MethodPut, r.path+"/reflection/", look); code != http.StatusOK || body["reflection"] != look["reflection"] {
		t.Fatalf("reflect = %d %v", code, body)
	}
	if got := thinkingOf(t, r.work())["reflection"]; got != look["reflection"] {
		t.Errorf("kept = %v", got)
	}
	// It stands apart from what was handed in.
	if n := r.id(`SELECT count(*) FROM assessments_submission WHERE assessment_id = $1 AND answers_data::text LIKE '%draw the shape%'`, r.assessment); n != 0 {
		t.Error("the reflection changed the work that was marked")
	}
	if code, _ := r.Call(r.outsider, http.MethodPut, r.path+"/reflection/", look); code != http.StatusNotFound {
		t.Errorf("another learner reflects on it = %d", code)
	}
	if code, _ := r.Call(r.learner, http.MethodPut, r.path+"/reflection/", map[string]any{"reflection": strings.Repeat("a", maxThought+1)}); code != http.StatusBadRequest {
		t.Errorf("too long = %d", code)
	}
}

func TestStartedWorkKeepsTheSupportItStartedWith(t *testing.T) {
	r := newRoom(t, guidedGarden)
	if code, _ := r.Call(r.learner, http.MethodPut, r.path+"/work/", map[string]any{"plan": "Draw it."}); code != http.StatusOK {
		t.Fatalf("save = %d", code)
	}
	r.run(`UPDATE assessments_assessment SET builder_config = '{"guidance":{"mode":"exam"}}' WHERE id = $1`, r.assessment)
	if got := thinkingOf(t, r.work())["mode"]; got != "guided" {
		t.Errorf("work begun with prompts is now %v", got)
	}
}

func TestWorkWithoutStepsStaysAsItWas(t *testing.T) {
	r := newRoom(t, `{"format":"quiz"}`)
	if got := r.work()["thinking"]; got != nil {
		t.Errorf("a quick quiz asks for a plan: %v", got)
	}
	if code, _ := r.Call(r.learner, http.MethodPut, r.path+"/work/", map[string]any{"plan": "Draw it."}); code != http.StatusBadRequest {
		t.Errorf("a plan on work that asks for none = %d", code)
	}
	if code, _ := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "Area is 100"}); code != http.StatusCreated {
		t.Fatalf("hand in = %d", code)
	}
	if n := r.id(`SELECT count(*) FROM assessments_submission WHERE assessment_id = $1 AND answers_data ?| array['understanding','plan','support']`, r.assessment); n != 0 {
		t.Error("the hand-in claims thinking nobody asked for")
	}
}
