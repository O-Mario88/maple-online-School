package schooltimetable

import "testing"

func TestThePageOpensOnTheClassWhoseWeekIsMostBuilt(t *testing.T) {
	all := []classJSON{{ID: 1, Name: "O-Level Mathematics"}, {ID: 5, Name: "Primary 4A"}, {ID: 6, Name: "Primary 4B"}}
	lessons := []lesson{{Class: ref{ID: 1}}, {Class: ref{ID: 5}}, {Class: ref{ID: 5}}, {Class: ref{ID: 6}}}

	if got := pickClass(all, lessons, 0); got == nil || got.ID != 5 {
		t.Fatalf("opened on %+v, want Primary 4A, which has the most lessons", got)
	}
	if got := pickClass(all, lessons, 6); got == nil || got.ID != 6 {
		t.Fatalf("opened on %+v, want the class asked for", got)
	}
	if got := pickClass(all, nil, 0); got == nil || got.ID != 1 {
		t.Fatalf("opened on %+v, want the first class when none has lessons", got)
	}
	if got := pickClass(nil, nil, 0); got != nil {
		t.Fatalf("opened on %+v, want no class when the school has none", got)
	}
}
