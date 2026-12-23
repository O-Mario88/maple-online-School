package yearend

import (
	"errors"
	"testing"
)

// NCDC's end-of-year rule for the new Lower Secondary curriculum (letter CD/ADM/25/37, 7 Nov 2022): a formative
// score out of 20 and an end-of-year summative score out of 80, graded on the 8-level scale. Maple's recommended
// reading (plan question 2): the year's tests are the summative part; Activities of Integration, projects and
// assignments the formative part.
func TestLowerSecondaryYearResult(t *testing.T) {
	cases := []struct {
		name  string
		marks []Mark
		want  Result
		err   error
	}{
		{
			name: "formative 15 of 20, summative 56 of 80",
			marks: []Mark{
				{Kind: KindAssignment, Fraction: 0.5}, {Kind: KindActivity, Fraction: 1}, // formative average 0.75
				{Kind: KindTest, Fraction: 0.6}, {Kind: KindTest, Fraction: 0.8}, // summative average 0.7
			},
			want: Result{Formative: 15, Summative: 56, Total: 71, Grade: "B", Descriptor: "Very Good"},
		},
		{
			name:  "every term's work counts once, whatever its kind",
			marks: []Mark{{Kind: KindProject, Fraction: 0.9}, {Kind: KindActivity, Fraction: 0.9}, {Kind: KindTest, Fraction: 0.95}},
			want:  Result{Formative: 18, Summative: 76, Total: 94, Grade: "A*", Descriptor: "Outstanding"},
		},
		{name: "no test, no result", marks: []Mark{{Kind: KindAssignment, Fraction: 1}}, err: ErrNoSummative},
		{name: "no formative work, no result", marks: []Mark{{Kind: KindTest, Fraction: 1}}, err: ErrNoFormative},
	}
	for _, c := range cases {
		got, err := LowerSecondaryYear(c.marks)
		if !errors.Is(err, c.err) {
			t.Errorf("%s: error %v, want %v", c.name, err, c.err)
			continue
		}
		if c.err == nil && got != c.want {
			t.Errorf("%s: got %+v, want %+v", c.name, got, c.want)
		}
	}
}

// Maple's three formative levels count as 1, 2 and 3 out of 3 before averaging.
func TestFormativeLevelsBecomeScores(t *testing.T) {
	for level, want := range map[string]float64{"further_practice": 1.0 / 3, "developing": 2.0 / 3, "demonstrating": 1} {
		if got, ok := LevelFraction(level); !ok || got != want {
			t.Errorf("%s: %v %v", level, got, ok)
		}
	}
	if _, ok := LevelFraction("excellent"); ok {
		t.Error("an unknown level was read")
	}
}
