package examreg

import (
	"strings"
	"testing"
	"time"
)

func TestCode39SpellsAReferenceBetweenItsStartAndStop(t *testing.T) {
	// The start and stop character is *, each character nine bars and gaps, a narrow gap between characters.
	bars, ok := code39("EX-0")
	if !ok || len(bars) != 6*10-1 {
		t.Fatalf("bars and gaps for *EX-0*: %d %v", len(bars), ok)
	}
	want := []int{1, 3, 1, 1, 3, 1, 3, 1, 1}
	for i, w := range want {
		if bars[i] != w || bars[len(bars)-9+i] != w {
			t.Errorf("the start and stop, element %d: %d and %d, want %d", i, bars[i], bars[len(bars)-9+i], w)
		}
	}
	if _, ok := code39("é"); ok {
		t.Error("a character Code 39 lacks is refused")
	}
}

func TestThePassNamesTheSchoolOnce(t *testing.T) {
	at := time.Date(2027, 2, 17, 8, 0, 0, 0, time.UTC)
	a := application{Reference: "EX-27033", SchoolName: "Lakeview", visitStarts: &at, visitEnds: &at, visitLocation: "Lakeview", visitOffice: "Examinations Office"}
	if pdf := string(passDocument(a, "Uganda Certificate of Education")); strings.Contains(pdf, "Examinations Office, Lakeview") || !strings.Contains(pdf, "(Examinations Office)") {
		t.Error("the school's name is on the line above its office")
	}
}

func TestVisitTimesAreInEastAfricanTimeWhereverTheServerIs(t *testing.T) {
	at := time.Date(2027, 2, 17, 8, 0, 0, 0, time.UTC)
	if d, c := longDay(at), clock(at); d != "Wednesday, 17 February 2027" || c != "11:00" {
		t.Errorf("the visit: %s at %s", d, c)
	}
}
