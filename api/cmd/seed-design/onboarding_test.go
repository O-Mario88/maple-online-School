package main

import (
	"encoding/json"
	"strings"
	"testing"
)

const onboardingSampleJSON = `{
	"school": {
		"onboarding": {
			"me": {"name": "Admin User", "role": "School Administrator"},
			"profile": {
				"name": "Green Valley Primary School", "type": "Primary School", "country": "Uganda", "city": "Kampala",
				"address": "123 Acacia Road, Kampala", "motto": "Learning Today, Leading Tomorrow",
				"website": "https://www.greenvalley.edu.ug", "examCentreNumber": "P0417", "primary": "#223A58", "secondary": "#D97706",
				"crest": {"$asset": "assets/images/mock/sa-crest.png"}, "banner": {"$asset": "assets/images/mock/sa-banner.png"}
			},
			"plans": [
				{"key": "launch", "body": "A complete digital school.", "recommended": false, "features": ["One", "Two"]},
				{"key": "growth", "body": "More capacity.", "recommended": true, "features": ["Three"]}
			]
		},
		"learnerPlans": {"learners": [{"name": "Doreen Ayo", "class": "P6", "phone": "+256772410226"}, {"name": "Hassan Wafula", "class": "P6", "phone": ""}]}
	}
}`

func TestTheOnboardingSampleIsAPrimarySchoolInUgandaWithItsPictures(t *testing.T) {
	o, err := onboardingFromExport(json.RawMessage(onboardingSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	if o.admin != "Admin User" || o.school.Name != "Green Valley Primary School" || o.level != "primary" || o.country != "UG" {
		t.Fatalf("got %q leading %q (%s, %s)", o.admin, o.school.Name, o.level, o.country)
	}
	if o.school.Town != "Kampala" || o.school.Address != "123 Acacia Road, Kampala" || o.school.Website != "https://www.greenvalley.edu.ug" {
		t.Errorf("profile basics = %+v", o.school)
	}
	if o.centreNumber != "P0417" {
		t.Errorf("exam centre number = %q", o.centreNumber)
	}
	if o.motto != "Learning Today, Leading Tomorrow" || o.primary != "#223A58" || o.secondary != "#D97706" {
		t.Errorf("motto and colours = %q %q %q", o.motto, o.primary, o.secondary)
	}
	if o.crest != "assets/images/mock/sa-crest.png" || o.banner != "assets/images/mock/sa-banner.png" {
		t.Errorf("pictures = %q, %q", o.crest, o.banner)
	}
	if len(o.learners) != 2 || o.learners[0] != (payingLearner{Name: "Doreen Ayo", Class: "P6", Phone: "+256772410226"}) || o.learners[1].Phone != "" {
		t.Errorf("learners = %+v", o.learners)
	}
	if len(o.plans) != 2 || o.plans[1].Key != "growth" || !o.plans[1].Recommended || strings.Join(o.plans[0].Features, "|") != "One|Two" {
		t.Errorf("plans = %+v", o.plans)
	}
}

func TestTheOnboardingSampleMustBeASchoolMapleTakes(t *testing.T) {
	for _, swap := range [][2]string{{`"Primary School"`, `"Nursery School"`}, {`"Uganda"`, `"Ghana"`}} {
		if _, err := onboardingFromExport(json.RawMessage(strings.Replace(onboardingSampleJSON, swap[0], swap[1], 1))); err == nil {
			t.Errorf("a sample with %s should be refused", swap[1])
		}
	}
}
