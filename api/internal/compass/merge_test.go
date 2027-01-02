package compass

import (
	"reflect"
	"testing"
)

func step(id, text string, done bool, source ...Source) Action {
	a := Action{ID: id, Text: text, Due: "2027-02-01", Done: done}
	if len(source) > 0 {
		a.Source = &source[0]
	}
	return a
}

func TestAChangeMadeFromAnOldCopyKeepsWhatCameSince(t *testing.T) {
	base := tidy(Mine{
		SavedCareers:  []string{"nurse", "teacher"},
		Viewed:        []string{"nurse"},
		Preferences:   map[string]int{"helping": 2},
		Registrations: map[string]string{"e1": "registered"},
		Answers:       Answers{Interests: []string{"science"}},
		Actions:       []Action{step("a1", "Visit", false), step("a2", "Call", false), step("a3", "Write", false)},
	})
	// Since then another device saved a career, unregistered from e1, finished a2 and removed a3.
	stored := tidy(Mine{
		SavedCareers:  []string{"nurse", "teacher", "engineer"},
		Viewed:        []string{"nurse", "engineer"},
		Preferences:   map[string]int{"helping": 2, "numbers": 3},
		Registrations: map[string]string{},
		Answers:       Answers{Interests: []string{"science"}, Strengths: []string{"maths"}},
		Actions:       []Action{step("a1", "Visit", false), step("a2", "Call", true)},
	})
	// This one dropped teacher, added a step and moved a1.
	mine := base
	mine.SavedCareers = []string{"nurse"}
	mine.Actions = []Action{step("a1", "Visit the clinic", false), step("a2", "Call", false), step("a3", "Write", false), step("a4", "Apply", false)}
	mine.Preferences = map[string]int{"helping": 1}
	mine.Registrations = map[string]string{"e1": "registered", "e2": "interested"}

	got := merge(stored, base, mine)
	want := stored
	want.SavedCareers = []string{"nurse", "engineer"}
	want.Preferences = map[string]int{"helping": 1, "numbers": 3}
	want.Registrations = map[string]string{"e2": "interested"}
	want.Actions = []Action{step("a1", "Visit the clinic", false), step("a2", "Call", true), step("a4", "Apply", false)}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got  %+v\nwant %+v", got, want)
	}
}

func TestAStepRemovedElsewhereStaysWhenItWasChangedHere(t *testing.T) {
	base := Mine{Actions: []Action{step("a1", "Visit", false)}}
	got := merge(Mine{}, base, Mine{Actions: []Action{step("a1", "Visit", true)}})
	if len(got.Actions) != 1 || !got.Actions[0].Done {
		t.Fatalf("what the learner just did is never thrown away: %+v", got.Actions)
	}
}

func TestTheSameStepAddedOnTwoDevicesIsOne(t *testing.T) {
	lake, north := Source{Kind: "program", ID: "lake"}, Source{Kind: "program", ID: "north"}
	stored := Mine{Actions: []Action{step("a1", "Apply: Medicine", false, lake), step("a2", "Visit", false)}}
	got := merge(stored, Mine{}, Mine{Actions: []Action{step("b1", "Apply: Medicine", false, lake), step("b2", "Apply: Medicine", false, north), step("b3", "Visit", false)}})
	ids := ids(got.Actions, func(a Action) string { return a.ID })
	// A step the learner has reworded is still the step it was added as.
	reworded := Mine{Actions: []Action{step("a1", "Send the form", false, Source{Kind: "program", ID: "lake", Step: "Apply: Medicine"})}}
	if again := merge(reworded, Mine{}, Mine{Actions: []Action{step("b1", "Apply: Medicine", false, lake)}}); len(again.Actions) != 1 {
		t.Fatalf("a reworded step was added again: %+v", again.Actions)
	}
	// The same words for another program, or in the learner's own steps, are not the same step.
	if want := []string{"a1", "a2", "b2", "b3"}; !reflect.DeepEqual(ids, want) {
		t.Fatalf("got %v, want %v", ids, want)
	}
}
