package gradescale

import "testing"

func TestAMarkTakesTheHighestBandItReaches(t *testing.T) {
	scale := Scale{PassMark: 50, Bands: []Band{
		{91, Grade{"A+", "Exceptional"}}, {80, Grade{"A", "Exceeding"}}, {65, Grade{"B", "Satisfactory"}},
		{50, Grade{"C", "Elementary"}}, {0, Grade{"D", "Developing"}},
	}}
	for mark, want := range map[float64]string{100: "A+", 91: "A+", 90.96: "A+", 90.5: "A", 80: "A", 79.9: "B", 65: "B", 64.94: "C", 50: "C", 49.9: "D", 0: "D"} {
		if got := scale.Of(mark).Letter; got != want {
			t.Errorf("%v: got %s, want %s", mark, got, want)
		}
	}
	if got := scale.Of(72).Descriptor; got != "Satisfactory" {
		t.Errorf("the band's meaning comes with it: %q", got)
	}
}

func TestAMarkUnderEveryBandTakesTheLowestAndNoBandsGradeNothing(t *testing.T) {
	gapped := Scale{Bands: []Band{{60, Grade{"Pass", ""}}, {20, Grade{"Retake", ""}}}}
	if got := gapped.Of(5).Letter; got != "Retake" {
		t.Errorf("under every band: got %q", got)
	}
	if got := (Scale{}).Of(70); got != (Grade{}) {
		t.Errorf("no bands: got %v", got)
	}
}
