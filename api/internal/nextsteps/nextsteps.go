// Package nextsteps is the one shape of what a learner should do next (audit of 24 December 2026, F-34). The study a
// teacher set and what the learner's own marked work and practice show are read once, by the subjects package, and the
// learner's plan, Progress and Skill Tree, and the teacher's and parent's views of them, all show the same steps.
package nextsteps

import (
	"context"
	"strconv"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
)

// Step is one thing to do next, on one outcome or, where no outcome is named, on a topic.
type Step struct {
	SubjectKey string
	SubjectID  int64
	Subject    string
	TopicID    int64
	Topic      string
	OutcomeID  int64 // 0 where the need is known only by its topic
	Outcome    string
	Reason     string
	Why        string
	Kind       string // exercise, integration, project, practical, topic, or the kind of a teacher's resource
	Title      string
	Link       string
	Minutes    int
	// Set is whether a teacher set it; otherwise Maple suggests it and it is never required.
	Set bool
}

// ID names a step for as long as the need stands.
func (s Step) ID() string {
	if s.OutcomeID != 0 {
		return "need-outcome-" + strconv.FormatInt(s.OutcomeID, 10)
	}
	return "need-topic-" + strconv.FormatInt(s.TopicID, 10)
}

// Skill is what the step is about.
func (s Step) Skill() string {
	if s.Outcome != "" {
		return s.Outcome
	}
	return s.Topic
}

// Reader reads the steps of a learner as the viewer may see them.
type Reader func(ctx context.Context, v learnerview.View) ([]Step, error)
