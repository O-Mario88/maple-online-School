package schoolreportcards

import (
	"context"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/gradescale"
	"github.com/O-Mario88/maple-online-School/api/internal/reports"
)

// PassMark is the pass mark of Maple's own scales.
const PassMark = reports.PassMark

// grade is a mark's letter and descriptor.
type grade struct{ letter, descriptor string }

// gradeOf grades a mark out of 100: on the primary scale for a primary class, else on Uganda's NCDC scale.
func gradeOf(mark float64, primary bool) grade {
	b := reports.Band(mark)
	if primary {
		b = reports.PrimaryBand(mark)
	}
	return grade{b.Grade, b.Descriptor}
}

// Whose scale a card's grades are on, as the card says it.
const (
	primaryScale = "Maple's primary scale, not a national one"
	ncdcScale    = "Uganda's NCDC scale"
	// ownScale follows the name of a scale of the school's own.
	ownScale = ", the school's own"
)

// scale grades a class's marks and holds the pass mark below which a mark needs review.
type scale struct {
	name  string
	pass  float64
	grade func(mark float64) grade
}

// scaleFor is the scale the class's marks are graded on: the one its school has in use for the class's level, or,
// where the school has none, Maple's primary scale for a primary class and Uganda's NCDC scale for any other.
func scaleFor(ctx context.Context, tx pgx.Tx, class int64) (scale, error) {
	own, ok, err := gradescale.ForClass(ctx, tx, class)
	if err != nil {
		return scale{}, err
	}
	if ok {
		return schoolScale(own), nil
	}
	primary, err := gradescale.Primary(ctx, tx, class)
	if err != nil {
		return scale{}, err
	}
	return mapleScale(primary), nil
}

// schoolScale is one of the school's own scales.
func schoolScale(own gradescale.Scale) scale {
	return scale{name: own.Name + ownScale, pass: own.PassMark, grade: func(mark float64) grade {
		g := own.Of(mark)
		return grade{g.Letter, g.Descriptor}
	}}
}

// scaleOf is the scale a card says it was issued on, so correcting one mark never moves the others to a scale the school
// took up later. A card that names none, or one the school no longer has, is graded on the scale in use.
func scaleOf(ctx context.Context, tx pgx.Tx, class int64, issuedOn string) (scale, error) {
	switch issuedOn {
	case primaryScale, ncdcScale:
		return mapleScale(issuedOn == primaryScale), nil
	}
	if name, ok := strings.CutSuffix(issuedOn, ownScale); ok {
		own, found, err := gradescale.Named(ctx, tx, class, name)
		if err != nil {
			return scale{}, err
		}
		if found {
			return schoolScale(own), nil
		}
	}
	return scaleFor(ctx, tx, class)
}

// mapleScale is Maple's own scale: the primary scale for a primary class, else Uganda's NCDC scale.
func mapleScale(primary bool) scale {
	name := ncdcScale
	if primary {
		name = primaryScale
	}
	return scale{name: name, pass: PassMark, grade: func(mark float64) grade { return gradeOf(mark, primary) }}
}

// Grade is a mark's letter and descriptor on Maple's own scales: the primary scale for a primary class, else NCDC's.
func Grade(mark float64, primary bool) (letter, descriptor string) {
	g := gradeOf(mark, primary)
	return g.letter, g.descriptor
}
