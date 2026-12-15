package main

import (
	"slices"
	"strings"
	"testing"
)

func TestEveryClassLevelMapleTeachesHasALearnerToTestItWith(t *testing.T) {
	plan := levelLearners()
	want := []string{"P4", "P5", "P6", "P7", "S1", "S2", "S3", "S4", "S5", "S6"}
	if len(plan) != len(want) {
		t.Fatalf("one learner a level: got %d", len(plan))
	}
	emails, names := map[string]bool{}, map[string]bool{}
	for i, l := range plan {
		if l.level != want[i] {
			t.Errorf("learner %d is in %s, want %s", i, l.level, want[i])
		}
		if notTaught[l.level] {
			t.Errorf("%s is not a level Maple teaches", l.level)
		}
		if !strings.HasSuffix(l.email, "@"+designEmailDomain) || emails[l.email] {
			t.Errorf("%s: a sign-in of its own on the design domain: %s", l.level, l.email)
		}
		emails[l.email] = true
		if len(l.classmates) < 2 {
			t.Errorf("%s: a class needs classmates, got %v", l.level, l.classmates)
		}
		for _, n := range append([]string{l.name}, l.classmates...) {
			if names[n] {
				t.Errorf("%s: %s is in another level too", l.level, n)
			}
			names[n] = true
		}
	}
}

func TestALevelLearnersTakeACombinationWithGeneralPaperAndASubsidiary(t *testing.T) {
	if !slices.Contains(aLevelSubjects, "GP") || !slices.Contains(aLevelSubjects, "SICT") {
		t.Errorf("General Paper and a subsidiary: %v", aLevelSubjects)
	}
	principals := 0
	for _, c := range aLevelSubjects {
		if c != "GP" && c != "SICT" && c != "SMATH" {
			principals++
		}
	}
	if principals != 3 {
		t.Errorf("three principal subjects, got %d", principals)
	}
}
