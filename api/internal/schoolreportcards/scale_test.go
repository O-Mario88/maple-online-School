package schoolreportcards

import "testing"

func TestTheDesignsMarksGetTheDesignsGrades(t *testing.T) {
	for mark, want := range map[float64]string{92: "A+", 91: "A+", 90: "A", 86: "A", 78: "B", 73: "B", 65: "C", 58: "C", 50: "C", 48: "D", 39.9: "E"} {
		if got := gradeOf(mark, true).letter; got != want {
			t.Errorf("%v on the primary scale: got %s, want %s", mark, got, want)
		}
	}
	if got := gradeOf(92, false).letter; got != "A*" {
		t.Errorf("a secondary class keeps the NCDC scale: got %s", got)
	}
}
