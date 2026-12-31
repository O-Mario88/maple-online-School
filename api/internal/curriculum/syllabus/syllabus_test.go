package syllabus

import (
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
)

// Every syllabus Maple ships reads and passes every check, including the activity rules its Activities of
// Integration and Project Work must meet (docs/curriculum-primary.md §3).
func TestShippedSyllabusesAreValid(t *testing.T) {
	for _, set := range []string{"ug-primary", "ug-lower-secondary", "ug-advanced-secondary"} {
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
		{"s1/physical-education", "Physical Education", "ncdc-lsc-pe-2019", 10, 72, []int{1, 1, 1, 1, 2, 2, 2, 3, 3, 3}},
		{"s2/physical-education", "Physical Education", "ncdc-lsc-pe-2019", 9, 72, []int{1, 1, 1, 2, 2, 2, 3, 3, 3}},
		{"s3/physical-education", "Physical Education", "ncdc-lsc-pe-2019", 20, 144, []int{1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3}},
		{"s4/physical-education", "Physical Education", "ncdc-lsc-pe-2019", 9, 116, []int{1, 1, 1, 1, 2, 2, 2, 2, 3}},
		{"s1/agriculture", "Agriculture", "ncdc-lsc-agriculture-2019", 4, 72, []int{1, 2, 3, 3}},
		{"s2/agriculture", "Agriculture", "ncdc-lsc-agriculture-2019", 5, 72, []int{1, 1, 1, 2, 3}},
		{"s3/agriculture", "Agriculture", "ncdc-lsc-agriculture-2019", 6, 144, []int{1, 2, 2, 2, 3, 3}},
		{"s4/agriculture", "Agriculture", "ncdc-lsc-agriculture-2019", 8, 144, []int{1, 1, 1, 2, 2, 3, 3, 3}},
		// Mathematics came on 24 Dec 2026, from NCDC's site for the learning framework's pilot (docs/learning-framework.md),
		// and S2–S4 on 25 Dec 2026. Senior Four's planner leaves Term 3 to revision.
		{"s1/mathematics", "Mathematics", "ncdc-lsc-mathematics-2019", 14, 180, []int{1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3}},
		{"s2/mathematics", "Mathematics", "ncdc-lsc-mathematics-2019", 13, 180, []int{1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3}},
		{"s3/mathematics", "Mathematics", "ncdc-lsc-mathematics-2019", 13, 180, []int{1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3}},
		{"s4/mathematics", "Mathematics", "ncdc-lsc-mathematics-2019", 5, 100, []int{1, 1, 1, 2, 2}},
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
			periods := f.TaughtPeriods()
			var terms []int
			for _, topic := range f.Topics {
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

// The Advanced Secondary files keep each 2025 syllabus's programme planner (docs/curriculum-ncdc.md section 11, N5a):
// topics are numbered on through S5 and S6 as the planner numbers them, in its terms with its periods, each with its
// subtopics and traced to its printed pages in the syllabus.
func TestAdvancedSecondarySyllabusesKeepTheirPlans(t *testing.T) {
	cases := []struct {
		file, subject, source string
		numbers               []string
		periods               int
		terms                 []int
	}{
		{"s5/biology", "Biology", "ncdc-asc-biology-2025", []string{"01", "02", "03", "04", "05"}, 306, []int{1, 2, 2, 3, 3}},
		{"s6/biology", "Biology", "ncdc-asc-biology-2025", []string{"06", "07", "08", "09"}, 306, []int{1, 2, 2, 3}},
		{"s5/chemistry", "Chemistry", "ncdc-asc-chemistry-2025", []string{"01", "02", "03", "04", "05", "06", "07"}, 324, []int{1, 1, 1, 2, 2, 2, 3}},
		{"s6/chemistry", "Chemistry", "ncdc-asc-chemistry-2025", []string{"08", "09", "10", "11", "12", "13"}, 288, []int{1, 1, 2, 2, 3, 3}},
		{"s5/agriculture", "Agriculture", "ncdc-asc-agriculture-2025", []string{"01", "02", "03", "04", "05", "06"}, 225, []int{1, 2, 2, 3, 3, 3}},
		{"s6/agriculture", "Agriculture", "ncdc-asc-agriculture-2025", []string{"01", "02", "03", "04", "05"}, 225, []int{1, 1, 1, 2, 3}},
		{"s5/food-and-nutrition", "Food and Nutrition", "ncdc-asc-food-nutrition-2025", []string{"01", "02", "03", "04", "05", "06", "07", "08"}, 288, []int{1, 1, 2, 2, 3, 3, 3, 3}},
		{"s6/food-and-nutrition", "Food and Nutrition", "ncdc-asc-food-nutrition-2025", []string{"09", "10", "11", "12", "13", "14", "15", "16"}, 288, []int{1, 1, 1, 2, 2, 2, 2, 3}},
		{"s5/clothing-and-textiles", "Clothing and Textile", "ncdc-asc-clothing-textile-2025", []string{"01", "02", "03", "04", "05"}, 288, []int{1, 1, 2, 3, 3}},
		{"s6/clothing-and-textiles", "Clothing and Textile", "ncdc-asc-clothing-textile-2025", []string{"06", "07", "08", "09"}, 288, []int{1, 2, 2, 3}},
		{"s5/economics", "Economics", "ncdc-asc-economics-2025", []string{"01", "02", "03", "04", "05"}, 288, []int{1, 1, 2, 3, 3}},
		{"s6/economics", "Economics", "ncdc-asc-economics-2025", []string{"06", "07", "08", "09", "10", "11"}, 288, []int{1, 1, 2, 2, 3, 3}},
		{"s5/christian-religious-education", "Christian Religious Education", "ncdc-asc-cre-2025", []string{"01", "02", "03", "04", "05", "06", "07"}, 288, []int{1, 1, 2, 2, 2, 3, 3}},
		{"s6/christian-religious-education", "Christian Religious Education", "ncdc-asc-cre-2025", []string{"08", "09", "10", "11", "12", "13", "14", "15", "16", "17"}, 288, []int{1, 1, 1, 2, 2, 2, 2, 3, 3, 3}},
		{"s5/entrepreneurship-education", "Entrepreneurship Education", "ncdc-asc-entrepreneurship-2025", []string{"01", "02", "03", "04", "05", "06", "07"}, 288, []int{1, 1, 2, 2, 2, 3, 3}},
		{"s6/entrepreneurship-education", "Entrepreneurship Education", "ncdc-asc-entrepreneurship-2025", []string{"08", "09", "10", "11", "12", "13", "14"}, 288, []int{1, 1, 1, 2, 2, 3, 3}},
		{"s5/geography", "Geography", "ncdc-asc-geography-2025", []string{"01", "02", "03", "04", "05", "06", "07", "08"}, 282, []int{1, 1, 1, 2, 2, 3, 3, 3}},
		{"s6/geography", "Geography", "ncdc-asc-geography-2025", []string{"09", "10", "11", "12", "13", "14"}, 264, []int{1, 1, 2, 2, 2, 3}},
		{"s5/general-paper", "General Paper", "ncdc-asc-general-paper-2025", []string{"01", "02", "03", "04"}, 105, []int{1, 2, 2, 3}},
		{"s6/general-paper", "General Paper", "ncdc-asc-general-paper-2025", []string{"05"}, 90, []int{1}},
	}
	noSubtopics := map[string]bool{"Economics": true, "Entrepreneurship Education": true} // their planners and detailed syllabuses name no subtopics
	// constructs: how many each subject's assessment guideline sets (N5b, NR14); a subject without one names none.
	constructs := map[string]int{"Agriculture": 4, "Biology": 4, "Chemistry": 4, "Christian Religious Education": 5,
		"Clothing and Textile": 3, "Economics": 4, "Food and Nutrition": 3}
	for _, c := range cases {
		t.Run(c.file, func(t *testing.T) {
			f, err := Load("data/ug-advanced-secondary/" + c.file + ".yaml")
			if err != nil {
				t.Fatal(err)
			}
			if f.Level != "Advanced Secondary" || f.Version != "Curriculum 2025" || f.Subject != c.subject || f.Source != c.source {
				t.Fatalf("file is for %s %s %s from %s", f.Level, f.Version, f.Subject, f.Source)
			}
			class, _, _ := strings.Cut(c.file, "/")
			var numbers []string
			var terms []int
			for _, topic := range f.Topics {
				_, number, _ := strings.Cut(strings.TrimPrefix(topic.Code, class+"-"), "-")
				numbers = append(numbers, number)
				terms = append(terms, topic.Term)
				if topic.Pages == "" || (len(topic.Subtopics) == 0) != noSubtopics[c.subject] {
					t.Errorf("%s needs its printed pages and the planner's subtopics, none where the syllabus names none", topic.Code)
				}
				if n := constructs[c.subject]; (len(topic.Constructs) == 0) != (n == 0) {
					t.Errorf("%s names constructs %v; its guideline sets %d", topic.Code, topic.Constructs, n)
				}
				for i, k := range topic.Constructs {
					if k < 1 || k > constructs[c.subject] || slices.Contains(topic.Constructs[:i], k) {
						t.Errorf("%s names construct %d of %d, or twice", topic.Code, k, constructs[c.subject])
					}
				}
			}
			if !strings.EqualFold(f.Class, class) || !slices.Equal(numbers, c.numbers) || f.TaughtPeriods() != c.periods || !slices.Equal(terms, c.terms) {
				t.Fatalf("%s: topics %v, %d periods, terms %v; want %v, %d, %v", f.Class, numbers, f.TaughtPeriods(), terms, c.numbers, c.periods, c.terms)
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
		{"half a score grid", func(f *File) { g := fullGrid(); g.Accuracy.Two = " "; f.Topics[0].Integration.Grid = &g }, "Say what scores 3, 2 and 1"},
		{"a long driving question", func(f *File) { f.Projects[0].Question = strings.Repeat("why ", 76) }, "driving question"},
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
// An Advanced Secondary file needs no Project Work, which the 2026 Assessment Framework does not assess, and its topics
// may wait for Maple's own Activities of Integration (N5e); the same file at another level is refused.
func TestAdvancedSecondaryFilesWaitForTheirItems(t *testing.T) {
	f, err := Load("data/ug-advanced-secondary/s5/biology.yaml")
	if err != nil {
		t.Fatal(err)
	}
	for i := range f.Topics {
		f.Topics[i].Integration = nil
	}
	if err := f.Validate(); err != nil || len(f.Projects) != 0 {
		t.Fatalf("an S5 file whose items are still to come: %v", err)
	}
	f.Level = "Lower Secondary"
	err = f.Validate()
	if err == nil || !strings.Contains(err.Error(), "Activity of Integration is missing") || !strings.Contains(err.Error(), "no Project Work") {
		t.Fatalf("a Lower Secondary file needs both: %v", err)
	}
}

func TestParseRefusesUnknownFields(t *testing.T) {
	if _, err := Parse([]byte("level: Primary\nsyllabus_owner: someone\n")); err == nil {
		t.Fatal("an unknown field was accepted")
	}
}

// A school's choice (docs/curriculum-ncdc.md, NR10): a group names how many of its topics a school teaches, and
// its topics are taught in the same term for the same periods; a topic's optional subtopics are one the school picks.
func TestValidateChecksSchoolChoices(t *testing.T) {
	choose := func(f *File) {
		f.Choices = []Choice{{Code: "p7-ma-games", Name: "Two topics of the school's choice", Pick: 1}}
		for i := range 2 {
			f.Topics[i].Choice = "p7-ma-games"
			f.Topics[i].Term, f.Topics[i].Periods = 1, 12
		}
	}
	optional := func(f *File) {
		for i := range f.Topics[0].Subtopics {
			f.Topics[0].Subtopics[i].Optional = true
		}
	}
	cases := []struct {
		name    string
		breakIt func(*File)
		want    string
	}{
		{"a valid group", choose, ""},
		{"valid optional subtopics", optional, ""},
		{"a topic in no declared group", func(f *File) { choose(f); f.Topics[2].Choice = "p7-ma-none" }, `no choice "p7-ma-none"`},
		{"a group with no topics", func(f *File) {
			choose(f)
			f.Choices = append(f.Choices, Choice{Code: "p7-ma-empty", Name: "Empty", Pick: 1})
		}, "picks 1 of 0"},
		{"a group that leaves no choice", func(f *File) { choose(f); f.Choices[0].Pick = 2 }, "picks 2 of 2"},
		{"a group with no name", func(f *File) { choose(f); f.Choices[0].Name = "" }, "name is required"},
		{"a group declared twice", func(f *File) { choose(f); f.Choices = append(f.Choices, f.Choices[0]) }, "code used twice"},
		{"options in different terms", func(f *File) { choose(f); f.Topics[1].Term = 2 }, "same term and periods"},
		{"options of different length", func(f *File) { choose(f); f.Topics[1].Periods = 14 }, "same term and periods"},
		{"one optional subtopic", func(f *File) { f.Topics[0].Subtopics[0].Optional = true }, "at least two optional subtopics"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f, err := Load("data/ug-primary/p7/mathematics.yaml")
			if err != nil {
				t.Fatal(err)
			}
			c.breakIt(&f)
			err = f.Validate()
			if c.want == "" && err != nil {
				t.Fatalf("Validate() = %v, want no error", err)
			}
			if c.want != "" && (err == nil || !strings.Contains(err.Error(), c.want)) {
				t.Fatalf("Validate() = %v, want an error containing %q", err, c.want)
			}
		})
	}
}

// The periods a class spends on its topics count each group of the school's choice once for each topic it picks.
func TestTaughtPeriodsCountEachChoiceOnce(t *testing.T) {
	f := File{
		Choices: []Choice{{Code: "g", Name: "Games", Pick: 2}},
		Topics: []Topic{{Code: "a", Periods: 10}, {Code: "b", Periods: 12, Choice: "g"}, {Code: "c", Periods: 12, Choice: "g"},
			{Code: "d", Periods: 12, Choice: "g"}},
	}
	if got := f.TaughtPeriods(); got != 34 {
		t.Fatalf("TaughtPeriods() = %d, want 34", got)
	}
}

// fullGrid is a whole score grid in a syllabus file's form.
func fullGrid() Grid {
	band := func(part string) Band {
		return Band{Three: part + " in full", Two: part + " mostly", One: part + " in part"}
	}
	return Grid{Relevance: band("Relevant"), Accuracy: band("Accurate"), Coherence: band("Coherent"), Excellence: "Goes further"}
}

// A syllabus file carries NCDC's item format to Maple's own items (docs/curriculum-ncdc.md section 10, N4c): an
// Activity of Integration's score grid and a project's driving question reach the activity the import writes.
func TestTheImportCarriesTheNCDCItemFormat(t *testing.T) {
	f, err := Load("data/ug-primary/p7/mathematics.yaml")
	if err != nil {
		t.Fatal(err)
	}
	g := fullGrid()
	f.Topics[0].Integration.Grid = &g
	f.Projects[0].Question = "How should our class share a budget fairly?"
	ph := &placeholders{}
	aoi, err := activities.CheckActivity(integrationInput(1, 1, f.Topics[0], ph))
	if err != nil {
		t.Fatal(err)
	}
	if aoi.Rubric.ScoreGrid == nil || aoi.Rubric.ScoreGrid.Accuracy.Two != "Accurate mostly" || aoi.Rubric.ScoreGrid.Excellence != "Goes further" {
		t.Errorf("the grid = %+v", aoi.Rubric.ScoreGrid)
	}
	project := projectInput(1, 1, f.Projects[0], ph)
	if project.Project.DrivingQuestion != "How should our class share a budget fairly?" {
		t.Errorf("the driving question = %q", project.Project.DrivingQuestion)
	}
	if err := f.Validate(); err != nil {
		t.Fatalf("a file with a grid and a driving question: %v", err)
	}
	f.Topics[0].Integration.Grid = nil
	if aoi := integrationInput(1, 1, f.Topics[0], ph); aoi.Rubric.ScoreGrid != nil {
		t.Error("an activity without a grid gained one")
	}
}

// Every Lower Secondary syllabus file follows NCDC's item format (docs/curriculum-ncdc.md section 10, N4c): each
// Activity of Integration is scored on a grid written for its task, and each project has a driving question and a
// milestone where the learner presents their work. A subject added later must follow it from the start.
func TestLowerSecondaryItemsFollowTheNCDCFormat(t *testing.T) {
	names, err := filepath.Glob("data/ug-lower-secondary/s[1-4]/*.yaml")
	if err != nil {
		t.Fatal(err)
	}
	if len(names) < 48 {
		t.Fatalf("found %d Lower Secondary syllabus files, want all twelve subjects in S1–S4", len(names))
	}
	for _, name := range names {
		checkItemFormat(t, name)
	}
}

// checkItemFormat holds a syllabus file's items to NCDC's item format (N4c): a score grid on every Activity of
// Integration, and a driving question and a milestone where the learner presents on every project.
func checkItemFormat(t *testing.T, name string) {
	t.Helper()
	f, err := Load(name)
	if err != nil {
		t.Fatal(err)
	}
	for _, topic := range f.Topics {
		if topic.Integration != nil && topic.Integration.Grid == nil {
			t.Errorf("%s: %s's Activity of Integration has no score grid", name, topic.Code)
		}
	}
	for _, p := range f.Projects {
		if strings.TrimSpace(p.Question) == "" {
			t.Errorf("%s: project %s has no driving question", name, p.Code)
		}
		if !slices.ContainsFunc(p.Milestones, func(m Milestone) bool { return m.Evidence == "presentation_notes" }) {
			t.Errorf("%s: project %s has no milestone where the learner presents", name, p.Code)
		}
	}
}

// Every primary syllabus file follows the same format at a primary learner's level (docs/curriculum-ncdc.md section
// 13, N7): P4 Mathematics was written in it from the start (N7a), and N7b and N7c brought P7, P6, P5 and the rest of
// P4 to it. A subject added later, such as P4 Religious Education when its book is held, must follow it from the start.
func TestPrimaryItemsFollowTheNCDCFormat(t *testing.T) {
	names, err := filepath.Glob("data/ug-primary/p[4-7]/*.yaml")
	if err != nil {
		t.Fatal(err)
	}
	if len(names) < 25 {
		t.Fatalf("found %d primary syllabus files, want P4's four subjects and P5–P7's seven", len(names))
	}
	for _, name := range names {
		checkItemFormat(t, name)
	}
}

// P4 Mathematics keeps the Primary Four Mathematics Syllabus's plan (N7a): its twelve topics in their terms with the
// periods the book proposes, every topic adapted from that book with an Activity of Integration, and two projects.
func TestPrimaryFourMathematicsKeepsItsBook(t *testing.T) {
	f, err := Load("data/ug-primary/p4/mathematics.yaml")
	if err != nil {
		t.Fatal(err)
	}
	if f.Level != "Primary" || f.Version != "Maple adaptation 2026" || f.Class != "P4" || f.Subject != "Mathematics" || f.Source != "ncdc-p4-maths-2010" {
		t.Fatalf("file is for %s %s %s %s from %s", f.Level, f.Version, f.Class, f.Subject, f.Source)
	}
	periods := []int{8, 20, 20, 12, 24, 18, 8, 12, 16, 16, 20, 8}
	terms := []int{1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3}
	if len(f.Topics) != len(periods) {
		t.Fatalf("%d topics, want %d", len(f.Topics), len(periods))
	}
	for i, topic := range f.Topics {
		if topic.Term != terms[i] || topic.Periods != periods[i] {
			t.Errorf("%s: term %d with %d periods, want term %d with %d", topic.Code, topic.Term, topic.Periods, terms[i], periods[i])
		}
		if f.SourceOf(topic) != "ncdc-p4-maths-2010" || topic.Pages == "" || topic.Integration == nil {
			t.Errorf("%s: from %s at pages %q, with an Activity of Integration: %t", topic.Code, f.SourceOf(topic), topic.Pages, topic.Integration != nil)
		}
	}
	if len(f.Projects) != 2 {
		t.Errorf("%d projects, want 2", len(f.Projects))
	}
}

// fiveFileBases are five whole bases of assessment in a syllabus file's form.
func fiveFileBases() []Basis {
	basis := func(name string) Basis {
		return Basis{Name: name, Four: name + " fully", Three: name + " mostly", Two: name + " partly", One: name + " barely"}
	}
	return []Basis{basis("Interpreting the task"), basis("Generating ideas"), basis("Connecting ideas"),
		basis("Presenting ideas coherently"), basis("Making an informed judgement")}
}

// advancedItem is S5 Biology with Maple's Activity of Integration on its first topic, scored on bases of assessment
// for the topic's first construct (docs/curriculum-ncdc.md section 11, N5e).
func advancedItem(t *testing.T) File {
	t.Helper()
	f, err := Load("data/ug-advanced-secondary/s5/biology.yaml")
	if err != nil {
		t.Fatal(err)
	}
	topic := &f.Topics[0]
	topic.Integration = &Integration{Title: "Fish in a polluted river", Situation: "Catches near a factory have fallen.",
		Tasks: []string{"Analyse the data.", "Propose a plan."}, Output: "A report", Minutes: 80, Evidence: []string{"written_report"},
		Outcomes: []string{topic.Outcomes[0].Code}, Skills: []string{"critical-thinking"}, Objective: "Uses cell biology to decide",
		Construct: topic.Constructs[0], Bases: fiveFileBases(),
		Criteria: []Criterion{{Name: "Uses cell biology", Outcome: topic.Outcomes[0].Code, Evidence: "Their report",
			FurtherPractice: "With help", Developing: "Mostly", Demonstrating: "Fully"}}}
	return f
}

// An Advanced Secondary item's bases of assessment and the construct it assesses reach the activity the import writes.
func TestTheImportCarriesBasesAndTheConstruct(t *testing.T) {
	f := advancedItem(t)
	if err := f.Validate(); err != nil {
		t.Fatalf("an item on bases for its topic's construct: %v", err)
	}
	ph := &placeholders{}
	aoi, err := activities.CheckActivity(integrationInput(1, 1, f.Topics[0], ph))
	if err != nil {
		t.Fatal(err)
	}
	if len(aoi.Rubric.Bases) != 5 || aoi.Rubric.Bases[3].Name != "Presenting ideas coherently" || aoi.Rubric.Bases[0].Two != "Interpreting the task partly" {
		t.Errorf("the bases = %+v", aoi.Rubric.Bases)
	}
	if aoi.ConstructID == nil || *aoi.ConstructID != ph.construct(f.Topics[0].Constructs[0]) {
		t.Errorf("the construct = %v", aoi.ConstructID)
	}
	f.Topics[0].Integration.Construct = 0
	if aoi := integrationInput(1, 1, f.Topics[0], ph); aoi.ConstructID != nil {
		t.Error("an item without a construct gained one")
	}
}

// Maple's S5–S6 items follow the guidelines' sample items: four to six bases of assessment, no Lower Secondary grid,
// and the construct the item assesses, one of its topic's; Lower Secondary and Primary items take no bases.
func TestValidateHoldsAdvancedSecondaryItemsToTheirFormat(t *testing.T) {
	cases := []struct {
		name    string
		breakIt func(*File)
		want    string
	}{
		{"three bases", func(f *File) { f.Topics[0].Integration.Bases = fiveFileBases()[:3] }, "four to six bases"},
		{"seven bases", func(f *File) {
			f.Topics[0].Integration.Bases = append(fiveFileBases(), fiveFileBases()[:2]...)
		}, "four to six bases"},
		{"no bases", func(f *File) { f.Topics[0].Integration.Bases = nil }, "four to six bases"},
		{"half a basis", func(f *File) { f.Topics[0].Integration.Bases[2].Three = " " }, "say what scores 4, 3, 2 and 1"},
		{"a Lower Secondary grid", func(f *File) { g := fullGrid(); f.Topics[0].Integration.Grid = &g }, "no score grid"},
		{"no construct", func(f *File) { f.Topics[0].Integration.Construct = 0 }, "assesses one of its topic's constructs"},
		{"another topic's construct", func(f *File) { f.Topics[0].Integration.Construct = 4 }, "assesses one of its topic's constructs"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := advancedItem(t)
			c.breakIt(&f)
			if err := f.Validate(); err == nil || !strings.Contains(err.Error(), c.want) {
				t.Fatalf("Validate() = %v, want an error containing %q", err, c.want)
			}
		})
	}
	f, err := Load("data/ug-primary/p7/mathematics.yaml")
	if err != nil {
		t.Fatal(err)
	}
	f.Topics[0].Integration.Bases, f.Topics[0].Integration.Construct = fiveFileBases(), 1
	if err := f.Validate(); err == nil || !strings.Contains(err.Error(), "only Advanced Secondary items") {
		t.Fatalf("a Primary item on bases: %v", err)
	}
}

// advancedSubjectsWithItems are the Advanced Secondary subjects whose S5 and S6 files carry Maple's own Activities of
// Integration (N5e), one subject per commit; each is held to the format from then on.
var advancedSubjectsWithItems = []string{"biology", "chemistry", "agriculture", "food-and-nutrition", "clothing-and-textiles", "economics", "christian-religious-education", "entrepreneurship-education", "geography", "general-paper"}

// Every topic of a finished Advanced Secondary subject has Maple's Activity of Integration, scored on four to six bases
// of assessment for one of its topic's constructs, with no Lower Secondary grid (docs/curriculum-ncdc.md section 11,
// N5e); any item a waiting subject carries already meets the same format.
func TestAdvancedSecondaryItemsFollowTheirFormat(t *testing.T) {
	names, err := filepath.Glob("data/ug-advanced-secondary/s[56]/*.yaml")
	if err != nil {
		t.Fatal(err)
	}
	if len(names) < 20 {
		t.Fatalf("found %d Advanced Secondary syllabus files, want the ten subjects in S5 and S6", len(names))
	}
	items := 0
	for _, name := range names {
		f, err := Load(name)
		if err != nil {
			t.Fatal(err)
		}
		finished := slices.Contains(advancedSubjectsWithItems, strings.TrimSuffix(filepath.Base(name), ".yaml"))
		for _, topic := range f.Topics {
			a := topic.Integration
			if a == nil {
				if finished {
					t.Errorf("%s: %s has no Activity of Integration", name, topic.Code)
				}
				continue
			}
			items++
			if len(a.Bases) < minItemBases || len(a.Bases) > maxItemBases || a.Grid != nil {
				t.Errorf("%s: %s is not scored on four to six bases of assessment", name, topic.Code)
			}
			if len(topic.Constructs) > 0 && !slices.Contains(topic.Constructs, a.Construct) {
				t.Errorf("%s: %s assesses construct %d, not one of its topic's %v", name, topic.Code, a.Construct, topic.Constructs)
			}
		}
	}
	if items < 119 {
		t.Errorf("found %d S5–S6 Activities of Integration, want at least the 119 of the ten finished subjects", items)
	}
}
