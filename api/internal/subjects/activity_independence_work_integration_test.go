package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// The independence report rests on evidence the teacher can read (Edwin's marking workspace of 24 December 2026,
// section 8: the evidence history). With the measures, the teacher's read lists the learner's own activity work
// on the outcomes the open work assesses: each piece with the support it was done with, where it stands and its
// marks as a percentage once assessed, and a follow-up still to be done as scheduled. It is read from the records,
// so it is there before the analytics have worked anything out. A draft is the learner's alone, a cancelled
// follow-up is not listed, and nobody else's work is.
func TestATeacherReadsTheWorkBehindALearnersIndependence(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	fw.does(t, fw.classmate(t), fw.source)

	read := func(user int64) (int, []map[string]any) {
		code, out := fw.staff(user, http.MethodGet, fmt.Sprintf("attempts/%d/independence/", attempt), nil)
		return code, list(out["work"])
	}
	code, work := read(fw.teacher2)
	if code != http.StatusOK || len(work) != 1 {
		t.Fatalf("the work handed in = %d %v", code, work)
	}
	if w := work[0]; w["title"] != "Sharing water fairly" || w["status"] != "submitted" || w["percent"] != nil ||
		w["follow_up"] != false || w["support"] != "unknown" || w["handed_in_on"] == nil || num(w["attempt_id"]) != attempt {
		t.Errorf("work handed in and not yet assessed: %v", w)
	}

	results := []map[string]any{{"criterion_id": fw.criteria[0], "level": "demonstrating", "marks": 9}, {"criterion_id": fw.criteria[1], "level": "developing", "marks": 3}}
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt),
		map[string]any{"outcome": "assessed", "feedback": "Read.", "criteria": results}); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
	if _, work = read(fw.teacher2); len(work) != 1 || work[0]["status"] != "assessed" || num(work[0]["percent"]) != 80 {
		t.Errorf("assessed 12 of 15 reads 80%%: %v", work)
	}

	code, scheduled := fw.schedule(attempt, map[string]any{"activity_id": fw.task})
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, scheduled)
	}
	_, work = read(fw.teacher2)
	if len(work) != 2 {
		t.Fatalf("the work with its follow-up = %v", work)
	}
	if w := work[1]; w["title"] != "Sharing the bean harvest" || w["status"] != "scheduled" || w["follow_up"] != true ||
		w["support"] != "independent" || w["percent"] != nil || w["handed_in_on"] != nil || w["attempt_id"] != nil {
		t.Errorf("the follow-up still to be done: %v", w)
	}

	followUp := num(fw.followUps(t, attempt)[0]["id"])
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("follow-ups/%d/cancel/", followUp), map[string]any{"reason": "Teacher decision"}); code != http.StatusOK {
		t.Fatalf("cancel = %d %v", code, body)
	}
	if _, work = read(fw.teacher2); len(work) != 1 {
		t.Errorf("a cancelled follow-up is not evidence: %v", work)
	}
	if code, _ := read(fw.outsider); code != http.StatusNotFound {
		t.Errorf("someone who may not assess the work = %d, want 404", code)
	}
}
