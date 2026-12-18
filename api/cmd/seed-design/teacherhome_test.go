package main

import (
	"encoding/json"
	"testing"
	"time"
)

const sampleTeacherHomeJSON = `{
  "firstName": "Sarah",
  "nextClass": {
    "subject": "O-Level Mathematics",
    "startsInMinutes": 25,
    "time": "10:00 AM – 11:00 AM (1 hour)",
    "enrolled": 24,
    "topic": "Quadratic Equations – Solving by Factorization",
    "thumb": {"$asset": "src/mock/images/teacher-home-live.jpg"}
  },
  "ungraded": {"count": 12, "overdue": 3},
  "earnings": {
    "week": 420000, "change": 12, "month": 1680000, "allTime": 4950000,
    "days": [
      {"day": "Mon", "amount": 150000},
      {"day": "Tue", "amount": 120000},
      {"day": "Wed", "amount": 0}
    ]
  },
  "queue": [
    {"title": "Respond to student questions", "detail": "8 new messages"},
    {"title": "Prepare tomorrow’s lesson", "detail": "O-Level Science: Photosynthesis"}
  ],
  "flagged": [
    {"name": "Emmanuel K.", "course": "O-Level Mathematics", "score": 42, "reason": "Missed 3 assignments", "photo": {"$asset": "src/mock/images/teacher-home-emmanuel.png"}},
    {"name": "Grace A.", "course": "O-Level Science", "score": 48, "reason": "Low quiz scores", "photo": {"$asset": "src/mock/images/teacher-home-grace.png"}}
  ],
  "schedule": [
    {"time": "10:00 AM – 11:00 AM", "title": "O-Level Mathematics", "kind": "Live class", "now": true},
    {"time": "11:30 AM – 12:30 PM", "title": "Homework Help Session", "kind": "1-on-1 Tutoring"}
  ]
}`

func TestTeacherHomeExportParsesSampleRecordsAndPictures(t *testing.T) {
	h, err := teacherHomeFromExport(json.RawMessage(sampleTeacherHomeJSON))
	if err != nil {
		t.Fatal(err)
	}
	if h.nextSubject != "O-Level Mathematics" || h.nextStartsIn != 25 || h.enrolled != 24 {
		t.Errorf("next class: %+v", h)
	}
	if h.ungraded != 12 || h.overdue != 3 || h.unreadMessages != 8 {
		t.Errorf("counts: ungraded=%d overdue=%d unread=%d", h.ungraded, h.overdue, h.unreadMessages)
	}
	if h.tomorrowSubject != "O-Level Science" || h.tomorrowTitle != "Photosynthesis" {
		t.Errorf("tomorrow lesson: %q / %q", h.tomorrowSubject, h.tomorrowTitle)
	}
	if len(h.flagged) != 2 || h.flagged[0].name != "Emmanuel K." || h.flagged[0].score != 42 {
		t.Errorf("flagged: %+v", h.flagged)
	}
	if h.pictures.LiveThumb == nil || *h.pictures.LiveThumb != "teacher-home/teacher-home-live.jpg" {
		t.Errorf("live thumb: %+v", h.pictures)
	}
	if h.pictures.Students["Grace A."] != "teacher-home/teacher-home-grace.png" || len(h.assets) != 3 {
		t.Errorf("assets: %+v", h.assets)
	}
	if len(h.schedule) != 2 || !h.schedule[0].now {
		t.Errorf("schedule: %+v", h.schedule)
	}
}

func TestTeacherHomeExportRejectsInvalidCounts(t *testing.T) {
	bad := `{"nextClass":{"subject":"Maths"},"ungraded":{"count":2,"overdue":5}}`
	if _, err := teacherHomeFromExport(json.RawMessage(bad)); err == nil {
		t.Error("expected error when overdue > count")
	}
}

// The home's one ungraded piece of current work sits on a card of the Assignments board, so the teacher's own list
// stays the board's four instead of gaining a "Weekly Practice" no design shows.
func TestHomeCurrentWorkIsABoardCard(t *testing.T) {
	now := time.Date(2026, 12, 17, 9, 0, 0, 0, kampala)
	cards := []teacherAssignmentCard{
		{title: "Quadratic Equations – Problem Set 2", published: true, dueAt: now.AddDate(0, 0, 3)},
		{title: "Trigonometry Ratios — Guided Lab Draft", published: false, dueAt: now.AddDate(0, 0, 7)},
		{title: "Quadratic Equations – Problem Set 1", published: true, dueAt: now.AddDate(0, 0, 1)},
		{title: "Chemical Reactions — Quick Concept Quiz", published: true, kind: "quiz", dueAt: now.AddDate(0, 0, 14)},
	}
	got, ok := homeCurrentWork(cards, now, "Quadratic Equations – Problem Set 2", overdueWorkTitle)
	if !ok || got.title != "Chemical Reactions — Quick Concept Quiz" {
		t.Fatalf("want the quiz, got %q (%v)", got.title, ok)
	}
	if _, ok := homeCurrentWork(cards[:3], now, "Quadratic Equations – Problem Set 2", overdueWorkTitle); ok {
		t.Fatal("no free published card: the home should fall back to its own work")
	}
}

// The home's overdue marking is the board's Problem Set 1, in the board's wording and on its date.
func TestHomeOverdueWork(t *testing.T) {
	now := time.Date(2026, 12, 17, 9, 0, 0, 0, kampala)
	past := time.Date(2026, 12, 15, 23, 59, 0, 0, kampala)
	cards := []teacherAssignmentCard{{title: overdueWorkTitle, instructions: "Solve with factoring.", dueAt: past}}
	if got := homeOverdueWork(cards, now); got.instructions != "Solve with factoring." || !got.dueAt.Equal(past) {
		t.Fatalf("got %+v", got)
	}
	// A board whose card is not yet due, or no card at all, leaves the home's own two-days-overdue set.
	cards[0].dueAt = now.AddDate(0, 0, 1)
	for _, cs := range [][]teacherAssignmentCard{cards, nil} {
		if got := homeOverdueWork(cs, now); got.instructions != "Show every factorization step." || !got.dueAt.Equal(now.AddDate(0, 0, -2)) {
			t.Fatalf("got %+v", got)
		}
	}
}
