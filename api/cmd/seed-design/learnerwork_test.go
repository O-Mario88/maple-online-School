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
	work, err := learnerWorkFromExport(json.RawMessage(sampleLearnerWorkJSON), 1, now)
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
	// With a one-day streak the only marked work was handed in today, and marked by now.
	if a4.submittedAt == nil || a4.markedAt == nil || at(*a4.submittedAt) != "Wed 16 Dec 08:00" || a4.markedAt.After(now) || *a4.score != 17 || a4.feedback != "Watch the sign." {
		t.Errorf("marked today: %+v", a4)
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
		if _, err := learnerWorkFromExport(json.RawMessage(raw), 1, now); err == nil {
			t.Errorf("accepted %s", raw)
		}
	}
}

// The learner home counts the days in a row the learner handed work in: the marked work is handed in one
// piece on each day of the streak, today first, then every other day, as markedDays says.
func TestTheSampleMarkedWorkIsHandedInAcrossTheLearnersStreak(t *testing.T) {
	kampala := time.FixedZone("EAT", 3*60*60)
	now := time.Date(2026, 12, 16, 10, 0, 0, 0, kampala)
	raw := `[
  {"title": "Open", "subject": "S3 · Mathematics", "due": "Tomorrow · 08:00", "state": "due", "max": 20},
  {"title": "M1", "subject": "S3 · Physics", "due": "Marked today", "state": "graded", "max": 100, "score": 86},
  {"title": "M2", "subject": "S3 · Biology", "due": "Marked yesterday", "state": "graded", "max": 100, "score": 90},
  {"title": "M3", "subject": "S3 · English", "due": "Marked last week", "state": "graded", "max": 100, "score": 84}
]`
	work, err := learnerWorkFromExport(json.RawMessage(raw), 2, now)
	if err != nil {
		t.Fatal(err)
	}
	day := func(t time.Time) string { return t.In(kampala).Format("Mon 2 Jan") }
	for i, want := range []string{"Wed 16 Dec", "Tue 15 Dec", "Sat 12 Dec"} {
		w := work[i+1]
		if w.submittedAt == nil || w.markedAt == nil || day(*w.submittedAt) != want || w.markedAt.Before(*w.submittedAt) || w.markedAt.After(now) {
			t.Errorf("%s: handed in %v, marked %v; want handed in %s", w.title, w.submittedAt, w.markedAt, want)
		}
	}
}

// The learner home summarises the Assignments list: its counts and its rows must be the list's.
func TestTheLearnerHomeMustAgreeWithTheAssignmentsList(t *testing.T) {
	now := time.Date(2026, 12, 16, 10, 0, 0, 0, time.UTC)
	work, err := learnerWorkFromExport(json.RawMessage(sampleLearnerWorkJSON), 1, now)
	if err != nil {
		t.Fatal(err)
	}
	home := func(raw string) sampleLearnerHome {
		var h sampleLearnerHome
		if err := json.Unmarshal([]byte(raw), &h); err != nil {
			t.Fatal(err)
		}
		return h
	}
	agrees := home(`{"marked": 1, "toDo": 3, "work": [{"title": "S3 Linear Motion — Applied Exercise", "state": "todo"}]}`)
	if err := homeAgreesWithWork(agrees, work); err != nil {
		t.Errorf("a home that counts the list's work: %v", err)
	}
	for _, raw := range []string{
		`{"marked": 12, "toDo": 3, "work": []}`,
		`{"marked": 1, "toDo": 2, "work": []}`,
		`{"marked": 1, "toDo": 3, "work": [{"title": "Not on the list", "state": "todo"}]}`,
	} {
		if err := homeAgreesWithWork(home(raw), work); err == nil {
			t.Errorf("accepted %s", raw)
		}
	}
}
