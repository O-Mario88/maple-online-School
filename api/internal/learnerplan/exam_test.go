package learnerplan

import (
	"slices"
	"testing"
	"time"
)

func TestAFreshPlanAimsAtTheLearnersOwnExam(t *testing.T) {
	offer := Template{Goals: []string{"UNEB UCE (Lower Secondary)", "UNEB UACE (S5–S6)", "UNEB PLE (Primary 7)"}, Targets: []string{"Mar 2027", "Nov 2027"}, Lengths: []int{24}, Styles: []string{"Visual"}}
	december := time.Date(2026, 12, 25, 9, 0, 0, 0, time.UTC)
	for _, c := range []struct {
		name         string
		place        place
		now          time.Time
		goal, target string
		targets      int
	}{
		{"a Senior One learner sits UCE in their fourth year", place{ugandan, 8}, december, "UNEB UCE (Lower Secondary)", "Nov 2029", 3},
		{"a Senior Three learner's date is already offered", place{ugandan, 10}, december, "UNEB UCE (Lower Secondary)", "Nov 2027", 2},
		{"a Primary Six learner sits PLE", place{ugandan, 6}, december, "UNEB PLE (Primary 7)", "Nov 2027", 2},
		{"a Senior Five learner sits UACE", place{ugandan, 12}, december, "UNEB UACE (S5–S6)", "Nov 2027", 2},
		{"an exam already sat leaves the offer's first date", place{ugandan, 11}, december, "UNEB UCE (Lower Secondary)", "Mar 2027", 2},
		{"before November the exam is still ahead", place{ugandan, 11}, time.Date(2026, 8, 1, 9, 0, 0, 0, time.UTC), "UNEB UCE (Lower Secondary)", "Nov 2026", 3},
		{"a learner whose class is not known has the first choices", place{}, december, "UNEB UCE (Lower Secondary)", "Mar 2027", 2},
		{"another country's learner has the first choices", place{"KE_KICD_CBE", 8}, december, "UNEB UCE (Lower Secondary)", "Mar 2027", 2},
	} {
		own := c.place.offer(offer, c.now)
		m := c.place.fresh(own, c.now)
		if m.Goal != c.goal || m.Target != c.target || len(own.Targets) != c.targets || !slices.Contains(own.Targets, m.Target) {
			t.Errorf("%s: %q, %q from %v", c.name, m.Goal, m.Target, own.Targets)
		}
	}
	if len(offer.Targets) != 2 {
		t.Errorf("the offer itself changed: %v", offer.Targets)
	}
}
