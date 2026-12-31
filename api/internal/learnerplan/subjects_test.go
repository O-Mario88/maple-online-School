package learnerplan

import (
	"math"
	"reflect"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
)

// A subject with nothing marked has no average, never one of 0 (audit A10).
func TestAnAverageComesOnlyFromMarkedWork(t *testing.T) {
	mark := func(v float64) *float64 { return &v }
	rows := withAverages([]SubjectRow{{Name: "Mathematics"}, {Name: "Physics"}, {Name: "ICT"}}, []learnerwork.Work{
		{Subject: "Mathematics", Score: mark(16), MaxScore: 20}, {Subject: "Mathematics", Score: mark(45), MaxScore: 50},
		{Subject: "Physics", MaxScore: 20}, {Subject: "ICT", Score: mark(0), MaxScore: 10},
	})
	if a := rows[0].Average; a == nil || math.Abs(*a-0.85) > 0.001 {
		t.Errorf("Mathematics averages 85%%: %v", a)
	}
	if rows[1].Average != nil {
		t.Errorf("nothing marked in Physics: %v", *rows[1].Average)
	}
	if a := rows[2].Average; a == nil || *a != 0 {
		t.Errorf("a mark of 0 is still a mark: %v", a)
	}
}

func TestThePlansSubjectsAreTheSetUpOnesThenThoseAdded(t *testing.T) {
	before := []Before{
		{Name: "Mathematics", Progress: 0.75, Next: "S3 Topic 6 · Quadratic Equations"},
		{Name: "Physics", Progress: 0.58, Next: "S3 Topic 4 · Motion"},
		{Name: "History", Progress: 0.4, Next: "Not studied any more"},
	}
	got := subjectRows([]string{"English", "Physics", "Mathematics"}, before, []string{"ICT", "Physics"})
	want := []SubjectRow{
		// The set-up subjects, in the order the plan had them, then any it didn't name.
		{Name: "Mathematics", ProgressBefore: 0.75, Next: "S3 Topic 6 · Quadratic Equations"},
		{Name: "Physics", ProgressBefore: 0.58, Next: "S3 Topic 4 · Motion"},
		{Name: "English", ProgressBefore: 0, Next: ""},
		// Then those the learner added, once each.
		{Name: "ICT", ProgressBefore: 0, Next: ""},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v", got)
	}
	if rows := subjectRows(nil, nil, nil); rows == nil || len(rows) != 0 {
		t.Errorf("no subjects is an empty list: %#v", rows)
	}
}
