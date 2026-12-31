package teachergrading

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
)

// A past paper set for a class is marked answer by answer against its marking guide. Maple marks the multiple choice.
// The learner has nothing of it until every written answer is marked and the teacher sends the result.

var (
	errToMark     = errors.New("answers of the paper are still to be marked")
	errNeedReason = errors.New("a result already sent changes only for a reason")
)

// openedPaper is opened for a past paper.
func (h *Handler) openedPaper(w http.ResponseWriter, r *http.Request) (identity.User, handIn, bool) {
	user, sub, ok := h.opened(w, r)
	if ok && !sub.paper {
		notFound(w, "Paper")
		return user, sub, false
	}
	return user, sub, ok
}

func (h *Handler) paper(w http.ResponseWriter, r *http.Request) {
	_, sub, ok := h.openedPaper(w, r)
	if !ok {
		return
	}
	sheet, err := setpapers.Read(r.Context(), h.pool, sub.id)
	writePaper(w, sheet, err)
}

func writePaper(w http.ResponseWriter, sheet setpapers.Sheet, err error) {
	switch {
	case errors.Is(err, setpapers.ErrNotPaperWork):
		notFound(w, "Paper")
	case err != nil:
		failed(w, err)
	default:
		httpx.WriteJSON(w, http.StatusOK, sheet)
	}
}

// markAnswer keeps the marks of one written answer. Only the teacher sees them until the result is sent.
func (h *Handler) markAnswer(w http.ResponseWriter, r *http.Request) {
	user, sub, ok := h.openedPaper(w, r)
	if !ok {
		return
	}
	var in struct {
		Awards []int `json:"awards"`
	}
	n, err := strconv.Atoi(chi.URLParam(r, "n"))
	if err != nil || httpx.DecodeJSON(r, &in) != nil {
		refuse(w, "Send the marks for each line of the marking guide.")
		return
	}
	var sheet setpapers.Sheet
	var problem string
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		sheet, problem, err = setpapers.Award(r.Context(), tx, user.ID, sub.id, n, in.Awards)
		return err
	})
	if err == nil && problem != "" {
		refuse(w, problem)
		return
	}
	writePaper(w, sheet, err)
}

// sendPaper gives the learner the paper's result, or the corrected one.
func (h *Handler) sendPaper(w http.ResponseWriter, r *http.Request) {
	user, sub, ok := h.openedPaper(w, r)
	if !ok {
		return
	}
	var in struct {
		Feedback string `json:"feedback"`
		Version  *int   `json:"version"`
		Reason   string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		refuse(w, "Invalid result.")
		return
	}
	mark := markIn{Feedback: strings.TrimSpace(in.Feedback), Reason: strings.TrimSpace(in.Reason), Version: in.Version, QuickComments: []string{}, Levels: map[string]string{}}
	switch {
	case utf8.RuneCountInString(mark.Feedback) > maxFeedback:
		refuse(w, "Feedback can be up to 5,000 characters.")
		return
	case utf8.RuneCountInString(mark.Reason) > maxReason:
		refuse(w, "Say why the result changes in up to 500 characters.")
		return
	}
	var saved SavedGradeResponse
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		sheet, err := setpapers.Read(r.Context(), tx, sub.id)
		if err != nil {
			return err
		}
		if sheet.ToMark > 0 {
			return errToMark
		}
		if sheet.Changed && mark.Reason == "" {
			return errNeedReason
		}
		mark.Score, mark.RubricScores = sheet.Score(), sheet.ByQuestion
		saved, err = give(r.Context(), tx, user.ID, sub, mark)
		return err
	})
	switch {
	case errors.Is(err, setpapers.ErrNotPaperWork):
		notFound(w, "Paper")
	case errors.Is(err, errToMark):
		httpx.WriteError(w, http.StatusConflict, "to_mark", "Mark every answer first. The result is sent once they are all marked.")
	case errors.Is(err, errNeedReason):
		httpx.WriteError(w, http.StatusBadRequest, "reason", "Say why the result changes. The learner has the one you sent.")
	case errors.Is(err, errOldPage):
		httpx.WriteError(w, http.StatusConflict, "changed", "This paper's result was sent again since you opened it. Reload the page to see it.")
	case err != nil:
		failed(w, err)
	default:
		httpx.WriteJSON(w, http.StatusOK, saved)
	}
}
