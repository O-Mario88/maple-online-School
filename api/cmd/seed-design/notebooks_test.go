package main

import "testing"

// The brief gives Amina and Joel the same mark for different reasons, so the study each is set must come from what they
// missed, never from the mark.
func TestTheNotebooksMarksAreEqualForDifferentReasons(t *testing.T) {
	amina, joel, ruth := notebooksLearners[0], notebooksLearners[1], notebooksLearners[2]
	if amina.score() != joel.score() || amina.levels["cost"] == joel.levels["cost"] || amina.levels["percent"] == joel.levels["percent"] {
		t.Errorf("Amina %d %v, Joel %d %v", amina.score(), amina.levels, joel.score(), joel.levels)
	}
	if ruth.score() != notebooksMax {
		t.Errorf("the right answer earns %d of %d", ruth.score(), notebooksMax)
	}
	total := 0
	for _, r := range notebooksRubric {
		total += r.marks
		for _, l := range notebooksLearners {
			if l.points[r.id] > r.marks {
				t.Errorf("%s has %d of %d on %s", l.name, l.points[r.id], r.marks, r.name)
			}
			if _, set := l.levels[r.id]; set && r.outcome == "" {
				t.Errorf("%s has a level on %s, which assesses no outcome", l.name, r.name)
			}
		}
	}
	if total != notebooksMax {
		t.Errorf("the rubric adds up to %d, not %d", total, notebooksMax)
	}
}
