package examreg

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Registration Confirmed (mockup 14): the candidate's own papers from the timetable Maple checked, and the
// confirmation to keep, which exists only once the school has recorded the board's evidence.
func TestTheConfirmationWaitsForTheBoardsEvidenceAndListsTheCandidatesPapers(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	t.Cleanup(func() {
		_, _ = s.w.Pool.Exec(context.Background(), `DELETE FROM national_exam_papers WHERE verified_by = $1`, s.admin)
	})
	if code, res := s.offer(t, s.centre, s.registrar, 5); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	day := func(d int) string { return fmt.Sprintf("%d-05-%02d", s.year, d) }
	table := map[string]any{"exam": "UCE", "year": s.year, "source_url": "https://uneb.ac.ug/", "verified_on": time.Now().Format(time.DateOnly),
		"papers": []map[string]any{
			{"subject": "MATH", "name": "Mathematics", "sits_on": day(12), "starts": "14:00", "minutes": 150},
			{"subject": "ENG", "name": "English", "sits_on": day(10), "starts": "09:00", "minutes": 180},
			{"subject": "ART", "name": "Art and Design", "sits_on": day(11), "starts": "09:00", "minutes": 180},
		}}
	if code, _ := s.w.Call(s.learner, http.MethodPut, examsURL+"timetable/", table); code != http.StatusForbidden {
		t.Errorf("only Maple's administrators set the timetable: %d", code)
	}
	for name, papers := range map[string][]map[string]any{
		"no papers":           {},
		"a paper with no day": {{"subject": "ENG", "name": "English", "sits_on": "", "starts": "09:00", "minutes": 180}},
		"a clock past 24":     {{"subject": "ENG", "name": "English", "sits_on": day(10), "starts": "25:00", "minutes": 180}},
		"another year's day":  {{"subject": "ENG", "name": "English", "sits_on": fmt.Sprintf("%d-05-10", s.year+1), "starts": "09:00", "minutes": 180}},
		"the same paper twice": {{"subject": "ENG", "name": "English", "sits_on": day(10), "starts": "09:00", "minutes": 180},
			{"subject": "ENG", "name": "English", "sits_on": day(11), "starts": "09:00", "minutes": 180}},
	} {
		wrong := map[string]any{"exam": "UCE", "year": s.year, "source_url": "https://uneb.ac.ug/", "verified_on": day(1), "papers": papers}
		if code, res := s.w.Call(s.admin, http.MethodPut, examsURL+"timetable/", wrong); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, res)
		}
	}
	for range 2 { // Setting it again replaces it.
		if code, res := s.w.Call(s.admin, http.MethodPut, examsURL+"timetable/", table); code != http.StatusOK || res["papers"] != float64(3) {
			t.Fatalf("timetable: %d %v", code, res)
		}
	}

	app := id(s.draft(t, s.learner)["id"])
	url := fmt.Sprintf("%s%d/", appsURL, app)
	_, _ = s.upload(t, s.learner, app, "ple")
	s.choose(t, s.learner, app)
	code, res := s.w.Call(s.learner, http.MethodGet, url+"timetable/", nil)
	papers, _ := res["papers"].([]any)
	if code != http.StatusOK || len(papers) != 2 {
		t.Fatalf("the papers of the subjects she takes: %d %v", code, res)
	}
	if first := papers[0].(map[string]any); first["name"] != "English" || first["sits_on"] != day(10) || first["starts"] != "09:00" || first["ends"] != "12:00" || first["minutes"] != float64(180) {
		t.Errorf("the first paper first: %v", first)
	}
	if last := papers[1].(map[string]any); last["ends"] != "16:30" {
		t.Errorf("when it ends: %v", last)
	}
	if code, _ := s.w.Call(s.second, http.MethodGet, url+"timetable/", nil); code != http.StatusNotFound {
		t.Errorf("another learner's application isn't found: %d", code)
	}

	pdf := func(user int64) (int, string) {
		return s.w.Raw(user, httptest.NewRequest(http.MethodGet, url+"confirmation/", nil))
	}
	if code, res := s.w.Call(s.learner, http.MethodPost, url+"submit/", declared); code != http.StatusOK {
		t.Fatalf("submit: %d %v", code, res)
	}
	s.openDocs(t, s.registrar, s.centre, app)
	for _, step := range []string{"accept", "verified", "official_pending"} {
		if code, _ := pdf(s.learner); code != http.StatusConflict {
			t.Errorf("there is no confirmation before the board's evidence: %d", code)
		}
		if step == "verified" { // Her originals are checked at the visit she booked.
			at := time.Now().Add(72 * time.Hour).UTC().Truncate(time.Hour)
			code, slot := s.w.Call(s.registrar, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/exam-centre/slots/", s.centre),
				map[string]any{"starts_at": at.Format(time.RFC3339), "ends_at": at.Add(30 * time.Minute).Format(time.RFC3339), "places": 1, "location": "Admin block", "office": "Exam office"})
			if code != http.StatusCreated {
				t.Fatalf("slot: %d %v", code, slot)
			}
			if code, res := s.w.Call(s.learner, http.MethodPost, url+"appointments/", map[string]any{"slot": id(slot["id"])}); code != http.StatusOK {
				t.Fatalf("book: %d %v", code, res)
			}
			s.checkVisit(t, app)
		}
		if code, res := s.act(s.registrar, s.centre, app, step, nil); code != http.StatusOK {
			t.Fatalf("%s: %d %v", step, code, res)
		}
	}
	s.evidence(t, app)
	if code, res := s.act(s.registrar, s.centre, app, "confirm", map[string]any{"evidence_kind": "index_number", "evidence_ref": "U0421/031", "evidence_on": time.Now().Format(time.DateOnly), "registration_centre": s.number(), "sitting_centre": s.number()}); code != http.StatusOK {
		t.Fatalf("confirm: %d %v", code, res)
	}
	code, body := pdf(s.learner)
	for _, want := range []string{"REGISTRATION CONFIRMED", "U0421/031", "Candidate number", "English", "09:00", "does not admit"} {
		if code != http.StatusOK || !strings.Contains(body, want) {
			t.Errorf("the confirmation says %q: %d", want, code)
		}
	}
	if strings.Contains(body, "Art and Design") {
		t.Error("only her own papers")
	}
	if code, _ := pdf(s.second); code != http.StatusNotFound {
		t.Errorf("another learner can't have it: %d", code)
	}
}
