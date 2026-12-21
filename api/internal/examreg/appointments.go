package examreg

// Booking the visit in person (Edwin's mockup 12): the times the learner's centre sees candidates, soonest first, with
// whether each still has a place and which one the learner holds. Booking one is in documents.go.

import (
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// bookable is an application whose learner may book, or move, their visit.
var bookable = []string{stAccepted, stScheduled, stMissed}

type visitTime struct {
	ID       int64     `json:"id"`
	StartsAt time.Time `json:"starts_at"`
	EndsAt   time.Time `json:"ends_at"`
	Location string    `json:"location"`
	Office   string    `json:"office"`
	// Open is whether this learner can book it: it has a place left, or the place is theirs.
	Open bool `json:"open"`
	Mine bool `json:"mine"`
}

// times is GET /national-exams/applications/{app}/appointments/, the learner's own application only.
func (h *Handler) times(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var status string
	var school int64
	err := h.pool.QueryRow(ctx, `SELECT status, school_id FROM exam_registration_applications WHERE id = $1 AND learner_id = $2`, app, me).Scan(&status, &school)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, r, errNotFound)
		return
	}
	if err != nil {
		fail(w, r, fmt.Errorf("application: %w", err))
		return
	}
	if !slices.Contains(bookable, status) {
		fail(w, r, conflict("You can book a visit once the school accepts your application."))
		return
	}
	rows, err := h.pool.Query(ctx, `
		SELECT s.id, s.starts_at, s.ends_at, s.location, s.office,
		       count(a.id) FILTER (WHERE a.id <> $2) < s.places, COALESCE(bool_or(a.id = $2), false)
		FROM exam_appointment_slots s
		LEFT JOIN exam_registration_applications a ON a.slot_id = s.id AND a.status = $3
		WHERE s.school_id = $1 AND s.starts_at > now()
		GROUP BY s.id ORDER BY s.starts_at, s.id LIMIT 1000`, school, app, stScheduled)
	if err != nil {
		fail(w, r, fmt.Errorf("times: %w", err))
		return
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[visitTime])
	if err != nil {
		fail(w, r, fmt.Errorf("times: %w", err))
		return
	}
	if out == nil {
		out = []visitTime{}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"slots": out})
}
