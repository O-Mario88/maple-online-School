package access

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// Kinds of thing the Free plan opens a number of each month.
const (
	KindLesson = "lesson"
	KindPaper  = "paper"
)

// Gate holds back the lessons and papers a learner's plan doesn't open, whatever page or program asks for them
// (acceptance audit A62). It counts on its own connection, so never call it inside a transaction.
type Gate struct{ store *PostgresStore }

func NewGate(pool *pgxpool.Pool) *Gate { return &Gate{store: NewPostgresStore(pool)} }

// Opens reports whether the learner may open the lesson or paper: in their free month or on a plan, always; otherwise
// it is one of the month's free ones, which it counts once, or a paper their teacher set.
func (g *Gate) Opens(ctx context.Context, learner int64, kind string, id int64) (bool, error) {
	now := time.Now().In(schoolZone)
	covered, err := g.covered(ctx, learner, now)
	if covered || err != nil {
		return covered, err
	}
	_, opened, err := g.store.OpenFree(ctx, learner, kind, strconv.FormatInt(id, 10), now)
	return opened, err
}

// Covered reports whether the learner is in their free month or on a plan. It counts nothing.
func (g *Gate) Covered(ctx context.Context, learner int64) (bool, error) {
	return g.covered(ctx, learner, time.Now().In(schoolZone))
}

func (g *Gate) covered(ctx context.Context, learner int64, now time.Time) (bool, error) {
	own, err := g.store.PersonSubscription(ctx, "learner", learner)
	if err != nil {
		return false, fmt.Errorf("learner plan: %w", err)
	}
	standing := standingOn(own, now)
	return standing.Phase != "locked" || standing.DaysLeft > 0, nil
}

// Admit answers for a person who may not open it, and reports whether they may. Only learners have a learner's plan.
func (g *Gate) Admit(w http.ResponseWriter, r *http.Request, kind string, id int64) bool {
	user := identity.UserFrom(r.Context())
	if user.Role != personPayer["learner"] {
		return true
	}
	opens, err := g.Opens(r.Context(), user.ID, kind, id)
	switch {
	case err != nil:
		serverError(w, err)
	case !opens:
		httpx.WriteError(w, http.StatusPaymentRequired, "plan_needed", usedUp(kind))
	}
	return err == nil && opens
}

// usedUp is what a learner is told once the month's free lessons or papers are opened.
func usedUp(kind string) string {
	return fmt.Sprintf("You've opened your %d free %ss this month. Choose a plan to open more, or come back next month.", freeLimits[kind], kind)
}
