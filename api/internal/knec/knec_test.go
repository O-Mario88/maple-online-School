package knec

import (
	"math"
	"testing"
)

// KNEC's composites (docs/kenya-assessment-chain.md, A4): KJSEA from the KJSEA Regulations 13.5, KCBE from KNEC's
// Senior School roll-out letter 7.0, and KJSEA's eight bands from the Regulations' Table 2.

func near(a, b float64) bool { return math.Abs(a-b) < 1e-9 }

func TestKJSEAWeighsKPSEASBAAndTheGradeNineAssessment(t *testing.T) {
	got, err := KJSEAComposite(KJSEAInput{KPSEAPercent: 75, SBAGrades7And8Percent: 80, KJSEAGrade9Percent: 85})
	if err != nil || !near(got, 82) {
		t.Errorf("75 × 0.20 + 80 × 0.20 + 85 × 0.60 = 82: %v %v", got, err)
	}
	if _, err := KJSEAComposite(KJSEAInput{KPSEAPercent: 101}); err == nil {
		t.Error("a score above 100 is refused")
	}
	if _, err := KJSEAComposite(KJSEAInput{SBAGrades7And8Percent: -1}); err == nil {
		t.Error("a negative score is refused")
	}
}

func TestKCBEWeighsGradeTenAndElevenSBAAndTheGradeTwelveAssessment(t *testing.T) {
	got, err := KCBEComposite(KCBEInput{SBAGrade10Percent: 80, SBAGrade11Percent: 90, KCBEGrade12Percent: 70})
	if err != nil || !near(got, 74.5) {
		t.Errorf("80 × 0.15 + 90 × 0.15 + 70 × 0.70 = 74.5: %v %v", got, err)
	}
	if _, err := KCBEComposite(KCBEInput{KCBEGrade12Percent: 100.5}); err == nil {
		t.Error("a score above 100 is refused")
	}
}

func TestKJSEABandsFollowKNECsTable(t *testing.T) {
	for score, want := range map[int]Band{
		0: {"BE2", "BE", 1}, 10: {"BE2", "BE", 1}, 11: {"BE1", "BE", 2}, 20: {"BE1", "BE", 2},
		21: {"AE2", "AE", 3}, 30: {"AE2", "AE", 3}, 31: {"AE1", "AE", 4}, 40: {"AE1", "AE", 4},
		41: {"ME2", "ME", 5}, 57: {"ME2", "ME", 5}, 58: {"ME1", "ME", 6}, 74: {"ME1", "ME", 6},
		75: {"EE2", "EE", 7}, 89: {"EE2", "EE", 7}, 90: {"EE1", "EE", 8}, 100: {"EE1", "EE", 8},
	} {
		got, err := KJSEABand(score)
		if err != nil || got != want {
			t.Errorf("%d: want %v, got %v %v", score, want, got, err)
		}
	}
	for _, score := range []int{-1, 101} {
		if _, err := KJSEABand(score); err == nil {
			t.Errorf("%d is outside KJSEA's range", score)
		}
	}
}
