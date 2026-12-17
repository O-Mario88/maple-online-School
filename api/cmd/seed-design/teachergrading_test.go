package main

import (
	"encoding/json"
	"testing"
	"time"
)

func TestTeacherGradingFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"title": "Quadratic Equations – Problem Set 2",
		"dueAt": "2026-10-31T23:59:00Z",
		"prompt": "Solve all 3.",
		"steps": [{"question": "Q1.", "working": "(x − 2)(x − 3) = 0", "answer": "x = 2 or x = 3", "highlight": "Correct."}],
		"submissions": [
			{"id": "sub-1", "name": "Amina K.", "submittedAt": "Submitted 28 Oct, 10:14 AM", "photo": {"$asset": "assets/a.jpg"}, "score": null, "maxScore": 100, "status": "Needs Review", "filename": "Amina.pdf"},
			{"id": "sub-2", "name": "Daniel O.", "submittedAt": "Submitted 27 Oct, 4:15 PM", "photo": {"$asset": "assets/d.jpg"}, "score": 92, "maxScore": 100, "status": "AI Scored", "filename": "Daniel.pdf"},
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
	// The teacher home's ungraded count includes the two papers not marked yet.
	if got.ungraded() != 2 {
		t.Fatalf("ungraded = %d, want 2", got.ungraded())
	}
	if got.assets["teacher-grading/a.jpg"] != "assets/a.jpg" {
		t.Fatalf("unexpected asset map: %+v", got.assets)
	}
	// Each paper was handed in when the sample says, in the due date's year, on Kampala's clock.
	if want := time.Date(2026, 10, 28, 10, 14, 0, 0, kampala); !got.subs[0].submittedAt.Equal(want) {
		t.Fatalf("Amina submitted %v, want %v", got.subs[0].submittedAt, want)
	}
	if want := time.Date(2026, 10, 27, 16, 15, 0, 0, kampala); !got.subs[1].submittedAt.Equal(want) {
		t.Fatalf("Daniel submitted %v, want %v", got.subs[1].submittedAt, want)
	}
	if !got.subs[2].submittedAt.IsZero() {
		t.Fatalf("a paper with no time keeps none: %v", got.subs[2].submittedAt)
	}
	// Every paper shows the sample's worked steps, and the assignment its prompt.
	if got.prompt != "Solve all 3." || len(got.steps) != 1 || got.steps[0]["answer"] != "x = 2 or x = 3" {
		t.Fatalf("prompt %q, steps %+v", got.prompt, got.steps)
	}
}

func TestTeacherAssignmentCardsFromExport(t *testing.T) {
	raw := json.RawMessage(`{"assignments": [
		{"title": "Problem Set 2", "instructions": "Solve.", "maxScore": 100, "published": true, "format": "homework", "requireViva": true, "rubricCount": 5, "dueInDays": 3, "dueTime": "23:59"},
		{"title": "Lab Draft", "instructions": "Measure.", "maxScore": 50, "published": false, "format": "practical", "requireViva": false, "rubricCount": 3, "dueInDays": 7, "dueTime": "17:00"},
		{"title": "Quick Quiz", "instructions": "Balance.", "maxScore": 40, "published": true, "format": "quiz", "requireViva": false, "rubricCount": 3, "dueInDays": 14, "dueTime": "17:00"}
	]}`)
	now := time.Date(2026, 12, 14, 9, 0, 0, 0, kampala)
	cards, err := teacherAssignmentCardsFromExport(raw, now)
	if err != nil {
		t.Fatal(err)
	}
	if len(cards) != 3 {
		t.Fatalf("got %d cards", len(cards))
	}
	lab := cards[1]
	if lab.published || lab.maxScore != 50 || lab.format != "practical" || lab.viva || lab.kind != "assignment" {
		t.Fatalf("lab = %+v", lab)
	}
	if want := time.Date(2026, 12, 21, 17, 0, 0, 0, kampala); !lab.dueAt.Equal(want) {
		t.Fatalf("lab due %v, want %v", lab.dueAt, want)
	}
	// A quiz is stored as one, so the API reads it back as a quiz.
	if cards[2].kind != "quiz" || !cards[0].viva {
		t.Fatalf("cards = %+v", cards)
	}
}

// The grader's set is one of the board's cards, so it falls due when the board says; without a card, in three days.
func TestGraderDue(t *testing.T) {
	now := time.Date(2026, 12, 14, 9, 0, 0, 0, kampala)
	cards := []teacherAssignmentCard{
		{title: "Lab Draft", dueAt: now.AddDate(0, 0, 7)},
		{title: "Problem Set 2", dueAt: time.Date(2026, 12, 17, 23, 59, 0, 0, kampala)},
	}
	if got, want := graderDue(cards, "Problem Set 2", now), time.Date(2026, 12, 17, 23, 59, 0, 0, kampala); !got.Equal(want) {
		t.Errorf("due %v, want the board's %v", got, want)
	}
	if got, want := graderDue(cards, "Not on the board", now), now.Add(3*24*time.Hour); !got.Equal(want) {
		t.Errorf("due %v, want %v", got, want)
	}
}
