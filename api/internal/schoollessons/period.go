package schoollessons

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	periodDay   = "day"
	periodWeek  = "week"
	periodMonth = "month"
	periodTerm  = "term"
)

var periods = []string{periodDay, periodWeek, periodMonth, periodTerm}

// kampala is the day Maple's lessons are counted in.
var kampala = mustZone("Africa/Kampala")

func mustZone(name string) *time.Location {
	loc, err := time.LoadLocation(name)
	if err != nil {
		return time.FixedZone("EAT", 3*60*60)
	}
	return loc
}

// span is the time a page covers: from start up to, not including, end.
type span struct{ start, end time.Time }

func midnight(t time.Time) time.Time {
	t = t.In(kampala)
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, kampala)
}

func monday(t time.Time) time.Time {
	day := midnight(t)
	return day.AddDate(0, 0, -((int(day.Weekday()) + 6) % 7))
}

// spanOf is the day, week (from Monday) or month back periods before now.
func spanOf(period string, now time.Time, back int) span {
	day := midnight(now)
	switch period {
	case periodDay:
		start := day.AddDate(0, 0, -back)
		return span{start, start.AddDate(0, 0, 1)}
	case periodMonth:
		start := time.Date(day.Year(), day.Month()-time.Month(back), 1, 0, 0, 0, 0, kampala)
		return span{start, start.AddDate(0, 1, 0)}
	default:
		start := monday(now).AddDate(0, 0, -7*back)
		return span{start, start.AddDate(0, 0, 7)}
	}
}

// term is the school's open term, or the latest to have begun; "" when it has none.
func (h *Handler) term(ctx context.Context, school int64, now time.Time) (string, span, error) {
	var name string
	var start, end time.Time
	err := h.pool.QueryRow(ctx, `SELECT name, start_date, end_date FROM scheduling_academicterm
		WHERE institution_id = $1 AND (is_active OR start_date <= $2::date) ORDER BY is_active DESC, start_date DESC LIMIT 1`,
		school, now.In(kampala).Format(time.DateOnly)).Scan(&name, &start, &end)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", span{}, nil
	}
	if err != nil {
		return "", span{}, fmt.Errorf("the school's term: %w", err)
	}
	day := func(t time.Time) time.Time { return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, kampala) }
	return name, span{day(start), day(end).AddDate(0, 0, 1)}, nil
}
