package schoolreportcards

import (
	"math"

	"github.com/O-Mario88/maple-online-School/api/internal/reports"
)

// PassMark is the mark below which a learner's mark needs review before the term is signed off.
const PassMark = 50

// grade is a mark's letter and descriptor.
type grade struct{ letter, descriptor string }

// primaryBands is Maple's primary scale, as the approved Report Cards design's marks table grades: 92 is A+, 90 and
// 86 A, 78 B, 58 and 65 C, and 48 (below the pass mark) D.
var primaryBands = []struct {
	min float64
	grade
}{
	{91, grade{"A+", "Outstanding"}},
	{80, grade{"A", "Excellent"}},
	{70, grade{"B", "Very good"}},
	{PassMark, grade{"C", "Good"}},
	{40, grade{"D", "Below the pass mark"}},
	{0, grade{"E", "Needs support"}},
}

// gradeOf grades a mark out of 100: on the primary scale for a primary class, else on Uganda's NCDC scale.
func gradeOf(mark float64, primary bool) grade {
	if !primary {
		b := reports.Band(mark)
		return grade{b.Grade, b.Descriptor}
	}
	rounded := math.Round(mark*10) / 10
	for _, b := range primaryBands {
		if rounded >= b.min {
			return b.grade
		}
	}
	return primaryBands[len(primaryBands)-1].grade
}

// Grade is a mark's letter and descriptor, on the primary scale for a primary class, else on NCDC's.
func Grade(mark float64, primary bool) (letter, descriptor string) {
	g := gradeOf(mark, primary)
	return g.letter, g.descriptor
}
