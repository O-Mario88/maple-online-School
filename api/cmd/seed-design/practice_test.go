package main

import (
	"encoding/json"
	"strings"
	"testing"
)

const sampleExam = `{
  "id": "uce-math-2023-p1",
  "crumbs": ["Past Papers", "UCE Mathematics", "2023 Paper 1", "Section A"],
  "phoneCrumbs": ["Past Papers", "UCE Math 2023"],
  "title": "UCE Mathematics - 2023 Paper 1",
  "phoneTitle": "UCE Math - 2023 Paper 1",
  "sub": "Practice the end-of-cycle exam with instant feedback.",
  "secondsLeft": 5325,
  "sections": [{"key": "A", "title": "Section A", "sub": "2 questions • 1 mark each"}],
  "teacher": "Ms. Nakato",
  "video": {"$asset": "src/mock/images/exam-video.jpg"},
  "questions": [
    {"n": 1, "text": "Find 15% of 80.", "options": ["10", "12", "15", "20"], "answer": 1,
     "steps": [{"label": "Multiply:", "math": "0.15 × 80 = 12"}], "scheme": {"award": "B1", "answer": "12", "notes": []},
     "domain": "knowledge", "topic": {"title": "Percentages", "meta": "S1 Mathematics"}, "summary": "15% of 80 is 12.",
     "walkthrough": {"seconds": 97, "caption": "Fifteen hundredths of eighty.", "board": false}},
    {"n": 2, "text": "Find the length of AC.", "figure": {"$asset": "src/mock/images/exam-diagram.png"},
     "figureLabel": "Right-angled triangle ABC", "options": ["7 cm", "8 cm", "10 cm", "12 cm"], "answer": 2,
     "steps": [{"label": "Use Pythagoras’ theorem:", "math": "AC² = AB² + BC²"}],
     "scheme": {"award": "B1", "answer": "AC = 10 cm", "notes": ["Units required."]},
     "domain": "skills", "topic": {"title": "Pythagoras’ Theorem", "meta": "S2 Mathematics"}, "summary": "The length of AC is 10 cm.",
     "walkthrough": {"seconds": 134, "caption": "So AC squared.", "board": true}}
  ],
  "start": {"current": 14, "answers": {"1": 1}, "flagged": [13]}
}`

func TestTheSampleExamBecomesAPracticePaper(t *testing.T) {
	paper, questions, assets, err := practiceFromExport(json.RawMessage(sampleExam))
	if err != nil {
		t.Fatal(err)
	}
	if paper.Board != "uneb-uce" || paper.Subject != "mathematics" || paper.Year != 2023 || paper.Paper != "Paper 1" ||
		paper.Exam != "UCE" || paper.SubjectName != "Mathematics" || paper.SubjectShort != "Math" || paper.Section != "Section A" {
		t.Errorf("the paper's facts from the sample's crumbs: %+v", paper)
	}
	if paper.Sub != "Practice the end-of-cycle exam with instant feedback." || paper.Minutes != 89 {
		t.Errorf("the line under the title and the minutes on the sample's clock: %q %d", paper.Sub, paper.Minutes)
	}
	if len(questions) != 2 {
		t.Fatalf("both questions: %d", len(questions))
	}
	q1, q2 := questions[0], questions[1]
	if q1.N != 1 || q1.Answer != 1 || q1.Domain != "knowledge" || q1.FigureAsset.Valid || q1.Summary != "15% of 80 is 12." || len(q1.Options) != 4 {
		t.Errorf("question 1: %+v", q1)
	}
	if !q2.FigureAsset.Valid || q2.FigureAsset.String != "past-papers/exam-diagram.png" || q2.FigureLabel != "Right-angled triangle ABC" {
		t.Errorf("question 2's figure as a site image: %+v", q2)
	}
	var scheme struct {
		Notes []string `json:"notes"`
	}
	if err := json.Unmarshal(q2.Scheme, &scheme); err != nil || len(scheme.Notes) != 1 {
		t.Errorf("question 2's scheme: %s %v", q2.Scheme, err)
	}
	if !strings.Contains(string(q2.Steps), "AC² = AB² + BC²") || !strings.Contains(string(q2.Topic), "Pythagoras") {
		t.Errorf("question 2's steps and topic: %s %s", q2.Steps, q2.Topic)
	}
	if len(assets) != 1 || assets["past-papers/exam-diagram.png"] != "src/mock/images/exam-diagram.png" {
		t.Errorf("only the figure is stored as a site image (no walkthrough video): %v", assets)
	}
}

func TestASampleExamWhoseNameDoesNotAddUpIsRefused(t *testing.T) {
	for name, edit := range map[string][2]string{
		"title":  {`"title": "UCE Mathematics - 2023 Paper 1"`, `"title": "UCE Mathematics - 2024 Paper 1"`},
		"crumbs": {`"2023 Paper 1"`, `"Paper 1"`},
		"phone":  {`"UCE Math 2023"`, `"UCE 2023"`},
	} {
		if _, _, _, err := practiceFromExport(json.RawMessage(strings.Replace(sampleExam, edit[0], edit[1], 1))); err == nil {
			t.Errorf("%s: a sample that doesn't add up was accepted", name)
		}
	}
}
