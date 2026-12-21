package examreg

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
)

// ugandaS4Core are the seven subjects every Lower Secondary learner takes into UCE (the curriculum's S4 compulsory
// subjects).
var ugandaS4Core = []string{"BIO", "CHE", "ENG", "GEO", "HPE", "MATH", "PHY"}

// choose saves a combination UCE accepts: the compulsory subjects and one elective.
func (s world) choose(t *testing.T, learner, app int64) {
	t.Helper()
	if code, res := s.w.Call(learner, http.MethodPatch, fmt.Sprintf("%s%d/", appsURL, app),
		map[string]any{"subjects": append(slices.Clone(ugandaS4Core), "ICT")}); code != http.StatusOK {
		t.Fatalf("subjects: %d %v", code, res)
	}
}

func codesOf(list any) []string {
	var out []string
	for _, v := range list.([]any) {
		out = append(out, v.(map[string]any)["code"].(string))
	}
	return out
}

func subjectOf(list any, code string) map[string]any {
	for _, v := range list.([]any) {
		if m := v.(map[string]any); m["code"] == code {
			return m
		}
	}
	return nil
}

// The application's Subjects step (mockup 08): the examination's subjects come from the curriculum's class for it,
// with its compulsory subjects and elective limits, and the centre's practicals; the server holds a candidate to
// them before they move on or send the application.
func TestTheSubjectsStepFollowsTheExaminationsClassAndTheCentresPracticals(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.w.Call(s.registrar, http.MethodPut, fmt.Sprintf("/api/v1/schools/%d/exam-centre/offers/", s.centre),
		map[string]any{"exam": "UCE", "year": s.year, "capacity": 10, "centre_charge_ugx": 30000, "practical_subjects": []string{"bio", "CHE", "ICT"}}); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	app := id(s.draft(t, s.learner)["id"])
	appURL := fmt.Sprintf("%s%d/", appsURL, app)

	if code, _ := s.w.Call(s.second, http.MethodGet, appURL+"subjects/", nil); code != http.StatusNotFound {
		t.Errorf("another learner can't read it: %d", code)
	}
	code, step := s.w.Call(s.learner, http.MethodGet, appURL+"subjects/", nil)
	if code != http.StatusOK {
		t.Fatalf("subjects: %d %v", code, step)
	}
	if step["class_name"] != "S4" || step["candidate_category"] != "private" || step["exam"] != "UCE" {
		t.Errorf("UCE is S4's examination, for a private candidate: %v", step)
	}
	core := codesOf(step["core"])
	slices.Sort(core)
	if !slices.Equal(core, ugandaS4Core) {
		t.Errorf("the seven compulsory subjects: %v", core)
	}
	electives := codesOf(step["electives"])
	if !slices.Contains(electives, "ICT") || slices.Contains(electives, "GSC") || slices.Contains(electives, "SGN") || slices.Contains(electives, "ENG") {
		t.Errorf("the electives, without the alternatives a school arranges: %v", electives)
	}
	if g := subjectOf(step["electives"], "ICT")["group"]; g != "Practical (pre-vocational)" {
		t.Errorf("an elective's group: %v", g)
	}
	if id(step["min_electives"]) != 1 || id(step["max_electives"]) != 2 {
		t.Errorf("one or two electives at S4: %v %v", step["min_electives"], step["max_electives"])
	}
	for code, want := range map[string]string{"BIO": "available", "PHY": "unavailable", "ENG": "", "ICT": "available"} {
		if got := subjectOf(append(step["core"].([]any), step["electives"].([]any)...), code)["practical"]; got != want {
			t.Errorf("%s practical: %v, want %q", code, got, want)
		}
	}
	if step["problem"] == "" {
		t.Errorf("nothing chosen yet is a problem: %v", step)
	}

	if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, map[string]any{"subjects": []string{"XYZ"}}); code != http.StatusBadRequest {
		t.Errorf("only the examination's subjects: %d %v", code, res)
	}
	partial := []string{"ENG", "MATH"}
	if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, map[string]any{"subjects": partial}); code != http.StatusOK {
		t.Errorf("an unfinished choice saves as a draft: %d %v", code, res)
	}
	if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, map[string]any{"subjects": partial, "draft_step": "documents"}); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(res["detail"]), "Chemistry") {
		t.Errorf("can't move on without the compulsory subjects: %d %v", code, res)
	}
	three := append(slices.Clone(ugandaS4Core), "ICT", "LIT", "FRE")
	if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, map[string]any{"subjects": three, "draft_step": "documents"}); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(res["detail"]), "elective") {
		t.Errorf("at most two electives: %d %v", code, res)
	}
	if code, _ := s.upload(t, s.learner, app, "ple"); code != http.StatusCreated {
		t.Fatalf("upload")
	}
	if code, res := s.w.Call(s.learner, http.MethodPost, appURL+"submit/", declared); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(res["detail"]), "Chemistry") {
		t.Errorf("an application isn't sent with an unfinished choice: %d %v", code, res)
	}

	// The centre can't run the Physics practical, which every UCE candidate needs.
	valid := append(slices.Clone(ugandaS4Core), "ICT")
	if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, map[string]any{"subjects": valid, "draft_step": "documents"}); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(res["detail"]), "Physics") {
		t.Errorf("a practical the centre can't run: %d %v", code, res)
	}
	if code, res := s.w.Call(s.registrar, http.MethodPut, fmt.Sprintf("/api/v1/schools/%d/exam-centre/offers/", s.centre),
		map[string]any{"exam": "UCE", "year": s.year, "capacity": 10, "centre_charge_ugx": 30000, "practical_subjects": []string{"BIO", "CHE", "PHY", "ICT"}}); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, map[string]any{"subjects": valid, "draft_step": "documents",
		"academic": map[string]any{"completed_level": "Lower Secondary (S.3)", "completed_year": "2025", "completed_result": "Satisfactory"}}); code != http.StatusOK || res["draft_step"] != "documents" {
		t.Fatalf("a valid choice moves on: %d %v", code, res)
	}
	if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, map[string]any{"academic": map[string]any{"class": "S4"}}); code != http.StatusOK {
		t.Fatalf("school history: %d %v", code, res)
	}
	code, step = s.w.Call(s.learner, http.MethodGet, appURL+"subjects/", nil)
	if code != http.StatusOK || step["problem"] != "" || len(step["chosen"].([]any)) != 8 {
		t.Errorf("the saved choice is eligible: %d %v", code, step)
	}
	history, _ := step["history"].(map[string]any)
	if history["level"] != "Lower Secondary (S.3)" || history["year"] != "2025" || history["result"] != "Satisfactory" {
		t.Errorf("the academic history, kept when the school history is saved again: %v", history)
	}
	if code, res := s.w.Call(s.learner, http.MethodPost, appURL+"submit/", declared); code != http.StatusOK {
		t.Errorf("submit: %d %v", code, res)
	}
}
