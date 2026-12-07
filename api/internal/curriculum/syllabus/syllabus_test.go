package syllabus

import (
	"slices"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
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
		{"s1/physical-education", "Physical Education", "ncdc-lsc-pe-2019", 10, 72, []int{1, 1, 1, 1, 2, 2, 2, 3, 3, 3}},
		{"s2/physical-education", "Physical Education", "ncdc-lsc-pe-2019", 9, 72, []int{1, 1, 1, 2, 2, 2, 3, 3, 3}},
		{"s3/physical-education", "Physical Education", "ncdc-lsc-pe-2019", 20, 144, []int{1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3}},
		{"s4/physical-education", "Physical Education", "ncdc-lsc-pe-2019", 9, 116, []int{1, 1, 1, 1, 2, 2, 2, 2, 3}},
		{"s1/agriculture", "Agriculture", "ncdc-lsc-agriculture-2019", 4, 72, []int{1, 2, 3, 3}},
		{"s2/agriculture", "Agriculture", "ncdc-lsc-agriculture-2019", 5, 72, []int{1, 1, 1, 2, 3}},
		{"s3/agriculture", "Agriculture", "ncdc-lsc-agriculture-2019", 6, 144, []int{1, 2, 2, 2, 3, 3}},
		{"s4/agriculture", "Agriculture", "ncdc-lsc-agriculture-2019", 8, 144, []int{1, 1, 1, 2, 2, 3, 3, 3}},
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

// ncdcItemSubjects are the Lower Secondary subjects whose own items already follow NCDC's item format (N4c); each
// gains its place here as its files gain their grids and driving questions, until every subject has.
var ncdcItemSubjects = []string{"biology", "chemistry", "physics", "general-science", "history-and-political-education", "information-and-communication-technology", "nutrition-and-food-technology", "technology-and-design", "art-and-design", "arabic", "physical-education"}

// In those subjects every Activity of Integration is scored on a grid written for its task, and every project has a
// driving question and a milestone where the learner presents their work (docs/curriculum-ncdc.md section 10, N4c).
func TestLowerSecondaryItemsFollowTheNCDCFormat(t *testing.T) {
	for _, subject := range ncdcItemSubjects {
		for _, class := range []string{"s1", "s2", "s3", "s4"} {
			name := "data/ug-lower-secondary/" + class + "/" + subject + ".yaml"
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
	}
}
