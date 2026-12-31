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
	if q1.Kind != "choice" || q1.Marks != 1 || string(q1.Guide) != "[]" {
		t.Errorf("a multiple-choice question for one mark, with no marking guide: %q %d %s", q1.Kind, q1.Marks, q1.Guide)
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

// designExam is the sample as the approved design now names it: under its curriculum and class, with three sections.
var designExam = strings.NewReplacer(
	`"crumbs": ["Past Papers", "UCE Mathematics", "2023 Paper 1", "Section A"]`, `"crumbs": ["Uganda NCDC", "UNEB UCE", "S4 Mathematics", "2023 Paper 1"]`,
	`"phoneCrumbs": ["Past Papers", "UCE Math 2023"]`, `"phoneCrumbs": ["NCDC · UNEB UCE", "S4 Math 2023"]`,
	`"title": "UCE Mathematics - 2023 Paper 1"`, `"title": "UNEB UCE Mathematics · 2023 Paper 1"`,
	`"phoneTitle": "UCE Math - 2023 Paper 1"`, `"phoneTitle": "UCE Math · 2023 Paper 1"`,
	`"sections": [{"key": "A", "title": "Section A", "sub": "2 questions • 1 mark each"}]`,
	`"sections": [{"key": "A", "title": "Section A", "sub": "2 questions • 1 mark each"}, {"key": "B", "title": "Section B", "sub": "12 questions • 4 marks each"}]`,
).Replace(sampleExam)

func TestTheDesignsExamIsNamedUnderItsCurriculumAndClass(t *testing.T) {
	paper, _, _, err := practiceFromExport(json.RawMessage(designExam))
	if err != nil {
		t.Fatal(err)
	}
	if paper.Board != "uneb-uce" || paper.Subject != "mathematics" || paper.Year != 2023 || paper.Paper != "Paper 1" ||
		paper.Exam != "UCE" || paper.SubjectName != "Mathematics" || paper.SubjectShort != "Math" || paper.Section != "Section A" {
		t.Errorf("the paper's facts from the design's crumbs: %+v", paper)
	}
	for name, edit := range map[string][2]string{
		"title": {`"UNEB UCE Mathematics · 2023 Paper 1"`, `"UNEB UCE Mathematics · 2024 Paper 1"`},
		"phone": {`"S4 Math 2023"`, `"S4 2023"`},
	} {
		if _, _, _, err := practiceFromExport(json.RawMessage(strings.Replace(designExam, edit[0], edit[1], 1))); err == nil {
			t.Errorf("%s: a design sample that doesn't add up was accepted", name)
		}
	}
}

func TestTheDesignsExamKeepsItsSectionsTeacherWalkthroughsAndTheLearnersSitting(t *testing.T) {
	l, err := practiceLayoutFromExport(json.RawMessage(designExam))
	if err != nil {
		t.Fatal(err)
	}
	if l.curriculum != "Uganda NCDC" || l.class != "S4" || l.teacher != "Ms. Nakato" {
		t.Errorf("curriculum, class and teacher: %+v", l)
	}
	if len(l.sections) != 2 || l.sections[1] != (practiceSection{Key: "B", Title: "Section B", Questions: 12, Marks: 4}) || l.sections[0].Questions != 2 || l.sections[0].Marks != 1 {
		t.Errorf("sections: %+v", l.sections)
	}
	if l.videoKey != "past-papers/exam-video.jpg" || l.assets[l.videoKey] != "src/mock/images/exam-video.jpg" {
		t.Errorf("the video's still as a site image: %q %v", l.videoKey, l.assets)
	}
	if len(l.walkthroughs) != 2 || !strings.Contains(string(l.walkthroughs[2]), `"seconds": 134`) {
		t.Errorf("walkthroughs: %v", l.walkthroughs)
	}
	if l.start.Current != 14 || l.start.Answers["1"] != 1 || len(l.start.Flagged) != 1 || l.start.Flagged[0] != 13 || l.secondsLeft != 5325 {
		t.Errorf("the learner's sitting: %+v %d", l.start, l.secondsLeft)
	}
	if old, err := practiceLayoutFromExport(json.RawMessage(sampleExam)); err != nil || old.curriculum != "" || old.class != "" {
		t.Errorf("a sample under Past Papers has no curriculum: %+v %v", old, err)
	}
}
