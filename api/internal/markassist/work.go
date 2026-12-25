// Package markassist asks an outside assistant to suggest marks for a learner's handed-in work, for the teacher who
// marks it. It is for teachers only: no learner or parent is sent anything from here, and nothing here writes a mark.
//
// The work leaves Maple without names (Clean). What comes back is checked against the work before a teacher sees it
// (Check): a mark must fit its criterion and point at a line the learner wrote. The provider is one small interface,
// so another can take its place; with none, every page marks as before.
package markassist

import (
	"context"
	"errors"
)

// PromptVersion names the instructions a suggestion was made under. Change it whenever Instructions or the shape of
// the answer changes, so a teacher's decisions are never counted against wording they did not see.
const PromptVersion = "2026-12-25.1"

// Levels are what a criterion can be judged at, as the rubrics name them.
var Levels = []string{"further_practice", "developing", "demonstrating"}

// Line is one line of the learner's work. Place is where the marking page shows it; only Ref is sent.
type Line struct {
	Ref   string `json:"line"`
	Part  string `json:"part"`
	Text  string `json:"text"`
	Place string `json:"-"`
}

// Criterion is one criterion of the rubric. MaxMarks is nil for one judged by level alone.
type Criterion struct {
	Key         string            `json:"criterion"`
	Name        string            `json:"name"`
	LooksFor    string            `json:"looks_for"`
	Descriptors map[string]string `json:"levels,omitempty"`
	MaxMarks    *int              `json:"max_marks"`
}

// Work is one learner's work as it is sent: the task, what the teacher marks against and what the learner wrote.
type Work struct {
	Subject        string      `json:"subject"`
	Class          string      `json:"class"`
	Title          string      `json:"title"`
	Task           []string    `json:"task"`
	MarkingGuide   []string    `json:"marking_guide"`
	Misconceptions []string    `json:"known_misconceptions"`
	OtherMethods   bool        `json:"accept_other_correct_methods"`
	PartMarks      bool        `json:"give_part_marks"`
	Criteria       []Criterion `json:"criteria"`
	Lines          []Line      `json:"learner_work"`
	// Unread is each place that holds a photograph or document. Files are not sent, since a page of an exercise book
	// carries its owner's name.
	Unread []string `json:"files_not_sent"`
}

// Evidence points at a line of the work and quotes it.
type Evidence struct {
	Line  string `json:"line"`
	Quote string `json:"quote"`
}

// DraftCriterion is what a provider says of one criterion. Marks is nil where it cannot tell.
type DraftCriterion struct {
	Key         string     `json:"criterion"`
	Marks       *int       `json:"marks"`
	Level       string     `json:"level"`
	Evidence    []Evidence `json:"evidence"`
	Why         string     `json:"why"`
	Sure        string     `json:"certainty"`
	OtherMethod bool       `json:"other_method"`
	Next        string     `json:"next_step"`
}

// Note is something seen in the work, with the line it was seen on.
type Note struct {
	Text string `json:"text"`
	Line string `json:"line"`
}

// Draft is a provider's answer before it is checked.
type Draft struct {
	Criteria      []DraftCriterion `json:"criteria"`
	Strengths     []Note           `json:"strengths"`
	Difficulties  []Note           `json:"difficulties"`
	Interventions []string         `json:"interventions"`
	Feedback      string           `json:"feedback"`
}

// Usage is what an answer cost to make.
type Usage struct{ InputTokens, OutputTokens int64 }

// Provider reads work and drafts marks for it. Work given to one is already without names.
type Provider interface {
	// Name says who answers and with which model, for the record kept beside each suggestion.
	Name() (provider, model string)
	Suggest(ctx context.Context, w Work) (Draft, Usage, error)
}

// ErrUnusable is an answer that does not fit the rubric it was asked about.
var ErrUnusable = errors.New("the suggestion does not fit the rubric")
