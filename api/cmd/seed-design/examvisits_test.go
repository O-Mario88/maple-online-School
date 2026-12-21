package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

const visitsSample = `{"day":{"today":"2026-12-21","day":"2026-12-21"},"candidates":[
	{"id":1,"slug":"lakeview","status":"appointment_scheduled","learner":{"name":"A"},
	 "documents":[{"key":"identity"},{"key":"report"}],
	 "events":[{"to":"accepted","at":"2026-12-05T08:00:00Z","by":"school"},{"from":"accepted","to":"appointment_scheduled","note":"Appointment 2026-12-21T09:00:00+03:00","at":"2026-12-06T08:00:00Z","by":"learner"}],
	 "slot":{"startsAt":"2026-12-21T06:00:00Z","endsAt":"2026-12-21T06:30:00Z","places":1,"location":"Lakeview","office":"Office"},
	 "checked":{"checkedInAt":"2026-12-21T06:02:00Z","originals":["identity","report"],"identityMatchedAt":"2026-12-21T06:05:00Z",
	   "signature":{"name":"B","relationship":"Mother","strokes":[[1,2,3,4]],"signedAt":"2026-12-21T06:06:00Z"},
	   "evidence":{"fileName":"e.pdf","at":"2026-12-21T06:07:00Z"}}},
	{"id":2,"slug":"lakeview","status":"appointment_scheduled","learner":{"name":"C"},
	 "events":[{"to":"appointment_scheduled","note":"Appointment 2026-12-21T09:30:00+03:00","at":"2026-12-06T08:00:00Z","by":"learner"}],
	 "slot":{"startsAt":"2026-12-21T06:30:00Z","endsAt":"2026-12-21T07:00:00Z","places":1,"location":"Lakeview","office":"Office"},"checked":null}]}`

func TestTheVisitsSampleAgreesWithItself(t *testing.T) {
	for name, c := range map[string]struct{ was, is, wrong string }{
		"agrees":                     {"", "", ""},
		"not booked":                 {`"id":2,"slug":"lakeview","status":"appointment_scheduled"`, `"id":2,"slug":"lakeview","status":"accepted"`, "application 2"},
		"the same application twice": {`"id":2`, `"id":1`, "twice"},
		"another day":                {`"startsAt":"2026-12-21T06:30:00Z","endsAt":"2026-12-21T07:00:00Z"`, `"startsAt":"2026-12-22T06:30:00Z","endsAt":"2026-12-22T07:00:00Z"`, "2026-12-21"},
		"a time shared":              {`"startsAt":"2026-12-21T06:30:00Z"`, `"startsAt":"2026-12-21T06:00:00Z"`, "same time"},
		"a timeline of another time": {`09:30:00+03:00`, `10:30:00+03:00`, "timeline"},
		"an unknown original":        {`["identity","report"]`, `["passport"]`, "passport"},
	} {
		raw := visitsSample
		if c.was != "" {
			raw = strings.Replace(raw, c.was, c.is, 1)
			if raw == visitsSample {
				t.Fatalf("%s: nothing to replace", name)
			}
		}
		_, err := examVisitsFromExport(json.RawMessage(raw))
		if (err == nil) != (c.wrong == "") || (err != nil && !strings.Contains(err.Error(), c.wrong)) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestTheVisitsFallOnTheDayTheSeederRuns(t *testing.T) {
	x, err := examVisitsFromExport(json.RawMessage(visitsSample))
	if err != nil {
		t.Fatal(err)
	}
	// Half past midnight in Kampala is still the day before in UTC.
	got := x.on(time.Date(2027, 1, 14, 21, 30, 0, 0, time.UTC)).Candidates[0]
	if want := time.Date(2027, 1, 15, 6, 0, 0, 0, time.UTC); !got.Slot.StartsAt.Equal(want) || !got.Slot.EndsAt.Equal(want.Add(30*time.Minute)) {
		t.Errorf("the visit is at %s", got.Slot.StartsAt)
	}
	if want := time.Date(2027, 1, 15, 6, 6, 0, 0, time.UTC); !got.Checked.Signature.SignedAt.Equal(want) {
		t.Errorf("signed at %s", got.Checked.Signature.SignedAt)
	}
	if note := got.Events[1].Note; note != "Appointment 2027-01-15T09:00:00+03:00" {
		t.Errorf("the timeline says %q", note)
	}
	if !got.Events[1].At.Equal(time.Date(2026, 12, 6, 8, 0, 0, 0, time.UTC)) {
		t.Errorf("the booking itself stays when it was made, not %s", got.Events[1].At)
	}
	if again := x.Candidates[0].Slot.StartsAt; !again.Equal(time.Date(2026, 12, 21, 6, 0, 0, 0, time.UTC)) {
		t.Errorf("the sample itself changed to %s", again)
	}
}
