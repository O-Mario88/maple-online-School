package practice

import (
	"fmt"
	"net/http"
	"testing"
)

// Acceptance audit A45: a finished paper could not be opened again, and a withdrawn one said there was no such paper.
func TestAFinishedPaperOpensAgainWithItsAnswersMarksAndSolutions(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2023, 4, true)
	other := p.student("student", p.w.School("Other School"))
	_, kept := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), map[string]any{"answers": map[string]int{"1": 2, "2": 0}, "completed": true})
	url := fmt.Sprintf("%s%.0f/", attemptsURL(id), kept["id"])

	code, out := p.w.Call(p.learner, http.MethodGet, url, nil)
	if code != http.StatusOK {
		t.Fatalf("open it again: %d %v", code, out)
	}
	attempt, answers := out["attempt"].(map[string]any), out["answers"].(map[string]any)
	if attempt["score"] != float64(1) || attempt["out_of"] != float64(4) || attempt["withdrawn"] != false || answers["1"] != float64(2) || answers["2"] != float64(0) {
		t.Errorf("the sitting: %v %v", attempt, answers)
	}
	for _, q := range out["paper"].(map[string]any)["questions"].([]any) {
		if q.(map[string]any)["solution"] == nil {
			t.Errorf("a finished paper keeps a solution back: %v", q)
		}
	}
	if code, _ := p.w.Call(other, http.MethodGet, url, nil); code != http.StatusNotFound {
		t.Errorf("another learner opens it: %d", code)
	}
}

func TestASittingOnAWithdrawnPaperKeepsItsAnswersAndSaysSo(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2022, 3, true)
	_, kept := p.w.Call(p.learner, http.MethodPost, attemptsURL(id), map[string]any{"answers": map[string]int{"1": 2}, "completed": false})
	url := fmt.Sprintf("%s%.0f/", attemptsURL(id), kept["id"])
	if code, out := p.w.Call(p.learner, http.MethodGet, url, nil); code != http.StatusConflict || out["code"] != "not_finished" {
		t.Errorf("a sitting under way: %d %v", code, out)
	}
	if _, err := p.w.Pool.Exec(t.Context(), `UPDATE practice_papers SET published = false WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	row := p.record(p.learner)["attempts"].([]any)[0].(map[string]any)
	if row["withdrawn"] != true || row["withdrawn_at"] == nil {
		t.Errorf("the record: %v", row)
	}
	code, out := p.w.Call(p.learner, http.MethodGet, url, nil)
	if code != http.StatusOK || out["answers"].(map[string]any)["1"] != float64(2) {
		t.Fatalf("its answers: %d %v", code, out)
	}
	for i, q := range out["paper"].(map[string]any)["questions"].([]any) {
		if open := q.(map[string]any)["solution"] != nil; open != (i == 0) {
			t.Errorf("question %d open %v: only the one checked is", i+1, open)
		}
	}
}

func TestAFlagIsKeptAsItIsPut(t *testing.T) {
	p := newPracticeWorld(t)
	id := p.paper("test-uce", 2021, 3, true)
	place := fmt.Sprintf("%s%d/place/", listURL, id)
	at := map[string]any{"current": 2, "flagged": []int{1}}
	if code, out := p.w.Call(p.learner, http.MethodPut, place, at); code != http.StatusConflict || out["code"] != "no_sitting" {
		t.Errorf("with no sitting: %d %v", code, out)
	}
	p.w.Call(p.learner, http.MethodPost, fmt.Sprintf("%s%d/mock/", listURL, id), nil)
	if code, out := p.w.Call(p.learner, http.MethodPut, place, map[string]any{"flagged": []int{9}}); code != http.StatusBadRequest {
		t.Errorf("a question not on the paper: %d %v", code, out)
	}
	if code, out := p.w.Call(p.learner, http.MethodPut, place, at); code != http.StatusNoContent {
		t.Fatalf("keep the place: %d %v", code, out)
	}
	_, paper := p.w.Call(p.learner, http.MethodGet, fmt.Sprintf("%s%d/", listURL, id), nil)
	resume := paper["resume"].(map[string]any)
	if resume["current"] != float64(2) || len(resume["flagged"].([]any)) != 1 {
		t.Errorf("the place after a reload: %v", resume)
	}
}
