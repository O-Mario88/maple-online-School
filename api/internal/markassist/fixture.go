package markassist

import (
	"context"
	"sync"
)

// Fixture is a provider for tests: it answers with Answer and keeps what it was sent.
type Fixture struct {
	Answer func(Work) (Draft, error)
	mu     sync.Mutex
	sent   []Work
}

// Name is the record's name for a fixture.
func (f *Fixture) Name() (string, string) { return "fixture", "test" }

// Suggest keeps the work and gives the fixture's answer.
func (f *Fixture) Suggest(_ context.Context, w Work) (Draft, Usage, error) {
	f.mu.Lock()
	f.sent = append(f.sent, w)
	f.mu.Unlock()
	d, err := f.Answer(w)
	return d, Usage{InputTokens: 1000, OutputTokens: 200}, err
}

// Sent is the work it was asked about, in order.
func (f *Fixture) Sent() []Work {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]Work(nil), f.sent...)
}

// FullMarks answers every criterion with all its marks, pointing at the work's first line: the misleading answer a
// teacher must be able to turn down.
func FullMarks(w Work) (Draft, error) {
	d := Draft{Feedback: "Well done.", Strengths: []Note{{Text: "Everything is right.", Line: w.Lines[0].Ref}}}
	for _, c := range w.Criteria {
		d.Criteria = append(d.Criteria, DraftCriterion{Key: c.Key, Marks: c.MaxMarks, Level: "demonstrating", Sure: certain,
			Evidence: []Evidence{{Line: w.Lines[0].Ref, Quote: w.Lines[0].Text}}, Why: "All correct."})
	}
	return d, nil
}
