package learnerhome

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// pathDayGoals is a learner's goals for one day: GET with ?day=YYYY-MM-DD (the learner's own day, so the app sends
// it), and PUT {id}/ with {"done": …} to tick one off (migration 00297).
const pathDayGoals = pathHome + "day-goals/"

// DayGoal is one of the learner's goals for the day.
type DayGoal struct {
	ID    int64  `json:"id"`
	Label string `json:"label"`
	Done  bool   `json:"done"`
}

func (h *Handler) dayGoals(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	day, err := time.Parse(time.DateOnly, r.URL.Query().Get("day"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the day as YYYY-MM-DD.")
		return
	}
	rows, err := dbgen.New(h.pool).LearnerDayGoals(r.Context(), dbgen.LearnerDayGoalsParams{LearnerID: user.ID, Day: pgtype.Date{Time: day, Valid: true}})
	if err != nil {
		failed(w, fmt.Errorf("the day's goals: %w", err))
		return
	}
	out := make([]DayGoal, 0, len(rows))
	for _, g := range rows {
		out = append(out, DayGoal{ID: g.ID, Label: g.Label, Done: g.Done})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

func (h *Handler) tickDayGoal(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	var in struct {
		Done *bool `json:"done"`
	}
	if err != nil || httpx.DecodeJSON(r, &in) != nil || in.Done == nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send done as true or false.")
		return
	}
	g, err := dbgen.New(h.pool).SetLearnerDayGoalDone(r.Context(), dbgen.SetLearnerDayGoalDoneParams{ID: id, LearnerID: user.ID, Done: *in.Done})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That goal isn't one of yours.")
		return
	}
	if err != nil {
		failed(w, fmt.Errorf("tick a day goal: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, DayGoal{ID: g.ID, Label: g.Label, Done: g.Done})
}
