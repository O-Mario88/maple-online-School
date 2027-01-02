package promotion

import (
	"fmt"
	"testing"
)

func TestASchoolSetsItsOwnLearnersLaterChecks(t *testing.T) {
	s := newSchool(t).serve()
	path := fmt.Sprintf("/api/v1/schools/%d/later-checks/", s.id)
	if got := s.call(t, s.dos, "GET", path, nil, 200); got["version"] != 0.0 || fmt.Sprint(got["days"]) != "[2 7 21 45]" || got["end_of_term"] != true {
		t.Fatalf("a school that set none follows %v", got)
	}
	for why, days := range map[string][]int{"none": {}, "not later": {7, 7}, "day nought": {0}, "too many": {1, 2, 3, 4, 5, 6, 7}} {
		if code, out := s.Call(s.dos, "PUT", path, map[string]any{"days": days, "end_of_term": true}); code != 400 {
			t.Errorf("%s = %d %v", why, code, out)
		}
	}
	own := map[string]any{"days": []int{3, 14}, "end_of_term": false}
	s.call(t, s.teacher, "PUT", path, own, 403)
	if got := s.call(t, s.dos, "PUT", path, own, 200); got["version"] != 1.0 || fmt.Sprint(got["days"]) != "[3 14]" {
		t.Errorf("saved %v", got)
	}
	if got := s.call(t, s.teacher, "GET", path, nil, 200); got["can_change"] != false || got["end_of_term"] != false {
		t.Errorf("a teacher reads %v", got)
	}
	if code, _ := s.Call(s.outsider, "GET", path, nil); code != 403 {
		t.Errorf("another school's head reads them: %d", code)
	}
}
