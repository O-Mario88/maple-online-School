package learning

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// Edwin, 2 Jan 2027: "bring them back". Show Model Answer was a switch nothing read; now the teacher writes the answer,
// and only people who teach can read it with the work.
func TestAModelAnswerIsReadWithTheWorkOnlyByStaff(t *testing.T) {
	w := newWorld(t)
	school := w.school("Model School")
	teacher := w.person("teacher", "subject_teacher", school)
	learner, parent := w.person("student", "student", school), w.person("parent", "", 0)
	w.linkParent(parent, learner, "approved")
	space := w.class(teacher, school, learner)
	const answer = "Divide the profit by the cost, then multiply by 100."
	body := with(workFor(true, []int64{space}, nil), map[string]any{"model_answer": "  " + answer + "\n", "originality_check": true})

	code, set := w.call(teacher, http.MethodPost, assessmentsURL, body)
	if code != http.StatusCreated || set["model_answer"] != answer {
		t.Fatalf("set the work: %d %v", code, set["model_answer"])
	}
	id := idOf(set)
	if _, out := w.call(teacher, http.MethodGet, workURL(id, ""), nil); out["model_answer"] != answer || out["originality_check"] != true {
		t.Errorf("its teacher reads %v, compared %v", out["model_answer"], out["originality_check"])
	}
	for name, who := range map[string]int64{"the learner": learner, "the parent": parent} {
		for _, url := range []string{workURL(id, ""), assessmentsURL} {
			code, out := w.call(who, http.MethodGet, url, nil)
			raw, err := json.Marshal(out)
			if err != nil {
				t.Fatal(err)
			}
			if code != http.StatusOK || !strings.Contains(string(raw), fmt.Sprintf(`"id":%d`, id)) {
				t.Errorf("%s opens %s: %d %s", name, url, code, raw)
			}
			if strings.Contains(string(raw), "model_answer") || strings.Contains(string(raw), "originality_check") || strings.Contains(string(raw), "Divide the profit") {
				t.Errorf("%s was sent the model answer by %s: %s", name, url, raw)
			}
		}
	}

	// It can be put right after work has come in, and that tells nobody.
	w.handIn(id, learner)
	before := len(w.notes(learner))
	code, out := w.call(teacher, http.MethodPatch, workURL(id, ""), with(body, map[string]any{"model_answer": "Profit ÷ cost × 100."}))
	if code != http.StatusOK || out["model_answer"] != "Profit ÷ cost × 100." {
		t.Errorf("change the model answer: %d %v", code, out)
	}
	if got := len(w.notes(learner)); got != before {
		t.Errorf("changing the model answer told the learner %d more things", got-before)
	}
	if code, out := w.call(teacher, http.MethodPost, assessmentsURL, with(body, map[string]any{"model_answer": strings.Repeat("a", maxModelAnswer+1)})); code != http.StatusBadRequest {
		t.Errorf("a model answer with no end was taken: %d %v", code, out)
	}
}
