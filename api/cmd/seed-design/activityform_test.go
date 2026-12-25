package main

import (
	"encoding/json"
	"slices"
	"testing"
	"time"
)

// A cut of the activity form's sample as the app exports it.
const activityFormExport = `{"activityForm": {
  "lists": {"skills": [{"key": "thinking", "label": "Critical thinking and problem-solving"}], "resources": [{"key": "video", "label": "Understanding Percentage Profit (video)"}]},
  "draft": {
    "title": "Starting a School Business", "type": "integration", "classId": "s1-east", "subject": "mathematics", "topic": "Business Arithmetic", "subtopic": "profit-loss",
    "difficulty": "intermediate", "outcomes": ["o1", "o2", "o3", "o4"], "skills": ["thinking"], "evidence": ["comparison_table"],
    "tasks": [{"id": "t1", "text": "Calculate.", "outcome": "o2", "prompt": "Which limit?", "resource": ""}, {"id": "t2", "text": "Recommend.", "outcome": "o4", "prompt": "", "resource": "video"}],
    "guidance": {"mode": "guided", "steps": {"plan": {"prompts": ["Why?"], "required": true, "photos": true, "expected": "A table."}}, "strategies": ["table"], "explainStrategy": true, "checks": ["units"], "afterMarking": "What next?"},
    "partTwo": {"challenge": "condition", "minutes": "10", "change": {"label": "Transport for beans", "per": "per bag"}, "results": [{"label": "Profit", "value": "UGX 45,000"}], "conclusions": "Switch to maize."},
    "criteria": [{"id": "c1", "name": "Planning", "marks": "3", "outcome": "o4", "look": "A method.", "part": "plan", "levels": {"further": "None.", "developing": "One product.", "demonstrating": "Both."}},
                 {"id": "c2", "name": "Part 2 · Changed costs", "marks": "2", "outcome": "", "look": "Checked.", "part": "two", "levels": {"further": "A", "developing": "B", "demonstrating": "C"}}],
    "misconceptions": ["Ignoring transport"], "otherMethods": true, "partMarks": true,
    "settings": {"purpose": "regular", "opens": "21/12/2026", "due": "28/12/2026"},
    "followUp": {"on": true, "task": "printing", "purpose": "reassessment", "category": "independent", "receivers": "performance", "below": "60", "rules": ["calculation"], "retention": true}
  }}}`

func TestTheFormsSampleBecomesADraftOnStoredRecords(t *testing.T) {
	f, err := activityFormFromExport(pagesExport{Pages: map[string]json.RawMessage{"teacher": json.RawMessage(activityFormExport)}})
	if err != nil {
		t.Fatal(err)
	}
	if f.resourceNames["video"] != "Understanding Percentage Profit" {
		t.Errorf("the library item: %v", f.resourceNames)
	}
	at := formRecords{school: 11, class: 49, topic: 13, followUp: 19, outcomes: formOutcomes(f.Outcomes, []int64{64, 65}),
		skills: map[string]int64{"thinking": 5}, resources: map[string]string{"video": "b430"}}
	body, err := f.draftBody(activityPageFixture(t).activityBody(activityPlace{level: 5, subject: 7, topics: []int64{13}, outcomes: []int64{64, 65}}), at)
	if err != nil {
		t.Fatal(err)
	}

	if body["publish"] != false || body["title"] != "Starting a School Business" {
		t.Errorf("the draft: publish %v, title %v", body["publish"], body["title"])
	}
	if got := body["competency_ids"].([]int64); !slices.Equal(got, []int64{64, 65}) {
		t.Errorf("its outcomes: %v", got)
	}
	if due := body["due_at"].(time.Time); due.UTC().Format(time.RFC3339) != "2026-12-28T14:00:00Z" {
		t.Errorf("due %v", due.UTC())
	}
	criteria := body["rubric"].(map[string]any)["criteria"].([]map[string]any)
	if criteria[0]["part"] != "plan" || criteria[0]["competency_id"] != int64(65) || criteria[1]["second_part"] != true || criteria[1]["part"] != "" || criteria[1]["competency_id"] != nil {
		t.Errorf("its criteria: %v", criteria)
	}
	change := body["second_part"].(map[string]any)["detail"].(map[string]any)["change"].(map[string]any)
	if change["label"] != "Transport for beans" || change["per"] != "per bag" || change["to"] != int64(15000) {
		t.Errorf("what changes: %v", change)
	}

	draft := body["form"].(map[string]any)["draft"].(map[string]any)
	if draft["topic"] != "13" || draft["followUp"].(map[string]any)["task"] != "19" || !slices.Equal(draft["skills"].([]string), []string{"5"}) {
		t.Errorf("the form names %v, %v, %v", draft["topic"], draft["followUp"], draft["skills"])
	}
	second := draft["tasks"].([]any)[1].(map[string]any)
	if second["outcome"] != "65" || second["resource"] != "b430" || second["text"] != "Recommend." {
		t.Errorf("the form's second task: %v", second)
	}
	if f.raw["topic"] != "Business Arithmetic" || f.raw["tasks"].([]any)[1].(map[string]any)["outcome"] != "o4" {
		t.Error("the sample itself was changed")
	}
}

func TestTheFormsSampleIsRefusedWithoutItsParts(t *testing.T) {
	for name, raw := range map[string]string{"no form": `{}`, "no tasks": `{"activityForm": {"draft": {"title": "A"}}}`} {
		if _, err := activityFormFromExport(pagesExport{Pages: map[string]json.RawMessage{"teacher": json.RawMessage(raw)}}); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}
