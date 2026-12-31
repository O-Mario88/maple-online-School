// Package gradescale grades a mark out of 100 on a grading scale, and finds the scale a class's school has in use
// for the class's level. A scale's pass mark is the ordinary pass mark; it is never Maple's mastery threshold.
package gradescale

import (
	"context"
	"errors"
	"fmt"
	"math"

	"github.com/jackc/pgx/v5"
)

// Grade is a band's name and what it means.
type Grade struct{ Letter, Descriptor string }

// Band is the grade of every mark at or above Min, until a higher band begins.
type Band struct {
	Min   float64
	Grade Grade
}

// Scale is a pass mark and its bands, highest first.
type Scale struct {
	Name     string
	PassMark float64
	Bands    []Band
}

// NCDC is Uganda's lower secondary scale: formative (out of 20) and summative (out of 80) give a total out of 100.
// Another country's scale sits beside it as its curriculum is added.
var NCDC = Scale{Name: "NCDC", PassMark: 50, Bands: []Band{
	{90, Grade{"A*", "Outstanding"}},
	{80, Grade{"A", "Excellent"}},
	{70, Grade{"B", "Very Good"}},
	{60, Grade{"C", "Good"}},
	{50, Grade{"D", "Moderate"}},
	{40, Grade{"E", "Basic"}},
	{30, Grade{"F", "Below Average"}},
	{0, Grade{"G", "Ungraded"}},
}}

// MaplePrimary is Maple's own primary scale, as the approved Report Cards design's marks table grades: 92 is A+, 90 and
// 86 A, 78 B, 58 and 65 C, and 48 (below the pass mark) D.
var MaplePrimary = Scale{Name: "Maple primary", PassMark: 50, Bands: []Band{
	{91, Grade{"A+", "Outstanding"}},
	{80, Grade{"A", "Excellent"}},
	{70, Grade{"B", "Very good"}},
	{50, Grade{"C", "Good"}},
	{40, Grade{"D", "Below the pass mark"}},
	{0, Grade{"E", "Needs support"}},
}}

// Round is a mark to one decimal, as marks are graded.
func Round(mark float64) float64 { return math.Round(mark*10) / 10 }

// Of grades a mark: the highest band it reaches, or the lowest band when it reaches none.
func (s Scale) Of(mark float64) Grade {
	if len(s.Bands) == 0 {
		return Grade{}
	}
	rounded := Round(mark)
	for _, b := range s.Bands {
		if rounded >= b.Min {
			return b.Grade
		}
	}
	return s.Bands[len(s.Bands)-1].Grade
}

// Querier is a pool or a transaction.
type Querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// ForClass is the scale the class's school has in use for the class's level. It answers false when the class has no
// school or level, or the school has no scale in use for that level; the caller then grades on its usual scale.
func ForClass(ctx context.Context, db Querier, class int64) (Scale, bool, error) {
	return read(ctx, db, `s.is_active`, class)
}

// Primary is whether the class is at a primary level.
func Primary(ctx context.Context, db Querier, class int64) (bool, error) {
	var primary bool
	if err := db.QueryRow(ctx, `SELECT coalesce(el.name ILIKE 'primary%', false) FROM classes_class c
		LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		LEFT JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE c.id = $1`, class).Scan(&primary); err != nil {
		return false, fmt.Errorf("the class's level: %w", err)
	}
	return primary, nil
}

// Usual is the scale of a class whose school has none in use: Maple's primary scale for a primary class, and the NCDC
// scale for any other.
func Usual(ctx context.Context, db Querier, class int64) (Scale, error) {
	primary, err := Primary(ctx, db, class)
	if err != nil {
		return Scale{}, err
	}
	if primary {
		return MaplePrimary, nil
	}
	return NCDC, nil
}

// Named is the school's scale with this name for the class's level, in use or put aside, and false when it has none.
func Named(ctx context.Context, db Querier, class int64, name string) (Scale, bool, error) {
	return read(ctx, db, `s.name = $2`, class, name)
}

func read(ctx context.Context, db Querier, which string, args ...any) (Scale, bool, error) {
	var (
		id   int64
		pass int
		name string
	)
	err := db.QueryRow(ctx, `SELECT s.id, s.pass_mark, s.name FROM classes_class c
		JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		JOIN school_grading_scales s ON s.institution_id = c.institution_id AND s.education_level_id = cl.level_id AND `+which+`
		WHERE c.id = $1 ORDER BY s.is_active DESC, s.id DESC LIMIT 1`, args...).Scan(&id, &pass, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		return Scale{}, false, nil
	}
	if err != nil {
		return Scale{}, false, fmt.Errorf("the school's grading scale: %w", err)
	}
	rows, err := db.Query(ctx, `SELECT min_score, label, descriptor FROM school_grading_bands WHERE scale_id = $1 ORDER BY min_score DESC`, id)
	if err != nil {
		return Scale{}, false, fmt.Errorf("the scale's bands: %w", err)
	}
	bands, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Band, error) {
		var b Band
		err := row.Scan(&b.Min, &b.Grade.Letter, &b.Grade.Descriptor)
		return b, err
	})
	if err != nil {
		return Scale{}, false, fmt.Errorf("the scale's bands: %w", err)
	}
	if len(bands) == 0 {
		return Scale{}, false, nil // a scale without bands grades nothing
	}
	return Scale{Name: name, PassMark: float64(pass), Bands: bands}, true, nil
}
