package main

import (
	"math"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

var samplePractice = []practiceTarget{
	{Name: "Mathematics", Level: "S3", Topic: "Quadratic equations", Activities: 42, Exercises: 18},
	{Name: "Biology", Level: "S3", Topic: "Cell division", Activities: 36, Exercises: 20},
	{Name: "English", Level: "S3", Topic: "Argument and persuasion", Activities: 28, Exercises: 14},
	{Name: "Geography", Level: "S3", Topic: "Weather and climate", Activities: 30, Exercises: 16},
}

// The cards' counts are of real records, so the bank must hold that many different activities and exercises.
func TestTheSamplePracticeHasEnoughDifferentWorkForEachSubject(t *testing.T) {
	for _, target := range samplePractice {
		work, err := practiceFor(target)
		if err != nil {
			t.Fatalf("%s: %v", target.Name, err)
		}
		if len(work.activities) < target.Activities || len(work.exercises) != target.Exercises {
			t.Errorf("%s: %d activities and %d exercises", target.Name, len(work.activities), len(work.exercises))
		}
		titles := map[string]bool{}
		for _, a := range work.activities {
			if strings.Contains(a.title+a.scenario, "%") || len(a.tasks) == 0 || a.assesses == "" || titles[a.title] {
				t.Errorf("%s: the activity %q", target.Name, a.title)
			}
			titles[a.title] = true
		}
		sets := map[string]bool{}
		for _, e := range work.exercises {
			key := ""
			for _, q := range e.questions {
				key += q.prompt + "|"
				if strings.Contains(q.prompt, "%") || q.explanation == "" {
					t.Errorf("%s: the question %q", e.title, q.prompt)
				}
				if q.kind == "multiple_choice" && (len(q.options) != 4 || q.answer < 0 || q.answer > 3) {
					t.Errorf("%s: the options of %q", e.title, q.prompt)
				}
			}
			if len(e.questions) != questionsPerExercise || sets[key] {
				t.Errorf("%s repeats another exercise or is short: %s", e.title, key)
			}
			sets[key] = true
		}
	}
}

// English and Geography are on topics of the sample's own, so what their questions test has to be written here: without
// it nobody can confirm which outcome an exercise teaches.
func TestTheSamplesOwnTopicsSayWhatTheirQuestionsTeach(t *testing.T) {
	for name, want := range map[string]int{"English": 5, "Geography": 5} {
		outcomes := practiceBanks[name].outcomes
		if len(outcomes) != want {
			t.Errorf("%s has %d outcomes, want %d", name, len(outcomes), want)
		}
		listed := map[string]bool{}
		for _, o := range outcomes {
			if listed[o] || !strings.HasSuffix(o, ".") || strings.Contains(o, "NCDC") {
				t.Errorf("%s: the outcome %q", name, o)
			}
			listed[o] = true
		}
		for _, idea := range practiceBanks[name].ideas {
			if !listed[idea.assesses] {
				t.Errorf("%s: %q is marked on an outcome the topic doesn't list: %q", name, idea.title, idea.assesses)
			}
		}
	}
	for _, name := range []string{"Mathematics", "Biology"} {
		if n := len(practiceBanks[name].outcomes); n != 0 {
			t.Errorf("%s follows a syllabus, and is given %d outcomes of the sample's", name, n)
		}
	}
}

func TestAPracticeSubjectWithNothingWrittenIsRefused(t *testing.T) {
	if _, err := practiceFor(practiceTarget{Name: "Astronomy", Level: "S3", Topic: "Stars", Activities: 1, Exercises: 1}); err == nil {
		t.Error("accepted a subject the bank doesn't have")
	}
	if _, err := practiceFor(practiceTarget{Name: "Biology", Level: "S3", Topic: "Cell division", Activities: 500, Exercises: 1}); err == nil {
		t.Error("accepted more activities than are written")
	}
}

// The answers are worked out by the seeder, so they are checked here the other way round: by putting them back in.
func TestTheQuadraticAnswersAreRight(t *testing.T) {
	expression := regexp.MustCompile(`x²(?: ([+−]) (\d*)x)?(?: ([+−]) (\d+))?`)
	read := func(prompt string) (b, c float64) {
		m := expression.FindStringSubmatch(prompt)
		value := func(sign, digits string) float64 {
			if sign == "" {
				return 0
			}
			n := 1.0
			if digits != "" {
				n, _ = strconv.ParseFloat(digits, 64)
			}
			if sign == "−" {
				return -n
			}
			return n
		}
		return value(m[1], m[2]), value(m[3], m[4])
	}
	for set := range 18 {
		q := quadraticQuestions(set)
		b, c := read(q[0].prompt)
		if x := q[0].number; x <= 0 || x*x+b*x+c != 0 {
			t.Errorf("set %d: %v doesn't solve %q", set, x, q[0].prompt)
		}
		if b, c = read(q[2].prompt); q[2].number != b*b-4*c {
			t.Errorf("set %d: %q is not %v", set, q[2].prompt, q[2].number)
		}
		b, c = read(q[4].prompt)
		least := func(x float64) float64 { return x*x + b*x + c }
		if x := q[4].number; least(x) >= least(x-0.5) || least(x) >= least(x+0.5) {
			t.Errorf("set %d: %q is not least at %v", set, q[4].prompt, x)
		}
		b, c = read(q[1].prompt)
		right := 0
		for i, option := range q[1].options {
			m := regexp.MustCompile(`\(x ([+−]) (\d+)\)\(x ([+−]) (\d+)\)`).FindStringSubmatch(option)
			first, _ := strconv.Atoi(m[2])
			second, _ := strconv.Atoi(m[4])
			if m[1] == "−" {
				first = -first
			}
			if m[3] == "−" {
				second = -second
			}
			if float64(first+second) == b && float64(first*second) == c {
				right++
				if i != q[1].answer {
					t.Errorf("set %d: %q is right but option %d is marked", set, option, q[1].answer)
				}
			}
		}
		if right != 1 {
			t.Errorf("set %d: %d right options for %q", set, right, q[1].prompt)
		}
		if math.Sqrt(q[3].number) != math.Trunc(math.Sqrt(q[3].number)) {
			t.Errorf("set %d: the largest area %v isn't a square", set, q[3].number)
		}
	}
}
