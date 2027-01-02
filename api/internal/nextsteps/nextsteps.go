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
	TopicID    int64 // 0 where the need is known only by its subject
	Topic      string
	OutcomeID  int64 // 0 where the need is known only by its topic
	Outcome    string
	Reason     string
	Why        string
	Kind       string // exercise, integration, project, practical, topic, or the kind of a teacher's resource
	Title      string
	Link       string
	// Ref names the exercise or activity a teacher could set, as study recommendations do; empty for a topic to revisit.
	Ref     string
	Minutes int
	// Purpose is what the step is for: Support, Challenge or Retention.
	Purpose string
	// Set is whether a teacher set it; otherwise Maple suggests it and it is never required.
	Set bool
}

// What a step is for.
const (
	Support   = "support"
	Challenge = "challenge"
	// Retention is showing again what was shown before.
	Retention = "retention"
)

// ID names a step for as long as the need stands.
func (s Step) ID() string {
	if s.Purpose == Retention {
		return "again-topic-" + strconv.FormatInt(s.TopicID, 10)
	}
	if s.OutcomeID != 0 {
		return "need-outcome-" + strconv.FormatInt(s.OutcomeID, 10)
	}
	if s.TopicID == 0 {
		return "need-subject-" + strconv.FormatInt(s.SubjectID, 10)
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

// Ask is which study a promotion needs: somewhere to start in each of the low subjects that no step is about, and
// whether it is the study of the class the learner has moved up from.
type Ask struct {
	Low       []int64
	LastClass bool
}

// Lifter reads the same steps for what is asked.
type Lifter func(ctx context.Context, v learnerview.View, ask Ask) ([]Step, error)
