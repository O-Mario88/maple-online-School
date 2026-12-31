package yearend

import "testing"

func TestATermMarkFollowsTheLevelsRuleAndSaysWhatItRestsOn(t *testing.T) {
	test, work := Mark{Kind: KindTest, Fraction: .5}, Mark{Kind: KindAssignment, Fraction: 1}
	for name, c := range map[string]struct {
		level string
		marks []Mark
		want  float64
		basis string
	}{
		"tests count 80 and coursework 20":        {"Lower Secondary", []Mark{test, work}, 60, BasisBoth},
		"primary the same":                        {"Primary", []Mark{test, work, {Kind: KindProject, Fraction: 0}}, 50, BasisBoth},
		"tests alone":                             {"Lower Secondary", []Mark{test}, 50, BasisTests},
		"coursework alone":                        {"Primary", []Mark{work, {Kind: KindActivity, Fraction: .5}}, 75, BasisCoursework},
		"Kenya weighs every piece alike":          {"Junior School", []Mark{test, work}, 75, BasisAverage},
		"Advanced Secondary is not out of 100":    {"Advanced Secondary", []Mark{test, work}, -1, BasisNone},
		"a level with no rule has no mark either": {"", []Mark{test}, -1, BasisNone},
	} {
		t.Run(name, func(t *testing.T) {
			got, basis, err := termMark(c.level, c.marks)
			if err != nil || basis != c.basis || (got == nil) != (c.want < 0) || got != nil && *got != c.want {
				t.Errorf("mark = %v %q %v, want %v %q", got, basis, err, c.want, c.basis)
			}
		})
	}
}
