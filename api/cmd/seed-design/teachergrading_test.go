package main

import (
	"encoding/json"
	"testing"
)

func TestTeacherGradingFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"title": "Quadratic Equations – Problem Set 2",
		"submissions": [
			{"id": "sub-1", "name": "Amina K.", "photo": {"$asset": "assets/a.jpg"}, "score": null, "maxScore": 100, "status": "Needs Review", "filename": "Amina.pdf"},
			{"id": "sub-2", "name": "Daniel O.", "photo": {"$asset": "assets/d.jpg"}, "score": 92, "maxScore": 100, "status": "AI Scored", "filename": "Daniel.pdf"},
			{"id": "sub-3", "name": "Peter K.", "photo": {"$asset": "assets/p.jpg"}, "score": 76, "maxScore": 100, "status": "Graded", "filename": "Peter.pdf"}
		]
	}`)
	got, err := teacherGradingFromExport(raw)
	if err != nil {
		t.Fatalf("teacherGradingFromExport: %v", err)
	}
	if len(got.subs) != 3 {
		t.Fatalf("expected 3 submissions, got %d", len(got.subs))
	}
	if got.subs[0].status != "needs_review" || got.subs[1].status != "ai_scored" || got.subs[2].status != "graded" {
		t.Fatalf("unexpected statuses: %+v", got.subs)
	}
	if got.assets["teacher-grading/a.jpg"] != "assets/a.jpg" {
		t.Fatalf("unexpected asset map: %+v", got.assets)
	}
}
