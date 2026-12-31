package account

import "testing"

// Acceptance audit A63: "Someone made me feel unsafe" was filed as an ordinary ticket. Every reason the page offers.
func TestAConcernAboutAPersonIsUrgent(t *testing.T) {
	for kind, urgent := range map[string]bool{
		"Someone made me feel unsafe": true,
		"Bullying or unkind messages": true,
		"Wrong or harmful content":    true,
		"Child safety":                true,
		"Harassment":                  true,
		"A reason added later":        true,
		"Payment problem":             false,
		"Payment or billing":          false,
		"Technical issue":             false,
		"Something else":              false,
	} {
		if got := urgentConcern(kind); got != urgent {
			t.Errorf("%q: urgent %v, want %v", kind, got, urgent)
		}
	}
}
