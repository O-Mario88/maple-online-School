package activities

import (
	"strings"
	"testing"
)

func basis(name string) Basis {
	return Basis{Name: " " + name + " ", Four: "All of " + name + ".", Three: "Most of " + name + ".", Two: "Some of " + name + ".",
		One: "Little of " + name + "."}
}

func fiveBases() []Basis {
	return []Basis{basis("interpreting the task"), basis("generating ideas"), basis("connecting ideas"),
		basis("presenting ideas coherently"), basis("making an informed judgement")}
}

func TestCheckActivityKeepsAnActivityOfIntegrationsBasesOfAssessment(t *testing.T) {
	in := waterActivity()
	in.Rubric.Bases = fiveBases()
	got, err := CheckActivity(in)
	if err != nil {
		t.Fatalf("refused: %v", err)
	}
	if len(got.Rubric.Bases) != 5 || got.Rubric.Bases[0].Name != "interpreting the task" {
		t.Errorf("the bases should be kept, trimmed: %+v", got.Rubric.Bases)
	}
	if in.Rubric.Bases[0].Name != " interpreting the task " {
		t.Error("checking must not change the caller's bases")
	}
}

func TestCheckActivityRefusesTooFewTooManyIncompleteOrMisplacedBases(t *testing.T) {
	cases := map[string]func(*ActivityInput){
		"one basis":     func(in *ActivityInput) { in.Rubric.Bases = fiveBases()[:1] },
		"nine bases":    func(in *ActivityInput) { in.Rubric.Bases = append(fiveBases(), fiveBases()[:4]...) },
		"no name":       func(in *ActivityInput) { in.Rubric.Bases[2].Name = " " },
		"no score 3":    func(in *ActivityInput) { in.Rubric.Bases[1].Three = "" },
		"no score 1":    func(in *ActivityInput) { in.Rubric.Bases[4].One = "" },
		"too long":      func(in *ActivityInput) { in.Rubric.Bases[0].Four = strings.Repeat("x", maxDescriptor+1) },
		"long name":     func(in *ActivityInput) { in.Rubric.Bases[0].Name = strings.Repeat("x", maxCriterion+1) },
		"with the grid": func(in *ActivityInput) { in.Rubric.ScoreGrid = waterGrid() },
		"on a project": func(in *ActivityInput) {
			in.Kind = KindProject
			in.Project = &ProjectInput{}
		},
	}
	for name, change := range cases {
		in := waterActivity()
		in.Rubric.Bases = fiveBases()
		change(&in)
		if _, err := CheckActivity(in); err == nil {
			t.Errorf("%s: want a refusal", name)
		}
	}
}

// The performance levels follow NR11: the range split into five intervals of range/5 rounded, Elementary from the
// minimum and Exceptional taking the rest; five and six bases give Tables 3 and 4.
func TestBasesLevelFollowsTables3And4(t *testing.T) {
	table := map[int][]struct {
		from, to int
		level    string
	}{
		5: {{5, 7, LevelElementary}, {8, 10, LevelBasic}, {11, 13, LevelSatisfactory}, {14, 16, LevelOutstanding}, {17, 20, LevelExceptional}},
		6: {{6, 9, LevelElementary}, {10, 13, LevelBasic}, {14, 17, LevelSatisfactory}, {18, 21, LevelOutstanding}, {22, 24, LevelExceptional}},
	}
	for bases, rows := range table {
		for _, r := range rows {
			for total := r.from; total <= r.to; total++ {
				if got := BasesLevel(total, bases); got != r.level {
					t.Errorf("%d of %d bases = %s, want %s", total, bases, got, r.level)
				}
			}
		}
	}
	for bases := minBases; bases <= maxBases; bases++ {
		seen := map[string]bool{}
		for total := bases; total <= 4*bases; total++ {
			seen[BasesLevel(total, bases)] = true
		}
		if len(seen) != 5 {
			t.Errorf("every level can be reached with %d bases: %v", bases, seen)
		}
	}
}

func TestCheckBasisScoresNeedsOneScoreFrom1To4ForEachBasis(t *testing.T) {
	if err := CheckBasisScores([]int16{4, 3, 2, 1, 3}, 5, "assessed"); err != nil {
		t.Errorf("five scores for five bases: %v", err)
	}
	if err := CheckBasisScores(nil, 5, "returned"); err != nil {
		t.Errorf("returned work may wait for its scores: %v", err)
	}
	if err := CheckBasisScores(nil, 0, "assessed"); err != nil {
		t.Errorf("an activity without bases needs no scores: %v", err)
	}
	for name, c := range map[string]struct {
		scores  []int16
		bases   int
		outcome string
	}{
		"none when assessed": {nil, 5, "assessed"},
		"too few":            {[]int16{4, 3}, 5, "assessed"},
		"a zero":             {[]int16{4, 3, 0, 1, 3}, 5, "assessed"},
		"a five":             {[]int16{4, 3, 5, 1, 3}, 5, "returned"},
		"without bases":      {[]int16{4, 3}, 0, "assessed"},
	} {
		if err := CheckBasisScores(c.scores, c.bases, c.outcome); err == nil {
			t.Errorf("%s: want a refusal", name)
		}
	}
}
