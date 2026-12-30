package schoollearners

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/quicksignin"
)

// badgesAtOnce is how many badges one call makes: each PIN is hashed slowly on purpose, and a call has 30 seconds.
const badgesAtOnce = 20

// NewBadge is a badge to print. Its code and PIN are answered this once.
type NewBadge struct {
	LearnerID int64  `json:"learner_id"`
	Name      string `json:"name"`
	Class     string `json:"class"`
	Badge     string `json:"badge"`
	PIN       string `json:"pin"`
}

type badgesInput struct {
	// ClassID limits the badges to one class; 0 is the whole school.
	ClassID int64 `json:"class_id"`
}

// makeBadges makes sign-in badges for learners who have none, up to badgesAtOnce, and answers how many are left. A
// badge already given out is left alone: making another would stop it working.
func (h *Handler) makeBadges(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var in badgesInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		fail(w, r, invalid("%s", "Send the class to make badges for, as JSON."))
		return
	}
	made, left, err := h.badges(r.Context(), school, in.ClassID, identity.UserFrom(r.Context()).ID)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"badges": made, "left": left})
}

func (h *Handler) badges(ctx context.Context, school, class, issuer int64) ([]NewBadge, int, error) {
	rows, err := h.pool.Query(ctx, `SELECT m.user_id, u.full_name, COALESCE(cl.title, '')
		FROM institutions_institutionmembership m JOIN accounts_user u ON u.id = m.user_id`+theirClass+`
		WHERE m.institution_id = $1 AND m.role = 'student' AND m.status = 'active' AND ($2::bigint = 0 OR cl.id = $2::bigint)
		  AND NOT EXISTS (SELECT 1 FROM learner_badges b WHERE b.learner_id = m.user_id AND b.revoked_at IS NULL)
		ORDER BY cl.title NULLS LAST, u.full_name, m.user_id`, school, class)
	if err != nil {
		return nil, 0, fmt.Errorf("learners with no badge: %w", err)
	}
	all, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (NewBadge, error) {
		var b NewBadge
		err := row.Scan(&b.LearnerID, &b.Name, &b.Class)
		return b, err
	})
	if err != nil {
		return nil, 0, fmt.Errorf("learners with no badge: %w", err)
	}
	now := all[:min(len(all), badgesAtOnce)]
	made := make([]NewBadge, 0, len(now))
	ready := make([]quicksignin.Badge, 0, len(now))
	for _, l := range now {
		b, err := quicksignin.NewBadge()
		if err != nil {
			return nil, 0, err
		}
		ready = append(ready, b)
		made = append(made, NewBadge{LearnerID: l.LearnerID, Name: l.Name, Class: l.Class, Badge: b.Code, PIN: b.PIN})
	}
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		for i, b := range ready {
			if err := b.Give(ctx, q, school, made[i].LearnerID, issuer); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	return made, len(all) - len(now), nil
}
