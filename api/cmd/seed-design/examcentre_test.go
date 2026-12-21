package main

import (
	"encoding/json"
	"strings"
	"testing"
)

const sampleCentreSetupJSON = `{
  "centre": {"name": "Lakeview International School", "centre_number": "U0421"}, "exam": "UCE", "year": 2027,
  "window": {"closes_on": "2027-02-28"}, "fees": {"board_ugx": 220000, "inspection_ugx": 150000, "annex_ugx": 100000},
  "offer": {"rooms": 30, "room_capacity": 40, "capacity": 1200, "centre_charge_ugx": 20000, "register_by": "2027-02-28"},
  "venues": [{"id": 1, "code": "U0421", "places": 900}, {"id": 2, "code": "U0422", "places": 300}],
  "documents": [{"key": "seating", "label": "Seating plan", "required": true, "file": {"file_name": "Seating plan (UCE).pdf", "status": "accepted", "uploaded_at": "2026-12-10T08:30:00Z"}}],
  "visits": [{"kind": "inspection", "venue": null, "starts_at": "2027-01-12T07:00:00Z"}, {"kind": "annex", "venue": 2, "starts_at": "2027-01-13T07:00:00Z"}]
}`

func TestTheExamCentreSampleAgreesWithTheLearnersPages(t *testing.T) {
	exams, err := examRegistrationFromExport(json.RawMessage(sampleExamRegistrationJSON))
	if err != nil {
		t.Fatal(err)
	}
	x, err := centreSetupFromExport(json.RawMessage(sampleCentreSetupJSON), exams)
	if err != nil {
		t.Fatal(err)
	}
	if x.Documents[0].Label != "Seating plan" || x.Documents[0].File.Status != "accepted" || x.venueCode(*x.Visits[1].Venue) != "U0422" {
		t.Errorf("its documents and visits: %+v", x)
	}
	for name, change := range map[string][2]string{
		"another centre":          {`"centre_number": "U0421"`, `"centre_number": "U0999"`},
		"another board fee":       {`"board_ugx": 220000`, `"board_ugx": 45000`},
		"rooms that don't add up": {`"rooms": 30`, `"rooms": 24`},
		"places left out":         {`"places": 300`, `"places": 240`},
		"a visit to no venue":     {`"venue": 2`, `"venue": 9`},
	} {
		if _, err := centreSetupFromExport(json.RawMessage(strings.Replace(sampleCentreSetupJSON, change[0], change[1], 1)), exams); err == nil {
			t.Errorf("a sample with %s was accepted", name)
		}
	}
}
