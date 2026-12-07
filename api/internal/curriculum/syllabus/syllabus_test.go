package syllabus

import (
	"slices"
	"strings"
	"testing"
)

// Every syllabus Maple ships reads and passes every check, including the activity rules its Activities of
// Integration and Project Work must meet (docs/curriculum-primary.md §3).
func TestShippedSyllabusesAreValid(t *testing.T) {
	for _, set := range []string{"ug-primary", "ug-lower-secondary"} {
		names, err := Files(set)
		if err != nil {
			t.Fatal(err)
		}
		if len(names) == 0 {
			t.Fatalf("no %s syllabuses shipped", set)
		}
		for _, name := range names {
			if _, err := Load(name); err != nil {
				t.Errorf("%v", err)
			}
		}
	}
}

// The Lower Secondary Biology files keep the NCDC syllabus's plan (docs/curriculum-ncdc.md, N3): each class has the
// syllabus's topics in its terms, with the periods its programme planner totals (pp. 12–13), each topic under its
// theme and traced to its printed pages in the official syllabus.
func TestLowerSecondaryBiologyKeepsTheSyllabusPlan(t *testing.T) {
	cases := []struct {
		class           string
		topics, periods int
		terms           []int
	}{
		{"s1", 7, 108, []int{1, 1, 1, 2, 2, 3, 3}},
		{"s2", 7, 108, []int{1, 1, 2, 2, 2, 3, 3}},
		{"s3", 9, 144, []int{1, 1, 1, 2, 2, 2, 3, 3, 3}},
		{"s4", 9, 134, []int{1, 1, 1, 2, 2, 2, 2, 3, 3}},
	}
	for _, c := range cases {
		t.Run(c.class, func(t *testing.T) {
			f, err := Load("data/ug-lower-secondary/" + c.class + "/biology.yaml")
			if err != nil {
				t.Fatal(err)
			}
			if f.Level != "Lower Secondary" || f.Version != "Framework 2019" || f.Subject != "Biology" || f.Source != "ncdc-lsc-biology-2019" {
				t.Fatalf("file is for %s %s %s from %s", f.Level, f.Version, f.Subject, f.Source)
			}
			if !strings.EqualFold(f.Class, c.class) {
				t.Fatalf("class %q in %s", f.Class, c.class)
			}
			periods := 0
			var terms []int
			for _, topic := range f.Topics {
				periods += topic.Periods
				terms = append(terms, topic.Term)
				if topic.Strand == "" {
					t.Errorf("%s has no theme", topic.Code)
				}
				if f.SourceOf(topic) != "ncdc-lsc-biology-2019" {
					t.Errorf("%s comes from %s, not the Biology syllabus", topic.Code, f.SourceOf(topic))
				}
			}
			if len(f.Topics) != c.topics || periods != c.periods || !slices.Equal(terms, c.terms) {
				t.Fatalf("%d topics, %d periods, terms %v; want %d, %d, %v", len(f.Topics), periods, terms, c.topics, c.periods, c.terms)
			}
		})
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
