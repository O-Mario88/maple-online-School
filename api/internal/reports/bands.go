// Package reports serves subject marks and term report cards.
package reports

import (
	"context"

	"github.com/O-Mario88/maple-online-School/api/internal/gradescale"
)

// Result is a total out of 100 with its grade and descriptor.
type Result struct {
	Total      float64
	Grade      string
	Descriptor string
}

// band is a grade for totals at or above Min.
type band struct {
	Min        float64
	Grade      string
	Descriptor string
}

// ncdc is Uganda's NCDC lower-secondary scale: formative (out of 20) plus
// summative (out of 80) gives a total out of 100. Other countries' scales
// will sit beside this one as the curriculum module moves to Go.
var ncdc = []band{
	{90, "A*", "Outstanding"},
	{80, "A", "Excellent"},
	{70, "B", "Very Good"},
	{60, "C", "Good"},
	{50, "D", "Moderate"},
	{40, "E", "Basic"},
	{30, "F", "Below Average"},
	{0, "G", "Ungraded"},
}

// PassMark is the pass mark of Maple's own scales: a mark below it needs review before the term is signed off. A
// school's own scale carries its own pass mark.
const PassMark = 50

// primary is Maple's primary scale, as the approved Report Cards design's marks table grades: 92 is A+, 90 and 86 A,
// 78 B, 58 and 65 C, and 48 (below the pass mark) D.
var primary = []band{
	{91, "A+", "Outstanding"},
	{80, "A", "Excellent"},
	{70, "B", "Very good"},
	{PassMark, "C", "Good"},
	{40, "D", "Below the pass mark"},
	{0, "E", "Needs support"},
}

// Band rounds total to one decimal, as Django did, and grades it on the NCDC scale.
func Band(total float64) Result { return on(ncdc, total) }

// PrimaryBand grades a total on Maple's primary scale.
func PrimaryBand(total float64) Result { return on(primary, total) }

func on(scale []band, total float64) Result {
	rounded := gradescale.Round(total)
	for _, b := range scale {
		if rounded >= b.Min {
			return Result{Total: rounded, Grade: b.Grade, Descriptor: b.Descriptor}
		}
	}
	last := scale[len(scale)-1]
	return Result{Total: rounded, Grade: last.Grade, Descriptor: last.Descriptor}
}

// grader grades a total for one class: on the scale its school has in use for the class's level, or, where the
// school has none, on Maple's primary scale for a primary class and the NCDC scale for any other.
func grader(ctx context.Context, db gradescale.Querier, class int64) (func(total float64) Result, error) {
	own, ok, err := gradescale.ForClass(ctx, db, class)
	if err != nil {
		return nil, err
	}
	if !ok {
		young, err := gradescale.Primary(ctx, db, class)
		if err != nil {
			return nil, err
		}
		if young {
			return PrimaryBand, nil
		}
		return Band, nil
	}
	return func(total float64) Result {
		g := own.Of(total)
		return Result{Total: gradescale.Round(total), Grade: g.Letter, Descriptor: g.Descriptor}
	}, nil
}
