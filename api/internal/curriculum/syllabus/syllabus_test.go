package syllabus

import (
	"strings"
	"testing"
)

// Every syllabus Maple ships reads and passes every check, including the activity rules its Activities of
// Integration and Project Work must meet (docs/curriculum-primary.md §3).
func TestShippedSyllabusesAreValid(t *testing.T) {
	names, err := Files("ug-primary")
	if err != nil {
		t.Fatal(err)
	}
	if len(names) == 0 {
		t.Fatal("no primary syllabuses shipped")
	}
	for _, name := range names {
		if _, err := Load(name); err != nil {
			t.Errorf("%v", err)
		}
	}
}

// Each topic is written to the Lower Secondary standard: every outcome is tagged and every topic is assessed by an
// Activity of Integration whose rubric covers the outcomes it names; the subject has Project Work.
func TestValidateRefusesWhatTheStandardNeeds(t *testing.T) {
	cases := []struct {
		name    string
		breakIt func(*File)
		want    string
	}{
		{"untagged outcome", func(f *File) { f.Topics[0].Outcomes[0].Kinds = nil }, "no kinds"},
		{"unknown kind", func(f *File) { f.Topics[0].Outcomes[0].Kinds = []string{"x"} }, `kind "x"`},
		{"outcome of another topic", func(f *File) { f.Topics[0].Outcomes[0].Code = "p7-zz-01-a" }, "must start with"},
		{"no activity of integration", func(f *File) { f.Topics[0].Integration = nil }, "Activity of Integration is missing"},
		{"outcome not assessed by the rubric", func(f *File) { f.Topics[0].Integration.Criteria[0].Outcome = "" }, "no criterion assesses"},
		{"no project work", func(f *File) { f.Projects = nil }, "no Project Work"},
		{"project on an unknown topic", func(f *File) { f.Projects[0].Topics = []string{"p7-zz-99"} }, "no topic"},
		{"pages that are not page numbers", func(f *File) { f.Topics[0].Pages = "chapter one" }, "printed page numbers"},
		{"no competency", func(f *File) { f.Topics[0].Competency = " " }, "competency is required"},
		{"wrong evidence kind", func(f *File) { f.Topics[0].Integration.Evidence = []string{"photo"} }, "evidence"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f, err := Load("data/ug-primary/p7/mathematics.yaml")
			if err != nil {
				t.Fatal(err)
			}
			c.breakIt(&f)
			err = f.Validate()
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Fatalf("Validate() = %v, want an error containing %q", err, c.want)
			}
		})
	}
}

// A file that names a field the import does not know is refused rather than silently dropped.
func TestParseRefusesUnknownFields(t *testing.T) {
	if _, err := Parse([]byte("level: Primary\nsyllabus_owner: someone\n")); err == nil {
		t.Fatal("an unknown field was accepted")
	}
}
