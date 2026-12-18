package storefront

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// upcomingLimit is the most sessions the page lists.
const upcomingLimit = 20

// Upcoming is a session on a teacher's page that a visitor can join: an open group tutoring session with seats
// left (kind "group", registered for and paid like any tutoring time) or a live class the teacher hosts (kind
// "live", free, added to the learner's calendar).
type Upcoming struct {
	Kind       string    `json:"kind"`
	ID         int64     `json:"id"`
	Title      string    `json:"title"`
	StartsAt   time.Time `json:"starts_at"`
	Minutes    int32     `json:"minutes"`
	PriceMinor int64     `json:"price_minor"`
	Currency   string    `json:"currency"`
}

// upcoming lists the teacher's sessions starting after now, soonest first. Places count as taken the way
// tutoring counts them (invited, waiting for payment, requested or booked).
func (s *PostgresStore) upcoming(ctx context.Context, teacher int64, now time.Time) ([]Upcoming, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT 'group', t.id, t.title, t.starts_at, t.minutes, t.price_minor, t.currency
		FROM tutoring_sessions t
		WHERE t.tutor_id = $1 AND t.kind = 'group' AND t.open AND t.starts_at > $2
		  AND t.seats > (SELECT count(*) FROM tutor_bookings b
		                 WHERE b.session_id = t.id AND b.status IN ('invited', 'awaiting_payment', 'requested', 'booked'))
		UNION ALL
		SELECT 'live', c.id, c.title, c.starts_at, c.minutes, 0, 'UGX'
		FROM open_classes c
		WHERE c.host_id = $1 AND c.published AND c.starts_at > $2
		ORDER BY 4, 2
		LIMIT $3`, teacher, now, upcomingLimit)
	if err != nil {
		return nil, fmt.Errorf("teacher %d upcoming sessions: %w", teacher, err)
	}
	defer rows.Close()
	out := []Upcoming{}
	for rows.Next() {
		var u Upcoming
		if err := rows.Scan(&u.Kind, &u.ID, &u.Title, &u.StartsAt, &u.Minutes, &u.PriceMinor, &u.Currency); err != nil {
			return nil, err
		}
		u.Currency = strings.TrimSpace(u.Currency)
		out = append(out, u)
	}
	return out, rows.Err()
}
