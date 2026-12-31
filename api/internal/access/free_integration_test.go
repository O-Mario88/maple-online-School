package access

import (
	"net/http"
	"strconv"
	"testing"
	"time"
)

const freeOpens = "/api/v1/access/free-opens/"

func TestAFreeMonthEndedLeavesFiveLessonsAndTenPapersAMonth(t *testing.T) {
	w, _ := newWorld(t)
	learner, other := w.Person("student", "student", w.School("Free Plan School")), w.Person("student", "student", w.School("Free Plan School 2"))

	_, res := get(t, w, learner, "payer=learner")
	use, _ := res["free_use"].(map[string]any)
	if use == nil || len(use["lesson"].([]any)) != 0 || len(use["paper"].([]any)) != 0 || len(use["set_papers"].([]any)) != 0 {
		t.Fatalf("nothing is opened yet, and every list is a list: %v", res["free_use"])
	}
	for kind, limit := range map[string]int{"lesson": 5, "paper": 10} {
		for n := 1; n <= limit; n++ {
			if code, got := w.Call(learner, http.MethodPost, freeOpens, map[string]any{"kind": kind, "item": strconv.Itoa(n)}); code != http.StatusOK {
				t.Fatalf("%s %d of %d: %d %v", kind, n, limit, code, got)
			}
		}
		if code, got := w.Call(learner, http.MethodPost, freeOpens, map[string]any{"kind": kind, "item": "99"}); code != http.StatusConflict || got["code"] != "used_up" {
			t.Errorf("one more %s is refused with the reason: %d %v", kind, code, got)
		}
		if code, got := w.Call(learner, http.MethodPost, freeOpens, map[string]any{"kind": kind, "item": "1"}); code != http.StatusOK || len(got[kind].([]any)) != limit {
			t.Errorf("a %s already opened this month opens again and counts once: %d %v", kind, code, got)
		}
	}
	if code, _ := w.Call(other, http.MethodPost, freeOpens, map[string]any{"kind": "lesson", "item": "99"}); code != http.StatusOK {
		t.Errorf("another learner has their own five: %d", code)
	}
}

func TestANewMonthOpensTheFreeLessonsAgain(t *testing.T) {
	w, _ := newWorld(t)
	learner := w.Person("student", "student", w.School("Free Month School"))
	s := NewPostgresStore(w.Pool)
	day := time.Date(2027, 1, 31, 23, 30, 0, 0, schoolZone)
	for n := range MonthlyLessons {
		if _, ok, err := s.OpenFree(t.Context(), learner, "lesson", strconv.Itoa(n), day); err != nil || !ok {
			t.Fatalf("January's lesson %d: %v %v", n, ok, err)
		}
	}
	if _, ok, err := s.OpenFree(t.Context(), learner, "lesson", "new", day); err != nil || ok {
		t.Errorf("January's are used: %v %v", ok, err)
	}
	if use, ok, err := s.OpenFree(t.Context(), learner, "lesson", "new", day.Add(time.Hour)); err != nil || !ok || use.Month != "2027-02" || len(use.Lesson) != 1 {
		t.Errorf("on 1 February in Kampala they start again: %+v %v %v", use, ok, err)
	}
}

func TestOnlyALearnerOpensOnTheFreePlan(t *testing.T) {
	w, _ := newWorld(t)
	school := w.School("Free Roles School")
	if code, _ := w.Call(w.Person("teacher", "subject_teacher", school), http.MethodPost, freeOpens, map[string]any{"kind": "lesson", "item": "1"}); code != http.StatusForbidden {
		t.Errorf("a teacher: %d", code)
	}
	learner := w.Person("student", "student", school)
	for name, body := range map[string]map[string]any{"kind": {"kind": "book", "item": "1"}, "item": {"kind": "lesson", "item": ""}} {
		if code, _ := w.Call(learner, http.MethodPost, freeOpens, body); code != http.StatusBadRequest {
			t.Errorf("a wrong %s: %d", name, code)
		}
	}
}
