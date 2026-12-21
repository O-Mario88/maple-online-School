package examreg

// The times when a centre sees candidates in person, which its accepted candidates book.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const shortestVisit = 5 * time.Minute

type slotsIn struct {
	StartsAt time.Time `json:"starts_at"`
	EndsAt   time.Time `json:"ends_at"`
	// Minutes splits the time into visits this long; without it the whole time is one visit.
	Minutes  int    `json:"minutes"`
	Places   int    `json:"places"`
	Location string `json:"location"`
	Office   string `json:"office"`
}

// each checks the times and gives the length of one visit.
func (in slotsIn) each() (time.Duration, error) {
	long := in.EndsAt.Sub(in.StartsAt)
	if long <= 0 || long > 24*time.Hour || !in.StartsAt.After(time.Now()) || in.Places < 1 || in.Places > maxSlotPlaces || in.Location == "" {
		return 0, bad("Give a future time, its end on the same day, from 1 to 500 places and where to come.")
	}
	one := long
	if in.Minutes != 0 {
		one = time.Duration(in.Minutes) * time.Minute
	}
	if one < shortestVisit || long%one != 0 {
		return 0, bad("Choose a length of visit that fills the time exactly.")
	}
	return one, nil
}

// addSlots is POST /schools/{school}/exam-centre/slots/: one time, or a stretch split into visits of equal length.
func (h *Handler) addSlots(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	var in slotsIn
	if !ok || !decode(w, r, &in) {
		return
	}
	in.Location, in.Office = strings.TrimSpace(in.Location), strings.TrimSpace(in.Office)
	one, err := in.each()
	if err != nil {
		fail(w, r, err)
		return
	}
	ctx := r.Context()
	ids := []int64{}
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		verified, err := verifiedCentre(ctx, tx, school)
		if err != nil {
			return err
		}
		if !verified {
			return conflict("Maple hasn't verified your school as an examination centre yet.")
		}
		for at := in.StartsAt; at.Before(in.EndsAt); at = at.Add(one) {
			id, err := addSlot(ctx, tx, school, u.ID, in, at, at.Add(one))
			if err != nil {
				return err
			}
			ids = append(ids, id)
		}
		return nil
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": ids[0], "added": len(ids)})
}

func addSlot(ctx context.Context, tx pgx.Tx, school, by int64, in slotsIn, from, to time.Time) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO exam_appointment_slots (school_id, starts_at, ends_at, places, location, office, created_by)
		SELECT $1::bigint, $2::timestamptz, $3::timestamptz, $4::integer, $5::text, $6::text, $7::bigint
		WHERE NOT EXISTS (SELECT 1 FROM exam_appointment_slots WHERE school_id = $1 AND location = $5 AND office = $6 AND starts_at < $3 AND ends_at > $2)
		RETURNING id`, school, from, to, in.Places, in.Location, in.Office, by).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, conflict("You already have a visit time then: " + from.In(eat).Format("2 January, 15:04") + ".")
	}
	if err != nil {
		return 0, fmt.Errorf("visit time: %w", err)
	}
	return id, nil
}
