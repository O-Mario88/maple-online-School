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

// The Lower Secondary files keep each NCDC syllabus's plan (docs/curriculum-ncdc.md, N3): each class has the
// syllabus's topics in its terms, with the periods its programme planner totals, each topic under its theme and traced
// to its printed pages in the official syllabus.
func TestLowerSecondarySyllabusesKeepTheirPlans(t *testing.T) {
	cases := []struct {
		file, subject, source string
		topics, periods       int
		terms                 []int
	}{
		{"s1/biology", "Biology", "ncdc-lsc-biology-2019", 7, 108, []int{1, 1, 1, 2, 2, 3, 3}},
		{"s2/biology", "Biology", "ncdc-lsc-biology-2019", 7, 108, []int{1, 1, 2, 2, 2, 3, 3}},
		{"s3/biology", "Biology", "ncdc-lsc-biology-2019", 9, 144, []int{1, 1, 1, 2, 2, 2, 3, 3, 3}},
		{"s4/biology", "Biology", "ncdc-lsc-biology-2019", 9, 134, []int{1, 1, 1, 2, 2, 2, 2, 3, 3}},
		{"s1/chemistry", "Chemistry", "ncdc-lsc-chemistry-2019", 9, 108, []int{1, 1, 1, 1, 2, 2, 3, 3, 3}},
		{"s2/chemistry", "Chemistry", "ncdc-lsc-chemistry-2019", 5, 108, []int{1, 1, 1, 2, 3}},
		{"s3/chemistry", "Chemistry", "ncdc-lsc-chemistry-2019", 6, 144, []int{1, 1, 2, 2, 3, 3}},
		{"s4/chemistry", "Chemistry", "ncdc-lsc-chemistry-2019", 6, 128, []int{1, 1, 2, 2, 3, 3}},
		{"s1/physics", "Physics", "ncdc-lsc-physics-2019", 8, 108, []int{1, 1, 2, 2, 2, 3, 3, 3}},
		{"s2/physics", "Physics", "ncdc-lsc-physics-2019", 8, 108, []int{1, 1, 2, 2, 2, 3, 3, 3}},
		{"s3/physics", "Physics", "ncdc-lsc-physics-2019", 8, 144, []int{1, 1, 2, 2, 2, 3, 3, 3}},
		{"s4/physics", "Physics", "ncdc-lsc-physics-2019", 7, 136, []int{1, 1, 1, 2, 2, 3, 3}},
		{"s1/general-science", "General Science", "ncdc-lsc-general-science-2019", 10, 216, []int{1, 1, 1, 2, 2, 2, 3, 3, 3, 3}},
		{"s2/general-science", "General Science", "ncdc-lsc-general-science-2019", 13, 216, []int{1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3}},
		{"s3/general-science", "General Science", "ncdc-lsc-general-science-2019", 9, 216, []int{1, 1, 2, 2, 2, 2, 3, 3, 3}},
		{"s4/general-science", "General Science", "ncdc-lsc-general-science-2019", 9, 204, []int{1, 1, 1, 1, 2, 2, 2, 3, 3}},
		{"s1/history-and-political-education", "History and Political Education", "ncdc-lsc-hpe-2019", 9, 108, []int{1, 1, 1, 2, 2, 2, 2, 3, 3}},
		{"s2/history-and-political-education", "History and Political Education", "ncdc-lsc-hpe-2019", 8, 106, []int{1, 1, 2, 2, 2, 3, 3, 3}},
		{"s3/history-and-political-education", "History and Political Education", "ncdc-lsc-hpe-2019", 9, 144, []int{1, 1, 1, 1, 2, 2, 2, 3, 3}},
		{"s4/history-and-political-education", "History and Political Education", "ncdc-lsc-hpe-2019", 7, 116, []int{1, 1, 2, 2, 3, 3, 3}},
		{"s1/information-and-communication-technology", "Information and Communication Technology", "ncdc-lsc-ict-2019", 4, 72, []int{1, 2, 2, 3}},
		{"s2/information-and-communication-technology", "Information and Communication Technology", "ncdc-lsc-ict-2019", 4, 72, []int{1, 2, 3, 3}},
		{"s3/information-and-communication-technology", "Information and Communication Technology", "ncdc-lsc-ict-2019", 4, 144, []int{1, 2, 2, 3}},
		{"s4/information-and-communication-technology", "Information and Communication Technology", "ncdc-lsc-ict-2019", 4, 136, []int{1, 1, 2, 3}},
		{"s1/nutrition-and-food-technology", "Nutrition and Food Technology", "ncdc-lsc-nft-2019", 7, 72, []int{1, 1, 1, 2, 2, 3, 3}},
		{"s2/nutrition-and-food-technology", "Nutrition and Food Technology", "ncdc-lsc-nft-2019", 7, 72, []int{1, 1, 1, 2, 2, 3, 3}},
		{"s3/nutrition-and-food-technology", "Nutrition and Food Technology", "ncdc-lsc-nft-2019", 7, 144, []int{1, 1, 1, 2, 2, 3, 3}},
		{"s4/nutrition-and-food-technology", "Nutrition and Food Technology", "ncdc-lsc-nft-2019", 5, 128, []int{1, 1, 2, 2, 3}},
		{"s1/technology-and-design", "Technology and Design", "ncdc-lsc-td-2019", 9, 72, []int{1, 1, 1, 2, 2, 2, 3, 3, 3}},
		{"s2/technology-and-design", "Technology and Design", "ncdc-lsc-td-2019", 7, 72, []int{1, 1, 1, 2, 2, 3, 3}},
		{"s3/technology-and-design", "Technology and Design", "ncdc-lsc-td-2019", 10, 144, []int{1, 1, 2, 2, 2, 2, 3, 3, 3, 3}},
		{"s4/technology-and-design", "Technology and Design", "ncdc-lsc-td-2019", 6, 136, []int{1, 1, 2, 2, 2, 3}},
		{"s1/art-and-design", "Art and Design", "ncdc-lsc-art-design-2019", 11, 76, []int{1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3}},
		{"s2/art-and-design", "Art and Design", "ncdc-lsc-art-design-2019", 9, 72, []int{1, 1, 1, 2, 2, 2, 3, 3, 3}},
		{"s3/art-and-design", "Art and Design", "ncdc-lsc-art-design-2019", 12, 144, []int{1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3}},
		{"s4/art-and-design", "Art and Design", "ncdc-lsc-art-design-2019", 12, 144, []int{1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3}},
		{"s1/arabic", "Arabic", "ncdc-lsc-arabic-2019", 4, 72, []int{1, 1, 2, 3}},
		{"s2/arabic", "Arabic", "ncdc-lsc-arabic-2019", 4, 72, []int{1, 1, 2, 3}},
		{"s3/arabic", "Arabic", "ncdc-lsc-arabic-2019", 4, 112, []int{1, 1, 2, 3}},
		{"s4/arabic", "Arabic", "ncdc-lsc-arabic-2019", 4, 96, []int{1, 1, 2, 3}},
	}
	for _, c := range cases {
		t.Run(c.file, func(t *testing.T) {
			f, err := Load("data/ug-lower-secondary/" + c.file + ".yaml")
			if err != nil {
				t.Fatal(err)
			}
			if f.Level != "Lower Secondary" || f.Version != "Framework 2019" || f.Subject != c.subject || f.Source != c.source {
				t.Fatalf("file is for %s %s %s from %s", f.Level, f.Version, f.Subject, f.Source)
			}
			if class, _, _ := strings.Cut(c.file, "/"); !strings.EqualFold(f.Class, class) {
				t.Fatalf("class %q in %s", f.Class, c.file)
			}
			periods := 0
			var terms []int
			for _, topic := range f.Topics {
				periods += topic.Periods
				terms = append(terms, topic.Term)
				if topic.Strand == "" {
					t.Errorf("%s has no theme", topic.Code)
				}
				if f.SourceOf(topic) != c.source {
					t.Errorf("%s comes from %s, not the %s syllabus", topic.Code, f.SourceOf(topic), c.subject)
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
