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

// PassMark is the pass mark of Maple's own scales: a mark below it needs review before the term is signed off. A
// school's own scale carries its own pass mark.
const PassMark = 50

// Band rounds total to one decimal, as Django did, and grades it on the NCDC scale.
func Band(total float64) Result { return on(gradescale.NCDC, total) }

// PrimaryBand grades a total on Maple's primary scale.
func PrimaryBand(total float64) Result { return on(gradescale.MaplePrimary, total) }

func on(scale gradescale.Scale, total float64) Result {
	g := scale.Of(total)
	return Result{Total: gradescale.Round(total), Grade: g.Letter, Descriptor: g.Descriptor}
}

// grader grades a total for one class: on the scale its school has in use for the class's level, or, where the
// school has none, on Maple's primary scale for a primary class and the NCDC scale for any other.
func grader(ctx context.Context, db gradescale.Querier, class int64) (func(total float64) Result, error) {
	scale, ok, err := gradescale.ForClass(ctx, db, class)
	if err != nil {
		return nil, err
	}
	if !ok {
		if scale, err = gradescale.Usual(ctx, db, class); err != nil {
			return nil, err
		}
	}
	return func(total float64) Result { return on(scale, total) }, nil
}
