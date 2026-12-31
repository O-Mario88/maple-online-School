package activities

// Exercises (docs/curriculum-cbc.md phase 5d, specification §26): short sets of questions on one topic and one
// learning outcome that a learner practises as often as they like. Maple marks the questions with one right answer;
// the learner compares a written answer with the model answer and says how close they came. Practice is never
// competency evidence.

import (
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

const (
	maxExerciseQuestions = 20
	maxOptions           = 6
	maxPairs             = 8
	maxAccepted          = 10
	maxQuestionMarks     = 10
	maxChoiceLength      = 200
	maxWrittenAnswer     = 4000
	// secureFrom and developingFrom are the percentages from which an attempt shows the outcome secure or developing.
	secureFrom     = studyrecs.SecureFrom
	developingFrom = studyrecs.DevelopingFrom
)

// Difficulties are an exercise's levels, easiest first.
var Difficulties = []string{"foundation", "standard", "advanced"}

// Question types Maple marks, and the written ones the learner checks against a model answer. Diagram
// interpretation waits for uploads.
var (
	autoMarkedTypes = []string{"multiple_choice", "short_answer", "calculation", "matching"}
	writtenTypes    = []string{"structured", "written_explanation", "problem_solving", "data_interpretation", "practical_observation"}
)

// Self-checks: how close a learner's written answer came to the model answer, and the share of its marks each earns.
const (
	CheckGotIt  = "got_it"
	CheckPartly = "partly"
	CheckNotYet = "not_yet"
)

// Pair is one line of a matching question.
type Pair struct {
	Left  string `json:"left"`
	Right string `json:"right"`
}

// QuestionInput is a question as a teacher writes it.
type QuestionInput struct {
	Type string `json:"type"`
	// Style is StyleFoundation or StyleApplied; an applied question works from the real-life situation in Stimulus.
	Style       string   `json:"style"`
	Prompt      string   `json:"prompt"`
	Stimulus    string   `json:"stimulus"`
	Options     []string `json:"options"`
	Answer      *int     `json:"answer"`
	Pairs       []Pair   `json:"pairs"`
	Accepted    []string `json:"accepted"`
	Number      *float64 `json:"number"`
	Tolerance   float64  `json:"tolerance"`
	Unit        string   `json:"unit"`
	ModelAnswer string   `json:"model_answer"`
	Explanation string   `json:"explanation"`
	Marks       int      `json:"marks"`
	// OutcomeID is the outcome the question practises where it isn't the exercise's own.
	OutcomeID *int64 `json:"outcome_id"`
}

// ExerciseInput is an exercise as a teacher writes it. SchoolID chooses the school for a teacher at more than one.
type ExerciseInput struct {
	Title        string `json:"title"`
	Instructions string `json:"instructions"`
	ClassLevelID int64  `json:"class_level_id"`
	SubjectID    int64  `json:"subject_id"`
	TopicID      int64  `json:"topic_id"`
	OutcomeID    *int64 `json:"outcome_id"`
	Difficulty   string `json:"difficulty"`
	SchoolID     *int64 `json:"school_id"`
	// LessonID is the lesson the exercise follows; without one it is at the end of its topic.
	LessonID  *int64          `json:"lesson_id"`
	Questions []QuestionInput `json:"questions"`
	Publish   bool            `json:"publish"`
}

// ExerciseQuestion is a stored question with its answer key.
type ExerciseQuestion struct {
	ID int64 `json:"id"`
	QuestionInput
}

// Answer is a learner's answer to one question: the option chosen, the text written, the number worked out, or the
// right-hand item chosen for each left-hand item of a matching question, in order.
type Answer struct {
	Choice  *int     `json:"choice,omitempty"`
	Text    string   `json:"text,omitempty"`
	Number  *float64 `json:"number,omitempty"`
	Matches []string `json:"matches,omitempty"`
}

// Result is how a question was marked. Correct is null for a written question, which the learner checks.
type Result struct {
	Question int64 `json:"question"`
	Correct  *bool `json:"correct"`
	Marks    int   `json:"marks"`
	Max      int   `json:"max"`
}

func isWritten(kind string) bool { return slices.Contains(writtenTypes, kind) }

func tooLong(s string, n int) bool { return utf8.RuneCountInString(s) > n }

// CheckExercise cleans an exercise and refuses one Maple could not mark. Every question must be whole; to publish,
// the exercise also needs its outcome and at least one question.
func CheckExercise(in ExerciseInput) (ExerciseInput, error) {
	in.Title, in.Instructions = strings.TrimSpace(in.Title), strings.TrimSpace(in.Instructions)
	switch {
	case in.Title == "" || tooLong(in.Title, 200):
		return in, bad("Give the exercise a title of up to 200 characters.")
	case tooLong(in.Instructions, 2000):
		return in, bad("Keep the instructions to 2000 characters.")
	case in.ClassLevelID <= 0 || in.SubjectID <= 0:
		return in, bad("Choose the class and subject the exercise is for.")
	case in.TopicID <= 0:
		return in, bad("Choose the topic the exercise practises.")
	case !slices.Contains(Difficulties, in.Difficulty):
		return in, bad("Choose foundation, standard or advanced.")
	case len(in.Questions) > maxExerciseQuestions:
		return in, bad("An exercise has at most %d questions.", maxExerciseQuestions)
	case in.Publish && in.OutcomeID == nil:
		return in, bad("Choose the learning outcome the exercise practises before you publish it.")
	case in.Publish && len(in.Questions) == 0:
		return in, bad("Add a question before you publish the exercise.")
	}
	questions := make([]QuestionInput, 0, len(in.Questions))
	for i, q := range in.Questions {
		clean, err := checkQuestion(q)
		if err != nil {
			return in, bad("Question %d: %s", i+1, err.Error())
		}
		questions = append(questions, clean)
	}
	in.Questions = questions
	return in, nil
}

// The two styles of question, kept side by side: foundation questions practise knowledge and skills; applied ones are
// Maple's competency-based questions, set in a real-life situation the learner calculates, interprets and applies in.
const (
	StyleFoundation = "foundation"
	StyleApplied    = "applied"
)

// checkQuestion cleans one question and keeps only what its type uses.
func checkQuestion(q QuestionInput) (QuestionInput, error) {
	if q.Style == "" {
		q.Style = StyleFoundation
	}
	q.Prompt, q.Stimulus, q.Unit = strings.TrimSpace(q.Prompt), strings.TrimSpace(q.Stimulus), strings.TrimSpace(q.Unit)
	q.ModelAnswer, q.Explanation = strings.TrimSpace(q.ModelAnswer), strings.TrimSpace(q.Explanation)
	if q.Marks == 0 {
		q.Marks = 1
	}
	switch {
	case !slices.Contains(autoMarkedTypes, q.Type) && !isWritten(q.Type):
		return q, bad("choose one of the question types.")
	case q.Prompt == "" || tooLong(q.Prompt, 2000):
		return q, bad("write the question, in up to 2000 characters.")
	case q.Style != StyleFoundation && q.Style != StyleApplied:
		return q, bad("choose a foundation or an applied question.")
	case tooLong(q.Stimulus, 4000):
		return q, bad("keep the data or passage to 4000 characters.")
	case q.Style == StyleApplied && q.Stimulus == "":
		return q, bad("describe the real-life situation an applied question works from.")
	case q.Marks < 1 || q.Marks > maxQuestionMarks:
		return q, bad("give it between 1 and %d marks.", maxQuestionMarks)
	case tooLong(q.ModelAnswer, 2000) || tooLong(q.Explanation, 2000):
		return q, bad("keep the model answer and the explanation to 2000 characters each.")
	}
	kept := QuestionInput{Type: q.Type, Style: q.Style, Prompt: q.Prompt, Stimulus: q.Stimulus, ModelAnswer: q.ModelAnswer, Explanation: q.Explanation,
		Marks: q.Marks, OutcomeID: q.OutcomeID, Options: []string{}, Pairs: []Pair{}, Accepted: []string{}}
	switch q.Type {
	case "multiple_choice":
		return keepChoice(kept, q)
	case "short_answer":
		return keepShortAnswer(kept, q)
	case "calculation":
		return keepCalculation(kept, q)
	case "matching":
		return keepMatching(kept, q)
	}
	if q.ModelAnswer == "" {
		return q, bad("write the model answer learners compare theirs with.")
	}
	if q.Type == "data_interpretation" && q.Stimulus == "" {
		return q, bad("add the data learners interpret.")
	}
	return kept, nil
}

// cleanList trims each item and refuses blanks, long items and repeats.
func cleanList(items []string, what string) ([]string, error) {
	out := make([]string, 0, len(items))
	for _, item := range items {
		item = strings.TrimSpace(item)
		switch {
		case item == "" || tooLong(item, maxChoiceLength):
			return nil, bad("fill in every %s, in up to %d characters.", what, maxChoiceLength)
		case slices.Contains(out, item):
			return nil, bad("make each %s different.", what)
		}
		out = append(out, item)
	}
	return out, nil
}

func keepChoice(kept, q QuestionInput) (QuestionInput, error) {
	if len(q.Options) < 2 || len(q.Options) > maxOptions {
		return q, bad("give between 2 and %d options.", maxOptions)
	}
	options, err := cleanList(q.Options, "option")
	if err != nil {
		return q, err
	}
	if q.Answer == nil || *q.Answer < 0 || *q.Answer >= len(options) {
		return q, bad("choose which option is right.")
	}
	kept.Options, kept.Answer = options, q.Answer
	return kept, nil
}

func keepShortAnswer(kept, q QuestionInput) (QuestionInput, error) {
	accepted, err := cleanList(q.Accepted, "accepted answer")
	if err != nil {
		return q, err
	}
	if len(accepted) == 0 || len(accepted) > maxAccepted {
		return q, bad("give between 1 and %d answers it accepts.", maxAccepted)
	}
	kept.Accepted = accepted
	return kept, nil
}

func keepCalculation(kept, q QuestionInput) (QuestionInput, error) {
	switch {
	case q.Number == nil || math.IsNaN(*q.Number) || math.IsInf(*q.Number, 0):
		return q, bad("give the answer as a number.")
	case q.Tolerance < 0 || math.IsNaN(q.Tolerance) || math.IsInf(q.Tolerance, 0):
		return q, bad("give how far from the answer still counts, as zero or more.")
	case tooLong(q.Unit, 20):
		return q, bad("keep the unit to 20 characters.")
	}
	kept.Number, kept.Tolerance, kept.Unit = q.Number, q.Tolerance, q.Unit
	return kept, nil
}

func keepMatching(kept, q QuestionInput) (QuestionInput, error) {
	if len(q.Pairs) < 2 || len(q.Pairs) > maxPairs {
		return q, bad("give between 2 and %d pairs to match.", maxPairs)
	}
	lefts, rights := make([]string, len(q.Pairs)), make([]string, len(q.Pairs))
	for i, p := range q.Pairs {
		lefts[i], rights[i] = p.Left, p.Right
	}
	lefts, err := cleanList(lefts, "item on the left")
	if err != nil {
		return q, err
	}
	if rights, err = cleanList(rights, "item on the right"); err != nil {
		return q, err
	}
	kept.Pairs = make([]Pair, len(lefts))
	for i := range lefts {
		kept.Pairs[i] = Pair{Left: lefts[i], Right: rights[i]}
	}
	return kept, nil
}

// Rights are a matching question's right-hand items in alphabetical order, so their order gives nothing away.
func Rights(pairs []Pair) []string {
	out := make([]string, len(pairs))
	for i, p := range pairs {
		out[i] = p.Right
	}
	slices.Sort(out)
	return out
}

// grouped is a number whose thousands are set apart with commas or spaces: 8,000 or 1 250 000.5.
var grouped = regexp.MustCompile(`\b[0-9]{1,3}([, ][0-9]{3})+\b`)

// normalise is how a short answer is compared: case, outer spaces, repeated spaces, a final full stop and the commas or
// spaces between a number's thousands don't count.
func normalise(s string) string {
	s = strings.Join(strings.Fields(strings.ToLower(s)), " ")
	s = grouped.ReplaceAllStringFunc(s, func(n string) string { return strings.NewReplacer(",", "", " ", "").Replace(n) })
	return strings.TrimSpace(strings.TrimSuffix(s, "."))
}

func key(id int64) string { return strconv.FormatInt(id, 10) }

// MarkExercise marks a learner's answers to every question, in the questions' order. It refuses an attempt that
// leaves a question unanswered.
func MarkExercise(qs []ExerciseQuestion, answers map[string]Answer) ([]Result, error) {
	results := make([]Result, 0, len(qs))
	for i, q := range qs {
		a, given := answers[key(q.ID)]
		if !given || !answered(q, a) {
			return nil, bad("Answer question %d before you check your work.", i+1)
		}
		r := Result{Question: q.ID, Max: q.Marks}
		if !isWritten(q.Type) {
			right := isRight(q, a)
			r.Correct = &right
			if right {
				r.Marks = q.Marks
			}
		}
		results = append(results, r)
	}
	return results, nil
}

// answered says whether a is a whole answer to q.
func answered(q ExerciseQuestion, a Answer) bool {
	switch q.Type {
	case "multiple_choice":
		return a.Choice != nil && *a.Choice >= 0 && *a.Choice < len(q.Options)
	case "calculation":
		return a.Number != nil && !math.IsNaN(*a.Number) && !math.IsInf(*a.Number, 0)
	case "matching":
		rights := Rights(q.Pairs)
		return len(a.Matches) == len(q.Pairs) && !slices.ContainsFunc(a.Matches, func(m string) bool { return !slices.Contains(rights, m) })
	}
	text := strings.TrimSpace(a.Text)
	return text != "" && !tooLong(text, maxWrittenAnswer)
}

func isRight(q ExerciseQuestion, a Answer) bool {
	switch q.Type {
	case "multiple_choice":
		return q.Answer != nil && *a.Choice == *q.Answer
	case "short_answer":
		return slices.ContainsFunc(q.Accepted, func(s string) bool { return normalise(s) == normalise(a.Text) })
	case "calculation":
		return q.Number != nil && math.Abs(*a.Number-*q.Number) <= q.Tolerance+1e-9
	case "matching":
		for i, p := range q.Pairs {
			if a.Matches[i] != p.Right {
				return false
			}
		}
		return true
	}
	return false
}

// checkMarks is the marks a self-check earns on a written question worth marks.
func checkMarks(check string, marks int) int {
	switch check {
	case CheckGotIt:
		return marks
	case CheckPartly:
		return marks / 2
	}
	return 0
}

// ExerciseScore is an attempt's marks once the learner's self-checks are counted, and whether every written
// question has one.
func ExerciseScore(qs []ExerciseQuestion, results []Result, checks map[string]string) (int, bool) {
	score, checked := 0, true
	for i, q := range qs {
		if !isWritten(q.Type) {
			if i < len(results) {
				score += results[i].Marks
			}
			continue
		}
		check, ok := checks[key(q.ID)]
		if !ok {
			checked = false
			continue
		}
		score += checkMarks(check, q.Marks)
	}
	return score, checked
}

// Percent is a score as a whole percentage of its marks.
func Percent(score, maxScore int) int {
	if maxScore <= 0 {
		return 0
	}
	return int(math.Round(float64(score) * 100 / float64(maxScore)))
}

// ExerciseStatus is what an attempt says about the outcome: check (the learner still has written answers to
// check), secure, developing, or gap.
func ExerciseStatus(score, maxScore int, checked bool) string {
	pct := Percent(score, maxScore)
	switch {
	case !checked:
		return "check"
	case pct >= secureFrom:
		return "secure"
	case pct >= developingFrom:
		return "developing"
	}
	return "gap"
}

// CheckSelfChecks refuses a self-check on a question Maple marks, on a question not in the exercise, or with an
// unknown word.
func CheckSelfChecks(qs []ExerciseQuestion, checks map[string]string) error {
	if len(checks) == 0 {
		return bad("Say how close each written answer came to the model answer.")
	}
	for id, check := range checks {
		i := slices.IndexFunc(qs, func(q ExerciseQuestion) bool { return key(q.ID) == id })
		switch {
		case i < 0:
			return bad("That question isn't in the exercise.")
		case !isWritten(qs[i].Type):
			return bad("Maple marks question %d, so it has no self-check.", i+1)
		case check != CheckGotIt && check != CheckPartly && check != CheckNotYet:
			return bad("Say got it, partly or not yet.")
		}
	}
	return nil
}
