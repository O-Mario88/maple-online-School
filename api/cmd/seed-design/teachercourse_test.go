package main

import (
	"encoding/json"
	"testing"
)

// sampleCourseBuilder is Teacher › Course editor's sample as the design export writes it, cut down.
const sampleCourseBuilder = `{
  "course": {"title": "O-Level Mathematics", "status": "Draft", "description": "Complete syllabus.", "board": "O-Level (Cambridge)",
    "subject": "Mathematics", "lessons": 32, "thumb": {"$asset": "assets/images/mock/builder-thumb.jpg"}},
  "modules": [
    {"id": "m1", "title": "Number Systems", "lessons": [
      {"id": "1.1", "title": "Place Value and Rounding", "kind": "lesson"},
      {"id": "1.2", "title": "Factors and Multiples", "kind": "lesson", "minutes": 25},
      {"id": "1.3", "title": "Module Quiz", "kind": "quiz", "minutes": 20}]},
    {"id": "m2", "title": "Algebra", "lessons": [{"id": "2.1", "title": "Module Quiz", "kind": "quiz"}]}],
  "video": {"frame": {"$asset": "assets/images/mock/builder-video.jpg"}, "length": 755},
  "marks": [
    {"at": 0, "label": "Introduction"}, {"at": 80, "label": "Learning objectives"}, {"at": 165, "label": "Understanding place value"},
    {"at": 310, "label": "Worked example 1"}, {"at": 450, "label": "Practice question (Interactive)"},
    {"at": 615, "label": "Common mistakes"}, {"at": 700, "label": "Summary & next steps"}],
  "content": [
    {"id": "c1", "kind": "video", "prefix": "Video", "title": "Place Value and Rounding", "meta": "12:35"},
    {"id": "c2", "kind": "text", "prefix": "Text", "title": "Key Concepts and Examples"},
    {"id": "c3", "kind": "pdf", "prefix": "PDF", "title": "Place Value Worksheet", "meta": "245 KB"},
    {"id": "c4", "kind": "quiz", "prefix": "Quiz", "title": "Check Your Understanding", "meta": "5 questions"}],
  "settings": {"types": ["Video Lesson", "Reading"], "duration": "12 minutes", "completion": ["Watch at least 80%", "Open the lesson"],
    "toggles": [{"key": "downloads", "on": true}, {"key": "comments", "on": false}, {"key": "nav", "on": true}]},
  "notes": "Place value tells us what each digit is worth.",
  "quiz": [{"q": "What is the value of 7 in 347,892?", "a": "7,000"}, {"q": "Round 347,892 to the nearest thousand.", "a": "348,000"}],
  "sections": {
    "objectives": ["Read and write whole numbers up to millions", "Use rounding to estimate answers"],
    "resources": [
      {"title": "Place Value Worksheet.pdf", "detail": "245 KB · Lesson 1.1"},
      {"title": "Number Systems revision notes.pdf", "detail": "1.2 MB · Module 1"}],
    "pricing": [
      {"label": "Price", "options": ["Free for my classes", "UGX 45,000 one-time"]},
      {"label": "Access", "options": ["Lifetime", "This term only"]},
      {"label": "Who can enrol", "options": ["Anyone on Maple", "Only my classes"]}],
    "completion": [
      {"label": "A video lesson counts as done when learners", "options": ["Watch 80%", "Watch it all"]},
      {"label": "Module quizzes need", "options": ["50% to pass", "60% to pass"]},
      {"label": "Certificate", "options": ["On finishing every module", "No certificate"]}]}
}`

func TestTheSampleCourseIsReadAsRecords(t *testing.T) {
	c, err := teacherCourseFromExport(json.RawMessage(sampleCourseBuilder))
	if err != nil {
		t.Fatal(err)
	}
	if c.title != "O-Level Mathematics" || c.board != "O-Level (Cambridge)" || c.cover != "assets/images/mock/builder-thumb.jpg" ||
		c.poster != "assets/images/mock/builder-video.jpg" {
		t.Errorf("the course: %+v", c)
	}
	// The page opens with each choice's first option picked.
	if c.priceKind != "free" || c.access != "lifetime" || c.enrol != "anyone" || c.videoDone != 80 || c.quizPass != 50 || c.certificate != "all_modules" {
		t.Errorf("the course's settings: %+v", c)
	}
	if len(c.modules) != 2 || len(c.modules[0].lessons) != 3 || c.modules[0].lessons[2].kind != "quiz" || c.modules[1].title != "Algebra" {
		t.Fatalf("the modules: %+v", c.modules)
	}
	l := c.modules[0].lessons[0]
	if l.typ != "video" || l.minutes != 12 || l.doneRule != "watch_80" || !l.downloads || l.comments || !l.inNav || l.notes == "" || len(l.questions) != 2 {
		t.Errorf("the first lesson: %+v", l)
	}
	// The other lessons keep the length the sample gives them.
	if l2, q := c.modules[0].lessons[1], c.modules[0].lessons[2]; l2.minutes != 25 || q.minutes != 20 {
		t.Errorf("the lessons' lengths: %d, %d", l2.minutes, q.minutes)
	}
	if q := c.modules[0].lessons[2]; q.typ != "quiz" || q.doneRule != "pass_quiz" || q.notes != "" {
		t.Errorf("a module quiz: %+v", q)
	}
	if len(l.blocks) != 4 || l.blocks[0].seconds != 755 || len(l.blocks[0].marks) != 7 || l.blocks[2].file != "Place Value Worksheet.pdf" {
		t.Fatalf("the first lesson's blocks: %+v", l.blocks)
	}
	wantKinds := []string{"intro", "objectives", "concept", "example", "practice", "mistakes", "summary"}
	for i, m := range l.blocks[0].marks {
		if m.kind != wantKinds[i] {
			t.Errorf("mark %q: want %s, got %s", m.label, wantKinds[i], m.kind)
		}
	}
	if len(c.files) != 2 || c.files[0].size != 245000 || c.files[0].lesson != "1.1" || c.files[1].size != 1200000 || c.files[1].module != 1 {
		t.Errorf("the files: %+v", c.files)
	}
	if len(c.objectives) != 2 {
		t.Errorf("the objectives: %v", c.objectives)
	}
}
