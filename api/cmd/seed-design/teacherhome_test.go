package main

import (
	"encoding/json"
	"testing"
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
