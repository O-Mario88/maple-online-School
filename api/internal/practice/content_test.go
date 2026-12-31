package practice

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum/syllabus"
)

// Maple's own practice papers (content/*.json) are multiple choice, or written with a marking guide, with a full
// solution for every question, and say
// whose paper they are based on without passing themselves off as that board's paper or as UNEB's.

var phoneNumber = regexp.MustCompile(`(\+?256|\b0)7\d{2}[ ]?\d{3}[ ]?\d{3}`)

func TestMaplesPracticePapersAreWholeAndLabelledAsMaples(t *testing.T) {
	papers, err := Content()
	if err != nil {
		t.Fatal(err)
	}
	if len(papers) < 3 {
		t.Fatalf("Maple's practice papers: %d", len(papers))
	}
	seen := map[string]bool{}
	for _, p := range papers {
		name := fmt.Sprintf("%s %s %d %s", p.Board, p.Subject, p.Year, p.Paper)
		if seen[name] {
			t.Errorf("%s is written twice", name)
		}
		seen[name] = true
		if !strings.HasPrefix(p.Board, "maple-") || p.Label != "maple_practice" {
			t.Errorf("%s is not labelled as Maple practice: board %q label %q", name, p.Board, p.Label)
		}
		if !strings.Contains(p.Sub, "Maple practice questions based on") || !strings.Contains(p.Sub, "Not a UNEB paper") {
			t.Errorf("%s does not say whose paper it is based on: %q", name, p.Sub)
		}
		if p.Source == "" || p.PermittedUse != "maple_original" {
			t.Errorf("%s does not record where it came from: %q %q", name, p.Source, p.PermittedUse)
		}
		if p.Minutes <= 0 || p.Year < 2020 || p.Exam == "" || p.SubjectName == "" || p.SubjectShort == "" || p.Paper == "" {
			t.Errorf("%s is missing its facts: %+v", name, p)
		}
		checkQuestions(t, name, p.Questions)
	}
}

func checkQuestions(t *testing.T, paper string, questions []ContentQuestion) {
	t.Helper()
	if len(questions) < 6 {
		t.Errorf("%s has only %d questions", paper, len(questions))
	}
	if !slices.ContainsFunc(questions, func(q ContentQuestion) bool { return q.Kind == "" }) {
		t.Errorf("%s has nothing Maple can mark", paper)
	}
	for i, q := range questions {
		where := paper + " question " + q.Text
		if q.N != i+1 {
			t.Errorf("%s is numbered %d, not %d", where, q.N, i+1)
		}
		if q.Kind == kindWritten {
			checkGuide(t, where, q)
		} else {
			checkOptions(t, where, q)
		}
		if q.Domain != "knowledge" && q.Domain != "skills" {
			t.Errorf("%s has no learning domain: %q", where, q.Domain)
		}
		if q.Summary == "" || len(q.Steps) == 0 || q.Scheme.Award == "" || q.Scheme.Answer == "" || q.Topic.Title == "" || q.Topic.Meta == "" {
			t.Errorf("%s lacks its solution, scheme or topic", where)
		}
		for _, text := range append([]string{q.Text, q.Summary, q.Scheme.Answer}, q.Options...) {
			if phoneNumber.MatchString(text) {
				t.Errorf("%s carries a phone number: %q", where, text)
			}
		}
	}
}

func checkOptions(t *testing.T, where string, q ContentQuestion) {
	t.Helper()
	if len(q.Options) != 4 || q.Answer < 0 || q.Answer >= len(q.Options) {
		t.Errorf("%s needs four options and an answer among them: %v %d", where, q.Options, q.Answer)
	}
	distinct := map[string]bool{}
	for _, o := range q.Options {
		distinct[o] = true
	}
	if len(distinct) != len(q.Options) {
		t.Errorf("%s repeats an option: %v", where, q.Options)
	}
	if q.Marks > 1 || len(q.Guide) > 0 || q.Kind != "" {
		t.Errorf("%s is multiple choice with a guide or more than its one mark: %q %d %v", where, q.Kind, q.Marks, q.Guide)
	}
}

// checkGuide holds a written question to a guide that shares out all its marks.
func checkGuide(t *testing.T, where string, q ContentQuestion) {
	t.Helper()
	total := 0
	for _, line := range q.Guide {
		if line.Says == "" || line.Marks < 1 {
			t.Errorf("%s has a guide line with no words or no marks: %+v", where, line)
		}
		total += line.Marks
	}
	if len(q.Guide) == 0 || len(q.Guide) > 20 || total != q.Marks {
		t.Errorf("%s has a guide of %d lines worth %d marks, not %d", where, len(q.Guide), total, q.Marks)
	}
	if len(q.Options) > 0 || q.Answer != 0 {
		t.Errorf("%s is written and still offers options: %v", where, q.Options)
	}
}

// A question's syllabus topic is one a syllabus Maple holds has in that class, by its own name. A question the syllabus
// has no topic for says so by naming none; these are the only ones.
func TestEachQuestionsTopicIsOneTheSyllabusHas(t *testing.T) {
	const notInTheSyllabus = 1 // where an X-ray tube's energy goes
	papers, err := Content()
	if err != nil {
		t.Fatal(err)
	}
	held := map[string]map[string]bool{}
	untied := 0
	for _, p := range papers {
		for _, q := range p.Questions {
			if q.CurriculumTopic == nil {
				untied++
				continue
			}
			file := "data/ug-lower-secondary/" + strings.ToLower(q.CurriculumTopic.Class) + "/" + p.Subject + ".yaml"
			if held[file] == nil {
				f, err := syllabus.Load(file)
				if err != nil {
					t.Fatalf("%s question %d: %v", p.Board, q.N, err)
				}
				held[file] = map[string]bool{}
				for _, topic := range f.Topics {
					held[file][topic.Name] = true
				}
			}
			if !held[file][q.CurriculumTopic.Name] {
				t.Errorf("%s question %d names %q, which %s does not have", p.Board, q.N, q.CurriculumTopic.Name, file)
			}
		}
	}
	if untied != notInTheSyllabus {
		t.Errorf("%d questions name no syllabus topic, not %d", untied, notInTheSyllabus)
	}
}
