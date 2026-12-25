package usergrowth

import (
	"net/http"
	"regexp"
	"slices"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

var (
	journeyID      = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	journeySources = []string{"direct", "school_link", "referral_code", "search", "other"}
	journeyRoles   = []string{"", "student", "teacher", "parent", "institution"}
	// journeySteps are the steps the app says a visitor is at: "" once they are past one.
	journeySteps = []string{"", "class_choice", "claim_code", "guardian_consent"}
)

// reportJourney keeps where a visitor is on the way to an account: that they came, that they began the form, and the
// step they are at. The account itself moves the journey on when it is made and confirmed (package signup). The id is
// a random one the app makes for the visit; nothing else about the visitor is kept.
func (h *Handler) reportJourney(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Source  string `json:"source"`
		Role    string `json:"role"`
		Started bool   `json:"started"`
		Step    string `json:"step"`
	}
	id := chi.URLParam(r, "journey")
	if !journeyID.MatchString(id) || httpx.DecodeJSON(r, &in) != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the visit's id and step.")
		return
	}
	if in.Source == "" {
		in.Source = "direct"
	}
	if !slices.Contains(journeySources, in.Source) || !slices.Contains(journeyRoles, in.Role) || !slices.Contains(journeySteps, in.Step) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send one of the steps of signing up.")
		return
	}
	err := h.inTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `INSERT INTO signup_journeys (id, source, role) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`,
			id, in.Source, in.Role); err != nil {
			return err
		}
		_, err := tx.Exec(r.Context(), `UPDATE signup_journeys SET
				role = CASE WHEN $2 = '' THEN role ELSE $2 END,
				started_at = CASE WHEN $3 THEN COALESCE(started_at, now()) ELSE started_at END,
				stops = `+stopsSQL+`,
				step = $4, step_at = CASE WHEN step = $4 THEN step_at ELSE now() END
			WHERE id = $1 AND activated_at IS NULL AND step <> 'email_verification'`, id, in.Role, in.Started, in.Step)
		return err
	})
	if err != nil {
		fail(w, "journey", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// stopsSQL adds the step a journey is leaving to its stops when it stood there for over half an hour.
const stopsSQL = `CASE WHEN step <> '' AND step_at < now() - interval '30 minutes' AND NOT step = ANY(stops)
	THEN array_append(stops, step) ELSE stops END`
