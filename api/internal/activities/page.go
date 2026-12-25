package activities

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

// The learner's activity page (Edwin's design of 24 December 2026) draws an activity's situation as a table, takes
// the first answer in four steps and asks the second part as questions of its own. This file holds what the page
// needs of an activity beyond its text (the table, the questions) and of a learner's work beyond its text (the
// steps, the answer to each question), with the rules that clean them and write them out in words: the teacher's
// marking page, the kept hand-ins and the events go on reading the work as text.

const (
	maxSituationColumns = 6
	maxSituationRows    = 12
	maxLabel            = 120
	maxCellText         = 60
	maxCurrency         = 8
	maxPicture          = 300
	maxQuestions        = 8
	maxQuestionFields   = 6
	maxPartOptions      = 6
	maxFigure           = 40
	maxLearningGoals    = 6
	maxLearningGoal     = 120

	// The longest each box of step-by-step work may be. The app holds the same limits (testdata/work_keys.json). The
	// plan's keep the plan written out in words under maxPlan, and Understand's under the same for its two boxes.
	maxUnderstand = 1500
	maxPlanText   = 1000
	maxPlanStep   = 150
	maxPlanSteps  = 10
	maxStepText   = 2000
	maxChangeText = 500
	maxChanges    = 10
	maxReflect    = 600

	// picturePrefix is where the site's own pictures are served from; an activity shows no picture from elsewhere.
	picturePrefix = "/api/v1/site/assets/"
)

// Cell is one cell of the situation's table: money, or a few words.
type Cell struct {
	Amount   *int64 `json:"amount,omitempty"`
	Currency string `json:"currency,omitempty"`
	Text     string `json:"text,omitempty"`
}

// SituationColumn is a thing the table compares, with its picture ("" for none).
type SituationColumn struct {
	Label   string `json:"label"`
	Picture string `json:"picture"`
}

// SituationRow is one fact about each column. Short names the row where the table is drawn narrow.
type SituationRow struct {
	Label string `json:"label"`
	Short string `json:"short"`
	Cells []Cell `json:"cells"`
}

// Situation is the activity's situation as a table: Title heads the rows' names.
type Situation struct {
	Title   string            `json:"title"`
	Columns []SituationColumn `json:"columns"`
	Rows    []SituationRow    `json:"rows"`
}

// checkPicture accepts one of the site's own pictures, or none.
func checkPicture(path string) (string, error) {
	path = strings.TrimSpace(path)
	switch {
	case path == "":
		return "", nil
	case len(path) > maxPicture || !strings.HasPrefix(path, picturePrefix) || strings.Contains(path, "..") || strings.ContainsAny(path, "?#\\ "):
		return "", bad("A picture is one of Maple's own, served from %s.", picturePrefix)
	}
	return path, nil
}

// checkLearningGoals keeps the lines of the page's "What you'll learn" card that say something.
func checkLearningGoals(lines []string) ([]string, error) {
	lines = nonBlank(lines)
	if len(lines) > maxLearningGoals {
		return nil, bad("Say what the learner will learn in %d lines or fewer.", maxLearningGoals)
	}
	for _, line := range lines {
		if len([]rune(line)) > maxLearningGoal {
			return nil, bad("Keep each line of what the learner will learn under %d characters.", maxLearningGoal)
		}
	}
	return lines, nil
}

func checkCell(c Cell) (Cell, error) {
	c.Text, c.Currency = strings.TrimSpace(c.Text), strings.TrimSpace(c.Currency)
	switch {
	case c.Amount != nil && c.Text != "":
		return c, bad("A cell of the table is an amount of money or a few words, not both.")
	case c.Amount != nil:
		if *c.Amount < 0 || c.Currency == "" || len(c.Currency) > maxCurrency {
			return c, bad("An amount in the table is zero or more and names its currency.")
		}
		return Cell{Amount: c.Amount, Currency: c.Currency}, nil
	case c.Text == "" || len(c.Text) > maxCellText:
		return c, bad("Fill in every cell of the table, in under %d characters.", maxCellText)
	}
	return Cell{Text: c.Text}, nil
}

// checkSituation cleans the situation's table; an activity without one sends none.
func checkSituation(s *Situation) (*Situation, error) {
	if s == nil {
		return nil, nil
	}
	out := Situation{Title: strings.TrimSpace(s.Title), Columns: make([]SituationColumn, 0, len(s.Columns)), Rows: make([]SituationRow, 0, len(s.Rows))}
	switch {
	case len(out.Title) > maxLabel:
		return nil, bad("Keep the table's heading under %d characters.", maxLabel)
	case len(s.Columns) < 1 || len(s.Columns) > maxSituationColumns:
		return nil, bad("The situation's table has 1 to %d columns.", maxSituationColumns)
	case len(s.Rows) < 1 || len(s.Rows) > maxSituationRows:
		return nil, bad("The situation's table has 1 to %d rows.", maxSituationRows)
	}
	for _, c := range s.Columns {
		label := strings.TrimSpace(c.Label)
		if label == "" || len(label) > maxLabel {
			return nil, bad("Name each column of the table in under %d characters.", maxLabel)
		}
		picture, err := checkPicture(c.Picture)
		if err != nil {
			return nil, err
		}
		out.Columns = append(out.Columns, SituationColumn{Label: label, Picture: picture})
	}
	for _, r := range s.Rows {
		row := SituationRow{Label: strings.TrimSpace(r.Label), Short: strings.TrimSpace(r.Short), Cells: make([]Cell, 0, len(r.Cells))}
		if row.Short == "" {
			row.Short = row.Label
		}
		switch {
		case row.Label == "" || len(row.Label) > maxLabel || len(row.Short) > maxLabel:
			return nil, bad("Name each row of the table in under %d characters.", maxLabel)
		case len(r.Cells) != len(out.Columns):
			return nil, bad("Give %q a cell for each column of the table.", row.Label)
		}
		for _, c := range r.Cells {
			cell, err := checkCell(c)
			if err != nil {
				return nil, err
			}
			row.Cells = append(row.Cells, cell)
		}
		out.Rows = append(out.Rows, row)
	}
	return &out, nil
}

// The kinds of question a second part asks: words, figures to fill in, or one choice with the reason for it.
const (
	QuestionText    = "text"
	QuestionFigures = "figures"
	QuestionChoice  = "choice"
)

// PartField is one figure a question asks for.
type PartField struct {
	Key   string `json:"key"`
	Label string `json:"label"`
}

// PartQuestion is one question of an activity's second part.
type PartQuestion struct {
	Kind        string      `json:"kind"`
	Prompt      string      `json:"prompt"`
	Placeholder string      `json:"placeholder"`
	Fields      []PartField `json:"fields"`
	Options     []string    `json:"options"`
}

// Change is the one figure of the situation that the second part changes.
type Change struct {
	Label    string `json:"label"`
	Currency string `json:"currency"`
	From     int64  `json:"from"`
	To       int64  `json:"to"`
	Picture  string `json:"picture"`
	// Per is what the figure is for ("per bag"), "" for the whole.
	Per string `json:"per"`
}

// challenges are the kinds of second part a teacher sets.
var challenges = []string{"condition", "constraint", "resource", "alternative", "error", "defend", "assumption", "compare", "context", "design"}

// SecondPartDetail is a second part as the activity page draws it: what changed and the questions it asks.
type SecondPartDetail struct {
	Title     string `json:"title"`
	Intro     string `json:"intro"`
	Heading   string `json:"heading"`
	TableNote string `json:"table_note"`
	// Challenge is the kind of thinking it asks for, Minutes how long it should take (null for unsaid), ShowPercent
	// whether the page works out the change as a percentage for the learner, and SquadBefore whether their squad may
	// talk it over once the first answer is in.
	Challenge   string         `json:"challenge"`
	Minutes     *int32         `json:"minutes"`
	ShowPercent bool           `json:"show_percent"`
	SquadBefore bool           `json:"squad_before"`
	Change      *Change        `json:"change"`
	Questions   []PartQuestion `json:"questions"`
}

func checkPartQuestion(q PartQuestion) (PartQuestion, error) {
	out := PartQuestion{Kind: q.Kind, Prompt: strings.TrimSpace(q.Prompt), Placeholder: strings.TrimSpace(q.Placeholder), Fields: []PartField{}, Options: []string{}}
	if out.Prompt == "" || len(out.Prompt) > maxTask || len(out.Placeholder) > maxLabel {
		return out, bad("Write each question of the second part in under %d characters.", maxTask)
	}
	switch q.Kind {
	case QuestionText:
	case QuestionFigures:
		if len(q.Fields) < 1 || len(q.Fields) > maxQuestionFields {
			return out, bad("A question that asks for figures names 1 to %d of them.", maxQuestionFields)
		}
		for _, f := range q.Fields {
			field := PartField{Key: strings.TrimSpace(f.Key), Label: strings.TrimSpace(f.Label)}
			if field.Key == "" || len(field.Key) > maxFigure || field.Label == "" || len(field.Label) > maxLabel ||
				slices.ContainsFunc(out.Fields, func(o PartField) bool { return o.Key == field.Key }) {
				return out, bad("Give each figure of a question its own key and a name.")
			}
			out.Fields = append(out.Fields, field)
		}
	case QuestionChoice:
		out.Options = uniqueStrings(nonBlank(q.Options))
		if len(out.Options) < 2 || len(out.Options) > maxPartOptions || slices.ContainsFunc(out.Options, func(o string) bool { return len(o) > maxCellText }) {
			return out, bad("A question with a choice offers 2 to %d short answers.", maxPartOptions)
		}
	default:
		return out, bad("A question of the second part asks for words, figures or a choice.")
	}
	return out, nil
}

// checkDetail cleans a second part's questions and the condition that changed; a second part with only its prompt
// sends none.
func checkDetail(d *SecondPartDetail) (*SecondPartDetail, error) {
	if d == nil {
		return nil, nil
	}
	out := SecondPartDetail{Title: strings.TrimSpace(d.Title), Intro: strings.TrimSpace(d.Intro), Heading: strings.TrimSpace(d.Heading),
		TableNote: strings.TrimSpace(d.TableNote), Challenge: d.Challenge, Minutes: d.Minutes, ShowPercent: d.ShowPercent,
		SquadBefore: d.SquadBefore, Questions: make([]PartQuestion, 0, len(d.Questions))}
	switch {
	case len(out.Title) > maxLabel || len(out.Heading) > maxLabel || len(out.TableNote) > maxLabel || len(out.Intro) > maxTask:
		return nil, bad("Keep the second part's headings under %d characters and its introduction under %d.", maxLabel, maxTask)
	case d.Challenge != "" && !slices.Contains(challenges, d.Challenge):
		return nil, bad("Choose the kind of challenge the second part sets.")
	case d.Minutes != nil && (*d.Minutes < 1 || *d.Minutes > maxMinutes):
		return nil, bad("Give the second part a time in minutes.")
	case len(d.Questions) < 1 || len(d.Questions) > maxQuestions:
		return nil, bad("A second part asks 1 to %d questions.", maxQuestions)
	}
	if d.Change != nil {
		c := Change{Label: strings.TrimSpace(d.Change.Label), Currency: strings.TrimSpace(d.Change.Currency), Per: strings.TrimSpace(d.Change.Per), From: d.Change.From, To: d.Change.To}
		if c.Label == "" || len(c.Label) > maxLabel || len(c.Per) > maxCellText || c.Currency == "" || len(c.Currency) > maxCurrency || c.From < 0 || c.To < 0 || c.From == c.To {
			return nil, bad("Name the figure that changes, its currency, and what it was and is now.")
		}
		var err error
		if c.Picture, err = checkPicture(d.Change.Picture); err != nil {
			return nil, err
		}
		out.Change = &c
	}
	for _, q := range d.Questions {
		question, err := checkPartQuestion(q)
		if err != nil {
			return nil, err
		}
		out.Questions = append(out.Questions, question)
	}
	return &out, nil
}

// PartAnswer is a learner's answer to one question of a second part.
type PartAnswer struct {
	Text    string            `json:"text"`
	Figures map[string]string `json:"figures"`
	Choice  string            `json:"choice"`
}

// checkAnswers cleans a learner's answers, one for each question in order: each keeps only what its question asks.
func checkAnswers(questions []PartQuestion, answers []PartAnswer) ([]PartAnswer, error) {
	if len(answers) != len(questions) {
		return nil, bad("Send an answer for each of the second part's %d questions.", len(questions))
	}
	out := make([]PartAnswer, 0, len(answers))
	for i, q := range questions {
		a := PartAnswer{Text: strings.TrimSpace(answers[i].Text), Figures: map[string]string{}}
		if len(a.Text) > maxStepText {
			return nil, bad("Keep your answer to question %d under %d characters.", i+1, maxStepText)
		}
		switch q.Kind {
		case QuestionFigures:
			a.Text = ""
			for key, value := range answers[i].Figures {
				value = strings.TrimSpace(value)
				if !slices.ContainsFunc(q.Fields, func(f PartField) bool { return f.Key == key }) || len(value) > maxFigure {
					return nil, bad("Question %d asks only for its own figures, each under %d characters.", i+1, maxFigure)
				}
				if value != "" {
					a.Figures[key] = value
				}
			}
		case QuestionChoice:
			a.Choice = strings.TrimSpace(answers[i].Choice)
			if a.Choice != "" && !slices.Contains(q.Options, a.Choice) {
				return nil, bad("Choose one of the answers question %d offers.", i+1)
			}
		}
		out = append(out, a)
	}
	return out, nil
}

// answersReady says which question the saved answers still leave open.
func answersReady(questions []PartQuestion, answers []PartAnswer) error {
	for i, q := range questions {
		var a PartAnswer
		if i < len(answers) {
			a = answers[i]
		}
		done := a.Text != ""
		switch q.Kind {
		case QuestionFigures:
			done = !slices.ContainsFunc(q.Fields, func(f PartField) bool { return a.Figures[f.Key] == "" })
		case QuestionChoice:
			done = a.Choice != "" && a.Text != ""
		}
		if !done {
			return bad("Answer question %d before you hand in the second part.", i+1)
		}
	}
	return nil
}

// secondText is the answers in words, as the teacher's marking page reads the second part.
func secondText(questions []PartQuestion, answers []PartAnswer) string {
	parts := make([]string, 0, len(questions))
	for i, q := range questions {
		var a PartAnswer
		if i < len(answers) {
			a = answers[i]
		}
		lines := []string{fmt.Sprintf("%d. %s", i+1, q.Prompt)}
		switch q.Kind {
		case QuestionFigures:
			for _, f := range q.Fields {
				lines = append(lines, f.Label+": "+a.Figures[f.Key])
			}
		case QuestionChoice:
			lines = append(lines, strings.Join(nonBlank([]string{a.Choice, a.Text}), ". "))
		default:
			lines = append(lines, a.Text)
		}
		parts = append(parts, strings.Join(lines, "\n"))
	}
	return strings.Join(parts, "\n\n")
}

// workLabel is one of the page's fixed choices: the key the app sends and the words the learner read.
type workLabel struct {
	Key   string `json:"key"`
	Label string `json:"label"`
}

// The page's fixed choices. The app holds the same lists; both are tested on testdata/work_keys.json.
var (
	workSteps      = []string{"understand", "plan", "solve", "reflect"}
	workStrategies = []workLabel{{"table", "Make a table"}, {"diagram", "Draw a diagram"}, {"parts", "Break it into parts"},
		{"backwards", "Work backwards"}, {"formula", "Use a formula"}, {"compare", "Compare alternatives"},
		{"simpler", "Try a simpler example"}, {"own", "My own strategy"}}
	workChecks = []workLabel{{"answered", "I have answered all required questions."}, {"reasoning", "I have explained my reasoning."},
		{"calculations", "I have checked my calculations."}, {"units", "I have included the appropriate units."},
		{"sense", "I have checked whether my answer makes sense."}}
	workReflect = []workLabel{{"sense", "Does your answer make sense?"}, {"assumptions", "What assumptions have you made?"},
		{"evidence", "What evidence supports your conclusion?"}, {"prediction", "Has your original prediction changed?"}}
)

func labelOf(list []workLabel, key string) (string, bool) {
	for _, l := range list {
		if l.Key == key {
			return l.Label, true
		}
	}
	return "", false
}

// WorkUnderstand is the Understand step: what the task asks and which information matters.
type WorkUnderstand struct {
	Task        string `json:"task"`
	Information string `json:"information"`
}

// WorkPlan is the Plan step: the strategies chosen, why, the steps and what the learner expects to find.
type WorkPlan struct {
	Strategies []string `json:"strategies"`
	Why        string   `json:"why"`
	Steps      []string `json:"steps"`
	Prediction string   `json:"prediction"`
}

// StrategyChange is a change of approach the learner recorded while solving. It is never marked down.
type StrategyChange struct {
	NotWorking string `json:"not_working"`
	Strategy   string `json:"strategy"`
	Why        string `json:"why"`
}

// WorkSolve is the Solve step: an answer to each task in order, the changes of approach and the checks ticked.
type WorkSolve struct {
	Answers []string         `json:"answers"`
	Changes []StrategyChange `json:"changes"`
	Checks  []string         `json:"checks"`
	// References are a book report's evidence from the book (reading.go).
	References []PageReference `json:"references,omitempty"`
}

// Work is a learner's first answer as the activity page takes it, step by step. Step is the one they are on.
type Work struct {
	Step       string            `json:"step"`
	Understand WorkUnderstand    `json:"understand"`
	Plan       WorkPlan          `json:"plan"`
	Solve      WorkSolve         `json:"solve"`
	Reflect    map[string]string `json:"reflect"`
}

// known cleans a list of the page's fixed choices: each once, each one the page offers.
func known(keys []string, list []workLabel, what string) ([]string, error) {
	out := uniqueStrings(keys)
	for _, key := range out {
		if _, ok := labelOf(list, key); !ok {
			return nil, bad("Choose %s the activity page offers.", what)
		}
	}
	return out, nil
}

// over says whether any of the texts is longer than a box of that kind may be.
func over(limit int, texts ...string) bool {
	return slices.ContainsFunc(texts, func(s string) bool { return len(s) > limit })
}

// checkWork cleans step-by-step work for an activity with this many tasks, which must have at least one. The answers
// are kept one for each task, an unanswered task as "".
func checkWork(w Work, tasks int) (Work, error) {
	out := Work{Step: w.Step, Reflect: map[string]string{},
		Understand: WorkUnderstand{Task: strings.TrimSpace(w.Understand.Task), Information: strings.TrimSpace(w.Understand.Information)},
		Plan:       WorkPlan{Why: strings.TrimSpace(w.Plan.Why), Steps: nonBlank(w.Plan.Steps), Prediction: strings.TrimSpace(w.Plan.Prediction)},
		Solve:      WorkSolve{Answers: make([]string, tasks), Changes: make([]StrategyChange, 0, len(w.Solve.Changes))}}
	if out.Step == "" {
		out.Step = workSteps[0]
	}
	var err error
	switch {
	case tasks < 1:
		// The steps end in an answer to each task, so an activity without tasks has nothing to hand in this way.
		return out, bad("This activity is not answered in steps.")
	case !slices.Contains(workSteps, out.Step):
		return out, bad("The steps are Understand, Plan, Solve and Reflect.")
	case len(w.Solve.Answers) > tasks:
		return out, bad("This activity has %d tasks, so it takes %d answers.", tasks, tasks)
	case len(out.Plan.Steps) > maxPlanSteps:
		return out, bad("Keep your plan to %d steps.", maxPlanSteps)
	case len(w.Solve.Changes) > maxChanges:
		return out, bad("Record up to %d changes of approach.", maxChanges)
	}
	if out.Plan.Strategies, err = known(w.Plan.Strategies, workStrategies, "a strategy"); err != nil {
		return out, err
	}
	if out.Solve.Checks, err = known(w.Solve.Checks, workChecks, "a check"); err != nil {
		return out, err
	}
	for i, a := range w.Solve.Answers {
		out.Solve.Answers[i] = strings.TrimSpace(a)
	}
	for _, c := range w.Solve.Changes {
		change := StrategyChange{NotWorking: strings.TrimSpace(c.NotWorking), Strategy: c.Strategy, Why: strings.TrimSpace(c.Why)}
		if _, ok := labelOf(workStrategies, change.Strategy); !ok {
			return out, bad("Choose a strategy the activity page offers.")
		}
		if over(maxChangeText, change.NotWorking, change.Why) {
			return out, bad("Keep each note on a change of approach under %d characters.", maxChangeText)
		}
		out.Solve.Changes = append(out.Solve.Changes, change)
	}
	for key, text := range w.Reflect {
		if _, ok := labelOf(workReflect, key); !ok {
			return out, bad("Answer the questions the Reflect step asks.")
		}
		if text = strings.TrimSpace(text); text != "" {
			out.Reflect[key] = text
		}
	}
	looked := make([]string, 0, len(out.Reflect))
	for _, text := range out.Reflect {
		looked = append(looked, text)
	}
	switch {
	case over(maxUnderstand, out.Understand.Task, out.Understand.Information):
		return out, bad("Keep each box of the Understand step under %d characters.", maxUnderstand)
	case over(maxPlanText, out.Plan.Why, out.Plan.Prediction):
		return out, bad("Keep why you chose your approach, and what you expect to find, under %d characters each.", maxPlanText)
	case over(maxPlanStep, out.Plan.Steps...):
		return out, bad("Keep each step of your plan under %d characters.", maxPlanStep)
	case over(maxStepText, out.Solve.Answers...):
		return out, bad("Keep each answer under %d characters.", maxStepText)
	case over(maxReflect, looked...):
		return out, bad("Keep each answer of the Reflect step under %d characters.", maxReflect)
	}
	return out, nil
}

func labels(keys []string, list []workLabel) []string {
	out := make([]string, 0, len(keys))
	for _, key := range keys {
		if label, ok := labelOf(list, key); ok {
			out = append(out, label)
		}
	}
	return out
}

func section(parts []string, title, text string) []string {
	if text == "" {
		return parts
	}
	return append(parts, title+text)
}

// workText is step-by-step work in words: what the learner understood, their plan and their response, as the
// teacher's marking page, each kept hand-in and the events read them.
func workText(w Work, tasks []string) (understanding, plan, response string) {
	understanding = strings.TrimSpace(w.Understand.Task + "\n\n" + w.Understand.Information)

	steps := make([]string, 0, len(w.Plan.Steps))
	for i, s := range w.Plan.Steps {
		steps = append(steps, fmt.Sprintf("%d. %s", i+1, s))
	}
	var planned []string
	planned = section(planned, "Strategy: ", strings.Join(labels(w.Plan.Strategies, workStrategies), ", "))
	planned = section(planned, "Why: ", w.Plan.Why)
	planned = section(planned, "Steps:\n", strings.Join(steps, "\n"))
	planned = section(planned, "I expect: ", w.Plan.Prediction)
	plan = strings.Join(planned, "\n")

	var said []string
	for i, a := range w.Solve.Answers {
		task := ""
		if i < len(tasks) {
			task = tasks[i]
		}
		said = append(said, strings.TrimSpace(fmt.Sprintf("Task %d: %s\n%s", i+1, task, a)))
	}
	pages := make([]string, 0, len(w.Solve.References))
	for _, r := range w.Solve.References {
		pages = append(pages, fmt.Sprintf("Page %d: %s", r.Page, r.Says))
	}
	said = section(said, "From the book:\n", strings.Join(pages, "\n"))
	changes := make([]string, 0, len(w.Solve.Changes))
	for _, c := range w.Solve.Changes {
		to, _ := labelOf(workStrategies, c.Strategy)
		changes = append(changes, strings.TrimSpace(fmt.Sprintf("- Not working: %s Changed to %s. %s", c.NotWorking, to, c.Why)))
	}
	said = section(said, "Changes of approach:\n", strings.Join(changes, "\n"))
	said = section(said, "Checked: ", strings.Join(labels(w.Solve.Checks, workChecks), " "))
	var looked []string
	for _, q := range workReflect {
		looked = section(looked, q.Label+"\n", w.Reflect[q.Key])
	}
	said = section(said, "Before handing in:\n", strings.Join(looked, "\n"))
	response = strings.Join(said, "\n\n")
	return understanding, plan, response
}

// decode reads a stored JSON column into v; an empty column leaves v as it is.
func decode(raw []byte, v any, what string) error {
	if len(raw) == 0 {
		return nil
	}
	if err := json.Unmarshal(raw, v); err != nil {
		return fmt.Errorf("%s: %w", what, err)
	}
	return nil
}

// workOf is an attempt's stored step-by-step work; nil for work written as plain text.
func workOf(raw []byte) (*Work, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	var w Work
	if err := decode(raw, &w, "attempt work"); err != nil {
		return nil, err
	}
	return &w, nil
}

// answersOf is the stored answers to a second part's questions; none is an empty list.
func answersOf(raw []byte) ([]PartAnswer, error) {
	out := []PartAnswer{}
	err := decode(raw, &out, "second part answers")
	return out, err
}

// totalMarks is what the whole activity is marked out of, both parts together; nil where no criterion carries marks.
func totalMarks(criteria []Criterion) *int32 {
	var total int32
	found := false
	for _, c := range criteria {
		if c.MaxMarks != nil {
			total += int32(*c.MaxMarks)
			found = true
		}
	}
	if !found {
		return nil
	}
	return &total
}
