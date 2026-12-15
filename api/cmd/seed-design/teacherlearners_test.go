package main

import (
	"encoding/json"
	"testing"
)

func TestTeacherLearnersFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"course": "O-Level Mathematics",
		"term": "Term 3",
		"myClasses": [
			{"id": "mc-1", "title": "O-Level Mathematics"},
			{"id": "mc-2", "title": "O-Level Science"}
		],
		"competencies": [
			{"key": "num", "singleLine": "Number & Algebra"},
			{"key": "trig", "singleLine": "Trigonometry"}
		],
		"students": [
			{"id": "m-1", "name": "Amina K.", "photo": {"$asset": "assets/a.jpg"}, "scores": [92, 78]},
			{"id": "m-2", "name": "Daniel O.", "photo": {"$asset": "assets/d.jpg"}, "scores": [76, 65]}
		]
	}`)
	got, err := teacherLearnersFromExport(raw)
	if err != nil {
		t.Fatalf("teacherLearnersFromExport: %v", err)
	}
	if got.term != "Term 3" || len(got.cohorts) != 2 || len(got.competencies) != 2 || len(got.students) != 2 {
		t.Fatalf("unexpected parsed seed: %+v", got)
	}
	if got.students[0].photoKey != "teacher-learners/a.jpg" || got.assets["teacher-learners/a.jpg"] != "assets/a.jpg" {
		t.Fatalf("unexpected photo asset mapping: %+v", got.assets)
	}
}
