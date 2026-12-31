package practice

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A sitting the learner has finished, opened again (acceptance audit A45): their own answers, the marks and the solutions
// that are open to them. One on a paper Maple has withdrawn opens too, finished or not, since it can't be gone on with.

// Sat is GET /api/v1/learner/practice-papers/{id}/attempts/{attempt}/.
type Sat struct {
	Paper   Paper             `json:"paper"`
	Attempt Recorded          `json:"attempt"`
	Answers map[string]int    `json:"answers"`
	Written map[string]string `json:"written"`
	// SolutionsOpenOn is the day the solutions open, where a teacher set the paper and it has not come.
	SolutionsOpenOn *string `json:"solutions_open_on"`
}

func (h *Handler) sat(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	attempt, badAttempt := strconv.ParseInt(chi.URLParam(r, "attempt"), 10, 64)
	if err != nil || badAttempt != nil || id <= 0 || attempt <= 0 {
		notFound(w)
		return
	}
	ctx, user := r.Context(), identity.UserFrom(r.Context()).ID
	rows, err := dbgen.New(h.pool).PracticeAttempts(ctx, dbgen.PracticeAttemptsParams{UserID: user, AttemptID: attempt, MaxRows: 1})
	switch {
	case err != nil:
		serverError(w, fmt.Errorf("read the attempt: %w", err))
		return
	case len(rows) == 0 || rows[0].PaperID != id:
		notFound(w)
		return
	case !rows[0].Completed && rows[0].Published:
		httpx.WriteError(w, http.StatusConflict, "not_finished", "This paper isn't finished yet. Open it to go on with it.")
		return
	}
	out := Sat{Attempt: recorded(rows[0]), Answers: map[string]int{}, Written: map[string]string{}}
	if err := h.reopen(r, user, &out); err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// reopen reads the paper as it is now with the attempt's own answers, and opens the solutions the learner may see.
func (h *Handler) reopen(r *http.Request, user int64, out *Sat) error {
	ctx := r.Context()
	paper, err := load(ctx, dbgen.New(h.pool), out.Attempt.PaperID, 0, true) // their own attempt opens it, offered or not
	if err != nil {
		return err
	}
	if err := h.describe(ctx, &paper, user); err != nil {
		return err
	}
	paper.Resume = nil // a later sitting is not this one
	var raw, words []byte
	if err := h.pool.QueryRow(ctx, `SELECT answers, written FROM practice_attempts WHERE id = $1`, out.Attempt.ID).Scan(&raw, &words); err != nil {
		return fmt.Errorf("read the attempt's answers: %w", err)
	}
	if err := json.Unmarshal(raw, &out.Answers); err != nil {
		return fmt.Errorf("the attempt's answers are not valid: %w", err)
	}
	if err := json.Unmarshal(words, &out.Written); err != nil {
		return fmt.Errorf("the attempt's written answers are not valid: %w", err)
	}
	unlocked := []Unlocked{}
	switch {
	case out.Attempt.Completed:
		err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
			unlocked, out.SolutionsOpenOn, err = open(ctx, tx, user, paper)
			return err
		})
		if err != nil {
			return err
		}
	case out.Attempt.Mode == modePractice:
		unlocked = paper.unlocked(answeredIn(out.Answers, out.Written), false) // each opened as it was checked
	}
	seen := make(map[int]bool, len(unlocked))
	for _, u := range unlocked {
		seen[u.N] = true
	}
	paper.unlock(seen)
	out.Paper = paper
	return nil
}

type placeIn struct {
	Current     *int  `json:"current"`
	Flagged     []int `json:"flagged"`
	SecondsLeft *int  `json:"seconds_left"`
}

// place is PUT .../place/: the open question and the flags of the sitting under way, kept as they change so a page
// opened again has them.
func (h *Handler) place(w http.ResponseWriter, r *http.Request) {
	paper, ok := h.offered(w, r)
	if !ok {
		return
	}
	var in placeIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	ctx, user := r.Context(), identity.UserFrom(r.Context()).ID
	var refused error
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		s, err := unfinished(ctx, tx, user, paper.ID)
		if err != nil {
			return err
		}
		where := attemptIn{Mode: s.mode, Current: in.Current, Flagged: in.Flagged, SecondsLeft: in.SecondsLeft}
		if refused = checkPlace(paper, where); refused != nil {
			return nil
		}
		return keepPlace(ctx, tx, s.id, where)
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusConflict, "no_sitting", "You have no sitting of this paper under way.")
	case err != nil:
		serverError(w, err)
	case refused != nil:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", refused.Error())
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
