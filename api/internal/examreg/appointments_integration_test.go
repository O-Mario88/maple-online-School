package examreg

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Booking the visit (mockup 12): an accepted learner sees the centre's times to come, which of them still have a
// place, and the one they hold.
func TestAnAcceptedLearnerSeesTheCentresTimesAndTheirPlaces(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 5); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	start := time.Now().Add(72 * time.Hour).UTC().Truncate(time.Hour)
	slots := []int64{}
	for i := range 2 {
		at := start.Add(time.Duration(i) * time.Hour)
		code, slot := s.w.Call(s.registrar, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/exam-centre/slots/", s.centre),
			map[string]any{"starts_at": at.Format(time.RFC3339), "ends_at": at.Add(30 * time.Minute).Format(time.RFC3339), "places": 1, "location": "Admin block", "office": "Exam office"})
		if code != http.StatusCreated {
			t.Fatalf("slot: %d %v", code, slot)
		}
		slots = append(slots, id(slot["id"]))
	}
	apps := map[int64]int64{}
	for _, learner := range []int64{s.learner, s.second} {
		app := id(s.draft(t, learner)["id"])
		_, _ = s.upload(t, learner, app, "ple")
		s.choose(t, learner, app)
		times := fmt.Sprintf("%s%d/appointments/", appsURL, app)
		if code, res := s.w.Call(learner, http.MethodGet, times, nil); code != http.StatusConflict {
			t.Errorf("there is nothing to book before the school accepts: %d %v", code, res)
		}
		if code, res := s.w.Call(learner, http.MethodPost, fmt.Sprintf("%s%d/submit/", appsURL, app), declared); code != http.StatusOK {
			t.Fatalf("submit: %d %v", code, res)
		}
		s.openDocs(t, s.registrar, s.centre, app)
		if code, res := s.act(s.registrar, s.centre, app, "accept", nil); code != http.StatusOK {
			t.Fatalf("accept: %d %v", code, res)
		}
		apps[learner] = app
	}
	code, booked := s.w.Call(s.learner, http.MethodPost, fmt.Sprintf("%s%d/appointments/", appsURL, apps[s.learner]), map[string]any{"slot": slots[0]})
	if code != http.StatusOK || id(booked["appointment"].(map[string]any)["slot"]) != slots[0] {
		t.Fatalf("the booking names its time: %d %v", code, booked)
	}
	for learner, want := range map[int64][2]string{s.learner: {"true true", "true false"}, s.second: {"false false", "true false"}} {
		code, res := s.w.Call(learner, http.MethodGet, fmt.Sprintf("%s%d/appointments/", appsURL, apps[learner]), nil)
		if code != http.StatusOK || len(res["slots"].([]any)) != 2 {
			t.Fatalf("the centre's times: %d %v", code, res)
		}
		for i, raw := range res["slots"].([]any) {
			slot := raw.(map[string]any)
			if got := fmt.Sprintf("%v %v", slot["open"], slot["mine"]); id(slot["id"]) != slots[i] || got != want[i] {
				t.Errorf("time %d for learner %d: %v", i, learner, slot)
			}
		}
	}
	passes := fmt.Sprintf("%s%d/appointment-pass/", appsURL, apps[s.learner])
	code, pdf := s.w.Raw(s.learner, httptest.NewRequest(http.MethodGet, passes, nil))
	for _, want := range []string{"%PDF-1.4", fmt.Sprintf("EX-%05d", apps[s.learner]), "APPOINTMENT PASS", "Admin block", clock(start), "not official registration"} {
		if code != http.StatusOK || !strings.Contains(pdf, want) {
			t.Errorf("the pass says %q: %d", want, code)
		}
	}
	if code, _ := s.w.Raw(s.second, httptest.NewRequest(http.MethodGet, passes, nil)); code != http.StatusNotFound {
		t.Errorf("another learner can't have the pass: %d", code)
	}
	if code, _ := s.w.Raw(s.second, httptest.NewRequest(http.MethodGet, fmt.Sprintf("%s%d/appointment-pass/", appsURL, apps[s.second]), nil)); code != http.StatusConflict {
		t.Errorf("there is no pass without a visit: %d", code)
	}
	if code, _ := s.w.Call(s.second, http.MethodGet, fmt.Sprintf("%s%d/appointments/", appsURL, apps[s.learner]), nil); code != http.StatusNotFound {
		t.Errorf("another learner's application isn't found: %d", code)
	}
}
