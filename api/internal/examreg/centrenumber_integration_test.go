package examreg

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// A school becomes an examination centre by giving its centre number at onboarding (Edwin, 21 Dec 2026): it takes
// candidates with nothing else set up, and says nothing it hasn't been told, like how many places it has.
func TestACentreWithOnlyItsNumberTakesCandidates(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	c := centreIn(t, s.centresOf(t, s.learner, ""), s.centre)
	if c["availability"] != "open" || c["capacity"] != nil || c["places_left"] != nil || c["centre_charge_ugx"] != float64(0) || c["total_fee_ugx"] != c["board_fee_ugx"] {
		t.Errorf("open, with no limit or charge made up for it: %v", c)
	}
	app := s.draft(t, s.learner)
	code, step := s.w.Call(s.learner, http.MethodGet, fmt.Sprintf("%s%d/centre/", appsURL, id(app["id"])), nil)
	if centre, _ := step["centre"].(map[string]any); code != http.StatusOK || centre["capacity"] != nil || centre["places_left"] != nil {
		t.Errorf("the application's centre: %d %v", code, step)
	}
	if code, res := s.w.Call(s.second, http.MethodPost, appsURL, map[string]any{"exam": "UCE", "year": s.year, "category": "private", "school": s.unverified}); code != http.StatusBadRequest {
		t.Errorf("a school with no centre number takes nobody: %d %v", code, res)
	}

	other := id(s.draft(t, s.second)["id"])
	if code, body := s.upload(t, s.second, other, "ple"); code != http.StatusCreated {
		t.Fatalf("upload: %d %s", code, body)
	}
	if _, err := s.w.Pool.Exec(context.Background(), `UPDATE exam_registration_applications SET status = 'submitted' WHERE id = $1`, other); err != nil {
		t.Fatal(err)
	}
	s.openDocs(t, s.registrar, s.centre, other)
	if code, res := s.act(s.registrar, s.centre, other, "accept", nil); code != http.StatusOK {
		t.Fatalf("accept with no limit set: %d %v", code, res)
	}
	code, queue := s.w.Call(s.registrar, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/exam-applications/?exam=UCE&year=%d", s.centre, s.year), nil)
	if places, _ := queue["places"].(map[string]any); code != http.StatusOK || places["capacity"] != nil || places["taken"] != float64(1) {
		t.Errorf("the queue's places: %d %v", code, queue["places"])
	}
}

func TestPlacesCantFallBelowTheCandidatesAccepted(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, _ := s.offer(t, s.centre, s.registrar, 2); code != http.StatusOK {
		t.Fatal(code)
	}
	app := id(s.draft(t, s.learner)["id"])
	if _, err := s.w.Pool.Exec(context.Background(), `UPDATE exam_registration_applications SET status = 'accepted' WHERE id = $1`, app); err != nil {
		t.Fatal(err)
	}
	if code, res := s.offer(t, s.centre, s.registrar, 0); code != http.StatusConflict {
		t.Errorf("a place is held: %d %v", code, res)
	}
}
