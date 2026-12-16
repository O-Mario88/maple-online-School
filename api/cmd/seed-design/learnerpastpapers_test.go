package main

import (
	"testing"
	"time"
)

const sampleLearnerPastPapersJSON = `{
  "pastPapers": [
    {"id": "pp-uce-math-2025", "board": "UNEB", "exam": "UCE", "subject": "Mathematics", "year": 2025, "paper": "Paper 1", "minutes": 150, "marks": 100,
     "questions": [{"n": 1, "text": "Factorise completely: 6x² − 13x + 6", "options": ["(2x − 3)(3x − 2)", "(6x − 1)(x − 6)"], "answer": 0, "marks": 3}]},
    {"id": "pp-ple-sci-2025", "board": "UNEB", "exam": "PLE", "subject": "Integrated Science", "year": 2025, "paper": "Paper 1", "minutes": 135, "marks": 100, "questions": []}
  ],
  "savedPastPapers": ["pp-uce-math-2025", "pp-ple-sci-2025"],
  "pastPaperRecord": {
    "saved": 2, "sessions": 8,
    "attempts": [
      {"title": "UCE Mathematics 2023 – P1", "answered": 100, "correct": 76, "total": 100, "completed": true, "at": "2026-03-24T10:24:00"},
      {"title": "UCE Physics 2022 – P1", "answered": 42, "correct": 42, "total": 100, "completed": false, "at": "2026-03-23T16:15:00"}
    ],
    "progress": {"papers": 5, "percent": 68}
  }
}`

func TestTheLearnersPastPapersSampleNamesItsPapersAndSavedOnes(t *testing.T) {
	s, err := learnerPastPapersFromExport([]byte(sampleLearnerPastPapersJSON))
	if err != nil {
		t.Fatal(err)
	}
	maths, science := s.Papers[0], s.Papers[1]
	if k := maths.key(); k.board != "uneb-uce" || k.subject != "mathematics" || k.year != 2025 || k.paper != "Paper 1" || maths.Marks != 100 || maths.Minutes != 150 || len(maths.Questions) != 1 {
		t.Errorf("the maths paper: %+v", maths)
	}
	if k := science.key(); k.board != "uneb-ple" || k.subject != "integrated-science" || len(science.Questions) != 0 {
		t.Errorf("the science paper: %+v", science)
	}
	if len(s.Saved) != 2 || s.Saved[1] != "pp-ple-sci-2025" {
		t.Errorf("saved: %v", s.Saved)
	}
}

func TestASampleAttemptNamesItsPaper(t *testing.T) {
	s, _ := learnerPastPapersFromExport([]byte(sampleLearnerPastPapersJSON))
	got, err := s.Record.Attempts[1].paperKey()
	if err != nil {
		t.Fatal(err)
	}
	if got != (paperKey{board: "uneb-uce", subject: "physics", subjectName: "Physics", exam: "UCE", year: 2022, paper: "Paper 1"}) {
		t.Errorf("the physics attempt's paper: %+v", got)
	}
}

func TestTheRecordKeepsItsSessionsAndTheAverageOfTheLastFivePapers(t *testing.T) {
	s, _ := learnerPastPapersFromExport([]byte(sampleLearnerPastPapersJSON))
	// The learner already has one unfinished sitting (the exam simulator's).
	plan, err := s.Record.plan(1)
	if err != nil {
		t.Fatal(err)
	}
	if len(plan) != 7 {
		t.Fatalf("eight sessions in all with the one already there: %d", len(plan))
	}
	if !plan[0].at.Equal(time.Date(2026, 3, 24, 10, 24, 0, 0, kampala)) || plan[0].correct != 76 || !plan[0].completed || plan[0].sample < 0 {
		t.Errorf("the newest is the sample's: %+v", plan[0])
	}
	sum, n := 0, 0
	for i, a := range plan {
		if i > 0 && !a.at.Before(plan[i-1].at) {
			t.Errorf("attempt %d is not older than the one before", i)
		}
		if a.completed && n < 5 {
			sum += 100 * a.correct / a.total
			n++
		}
	}
	if n != 5 || sum/n != 68 {
		t.Errorf("the last five papers average %d over %d", sum/max(n, 1), n)
	}
	if !olderThanAll(plan).Before(plan[len(plan)-1].at) {
		t.Error("the sitting already there goes before them all")
	}
}

func TestARecordThatCannotReachItsAverageIsRefused(t *testing.T) {
	s, _ := learnerPastPapersFromExport([]byte(sampleLearnerPastPapersJSON))
	s.Record.Sessions = 3
	if _, err := s.Record.plan(1); err == nil {
		t.Error("three sessions can't hold five marked papers")
	}
}
