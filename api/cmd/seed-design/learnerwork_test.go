package main

import (
	"encoding/json"
	"testing"
	"time"
)

const sampleLearnerWorkJSON = `[
  {"id": "a5", "kind": "assignment", "title": "Designing a school garden", "subject": "S3 · Mathematics · Quadratic equations", "due": "Today · 23:59", "state": "draft", "max": 20},
  {"id": "a1", "kind": "assignment", "title": "Cell division", "subject": "S3 · Biology · Mitosis and the cell cycle", "due": "Tomorrow · 08:00", "state": "due", "max": 20},
  {"id": "a2", "kind": "assignment", "title": "Persuasive writing", "subject": "S3 · English · Argument and persuasion", "due": "Fri · 16:00", "state": "due", "max": 25},
  {"id": "a3", "kind": "assignment", "title": "Mapping rainfall", "subject": "S3 · Geography · Weather and climate", "due": "Submitted Mon", "state": "submitted", "max": 20},
  {"id": "m7", "kind": "assignment", "title": "Forces in motion", "subject": "S3 · Physics · Force, mass and acceleration", "due": "Marked last week", "state": "graded", "max": 20, "score": 18, "feedback": "Excellent."},
  {"id": "a4", "kind": "assignment", "title": "Acid–base reactions", "subject": "S3 · Chemistry", "due": "Marked last week", "state": "graded", "max": 20, "score": 16}
]`

const sampleTopicChecksJSON = `[
  {"id": "c1", "kind": "quiz", "title": "Check 1", "subject": "S3 · Physics", "due": "Marked today", "state": "graded", "max": 100, "score": 82},
  {"id": "c2", "kind": "quiz", "title": "Check 2", "subject": "S3 · Biology", "due": "Marked yesterday", "state": "graded", "max": 100, "score": 90},
  {"id": "c3", "kind": "quiz", "title": "Check 3", "subject": "S3 · English", "due": "Marked last week", "state": "graded", "max": 100, "score": 84}
]`

func placedSample(t *testing.T, streak int, now time.Time) []learnerWorkSeed {
	t.Helper()
	work, err := learnerWorkFromExport(json.RawMessage(sampleLearnerWorkJSON), json.RawMessage(sampleTopicChecksJSON), streak, now)
	if err != nil {
		t.Fatal(err)
	}
	return work
}

func TestTheSampleLearnerWorkFallsWhenItsLabelsSay(t *testing.T) {
	kampala := time.FixedZone("EAT", 3*60*60)
	now := time.Date(2026, 12, 16, 10, 0, 0, 0, kampala) // a Wednesday
	work := placedSample(t, 2, now)
	if len(work) != 9 {
		t.Fatalf("six assignments and three topic checks: %+v", work)
	}
	garden, cells, writing, rainfall, forces, acids := work[0], work[1], work[2], work[3], work[4], work[5]
	if garden.level != "S3" || garden.subject != "Mathematics" || garden.topic != "Quadratic equations" || garden.max != 20 || garden.kind != "assignment" || work[6].kind != "quiz" {
		t.Errorf("the work's kind, class, subject and topic: %+v", garden)
	}
	at := func(t *time.Time) string {
		if t == nil {
			return "never"
		}
		return t.In(kampala).Format("Mon 2 Jan 15:04")
	}
	for _, c := range []struct{ what, got, want string }{
		{"a draft due today", at(garden.dueAt), "Wed 16 Dec 23:59"},
		{"due tomorrow", at(cells.dueAt), "Thu 17 Dec 08:00"},
		{"due on a named day, at least two days off", at(writing.dueAt), "Fri 18 Dec 16:00"},
		{"handed in on the Monday before", at(rainfall.submittedAt), "Mon 14 Dec 16:30"},
		{"marked last week was handed in that Monday", at(forces.submittedAt), "Mon 7 Dec 08:00"},
		{"and marked that Wednesday", at(forces.markedAt), "Wed 9 Dec 15:00"},
		{"the next one is marked an hour before it, as the list has it", at(acids.markedAt), "Wed 9 Dec 14:00"},
	} {
		if c.got != c.want {
			t.Errorf("%s: %s, want %s", c.what, c.got, c.want)
		}
	}
	if garden.draftAt == nil || *forces.score != 18 || forces.feedback != "Excellent." {
		t.Errorf("the draft's save and the mark: %+v %+v", garden, forces)
	}
	for i, w := range work {
		if w.submittedAt != nil && !w.setAt.Before(*w.submittedAt) {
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
		if _, err := learnerWorkFromExport(json.RawMessage(raw), json.RawMessage(`[]`), 1, now); err == nil {
			t.Errorf("accepted %s", raw)
		}
	}
}

// The learner home counts the days in a row the learner handed work in: a topic check is handed in on each day of
// the streak, today first, then every other day, as markedDays says. The marked assignments never lengthen it.
func TestTheSampleTopicChecksAreHandedInAcrossTheLearnersStreak(t *testing.T) {
	kampala := time.FixedZone("EAT", 3*60*60)
	const streak = 8
	for weekday := range weekDays {
		now := time.Date(2026, 12, 14+weekday, 10, 0, 0, 0, kampala)
		for _, w := range placedSample(t, streak, now) {
			if w.submittedAt == nil {
				continue
			}
			if w.markedAt != nil && (w.markedAt.Before(*w.submittedAt) || w.markedAt.After(now)) {
				t.Errorf("%s on %s: handed in %v, marked %v", w.title, now.Weekday(), w.submittedAt, w.markedAt)
			}
			if gap, _ := dayAt(now, -streak, "00:00"); w.submittedAt.Format(time.DateOnly) == gap.Format(time.DateOnly) {
				t.Errorf("%s on %s fills the day before the streak", w.title, now.Weekday())
			}
		}
	}
	now := time.Date(2026, 12, 16, 10, 0, 0, 0, kampala)
	checks := placedSample(t, 2, now)[6:]
	for i, want := range []string{"Wed 16 Dec", "Tue 15 Dec", "Sat 12 Dec"} {
		if got := checks[i].submittedAt.In(kampala).Format("Mon 2 Jan"); got != want {
			t.Errorf("%s: handed in %s, want %s", checks[i].title, got, want)
		}
	}
}

// The learner home summarises the Assignments list: its counts and its rows must be the list's.
func TestTheLearnerHomeMustAgreeWithTheAssignmentsList(t *testing.T) {
	now := time.Date(2026, 12, 16, 10, 0, 0, 0, time.UTC)
	work := placedSample(t, 1, now)
	home := func(raw string) sampleLearnerHome {
		var h sampleLearnerHome
		if err := json.Unmarshal([]byte(raw), &h); err != nil {
			t.Fatal(err)
		}
		return h
	}
	agrees := home(`{"marked": 5, "toDo": 3, "work": [{"title": "Cell division", "state": "todo"}]}`)
	if err := homeAgreesWithWork(agrees, work); err != nil {
		t.Errorf("a home that counts the list's work: %v", err)
	}
	for _, raw := range []string{
		`{"marked": 12, "toDo": 3, "work": []}`,
		`{"marked": 5, "toDo": 2, "work": []}`,
		`{"marked": 5, "toDo": 3, "work": [{"title": "Not on the list", "state": "todo"}]}`,
	} {
		if err := homeAgreesWithWork(home(raw), work); err == nil {
			t.Errorf("accepted %s", raw)
		}
	}
}
