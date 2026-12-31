package workrubric

import (
	"reflect"
	"testing"
)

func TestTheMarksAreSharedByWeightAndAddUp(t *testing.T) {
	for name, tt := range map[string]struct {
		total   int
		weights []float64
		want    []int
	}{
		"an even split":                         {20, []float64{50, 30, 20}, []int{10, 6, 4}},
		"what is left goes to the largest part": {10, []float64{33.33, 33.33, 33.34}, []int{3, 3, 4}},
		"thirds of twenty":                      {20, []float64{40, 35, 25}, []int{8, 7, 5}},
		"fewer marks than criteria":             {2, []float64{40, 30, 30}, []int{1, 1, 0}},
		"no criteria":                           {20, nil, []int{}},
	} {
		t.Run(name, func(t *testing.T) {
			if got := shares(tt.total, tt.weights); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("shares(%d, %v) = %v, want %v", tt.total, tt.weights, got, tt.want)
			}
		})
	}
}

func TestMarksGivenUnderTheRubricMustFitIt(t *testing.T) {
	lines := []Line{{Key: "c1", MaxMarks: 12}, {Key: "c2", MaxMarks: 8}}
	for name, tt := range map[string]struct {
		scores map[string]int
		total  int
		fits   bool
	}{
		"every criterion within its marks": {map[string]int{"c1": 10, "c2": 8}, 18, true},
		"more than a criterion carries":    {map[string]int{"c1": 13, "c2": 5}, 18, false},
		"below nothing":                    {map[string]int{"c1": 12, "c2": -1}, 11, false},
		"a criterion left out":             {map[string]int{"c1": 12}, 12, false},
		"a criterion it does not have":     {map[string]int{"c1": 10, "c2": 5, "c3": 1}, 16, false},
		"a total that is not their sum":    {map[string]int{"c1": 10, "c2": 5}, 16, false},
	} {
		if got := Fits(lines, tt.scores, tt.total); got != tt.fits {
			t.Errorf("%s: Fits = %v, want %v", name, got, tt.fits)
		}
	}
}

func TestMarksKnowWhichRubricTheyWereGivenUnder(t *testing.T) {
	if !Given(map[string]int{"c1": 3}) || Given(map[string]int{"correctness": 3}) || Given(map[string]int{}) {
		t.Error("marks under the teacher's own rubric are told by its first criterion")
	}
}
