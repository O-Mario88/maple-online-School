package teacherearnings

import "testing"

func TestMaskDestinationShowsOnlyTheLastFour(t *testing.T) {
	for in, want := range map[string]string{
		"+256 772 123 456":      "•••• 3456",
		"Stanbic 9030012345678": "•••• 5678",
		"1234":                  "••••",
		"":                      "••••",
	} {
		if got := maskDestination(in); got != want {
			t.Errorf("maskDestination(%q) = %q, want %q", in, got, want)
		}
	}
}
