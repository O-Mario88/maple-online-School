package main

import (
	"encoding/json"
	"testing"
)

const samplePaperPages = `{
  "sub": "Real exam. Real experience. Real results.",
  "boards": [
    {"label": "UNEB (Uganda)", "href": "/past-papers/uneb-uce/mathematics/2025"},
    {"label": "KCSE (Kenya)", "href": "/past-papers/kcse/mathematics/2024"}
  ],
  "subjects": ["Mathematics", "English"],
  "benefits": ["Interactive questions (both papers)"],
  "heroPhoto": {"$asset": "src/mock/images/Paper-Hero.jpg"},
  "videos": [{"title": "Pythagoras", "length": "12:34", "meta": "Mathematics · S4", "photo": {"$asset": "src/mock/images/paper-video-1.jpg"}}],
  "papers": [
    {"board": "uneb-uce", "subject": "mathematics", "year": "2025", "title": "UNEB UCE Mathematics 2025",
     "boardName": "Uganda National Examinations Board", "exam": "UCE (S4)", "subjectName": "Mathematics",
     "crest": {"$asset": "src/mock/images/paper-crest.jpg"}, "flag": "🇺🇬", "level": "UCE (S4)", "totalMarks": 100,
     "duration": "2 hours 30 minutes", "questions": 17, "files": "Paper 1, Paper 2, Marking Scheme",
     "q1": {"marks": 10, "parts": [{"label": "(a)", "text": "Find AC."}], "figure": {"$asset": "src/mock/images/paper-q1-figure.jpg"},
            "figureLabel": "Right-angled triangle ABC", "expected": [{"part": "(a)", "value": 10, "marks": 5}],
            "solution": ["AC = 10 cm."], "hint": "Pythagoras applies."},
     "formulae": ["Pythagoras: c² = a² + b²"]},
    {"board": "kcse", "subject": "mathematics", "year": "2024", "title": "KCSE Mathematics 2024",
     "boardName": "Kenya National Examinations Council", "exam": "KCSE (Form 4)", "subjectName": "Mathematics",
     "crest": null, "flag": "🇰🇪", "level": "KCSE (Form 4)", "totalMarks": 100, "duration": "2 hours 30 minutes",
     "questions": 24, "files": "Paper 1, Paper 2, Marking Scheme",
     "q1": {"marks": 3, "parts": [{"label": "", "text": "Evaluate."}], "figure": null, "expected": [{"part": "Answer", "value": -3, "marks": 3}],
            "solution": ["−3."], "hint": "BODMAS."},
     "formulae": []}
  ]
}`

func TestTheSamplePastPapersBecomeThePastPaperPages(t *testing.T) {
	words, papers, assets, err := pastPapersFromExport(json.RawMessage(samplePaperPages))
	if err != nil {
		t.Fatal(err)
	}
	if words.Sub != "Real exam. Real experience. Real results." || len(words.Benefits) != 1 || words.Photo == nil || *words.Photo != "past-papers/paper-hero.jpg" {
		t.Errorf("the page's words and hero: %+v", words)
	}
	if len(words.Boards) != 2 || words.Boards[0] != "uneb-uce" || words.Boards[1] != "kcse" {
		t.Errorf("the boards keep the sample's order: %v", words.Boards)
	}
	if len(papers) != 2 {
		t.Fatalf("both papers: %d", len(papers))
	}
	uce, kcse := papers[0], papers[1]
	if uce.Year != 2025 || uce.BoardLabel != "UNEB (Uganda)" || !uce.CrestAsset.Valid || uce.CrestAsset.String != "past-papers/paper-crest.jpg" || uce.Questions != 17 {
		t.Errorf("a paper's facts, its board named as the sidebar names it: %+v", uce)
	}
	var q struct {
		Figure      string `json:"figure"`
		FigureLabel string `json:"figure_label"`
		Expected    []struct {
			Value float64 `json:"value"`
		} `json:"expected"`
	}
	if err := json.Unmarshal(uce.FreeQuestion, &q); err != nil || q.Figure != "past-papers/paper-q1-figure.jpg" || q.FigureLabel != "Right-angled triangle ABC" || q.Expected[0].Value != 10 {
		t.Errorf("question 1 with its figure as a site image: %s %v", uce.FreeQuestion, err)
	}
	if kcse.CrestAsset.Valid || kcse.Flag != "🇰🇪" || kcse.BoardLabel != "KCSE (Kenya)" || kcse.Formulae == nil {
		t.Errorf("a paper with a flag and no crest: %+v", kcse)
	}
	for key, file := range map[string]string{
		"past-papers/paper-hero.jpg":      "src/mock/images/Paper-Hero.jpg",
		"past-papers/paper-crest.jpg":     "src/mock/images/paper-crest.jpg",
		"past-papers/paper-q1-figure.jpg": "src/mock/images/paper-q1-figure.jpg",
	} {
		if assets[key] != file {
			t.Errorf("image %s from %s: %v", key, file, assets)
		}
	}
	if len(assets) != 3 {
		t.Errorf("only the pictures the page shows (not the sample's videos): %v", assets)
	}
}

func TestAPastPaperWhoseBoardTheSidebarDoesNotNameIsRefused(t *testing.T) {
	raw := `{"sub": "x", "boards": [], "benefits": [], "papers": [{"board": "waec", "subject": "mathematics", "year": "2024", "title": "WAEC Mathematics 2024",
	  "boardName": "West African Examinations Council", "subjectName": "Mathematics", "totalMarks": 100, "questions": 13,
	  "q1": {"marks": 4, "parts": [{"label": "", "text": "Simplify."}], "expected": [{"part": "Answer", "value": 16, "marks": 4}], "solution": ["16."], "hint": ""}}]}`
	if _, _, _, err := pastPapersFromExport(json.RawMessage(raw)); err == nil {
		t.Error("a paper's board needs a sidebar name")
	}
}
