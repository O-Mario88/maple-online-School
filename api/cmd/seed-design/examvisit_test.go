package main

import (
	"encoding/json"
	"strings"
	"testing"
)

const sampleExamVisitJSON = `{
  "candidate": {"learner": {"name": "Stella Kirabo"}, "guardian": {"name": "Harriet Kirabo"}},
  "application": {"id": 27033, "slug": "lakeview", "status": "appointment_scheduled", "sitting": "U0422", "events": [
    {"from": null, "to": "draft", "note": "", "at": "2026-12-07T08:00:00Z", "by": "learner"},
    {"from": "draft", "to": "appointment_scheduled", "note": "", "at": "2026-12-16T10:20:00Z", "by": "learner"}]},
  "slots": [{"startsAt": "2027-02-17T08:00:00Z", "endsAt": "2027-02-17T08:30:00Z", "places": 3, "location": "Lakeview", "office": "Examinations Office"}],
  "booked": "2027-02-17T08:00:00Z"
}`

func TestTheExamVisitSampleBooksOneOfTheOfficesTimes(t *testing.T) {
	x, err := examVisitFromExport(json.RawMessage(sampleExamVisitJSON))
	if err != nil {
		t.Fatal(err)
	}
	if x.Candidate.Learner.Name != "Stella Kirabo" || len(x.Slots) != 1 || !x.Slots[0].StartsAt.Equal(x.Booked) {
		t.Errorf("the candidate and her time: %+v", x)
	}
	for name, change := range map[string][2]string{
		"books no such time":      {`"booked": "2027-02-17T08:00:00Z"`, `"booked": "2027-02-18T08:00:00Z"`},
		"has no candidate":        {`"Stella Kirabo"`, `""`},
		"isn't booked":            {`"status": "appointment_scheduled"`, `"status": "accepted"`},
		"has a time of no length": {`"endsAt": "2027-02-17T08:30:00Z"`, `"endsAt": "2027-02-17T08:00:00Z"`},
	} {
		if _, err := examVisitFromExport(json.RawMessage(strings.Replace(sampleExamVisitJSON, change[0], change[1], 1))); err == nil {
			t.Errorf("a sample that %s is refused", name)
		}
	}
}
