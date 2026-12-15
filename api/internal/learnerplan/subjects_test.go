package learnerplan

import (
	"reflect"
	"testing"
)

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
