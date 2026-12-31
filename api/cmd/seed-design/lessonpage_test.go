package main

import (
	"encoding/json"
	"testing"
)

// The lesson page's sample in the export's shape (mobile/scripts/design-data/export.design.ts), cut down.
const sampleLessonJSON = `{
  "title": "Completing the square", "summary": "Learn how to complete the square.",
  "subject": "Mathematics", "strand": "Patterns and Algebra", "topic": "Quadratic Equations", "level": "Intermediate",
  "seconds": 1080, "updated": "10 Dec 2026",
  "objectives": ["Understand what completing the square means."],
  "progress": [{"label": "Watch the lesson", "done": true}, {"label": "Review key notes", "done": true},
    {"label": "Complete quick check", "done": false}, {"label": "Try practice questions", "done": false}],
  "next": {"title": "Solving Quadratic Equations", "detail": "Next in: Quadratic Expressions", "href": "/learn/lesson", "length": "12:40"},
  "chapters": [{"text": "Why complete the square", "at": "00:00"}, {"text": "Half and square", "at": "01:40"}],
  "transcript": [{"at": "00:12", "text": "Today we turn any quadratic into a perfect square."}],
  "notes": ["Halve the number in front of x, then square it."],
  "check": {"question": "Complete the square: x² + 10x + ___", "options": ["5", "10", "25", "100"], "answer": 2,
    "right": "Half of 10 is 5, and 5² = 25.", "wrong": "Halve the 10 first, then square it."}
}`

func TestTheLessonPageSampleBecomesARecordedLessonWithTheLearnersProgress(t *testing.T) {
	l, err := lessonPageFromExport(json.RawMessage(sampleLessonJSON))
	if err != nil {
		t.Fatal(err)
	}
	if l.Title != "Completing the square" || l.Subject != "Mathematics" || l.Strand != "Patterns and Algebra" || l.Topic != "Quadratic Equations" ||
		l.Level != "Intermediate" || l.Seconds != 1080 || len(l.Objectives) != 1 {
		t.Errorf("the lesson: %+v", l)
	}
	if l.updated.Format("2006-01-02") != "2026-12-10" {
		t.Errorf("last updated on the sample's day: %v", l.updated)
	}
	if len(l.Chapters) != 2 || l.chapterAt[1] != 100 || len(l.Transcript) != 1 || l.transcriptAt[0] != 12 {
		t.Errorf("chapters and transcript at their seconds: %v %v", l.chapterAt, l.transcriptAt)
	}
	if l.Next == nil || l.Next.Title != "Solving Quadratic Equations" || l.nextSeconds != 760 {
		t.Errorf("the next lesson, 12:40 long: %+v %d", l.Next, l.nextSeconds)
	}
	if !l.watched || !l.notesRead || l.checked {
		t.Errorf("progress: watched %v, notes read %v, checked %v", l.watched, l.notesRead, l.checked)
	}
	if l.Check == nil || l.Check.Answer != 2 || l.Check.Right != "Half of 10 is 5, and 5² = 25." {
		t.Errorf("the quick check: %+v", l.Check)
	}
}

func TestALessonSampleWithAWrongClockIsRefused(t *testing.T) {
	bad := `{"title": "T", "seconds": 60, "updated": "10 Dec 2026", "chapters": [{"text": "Start", "at": "soon"}]}`
	if _, err := lessonPageFromExport(json.RawMessage(bad)); err == nil {
		t.Error("a chapter that isn't at minutes:seconds")
	}
	if _, err := lessonPageFromExport(json.RawMessage(`{"title": "T", "seconds": 60, "updated": "someday"}`)); err == nil {
		t.Error("a last-updated day that isn't a date")
	}
}

// Practice questions and a quiz are on the page only when the lesson has them; the sample says which it has and
// whether the learner did them.
func TestTheLessonSampleSaysWhichActivitiesItHas(t *testing.T) {
	read := func(progress string) lessonPageSample {
		l, err := lessonPageFromExport(json.RawMessage(`{"title": "T", "updated": "10 Dec 2026", "progress": ` + progress + `}`))
		if err != nil {
			t.Fatal(err)
		}
		return l
	}
	l := read(`[{"label": "Watch the lesson", "done": true}, {"label": "Try practice questions", "done": true}]`)
	if !l.practice || !l.practised {
		t.Errorf("practice listed and done: %+v", l)
	}
	if l = read(`[{"label": "Try practice questions", "done": false}]`); !l.practice || l.practised {
		t.Errorf("practice listed, not done: %+v", l)
	}
	if l = read(`[{"label": "Watch the lesson", "done": true}]`); l.practice {
		t.Errorf("no practice listed: %+v", l)
	}
	if _, err := lessonPageFromExport(json.RawMessage(`{"title": "T", "updated": "10 Dec 2026", "progress": [{"label": "Take lesson quiz", "done": false}]}`)); err == nil {
		t.Error("accepted a lesson quiz, which the seed stores no assessment for")
	}
}
