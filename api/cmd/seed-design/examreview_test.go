package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestTheReviewSampleAgreesWithItselfAndTheLearnersPages(t *testing.T) {
	exams := sampleExamRegistration{Requirement: sampleExamRequirement{Exam: "UCE", Year: 2027}}
	var mine sampleMyApplications
	mine.Candidate.Office.Slug = "lakeview"
	mine.Applications = []sampleMyApplication{{ID: 9, Slug: "lakeview", Status: "returned"}, {ID: 8, Slug: "kigezi", Status: "submitted"}}
	candidate := `{"id":%ID%,"slug":"lakeview","status":"%S%","learner":{"name":"A"},"correctionDueAt":%DUE%,"events":[{"to":"%S%","at":"2026-12-14T08:03:00Z","by":"learner"}]}`
	one := func(id, status, due string) string {
		return strings.NewReplacer("%ID%", id, "%S%", status, "%DUE%", due).Replace(candidate)
	}
	for name, c := range map[string]struct {
		candidates, sitting string
		count               string
		wrong               string
	}{
		"agrees":                     {one("1", "submitted", "null"), `"exam":"UCE","year":2027`, "2", ""},
		"another sitting":            {one("1", "submitted", "null"), `"exam":"UCE","year":2026`, "2", "sitting"},
		"a wrong count":              {one("1", "submitted", "null"), `"exam":"UCE","year":2027`, "24", "counts 24"},
		"the same application twice": {one("9", "submitted", "null"), `"exam":"UCE","year":2027`, "2", "twice"},
		"a correction with no date":  {one("1", "returned", "null"), `"exam":"UCE","year":2027`, "2", "date"},
	} {
		raw := json.RawMessage(`{"candidates":[` + c.candidates + `],"queue":{` + c.sitting + `,"count":` + c.count + `}}`)
		_, err := examReviewFromExport(raw, exams, mine)
		if (err == nil) != (c.wrong == "") || (err != nil && !strings.Contains(err.Error(), c.wrong)) {
			t.Errorf("%s: %v", name, err)
		}
	}
}
