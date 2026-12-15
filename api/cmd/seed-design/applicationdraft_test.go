package main

import (
	"encoding/json"
	"testing"
)

func TestTheSampleDraftApplicationIsTheLearnersDraftOnMaple(t *testing.T) {
	pages := pagesExport{Pages: map[string]json.RawMessage{"learner": json.RawMessage(`{"schoolNetwork": {"apply": {
		"intake": "Term 1, 2027",
		"draft": {"schoolId": "riverside", "form": {"first": "Aisha", "guardian": {"name": "John Kato"}, "consent": false}}
	}}}`)}}
	d, err := draftFromExport(pages)
	if err != nil {
		t.Fatal(err)
	}
	if d.SchoolID != "riverside" {
		t.Errorf("the draft's school: %q", d.SchoolID)
	}
	var form map[string]any
	if err := json.Unmarshal(d.Form, &form); err != nil || form["first"] != "Aisha" {
		t.Errorf("the draft's form is kept as the sample has it: %s %v", d.Form, err)
	}
}

func TestAnExportWithoutADraftSaysSo(t *testing.T) {
	for name, learner := range map[string]string{
		"no network":    `{}`,
		"no draft":      `{"schoolNetwork": {"apply": {}}}`,
		"no school":     `{"schoolNetwork": {"apply": {"draft": {"form": {"first": "A"}}}}}`,
		"no form":       `{"schoolNetwork": {"apply": {"draft": {"schoolId": "riverside"}}}}`,
		"not a learner": `[]`,
	} {
		if _, err := draftFromExport(pagesExport{Pages: map[string]json.RawMessage{"learner": json.RawMessage(learner)}}); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}
