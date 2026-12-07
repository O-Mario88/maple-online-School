package activities

import "testing"

func TestEachPerformanceLevelCarriesTable5sGradeWeight(t *testing.T) {
	want := map[string]int{LevelExceptional: 5, LevelOutstanding: 4, LevelSatisfactory: 3, LevelBasic: 2, LevelElementary: 1, "": 0}
	for level, weight := range want {
		if got := GradeWeight(level); got != weight {
			t.Errorf("GradeWeight(%q) = %d, want %d", level, got, weight)
		}
	}
}

func TestTheSubjectGradeReadsTheAverageWeightOnTable6(t *testing.T) {
	cases := []struct {
		weights []int
		grade   string
		average float64
	}{
		{[]int{3, 2, 5}, "C", 3.3}, // the framework's worked example (p. 18)
		{[]int{5}, "A", 5},
		{[]int{5, 5, 4}, "A", 4.7},
		{[]int{5, 4}, "B", 4.5},
		{[]int{3, 4, 4, 4}, "B", 3.8},
		{[]int{3, 3, 3, 2}, "C", 2.8},
		{[]int{2, 2, 2}, "D", 2},
		{[]int{2, 2, 2, 1}, "E", 1.8},
		{[]int{1, 1, 1}, "E", 1},
	}
	for _, c := range cases {
		grade, average := SubjectGrade(c.weights)
		if grade != c.grade || average != c.average {
			t.Errorf("SubjectGrade(%v) = %s %.1f, want %s %.1f", c.weights, grade, average, c.grade, c.average)
		}
	}
	if grade, _ := SubjectGrade(nil); grade != "" {
		t.Errorf("no weights should give no grade, got %q", grade)
	}
}

func TestAConstructCombinesItsActivitiesByTheirBases(t *testing.T) {
	constructs := []RecordConstruct{{ID: 7, Number: 1, Name: "Cells"}, {ID: 8, Number: 2, Name: "Plants"}}
	descriptors := map[int64]map[string]Descriptor{
		7: {LevelOutstanding: {Text: "Links cells to what they do.", Pages: "72"}},
	}
	// Two activities on construct 1: 15 on five bases and 10 on four, so 25 on nine bases (p. 16): the interval is
	// 27/5 rounded, 5, and 25 is three intervals above 9, Outstanding.
	scores := map[int64]ConstructScore{7: {Activities: 2, Total: 25, Bases: 9}}

	record := BuildRecord(constructs, scores, descriptors)
	first, second := record.Constructs[0], record.Constructs[1]
	if first.Activities != 2 || first.Result == nil || first.Result.Total != 25 || first.Result.Min != 9 ||
		first.Result.Max != 36 || first.Result.Level != LevelOutstanding || first.Weight != 4 {
		t.Fatalf("construct 1 = %+v %+v", first, first.Result)
	}
	if first.Descriptor == nil || first.Descriptor.Text != "Links cells to what they do." || first.Descriptor.Pages != "72" {
		t.Errorf("construct 1 should carry its level's descriptor: %+v", first.Descriptor)
	}
	if second.Result != nil || second.Weight != 0 || second.Descriptor != nil {
		t.Errorf("construct 2 has no assessed activity yet: %+v", second)
	}
	if record.Assessed != 1 || record.Grade != "" || record.AverageWeight != nil {
		t.Errorf("no grade until every construct has a level: %+v", record)
	}

	scores[8] = ConstructScore{Activities: 1, Total: 8, Bases: 5}
	record = BuildRecord(constructs, scores, descriptors)
	if record.Constructs[1].Result.Level != LevelBasic || record.Assessed != 2 || record.Grade != "C" ||
		record.AverageWeight == nil || *record.AverageWeight != 3 {
		t.Errorf("weights 4 and 2 average 3, a C: %+v", record)
	}
}
