package bands

import "testing"

func TestEachMarkHasOneBand(t *testing.T) {
	for percent, want := range map[float64]Band{0: Reteach, 49.9: Reteach, 50: Practice, 69.9: Practice, 70: CarryOn, 79.9: CarryOn, 80: Ready, 100: Ready} {
		if got := Of(percent); got != want {
			t.Errorf("%v%% is %s, want %s", percent, got, want)
		}
	}
}

func TestAClassIsTaughtAgainOnlyWhenEnoughOfItNeedsIt(t *testing.T) {
	for name, c := range map[string]struct {
		marks []float64
		want  Band
	}{
		"nobody":                         {nil, Unknown},
		"four learners, all low":         {[]float64{10, 20, 30, 40}, Unknown},
		"half below half":                {[]float64{40, 40, 45, 90, 90, 90}, Reteach},
		"two very low pull the average":  {[]float64{0, 0, 60, 60, 60, 60}, Practice},
		"a class that is ready for more": {[]float64{80, 85, 90, 95, 60}, Ready},
		"a class to carry on":            {[]float64{70, 72, 75, 78, 74}, CarryOn},
	} {
		if got := OfClass(c.marks); got != c.want {
			t.Errorf("%s: %s, want %s", name, got, c.want)
		}
	}
}
