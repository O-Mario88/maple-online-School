package main

import "testing"

func TestThePilotsFamiliesAreTheCasesTheChecksNeed(t *testing.T) {
	stages := map[string]bool{"learner_s1": true, "pilot_learner": true, "pilot_learner_mercy": true}
	for _, m := range activityStages {
		stages[m.account] = true
	}
	guardians, children := map[string]int{}, 0
	var ended bool
	for _, g := range pilotGuardians {
		for _, child := range g.children {
			if !stages[child] {
				t.Errorf("%s is linked to %s, who has no sign-in", g.name, child)
			}
			if g.consent == "approved" {
				guardians[child]++
			}
		}
		children = max(children, len(g.children))
		ended = ended || g.consent == "revoked"
	}
	if children != 2 || guardians["learner_s1"] != 2 || !ended || guardians["activity_discussion"] != 0 {
		t.Errorf("one guardian of two, one child of two guardians, one ended link and a learner with none: %+v", pilotGuardians)
	}
}
