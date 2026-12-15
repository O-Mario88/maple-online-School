package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

const curriculaSample = `{"curricula": {
	"stats": [
		{"label": "Curriculum Frameworks", "value": "6"}, {"label": "Subjects", "value": "142"},
		{"label": "Grade/Level Nodes", "value": "1,620"}, {"label": "Past Papers", "value": "18,242"},
		{"label": "Schools Using Templates", "value": "12,480", "delta": "28% from last term"}
	],
	"frameworks": [
		{"id": "uneb", "short": "UNEB", "name": "UNEB – Uganda", "board": "Uganda National Examinations Board", "crest": {"$asset": "assets/images/mock/crest-uneb.jpg"},
		 "subjects": 24, "grades": 13, "gradeRange": "P1 – S6", "schools": 12480, "teachers": 18560, "papers": 9832, "paperYears": "1990 – 2024",
		 "region": "East Africa", "description": "Official national curriculum.", "version": 3, "clones": 12480, "active": true},
		{"id": "kcse", "short": "KCSE", "name": "KCSE – Kenya", "board": "Kenya Certificate of Secondary Education", "crest": {"$asset": "assets/images/mock/crest-kcse.jpg"},
		 "subjects": 24, "grades": 12, "gradeRange": "Grade 1 – Form 4", "schools": 9120, "teachers": 14210, "papers": 8410, "paperYears": "1989 – 2024",
		 "region": "East Africa", "description": "The Kenyan tracks.", "version": 2, "clones": 9120, "active": true}
	],
	"unebSubjects": [
		{"name": "Mathematics", "category": "STEM", "levels": "P1 – S6", "resources": 1240, "papers": 3520, "active": true},
		{"name": "Kiswahili", "category": "Languages", "levels": "P4 – S4", "resources": 180, "papers": 360, "active": true}
	],
	"preview": {"Mathematics": {"about": "Logical thinking.", "topics": ["Trigonometry", "Vectors and Matrices"], "schools": 12480, "teachers": 18560}},
	"versions": [
		{"v": "v3", "date": "Feb 2, 2026", "by": "Curriculum Team", "note": "Competency update"},
		{"v": "v1", "date": "Aug 1, 2023", "by": "Curriculum Team", "note": "First published template"}
	]
}}`

func TestTheSampleCurriculaAreReadWithTheirSubjectsVersionsAndCrests(t *testing.T) {
	s, err := curriculaFromExport(commandPagesWith(curriculaSample))
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Frameworks) != 2 {
		t.Fatalf("the frameworks: %+v", s.Frameworks)
	}
	u := s.Frameworks[0]
	if u.Code != "uneb" || u.CrestKey != "curricula/crest-uneb.jpg" || u.CrestPath != "assets/images/mock/crest-uneb.jpg" || u.Version != 3 ||
		u.Schools != 12480 || u.Papers != 9832 || u.Region != "East Africa" || !u.Active || u.Position != 1 || s.Frameworks[1].Position != 2 {
		t.Fatalf("UNEB as stored: %+v", u)
	}
	maths := s.Subjects[0]
	if len(s.Subjects) != 2 || maths.Name != "Mathematics" || maths.About != "Logical thinking." || len(maths.Topics) != 2 ||
		maths.Schools == nil || *maths.Schools != 12480 || s.Subjects[1].Schools != nil || s.Subjects[1].Position != 2 {
		t.Fatalf("UNEB's subjects with what the preview knows: %+v", s.Subjects)
	}
	v := s.Versions[0]
	if len(s.Versions) != 2 || v.Version != 3 || !v.On.Equal(time.Date(2026, 2, 2, 0, 0, 0, 0, time.UTC)) || v.By != "Curriculum Team" {
		t.Fatalf("the versions: %+v", s.Versions)
	}
	if s.Figures.Subjects != 142 || s.Figures.GradeNodes != 1620 || s.Figures.SchoolsUsing != 12480 || s.Figures.Papers != 18242 || s.Change != 28 {
		t.Fatalf("the tiles: %+v %d", s.Figures, s.Change)
	}
}

func TestTheCurriculaBringForwardWhatTheRecordsDontShow(t *testing.T) {
	s, err := curriculaFromExport(commandPagesWith(curriculaSample))
	if err != nil {
		t.Fatal(err)
	}
	rec := command.CurriculaPage{
		Frameworks: []command.CurriculumFramework{{Code: "uneb", Subjects: 2, Clones: 3}, {Code: "kcse"}},
		Figures:    command.CurriculaFigures{Subjects: 2, SchoolsUsing: 3},
	}
	got := curriculaForward(s, rec)
	want := map[string]int64{
		"subjects:uneb": 22, "clones:uneb": 12477, "subjects:kcse": 24, "clones:kcse": 9120,
		"subjects": 140, "grade_nodes": 1620, "schools_using": 12477, "change:schools_using": 28,
	}
	if len(got) != len(want) {
		t.Fatalf("brought forward: %v", got)
	}
	for m, amount := range want {
		if got[m] != amount {
			t.Errorf("%s: %d, want %d", m, got[m], amount)
		}
	}
}

func TestTheSampleCurriculaMustAddUp(t *testing.T) {
	broken := `{"curricula": {"stats": [{"label": "Subjects", "value": "142"}], "frameworks": [], "unebSubjects": [], "preview": {}, "versions": []}}`
	if _, err := curriculaFromExport(commandPagesWith(broken)); err == nil {
		t.Fatal("a sample without frameworks or its tiles is refused")
	}
}
