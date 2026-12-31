package workband

import (
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/gradescale"
)

func TestAMarkHasOneWordingForTheTeacherAndTheLearner(t *testing.T) {
	own := gradescale.Scale{Name: "House", PassMark: 40, Bands: []gradescale.Band{{Min: 60, Grade: gradescale.Grade{Letter: "D1"}}, {Min: 0, Grade: gradescale.Grade{Letter: "F9", Descriptor: "Try again"}}}}
	for name, c := range map[string]struct {
		bands                        []Band
		mark                         float64
		label, level, verdict, tones string
	}{
		"Uganda, 15 of 20":            {Of(gradescale.NCDC), 75, "B (Very Good)", "Very Good", "Very good work", "good"},
		"Uganda, a bare pass":         {Of(gradescale.NCDC), 50, "D (Moderate)", "Moderate", "Keep going", "warning"},
		"Uganda, below a pass":        {Of(gradescale.NCDC), 49.9, "E (Basic)", "Basic", "Let's work on this", "danger"},
		"Uganda, the lowest marks":    {Of(gradescale.NCDC), 10, "G", "G", "Let's work on this", "danger"},
		"Uganda, a primary class":     {Of(gradescale.MaplePrimary), 92, "A+ (Outstanding)", "Outstanding", "Outstanding work", "good"},
		"Kenya, 15 of 20":             {Kenya(), 75, "Exceeding Expectations", "Exceeding Expectations", "Excellent work", "good"},
		"Kenya, 8 of 20":              {Kenya(), 40, "Approaching Expectations", "Approaching Expectations", "Keep going", "warning"},
		"a school's own, no words":    {Of(own), 60, "D1", "D1", "Well done", "good"},
		"a school's own, lowest band": {Of(own), 10, "F9 (Try again)", "Try again", "Let's work on this", "danger"},
	} {
		b := For(c.bands, c.mark)
		if b.Label != c.label || b.Level != c.level || b.Verdict != c.verdict || b.Tone != c.tones {
			t.Errorf("%s: %+v, want %q %q %q %q", name, b, c.label, c.level, c.verdict, c.tones)
		}
	}
}

// Half marks are read as they are, never rounded up into a better band.
func TestAMarkIsReadToOneDecimal(t *testing.T) {
	if b := For(Of(gradescale.NCDC), 79.94); b.Level != "Very Good" {
		t.Errorf("79.94 = %+v", b)
	}
	if b := For(Of(gradescale.NCDC), 79.95); b.Level != "Excellent" {
		t.Errorf("79.95 = %+v", b)
	}
	if b := For(nil, 50); b != (Band{}) {
		t.Errorf("no bands = %+v", b)
	}
}
