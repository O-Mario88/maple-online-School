package main

import (
	"encoding/json"
	"testing"
	"time"
)

const sampleLearnerWorkJSON = `[
  {"id": "a5", "title": "S3 Quadratic Equations — Activity of Integration", "subject": "S3 · Mathematics · Quadratic Equations", "due": "Fri 24 Oct · 23:59", "state": "due", "max": 20},
  {"id": "a1", "title": "S3 Linear Motion — Applied Exercise", "subject": "S3 · Physics · Linear & Non-Linear Motion", "due": "Tomorrow · 08:00", "state": "due", "max": 20},
  {"id": "a2", "title": "S3 Respiration — Practical Evidence Report", "subject": "S3 · Biology · Respiration", "due": "Fri", "state": "draft", "max": 30},
  {"id": "a3", "title": "S3 Formal Letter to the Headteacher (AoI)", "subject": "S3 · English · Formal Writing", "due": "Submitted Mon", "state": "submitted", "max": 25},
  {"id": "a4", "title": "S3 Factorising Expressions — Foundation Exercise", "subject": "S3 · Mathematics · Quadratic Equations", "due": "Marked last week", "state": "graded", "max": 20, "score": 17, "feedback": "Watch the sign."}
]`

func TestTheSampleLearnerWorkFallsWhenItsLabelsSay(t *testing.T) {
	kampala := time.FixedZone("EAT", 3*60*60)
	now := time.Date(2026, 12, 16, 10, 0, 0, 0, kampala) // a Wednesday
	work, err := learnerWorkFromExport(json.RawMessage(sampleLearnerWorkJSON), now)
	if err != nil {
		t.Fatal(err)
	}
	if len(work) != 5 {
		t.Fatalf("five pieces of work: %+v", work)
	}
	a5, a1, a2, a3, a4 := work[0], work[1], work[2], work[3], work[4]
	if a5.level != "S3" || a5.subject != "Mathematics" || a5.topic != "Quadratic Equations" || a5.max != 20 || a5.state != "due" {
		t.Errorf("the work's class, subject and topic: %+v", a5)
	}
	at := func(t time.Time) string { return t.In(kampala).Format("Mon 2 Jan 15:04") }
	if got := at(*a5.dueAt); got != "Fri 18 Dec 23:59" {
		t.Errorf("a named day falls on the next one at least two days off: %s", got)
	}
	if got := at(*a1.dueAt); got != "Thu 17 Dec 08:00" {
		t.Errorf("tomorrow: %s", got)
	}
	if got := at(*a2.dueAt); got != "Fri 18 Dec 23:59" || a2.draftAt == nil {
		t.Errorf("a draft is due on its day this week: %s %v", got, a2.draftAt)
	}
	if a3.submittedAt == nil || at(*a3.submittedAt) != "Mon 14 Dec 16:30" {
		t.Errorf("handed in on the Monday before: %v", a3.submittedAt)
	}
	if a4.markedAt == nil || now.Sub(*a4.markedAt) < 7*24*time.Hour || now.Sub(*a4.markedAt) > 13*24*time.Hour || *a4.score != 17 || a4.feedback != "Watch the sign." {
		t.Errorf("marked last week: %+v", a4)
	}
	for i := 1; i < len(work); i++ {
		if !work[i].setAt.Before(work[i-1].setAt) {
			t.Errorf("the work is set newest first, as the sample lists it: %d", i)
		}
		if work[i].submittedAt != nil && !work[i].setAt.Before(*work[i].submittedAt) {
			t.Errorf("work is set before it is handed in: %d", i)
		}
	}
}

func TestASampleWorkLabelTheSeederCantPlaceIsRefused(t *testing.T) {
	now := time.Date(2026, 12, 16, 10, 0, 0, 0, time.UTC)
	for _, raw := range []string{
		`[{"title": "X", "subject": "S3 · Mathematics", "due": "Someday", "state": "due", "max": 20}]`,
		`[{"title": "X", "subject": "Mathematics", "due": "Tomorrow · 08:00", "state": "due", "max": 20}]`,
		`[{"title": "X", "subject": "S3 · Mathematics", "due": "Tomorrow · 08:00", "state": "lost", "max": 20}]`,
	} {
		if _, err := learnerWorkFromExport(json.RawMessage(raw), now); err == nil {
			t.Errorf("accepted %s", raw)
		}
	}
}
