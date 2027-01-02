package promotion

import "testing"

func pct(n float64) *float64 { return &n }

// ready is a learner who meets every one of Maple's starting targets.
func ready() Evidence {
	return Evidence{
		Average:     pct(72),
		Outcomes:    Count{Met: 9, Of: 10},
		Compulsory:  []SubjectMark{{Name: "English", Mark: pct(66)}, {Name: "Mathematics", Mark: pct(58)}},
		Projects:    Count{Met: 2, Of: 2},
		Assessments: Count{Met: 8, Of: 8},
	}
}

func TestWhatMapleRecommends(t *testing.T) {
	cases := []struct {
		name   string
		change func(*Evidence)
		want   Recommendation
	}{
		{"every target met", func(*Evidence) {}, Promote},
		{"an average of exactly 60 is enough", func(e *Evidence) { e.Average = pct(60) }, Promote},
		{"an average shown as 60 is enough", func(e *Evidence) { e.Average = pct(59.5) }, Promote},
		{"an average below 60 recommends repeating", func(e *Evidence) { e.Average = pct(59.4) }, Repeat},
		{"a low average recommends repeating whatever else is met", func(e *Evidence) { e.Average = pct(31) }, Repeat},
		{"80 and above adds enrichment", func(e *Evidence) { e.Average = pct(80) }, Enrichment},
		{"80 with a weak compulsory subject is support, not enrichment", func(e *Evidence) {
			e.Average, e.Compulsory[1].Mark = pct(84), pct(36)
		}, Support},
		{"a compulsory subject at 40 passes", func(e *Evidence) { e.Compulsory[1].Mark = pct(40) }, Promote},
		{"too few outcomes met needs support", func(e *Evidence) { e.Outcomes = Count{Met: 6, Of: 10} }, Support},
		{"a critical skill still to show needs support", func(e *Evidence) { e.Critical = []string{"Ratios"} }, Support},
		{"a project not done is a condition", func(e *Evidence) { e.Projects = Count{Met: 1, Of: 2} }, Conditional},
		{"an assessment not done is a condition", func(e *Evidence) { e.Assessments = Count{Met: 7, Of: 8} }, Conditional},
		{"no marks at all is not a low average", func(e *Evidence) { e.Average = nil }, Insufficient},
		{"a compulsory subject without a mark is not zero", func(e *Evidence) {
			e.Average, e.Compulsory[0].Mark = pct(45), nil
		}, Insufficient},
		{"nothing assessed by outcome is not a failed outcome", func(e *Evidence) { e.Outcomes = Count{} }, Promote},
		{"no projects set is not a missing project", func(e *Evidence) { e.Projects = Count{} }, Promote},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := ready()
			c.change(&e)
			if got := Starting.Recommend(e); got != c.want {
				t.Errorf("recommends %q, want %q", got, c.want)
			}
		})
	}
}

func TestASchoolsOwnTargetsAreUsed(t *testing.T) {
	strict := Starting
	strict.Average = 75
	if got := strict.Recommend(ready()); got != Repeat {
		t.Errorf("72 against the school's 75 recommends %q, want %q", got, Repeat)
	}
}

func TestReadinessBands(t *testing.T) {
	for mark, want := range map[float64]string{80: "Exceptional", 79.4: "Very good", 70: "Very good", 60: "Good", 59: "Satisfactory", 50: "Satisfactory", 49: "Developing", 40: "Developing", 39: "Significant gaps"} {
		if got := Band(pct(mark)); got != want {
			t.Errorf("%.1f is %q, want %q", mark, got, want)
		}
	}
	if got := Band(nil); got != "Marks missing" {
		t.Errorf("no average is %q, want Marks missing", got)
	}
}

func TestAConditionStartsWithTheWorkStillToDo(t *testing.T) {
	for want, e := range map[string]Evidence{
		"Finish the 2 projects and assessment still to do.": {Projects: Count{Met: 1, Of: 3}, Assessments: Count{Met: 7, Of: 8}},
		"Finish the project still to do.":                   {Projects: Count{Met: 1, Of: 2}, Assessments: Count{Met: 8, Of: 8}},
		"Finish the 13 assessments still to do.":            {Assessments: Count{Of: 13}},
		"":                                                  {},
	} {
		if got := e.unfinished(0); got != want {
			t.Errorf("%+v reads %q, want %q", e, got, want)
		}
	}
	if got := (Evidence{Assessments: Count{Met: 5, Of: 8}}).unfinished(1); got != "Finish the 2 assessments still to do." {
		t.Errorf("one that can't be handed in any more can't be a condition: %q", got)
	}
}

func TestTheNextYearIsNamedAfterTheYearNotItsLastDay(t *testing.T) {
	for name, want := range map[string]string{"2026": "2027", "2026/2027": "the next year"} {
		if got := YearAfter(name); got != want {
			t.Errorf("after %s comes %q, want %q", name, got, want)
		}
	}
}
