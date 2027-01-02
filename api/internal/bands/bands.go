// Package bands is Maple's one reading of a result on a topic, an outcome, a question or an assessment (Edwin, 2 January
// 2027): what it asks the teacher to do next. Every page reads it here, so that no learner is at risk on one page and
// fine on another. The marks are Maple's own, never NCDC's, UNEB's or the Ministry's. A school's own pass mark and
// grades are in gradescale; a year is judged by promotion; neither is changed here.
package bands

// Version names the marks below. What is kept of a suggestion keeps the version it was made by, so changed marks are
// another version and never rewrite what was said before.
const Version = 1

const (
	ReadyFrom    = 80.0
	CarryOnFrom  = 70.0
	PracticeFrom = 50.0

	// MinPieces is how many marked pieces of work say something of a learner; fewer is not enough, never weak.
	MinPieces = 2
	// ClassMinimum is how many of a class must have tried something before Maple suggests anything for the class, and
	// ClassShare the percentage of them that must be below PracticeFrom.
	ClassMinimum = 5
	ClassShare   = 50.0
	// DoubtBelow is the percentage under which the question is looked at before the class is taught again.
	DoubtBelow = 30.0
)

// Band is what a result asks for next.
type Band string

const (
	Ready    Band = "ready"    // harder work
	CarryOn  Band = "carry_on" // what was planned
	Practice Band = "practice" // more of the same
	Reteach  Band = "reteach"  // teach it again
	// Unknown is a result with too little behind it: not assessed, never nought.
	Unknown Band = "unknown"
)

// Of is the band of a percentage.
func Of(percent float64) Band {
	switch {
	case percent >= ReadyFrom:
		return Ready
	case percent >= CarryOnFrom:
		return CarryOn
	case percent >= PracticeFrom:
		return Practice
	default:
		return Reteach
	}
}

// OfClass is the band of a class's results, one percentage for each learner who tried. Fewer than ClassMinimum say
// nothing of the class. Teaching it again is suggested only when enough of them are below PracticeFrom, so a few very
// low marks don't send the whole class back.
func OfClass(percents []float64) Band {
	if len(percents) < ClassMinimum {
		return Unknown
	}
	sum, low := 0.0, 0
	for _, p := range percents {
		sum += p
		if p < PracticeFrom {
			low++
		}
	}
	band := Of(sum / float64(len(percents)))
	reteach := float64(low)*100 >= ClassShare*float64(len(percents))
	switch {
	case reteach:
		return Reteach
	case band == Reteach:
		return Practice
	}
	return band
}
