package yearend

import (
	"context"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// Edwin, 23 Dec 2026: an independent learner completes Terms 1, 2 and 3 (or the curriculum's semesters), so each
// curriculum keeps its national calendar, which Maple holds by year and, where the Ministry splits it, by level.
func TestEachCurriculumKeepsItsTermCalendar(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	level := func(name string) int64 {
		var id int64
		if err := w.Pool.QueryRow(ctx, `SELECT id FROM curriculum_educationlevel WHERE name = $1`, name).Scan(&id); err != nil {
			t.Fatal(name, err)
		}
		return id
	}

	// Uganda's 2027 calendar (Ministry circular of 23 November 2026): one calendar for every level.
	terms, err := TermsFor(ctx, w.Pool, level("Lower Secondary"), 2027)
	if err != nil {
		t.Fatal(err)
	}
	want := []Term{
		{Number: 1, Name: "Term 1", Starts: "2027-02-01", Ends: "2027-04-30"},
		{Number: 2, Name: "Term 2", Starts: "2027-05-24", Ends: "2027-08-20"},
		{Number: 3, Name: "Term 3", Starts: "2027-09-13", Ends: "2027-12-03"},
	}
	if len(terms) != len(want) {
		t.Fatalf("Uganda 2027: %+v", terms)
	}
	for i := range want {
		if terms[i] != want[i] {
			t.Errorf("Uganda 2027 term %d: got %+v, want %+v", i+1, terms[i], want[i])
		}
	}

	// Kenya's 2027 Term 1 ends a week earlier in Senior School than in Junior School (circular of 19 October 2026).
	senior, err := TermsFor(ctx, w.Pool, level("Senior School"), 2027)
	if err != nil || len(senior) != 3 || senior[0].Ends != "2027-04-02" {
		t.Errorf("Kenya Senior School 2027: %+v %v", senior, err)
	}
	junior, err := TermsFor(ctx, w.Pool, level("Junior School"), 2027)
	if err != nil || len(junior) != 3 || junior[0].Ends != "2027-04-09" || junior[2].Ends != "2027-11-05" {
		t.Errorf("Kenya Junior School 2027: %+v %v", junior, err)
	}

	// A year Maple has no calendar for has no terms, so nothing can be completed in it yet.
	if none, err := TermsFor(ctx, w.Pool, level("Lower Secondary"), 2031); err != nil || len(none) != 0 {
		t.Errorf("a year without a calendar: %+v %v", none, err)
	}

	// Two terms of one calendar can't overlap.
	if _, err := w.Pool.Exec(ctx, `INSERT INTO curriculum_terms (track_id, year, number, name, starts_on, ends_on, source)
		SELECT id, 2027, 4, 'Term 4', '2027-11-01', '2027-12-20', 'test' FROM curriculum_curriculumtrack WHERE code = 'UG_CBC'`); err == nil {
		t.Error("an overlapping term was accepted")
	}
}
