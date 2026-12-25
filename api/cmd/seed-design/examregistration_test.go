package main

import (
	"encoding/json"
	"testing"
)

const sampleExamRegistrationJSON = `{
  "learner": {"name": "Ruth Nakimuli"},
  "centres": [
    {"slug": "lakeview", "centreNumber": "U0421", "capacity": 1200, "venues": [
      {"code": "U0421", "name": "Lakeview International School", "kind": "main", "hall": "Assembly Hall", "address": "Plot 18", "capacity": 1200, "lat": 0.3239, "lng": 32.5796},
      {"code": "U0422", "name": "Lakeview Annex", "kind": "annex", "hall": "Main Hall", "address": "Plot 22", "capacity": 1500}]},
    {"slug": "greenhill", "centreNumber": "U0387", "capacity": 420, "venues": []}
  ],
  "centresAbroad": [
    {"slug": "savanna-heights", "centreNumber": "12345678", "venues": [
      {"code": "12345678", "name": "Savanna Heights School", "kind": "main", "hall": "Examination Hall B", "address": "Nairobi, Kenya", "capacity": 400}]}
  ],
  "requirement": {"exam": "UCE", "year": 2027, "category": "private", "opensOn": "2026-11-01", "closesOn": "2027-02-28",
    "boardFeeUGX": 220000, "registrationFeeUGX": 50000, "centreChargeUGX": 20000},
  "home": {
    "application": {"id": 27041, "exam": "UCE", "year": 2027, "status": "draft", "draft_step": "candidate",
      "school": {"slug": "lakeview"}, "sitting": {"code": "U0422"}},
    "saved": [{"slug": "lakeview"}, {"slug": "greenhill"}]
  },
  "candidate": {
    "personal": {"full_name": "Ruth Nakimuli", "date_of_birth": "2011-03-14"},
    "academic": {"class": "S4"},
    "guardian": {"name": "Grace Nakimuli", "relationship": "mother"},
    "consent": {"by": "Grace Nakimuli", "at": "2026-12-10T06:24:00Z", "requestedAt": "2026-12-09T15:10:00Z"}
  }
}`

func TestTheExamRegistrationSampleKeepsItsCentresVenuesApplicationAndSaves(t *testing.T) {
	x, err := examRegistrationFromExport(json.RawMessage(sampleExamRegistrationJSON))
	if err != nil {
		t.Fatal(err)
	}
	if x.Learner.Name != "Ruth Nakimuli" || len(x.Centres) != 2 || x.Centres[0].Venues[1].Code != "U0422" {
		t.Fatalf("the learner, centres and venues: %+v", x)
	}
	if len(x.CentresAbroad) != 1 || x.CentresAbroad[0].CentreNumber != "12345678" || x.CentresAbroad[0].Venues[0].Hall != "Examination Hall B" {
		t.Errorf("the centres outside Uganda: %+v", x.CentresAbroad)
	}
	if x.Requirement.BoardFeeUGX != 220000 || x.Requirement.CentreChargeUGX != 20000 || x.Requirement.ClosesOn != "2027-02-28" {
		t.Errorf("the sitting's fees and window: %+v", x.Requirement)
	}
	if x.Requirement.RegistrationFeeUGX != 50000 {
		t.Errorf("the board's registration fee: %+v", x.Requirement)
	}
	if v := x.Centres[0].Venues; v[0].Lat == nil || *v[0].Lat != 0.3239 || *v[0].Lng != 32.5796 || v[1].Lat != nil {
		t.Errorf("where each venue is, when the sample says: %+v", v)
	}
	app := x.Home.Application
	if app == nil || app.ID != 27041 || app.School.Slug != "lakeview" || app.Sitting == nil || app.Sitting.Code != "U0422" {
		t.Fatalf("the application at its venue: %+v", app)
	}
	if got := x.savedSlugs(); len(got) != 2 || got[1] != "greenhill" {
		t.Errorf("the saved schools: %v", got)
	}
	c := x.Candidate
	if c == nil || string(c.Guardian) == "" || c.Consent == nil || c.Consent.By != "Grace Nakimuli" || c.Consent.At.IsZero() || c.Consent.RequestedAt.IsZero() {
		t.Fatalf("her details and her mother's consent: %+v", c)
	}
}

func TestTheExamRegistrationSampleNeedsItsGuardianToGiveConsent(t *testing.T) {
	var raw map[string]any
	if err := json.Unmarshal([]byte(sampleExamRegistrationJSON), &raw); err != nil {
		t.Fatal(err)
	}
	raw["candidate"].(map[string]any)["consent"].(map[string]any)["by"] = "Someone Else"
	other, _ := json.Marshal(raw)
	if _, err := examRegistrationFromExport(other); err == nil {
		t.Error("consent from anyone but the guardian she named is refused")
	}
}

func TestTheExamRegistrationSampleNeedsACentreForItsApplication(t *testing.T) {
	broken := `{"learner": {"name": "Ruth Nakimuli"}, "centres": [], "requirement": {"exam": "UCE", "year": 2027},
	  "home": {"application": {"id": 1, "exam": "UCE", "year": 2027, "status": "draft", "school": {"slug": "lakeview"}}, "saved": []}}`
	if _, err := examRegistrationFromExport(json.RawMessage(broken)); err == nil {
		t.Error("an application through a centre the sample doesn't list is refused")
	}
}

func TestTheExamRegistrationSampleSendsOnlyDocumentsTheSittingAsksFor(t *testing.T) {
	var raw map[string]any
	if err := json.Unmarshal([]byte(sampleExamRegistrationJSON), &raw); err != nil {
		t.Fatal(err)
	}
	raw["requirement"].(map[string]any)["documents"] = []any{map[string]any{"key": "photo", "label": "Passport photo", "required": true}}
	for key, want := range map[string]bool{"photo": true, "visa": false} {
		raw["candidate"].(map[string]any)["documents"] = []any{map[string]any{"key": key, "fileName": "a.jpg", "at": "2026-12-12T07:24:00Z", "file": map[string]any{"$asset": "a.jpg"}}}
		body, _ := json.Marshal(raw)
		if _, err := examRegistrationFromExport(body); (err == nil) != want {
			t.Errorf("a file for %q: %v", key, err)
		}
	}
}
