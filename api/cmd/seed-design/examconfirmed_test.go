package main

import (
	"encoding/json"
	"strings"
	"testing"
)

const sampleExamConfirmedJSON = `{
  "candidate": {"learner": {"name": "Martha Kisakye"}, "guardian": {"name": "Lydia Kisakye"}, "subjects": ["ENG"]},
  "application": {"id": 27019, "slug": "lakeview", "status": "official_confirmed", "sitting": "U0422", "events": [
    {"from": null, "to": "draft", "note": "", "at": "2026-11-03T08:00:00Z", "by": "learner"},
    {"from": "draft", "to": "official_confirmed", "note": "", "at": "2026-12-10T11:26:00Z", "by": "school"}]},
  "evidence": {"kind": "index_number", "ref": "UCE/27/88431"},
  "papers": [{"subject": "ENG", "name": "English", "sits_on": "2027-05-10", "starts": "09:00", "minutes": 180}]
}`

func TestTheConfirmedSampleHasTheBoardsEvidenceAndItsPapers(t *testing.T) {
	x, err := examConfirmedFromExport(json.RawMessage(sampleExamConfirmedJSON))
	if err != nil {
		t.Fatal(err)
	}
	if x.Candidate.Learner.Name != "Martha Kisakye" || x.Evidence.Ref != "UCE/27/88431" || len(x.Papers) != 1 || x.Papers[0].Starts != "09:00" {
		t.Errorf("the candidate, evidence and papers: %+v", x)
	}
	for name, change := range map[string][2]string{
		"has no candidate":              {`"Martha Kisakye"`, `""`},
		"has no evidence":               {`"UCE/27/88431"`, `" "`},
		"isn't confirmed":               {`"official_confirmed", "sitting"`, `"official_pending", "sitting"`},
		"leaves out a subject she sits": {`"subjects": ["ENG"]`, `"subjects": ["ENG", "PHY"]`},
	} {
		if _, err := examConfirmedFromExport(json.RawMessage(strings.Replace(sampleExamConfirmedJSON, change[0], change[1], 1))); err == nil {
			t.Errorf("a sample that %s is refused", name)
		}
	}
}
