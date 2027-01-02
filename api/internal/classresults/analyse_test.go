package classresults

import (
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
)

// sat is a learner who got these marks out of one for each question q1, q2, …
func sat(id int64, marks ...float64) result {
	r, sum := result{Learner: id, Marks: map[string]float64{}}, 0.0
	for i, m := range marks {
		r.Marks[questions[i].Key] = m
		sum += m
	}
	percent := sum * 100 / float64(len(marks))
	r.Percent = &percent
	return r
}

var questions = []part{{Key: "q1", Name: "Factorise", Outcome: "Factorises", Max: 1}, {Key: "q2", Name: "Solve", Outcome: "Solves", Max: 1}, {Key: "q3", Name: "Word problem", Topic: "Problems", Max: 1}}

func people(n int64) []Person {
	out := []Person{}
	for i := int64(1); i <= n; i++ {
		out = append(out, Person{ID: i, Name: "Learner"})
	}
	return out
}

func TestALearnerNotMarkedIsLeftOutAndNeverNought(t *testing.T) {
	s, _, learners := analyse(people(3), questions, []result{sat(1, 1, 1, 1), sat(2, 1, 0, 0)}, nil)
	if s.Marked != 2 || *s.Average != 67 || *s.Lowest != 33 {
		t.Errorf("the class is %+v, average %d, lowest %d", s, *s.Average, *s.Lowest)
	}
	if l := learners[2]; l.Percent != nil || l.Band != bands.Unknown || len(l.Parts) != 0 {
		t.Errorf("the learner who was not marked is %+v", l)
	}
	if s.Band != bands.Unknown {
		t.Errorf("two learners said %s of the class", s.Band)
	}
}

func TestAClassIsToldToTeachAgainOnlyTheQuestionItMissed(t *testing.T) {
	results := []result{sat(1, 1, 1, 1), sat(2, 1, 1, 1), sat(3, 1, 0, 1), sat(4, 1, 0, 0), sat(5, 1, 0, 0), sat(6, 1, 0, 1)}
	s, lines, _ := analyse(people(6), questions, results, nil)
	if lines[0].Band != bands.Ready || lines[1].Band != bands.Reteach || lines[1].Doubt != nil {
		t.Errorf("the questions are %+v", lines)
	}
	if s.Outcomes != 3 || s.Reteach != 1 {
		t.Errorf("%d of %d outcomes to teach again, want 1 of 3", s.Reteach, s.Outcomes)
	}
}

func TestAQuestionTheBestAlsoMissedIsLookedAtFirst(t *testing.T) {
	results := []result{sat(1, 1, 1, 0), sat(2, 1, 1, 0), sat(3, 1, 1, 0), sat(4, 0, 0, 1), sat(5, 1, 0, 0), sat(6, 0, 0, 1)}
	s, lines, _ := analyse(people(6), questions, results, nil)
	d := lines[2].Doubt
	if d == nil || d.Best != 3 || d.BestMissed != 3 {
		t.Fatalf("the question is doubted as %+v", d)
	}
	if s.Reteach != 1 {
		t.Errorf("%d outcomes to teach again before the question is looked at, want the other one only", s.Reteach)
	}
	_, lines, _ = analyse(people(6), questions, results, map[string]bool{"q3": true})
	if lines[2].Doubt != nil || !lines[2].Checked || lines[2].Band != bands.Reteach {
		t.Errorf("once it is found fine the question is %+v", lines[2])
	}
}

func TestAQuestionHardlyAnyoneGotIsLookedAtFirst(t *testing.T) {
	results := []result{sat(1, 1, 1, 1), sat(2, 1, 1, 0), sat(3, 1, 0, 0), sat(4, 1, 0, 0), sat(5, 0, 0, 0), sat(6, 1, 0, 0)}
	_, lines, _ := analyse(people(6), questions, results, nil)
	if lines[2].Doubt == nil {
		t.Errorf("one in six got it and it is not doubted: %+v", lines[2])
	}
}

func TestFourLearnersSayNothingOfAQuestion(t *testing.T) {
	_, lines, _ := analyse(people(4), questions, []result{sat(1, 1, 1, 0), sat(2, 1, 0, 0), sat(3, 1, 0, 0), sat(4, 1, 0, 0)}, nil)
	if lines[2].Doubt != nil || lines[2].Band != bands.Unknown || lines[2].Tried != 4 {
		t.Errorf("the question is %+v", lines[2])
	}
}

func TestAQuestionTheOthersMissFarMoreOftenIsTheClassNotTheQuestion(t *testing.T) {
	q, top, all := questions[2], []result{}, []result{}
	for i := int64(1); i <= 16; i++ {
		got := 0.0
		if i <= 2 || i > 12 { // two of the best four, and four of the other twelve
			got = 1
		}
		r := sat(i, 1, 1, got)
		if all = append(all, r); i <= 4 {
			top = append(top, r)
		}
	}
	if d := doubt(q, 37.5, all, top); d != nil {
		t.Errorf("it is doubted as %+v", d)
	}
}
