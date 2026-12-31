// Package learnerlink is where a learner's work opens in the app, kept once for every notice and plan that links to it.
package learnerlink

import "fmt"

// Work is an activity, practical or project as one learner has it. Subject is what their subject pages are named by
// ("class-49" or "subject-5"), and Tasks whether it is answered task by task.
type Work struct {
	Kind     string
	Tasks    bool
	Subject  string
	Activity int64
}

// HasPage is whether the work has a page of its own, with its results on a tab; the rest opens in its subject.
func (w Work) HasPage() bool { return w.Kind == "integration" && w.Tasks }

// Link opens the work where the learner does it.
func (w Work) Link() string {
	if w.HasPage() {
		return fmt.Sprintf("/learn/assignments/activity/%s/%d", w.Subject, w.Activity)
	}
	param := map[string]string{"integration": "activity", "practical": "practical", "project": "project"}[w.Kind]
	return fmt.Sprintf("/learn/subjects/%s?%s=%d", w.Subject, param, w.Activity)
}
