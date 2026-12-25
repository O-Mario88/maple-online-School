package main

import (
	"encoding/json"
	"testing"
)

const sampleMyApplicationsJSON = `{
  "candidate": {
    "learner": {"name": "Asha Namutebi"},
    "office": {"slug": "lakeview", "name": "Joel Kaggwa"},
    "personal": {"full_name": "Asha Namutebi"}, "academic": {}, "guardian": {"name": "Mary Namutebi"},
    "consent": {"by": "Mary Namutebi", "at": "2026-12-13T07:00:00Z", "requestedAt": "2026-12-12T16:20:00Z"},
    "subjects": ["ENG"],
    "documents": [{"key": "photo", "fileName": "photo.jpg", "at": "2026-12-14T12:06:00Z", "file": {"$asset": "p.jpg"}, "status": "rejected", "note": "The background is not plain."}],
    "correctionDueAt": "2027-01-15T14:00:00Z"
  },
  "applications": [
    {"id": 27058, "slug": "lakeview", "status": "returned", "sitting": "U0422", "events": [
      {"from": null, "to": "draft", "note": "Application started.", "at": "2026-12-12T07:00:00Z", "by": "learner"},
      {"from": "draft", "to": "submitted", "note": "", "at": "2026-12-14T12:08:00Z", "by": "learner"},
      {"from": "submitted", "to": "returned", "note": "Send a new photo.", "at": "2026-12-18T07:24:00Z", "by": "school"}]},
    {"id": 26987, "slug": "greenhill", "status": "withdrawn", "sitting": null, "events": [
      {"from": null, "to": "draft", "note": "", "at": "2026-12-04T09:10:00Z", "by": "learner"},
      {"from": "draft", "to": "withdrawn", "note": "", "at": "2026-12-11T11:17:00Z", "by": "learner"}]}
  ]
}`

func TestTheMyApplicationsSampleKeepsEachApplicationWithItsTimeline(t *testing.T) {
	x, err := myApplicationsFromExport(json.RawMessage(sampleMyApplicationsJSON))
	if err != nil {
		t.Fatal(err)
	}
	if x.Candidate.Learner.Name != "Asha Namutebi" || x.Candidate.Office.Name != "Joel Kaggwa" || len(x.Applications) != 2 {
		t.Fatalf("the candidate, the exam office and the applications: %+v", x)
	}
	returned, withdrawn := x.Applications[0], x.Applications[1]
	if at := returned.submittedAt(); at == nil || at.Format("2006-01-02 15:04") != "2026-12-14 12:08" {
		t.Errorf("when it was sent: %v", at)
	}
	if withdrawn.submittedAt() != nil {
		t.Errorf("an application never sent has no sent time: %v", withdrawn.submittedAt())
	}
	if d := x.Candidate.Documents[0]; d.Status != "rejected" || d.Note == "" {
		t.Errorf("the school's answer on her photo: %+v", d)
	}
}

func TestTheMyApplicationsSampleRefusesATimelineThatDoesNotReachItsStatus(t *testing.T) {
	for name, change := range map[string]func(app map[string]any){
		"ends elsewhere":     func(app map[string]any) { app["status"] = "accepted" },
		"skips a step":       func(app map[string]any) { app["events"].([]any)[2].(map[string]any)["from"] = "under_review" },
		"has no events":      func(app map[string]any) { app["events"] = []any{} },
		"goes back in time":  func(app map[string]any) { app["events"].([]any)[2].(map[string]any)["at"] = "2026-12-01T07:00:00Z" },
		"is by someone else": func(app map[string]any) { app["events"].([]any)[2].(map[string]any)["by"] = "board" },
	} {
		var raw map[string]any
		if err := json.Unmarshal([]byte(sampleMyApplicationsJSON), &raw); err != nil {
			t.Fatal(err)
		}
		change(raw["applications"].([]any)[0].(map[string]any))
		body, _ := json.Marshal(raw)
		if _, err := myApplicationsFromExport(body); err == nil {
			t.Errorf("a timeline that %s is refused", name)
		}
	}
}
