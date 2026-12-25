package subjects

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/idempotency"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
)

// Each hand-in is kept as the learner made it (docs/learning-framework.md, section 4, step 2). Work returned for
// improvement is edited in place, so without a copy the first hand-in is gone once the learner improves it. A
// hand-in sent again with the same Idempotency-Key, as a retry after a lost answer is, gets the first answer back
// and is kept once.
func TestEachHandInIsKeptAndARetriedHandInIsKeptOnce(t *testing.T) {
	aw := newActivityWorld(t)
	// The server puts every signed-in route behind the idempotency guard (cmd/maple-api); so does this test.
	r := chi.NewRouter()
	NewHandler(aw.w.Pool, library.NewPostgresStore(aw.w.Pool), idempotency.New(aw.w.Pool).After(aw.w.Auth.RequireUser)).Mount(r)
	aw.w.Router = r

	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	path := fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/", aw.class, num(created["id"]))
	draft := func(response string) map[string]any {
		return map[string]any{"plan": "Count people per family first.", "response": response, "evidence": map[string]any{
			"data_calculations":    map[string]string{"text": "600 ÷ 40 people = 15 litres each"},
			"recommended_solution": map[string]string{"text": "Share by the number of people."}}}
	}
	handIn := func(key string) (int, map[string]any) {
		return aw.w.CallWithHeaders(aw.learner, http.MethodPost, path+"attempt/submit/", nil, map[string]string{"Idempotency-Key": key})
	}
	kept := func(view map[string]any) []map[string]any {
		work, _ := view["attempt"].(map[string]any)
		return list(work["handed_in"])
	}
	stored := func() int64 {
		return aw.scalar(`SELECT count(*) FROM activity_submissions s JOIN activity_attempts a ON a.id = s.attempt_id WHERE a.learner_id = $1`, aw.learner)
	}

	if code, body := aw.w.Call(aw.learner, http.MethodPut, path+"attempt/", draft("First answer: equal shares.")); code != http.StatusOK {
		t.Fatalf("save = %d %v", code, body)
	} else if n := len(kept(body)); n != 0 {
		t.Fatalf("a draft never handed in has %d hand-ins kept", n)
	}
	code, first := handIn("hand-in-1")
	if got := kept(first); code != http.StatusOK || len(got) != 1 || num(got[0]["number"]) != 1 || got[0]["response"] != "First answer: equal shares." {
		t.Fatalf("the first hand-in = %d, kept %v", code, got)
	}
	// The answer was lost on the way back, so the app sends the same hand-in again.
	code, again := handIn("hand-in-1")
	if got := kept(again); code != http.StatusOK || len(got) != 1 || num(again["attempt"].(map[string]any)["submissions"]) != 1 {
		t.Fatalf("the retried hand-in = %d %v, want the first answer", code, again)
	}
	if n := stored(); n != 1 {
		t.Fatalf("a hand-in sent twice is kept %d times", n)
	}

	var attempt int64
	if err := aw.w.Pool.QueryRow(t.Context(), `SELECT id FROM activity_attempts WHERE learner_id = $1`, aw.learner).Scan(&attempt); err != nil {
		t.Fatalf("the attempt: %v", err)
	}
	criteria := list(created["rubric"].(map[string]any)["criteria"])
	returned := map[string]any{"outcome": "returned", "feedback": "Share by family size, not equally.", "criteria": []map[string]any{
		{"criterion_id": num(criteria[0]["id"]), "level": "developing"}, {"criterion_id": num(criteria[1]["id"]), "level": "developing"}}}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), returned); code != http.StatusCreated {
		t.Fatalf("return = %d %v", code, body)
	}

	if code, body := aw.w.Call(aw.learner, http.MethodPut, path+"attempt/", draft("Second answer: shares by family size.")); code != http.StatusOK {
		t.Fatalf("improve = %d %v", code, body)
	} else if got := kept(body); len(got) != 1 || got[0]["response"] != "First answer: equal shares." {
		t.Fatalf("improving the work changed what was first handed in: %v", got)
	}
	code, second := handIn("hand-in-2")
	got := kept(second)
	if code != http.StatusOK || len(got) != 2 {
		t.Fatalf("the second hand-in = %d, kept %v", code, got)
	}
	if got[0]["response"] != "First answer: equal shares." || num(got[0]["number"]) != 1 ||
		got[1]["response"] != "Second answer: shares by family size." || num(got[1]["number"]) != 2 {
		t.Fatalf("the two hand-ins as kept = %v", got)
	}
	if num(got[1]["revision"]) <= num(got[0]["revision"]) {
		t.Errorf("the second hand-in's revision %v is not after the first's %v", got[1]["revision"], got[0]["revision"])
	}

	// The teacher who assesses the work reads both; a teacher of another school reads neither.
	code, forTeacher := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil)
	if both := list(forTeacher["handed_in"]); code != http.StatusOK || len(both) != 2 || both[0]["response"] != "First answer: equal shares." {
		t.Fatalf("the teacher's view of the hand-ins = %d %v", code, forTeacher["handed_in"])
	}
	if code, _ := aw.staff(aw.outsider, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher opening the work = %d", code)
	}
	if n := stored(); n != 2 {
		t.Errorf("hand-ins kept = %d, want 2", n)
	}
}
