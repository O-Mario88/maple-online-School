package classresults

import (
	"cmp"
	"math"
	"slices"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
)

// Person is a learner by name.
type Person struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// part is one question, or one line of a rubric, with the marks it carries.
type part struct {
	Key     string
	Name    string // the question's words, or the criterion's name
	Detail  string // what a criterion asks for, or how a question is answered
	Topic   string
	Outcome string
	// TopicID and OutcomeID are theirs in the curriculum, nil where it names none.
	TopicID, OutcomeID *int64
	// Max is the marks it carries; 1 where a teacher gave a level instead, which is then shown or not.
	Max float64
}

// about is what the part tests: its outcome, its topic where it names none, or only itself.
func (p part) about() string { return cmp.Or(p.Outcome, p.Topic, "\x00"+p.Key) }

// result is one learner's marked work. A part with no mark is absent, never nought.
type result struct {
	Learner int64
	Percent *float64
	Marks   map[string]float64
}

// LearnerResult is a learner's result, with the percentage they got on each question that was marked.
type LearnerResult struct {
	Person
	Percent *int           `json:"percent"`
	Band    bands.Band     `json:"band"`
	Parts   map[string]int `json:"parts"`
}

// Doubt is why a question is to be looked at before the class is taught it again.
type Doubt struct {
	// Best is how many learners did best overall, and BestMissed how many of them missed it too.
	Best       int `json:"best"`
	BestMissed int `json:"best_missed"`
}

// PartResult is how the class did on a question.
type PartResult struct {
	Key     string `json:"key"`
	Number  int    `json:"number"`
	Name    string `json:"name"`
	Detail  string `json:"detail"`
	Topic   string `json:"topic"`
	Outcome string `json:"outcome"`
	// TopicID and OutcomeID are where study for it is looked for, null where the work names no topic or outcome.
	TopicID   *int64 `json:"topic_id"`
	OutcomeID *int64 `json:"outcome_id"`
	Tried     int    `json:"tried"`
	// Percent is the share of its marks those who were marked on it got, null where nobody was.
	Percent *int `json:"percent"`
	// Band is what Maple suggests for the class, unknown where too few were marked to say.
	Band bands.Band `json:"band"`
	// Doubt is set while the question itself may be the trouble and no teacher has said it is fine.
	Doubt   *Doubt `json:"doubt"`
	Checked bool   `json:"checked"`
}

// Summary is how the class did on the whole of it.
type Summary struct {
	Marked  int        `json:"marked"`
	Average *int       `json:"average"`
	Highest *int       `json:"highest"`
	Lowest  *int       `json:"lowest"`
	Band    bands.Band `json:"band"`
	Support int        `json:"support"`
	Ready   int        `json:"ready"`
	// Outcomes is how many outcomes, or topics where none is named, it tests, and Reteach how many to teach again.
	Outcomes int `json:"outcomes"`
	Reteach  int `json:"reteach"`
}

// missedBelow is the share of a question's marks under which a learner missed it.
const missedBelow = 50.0

func whole(v float64) *int {
	n := int(math.Round(v))
	return &n
}

// summarise is the class's figures from the percentages of those who were marked.
func summarise(percents []float64) Summary {
	s := Summary{Marked: len(percents), Band: bands.OfClass(percents)}
	if len(percents) == 0 {
		return s
	}
	sum := 0.0
	for _, p := range percents {
		sum += p
		switch bands.Of(p) {
		case bands.Reteach:
			s.Support++
		case bands.Ready:
			s.Ready++
		}
	}
	s.Average, s.Highest, s.Lowest = whole(sum/float64(len(percents))), whole(slices.Max(percents)), whole(slices.Min(percents))
	return s
}

// best is the quarter of the learners who did best overall, and everyone level with the last of them.
func best(results []result) []result {
	marked := make([]result, 0, len(results))
	for _, r := range results {
		if r.Percent != nil {
			marked = append(marked, r)
		}
	}
	if len(marked) == 0 {
		return marked
	}
	slices.SortStableFunc(marked, func(a, b result) int { return cmp.Compare(*b.Percent, *a.Percent) })
	n := (len(marked) + 3) / 4
	last := *marked[n-1].Percent
	for n < len(marked) && *marked[n].Percent == last {
		n++
	}
	return marked[:n]
}

// sameMiss is how many points apart two groups may miss a question and still miss it about as often.
const sameMiss = 10.0

// missedOf is how many of these learners were marked on the question, and how many missed it.
func missedOf(p part, results []result) (marked, missed int) {
	for _, r := range results {
		marks, ok := r.Marks[p.Key]
		if !ok {
			continue
		}
		marked++
		if marks*100 < missedBelow*p.Max {
			missed++
		}
	}
	return marked, missed
}

// doubt says why a question may be the trouble and not the class: hardly anyone got it, or at least half of those who
// did best overall missed it, about as often as everyone else. Too few learners to speak of a class say nothing of a
// question either.
func doubt(p part, average float64, results, top []result) *Doubt {
	all, allMissed := missedOf(p, results)
	if all < bands.ClassMinimum {
		return nil
	}
	n, missed := missedOf(p, top)
	d := &Doubt{Best: n, BestMissed: missed}
	if average < bands.DoubtBelow {
		return d
	}
	rest, restMissed := all-n, allMissed-missed
	if n == 0 || rest == 0 || missed*2 < n {
		return nil
	}
	if float64(missed)*100/float64(n)+sameMiss < float64(restMissed)*100/float64(rest) {
		return nil
	}
	return d
}

// analyse works out the class's figures, each question and each learner. fine holds the questions a teacher has looked
// at and found nothing wrong with.
func analyse(people []Person, parts []part, results []result, fine map[string]bool) (Summary, []PartResult, []LearnerResult) {
	percents, of := []float64{}, map[int64]result{}
	for _, r := range results {
		of[r.Learner] = r
		if r.Percent != nil {
			percents = append(percents, *r.Percent)
		}
	}
	s := summarise(percents)

	top, doubted := best(results), map[string]bool{}
	lines := make([]PartResult, 0, len(parts))
	for i, p := range parts {
		got, sum := []float64{}, 0.0
		for _, r := range results {
			if marks, ok := r.Marks[p.Key]; ok && p.Max > 0 {
				got = append(got, marks*100/p.Max)
				sum += marks * 100 / p.Max
			}
		}
		line := PartResult{Key: p.Key, Number: i + 1, Name: p.Name, Detail: p.Detail, Topic: p.Topic, Outcome: p.Outcome, TopicID: p.TopicID, OutcomeID: p.OutcomeID,
			Tried: len(got), Band: bands.OfClass(got), Checked: fine[p.Key]}
		if len(got) > 0 {
			line.Percent = whole(sum / float64(len(got)))
		}
		if len(parts) > 1 && !fine[p.Key] {
			line.Doubt = doubt(p, sum/float64(max(1, len(got))), results, top)
		}
		doubted[p.Key] = line.Doubt != nil
		lines = append(lines, line)
	}
	s.Outcomes, s.Reteach = reteach(parts, results, doubted)

	learners := make([]LearnerResult, 0, len(people))
	for _, person := range people {
		l := LearnerResult{Person: person, Band: bands.Unknown, Parts: map[string]int{}}
		if r, ok := of[person.ID]; ok {
			if r.Percent != nil {
				l.Percent, l.Band = whole(*r.Percent), bands.Of(*r.Percent)
			}
			for _, p := range parts {
				if marks, ok := r.Marks[p.Key]; ok && p.Max > 0 {
					l.Parts[p.Key] = *whole(marks * 100 / p.Max)
				}
			}
		}
		learners = append(learners, l)
	}
	return s, lines, learners
}

// reteach is how many outcomes the work tests and how many the class is to be taught again, each learner counted once
// for each outcome by all its questions together. A doubted question says nothing until somebody has looked at it.
func reteach(parts []part, results []result, doubted map[string]bool) (outcomes, again int) {
	about := map[string][]part{}
	for _, p := range parts {
		if p.Outcome == "" && p.Topic == "" {
			continue
		}
		about[p.about()] = append(about[p.about()], p)
	}
	for _, tests := range about {
		percents := []float64{}
		for _, r := range results {
			marks, out := 0.0, 0.0
			for _, p := range tests {
				if m, ok := r.Marks[p.Key]; ok && !doubted[p.Key] {
					marks, out = marks+m, out+p.Max
				}
			}
			if out > 0 {
				percents = append(percents, marks*100/out)
			}
		}
		if bands.OfClass(percents) == bands.Reteach {
			again++
		}
	}
	return len(about), again
}
